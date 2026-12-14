// Glowmix: two kinds of looks fed by one sound analysis.
//   Clear looks (clear.js): our own WebGL visuals with a direct link to the music (bars, scope, bass bloom…).
//   Dreamy looks: MilkDrop presets run by Butterchurn.
// Sound comes from the Android app's output-mix capture (window.GlowAudio) or, in a browser, a shared tab or the
// microphone; or a built-in demo beat.
'use strict';

const $ = (id) => document.getElementById(id);
const ANDROID = typeof window.GlowAudio !== 'undefined';
const FFT = 1024;
const BLEND = 2.7;            // seconds of crossfade between Dreamy looks
const ENGINE_FADE = 800;      // ms of crossfade between the two engines
const UI_HIDE_MS = 3500;
const S = window.GlowSound, CL = window.GlowClear;

const store = {
  get(k, d) { try { const v = localStorage.getItem('glowmix.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('glowmix.' + k, JSON.stringify(v)); } catch {} },
};
const settings = {
  interval: store.get('interval', 20),
  pack: ['fav', 'plain', 'fancy'].includes(store.get('pack2', 'clear')) ? store.get('pack2', 'clear') : 'clear',   // 'clear' = all of Glowmix's own looks
  bonus: store.get('bonus', 'off'),   // MilkDrop classics, opt-in (Ari, #visualizer 6999): off | menu | rotation
  quality: store.get('quality', 'auto'),
  palette: store.get('palette', 'look'),
  gain: store.get('gain', 1),
  delay: store.get('delay', 'auto'),
  titles: store.get('titles', true),
  captions: store.get('captions', true),
  asource: store.get('asource', 'phone'),
};
const STORE_KEY = { pack: 'pack2' };
let favs = new Set(store.get('favs', []));
let hidden = new Set(store.get('hidden', []));

function log(...a) { console.log('[glowmix]', ...a); }

// ---------- looks ----------
// A look id is "clear:<id>" for our own looks, or a MilkDrop preset's name.
const isClear = (id) => typeof id === 'string' && id.startsWith('clear:');
let clearIds = [];
// Built-in looks, then the ones you made. (Stereo Scope is left out on phones, which capture in mono.)
const refreshClearIds = () => { clearIds = CL.LOOKS.filter((l) => !(l.stereo && ANDROID) && l.id !== 'draft').map((l) => 'clear:' + l.id); };
refreshClearIds();
const lib = (g) => { const m = window[g]; if (!m) return {}; const c = m.default || m; return c.getPresets ? c.getPresets() : {}; };
let allPresets = {};
let bestNames = [];
function loadPresetLibs() {
  const base = lib('butterchurnPresets'), extra = lib('butterchurnPresetsExtra'), extra2 = lib('butterchurnPresetsExtra2');
  allPresets = Object.assign({}, extra2, extra, base);
  bestNames = Object.keys(Object.assign({}, base, extra));
}
// The Dreamy pack: the community favourites minus the ones that barely listen to the music (Ari's goal: the picture
// should intuitively match the sound). Those stay under Everything.
const listens = (id) => !(looks[id] && looks[id].r && looks[id].r.some(([b]) => b === 'none'));
const dreamy = () => bestNames.filter(listens);
const exists = (id) => isClear(id) ? clearIds.includes(id) : !!allPresets[id];
const bonusOn = () => settings.bonus !== 'off';
function packIds(pack) {
  if (pack === 'clear') return clearIds.concat(settings.bonus === 'rotation' ? dreamy() : []);
  if (pack === 'milk') return bonusOn() ? dreamy() : [];
  if (pack === 'fav') return [...favs].filter(exists).filter((id) => isClear(id) || bonusOn());
  if (pack === 'plain') return clearIds.filter((id) => group(id) === 0);
  if (pack === 'fancy') return clearIds.filter((id) => group(id) === 1);
  if (pack === 'mine') return clearIds.filter((id) => group(id) === 2);
  return clearIds.slice();
}
// What you can reach at all: the built-in looks, plus the bonus pack when it's switched on.
const reachable = () => clearIds.concat(bonusOn() ? dreamy() : []);
// One order everywhere: the Looks menu, swiping, Next/Back and automatic changes (Ari, #visualizer 6984).
// Clear looks in their own order, then the rest by name.
// Classic (plain) looks first, then Scenes (fancy), then the ones you made, then the bonus pack by name.
const group = (id) => !isClear(id) ? 3 : CL.look(id.slice(6)) && CL.look(id.slice(6)).mine ? 2 : CL.fancy(id.slice(6)) ? 1 : 0;
function ordered(ids) {
  return ids.slice().sort((a, b) => (group(a) - group(b)) ||
    (isClear(a) ? clearIds.indexOf(a) - clearIds.indexOf(b) : lookName(a).localeCompare(lookName(b))));
}
function pool() {
  let ids = ordered(packIds(settings.pack)).filter((n) => !hidden.has(n));
  if (!ids.length) ids = clearIds.concat(Object.keys(allPresets)).filter((n) => !hidden.has(n));
  if (!ids.length) ids = clearIds.slice();
  return ids;
}
// Shuffle bag: every look in the pool once before any repeats; history for Back.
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
// looks.json gives each preset a plain name, what in the music moves it, and its thumbnail (tools/looks/).
let looks = {};
fetch('looks.json').then((r) => r.ok ? r.json() : {}).then((j) => { looks = j || {}; bag = []; renderChips(); if (current) describe(current, false); if (!$('picker').hidden) renderPicker(); }).catch(() => {});
const BAND = { beat: ['💥', 'beat'], bass: ['🥁', 'bass'], mid: ['🎹', 'mids'], treb: ['✨', 'highs'] };
const EFFECT = { zoom: 'zooms', spin: 'spins', shapes: 'shapes', ribbons: 'ribbons', glow: 'glow', colour: 'colours', drift: 'drifts',
  sway: 'sways', stretch: 'stretches', waveform: 'wave', border: 'frame', trails: 'trails', echo: 'echo', grid: 'grid', wobble: 'wobbles' };
function lookName(id) {
  if (isClear(id)) { const l = CL.look(id.slice(6)); return l ? l.name : id; }
  return (looks[id] && looks[id].n) || id.replace(/^[_$\s]+/, '').replace(/^.*? - /, '');
}
function reactTags(id) {
  if (isClear(id)) { const l = CL.look(id.slice(6)); return l ? l.tags.map((t) => t === '{colour}' ? CL.colourTag(l.id) : t) : []; }
  const byBand = new Map();   // one tag per band: "💥 beat → shapes, ribbons"
  for (const [band, eff] of (looks[id] && looks[id].r) || []) byBand.set(band, [...(byBand.get(band) || []), EFFECT[eff] || eff]);
  return [...byBand].map(([band, effs]) => {
    if (band === 'sound') return '〰 draws the sound';
    if (band === 'none') return '🌊 moves by itself';
    const [icon, word] = BAND[band] || ['🎵', band];
    return `${icon} ${word} → ${effs.join(', ')}`;
  });
}
let captionTimer = 0;
function caption(build, ms = 3200) {
  const c = $('caption'); c.innerHTML = ''; build(c);
  c.hidden = false; c.classList.add('on'); clearTimeout(captionTimer);
  captionTimer = setTimeout(() => { c.classList.remove('on'); setTimeout(() => (c.hidden = !c.classList.contains('on')), 400); }, ms);
}
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
function describe(id, announce) {
  $('preset-name').textContent = lookName(id);
  $('preset-name').title = isClear(id) ? '' : id;
  const tags = reactTags(id);
  $('reacts').innerHTML = ''; for (const t of tags) $('reacts').appendChild(el('span', t));
  if (announce && settings.captions && $('ui').hidden && started)
    caption((c) => { c.appendChild(el('b', lookName(id))); if (tags.length) c.appendChild(el('span', tags.join('  ·  '))); });
  window.__glowmix.name = lookName(id); window.__glowmix.tags = tags;
}

// ---------- engines ----------
const canvas = $('c'), canvas2 = $('c2');
let audioCtx = null, viz = null, lastSwitch = 0, started = false;
let engine = null, engineSwitchT = -1e9;   // 'clear' | 'dreamy'
// Automatic detail: start sharp, step down while the frame rate is poor, back up when there's room.
let autoRatio = Math.min(window.devicePixelRatio || 1, 1.5);
const qualityRatio = () => settings.quality === 'auto' ? autoRatio : ({ low: 0.6, mid: 1, high: Math.min(window.devicePixelRatio || 1, 2) })[settings.quality] || 1;
let fpsT = 0, fpsFrames = 0;
function adaptQuality(t) {
  if (!fpsT) { fpsT = t; fpsFrames = frames; return; }
  if (t - fpsT < 2500) return;
  const fps = (frames - fpsFrames) * 1000 / (t - fpsT); fpsT = t; fpsFrames = frames; window.__glowmix.fps = Math.round(fps);
  if (settings.quality !== 'auto' || document.hidden) return;
  const top = Math.min(window.devicePixelRatio || 1, 1.5);
  if (fps < 42 && autoRatio > 0.45) { autoRatio = Math.max(0.45, autoRatio * 0.8); size(); log('detail down', autoRatio.toFixed(2), Math.round(fps) + ' fps'); }
  else if (fps > 57 && autoRatio < top) { autoRatio = Math.min(top, autoRatio * 1.1); size(); }
}

function size() {
  const w = window.innerWidth, h = window.innerHeight, r = qualityRatio();
  for (const c of [canvas, canvas2]) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
  if (viz) viz.setRendererSize(canvas.width, canvas.height, { pixelRatio: 1, textureRatio: 1 });
}
function createViz() {
  audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  const bc = window.butterchurn.default || window.butterchurn;
  size();
  viz = bc.createVisualizer(audioCtx, canvas, { width: canvas.width, height: canvas.height, pixelRatio: 1, textureRatio: 1 });
  CL.init(canvas2);
}
function setEngine(e) {
  if (engine === e) return false;
  engine = e; engineSwitchT = performance.now();
  canvas.classList.toggle('off', e !== 'dreamy'); canvas2.classList.toggle('off', e !== 'clear');
  return true;
}

function show(id, blend = BLEND, record = true) {
  if (!viz || !exists(id)) return;
  const t = performance.now();
  if (isClear(id)) {
    const changed = setEngine('clear');
    CL.show(id.slice(6), t, !changed && blend > 0);
  } else {
    const changed = setEngine('dreamy');
    viz.loadPreset(allPresets[id], changed ? 0 : blend);
  }
  current = id; lastSwitch = t; beatsSince = 0;
  (window.__glowmix.log = window.__glowmix.log || []).push((record ? 'show ' : 'hist ') + id.slice(0, 20));
  if (record) { history = history.slice(0, histPos + 1); history.push(id); if (history.length > 200) history.shift(); histPos = history.length - 1; }
  describe(id, blend > 0);
  updateFav();
  store.set('last', id);
  window.__glowmix.preset = id;
  if (!$('info').hidden) openInfo(id);
}
function step(d) {
  const p = pool(); if (!p.length) return;
  const i = p.indexOf(current);
  show(p[i < 0 ? 0 : (i + d + p.length) % p.length]);
}
function next() { step(1); }
function prev() { step(-1); }

// ---------- audio ----------
// Every source ends up as one 8-bit waveform (128 = silence) per frame: GlowSound analyses it for the clear looks,
// and Butterchurn gets the same samples (scaled by the Gentle/Wild slider).
const raw = new Uint8Array(FFT), forViz = new Uint8Array(FFT);
const levels = { timeByteArray: forViz, timeByteArrayL: forViz, timeByteArrayR: forViz };
let quietSince = performance.now(), quietHintShown = false, demo = false;

function readAndroid(out) {
  let b64 = '';
  try { b64 = window.GlowAudio.waveform(); } catch (e) { b64 = ''; }
  if (!b64) { out.fill(128); return; }
  const s = atob(b64), n = s.length;
  for (let i = 0; i < FFT; i++) out[i] = s.charCodeAt(Math.floor(i * n / FFT));
}

// Demo beat: 120 bpm kick, snare, hats, a bass line and an arpeggio, synthesised on the fly.
function noise(x) { const s = Math.sin(x * 12.9898) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; }
function demoWave(t, out) {
  const beat = 0.5, RATE = 48000, base = t / 1000;
  const bassNotes = [55, 55, 65.41, 49], arp = [440, 554.37, 659.25, 880, 659.25, 554.37];
  for (let i = 0; i < FFT; i++) {
    const tt = base + i / RATE, n = Math.floor(tt / beat), ph = tt - n * beat;
    let v = Math.sin(2 * Math.PI * (48 * ph + 2.2 * (1 - Math.exp(-ph * 28)))) * Math.exp(-ph * 7) * 0.8;   // kick
    if (n % 2 === 1) v += (noise(tt * 9000) * 0.4 + Math.sin(2 * Math.PI * 190 * ph) * 0.25) * Math.exp(-ph * 14);   // snare
    const ph2 = (tt + beat / 2) % beat; v += noise(tt * 17000) * Math.exp(-ph2 * 45) * 0.18;   // hats
    const bn = bassNotes[Math.floor(tt / (beat * 4)) % 4]; v += Math.sin(2 * Math.PI * bn * tt) * 0.3 * (0.55 + 0.45 * Math.exp(-ph * 3));
    const q = beat / 4, an = Math.floor(tt / q), aph = tt - an * q;
    v += Math.sin(2 * Math.PI * arp[an % arp.length] * tt) * Math.exp(-aph * 9) * 0.14 * (0.6 + 0.4 * Math.sin(tt * 0.4));
    out[i] = Math.max(0, Math.min(255, 128 + v * 80));
  }
}

// Holding the picture back for slow (Bluetooth) speakers: a short history of waveforms; play the one from DELAY ms ago.
const ring = Array.from({ length: 48 }, () => ({ t: -1e9, w: new Uint8Array(FFT).fill(128) }));
let ringPos = 0, btRoute = false;
function delayMs() { return settings.delay === 'auto' ? (btRoute ? 200 : 0) : +settings.delay || 0; }
function delayed(t) {
  ringPos = (ringPos + 1) % ring.length; ring[ringPos].t = t; ring[ringPos].w.set(raw);
  const d = delayMs();
  if (!d) return raw;
  let best = null;
  for (const r of ring) if (r.t <= t - d && (!best || r.t > best.t)) best = r;
  return best ? best.w : ring[(ringPos + 1) % ring.length].w;
}

let srcNode = null, analyser = null, anL = null, anR = null, mediaStream = null, sourceName = '';
const rawL = new Uint8Array(FFT), rawR = new Uint8Array(FFT);
let stereoPeak = 0.1;
function connectStream(stream, name) {
  disconnectStream();
  mediaStream = stream; sourceName = name; demo = false;
  srcNode = audioCtx.createMediaStreamSource(stream);
  analyser = audioCtx.createAnalyser(); analyser.fftSize = FFT;
  srcNode.connect(analyser);
  // Left and right too, for the Stereo Scope.
  const split = audioCtx.createChannelSplitter(2); srcNode.connect(split);
  anL = audioCtx.createAnalyser(); anL.fftSize = FFT; anR = audioCtx.createAnalyser(); anR.fftSize = FFT;
  split.connect(anL, 0); split.connect(anR, 1);
  stream.getTracks().forEach((t) => t.addEventListener('ended', () => { if (mediaStream === stream) { disconnectStream(); toast('Audio sharing stopped'); if (!ANDROID) openStart(); } }));
  $('src-name').textContent = name;
}
function disconnectStream() {
  if (srcNode) { try { srcNode.disconnect(); } catch {} }
  if (mediaStream) mediaStream.getTracks().forEach((t) => t.stop());
  srcNode = analyser = anL = anR = mediaStream = null; S.waveL = S.waveR = null;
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
let frames = 0, beatsSince = 0;
function frame(t) {
  requestAnimationFrame(frame);
  if (!viz) return;
  if (analyser) analyser.getByteTimeDomainData(raw);
  else if (demo) demoWave(t, raw);
  else if (ANDROID) readAndroid(raw);
  else raw.fill(128);
  const w = delayed(t);
  S.gain = settings.gain;
  S.update(w, t);
  if (anL) {
    anL.getByteTimeDomainData(rawL); anR.getByteTimeDomainData(rawR);
    S.waveL = S.waveL || new Float32Array(256); S.waveR = S.waveR || new Float32Array(256);
    for (let i = 0; i < 256; i++) { S.waveL[i] = (rawL[i * 4] - 128) / 128; S.waveR[i] = (rawR[i * 4] - 128) / 128; }
  } else if (demo) {
    // The demo beat is mono; give it a little width so the Stereo Scope has something to show.
    S.waveL = S.waveL || new Float32Array(256); S.waveR = S.waveR || new Float32Array(256);
    for (let i = 0; i < 256; i++) { const m = S.wave[i], sd = S.wave[(i + 37) % 256] * 0.35; S.waveL[i] = m + sd; S.waveR[i] = m - sd; }
  }
  if (S.waveL) {
    // Scale the stereo pair so the Stereo Scope fills its space whatever the volume.
    let pk = 0.02; for (let i = 0; i < 256; i++) pk = Math.max(pk, Math.abs(S.waveL[i]), Math.abs(S.waveR[i]));
    stereoPeak = pk > stereoPeak ? pk : stereoPeak * 0.995 + pk * 0.005;
    const k = 0.9 / stereoPeak; for (let i = 0; i < 256; i++) { S.waveL[i] *= k; S.waveR[i] *= k; }
  }
  const g = settings.gain;
  // Dreamy looks judge loudness against their own running average; exaggerating the hits makes them punch on the beat.
  const punch = g * (0.75 + 0.5 * S.hit + 0.35 * S.bassHit);
  for (let i = 0; i < FFT; i++) forViz[i] = Math.max(0, Math.min(255, 128 + (w[i] - 128) * punch));
  const fading = t - engineSwitchT < ENGINE_FADE + 100;
  if (engine === 'dreamy' || fading) viz.render({ audioLevels: levels });
  if (engine === 'clear' || fading) CL.render(S, t);
  frames++; window.__glowmix.frames = frames; adaptQuality(t);
  if ((frames & 7) === 0) {
    let e = 0; for (let i = 0; i < FFT; i += 8) e += Math.abs(raw[i] - 128);
    window.__glowmix.energy = e; window.__glowmix.beats = S.beats;
    if (e > 40) quietSince = t;
    else if (ANDROID && !mediaStream && !quietHintShown && t - quietSince > 12000 && started) { quietHintShown = true; toast('No sound yet. Play something in Spotify.'); }
  }
  // Change look on a beat once the time is up (or 4 s later if no beat comes), so changes land with the music.
  // Changes land on a beat; with the tempo locked, on a multiple of 8 beats since the last change, so they keep
  // following the song's phrases (or 6 s late at most).
  if (S.onBeat) beatsSince++;
  const due = settings.interval > 0 && t - lastSwitch > settings.interval * 1000;
  if (due && ((S.onBeat && (!S.tempo || beatsSince % 8 === 0)) || t - lastSwitch > settings.interval * 1000 + 6000)) next();
  // A new song gets a new look, on its first beat (or after 3 s).
  else if (newSong && ((S.onBeat && t - newSong > 300) || t - newSong > 3000)) { newSong = 0; next(); }
}

// ---------- UI ----------
let uiTimer = 0;
const anySheet = () => ['sheet', 'picker', 'info', 'allow', 'editor'].some((s) => !$(s).hidden);
function showUI(ms = UI_HIDE_MS) {
  $('ui').hidden = false; $('ui').classList.add('on'); $('caption').classList.remove('on'); $('caption').hidden = true;
  clearTimeout(uiTimer);
  uiTimer = setTimeout(hideUI, ms);
}
function hideUI() { if (anySheet()) return; $('ui').classList.remove('on'); setTimeout(() => { if (!$('ui').classList.contains('on')) $('ui').hidden = true; }, 300); }
let toastTimer = 0;
function toast(msg, ms = 3000) {
  const e = $('toast'); e.textContent = msg; e.hidden = false; e.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { e.classList.remove('on'); setTimeout(() => (e.hidden = !e.classList.contains('on')), 300); }, ms);
}
function setBtn(id, icon, label) { const b = $(id); b.querySelector('i').textContent = icon; b.querySelector('b').textContent = label; }
function updateFav() { const f = favs.has(current); setBtn('b-fav', f ? '♥' : '♡', f ? 'Loved' : 'Love it'); $('b-fav').classList.toggle('lit', f); }
// While looks change by themselves the button offers to hold this one; while held it offers to start changing again.
function updateCycle() { const on = settings.interval > 0; setBtn('b-cycle', on ? '⏸' : '▶', on ? 'Hold' : 'Resume'); $('b-cycle').classList.toggle('lit', !on); }
function counts() { $('fav-count').textContent = favs.size; $('hidden-count').textContent = hidden.size; renderChips(); }

function toggleFav(id = current) {
  if (!id) return;
  if (favs.has(id)) { favs.delete(id); toast('No longer loved'); } else { favs.add(id); toast('♥ Loved. Find your loved looks under Looks'); }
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

function openSheet(id) {
  for (const s of ['sheet', 'picker', 'info', 'allow', 'editor']) $(s).hidden = s !== id;
  $('sheet-bg').hidden = false; clearTimeout(uiTimer);
  if (id === 'sheet') { counts(); refreshTitlesHint(); }
}
function closeSheet() {
  if (!$('editor').hidden && current === 'clear:draft') { CL.removeLook('draft'); current = null; if (edPrevLook && exists(edPrevLook)) show(edPrevLook); else next(); }
  for (const s of ['sheet', 'picker', 'info', 'allow', 'editor']) $(s).hidden = true; $('sheet-bg').hidden = true; showUI(); }
// Android Back: returns true if the page used it (closed something).
window.glowBack = function () {
  if (!$('info').hidden && infoFrom === 'picker') { openPicker(); return true; }
  if (anySheet()) { closeSheet(); return true; }
  if (!$('ui').hidden) { $('ui').classList.remove('on'); $('ui').hidden = true; return true; }
  return false;
};

// ---------- look picker ----------
let pickTab = null;
const TABS = () => [['clear', `All (${clearIds.length})`], ['plain', `Classic (${packIds('plain').length})`], ['fancy', `Scenes (${packIds('fancy').length})`]]
  .concat(packIds('mine').length ? [['mine', `Yours (${packIds('mine').length})`]] : []).concat([['fav', `♥ Loved (${packIds('fav').length})`]]).concat(bonusOn() ? [['milk', `Bonus: MilkDrop classics (${dreamy().length})`]] : []);
function openPicker() {
  if (!pickTab || (pickTab === 'milk' && !bonusOn())) pickTab = isClear(current) || !bonusOn() ? 'clear' : 'milk';
  openSheet('picker'); renderPicker();
  const cur = $('pk-grid').querySelector('.on'); if (cur) cur.scrollIntoView({ block: 'center' });
}
function thumbStyle(id) {
  if (isClear(id)) {
    const L = CL.look(id.slice(6));
    if (L && L.mine) { const c = (CL.PALETTES[L.pal] || CL.PALETTES.glow).c; return `background:linear-gradient(135deg,${c[0]},${c[1]} 55%,${c[2]})`; }
    const built = CL.LOOKS.filter((l) => !l.mine), i = built.findIndex((l) => 'clear:' + l.id === id), n = built.length;
    return `background-image:url(clear-thumbs.jpg);background-size:${n * 100}% 100%;background-position:${n > 1 ? i / (n - 1) * 100 : 0}% 0`; }
  const t = looks[id] && looks[id].t; if (t == null) return '';
  const cols = 20, rows = Math.ceil(Object.keys(allPresets).length / cols) || 19;
  return `background-image:url(thumbs.jpg);background-size:${cols * 100}% ${rows * 100}%;background-position:${(t % cols) / (cols - 1) * 100}% ${Math.floor(t / cols) / (rows - 1) * 100}%`;
}
function renderPicker() {
  const box = $('pk-tabs'); box.innerHTML = '';
  const q = $('pk-search').value.trim().toLowerCase();
  for (const [v, text] of TABS()) {
    const b = el('button', text, 'chip' + (pickTab === v && !q ? ' on' : '')); b.type = 'button';
    b.onclick = () => { pickTab = v; $('pk-search').value = ''; renderPicker(); $('pk-grid').scrollTop = 0; };
    box.appendChild(b);
  }
  let ids = q ? reachable() : pickTab === 'clear' ? clearIds.slice() : packIds(pickTab);
  if (q) ids = ids.filter((id) => (lookName(id) + ' ' + reactTags(id).join(' ') + (isClear(id) ? ' clear' : ' ' + id)).toLowerCase().includes(q));
  if (!q) ids = ordered(ids);
  const grid = $('pk-grid'); grid.innerHTML = '';
  if (!ids.length) grid.appendChild(el('p', pickTab === 'fav' && !q ? 'Nothing loved yet: tap ♡ Love it on looks you like.' : 'No looks match.', 'hint'));
  const frag = document.createDocumentFragment();
  if (!q && (pickTab === 'clear' || pickTab === 'mine')) {
    const make = el('div', null, 'pk pk-make'), mb = el('button', null, 'pk-pick'); mb.type = 'button';
    mb.append(el('span', '＋', 'th'), el('b', 'Make your own'), el('small', 'Write a look, or ask an AI to'));
    mb.onclick = () => openEditor(null); make.appendChild(mb); frag.appendChild(make);
  }
  for (const id of ids) {
    const card = el('div', null, 'pk' + (id === current ? ' on' : '') + (hidden.has(id) ? ' gone' : ''));
    const pickBtn = el('button', null, 'pk-pick'); pickBtn.type = 'button';
    const th = el('span', null, 'th'); th.setAttribute('style', thumbStyle(id));
    if (favs.has(id)) th.appendChild(el('i', '♥', 'heart'));
    pickBtn.append(th, el('b', lookName(id)), el('small', reactTags(id)[0] || ''));
    pickBtn.onclick = () => { if (hidden.has(id)) { hidden.delete(id); store.set('hidden', [...hidden]); } show(id); closeSheet(); };
    const info = el('button', 'ⓘ', 'pk-info'); info.type = 'button'; info.setAttribute('aria-label', 'How ' + lookName(id) + ' works');
    info.onclick = () => openInfo(id, 'picker');
    card.append(pickBtn, info); frag.appendChild(card);
  }
  grid.appendChild(frag);
}
$('pk-search').addEventListener('input', renderPicker);

// ---------- how it works ----------
let infoFrom = null, infoId = null;
function openInfo(id = current, from = null) {
  if (!id) return;
  if (from !== null || $('info').hidden) infoFrom = from;
  infoId = id;
  $('info-title').textContent = lookName(id);
  const body = $('info-body');
  const L = isClear(id) ? CL.look(id.slice(6)) : null;
  body.innerHTML = (L ? window.GlowExplain.clear(L) : window.GlowExplain.dreamy(id, allPresets[id] || {}, { tags: reactTags(id), r: (looks[id] && looks[id].r) || [] }));
  const bar = el('div', null, 'info-actions');
  if (id !== current) { const b = el('button', '▶ Show this look', 'small'); b.onclick = () => { show(id); closeSheet(); }; bar.appendChild(b); }
  const f = el('button', favs.has(id) ? '♥ Loved' : '♡ Love it', 'small'); f.onclick = () => { toggleFav(id); f.textContent = favs.has(id) ? '♥ Loved' : '♡ Love it'; };
  bar.appendChild(f);
  const L2 = isClear(id) && CL.look(id.slice(6));
  if (L2 && L2.mine) {
    const e = el('button', '✎ Edit', 'small'); e.onclick = () => openEditor(id.slice(6)); bar.appendChild(e);
    const sh = el('button', '🔗 Share', 'small'); sh.onclick = () => shareLook(L2); bar.appendChild(sh);
  } else if (L2) {
    const e = el('button', '✎ Remix', 'small'); e.onclick = () => openEditor(id.slice(6), true); bar.appendChild(e);
  }
  if (L2) body.insertBefore(colourRow(id.slice(6)), body.firstChild);
  if (infoFrom === 'picker') { const b = el('button', '‹ All looks', 'small'); b.onclick = openPicker; bar.prepend(b); }
  body.prepend(bar);
  openSheet('info'); body.scrollTop = 0;
}

// ---------- colours per look ----------
// Each look can have its own palette (Ari 7014: "color configuration at the look level"); Settings → Colours can still
// put one palette on every look.
let lookPal = store.get('lookPal', {});
function applyLookPals() { for (const [id, p] of Object.entries(lookPal)) CL.setLookPalette(id, p); }
function colourRow(lid) {
  const wrap = el('div', null, 'info-colours'), chips = el('div', null, 'chips');
  wrap.append(el('div', 'Colours for this look', 'label'), chips);
  const draw = () => {
    chips.innerHTML = ''; const curP = CL.palName(lid);
    for (const [k, P] of Object.entries(CL.PALETTES)) {
      const b = el('button', P.name, 'chip swatch' + (k === curP ? ' on' : '')); b.type = 'button';
      b.style.setProperty('--sw', `linear-gradient(90deg,${P.c.join(',')})`);
      b.onclick = () => {
        const L = CL.look(lid);
        if (L && L.mine) { L.pal = k; const r = mine.find((x) => x.id === lid); if (r) { r.pal = k; saveMine(); } }
        else { lookPal[lid] = k; store.set('lookPal', lookPal); CL.setLookPalette(lid, k); }
        if (settings.palette !== 'look') { settings.palette = 'look'; store.set('palette', 'look'); CL.setPalette('look'); renderChips(); toast('Each look uses its own colours again'); }
        if (current !== 'clear:' + lid) show('clear:' + lid);
        describe(current, false); draw();
      };
      chips.appendChild(b);
    }
  };
  draw(); return wrap;
}

// ---------- make your own ----------
// A look you make is one shader plus a name, palette and "sound → picture" lines. Saved on this device, shared as a
// link that carries the whole look (compressed into the part after #), so no server or account is involved.
let mine = store.get('mine', []);
const STARTER = `void main() {
  vec2 p = centred(); float r = length(p);
  // A ring whose radius follows the bass and whose glow follows the beat.
  float R = .15 + .15 * uBass + .1 * uBassHit;
  vec3 col = pal(uPitch) * smoothstep(.012, 0., abs(r - R)) * (1. + uBeat);
  o = vec4(max(col, prev(uncentre(p * .985)) * .92), 1.);
}`;
function saveMine() { store.set('mine', mine); }
function loadMine() {
  for (const l of mine) { const err = CL.addLook(Object.assign({}, l, { mine: true })); if (err) log('my look failed', l.name, err); }
  refreshClearIds();
}
const b64u = { enc: (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) };
async function packLook(l) {
  const json = new TextEncoder().encode(JSON.stringify({ n: l.name, p: l.pal, t: l.tags, f: l.frag, b: l.by || undefined }));
  if (!window.CompressionStream) return 'j' + b64u.enc(json);
  const z = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  return 'z' + b64u.enc(z);
}
async function unpackLook(s) {
  let bytes = b64u.dec(s.slice(1));
  if (s[0] === 'z') bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const o = JSON.parse(new TextDecoder().decode(bytes));
  return { name: String(o.n || 'Shared look').slice(0, 40), pal: CL.PALETTES[o.p] ? o.p : 'glow', tags: (Array.isArray(o.t) ? o.t : []).slice(0, 4).map((x) => String(x).slice(0, 90)),
    frag: String(o.f || ''), by: o.b ? String(o.b).slice(0, 40) : '' };
}
async function shareLook(l) {
  const url = (window.GLOWMIX_SHARE_URL || location.href.split('#')[0]) + '#look=' + await packLook(l);
  if (ANDROID && window.GlowAudio.share) return window.GlowAudio.share(url);
  if (navigator.share) { try { await navigator.share({ title: l.name + ' · a Glowmix look', url }); return; } catch {} }
  try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast(url, 8000); }
}
// Opening a shared link adds the look to yours and shows it.
async function importFromLink() {
  const m = location.hash.match(/^#look=([jz][A-Za-z0-9_-]+)$/); if (!m) return;
  window.history.replaceState(null, '', location.pathname + location.search);   // (our own 'history' is the look history)
  try {
    const l = await unpackLook(m[1]);
    const same = mine.find((x) => x.frag === l.frag);
    const id = same ? same.id : 'u-' + Date.now().toString(36);
    const err = CL.addLook(Object.assign({ id, mine: true }, l));
    if (err) { toast("That look's shader doesn't run here"); log('import failed', err); return; }
    if (!same) { mine.push(Object.assign({ id }, l)); saveMine(); }
    refreshClearIds(); show('clear:' + id); toast(`Added “${l.name}” to your looks`);
  } catch (e) { log('import failed', e); toast("Couldn't read that look link"); }
}

let edId = null, edTimer = 0, edPrevLook = null;
function edLook() {
  return { name: $('ed-name').value.trim() || 'My look', pal: $('ed-pal').dataset.v || 'glow',
    tags: $('ed-tags').value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 4), frag: $('ed-code').value };
}
function renderEdPal(v) {
  const box = $('ed-pal'); box.innerHTML = ''; box.dataset.v = v;
  for (const [k, P] of Object.entries(CL.PALETTES)) {
    const b = el('button', P.name, 'chip' + (k === v ? ' on' : '')); b.type = 'button';
    b.style.setProperty('--sw', `linear-gradient(90deg,${P.c.join(',')})`); b.classList.add('swatch');
    b.onclick = () => { renderEdPal(k); edTry(); }; box.appendChild(b);
  }
}
// Run what's in the editor on the live picture (as a draft until you save).
function edTry() {
  const l = edLook(), err = CL.addLook(Object.assign({ id: 'draft', mine: true }, l));
  $('ed-status').className = 'hint' + (err ? ' err' : '');
  $('ed-status').textContent = err ? err.split('\n').slice(0, 4).join('\n') : '✓ Running: play some music and watch it above.';
  if (!err && current !== 'clear:draft') { CL.show('draft', performance.now(), false); setEngine('clear'); current = 'clear:draft'; describe(current, false); }
}
function openEditor(id, remix = false) {
  edPrevLook = current && current !== 'clear:draft' ? current : edPrevLook;
  const src = id ? CL.look(id) : null, own = src && src.mine && !remix;
  edId = own ? id : null;
  $('ed-title').textContent = own ? 'Edit your look' : remix ? 'Remix ' + src.name : 'Make your own look';
  $('ed-name').value = src ? (remix ? src.name + ' remix' : src.name) : '';
  renderEdPal(src ? (src.pal || CL.palName(id)) : 'glow');
  $('ed-tags').value = src ? reactTags('clear:' + id).join('\n') : '';
  $('ed-code').value = src ? src.frag.replace(/^\n/, '') : STARTER;
  $('ed-delete').hidden = !own;
  if (settings.interval > 0) { lastInterval = settings.interval; settings.interval = 0; updateCycle(); }   // hold while editing
  openSheet('editor'); edTry();
}
for (const k of ['ed-name', 'ed-tags', 'ed-code']) $(k).addEventListener('input', () => { clearTimeout(edTimer); edTimer = setTimeout(edTry, 500); });
$('ed-code').addEventListener('keydown', (e) => {   // Tab indents instead of leaving the box
  if (e.key !== 'Tab') return; e.preventDefault(); const t = e.target, a = t.selectionStart;
  t.value = t.value.slice(0, a) + '  ' + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = a + 2;
});
$('ed-save').onclick = () => {
  const l = edLook(), err = CL.check(l.frag); if (err) { toast('Fix the shader first'); return; }
  const id = edId || 'u-' + Date.now().toString(36);
  const i = mine.findIndex((x) => x.id === id), rec = Object.assign({ id }, l);
  if (i >= 0) mine[i] = rec; else mine.push(rec);
  saveMine(); CL.addLook(Object.assign({ mine: true }, rec)); CL.removeLook('draft'); refreshClearIds();
  edId = id; $('ed-delete').hidden = false; $('ed-title').textContent = 'Edit your look';
  current = null; show('clear:' + id); toast(`Saved “${l.name}”`);
};
$('ed-share').onclick = () => { const l = edLook(); if (CL.check(l.frag)) { toast('Fix the shader first'); return; } shareLook(l); };
$('ed-delete').onclick = () => {
  if (!edId || !confirm('Delete this look?')) return;
  mine = mine.filter((x) => x.id !== edId); saveMine(); CL.removeLook(edId); refreshClearIds(); edId = null;
  closeSheet(); next(); toast('Deleted');
};
$('ed-ai').onclick = async () => {
  const spec = await fetch('make-a-look.txt').then((r) => r.text()).catch(() => '');
  const prompt = `Please write a look for Glowmix, a music visualizer. Here's what I'd like: [describe it, e.g. "rain on a window, a drop on every beat"]\n\n` +
    `Here is my current look, which you can change or replace:\n${JSON.stringify({ name: edLook().name, palette: edLook().pal, tags: edLook().tags, frag: edLook().frag }, null, 1)}\n\n${spec}`;
  try { await navigator.clipboard.writeText(prompt); toast('Copied. Paste it into any AI chat, add what you want, then Paste its answer here', 6000); }
  catch { toast("Couldn't copy; the guide is at make-a-look.txt", 5000); }
};
// Paste: the AI's JSON (even inside a code block or with chatter around it), or bare shader code.
$('ed-paste').onclick = async () => {
  let t = ''; try { t = await navigator.clipboard.readText(); } catch {}
  if (!t) t = prompt('Paste the look here') || '';
  if (!t.trim()) return;
  const j = t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1);
  let o = null; try { o = JSON.parse(j); } catch {}
  if (o && o.frag) {
    $('ed-name').value = String(o.name || '').slice(0, 40); if (CL.PALETTES[o.palette]) renderEdPal(o.palette);
    $('ed-tags').value = (o.tags || []).join('\n'); $('ed-code').value = String(o.frag);
  } else $('ed-code').value = t.replace(/^```\w*\n?|```\s*$/g, '');
  edTry();
};

// ---------- now playing (Android) ----------
let np = null, lastTrackKey = '', newSong = 0;
window.glowNowPlaying = function (o) {
  np = o && o.title ? o : null;
  $('np').hidden = !np;
  if (!np) { refreshAllow(); return; }
  $('np-title').textContent = np.title;
  $('np-sub').textContent = [np.artist, np.app].filter(Boolean).join(' · ');
  if (np.art) { $('np-art').src = np.art; $('np-art').hidden = false; } else $('np-art').hidden = true;
  $('np-ctl').hidden = !(ANDROID && window.GlowAudio.control);
  $('np-toggle').textContent = np.playing ? '⏸' : '▶';
  $('np-toggle').setAttribute('aria-label', np.playing ? 'Pause' : 'Play');
  refreshAllow();
  const key = np.title + '|' + np.artist;
  window.__glowmix.track = np.title + (np.artist ? ' — ' + np.artist : '');
  if (key !== lastTrackKey) { const first = !lastTrackKey; lastTrackKey = key; if (!first) { announceTrack(); if (settings.interval > 0) newSong = performance.now(); } }
};
function announceTrack() {
  if (!settings.titles || !started || !np || !$('ui').hidden) return;
  if (engine === 'dreamy') { try { viz.launchSongTitleAnim(np.title + (np.artist ? ' — ' + np.artist : '')); } catch {} return; }
  caption((c) => {
    c.classList.add('song');
    if (np.art) { const i = el('img'); i.src = np.art; i.alt = ''; c.appendChild(i); }
    const d = el('div'); d.append(el('b', '♪ ' + np.title), el('span', np.artist || '')); c.appendChild(d);
  }, 4500);
}
function control(what) {
  if (!ANDROID || !window.GlowAudio.control) return;
  const ok = window.GlowAudio.control(what);
  if (!ok) toast('Nothing is playing');
  else if (what === 'toggle' && np) { np.playing = !np.playing; $('np-toggle').textContent = np.playing ? '⏸' : '▶'; }
}
$('np-prev').onclick = () => { control('prev'); showUI(); };
$('np-next').onclick = () => { control('next'); showUI(); };
$('np-toggle').onclick = () => { control('toggle'); showUI(); };
function hasAccess() { try { return !window.GlowAudio.hasTrackAccess || window.GlowAudio.hasTrackAccess(); } catch { return true; } }
function refreshAllow() { $('np-allow').hidden = !(ANDROID && !np && !hasAccess()); }
// Android 13+ blocks notification access for sideloaded apps until "Allow restricted settings" is tapped in App info,
// so a bare jump to the switch just shows "App was denied access". Show both steps instead.
$('np-allow').onclick = () => {
  if (typeof window.GlowAudio.openAppInfo !== 'function') { try { window.GlowAudio.requestTrackAccess(); } catch {} return; }
  openSheet('allow');
};
$('al-info').onclick = () => { try { window.GlowAudio.openAppInfo(); } catch {} };
$('al-on').onclick = () => { try { window.GlowAudio.requestTrackAccess(); } catch {} };
document.addEventListener('visibilitychange', () => { if (!document.hidden && ANDROID && hasAccess() && !$('allow').hidden) closeSheet(); });

function refreshTitlesHint() {
  const h = $('titles-hint');
  if (ANDROID && settings.titles && !hasAccess()) {
    h.hidden = false; h.innerHTML = 'Song titles and play controls need notification access. <a href="#" id="grant-titles">Allow it</a>';
    $('grant-titles').onclick = (e) => { e.preventDefault(); window.GlowAudio.requestTrackAccess(); };
  } else if (!ANDROID && settings.titles) {
    h.hidden = false; h.textContent = 'In a browser, Glowmix can\'t see song titles; the Android app shows them and adds play controls.';
  } else h.hidden = true;
}
window.glowAccessChanged = () => { refreshTitlesHint(); refreshAllow(); };

// Gestures: tap toggles controls, horizontal swipe changes look.
let down = null;
for (const c of [canvas, canvas2]) {
  c.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  c.addEventListener('pointerup', (e) => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { dx < 0 ? next() : prev(); showUI(); return; }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) { if ($('ui').hidden) showUI(); else hideUI(); }
  });
}
// A real mouse moving shows the controls; phones send a fake mousemove with every tap, which must not undo a tap-to-hide.
let lastMouse = null;
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || !started || anySheet()) return;
  const moved = lastMouse && Math.hypot(e.clientX - lastMouse.x, e.clientY - lastMouse.y) > 4;
  lastMouse = { x: e.clientX, y: e.clientY };
  if (moved && $('ui').hidden) showUI();
});
// Taps on the controls keep them up; a tap on empty space (the picture, or the bare bands behind the buttons) hides them.
$('ui').addEventListener('pointerdown', (e) => { if (e.target.closest('button, a, input, .np')) showUI(); });
$('ui').addEventListener('click', (e) => { if (!e.target.closest('button, a, input, .np, .reacts')) hideUI(); });

