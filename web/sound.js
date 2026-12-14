// Glowmix sound analysis: one waveform in (1024 8-bit samples, 128 = silence), readable numbers out.
// Every look reads the same numbers, so the music means the same thing everywhere:
//   spec[64]  loudness per pitch band, low (left) to high (right), 0..1, log-spaced 40 Hz..16 kHz
//   peaks[64] falling peak marks for the bars
//   bass / mid / treb  smoothed 0..1 levels;  level  overall loudness 0..1
//   beat  1 on a kick or snare hit, decaying to 0;  beats  count of hits so far;  onBeat  true on the frame a hit lands
//   pitch  0..1 where the sound's weight sits (low = 0, high = 1), smoothed: the colour of "now"
// Levels self-adjust to the song's loudness (auto gain), so quiet and loud tracks both fill the screen;
// the Gentle/Wild slider scales on top of that.
'use strict';
(function () {
  const N = 1024, BANDS = 64, RATE = 48000;
  // Radix-2 FFT tables.
  const rev = new Uint16Array(N), cos = new Float32Array(N / 2), sin = new Float32Array(N / 2), win = new Float32Array(N);
  for (let i = 0, bits = Math.log2(N); i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(-2 * Math.PI * i / N); sin[i] = Math.sin(-2 * Math.PI * i / N); }
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
  const re = new Float32Array(N), im = new Float32Array(N), mag = new Float32Array(N / 2);
  function fft() {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, step = N / size;
      for (let i = 0; i < N; i += size) for (let j = 0; j < half; j++) {
        const k = j * step, a = i + j, b = a + half;
        const tr = re[b] * cos[k] - im[b] * sin[k], ti = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
  // Band edges in FFT bins, log-spaced; each band covers at least one bin.
  const lo = new Uint16Array(BANDS), hi = new Uint16Array(BANDS), tilt = new Float32Array(BANDS), centre = new Float32Array(BANDS);
  const binHz = RATE / N;
  for (let b = 0; b < BANDS; b++) {
    const f0 = 40 * Math.pow(16000 / 40, b / BANDS), f1 = 40 * Math.pow(16000 / 40, (b + 1) / BANDS);
    lo[b] = Math.max(1, Math.floor(f0 / binHz)); hi[b] = Math.max(lo[b] + 1, Math.ceil(f1 / binHz));
    centre[b] = Math.sqrt(f0 * f1);
    tilt[b] = Math.pow(Math.max(centre[b], 100) / 100, 0.42);   // music is louder low down; lift the highs so every bar moves
  }
  const BASS_END = 12, MID_END = 38;   // ~40-150 Hz, 150 Hz-2.2 kHz, above

  const S = {
    spec: new Float32Array(BANDS), peaks: new Float32Array(BANDS), wave: new Float32Array(256),
    bass: 0, mid: 0, treb: 0, level: 0, beat: 0, beats: 0, onBeat: false, pitch: 0.3, gain: 1, silent: true,
  };
  const raw = new Float32Array(BANDS), prevRaw = new Float32Array(BANDS), peakHold = new Float32Array(BANDS);
  let agc = 0.02, fluxAvg = 0, fluxVar = 0, lastBeatT = 0, lastT = 0;

  S.update = function (wave8, t) {
    const dt = Math.min(0.1, Math.max(0.001, (t - (lastT || t - 16)) / 1000)); lastT = t;
    let sumSq = 0;
    for (let i = 0; i < N; i++) { const v = (wave8[i] - 128) / 128; re[i] = v * win[i]; im[i] = 0; sumSq += v * v; }
    for (let i = 0; i < 256; i++) S.wave[i] = (wave8[i * 4] - 128) / 128;
    const rms = Math.sqrt(sumSq / N);
    fft();
    for (let i = 1; i < N / 2; i++) mag[i] = Math.hypot(re[i], im[i]) / (N / 4);
    let total = 0;
    for (let b = 0; b < BANDS; b++) {
      let m = 0; for (let i = lo[b]; i < hi[b] && i < N / 2; i++) m = Math.max(m, mag[i]);
      raw[b] = m * tilt[b]; total += raw[b];
    }
    // Auto gain: follow the loudest recent band quickly up, slowly (~8 s) down; never amplify near-silence.
    let top = 0; for (let b = 0; b < BANDS; b++) top = Math.max(top, raw[b]);
    agc = top > agc ? agc + (top - agc) * Math.min(1, dt * 6) : agc * Math.pow(0.5, dt / 8);
    agc = Math.max(agc, 0.012);
    S.silent = rms < 0.004;
    const g = S.gain / agc;
    const atk = Math.min(1, dt * 30), rel = Math.min(1, dt * 7);
    let wsum = 0, psum = 0;
    for (let b = 0; b < BANDS; b++) {
      const v = Math.min(1.2, Math.sqrt(Math.max(0, raw[b] * g)) * 0.95);
      S.spec[b] += (v - S.spec[b]) * (v > S.spec[b] ? atk : rel);
      if (S.spec[b] >= peakHold[b]) { peakHold[b] = S.spec[b]; S.peaks[b] = S.spec[b]; }
      else { S.peaks[b] = Math.max(S.spec[b], S.peaks[b] - dt * 0.45); peakHold[b] = S.peaks[b]; }
      wsum += S.spec[b]; psum += S.spec[b] * (b / (BANDS - 1));
    }
    const avg = (a, z) => { let s = 0; for (let b = a; b < z; b++) s += S.spec[b]; return s / (z - a); };
    const ease = (cur, v, up, down) => cur + (v - cur) * Math.min(1, dt * (v > cur ? up : down));
    S.bass = ease(S.bass, avg(0, BASS_END), 25, 6); S.mid = ease(S.mid, avg(BASS_END, MID_END), 20, 6);
    S.treb = ease(S.treb, avg(MID_END, BANDS), 20, 6); S.level = ease(S.level, wsum / BANDS, 20, 5);
    if (wsum > 0.5) S.pitch = ease(S.pitch, psum / wsum, 2, 2);
    // Beats: a jump in low-end energy (spectral flux) well above its recent average.
    let flux = 0; for (let b = 0; b < 20; b++) flux += Math.max(0, raw[b] - prevRaw[b]) * (b < BASS_END ? 1.5 : 0.6);
    prevRaw.set(raw);
    flux *= g;
    const k = Math.min(1, dt * 2.5);
    fluxAvg += (flux - fluxAvg) * k; fluxVar += ((flux - fluxAvg) ** 2 - fluxVar) * k;
    S.onBeat = false;
    if (!S.silent && flux > fluxAvg + 1.6 * Math.sqrt(fluxVar) + 0.15 && t - lastBeatT > 260) {
      S.onBeat = true; S.beat = 1; S.beats++; lastBeatT = t;
    } else S.beat = Math.max(0, S.beat - dt * 3.2);
    if (S.silent) { S.bass *= 0.9; S.mid *= 0.9; S.treb *= 0.9; S.level *= 0.9; }
    return S;
  };
  S.sinceBeat = (t) => t - lastBeatT;
  window.GlowSound = S;
})();
