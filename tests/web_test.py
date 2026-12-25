#!/usr/bin/env python3
"""End-to-end tests of the Lumisong page in headless Chromium (WebGL via SwiftShader).
Covers browser mode (start screen, demo beat, keys, look picker, how-it-works pages, favourites/hidden
persisting across reloads) and Android mode with a stubbed GlowAudio bridge (audio reaching the visualizer, now playing
with controls, Bluetooth delay, Back, swipes, settings). Usage: web_test.py"""
import base64, functools, http.server, math, os, sys, threading
from playwright.sync_api import sync_playwright

WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
fails = []

def check(name, cond, extra=''):
    print(('ok   ' if cond else 'FAIL ') + name + (f'  ({extra})' if extra and not cond else ''))
    if not cond: fails.append(name)

def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=WEB)
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f'http://127.0.0.1:{s.server_address[1]}/'

SINE = base64.b64encode(bytes(int(128 + 100 * math.sin(i / 1024 * 2 * math.pi * 8)) for i in range(1024))).decode()
ANDROID_STUB = """
window.__calls = [];
window.GlowAudio = {
  waveform: () => window.__silent ? '' : '%s',
  hasTrackAccess: () => !!window.__access,
  requestTrackAccess: () => window.__calls.push('access'),
  openAppInfo: () => window.__calls.push('appinfo'),
  share: (u) => window.__calls.push('share:' + u),
  nowPlaying: () => '',
  control: (w) => { window.__calls.push('control:' + w); return true; },
  audioRoute: () => window.__bt ? 'bluetooth' : 'local',
};
""" % SINE

def ui_click(p, sel):
    # The buttons hide themselves after a few seconds; tap the picture first if they're gone.
    # force: software WebGL can starve the animation frames Playwright's "stable" check waits for.
    if not p.is_visible(sel): p.mouse.click(200, 400); p.wait_for_selector(sel, state='visible')
    p.click(sel, force=True)

def shot(p, name):
    # Screenshots are for looking at, not pass/fail; a starved software renderer can time them out.
    try: p.screenshot(path=os.path.join(os.environ.get('SHOT_DIR', '/tmp'), name), timeout=60000)
    except Exception as e: print(f'(screenshot {name} skipped: {type(e).__name__})')

def chip(p, box): return p.evaluate(f"document.querySelector('#{box} .chip.on').dataset.value")

def settle(p, visible, ms=2500):
    # The slow software renderer can delay the UI's fade timers; wait for the state rather than a fixed time.
    try: p.wait_for_function(f"(document.getElementById('ui').hidden) === {'false' if visible else 'true'}", timeout=ms)
    except Exception: pass

def wait_frames(p, n=20):
    p.wait_for_function(f'window.__glowmix && window.__glowmix.frames > {n}', timeout=60000)

def canvas_lit(p):
    # The visualizer draws into WebGL; read back pixels to make sure it isn't a black screen.
    # Read inside a rAF queued after the render loop's, before the WebGL buffer is cleared.
    return p.evaluate("""() => new Promise((res) => requestAnimationFrame(() => { const c = document.getElementById('c2'); const t = document.createElement('canvas');
      t.width = 64; t.height = 64; const x = t.getContext('2d'); x.drawImage(c, 0, 0, 64, 64);
      const d = x.getImageData(0, 0, 64, 64).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i+1] + d[i+2];
      res(s / (64*64)); }))""")

