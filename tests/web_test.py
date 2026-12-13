#!/usr/bin/env python3
"""End-to-end tests of the Glowmix page in headless Chromium (WebGL via SwiftShader).
Covers browser mode (start screen, demo, keys, favourites/hidden persisting across reloads) and Android mode with a
stubbed GlowAudio bridge (audio reaching the visualizer, track titles, Back, swipes, settings). Usage: web_test.py"""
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
  share: (u) => window.__calls.push('share:' + u),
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

def wait_frames(p, n=20):
    p.wait_for_function(f'window.__glowmix && window.__glowmix.frames > {n}', timeout=60000)

def canvas_lit(p):
    # The visualizer draws into WebGL; read back pixels to make sure it isn't a black screen.
    # Read inside a rAF queued after the render loop's, before the WebGL buffer is cleared.
    return p.evaluate("""() => new Promise((res) => requestAnimationFrame(() => { const c = document.getElementById('c'); const t = document.createElement('canvas');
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
    check('browser: a preset is loaded', bool(first))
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
    check('browser: settings use words', 'Crowd favourites' in p.inner_text('#s-pack') and 'Only when I swipe' in p.inner_text('#s-interval'))
    p.click("#s-pack .chip[data-value=fav]"); p.wait_for_timeout(200)
    check('browser: picked chip lights up', chip(p, 's-pack') == 'fav')
    check('browser: favourites-only pack plays the favourite', p.evaluate('window.__glowmix.preset') == first)
    p.keyboard.press('Escape'); check('browser: Esc closes settings', not p.is_visible('#sheet'))
    p.wait_for_timeout(1500)
    lit = canvas_lit(p); check('browser: canvas draws something', lit > 0.5, f'avg={lit:.1f}')
    shot(p, 'glowmix-desktop.png')
    cur = p.evaluate('window.__glowmix.preset')
    p.reload(wait_until='domcontentloaded', timeout=60000); p.click('#src-demo'); wait_frames(p)
    check('browser: settings survive reload', chip(p, 's-pack') == 'fav')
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
    p.evaluate("glowTrack('Dancing Queen', 'ABBA')")
    check('android: track title shown', p.evaluate('window.__glowmix.track') == 'Dancing Queen — ABBA')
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
    check('android: and what moves it', len(p.evaluate('window.__glowmix.tags')) >= 1 and p.evaluate('window.__glowmix.tags')[0] in p.inner_text('#caption'))
    p.mouse.click(200, 400); p.wait_for_timeout(100)
    check('android: tap shows controls', p.is_visible('#ui'))
    check('android: controls show the name and tags, caption steps aside', p.inner_text('#preset-name') == p.evaluate('window.__glowmix.name') and p.locator('#reacts span').count() >= 1 and not p.is_visible('#caption'))
    b = p.evaluate('window.__glowmix.preset'); p.click('#e-next', force=True); p.wait_for_timeout(150)
    check('android: edge arrow = next look', p.evaluate('window.__glowmix.preset') != b)
    p.click('#e-prev', force=True); p.wait_for_timeout(150)
    check('android: edge arrow back', p.evaluate('window.__glowmix.preset') == b)
    ui_click(p, '#b-menu')
    check('android: settings open', p.is_visible('#sheet'))
    p.click("#s-quality .chip[data-value=low]"); check('android: detail chip saves', p.evaluate("JSON.parse(localStorage.getItem('glowmix.quality'))") == 'low')
    check('android: sound source picker shown', p.is_visible('#android-src') and not p.is_visible('#src-row'))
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
    check('android: Hold stops changing', p.evaluate("JSON.parse(localStorage.getItem('glowmix.interval'))") == 0 and 'Keep changing' in p.inner_text('#b-cycle'))
    ui_click(p, '#b-cycle')
    check('android: Keep changing resumes', p.evaluate("JSON.parse(localStorage.getItem('glowmix.interval'))") == 20 and 'Hold' in p.inner_text('#b-cycle'))
    p.wait_for_timeout(1500)
    shot(p, 'glowmix-phone.png')
    check('android: no page errors', not errs, '; '.join(errs))
    ctx.close()

def main():
    srv, url = serve()
    with sync_playwright() as pw:
        for t in (browser_mode, android_mode):
            # A fresh browser per mode: a failed mode's WebGL loop must not slow the next one down.
            b = pw.chromium.launch(args=ARGS)
            try: t(b, url)
            except Exception as e: check(t.__name__ + ' ran', False, repr(e)[:300])
            finally: b.close()
    srv.shutdown()
    print(f'{len(fails)} failed' if fails else 'all passed')
    sys.exit(1 if fails else 0)

main()
