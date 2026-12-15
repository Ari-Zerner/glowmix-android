// Song-break detector on synthetic songs: node tests/song_breaks.js (exit 1 on any miss or false break).
global.window = {}; require(require('path').join(__dirname, '../web/sound.js')); const S = window.GlowSound;
const SR = 44100, N = 1024, STEP = 735;
function song(bpm, sec, seed) { // kick + bass + chord, with verse/chorus dynamics
  const n = Math.floor(sec * SR), a = new Float32Array(n), bp = 60 / bpm;
  for (let i = 0; i < n; i++) { const t = i / SR, ph = t % bp, bar = Math.floor(t / (bp * 16));
    const dyn = bar % 2 ? 1 : 0.35;   // quiet verse, loud chorus (-9 dB)
    let v = Math.sin(2 * Math.PI * (50 + 80 * Math.exp(-ph * 30)) * ph) * Math.exp(-ph * 8) * 0.5;
    v += dyn * 0.15 * (Math.sin(2 * Math.PI * (110 + seed * 20) * t) + Math.sin(2 * Math.PI * (165 + seed * 30) * t) + Math.sin(2 * Math.PI * (220 + seed * 25) * t));
    a[i] = v * 0.7; }
  return a; }
const sil = (s) => new Float32Array(Math.floor(s * SR));
const gain = (a, f) => a.map((v, i) => v * f(i / SR));
const cat = (...x) => { const n = x.reduce((s, a) => s + a.length, 0), o = new Float32Array(n); let p = 0; for (const a of x) { o.set(a, p); p += a.length; } return o; };
function run(name, audio, expect) {
  for (const k of Object.keys(require.cache)) delete require.cache[k];
  require(require('path').join(__dirname, '../web/sound.js')); const S = window.GlowSound;
  const w8 = new Uint8Array(N), hits = [];
  for (let p = 0, f = 0; p + N < audio.length; p += STEP, f++) {
    for (let i = 0; i < N; i++) w8[i] = Math.max(0, Math.min(255, Math.round(128 + audio[p + i] * 128)));
    const t = 1000 * p / SR; S.update(w8, t); if (S.songBreak) hits.push((t / 1000).toFixed(1));
  }
  if (JSON.stringify(hits) !== JSON.stringify(expect)) process.exitCode = 1;
  console.log((JSON.stringify(hits) === JSON.stringify(expect) ? 'OK  ' : 'BAD ') + name, 'breaks at', hits.join(', ') || '-', ' expected', expect.join(', ') || '-');
}
const A = song(120, 60, 0), B = song(96, 60, 1);
run('0.5 s silent gap', cat(A, sil(0.5), B), ['60.5']);
run('0.25 s silent gap (gapless)', cat(A, sil(0.25), B), []);
run('0.3 s stop mid-song at 50 s', gain(song(120, 90, 0), t => t > 50 && t < 50.3 ? 0 : 1), []);
run('2 s silent gap', cat(A, sil(2), B), ['62.0']);
run('8 s fade to silence, 0.1 s gap', cat(gain(A, t => t > 52 ? Math.max(0, 1 - (t - 52) / 8) : 1), sil(0.1), B), ['60.1']);
run('5 s fade to 5%, 0.3 s gap', cat(gain(A, t => t > 55 ? Math.max(0.05, 1 - (t - 55) / 5) : 1), sil(0.3), B), ['60.3']);
run('fade-out to quiet noise then song', cat(gain(A, t => t > 54 ? Math.max(0, 1 - (t - 54) / 5) : 1), gain(sil(1), () => 0).map(() => (Math.random() - .5) * 0.02), B), ['61.0']);
run('mid-song 2 s breakdown at 25 s', gain(song(120, 90, 0), t => t > 25 && t < 27 ? 0.05 : 1), []);
run('mid-song 0.5 s stop at 50 s', gain(song(120, 90, 0), t => t > 50 && t < 50.5 ? 0 : 1), ['50.5']);
run('quiet intro song after gap', cat(A, sil(0.6), gain(B, t => t < 20 ? 0.15 : 1)), ['60.6']);
run('loud song then quiet song, 0.3 s gap', cat(A, sil(0.3), gain(B, () => 0.1)), []);
run('paused 10 s mid-song at 70 s', cat(song(120,70,0), sil(10), song(120,20,0)), ['80.0']);
run('crossfade', cat(A.slice(0, 57 * SR), A.slice(57 * SR).map((v, i) => v * (1 - i / (3 * SR)) + B[i] * i / (3 * SR)), B.slice(3 * SR)), []);