$('b-next').onclick = () => { next(); showUI(); };
$('e-next').onclick = () => { next(); showUI(); };
$('e-prev').onclick = () => { prev(); showUI(); };
$('b-prev').onclick = () => { prev(); showUI(); };
$('b-fav').onclick = () => { toggleFav(); showUI(); };
$('b-hide').onclick = () => { hideCurrent(); };
$('b-cycle').onclick = () => { toggleCycle(); showUI(); };
$('b-info').onclick = () => openInfo(current, null);
$('b-looks').onclick = openPicker;
$('look-btn').onclick = openPicker;
$('b-menu').onclick = () => openSheet('sheet');
$('b-full').onclick = toggleFull;
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeSheet));
$('sheet-bg').onclick = closeSheet;
function toggleFull() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || !started) return;
  const k = e.key;
  if (k === 'Escape') { if (anySheet()) closeSheet(); return; }
  if (k === 'ArrowRight' || k === ' ') { next(); e.preventDefault(); }
  else if (k === 'ArrowLeft') prev();
  else if (k === 'f' || k === 'F') toggleFav();
  else if (k === 'x' || k === 'X') hideCurrent();
  else if (k === 'c' || k === 'C') toggleCycle();
  else if (k === 'Enter') toggleFull();
  else if (k === 'l' || k === 'L') { $('picker').hidden ? openPicker() : closeSheet(); }
  else if (k === 'i' || k === 'I') { $('info').hidden ? openInfo() : closeSheet(); }
  else if (k === 's' || k === 'S') { $('sheet').hidden ? openSheet('sheet') : closeSheet(); }
  else if (k === 'h' || k === 'H') { $('ui').hidden ? showUI() : hideUI(); }
});

