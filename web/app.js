// Glowmix: Butterchurn (Milkdrop in WebGL) fed by either the Android app's output-mix capture (window.GlowAudio)
// or, in a browser, a captured tab / the microphone.
'use strict';

const $ = (id) => document.getElementById(id);
const ANDROID = typeof window.GlowAudio !== 'undefined';
const FFT = 1024;
const BLEND = 2.7;            // seconds of crossfade between presets
const UI_HIDE_MS = 3500;

const store = {
  get(k, d) { try { const v = localStorage.getItem('glowmix.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('glowmix.' + k, JSON.stringify(v)); } catch {} },
};
const settings = {
  interval: store.get('interval', 20),
  pack: store.get('pack', 'best'),
  quality: store.get('quality', 'mid'),
  gain: store.get('gain', 1),
  titles: store.get('titles', true),
  captions: store.get('captions', true),
  asource: store.get('asource', 'phone'),
};
let favs = new Set(store.get('favs', []));
let hidden = new Set(store.get('hidden', []));

function log(...a) { console.log('[glowmix]', ...a); }

// ---------- presets ----------
const lib = (g) => { const m = window[g]; if (!m) return {}; const c = m.default || m; return c.getPresets ? c.getPresets() : {}; };
let allPresets = {};
let bestNames = [];
function loadPresetLibs() {
  const base = lib('butterchurnPresets'), extra = lib('butterchurnPresetsExtra'), extra2 = lib('butterchurnPresetsExtra2');
  allPresets = Object.assign({}, extra2, extra, base);
  bestNames = Object.keys(Object.assign({}, base, extra));
}
function pool() {
  let names;
  if (settings.pack === 'fav') names = [...favs].filter((n) => allPresets[n]);
  else names = settings.pack === 'all' ? Object.keys(allPresets) : bestNames.slice();
  names = names.filter((n) => !hidden.has(n));
  if (!names.length) names = Object.keys(allPresets).filter((n) => !hidden.has(n));
  if (!names.length) names = Object.keys(allPresets);
  return names;
}
// Shuffle bag: every preset in the pool once before any repeats; history for "previous".
let bag = [], history = [], histPos = -1, current = null;
function nextFromBag() {
  const p = pool();
  bag = bag.filter((n) => p.includes(n));
  if (!bag.length) {
    bag = p.slice();
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    if (bag.length > 1 && bag[bag.length - 1] === current) bag.unshift(bag.pop());
  }
  return bag.pop();
}

// ---------- names ----------
// looks.json gives each preset a plain name for what you see, and what in the music moves it (tools/looks/).
let looks = {};
fetch('looks.json').then((r) => r.ok ? r.json() : {}).then((j) => { looks = j || {}; if (current) describe(current, false); }).catch(() => {});
const BAND = { beat: ['💥', 'beat'], bass: ['🥁', 'bass'], mid: ['🎹', 'mids'], treb: ['✨', 'highs'] };
const EFFECT = { zoom: 'zooms', spin: 'spins', shapes: 'shapes', ribbons: 'ribbons', glow: 'glow', colour: 'colours', drift: 'drifts',
  sway: 'sways', stretch: 'stretches', waveform: 'wave', border: 'frame', trails: 'trails', echo: 'echo', grid: 'grid', wobble: 'wobbles' };
function lookName(n) { return (looks[n] && looks[n].n) || n.replace(/^[_$\s]+/, '').replace(/^.*? - /, ''); }
function reactTags(n) {
  const byBand = new Map();   // one tag per band: "💥 beat → shapes, ribbons"
  for (const [band, eff] of (looks[n] && looks[n].r) || []) byBand.set(band, [...(byBand.get(band) || []), EFFECT[eff] || eff]);
  return [...byBand].map(([band, effs]) => {
    if (band === 'sound') return '〰 draws the sound';
    if (band === 'none') return '🌊 moves by itself';
    const [icon, word] = BAND[band] || ['🎵', band];
    return `${icon} ${word} → ${effs.join(', ')}`;
  });
}
let captionTimer = 0;
function describe(n, announce) {
  $('preset-name').textContent = lookName(n);
  $('preset-name').title = n;   // the preset's original name, on hover
  const tags = reactTags(n);
  $('reacts').innerHTML = ''; for (const t of tags) { const s = document.createElement('span'); s.textContent = t; $('reacts').appendChild(s); }
  if (announce && settings.captions && $('ui').hidden && started) {
    const c = $('caption'); c.innerHTML = ''; const b = document.createElement('b'); b.textContent = lookName(n); c.appendChild(b);
    if (tags.length) { const sp = document.createElement('span'); sp.textContent = tags.join('  ·  '); c.appendChild(sp); }
    c.hidden = false; c.classList.add('on'); clearTimeout(captionTimer);
    captionTimer = setTimeout(() => { c.classList.remove('on'); setTimeout(() => (c.hidden = !c.classList.contains('on')), 400); }, 3200);
  }
  window.__glowmix.name = lookName(n); window.__glowmix.tags = tags;
}

// ---------- visualizer ----------
const canvas = $('c');
let audioCtx = null, viz = null, lastSwitch = 0, started = false;
const qualityRatio = () => ({ low: 0.6, mid: 1, high: Math.min(window.devicePixelRatio || 1, 2) })[settings.quality] || 1;

function size() {
  const w = window.innerWidth, h = window.innerHeight, r = qualityRatio();
  canvas.width = Math.round(w * r); canvas.height = Math.round(h * r);
  if (viz) viz.setRendererSize(canvas.width, canvas.height, { pixelRatio: 1, textureRatio: 1 });
}

function createViz() {
  audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  const bc = window.butterchurn.default || window.butterchurn;
  size();
  viz = bc.createVisualizer(audioCtx, canvas, { width: canvas.width, height: canvas.height, pixelRatio: 1, textureRatio: 1 });
}

function show(name, blend = BLEND, record = true) {
  if (!viz || !allPresets[name]) return;
  viz.loadPreset(allPresets[name], blend);
  current = name; lastSwitch = performance.now();
  (window.__glowmix.log = window.__glowmix.log || []).push((record ? 'show ' : 'hist ') + name.slice(0, 20));
  if (record) { history = history.slice(0, histPos + 1); history.push(name); if (history.length > 200) history.shift(); histPos = history.length - 1; }
  describe(name, blend > 0);
  updateFav();
  store.set('last', name);
  window.__glowmix.preset = name;
}
function next() {
  if (histPos < history.length - 1) { histPos++; show(history[histPos], BLEND, false); }
  else show(nextFromBag());
}
function prev() {
  if (histPos > 0) { histPos--; show(history[histPos], BLEND, false); }
}

// ---------- audio ----------
// Android: GlowAudio.waveform() returns base64 of the latest 8-bit unsigned waveform (128 = silence) from
// android.media.audiofx.Visualizer on the output mix, so Spotify, YouTube and Bluetooth output all work.
const wave = new Uint8Array(FFT);
const levels = { timeByteArray: wave, timeByteArrayL: wave, timeByteArrayR: wave };
let quietSince = performance.now(), quietHintShown = false, lastEnergy = 0;

function readAndroid() {
  let b64 = '';
  try { b64 = window.GlowAudio.waveform(); } catch (e) { b64 = ''; }
  if (!b64) { wave.fill(128); return; }
  const s = atob(b64), n = s.length;
  const g = settings.gain;
  for (let i = 0; i < FFT; i++) {
    const v = s.charCodeAt(Math.floor(i * n / FFT)) - 128;
    wave[i] = Math.max(0, Math.min(255, 128 + v * g));
  }
}

let gainNode = null, srcNode = null, mediaStream = null, sourceName = '';
function connectStream(stream, name) {
  disconnectStream();
  mediaStream = stream; sourceName = name;
  srcNode = audioCtx.createMediaStreamSource(stream);
  gainNode = audioCtx.createGain(); gainNode.gain.value = settings.gain;
  srcNode.connect(gainNode);
  viz.connectAudio(gainNode);
  stream.getTracks().forEach((t) => t.addEventListener('ended', () => { if (mediaStream === stream) { disconnectStream(); toast('Audio sharing stopped'); if (!ANDROID) openStart(); } }));
  $('src-name').textContent = name;
}
function disconnectStream() {
  if (gainNode && viz) { try { viz.disconnectAudio(gainNode); } catch {} }
  if (mediaStream) mediaStream.getTracks().forEach((t) => t.stop());
  srcNode = gainNode = mediaStream = null;
}
async function useTab() {
  // Chrome needs video in the request; we drop it right away and keep only the audio.
  const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, systemAudio: 'include', selfBrowserSurface: 'exclude' });
  s.getVideoTracks().forEach((t) => { t.stop(); s.removeTrack(t); });
  if (!s.getAudioTracks().length) throw new Error('noaudio');
  connectStream(s, 'shared audio');
}
async function useMic() {
  const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  connectStream(s, 'the microphone');
}

// ---------- render loop ----------
let frames = 0;
function frame(t) {
  requestAnimationFrame(frame);
  if (!viz) return;
  if (ANDROID && !mediaStream) { readAndroid(); viz.render({ audioLevels: levels }); }
  else viz.render();
  frames++; window.__glowmix.frames = frames;
  if (ANDROID && !mediaStream && (frames & 7) === 0) {
    let e = 0; for (let i = 0; i < FFT; i += 8) e += Math.abs(wave[i] - 128);
    lastEnergy = e; window.__glowmix.energy = e;
    if (e > 40) { quietSince = t; }
    else if (!quietHintShown && t - quietSince > 12000 && started) { quietHintShown = true; toast('No sound yet. Play something in Spotify.'); }
  }
  if (settings.interval > 0 && t - lastSwitch > settings.interval * 1000) next();
}

// ---------- UI ----------
let uiTimer = 0;
function showUI(ms = UI_HIDE_MS) {
  $('ui').hidden = false; $('ui').classList.add('on'); $('caption').classList.remove('on'); $('caption').hidden = true;
  clearTimeout(uiTimer);
  uiTimer = setTimeout(hideUI, ms);
}
function hideUI() { if (!$('sheet').hidden) return; $('ui').classList.remove('on'); setTimeout(() => { if (!$('ui').classList.contains('on')) $('ui').hidden = true; }, 300); }
let toastTimer = 0;
function toast(msg, ms = 3000) {
  const el = $('toast'); el.textContent = msg; el.hidden = false; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.classList.remove('on'); setTimeout(() => (el.hidden = !el.classList.contains('on')), 300); }, ms);
}
function setBtn(id, icon, label) { const b = $(id); b.querySelector('i').textContent = icon; b.querySelector('b').textContent = label; }
function updateFav() { const f = favs.has(current); setBtn('b-fav', f ? '♥' : '♡', f ? 'Loved' : 'Love it'); $('b-fav').classList.toggle('lit', f); }
// While looks change by themselves the button offers to hold this one; while held it offers to start changing again.
function updateCycle() { const on = settings.interval > 0; setBtn('b-cycle', on ? '⏸' : '▶️', on ? 'Hold' : 'Keep changing'); $('b-cycle').classList.toggle('lit', !on); }
function counts() { $('fav-count').textContent = favs.size; $('hidden-count').textContent = hidden.size; renderChips(); }