def browser_mode(b, url):
    ctx = b.new_context(viewport={'width': 960, 'height': 600})
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(url, wait_until='domcontentloaded', timeout=60000)
    check('browser: start screen shown', p.is_visible('#start'))
    check('browser: tab capture offered on desktop', p.is_visible('#src-tab'))
    p.click('#src-demo')
    check('browser: start screen closes', not p.is_visible('#start'))
    check('browser: buttons show on first open, labelled', p.is_visible('#ui') and 'Love it' in p.inner_text('#b-fav') and 'Next' in p.inner_text('#b-next'))
    wait_frames(p, 30)
    first = p.evaluate('window.__glowmix.preset')
    check('browser: a look is loaded', bool(first))
    check('browser: clear looks are the default', first.startswith('clear:'))
    p.wait_for_function('window.__glowmix.beats > 2', timeout=30000)
    check('browser: the demo beat is heard as beats', p.evaluate('window.__glowmix.beats') > 2)
    lit = canvas_lit(p); check('browser: clear look draws', lit > 0.5, f'avg={lit:.1f} on {p.evaluate("window.__glowmix.preset")}')
    p.keyboard.press('l'); p.wait_for_timeout(300)
    check('browser: L opens the look picker with every look', p.is_visible('#picker') and p.locator('#pk-grid .pk:not(.pk-make)').count() == p.evaluate('GlowClear.LOOKS.length'))
    check('browser: tabs are All, Classic, Scenes, Wild, Sounds around you and Loved', [t.split(' (')[0] for t in p.locator('#pk-tabs .chip').all_inner_texts()] == ['All', 'Classic', 'Scenes', 'Wild', 'Sounds around you', '♥ Loved'], str(p.locator('#pk-tabs .chip').all_inner_texts()))
    p.fill('#pk-search', 'bass'); p.wait_for_timeout(300)
    n = p.locator('#pk-grid .pk').count(); check('browser: search finds looks by what moves them', 0 < n < p.evaluate('GlowClear.LOOKS.length'), f'n={n}')
    p.fill('#pk-search', ''); p.click('#pk-tabs .chip:has-text("Scenes")'); p.wait_for_timeout(200)
    pick_name = p.evaluate("document.querySelector('#pk-grid .pk:nth-child(3) b').textContent")
    p.click('#pk-grid .pk:nth-child(3) .pk-info'); p.wait_for_timeout(300)
    check('browser: ⓘ opens How it works for that look', p.is_visible('#info') and p.inner_text('#info-title') == pick_name,
          f"visible={p.is_visible('#info')} title={p.inner_text('#info-title')!r} want={pick_name!r}")
    p.click('.info-actions button:has-text("Show this look")'); p.wait_for_timeout(500)
    check('browser: Show this look switches to it', p.evaluate('window.__glowmix.name') == pick_name and not p.is_visible('#info'))
    p.evaluate('document.activeElement.blur()'); p.keyboard.press('i'); p.wait_for_timeout(200)
    check('browser: I explains the current look', p.is_visible('#info') and p.inner_text('#info-title') == pick_name)
    p.keyboard.press('Escape'); p.wait_for_timeout(200)
    # Adjust: the 🎛 button on the controls; this look's colours, then its options.
    p.evaluate("__glowmix.show('clear:ring')"); p.wait_for_timeout(300)
    p.evaluate("document.getElementById('b-colours').click()"); p.wait_for_timeout(300)
    check('colours: the Colours button opens a sheet for the current look', p.is_visible('#colours') and 'Ring' in p.inner_text('#col-title'), p.inner_text('#col-title'))
    p.click('#col-chips .chip:has-text("Fire")'); p.wait_for_timeout(200)
    check('colours: a look keeps the palette you pick for it', p.evaluate("GlowClear.palName('ring')") == 'fire' and p.evaluate("GlowClear.palName('bars')") != 'fire'
          and 'fire' == p.evaluate("JSON.parse(localStorage.getItem('glowmix.lookPal'))['ring']"))
    check('colours: no every-look switch in Adjust', p.locator('#col-scope').count() == 0)
    # Settings → Default colours changes what every look starts from; a look with its own pick keeps it.
    p.evaluate("document.querySelector('#s-palette [data-value=ocean]').click()"); p.wait_for_timeout(200)
    check('colours: Default colours applies to looks without their own pick', p.evaluate("GlowClear.palName('bars')") == 'ocean' and p.evaluate("GlowClear.palName('ring')") == 'fire')
    p.evaluate("document.querySelector('#s-palette [data-value=look]').click()"); p.wait_for_timeout(200)
    check('colours: Each look\'s own restores built-in defaults', p.evaluate("GlowClear.palName('bars')") == p.evaluate("GlowClear.defaultPal('bars')") != 'ocean')
    p.click('#col-reset .chip:has-text("Back to its defaults")'); p.wait_for_timeout(200)
    p.evaluate("__glowmix.show('clear:bars')"); p.wait_for_timeout(300)
    check('adjust: a look offers its own options', 'Peak markers' in p.inner_text('#col-opts') and 'Beats' in p.inner_text('#col-opts'), p.inner_text('#col-opts'))
    p.click('#col-opts .chip:has-text("96")'); p.wait_for_timeout(200)
    check('adjust: an option sticks to that look', p.evaluate("GlowClear.optVal('bars','opt0')") == 96 and p.evaluate("JSON.parse(localStorage.getItem('glowmix.lookOpts'))['bars']['opt0']") == 96)
    p.click('#col-reset .chip:has-text("Back to its defaults")'); p.wait_for_timeout(200)
    check('adjust: Back to its defaults clears it', p.evaluate("GlowClear.optVal('bars','opt0')") == 48)
    p.evaluate("__glowmix.show('clear:ring')"); p.wait_for_timeout(300)
    check('colours: reset puts a look back to its default', p.evaluate("GlowClear.palName('ring')") == p.evaluate("GlowClear.defaultPal('ring')") and 'ring' not in p.evaluate("JSON.parse(localStorage.getItem('glowmix.lookPal'))"))
    p.keyboard.press('Escape'); p.wait_for_timeout(200)
    # Make your own: the editor runs what you type, reports errors by line, saves, and shares by link.
    p.keyboard.press('l'); p.wait_for_timeout(300); p.click('#pk-tabs .chip:nth-child(1)'); p.wait_for_timeout(200)
    p.click('#pk-grid .pk-make .pk-pick'); p.wait_for_timeout(600)
    check('editor: the starter look runs', p.is_visible('#editor') and 'Running' in p.text_content('#ed-status') and p.evaluate('__glowmix.current') == 'clear:draft')
    p.fill('#ed-code', 'void main() { o = vec4(nope, 1.); }'); p.wait_for_timeout(900)
    check('editor: errors point at the line', 'Line 1' in p.text_content('#ed-status'), p.text_content('#ed-status'))
    p.fill('#ed-code', 'void main() { o = vec4(pal(vUv.x) * spec(vUv.x), 1.); }'); p.fill('#ed-name', 'Test Look'); p.wait_for_timeout(900)
    p.click('#ed-save'); p.wait_for_timeout(300)
    saved = p.evaluate("JSON.parse(localStorage.getItem('glowmix.mine') || '[]')")
    check('editor: saving keeps the look and shows it', len(saved) == 1 and p.evaluate('__glowmix.current') == 'clear:' + saved[0]['id'])
    code = p.evaluate("__glowmix.packLook({name: 'Linked', pal: 'fire', tags: ['🥁 bass → it glows'], frag: 'void main() { o = vec4(pal(uBass), 1.); }'})")
    spec = p.evaluate("fetch('make-a-look.txt').then(r => r.text())")
    ex = spec[spec.index('EXAMPLE'):]; ex = ex[ex.index('{'):ex.index('\n}\n') + 2]
    check('editor: the guide for AIs has a working example', p.evaluate("(j) => GlowClear.check(JSON.parse(j).frag) === null", ex))
    p2 = ctx.new_page(); p2.goto(url + '#look=' + code, wait_until='domcontentloaded'); p2.wait_for_timeout(500)
    if p2.is_visible('#src-demo'): p2.click('#src-demo')
    p2.wait_for_timeout(800)
    got = (p2.evaluate('__glowmix.current'), p2.evaluate("document.getElementById('preset-name').textContent"), p2.evaluate('location.hash'))
    check('editor: a shared link adds the look and shows it', got[0].startswith('clear:u-') and got[1] == 'Linked', str(got))
    p2.close()
    p.keyboard.press('Escape')
    p.evaluate("window.__glowmix.show('clear:bloom', 0)"); p.keyboard.press('i'); p.wait_for_timeout(200)
    check('browser: clear explainer says what you see for what you hear', 'a ring flying out' in p.text_content('#info-body').lower() and 'How Lumisong listens' in p.text_content('#info-body details') and 'Bass Bloom' == p.inner_text('#info-title'))
    p.keyboard.press('Escape')
    p.evaluate("window.__glowmix.show(%r, 0)" % first); p.wait_for_timeout(200)
    p.keyboard.press('ArrowRight'); p.wait_for_timeout(200)
    second = p.evaluate('window.__glowmix.preset')
    check('browser: → changes preset', second and second != first)
    p.keyboard.press('ArrowLeft'); p.wait_for_timeout(200)
    check('browser: ← goes back', p.evaluate('window.__glowmix.preset') == first)
    p.keyboard.press('f'); p.wait_for_timeout(100)
    check('browser: F favourites', first in p.evaluate("JSON.parse(localStorage.getItem('glowmix.favs'))"))
    check('browser: Love button says Loved', 'Loved' in p.inner_text('#b-fav'))
    p.keyboard.press('ArrowRight'); p.wait_for_timeout(100)
    hid = p.evaluate('window.__glowmix.preset')
    p.keyboard.press('x'); p.wait_for_timeout(100)
    check('browser: X hides and moves on', hid in p.evaluate("JSON.parse(localStorage.getItem('glowmix.hidden'))") and p.evaluate('window.__glowmix.preset') != hid)
    p.keyboard.press('s'); check('browser: S opens settings', p.is_visible('#sheet'))
    check('browser: counts shown', p.inner_text('#fav-count') == '1' and p.inner_text('#hidden-count') == '1')
    check('browser: Stereo Scope sits out on the mono demo beat', 'clear:stereo' not in p.evaluate('window.__glowmix.order()'))
    check('browser: Sounds around you sits out of rotation by default', not any(p.evaluate("GlowClear.LOOKS.filter(l => l.cat === 'room').map(l => __glowmix.order().includes('clear:' + l.id))")))
    check('looks: no square-grid noise (it shows as boxes; use softNoise)', p.evaluate("GlowClear.LOOKS.filter(l => /3\\. - 2\\. \\* f/.test(l.frag)).map(l => l.id)") == [])
    check('colours: every palette has words and at least three colours', p.evaluate("Object.values(GlowClear.PALETTES).every(P => P.c.length >= 3 && P.w.length === 3)"))
    check('browser: settings use words', 'Classic' in p.inner_text('#s-rotation') and 'Only when I swipe' in p.inner_text('#s-interval') and 'Each new song' in p.inner_text('#s-interval'))
    p.click('#s-rotation .rot-more[data-cat=plain]'); p.wait_for_timeout(200)
    check('browser: a category opens into its looks', p.locator('#s-rotation .rot-item').count() > 5)
    p.click('#rot-loved'); p.wait_for_timeout(200)
    check('browser: loved-only switch lights up', 'on' in p.get_attribute('#rot-loved', 'class'))
    check('browser: favourites-only goes through just the favourite', p.evaluate('window.__glowmix.order()') == [first])
    p.click('#rot-loved'); p.wait_for_timeout(200)
    p.click('#s-rotation .chip[data-cat=fancy]'); p.wait_for_timeout(200)
    check('browser: a category can be left out', not any(n in p.evaluate('window.__glowmix.order()') for n in p.evaluate("GlowClear.LOOKS.filter(l => GlowClear.fancy(l.id)).map(l => 'clear:' + l.id)")))
    p.click('#s-rotation .rot-more[data-cat=fancy]'); p.wait_for_timeout(200)
    pin = p.get_attribute('#s-rotation .rot-grid[data-cat=fancy] .rot-item', 'data-id')
    p.click(f'#s-rotation .rot-item[data-id="{pin}"]'); p.wait_for_timeout(200)
    check('browser: one look ticked back in from a left-out category', pin in p.evaluate('window.__glowmix.order()'))
    p.click('#s-rotation .chip[data-cat=fancy]'); p.wait_for_timeout(200)
    p.click('#rot-loved'); p.wait_for_timeout(200)
    sent = []
    def fake_feedback(route):
        sent.append(route.request.post_data); route.fulfill(status=200, content_type='application/json', body='{"ok":true}')
    p.route('https://feedback.arizerner.com/**', fake_feedback)
    p.fill('#fb-text', 'test note'); p.click('#fb-send'); p.wait_for_timeout(600)
    import json as _j
    fb = _j.loads(sent[0]) if sent else {}
    check('browser: feedback sends text, look and an empty honeypot', fb.get('text') == 'test note' and fb.get('website') == '' and fb.get('context', {}).get('look'), str(fb)[:200])
    check('browser: feedback says thanks', 'Thank' in p.inner_text('#fb-status'))
    p.keyboard.press('Escape'); check('browser: Esc closes settings', not p.is_visible('#sheet'))
    p.wait_for_timeout(1500)
    lit = canvas_lit(p); check('browser: canvas draws something', lit > 0.5, f'avg={lit:.1f}')
    shot(p, 'glowmix-desktop.png')
    cur = p.evaluate('window.__glowmix.preset')
    p.reload(wait_until='domcontentloaded', timeout=60000); p.click('#src-demo'); wait_frames(p)
    check('browser: settings survive reload', p.evaluate("JSON.parse(localStorage.getItem('glowmix.lovedOnly'))") is True)
    check('browser: last preset restored', p.evaluate('window.__glowmix.preset') == cur)
    p.keyboard.press('s'); p.click('#s-unhide'); check('browser: unhide all', p.evaluate("JSON.parse(localStorage.getItem('glowmix.hidden'))") == [])
    check('browser: no page errors', not errs, '; '.join(errs))
    ctx.close()