// Settings controls: tappable chips, each saying in words what it does.
const INTERVALS = [[10, '10 s'], [20, '20 s'], [30, '30 s'], [60, '1 min'], [0, 'Only when I swipe']];
const label = (opts, v) => (opts.find((o) => o[0] === v) || [v, String(v)])[1];
const CHIPS = {
  's-interval': { key: 'interval', opts: () => INTERVALS,
    after: () => { lastSwitch = performance.now(); if (settings.interval) lastInterval = settings.interval; updateCycle(); } },
  's-pack': { key: 'pack', opts: () => [['clear', 'All looks'], ['plain', 'Classic only'], ['fancy', 'Scenes only'], ['fav', `Only ♥ loved ones (${packIds('fav').length})`]],
    after: () => { bag = []; if (settings.pack === 'fav' && !favs.size) toast('Nothing loved yet: tap ♡ Love it on looks you like'); next(); } },
  's-bonus': { key: 'bonus', opts: () => [['off', 'Off'], ['menu', 'In the Looks menu'], ['rotation', 'In the menu and the automatic changes']],
    after: () => { pickTab = null; if (!bonusOn() && current && !isClear(current)) next(); } },
  's-palette': { key: 'palette', opts: () => [['look', 'Each look its own']].concat(Object.entries(CL.PALETTES).map(([k, v]) => [k, v.name])),
    after: () => { CL.setPalette(settings.palette); renderChips(); if (current) describe(current, false); } },
  's-quality': { key: 'quality', opts: () => [['auto', 'Automatic'], ['low', 'Smooth · saves battery'], ['mid', 'Balanced'], ['high', 'Crisp']], after: size },
  's-asource': { key: 'asource', opts: () => [['phone', 'What my phone plays'], ['mic', 'The microphone (music in the room)']], after: applyAndroidSource },
  's-delay': { key: 'delay', opts: () => [['auto', ANDROID ? `Automatic (${btRoute ? 'Bluetooth: 0.2 s' : 'none now'})` : 'None'], [100, '0.1 s'], [200, '0.2 s'], [300, '0.3 s'], [450, '0.45 s']] },
};
function renderChips() {
  for (const [id, c] of Object.entries(CHIPS)) {
    const box = $(id); if (!box) continue;
    box.innerHTML = '';
    for (const [v, text] of c.opts()) {
      const b = el('button', text, 'chip' + (settings[c.key] === v ? ' on' : ''));
      b.type = 'button'; b.dataset.value = v; b.setAttribute('aria-pressed', settings[c.key] === v);
      b.onclick = () => { if (settings[c.key] === v) return; settings[c.key] = v; store.set(STORE_KEY[c.key] || c.key, v); renderChips(); c.after && c.after(); };
      box.appendChild(b);
    }
  }
}
$('s-gain').value = settings.gain;
$('s-gain').oninput = () => { settings.gain = +$('s-gain').value; store.set('gain', settings.gain); };
$('s-captions').checked = settings.captions;
$('s-captions').onchange = () => { settings.captions = $('s-captions').checked; store.set('captions', settings.captions); };
$('s-titles').checked = settings.titles;
$('s-titles').onchange = () => { settings.titles = $('s-titles').checked; store.set('titles', settings.titles); refreshTitlesHint(); };
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('install-row').hidden = false; });
$('s-install').onclick = async () => { if (!installEvt) return; installEvt.prompt(); try { await installEvt.userChoice; } catch {} installEvt = null; $('install-row').hidden = true; };
$('s-unhide').onclick = () => { hidden.clear(); store.set('hidden', []); counts(); toast('All looks are back'); };
$('s-source').onclick = () => { closeSheet(); disconnectStream(); demo = false; openStart(); };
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
function pollRoute() {
  if (!ANDROID || !window.GlowAudio.audioRoute) return;
  let r = false; try { r = window.GlowAudio.audioRoute() === 'bluetooth'; } catch {}
  if (r !== btRoute) { btRoute = r; renderChips(); log('route', r ? 'bluetooth' : 'local'); }
}