function toggleFav() {
  if (!current) return;
  if (favs.has(current)) { favs.delete(current); toast('No longer loved'); } else { favs.add(current); toast('♥ Loved. Find your loved looks in Settings'); }
  store.set('favs', [...favs]); updateFav(); counts();
}
function hideCurrent() {
  if (!current) return;
  hidden.add(current); store.set('hidden', [...hidden]); counts();
  toast("🚫 Gone. You won't see that look again"); next();
}
let lastInterval = settings.interval || 20;
function toggleCycle() {
  if (settings.interval > 0) { lastInterval = settings.interval; settings.interval = 0; toast('⏸ Holding this look until you swipe'); }
  else { settings.interval = lastInterval || 20; lastSwitch = performance.now(); toast(`▶️ New look every ${label(INTERVALS, settings.interval)}`); }
  store.set('interval', settings.interval); updateCycle(); renderChips();
}

function openSheet() { $('sheet').hidden = false; $('sheet-bg').hidden = false; clearTimeout(uiTimer); counts(); refreshTitlesHint(); }
function closeSheet() { $('sheet').hidden = true; $('sheet-bg').hidden = true; showUI(); }
// Android Back: returns true if the page used it (closed something).
window.glowBack = function () {
  if (!$('sheet').hidden) { closeSheet(); return true; }
  if (!$('ui').hidden) { $('ui').classList.remove('on'); $('ui').hidden = true; return true; }
  return false;
};