def android_mode(b, url):
    ctx = b.new_context(viewport={'width': 412, 'height': 915}, has_touch=True, is_mobile=True,
                        user_agent='Mozilla/5.0 (Linux; Android 15; Pixel 7a) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 Glowmix/1')
    ctx.add_init_script(ANDROID_STUB)
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(url, wait_until='domcontentloaded', timeout=60000)
    check('android: no start screen', not p.is_visible('#start'))
    wait_frames(p, 30)
    p.wait_for_function('window.__glowmix.energy > 40', timeout=10000)
    check('android: phone audio reaches the visualizer', p.evaluate('window.__glowmix.energy') > 40)
    check('android: tab capture not offered', not p.is_visible('#src-tab'))
    check('android: offers to show the song when access is missing', p.evaluate("!document.getElementById('np-allow').hidden"))
    p.evaluate("document.getElementById('np-allow').click()")
    check('android: allowing shows both steps', p.is_visible('#allow') and p.is_visible('#al-info'))
    p.evaluate("document.getElementById('al-info').click(); document.getElementById('al-on').click()"); p.wait_for_timeout(100)
    check('android: steps open app info and the switch', p.evaluate("window.__calls.includes('appinfo') && window.__calls.includes('access')"))
    p.evaluate("document.querySelector('#allow [data-close]').click()")
    # Swiping follows the menu's order.
    a = p.evaluate("__glowmix.current"); p.keyboard.press('ArrowRight'); p.wait_for_timeout(200); b2 = p.evaluate("__glowmix.current")
    p.keyboard.press('ArrowLeft'); p.wait_for_timeout(200)
    check('android: next then back returns to the same look', p.evaluate("__glowmix.current") == a and a != b2)
    p.evaluate("window.__access = true; glowNowPlaying({title: 'Dancing Queen', artist: 'ABBA', app: 'Spotify', playing: true, art: ''})")
    check('android: now playing shown', p.evaluate('window.__glowmix.track') == 'Dancing Queen — ABBA' and 'Spotify' in p.inner_text('#np-sub') if p.is_visible('#np') else p.evaluate('window.__glowmix.track') == 'Dancing Queen — ABBA')
    p.evaluate("document.getElementById('np-toggle').click(); document.getElementById('np-next').click()")
    check('android: play controls reach the player', 'control:toggle' in p.evaluate('window.__calls') and 'control:next' in p.evaluate('window.__calls'))
    check('android: pause shows play', p.inner_text('#np-toggle') == '▶')
    a = p.evaluate('window.__glowmix.preset')
    p.mouse.move(330, 450); p.mouse.down(); p.mouse.move(90, 460, steps=5); p.mouse.up(); p.wait_for_timeout(200)
    check('android: swipe left = next preset', p.evaluate('window.__glowmix.preset') != a)
    p.mouse.move(90, 450); p.mouse.down(); p.mouse.move(330, 460, steps=5); p.mouse.up(); p.wait_for_timeout(200)
    check('android: swipe right = previous', p.evaluate('window.__glowmix.preset') == a, f"a={a} now={p.evaluate('window.__glowmix.preset')} log={p.evaluate('window.__glowmix.log')}")
    p.evaluate('window.glowBack()') if p.is_visible('#ui') else None
    p.mouse.click(200, 400); p.wait_for_timeout(4200)
    check('android: controls auto-hide', not p.is_visible('#ui'))
    p.evaluate('window.__glowmix.next()'); p.wait_for_timeout(300)
    check('android: a new look announces its name', p.is_visible('#caption') and p.inner_text('#caption b') == p.evaluate('window.__glowmix.name'))
    p.mouse.click(200, 400); p.wait_for_timeout(100)
    check('android: tap shows controls', p.is_visible('#ui'))
    check('android: controls show the name, caption steps aside', p.inner_text('#preset-name') == p.evaluate('window.__glowmix.name') and not p.is_visible('#caption'))
    p.touchscreen.tap(200, 600); p.wait_for_timeout(500)
    check('android: tap on empty space hides controls', not p.is_visible('#ui'))
    p.touchscreen.tap(200, 600); p.wait_for_timeout(150)
    check('android: tap again shows them', p.is_visible('#ui'))
    b = p.evaluate('window.__glowmix.preset'); p.click('#e-next', force=True); p.wait_for_timeout(150)
    check('android: edge arrow = next look', p.evaluate('window.__glowmix.preset') != b)
    p.click('#e-prev', force=True); p.wait_for_timeout(150)
    check('android: edge arrow back', p.evaluate('window.__glowmix.preset') == b)
    ui_click(p, '#b-menu')
    check('android: settings open', p.is_visible('#sheet'))
    p.click("#s-quality .chip[data-value=low]"); check('android: detail chip saves', p.evaluate("JSON.parse(localStorage.getItem('glowmix.quality'))") == 'low')
    check('android: sound source picker shown', p.is_visible('#android-src') and not p.is_visible('#src-row'))
    check('android: speaker delay defaults to automatic', chip(p, 's-delay') == 'auto')
    p.evaluate('window.__bt = true'); p.wait_for_timeout(5600)
    check('android: Bluetooth noticed', 'Bluetooth' in p.inner_text('#s-delay'))
    p.evaluate('window.__access = false; glowAccessChanged()')
    check('android: titles hint asks for access', p.is_visible('#titles-hint'))
    p.click('#grant-titles'); check('android: Allow opens access screen', 'access' in p.evaluate('window.__calls'))
    p.click('#share-link'); check('android: share uses the app', any(c.startswith('share:') for c in p.evaluate('window.__calls')))
    shot(p, 'glowmix-phone-settings.png')
    check('android: Back closes settings', p.evaluate('glowBack()') is True and not p.is_visible('#sheet'))
    check('android: Back hides controls', p.evaluate('glowBack()') is True and not p.is_visible('#ui'))
    check('android: Back with nothing open leaves the app', p.evaluate('glowBack()') is False)
    p.evaluate('window.__silent = true'); p.wait_for_function('window.__glowmix.energy < 40', timeout=5000)
    check('android: silence handled', p.evaluate('window.__glowmix.energy') < 40)
    p.evaluate('window.__silent = false')
    ui_click(p, '#b-cycle')
    check('android: Hold stops changing', p.evaluate("JSON.parse(localStorage.getItem('glowmix.interval'))") == 0 and 'Resume' in p.inner_text('#b-cycle'))
    ui_click(p, '#b-cycle')
    check('android: Keep changing resumes', p.evaluate("JSON.parse(localStorage.getItem('glowmix.interval'))") == 20 and 'Hold' in p.inner_text('#b-cycle'))
    p.wait_for_timeout(1500)
    shot(p, 'glowmix-phone.png')
    check('android: no page errors', not errs, '; '.join(errs))
    ctx.close()