// ---------- start ----------
// Android phone in a browser: offer the app on the start screen, in Settings and as a pill under the picture.
const APK_OFFER = /Android/i.test(navigator.userAgent) && !ANDROID && location.protocol === 'https:';
if (APK_OFFER) { $('apk-row').hidden = false; $('get-app-pill').hidden = false; }
function openStart() {
  started = false;
  $('start').hidden = false; $('start-err').hidden = true;
  const canTab = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !/Android|iPhone|iPad/i.test(navigator.userAgent);
  $('src-tab').hidden = !canTab; $('tab-hint').hidden = !canTab;
  $('get-apk').hidden = !APK_OFFER; $('apk-hint').hidden = !APK_OFFER;
  // On an Android phone the app is the best way in, so it goes first (Ari, #visualizer 6986: it wasn't obvious).
  if (APK_OFFER) { const card = $('get-apk').parentElement; card.insertBefore($('apk-hint'), $('src-tab')); card.insertBefore($('get-apk'), $('apk-hint')); }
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
    const err = $('start-err'); err.hidden = false;
    err.textContent = e && e.message === 'noaudio' ? 'No audio came with that share. Try again and switch on "Share tab audio".'
      : e && e.name === 'NotAllowedError' ? 'Permission was declined. Try again, or pick another option.'
      : "That didn't work here. Try another option.";
  }
}
$('src-tab').onclick = () => pick(useTab);
$('src-mic').onclick = () => pick(useMic);
$('src-demo').onclick = () => { disconnectStream(); demo = true; sourceName = 'a demo beat'; $('src-name').textContent = sourceName; begin(); };