function refreshTitlesHint() {
  const h = $('titles-hint');
  if (ANDROID && settings.titles && window.GlowAudio.hasTrackAccess && !window.GlowAudio.hasTrackAccess()) {
    h.hidden = false; h.innerHTML = 'Song titles need notification access. <a href="#" id="grant-titles">Allow it</a>';
    $('grant-titles').onclick = (e) => { e.preventDefault(); window.GlowAudio.requestTrackAccess(); };
  } else if (!ANDROID && settings.titles) {
    h.hidden = false; h.textContent = 'In a browser, titles show only when the page can see them (not for a shared tab).';
  } else h.hidden = true;
}

// Called by the Android app when the playing track changes.
let lastTrack = '';
window.glowTrack = function (title, artist) {
  const label = [title, artist].filter(Boolean).join(' — ');
  if (!label || label === lastTrack) return;
  lastTrack = label;
  $('track-name').textContent = label;
  window.__glowmix.track = label;
  if (settings.titles && viz && started) { try { viz.launchSongTitleAnim(label); } catch {} }
};
window.glowAccessChanged = refreshTitlesHint;

// Gestures: tap toggles controls, horizontal swipe changes preset.
let down = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener('pointerup', (e) => {
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { dx < 0 ? next() : prev(); showUI(); return; }
  if (Math.abs(dx) < 12 && Math.abs(dy) < 12) { if ($('ui').hidden) showUI(); else hideUI(); }
});
document.addEventListener('mousemove', () => { if (!ANDROID && started && $('sheet').hidden) showUI(); });
$('ui').addEventListener('pointerdown', () => showUI());

