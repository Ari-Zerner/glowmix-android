// Glowmix sound analysis: one waveform in (1024 8-bit samples, 128 = silence), readable numbers out.
// Every look reads the same numbers, so the music means the same thing everywhere:
//   spec[64]  loudness per pitch band, low (left) to high (right), 0..1, log-spaced 40 Hz..16 kHz
//   peaks[64] falling peak marks for the bars
//   bass / mid / treb  smoothed 0..1 levels;  level  overall loudness 0..1
//   beat  1 on a kick or snare hit, decaying to 0;  beats  count of hits so far;  onBeat  true on the frame a hit lands
//   pitch  0..1 where the sound's weight sits (low = 0, high = 1), smoothed: the colour of "now"
//   bassHit / hit  0..1 punches: how far bass / overall loudness just jumped above their recent (~1 s) average.
//     Auto gain keeps levels steady across a song, so these carry the kick-by-kick motion.
//   tempo  beats per minute once locked (0 before); beats then come from a beat clock that follows the
//     song's pulse, so they land evenly on the beat instead of on every loud noise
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
    bass: 0, mid: 0, treb: 0, level: 0, beat: 0, beats: 0, onBeat: false, pitch: 0.3, gain: 1, silent: true, bassHit: 0, hit: 0, tempo: 0,
  };
  const raw = new Float32Array(BANDS), prevRaw = new Float32Array(BANDS), peakHold = new Float32Array(BANDS);
  let agc = 0.02, fluxAvg = 0, fluxVar = 0, lastBeatT = 0, lastT = 0;
  let bassFast = 0, bassSlow = 0, lvlFast = 0, lvlSlow = 0;
  // Song breaks: how loud this song usually is, and when the sound last fell well below that.
  let loud = 0, pw = 0, dipAt = 0, dipQuiet = 0, soundFor = 0;
  // Room sounds (talk, parties, nature): how noisy vs tonal, how speech-like, how loud in absolute terms.
  let envFast = 0, envSlow = 0, modPow = 0, envMean = 0;
  // Beat clock: onset strength sampled at ~60 Hz for the last 6 s; autocorrelation finds the period, a comb finds the phase.
  const ENV = 384, env = new Float32Array(ENV), envT = new Float64Array(ENV);
  let envPos = 0, envCount = 0, period = 0, nextBeat = 0, conf = 0, sinceTempo = 0;
  function tempo(t) {
    // Resample the envelope onto a fixed 1/60 s grid (frames aren't perfectly even).
    const n = Math.min(envCount, ENV); if (n < ENV) return;
    const step = 1000 / 60, x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = env[(envPos - n + i + ENV) % ENV];
    let mean = 0; for (const v of x) mean += v; mean /= n;
    for (let i = 0; i < n; i++) x[i] -= mean;
    let z = 0; for (const v of x) z += v * v; if (z <= 1e-9) { conf = 0; return; }
    let best = 0, bestLag = 0;
    for (let lag = 20; lag <= 54; lag++) {   // 67-180 bpm
      let c = 0; for (let i = lag; i < n; i++) c += x[i] * x[i - lag];
      c /= z;
      const bpm = 3600 / lag, w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 0.9, 2));   // prefer ~120 bpm, gently
      if (c * w > best) { best = c * w; bestLag = lag; }
    }
    conf = best;
    if (best < 0.12) return;
    // Refine the period with the neighbouring lags (parabolic), then find the phase that lines up with the onsets.
    const per = bestLag * step;
    let bestPh = 0, bestS = -1;
    for (let ph = 0; ph < bestLag; ph++) {
      let sc = 0; for (let k = n - 1 - ph; k >= 0; k -= bestLag) sc += x[k] + 0.5 * ((x[k - 1] || 0) + (x[k + 1] || 0));
      if (sc > bestS) { bestS = sc; bestPh = ph; }
    }
    const lastOnBeat = t - bestPh * step;
    const cand = lastOnBeat + per * Math.ceil((t - lastOnBeat) / per + 1e-6);
    if (!period || Math.abs(per - period) > period * 0.08) { period = per; nextBeat = cand; }
    else { period += (per - period) * 0.3; const err = cand - nextBeat; if (Math.abs(err) < period / 2) nextBeat += err * 0.25; }
  }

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
    songBreak(rms, t, dt);
    room(rms, dt);
    const g = S.gain / agc;
    const atk = Math.min(1, dt * 30), rel = Math.min(1, dt * 7);
    let wsum = 0, psum = 0;
    for (let b = 0; b < BANDS; b++) {
      // A gentler curve than square root keeps quiet bands visibly shorter than loud ones; capped at 1 so nothing pins.
      const v = Math.min(1, Math.pow(Math.max(0, raw[b] * g), 0.7) * 0.88);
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
    env[envPos] = flux; envT[envPos] = t; envPos = (envPos + 1) % ENV; envCount++;
    if (++sinceTempo >= 30) { sinceTempo = 0; tempo(t); }
    const onset = !S.silent && flux > fluxAvg + 1.6 * Math.sqrt(fluxVar) + 0.15;
    S.onBeat = false;
    const locked = period > 0 && conf >= 0.12 && !S.silent;
    if (locked) {
      // The clock decides when; a real hit right on time nudges it.
      if (onset && Math.abs(t - nextBeat) < 90) nextBeat += (t - nextBeat) * 0.3;
      if (t >= nextBeat - 8) {
        while (nextBeat <= t + 8) nextBeat += period;
        S.onBeat = true; S.beat = 1; S.beats++; lastBeatT = t;
      }
    } else if (onset && t - lastBeatT > 260) { S.onBeat = true; S.beat = 1; S.beats++; lastBeatT = t; }
    if (!S.onBeat) S.beat = Math.max(0, S.beat - dt * 3.2);
    S.tempo = locked ? Math.round(60000 / period) : 0;
    // A smooth beat counter for things that move in time (dancers): whole numbers on beats, gliding between.
    const along = locked ? 1 - Math.min(1, Math.max(0, (nextBeat - t) / period)) : Math.min(1, (t - lastBeatT) / 500);
    const target = S.beats - 1 + along;
    S.beatPos = S.beatPos == null ? target : S.beatPos + Math.max(0, target - S.beatPos) * Math.min(1, dt * 12);
    // Punches: fast envelopes against slow ones.
    let lowRaw = 0; for (let b = 0; b < BASS_END; b++) lowRaw += raw[b]; lowRaw *= g / BASS_END;
    bassFast += (lowRaw - bassFast) * Math.min(1, dt * (lowRaw > bassFast ? 40 : 9));
    bassSlow += (lowRaw - bassSlow) * Math.min(1, dt * 1.2);
    lvlFast += (S.level - lvlFast) * Math.min(1, dt * (S.level > lvlFast ? 40 : 9));
    lvlSlow += (S.level - lvlSlow) * Math.min(1, dt * 1.2);
    S.bassHit = S.silent ? 0 : Math.min(1, Math.max(0, bassFast / Math.max(bassSlow, 0.02) - 1) * 1.6);
    S.hit = S.silent ? 0 : Math.min(1, Math.max(0, lvlFast / Math.max(lvlSlow, 0.02) - 1) * 3);
    if (S.silent) { S.bass *= 0.9; S.mid *= 0.9; S.treb *= 0.9; S.level *= 0.9; }
    return S;
  };
  // A song break is the sound coming back after a gap: 0.4 s of silence, 0.7 s far below the song's usual loudness,
  // or a fade-out then a short silence. At most one per 40 s of sound, so a song's own stops
  // and quiet bridges rarely count. S.songBreak is true for the one frame the sound returns.
  function songBreak(rms, t, dt) {
    S.songBreak = false;
    pw += (rms * rms - pw) * Math.min(1, dt / 0.3);   // loudness over the last ~0.3 s, so single drum hits don't end a dip
    const lvl = Math.sqrt(pw), silent = rms < 0.004;
    if (silent || lvl < loud * 0.15) {
      if (!dipAt) { dipAt = t; dipQuiet = 0; }
      if (silent) dipQuiet += dt;
      return;   // the song's loudness isn't learned from the gap
    }
    if (dipAt) {
      const gap = t - dipAt; dipAt = 0;
      if (soundFor > 40 && (gap >= 700 || dipQuiet >= 0.4 || (gap >= 400 && dipQuiet >= 0.2))) { S.songBreak = true; soundFor = 0; loud = lvl; }
    }
    soundFor += dt;
    loud += (lvl - loud) * Math.min(1, dt / (!loud ? 0.5 : lvl > loud ? 8 : 40));   // rises in ~8 s, sinks slowly so a fade-out stands out
  }
  // S.loud: absolute loudness, 0 (about -60 dB) to 1 (full scale), not auto-gained, so a party reads louder than a chat.
  // S.noise: 0 for clear tones (voices, birds, instruments) to 1 for hiss (wind, rain, a crowd's roar).
  // S.voice: how speech-like the sound is: mid-range energy rising and falling at syllable rate (~3-7 times a second).
  function room(rms, dt) {
    const db = rms > 1e-5 ? 20 * Math.log10(rms) : -100;
    S.loud = (S.loud || 0) + (Math.max(0, Math.min(1, (db + 60) / 60)) - (S.loud || 0)) * Math.min(1, dt * 6);
    let lg = 0, ar = 0, n = 0;
    for (let b = 10; b < 56; b++) { const v = raw[b] + 1e-6; lg += Math.log(v); ar += v; n++; }
    const flat = S.silent ? 0 : Math.exp(lg / n) / (ar / n);
    S.noise = (S.noise || 0) + (Math.max(0, Math.min(1, (flat - 0.45) / 0.35)) - (S.noise || 0)) * Math.min(1, dt * 3);
    let mid = 0; for (let b = 16; b < 40; b++) mid += raw[b];
    envFast += (mid - envFast) * Math.min(1, dt / 0.04); envSlow += (mid - envSlow) * Math.min(1, dt / 0.22);
    envMean += (mid - envMean) * Math.min(1, dt / 1.5);
    const m = envFast - envSlow; modPow += (m * m - modPow) * Math.min(1, dt / 0.6);
    const idx = envMean > 1e-4 ? Math.sqrt(modPow) / envMean : 0;
    S.voice = (S.voice || 0) + ((S.silent ? 0 : Math.min(1, Math.max(0, idx * 2.2 - 0.15)) * (1 - 0.3 * (S.noise || 0))) - (S.voice || 0)) * Math.min(1, dt * 2);
  }
  S.sinceBeat = (t) => t - lastBeatT;
  window.GlowSound = S;
})();