def phone_browser(b, url):
    # A phone browser (not the app): taps arrive with emulated mouse events, which must not re-show the controls.
    ctx = b.new_context(viewport={'width': 412, 'height': 915}, has_touch=True, is_mobile=True,
                        user_agent='Mozilla/5.0 (Linux; Android 15; Pixel 7a) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36')
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(url, wait_until='domcontentloaded', timeout=60000)
    p.tap('#src-demo'); wait_frames(p, 20)
    check('phone browser: controls up after start', p.is_visible('#ui'))
    p.touchscreen.tap(200, 600); settle(p, False)
    check('phone browser: tap on empty space hides controls', not p.is_visible('#ui'))
    p.touchscreen.tap(200, 600); p.wait_for_timeout(200)
    check('phone browser: tap shows them again', p.is_visible('#ui'))
    p.touchscreen.tap(206, 790); settle(p, False)
    check('phone browser: tap on the bare band behind the buttons hides them', not p.is_visible('#ui'))
    check('phone browser: no page errors', not errs, '; '.join(errs))
    ctx.close()

def mac_app(b, url):
    # The Mac app: the page sees window.GlowMac and listens straight away, no start screen; a Mac browser is offered the app.
    ctx = b.new_context(viewport={'width': 1100, 'height': 700},
                        user_agent='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)')
    ctx.add_init_script("window.GlowMac = { wave: '%s', version: '1.0' };" % SINE)
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(url, wait_until='domcontentloaded', timeout=60000); wait_frames(p, 40)
    check('mac app: starts listening without the start screen', not p.is_visible('#start'))
    check('mac app: hears the Mac', p.evaluate('window.__glowmix.energy') > 0.05, str(p.evaluate('window.__glowmix.energy')))
    p.keyboard.press('s')
    check('mac app: says where the sound comes from', 'Mac' in p.inner_text('#src-name'))
    check('mac app: no page errors', not errs, '; '.join(errs))
    ctx.close()
    ctx = b.new_context(viewport={'width': 1100, 'height': 700},
                        user_agent='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36')
    p = ctx.new_page(); p.goto(url, wait_until='domcontentloaded', timeout=60000); p.wait_for_timeout(800)
    # The offer needs https, so on the local test server it stays hidden; check the plain-browser path still starts.
    check('mac browser: start screen offers a source', p.is_visible('#src-tab'))
    ctx.close()

def main():
    srv, url = serve()
    with sync_playwright() as pw:
        for t in (browser_mode, phone_browser, android_mode, mac_app):
            # A fresh browser per mode: a failed mode's WebGL loop must not slow the next one down.
            b = pw.chromium.launch(args=ARGS)
            try: t(b, url)
            except Exception as e: check(t.__name__ + ' ran', False, repr(e)[:300])
            finally: b.close()
    srv.shutdown()
    print(f'{len(fails)} failed' if fails else 'all passed')
    sys.exit(1 if fails else 0)

main()