$('b-next').onclick = () => { next(); showUI(); };
$('e-next').onclick = () => { next(); showUI(); };
$('e-prev').onclick = () => { prev(); showUI(); };
$('b-prev').onclick = () => { prev(); showUI(); };
$('b-fav').onclick = () => { toggleFav(); showUI(); };
$('b-hide').onclick = () => { hideCurrent(); showUI(); };
$('b-cycle').onclick = () => { toggleCycle(); showUI(); };
$('b-menu').onclick = openSheet;
$('b-full').onclick = toggleFull;
$('sheet-close').onclick = closeSheet;
$('sheet-bg').onclick = closeSheet;
function toggleFull() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || !started) return;
  const k = e.key;
  if (k === 'ArrowRight' || k === ' ') { next(); e.preventDefault(); }
  else if (k === 'ArrowLeft') prev();
  else if (k === 'f' || k === 'F') toggleFav();
  else if (k === 'x' || k === 'X') hideCurrent();
  else if (k === 'c' || k === 'C') toggleCycle();
  else if (k === 'Enter') toggleFull();
  else if (k === 's' || k === 'S') { $('sheet').hidden ? openSheet() : closeSheet(); }
  else if (k === 'h' || k === 'H') { $('ui').hidden ? showUI() : hideUI(); }
  else if (k === 'Escape' && !$('sheet').hidden) closeSheet();
});

// Settings controls: tappable chips, each saying in words what it does.
const INTERVALS = [[10, '10 s'], [20, '20 s'], [30, '30 s'], [60, '1 min'], [0, 'Only when I swipe']];
const label = (opts, v) => (opts.find((o) => o[0] === v) || [v, String(v)])[1];
const CHIPS = {
  's-interval': { key: 'interval', opts: () => INTERVALS,
    after: () => { lastSwitch = performance.now(); if (settings.interval) lastInterval = settings.interval; updateCycle(); } },
  's-pack': { key: 'pack', opts: () => [['best', `Crowd favourites (${bestNames.length})`], ['all', `All of them (${Object.keys(allPresets).length})`], ['fav', `Just my loved ones (${favs.size})`]],
    after: () => { bag = []; if (settings.pack === 'fav' && !favs.size) toast('Nothing loved yet: tap ♡ Love it on looks you like'); next(); } },
  's-quality': { key: 'quality', opts: () => [['low', 'Smooth · saves battery'], ['mid', 'Balanced'], ['high', 'Crisp']], after: size },
  's-asource': { key: 'asource', opts: () => [['phone', 'What my phone plays'], ['mic', 'The microphone (music in the room)']], after: applyAndroidSource },
};
function renderChips() {
  for (const [id, c] of Object.entries(CHIPS)) {
    const box = $(id); if (!box) continue;
    box.innerHTML = '';
    for (const [v, text] of c.opts()) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip' + (settings[c.key] === v ? ' on' : ''); b.textContent = text; b.dataset.value = v;
      b.setAttribute('aria-pressed', settings[c.key] === v);
      b.onclick = () => { if (settings[c.key] === v) return; settings[c.key] = v; store.set(c.key, v); renderChips(); c.after && c.after(); };
      box.appendChild(b);
    }
  }
}
$('s-gain').value = settings.gain;
$('s-gain').oninput = () => { settings.gain = +$('s-gain').value; store.set('gain', settings.gain); if (gainNode) gainNode.gain.value = settings.gain; };
$('s-captions').checked = settings.captions;
$('s-captions').onchange = () => { settings.captions = $('s-captions').checked; store.set('captions', settings.captions); };
$('s-titles').checked = settings.titles;
$('s-titles').onchange = () => { settings.titles = $('s-titles').checked; store.set('titles', settings.titles); refreshTitlesHint(); };
$('s-unhide').onclick = () => { hidden.clear(); store.set('hidden', []); counts(); toast('All presets are back'); };
$('s-source').onclick = () => { closeSheet(); disconnectStream(); openStart(); };
$('share-link').onclick = async (e) => {
  e.preventDefault();
  const url = window.GLOWMIX_SHARE_URL || location.href.split('#')[0];
  if (ANDROID && window.GlowAudio.share) return window.GlowAudio.share(url);
  if (navigator.share) { try { await navigator.share({ title: 'Glowmix', url }); } catch {} }
  else { try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast(url, 6000); } }
};