window.__glowmix = { get current() { return current; }, packLook, order: () => pool(), frames: 0, preset: null, energy: 0, beats: 0, track: '', next, prev, show, android: ANDROID, sound: S,
  get engine() { return engine; } };

function init() {
  if (!window.butterchurn) { document.body.innerHTML = '<p class="fatal">Glowmix failed to load. Please reload.</p>'; return; }
  const canGL = !!document.createElement('canvas').getContext('webgl2');
  if (!canGL) { document.body.innerHTML = '<p class="fatal">Glowmix needs WebGL 2, which this browser doesn\'t offer. Try a recent Chrome, Edge, Firefox or Safari.</p>'; return; }
  if (/[?&]demo\b/.test(location.search)) demo = true;
  loadPresetLibs();
  createViz();
  CL.setPalette(settings.palette);
  loadMine();
  applyLookPals();
  setTimeout(importFromLink, 0);
  const last = store.get('last', null);
  // First ever open: the most obviously musical look. After that, where you left off.
  const first = last && exists(last) && !hidden.has(last) && pool().includes(last) ? last
    : pool()[0];
  show(first, 0);
  updateCycle(); counts(); renderChips();
  $('src-row').hidden = ANDROID; $('android-src').hidden = !ANDROID;
  document.querySelectorAll('.desktop-only').forEach((e) => (e.hidden = ANDROID || /Android|iPhone|iPad/i.test(navigator.userAgent)));
  window.addEventListener('resize', size);
  // Extra2 loads deferred; fold it in once it arrives.
  window.addEventListener('load', () => { const n = Object.keys(allPresets).length; loadPresetLibs(); renderChips(); log('presets', n, '->', Object.keys(allPresets).length); });
  requestAnimationFrame(frame);
  // Installable and usable offline (not inside the Android app, which has its own copy).
  if (!ANDROID && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (ANDROID) {
    begin(); if (settings.asource === 'mic') applyAndroidSource();
    try { const j = window.GlowAudio.nowPlaying && window.GlowAudio.nowPlaying(); if (j) window.glowNowPlaying(JSON.parse(j)); } catch {}
    refreshAllow(); pollRoute(); setInterval(pollRoute, 5000);
  } else if (demo) { sourceName = 'a demo beat'; $('src-name').textContent = sourceName; begin(); }
  else openStart();
}
init();