async function applyAndroidSource() {
  if (!ANDROID) return;
  if (settings.asource === 'mic') {
    try { await useMic(); toast('Listening through the microphone'); }
    catch (e) { log('mic failed', e); toast("Couldn't open the microphone"); settings.asource = 'phone'; store.set('asource', 'phone'); renderChips(); }
  } else { disconnectStream(); }
}

// ---------- start ----------
function openStart() {
  started = false;
  $('start').hidden = false; $('start-err').hidden = true;
  const canTab = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !/Android|iPhone|iPad/i.test(navigator.userAgent);
  $('src-tab').hidden = !canTab; $('tab-hint').hidden = !canTab;
  const apk = /Android/i.test(navigator.userAgent) && !ANDROID && location.protocol === 'https:';
  $('get-apk').hidden = !apk; $('apk-hint').hidden = !apk;
}
function begin() {
  $('start').hidden = true; started = true; quietSince = performance.now();
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  showUI(store.get('seen', false) ? UI_HIDE_MS : 8000);   // a longer first look at the buttons
  store.set('seen', true);
}
async function pick(fn) {
  try { if (audioCtx.state === 'suspended') await audioCtx.resume(); await fn(); begin(); }
  catch (e) {
    log('source failed', e);
    const el = $('start-err'); el.hidden = false;
    el.textContent = e && e.message === 'noaudio' ? 'No audio came with that share. Try again and switch on "Share tab audio".'
      : e && e.name === 'NotAllowedError' ? 'Permission was declined. Try again, or pick another option.'
      : "That didn't work here. Try another option.";
  }
}
$('src-tab').onclick = () => pick(useTab);
$('src-mic').onclick = () => pick(useMic);
$('src-demo').onclick = () => { sourceName = 'nothing (demo)'; $('src-name').textContent = sourceName; begin(); };

window.__glowmix = { frames: 0, preset: null, energy: 0, track: '', next, prev, android: ANDROID };

function init() {
  if (!window.butterchurn) { document.body.innerHTML = '<p class="fatal">Glowmix failed to load. Please reload.</p>'; return; }
  const canGL = !!document.createElement('canvas').getContext('webgl2');
  if (!canGL) { document.body.innerHTML = '<p class="fatal">Glowmix needs WebGL 2, which this browser doesn\'t offer. Try a recent Chrome, Edge, Firefox or Safari.</p>'; return; }
  loadPresetLibs();
  createViz();
  const last = store.get('last', null);
  show(last && allPresets[last] && !hidden.has(last) ? last : nextFromBag(), 0);
  updateCycle(); counts(); renderChips();
  $('src-row').hidden = ANDROID; $('android-src').hidden = !ANDROID;
  document.querySelectorAll('.desktop-only').forEach((el) => (el.hidden = ANDROID || /Android|iPhone|iPad/i.test(navigator.userAgent)));
  window.addEventListener('resize', size);
  // Extra2 loads deferred; fold it in once it arrives.
  window.addEventListener('load', () => { const n = Object.keys(allPresets).length; loadPresetLibs(); renderChips(); log('presets', n, '->', Object.keys(allPresets).length); });
  requestAnimationFrame(frame);
  if (ANDROID) { begin(); if (settings.asource === 'mic') applyAndroidSource(); }
  else openStart();
}
init();
