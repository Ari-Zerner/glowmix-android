// Glowmix "clear" looks: our own WebGL2 visuals where the link to the music is direct and readable.
// One grammar everywhere: colour = pitch (each look's palette, low to high), size = loudness,
// a flash or a new ring = a beat. Each look is one fragment shader that may read the previous frame (uPrev)
// for trails. Numbers come from GlowSound (sound.js).
'use strict';
(function () {
  const HEAD = `#version 300 es
precision highp float;
uniform sampler2D uPrev, uData;
uniform vec2 uRes;
uniform float uLoud, uNoise, uVoice;   // room sounds: absolute loudness, hiss vs tone, how speech-like (0-1)
uniform float uTime, uBass, uMid, uTreb, uLevel, uBeat, uPitch, uTravel, uFrame, uBassHit, uHit, uDance;
uniform float uDir, uTrail, uOpt0, uOpt1;   // Adjust panel: direction, trails, and the look's own two options
in vec2 vUv; out vec4 o;
float asp() { return uRes.x / uRes.y; }
float spec(float x) { return texture(uData, vec2(clamp(x, 0., 1.) * 63. / 256. + .5 / 256., .5 / 10.)).r; }
float peak(float x) { return texture(uData, vec2(clamp(x, 0., 1.) * 63. / 256. + .5 / 256., 1.5 / 10.)).r; }
// The 32 most recent notes, newest first: x = pitch 0..1, y = seconds since it started, z = strength 0..1.
// A note is a pitch suddenly getting louder, or a sounding pitch on a beat. Slots past the last note have z = 0.
uniform vec3 uNotes[32];   // a uniform array: much cheaper per pixel than reading them from the data texture
vec3 note(int i) { return uNotes[i]; }
// The wave with hiss and cymbals filtered out (128 points): tones draw clean curves.
float swav(float x) { return texture(uData, vec2((128. + clamp(x, 0., 1.) * 127. + .5) / 256., .5 / 10.)).r; }
// The last ~4 minutes, one slot a second, for looks with a slow memory: k = 0 loudness, 1 talk, 2 noise, 3 pitch.
// x = 0 is four minutes ago, x = 1 is now.
float hist(float x, int k) { return texture(uData, vec2(clamp(x, 0., 1.) * 255. / 256. + .5 / 256., (6.5 + float(k)) / 10.)).r; }
float wav(float x) { return texture(uData, vec2(clamp(x, 0., 1.) * 255. / 256. + .5 / 256., 2.5 / 10.)).r; }
uniform vec3 uPalA, uPalB, uPalC;   // the look's palette: low, middle, high pitch
uniform vec3 uPal[7];               // the same palette as seven even steps, so it can hold a whole rainbow
vec3 pal(float x) { x = clamp(x, 0., 1.) * 6.; int i = min(int(x), 5); return mix(uPal[i], uPal[i + 1], x - float(i)); }
// No sin(): phone GPUs lose precision on sin of large numbers (frame counts), which made the hash constant (Sound Sparks went black).
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Smooth noise, 0..1 (simplex): slopes on a grid of triangles, so no square edges show, even when the noise bends other
// noise. Blending random values between the corners of a square grid leaves visible boxes.
float softCorner(vec2 i, vec2 d) { float h = hash(i); return dot(vec2(h, fract(h * 57.31)) * 2. - 1., d); }
float softNoise(vec2 p) { p *= .65;
  vec2 i = floor(p + (p.x + p.y) * .366025), a = p - i + (i.x + i.y) * .211325, k = a.x > a.y ? vec2(1, 0) : vec2(0, 1);
  vec2 b = a - k + .211325, c = a - .57735;
  vec3 h = max(.5 - vec3(dot(a, a), dot(b, b), dot(c, c)), 0.); h *= h; h *= h;
  return clamp(.5 + 40. * dot(h, vec3(softCorner(i, a), softCorner(i + k, b), softCorner(i + 1., c))), 0., 1.); }
// The last frame, minus a hair: 8-bit feedback multiplied by a decay near 1 never reaches black (it rounds back up).
// Past the edge of the screen it mirrors: repeating the edge pixel would smear straight streaks in from the sides.
vec3 prev(vec2 uv) { uv = 1. - abs(1. - mod(uv, 2.)); return max(texture(uPrev, uv).rgb - 1.6 / 255., 0.) * uTrail; }
vec3 kept(vec2 uv) { return texture(uPrev, uv).rgb; }   // for scrolling history, which must not fade per frame
// Centred coordinates in units of the screen's shorter side, so round looks fit upright phones as well as wide screens.
vec2 fitScale() { return uRes / min(uRes.x, uRes.y); }
vec2 centred() { return (vUv - .5) * fitScale(); }
vec2 uncentre(vec2 p) { return p / fitScale() + .5; }
// Long-side coordinates, for looks with a direction (a wave, a row of bars): x runs 0 to 1 along the screen's longer side
// (left to right when wide, top to bottom when tall), y runs across it, centred, in units of the shorter side.
// The Adjust panel's Direction can pin it: uDir 0 = follow the screen, 1 = left to right, 2 = top to bottom.
bool tall() { return uDir > 1.5 || (uDir < .5 && uRes.y > uRes.x); }
vec2 alongLong() { return tall() ? vec2(1. - vUv.y, vUv.x - .5) : vec2(vUv.x, vUv.y - .5); }
vec2 longToUv(vec2 q) { return tall() ? vec2(q.y + .5, 1. - q.x) : vec2(q.x, q.y + .5); }
float longRatio() { return tall() ? uRes.y / uRes.x : uRes.x / uRes.y; }
// Looks that grow up from a floor (bars, meters, scrolling history): grav() is x = pitch along the floor, y = height.
// Upright (uDir 1) is the screen itself; sideways the floor is the left edge, low notes at the bottom.
vec2 grav() { return tall() ? vUv.yx : vUv; }
vec2 gravToUv(vec2 q) { return tall() ? q.yx : q; }
vec2 gravRes() { return tall() ? uRes.yx : uRes; }
`;
  const COLOUR = '{colour}';   // filled in with the look's palette words
  // Palettes: colours from low pitch to high (three or more, evenly spaced) and words for low, middle and high. Colour always tracks pitch; the palette sets the mood.
  const PALETTES = {
    glow:   { name: 'Glow',   c: ['#ff3873', '#ad4dff', '#33d1ff'], w: ['pink', 'purple', 'blue'] },
    sunset: { name: 'Sunset', c: ['#5b2a9e', '#ff4f8b', '#ffb05c'], w: ['violet', 'rose', 'peach'] },
    ocean:  { name: 'Ocean',  c: ['#2336ff', '#00b8c4', '#a8ffe4'], w: ['deep blue', 'teal', 'seafoam'] },
    neon:   { name: 'Neon',   c: ['#ff1fa8', '#b8ff1f', '#1fe5ff'], w: ['magenta', 'lime', 'cyan'] },
    fire:   { name: 'Fire',   c: ['#b3120a', '#ff6a00', '#fff3b8'], w: ['ember red', 'orange', 'white-hot'] },
    ice:    { name: 'Ice',    c: ['#4d5cff', '#8fc8ff', '#ffffff'], w: ['indigo', 'sky blue', 'white'] },
    forest: { name: 'Forest', c: ['#138a3c', '#9be15d', '#fff1a6'], w: ['green', 'lime', 'pale gold'] },
    candy:  { name: 'Candy',  c: ['#ff5fc1', '#ffd166', '#5fe3ff'], w: ['pink', 'yellow', 'aqua'] },
    rainbow: { name: 'Rainbow', c: ['#ff2a3c', '#ff8a1f', '#ffe72e', '#2dea5b', '#1fdcff', '#3a62ff', '#b83dff'], w: ['red', 'green', 'violet'] },
    tropical: { name: 'Tropical', c: ['#ff4f5e', '#ffb52e', '#00d9b0'], w: ['coral', 'mango', 'turquoise'] },
    acid:   { name: 'Acid',   c: ['#7a1fff', '#12e07a', '#f2ff3a'], w: ['violet', 'green', 'acid yellow'] },
    berry:  { name: 'Berry',  c: ['#a3123f', '#ff3d6e', '#ffd3de'], w: ['wine', 'raspberry', 'blush'] },
    ultraviolet: { name: 'Ultraviolet', c: ['#3a12ff', '#c414ff', '#ffa3f4'], w: ['deep violet', 'purple', 'pale pink'] },
    moonlight: { name: 'Moonlight', c: ['#4a5878', '#a9b6cc', '#ffffff'], w: ['slate', 'silver', 'white'] },
  };
  // Plain looks draw the sound directly, like a meter (bars, scopes, rings); fancy ones build a scene from it.
  const FANCY = new Set(['bloom', 'tunnel', 'stars', 'sparks', 'kaleido', 'liquid', 'aurora', 'drive', 'lava', 'spirits', 'garden', 'ripples', 'city', 'fireworks', 'constellation', 'waves', 'ink', 'spiro', 'jelly', 'vinyl', 'galaxy', 'storm', 'butterfly', 'campfire', 'rain', 'tree', 'dandelion', 'lanterns', 'globe', 'planet', 'koi', 'hypertree']);
  const LOOK_PAL = { bars: 'glow', centre: 'neon', ring: 'candy', scope: 'ice', circle: 'ocean', bloom: 'sunset', tunnel: 'neon',
    waterfall: 'fire', stars: 'ice', hifi: 'glow', ridges: 'sunset', sparks: 'fire', kaleido: 'candy', stereo: 'ocean', liquid: 'ocean', aurora: 'forest', drive: 'neon', lava: 'sunset' };
  let palOverride = null; const lookPal = {};
  const palOf = (id) => PALETTES[lookPal[id] || (look(id) && look(id).pal) || palOverride || LOOK_PAL[id] || 'glow'] || PALETTES.glow;
  const words = (id) => palOf(id).w;
  const colourTag = (id) => { const w = words(id); return `🌈 colour = pitch (${w[0]} low, ${w[2]} high)`; };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  // A palette sampled at n even steps (what the shader's uPal holds).
  function steps(c, n) { const v = c.map(rgb), out = [];
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * (v.length - 1), k = Math.min(Math.floor(x), v.length - 2); for (let j = 0; j < 3; j++) out.push(v[k][j] + (v[k + 1][j] - v[k][j]) * (x - k)); }
    return out; }
  const LOOKS = [
    { id: 'bars', name: 'Spectrum Bars', opts: [{ name: 'Bars', choices: [[24, '24'], [48, '48'], [96, '96']], def: 48 }, { name: 'Peak markers', choices: [[1, 'On'], [0, 'Off']], def: 1 }], tags: ['🎚 a bar per pitch, low notes left', '📏 taller = louder', COLOUR], frag: `
void main() {
  vec2 q = grav(); float n = uOpt0, fx = q.x * n, f = fract(fx), bx = (floor(fx) + .5) / n;
  float h = spec(bx) * .85, pk = peak(bx) * .85, y = q.y;
  float gap = step(.14, f) * step(f, .86);
  vec3 c = pal(bx);
  vec3 col = c * step(y, h) * gap * (.45 + .7 * y / max(h, .01));
  col += vec3(1.) * gap * smoothstep(.006, 0., abs(y - pk - .006)) * .9 * uOpt1;
  col += pal(uPitch) * uBeat * .07 * (1. - y);
  o = vec4(max(col, prev(vUv) * .5), 1.);
}` },
    { id: 'centre', name: 'Centre Bars', tags: ['🥁 bass in the middle, highs at the sides', '📏 taller = louder', COLOUR], frag: `
void main() {
  vec2 q = alongLong();   // bars spread along the long side and grow across the short one
  float d = abs(q.x - .5) * 2., n = 32., fx = d * n, f = fract(fx), bx = (floor(fx) + .5) / n;
  float h = spec(bx) * .45 * (1. + .12 * uBeat), y = abs(q.y);
  float gap = step(.16, f) * step(f, .84);
  vec3 c = pal(bx);
  vec3 col = c * step(y, h) * gap * (.35 + .8 * y / max(h, .01));
  col += c * gap * exp(-max(0., y - h) * 45.) * .25;
  col += vec3(1.) * smoothstep(.003, 0., abs(q.y)) * .25;
  o = vec4(max(col, prev(vUv) * .6), 1.);
}` },
    { id: 'ring', name: 'Spectrum Ring', tags: ['🎚 pitch goes round: low at the bottom, high at the top', '🥁 bass → the ring swells', COLOUR], frag: `
void main() {
  vec2 p = centred(); float r = length(p), ax = abs(atan(p.x, -p.y)) / 3.14159;
  float n = 36., fx = ax * n, f = fract(fx), bx = (floor(fx) + .5) / n;
  float r0 = .14 + .05 * uBass + .08 * uBassHit + .02 * uBeat, h = spec(bx) * .27;
  float gap = step(.18, f) * step(f, .82);
  vec3 c = pal(bx);
  vec3 col = c * step(r0, r) * step(r, r0 + h) * gap * (.5 + .8 * (r - r0) / max(h, .01));
  col += pal(uPitch) * smoothstep(.01, 0., abs(r - r0 + .012)) * (.35 + uBeat);
  col += pal(uPitch) * (1. - smoothstep(0., r0, r)) * .18 * uBass;
  o = vec4(max(col, prev(uncentre(p * .984)) * .86), 1.);
}` },
    { id: 'scope', trail: 0, name: 'Oscilloscope', tags: ['〰 the sound wave itself', '⚡ fast wiggles = high notes', '🌈 colour = the main pitch'], frag: `
void main() {
  // The wave runs along the long side of the screen (down an upright phone), wiggling across the short side,
  // so it uses the room without being stretched.
  vec2 q = alongLong(); float t = q.x, a = q.y, L = longRatio();
  float k = .28 * (.55 + uLevel), dt = 1. / 256.;
  float w = wav(t) * k, s = (wav(t + dt) - wav(t - dt)) * k / (2. * dt) / L;
  float d = abs(a - w) / sqrt(1. + s * s);
  vec3 col = pal(uPitch) * (smoothstep(.006, 0., d) + .4 * exp(-d * 55.)) * 1.2 + vec3(1.) * smoothstep(.0025, 0., d) * .5;
  vec3 pv = prev(longToUv(q - vec2(0., sign(a) * .004))) * .9;
  o = vec4(max(col, pv), 1.);
}` },
    { id: 'circle', trail: 0, name: 'Sound Circle', tags: ['〰 the sound wave, wrapped in a circle', '🥁 bass → it grows', '🎹 mids → it turns'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), x = atan(p.y, p.x) / 6.28318 + .5;
  float xx = x < .5 ? x * 2. : 2. - x * 2.;
  float R = .2 + .05 * uBass + .09 * uBassHit + wav(xx) * .1 * (.5 + uLevel), d = abs(r - R);
  vec3 col = pal(uPitch) * (smoothstep(.006, 0., d) + .35 * exp(-d * 50.));
  float a = .004 + .02 * uMid; mat2 m = mat2(cos(a), -sin(a), sin(a), cos(a));
  o = vec4(max(col, prev(uncentre(m * p * .975)) * .9), 1.);
}` },
    { id: 'bloom', name: 'Bass Bloom', tags: ['🥁 bass → the centre swells', '💥 each beat → a ring flies out', '✨ highs → sparkles'], frag: `
void main() {
  vec2 p = centred(); float r = length(p);
  float R = .06 + .16 * uBass + .12 * uBassHit;
  vec3 c = pal(.08 + .3 * uMid);
  vec3 col = c * (smoothstep(R, R * .4, r) * (.6 + .6 * uLevel) + exp(-max(0., r - R) * 9.) * .45 * (.3 + uBass));
  // Rings fly out from it, one per beat, sharp because they're drawn fresh.
  float ph = fract(uDance);
  for (int j = 0; j < 4; j++) {
    float age = float(j) + ph, rr = R + .13 * age;
    col += pal(fract(uPitch + .1 * float(j))) * smoothstep(.009, 0., abs(r - rr)) * exp(-age * .7) * (.9 + 1.6 * uLevel) * (j == 0 ? 1. + smoothstep(.6, 1., uBeat) : 1.);
  }
  // Sparkles at fixed points, each lit by its own slice of the highs.
  vec2 g = p * 22., id = floor(g), f = fract(g) - .5, off = vec2(hash(id + 1.7), hash(id + 5.3)) - .5;
  col += pal(.95) * smoothstep(.13, 0., length(f - off * .6)) * step(.86, hash(id)) * smoothstep(.25, .8, spec(.65 + .35 * hash(id + 9.))) * smoothstep(.15, .4, r);
  o = vec4(col, 1.);
}` },
    { id: 'tunnel', name: 'Beat Tunnel', tags: ['💥 each beat → a bright ring rushes at you', '⚡ louder → faster', '🌈 colour = the main pitch'], frag: `
void main() {
  // A ring is born on each beat and rushes out at you, drawn fresh every frame so it stays sharp.
  vec2 p = centred(); float d = max(abs(p.x), abs(p.y));
  float ph = fract(uDance); vec3 col = vec3(0);
  for (int j = 0; j < 7; j++) {
    float age = float(j) + ph, rd = .035 * pow(1.75, age), w = .0035 * (1. + age * .9);
    float b = exp(-age * .28) * (.7 + 1.6 * uLevel) + (j == 0 ? smoothstep(.6, 1., uBeat) * (1. + uBassHit) : 0.);
    col += pal(fract(uPitch + float(j) * .06)) * (smoothstep(w, 0., abs(d - rd)) + .25 * exp(-abs(d - rd) / w * .35)) * b;
  }
  col += pal(uPitch) * smoothstep(.05, 0., length(p)) * (.15 + .6 * uBassHit);
  o = vec4(col, 1.);
}` },
    { id: 'waterfall', name: 'Song Waterfall', pal: 'ocean', tags: ['🎼 the song so far pours down from the top', '🎚 low notes left, high notes right', '💡 brighter = louder'], frag: `
void main() {
  vec2 q = grav(); float px = 1. / gravRes().y;
  if (q.y > 1. - 2.5 * px) { float v = spec(q.x); o = vec4(pal(q.x) * v * v * 1.35, 1.); return; }   // now, at the top
  o = vec4(kept(gravToUv(q + vec2(0., 2. * px))) * .996, 1.);   // everything earlier falls down
}` },
    { id: 'stars', name: 'Star Rush', tags: ['⚡ louder → you fly faster', '✨ each star glows with its own pitch', '💥 beats → stars flare'], frag: `
void main() {
  vec2 p = centred(); vec3 col = vec3(0);
  for (int L = 0; L < 5; L++) {
    float d = fract(float(L) / 5. + uTravel), sc = mix(16., .7, d), fade = smoothstep(0., .3, d) * smoothstep(1., .8, d);
    vec2 g = p * sc + float(L) * 17.3, id = floor(g), f = fract(g) - .5;
    vec2 off = vec2(hash(id + 3.1), hash(id + 7.7)) - .5;
    float band = hash(id + 11.), lv = spec(band), dist = length(f - off * .5);   // stays .25 clear of its cell's edge, so the glow is never cut off square
    float size = .035 + .08 * lv + .03 * uBeat;
    col += pal(band) * (smoothstep(size, 0., dist) + .3 * smoothstep(min(size * 3., .25), 0., dist)) * fade * (.45 + 2.2 * lv) * step(.35, hash(id));
  }
  o = vec4(max(col, prev(vUv) * .55), 1.);
}` },
    { id: 'hifi', name: 'Hi-Fi Meter', tags: ['🎚 a column per pitch, low notes left', '🟥 green → yellow → red = louder'], frag: `
void main() {
  vec2 m = vec2(.06, .1), a = (grav() - m) / (1. - 2. * m);
  if (a.x < 0. || a.x > 1. || a.y < 0. || a.y > 1.) { o = vec4(prev(vUv) * .5, 1.); return; }
  float cols = 16., segs = 18., cx = a.x * cols, sy = a.y * segs, si = floor(sy);
  float bx = (floor(cx) + .5) / cols, v = spec(bx), pk = floor(min(peak(bx), .999) * segs);
  float t = si / segs;
  vec3 c = t < .6 ? vec3(.25, 1., .45) : t < .83 ? vec3(1., .85, .2) : vec3(1., .25, .25);
  float mask = step(.1, fract(cx)) * step(fract(cx), .9) * step(.16, fract(sy)) * step(fract(sy), .84);
  float lit = step(si + .5, v * segs), pon = (si == pk && pk > 0.) ? 1. : 0.;
  vec3 col = c * mask * max(lit, max(pon * .9, .06));
  o = vec4(max(col, prev(vUv) * .45), 1.);
}` },
    { id: 'ridges', name: 'Ridge Lines', tags: ['🥁 bass in the middle, highs at the edges', '🎼 each line is a moment, scrolling back', '📏 taller = louder'], frag: `
void main() {
  vec2 q = grav(); float px = 1. / gravRes().y, x = q.x, pitch = abs(x - .5) * 2.;
  float win = smoothstep(1., .5, pitch) * smoothstep(0., .08, 1. - pitch);
  vec3 pv = kept(gravToUv(q - vec2(0., 1.5 * px))) * .994;
  // Every 6th frame stamp a new line with black beneath it: newer lines hide the older ones scrolling up behind.
  if (mod(uFrame, 6.) < 1.) {
    float base = .08, yc = base + spec(pow(pitch, .6)) * .42 * win;   // bass gets a narrower middle, so it isn't one tall block
    if (q.y < yc + 2. * px && q.y > base - 3. * px) {
      float line = smoothstep(2.5 * px, .5 * px, abs(q.y - yc));
      o = vec4(mix(vec3(1.), pal(pitch), .5) * line, 1.); return;
    }
  }
  o = vec4(pv, 1.);
}` },
    { id: 'sparks', name: 'Sound Sparks', tags: ['✨ every spark is a note, rising from its pitch (low left, high right)', '💥 beats → a burst of sparks', '⚡ sudden loudness → they shoot up faster'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float px = 1. / G.y;
  float curl = sin(q.y * 9. + uTime * 1.3) * .0012;
  vec3 pv = kept(gravToUv(q - vec2(curl, 4. * px * (1. + 2.5 * uHit)))) * .99;
  vec3 col = vec3(0);
  if (q.y < .07) {
    int cx = int(clamp(q.x * 64., 0., 63.)); float bx = (float(cx) + .5) / 64., f = texelFetch(uData, ivec2(cx, 5), 0).r;
    vec2 d = (q - vec2(bx, .035)) * G; float R = min(G.y * .012, G.x / 64. * .6) * (.8 + .6 * f);
    col = pal(bx) * step(.01, f) * smoothstep(R, R * .2, length(d)) * (2.4 + f);
  }
  o = vec4(max(col, pv), 1.);
}` },
    { id: 'kaleido', name: 'Kaleidoscope Flower', tags: ['🌸 petal width = how loud each pitch is', '⚡ louder → it turns faster', '💥 beats → it blooms outward'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), seg = 6.28318 / 6.;
  float a = mod(atan(p.y, p.x) + uTravel * 2.5, seg); a = abs(a - seg * .5) / (seg * .5);
  float bx = clamp(r / .46, 0., 1.), v = spec(bx) * (1. - .15 * bx);
  float inside = smoothstep(v + .02, v - .02, a) * step(r, .46);
  vec3 col = pal(bx) * inside * (.35 + .8 * v) + pal(bx) * smoothstep(.04, 0., abs(a - v)) * step(r, .46) * .6;
  col += pal(uPitch) * smoothstep(.05, 0., r) * (.3 + uBassHit);
  float k = .985 - .02 * uBeat;
  o = vec4(max(col, prev(uncentre(p * k)) * .9), 1.);
}` },
    { id: 'stereo', trail: 0, name: 'Stereo Scope', stereo: true, tags: ['〰 left and right channels traced against each other', '↕ a tall line = sound in the centre', '↔ wide shapes = wide stereo'], frag: `
void main() {
  vec2 p = centred(); float d = 1e9;
  vec2 a = vec2(0.);
  for (int i = 0; i < 256; i += 2) {
    float l = texelFetch(uData, ivec2(i, 3), 0).r, r = texelFetch(uData, ivec2(i, 4), 0).r;
    vec2 b = vec2(l - r, l + r) * .42;
    if (i > 0) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0., 1.); d = min(d, length(pa - ba * h)); }
    a = b;
  }
  vec3 col = pal(uPitch) * (smoothstep(.005, 0., d) + .35 * exp(-d * 60.)) * 1.3;
  o = vec4(max(col, prev(uncentre(p * .99)) * .86), 1.);
}` },
    { id: 'liquid', name: 'Liquid Light', pal: 'ocean', tags: ['💧 bass, voices and highs each pour their own ink', '🥁 bass → the liquid churns harder', '✨ highs → fine ripples on the surface'], frag: `
vec2 curl(vec2 p) { float e = .01, t = uTravel * 1.5;
  float a = softNoise(p * 2.5 + t) + .5 * softNoise(p * 5. - t);
  float b = softNoise((p + vec2(e, 0)) * 2.5 + t) + .5 * softNoise((p + vec2(e, 0)) * 5. - t);
  float c = softNoise((p + vec2(0, e)) * 2.5 + t) + .5 * softNoise((p + vec2(0, e)) * 5. - t);
  return vec2(c - a, -(b - a)) / e; }
vec3 pour(vec2 p, vec2 at, float amt, float x) { return (pal(x) + .15) * smoothstep(.07 + .08 * amt, 0., length(p - at)) * amt; }
void main() {
  vec2 p = centred();
  vec2 v = curl(p) * (.0025 + .007 * uBass + .01 * uBassHit + .002 * uTreb);   // one swirl field: computing a second, finer one doubled the cost
  vec3 pv = prev(uncentre(p - v)) * .993;
  float t = uTravel * 2.;
  vec3 ink = pour(p, .3 * vec2(sin(t * .9), cos(t * .7)), uBass * .8 + 1.5 * uBassHit, .05)
           + pour(p, .3 * vec2(sin(t * .6 + 2.1), cos(t * 1.1 + 1.)), uMid * .9, .5)
           + pour(p, .3 * vec2(sin(t * 1.3 + 4.2), cos(t * .8 + 3.)), uTreb * 1.1, .95);
  o = vec4(pv + ink * .35 * (1. - pv), 1.);   // ink mixes in without blowing out to white
}` },
    { id: 'aurora', name: 'Aurora', pal: 'forest', tags: ['🌌 curtains of light, low pitches left, high right', '📏 louder → they reach higher', '✨ highs → they shimmer'], frag: `
void main() {
  float x = vUv.x, y = vUv.y;
  vec3 col = vec3(0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i), sw = sin(x * (4. + fi * 2.5) + uTravel * (1.5 + fi * .7) + fi * 2.) * .05;
    float bx = clamp(x + sw, 0., 1.), v = spec(bx);
    float base = .22 + .1 * fi + sw, h = .1 + .55 * v;
    float up = (y - base) / h;
    float curtain = smoothstep(-.05, .05, up) * exp(-max(up, 0.) * 2.2) * step(up, 1.4);
    float rays = .55 + .45 * sin(x * 160. + fi * 7. + sin(x * 9. + uTime) * 3. + uTime * (.5 + 5. * uTreb));
    col += pal(bx) * curtain * rays * (.35 + .9 * v) * (1. - .2 * fi);
  }
  col *= 1. + .5 * uBeat;
  float stars = step(.998, hash(floor(vUv * uRes / 2.))) * (.25 + .75 * uTreb) * smoothstep(.5, 1., y);
  o = vec4(max(col + stars, prev(vUv) * .55), 1.);
}` },
    { id: 'drive', name: 'Night Drive', pal: 'neon', tags: ['🏔 the skyline is the spectrum, low notes left', '🚗 louder → you drive faster', '🌅 bass → the sun pulses; beats flash the road'], frag: `
void main() {
  vec2 uv = vUv; float hz = .42;
  vec3 col = vec3(0);
  if (uv.y > hz) {
    float y = uv.y - hz;
    // Sun: grows with the bass, striped like an 80s sunset.
    vec2 sp = (uv - vec2(.5, hz + .2)) * fitScale();
    float r = length(sp), R = .14 + .04 * uBass + .05 * uBassHit;
    float stripes = step(.5, fract((uv.y - hz) * 40.)) + step(hz + .2, uv.y);
    col += mix(pal(0.), vec3(1., .85, .35), clamp((uv.y - hz) / .35, 0., 1.)) * smoothstep(R, R - .006, r) * min(stripes, 1.);
    col += pal(.3) * .25 * exp(-r * 6.) * (.5 + uBass);
    // Skyline: the spectrum as mountains, mirrored so bass sits in the middle.
    float bx = abs(uv.x - .5) * 2., m = .03 + .3 * spec(bx);
    if (y < m) col = pal(bx) * (.25 + .5 * y / m) + pal(bx) * smoothstep(.006, 0., m - y);
  } else {
    // Road grid in perspective, scrolling with the music.
    float z = .5 / max(hz - uv.y, .001), x = (uv.x - .5) * z;
    float gz = fract(z * .5 - uTravel * 6.), gx = fract(x * 2.);
    float line = max(smoothstep(.04 * z, 0., min(gz, 1. - gz)), smoothstep(.03 * z, 0., min(gx, 1. - gx)));
    float fade = exp(-z * .08);
    col = pal(.95) * line * fade * (.5 + .9 * uBeat) + pal(.5) * .08 * fade * uBeat;
  }
  o = vec4(max(col, prev(vUv) * .35), 1.);
}` },
    { id: 'lava', name: 'Lava Lamp', pal: 'sunset', tags: ['🫧 three blobs: bass, voices, highs', '📏 each one swells when its part is loud', '💥 beats → they glow hotter'], frag: `
void main() {
  vec2 p = centred(); float t = uTravel * 2.;
  float f = 0.; vec3 tint = vec3(0); float wsum = 0.;
  for (int i = 0; i < 6; i++) {
    float fi = float(i), band = mod(fi, 3.);
    float amt = band < .5 ? uBass + .6 * uBassHit : band < 1.5 ? uMid : uTreb;
    vec2 c = vec2(sin(t * (.5 + .13 * fi) + fi * 1.9) * .32, sin(t * (.37 + .11 * fi) + fi * 2.7) * .3);
    float r = .05 + .09 * amt, w = r * r / max(dot(p - c, p - c), 1e-4);
    f += w; tint += pal(band * .45 + .05) * w; wsum += w;
  }
  tint /= wsum;
  float edge = smoothstep(.9, 1.1, f);
  vec3 col = tint * edge * (.7 + .5 * uBeat) + tint * .25 * smoothstep(.35, 1., f) * (1. - edge);
  o = vec4(max(col, prev(vUv) * .5), 1.);
}` },
    { id: 'spirits', name: 'Spirits', pal: 'glow', opts: [{ name: 'Dancers', choices: [[0, 'Fit the screen'], [1, '1'], [2, '2'], [3, '3'], [5, '5']], def: 0 }], tags: ['💃 glowing figures dance on the beat', '🥁 bass → they bounce', '🎹 mids → arms rise', '✨ highs → they shimmer'], frag: `
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
vec2 limb(float a) { return vec2(sin(a), -cos(a)); }   // 0 = hanging down, pi = straight up
// One figure: feet at y = 0, about 1 tall. ph is its place in the dance (one sway every two beats).
float dancer(vec2 q, float ph, float bounce, float arms) {
  float sw = sin(ph), dip = abs(cos(ph));
  vec2 hip = vec2(.05 * sw, .5 - .07 * bounce - .04 * dip);
  vec2 neck = hip + vec2(.09 * sw, .3), head = neck + vec2(.04 * sw, .11);
  float d = min(length(q - head) - .06, seg(q, hip, neck) - .035 - .02 * smoothstep(.0, .3, q.y - hip.y));
  for (int side = 0; side < 2; side++) {
    float sg = side == 0 ? -1. : 1.;
    vec2 sh = neck + vec2(.07 * sg, -.02);
    float up = .5 + arms * (1.9 + .7 * sin(ph + sg * 1.4));
    vec2 el = sh + limb(up) * vec2(sg, 1.) * .17;
    vec2 ha = el + limb(up + .6 + .5 * sin(ph * 2. + sg)) * vec2(sg, 1.) * .15;
    d = min(d, min(seg(q, sh, el), seg(q, el, ha)) - .018);
    vec2 ft = vec2(.13 * sg + .05 * sin(ph + sg), 0.);
    vec2 kn = mix(hip + vec2(.06 * sg, 0.), ft, .5) + vec2(.06 * sg * (.4 + bounce), .02);
    d = min(d, min(seg(q, hip + vec2(.05 * sg, 0.), kn), seg(q, kn, ft)) - .022);
  }
  return d;
}
void main() {
  vec2 fs = fitScale(), p = centred();
  float n = uOpt0 > .5 ? uOpt0 : clamp(floor(fs.x * 2.), 2., 4.), gap = fs.x / n, H = min(.55, gap * 1.3);
  float ground = -H * .55, beatAng = uDance * 1.5708;
  vec3 col = vec3(0);
  for (float i = 0.; i < 6.; i++) {
    if (i >= n) break;
    vec2 q = (p - vec2((i - (n - 1.) * .5) * gap, ground)) / H;
    // Spirits, not stick figures: wavering edges, and legs that dissolve into mist.
    q.x += (.03 + .05 * smoothstep(.5, 0., q.y)) * sin(q.y * 7. + uTime * 1.6 + i * 2.1) * (1. + uTreb);
    float mist = smoothstep(-.05, .45, q.y);
    float d = dancer(q, beatAng + i * .45, uBass + uBassHit, .35 + uMid * 1.2) * H;
    vec3 c = pal(fract(.12 + i / n * .8 + uPitch * .3));
    float shimmer = 1. + uTreb * .8 * (hash(floor(vUv * uRes / 3.) + i + floor(uTime * 20.)) - .5);
    col += c * mist * (smoothstep(.008, 0., d) * .5 + .6 * exp(-max(d, 0.) * 14.)) * (.5 + .6 * uLevel + .5 * uBeat) * shimmer;
  }
  vec3 pv = prev(vUv - vec2(.0015 * sin(vUv.y * 9. + uTime), .004)) * .91;   // afterimages rise and curl like smoke
  o = vec4(max(col, pv), 1.);
}` },
    { id: 'garden', name: 'Flower Garden', pal: 'candy', opts: [{ name: 'Flowers', choices: [[0, 'Fit the screen'], [5, '5'], [8, '8'], [12, '12']], def: 0 }], tags: ['🌸 a flower per pitch, low notes left', '📏 louder → it grows taller and opens wider', '🥁 the beat → they sway together'], frag: `
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
void main() {
  vec2 q = grav(), G = gravRes(); float A = G.x / G.y; vec2 p = vec2(q.x * A, q.y);
  float N = uOpt0 > .5 ? uOpt0 : clamp(floor(A * 6.), 5., 12.);
  vec3 col = vec3(0);
  for (int i = 0; i < 12; i++) {
    float fi = float(i); if (fi >= N) break;
    float bx = (fi + .5) / N, v = spec(bx), x0 = bx * A;
    float sway = .035 * sin(uDance * 3.14159 + fi * 1.7) * (.4 + uLevel);
    float h = .16 + .05 * fract(fi * .618) + .5 * v;
    vec2 top = vec2(x0 + sway, h), mid = vec2(x0 + sway * .35, h * .5);
    float ds = min(seg(p, vec2(x0, 0.), mid), seg(p, mid, top));
    col = max(col, mix(vec3(.1, .34, .16), pal(bx), .25) * smoothstep(.007, .003, ds));
    // A leaf halfway up, on alternating sides.
    vec2 lf = (p - mid) * mat2(.8, -.6, .6, .8) * vec2(1., 2.6) - vec2((mod(fi, 2.) * 2. - 1.) * .03, 0.);
    col = max(col, vec3(.12, .42, .2) * smoothstep(.03, .022, length(lf)) * step(.15, h));
    vec2 d = p - top; float r = length(d), a = atan(d.y, d.x) + uTravel * 2. * (mod(fi, 2.) * 2. - 1.);
    float R = .03 + .08 * v * (1. + .25 * uBeat);
    float edge = R * (.5 + .5 * abs(cos(a * 2.5)));
    vec3 petal = pal(bx) * smoothstep(edge, edge - .005, r) * (.55 + .5 * v + .25 * smoothstep(edge * .9, edge * .3, r));
    col = max(col, petal);
    col += pal(1. - bx) * smoothstep(R * .3, R * .18, r) * (.7 + .8 * uBeat);
    col += pal(bx) * exp(-r / (R + .001) * 2.2) * .22 * v;
  }
  o = vec4(max(col, prev(vUv) * .3), 1.);
}` },
    { id: 'ripples', name: 'Pond Ripples', pal: 'ocean', tags: ['💧 every note drops a ripple: high notes high, low notes low', '📏 stronger notes make bigger waves', '🌈 each ripple glows in its note\'s colour'], frag: `
void main() {
  vec2 p = centred(); float h = 0.; vec3 tint = vec3(0); float tw = .001;
  for (int i = 0; i < 16; i++) {
    vec3 n = note(i); if (n.z < .01) continue;
    vec2 c = vec2((fract(n.x * 5.7 + n.z * 2.9) - .5) * .8, (n.x - .5) * .8);   // pitch is height
    float r = length(p - c), front = n.y * .32, env = n.z * exp(-n.y * 1.1) * smoothstep(.0, .05, front);
    float band = exp(-pow((r - front) / (.03 + .05 * n.y), 2.));
    float w = sin((r - front) * 70.) * band * env;
    h += w; tint += pal(n.x) * abs(w); tw += abs(w);
  }
  tint /= tw;
  vec3 water = mix(uPalA * .08, uPalB * .12, smoothstep(-.6, .6, p.y));
  vec3 col = water + tint * max(h, 0.) * 1.3 + vec3(1.) * smoothstep(.5, .9, h) * .35 + tint * max(-h, 0.) * .15;
  col += pal(uPitch) * .05 * uBeat;
  o = vec4(col, 1.);
}` },
    { id: 'harmono', trail: 0, name: 'Harmonograph', pal: 'ice', tags: ['〰 the sound wave drawn against itself a moment later', '🎵 a pure note → a clean loop; a rich sound → a tangle', '📏 louder → bigger'], frag: `
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
void main() {
  vec2 p = centred(); float lag = .03 + .05 * uPitch;
  // Plot (now + a moment later, now - a moment later): the sum and difference, each scaled to fill the screen,
  // so a pure note draws a round loop and a rich sound a tangle, whatever the volume.
  vec2 m = vec2(.02);
  for (int i = 0; i < 24; i++) { float s = float(i) / 24. * .75, u = swav(s), w = swav(s + lag); m = max(m, abs(vec2(u + w, u - w))); }
  vec2 k = (.22 + .18 * uLevel) / m;
  float ca = cos(uTravel * 3.), sa = sin(uTravel * 3.); mat2 rot = mat2(ca, -sa, sa, ca);
  float d = 1e9;
  vec2 last = rot * (vec2(swav(0.) + swav(lag), swav(0.) - swav(lag)) * k);
  for (int i = 1; i < 72; i++) {
    float s = float(i) / 72. * .75, u = swav(s), w = swav(s + lag);
    vec2 cur = rot * (vec2(u + w, u - w) * k);
    d = min(d, seg(p, last, cur)); last = cur;
  }
  vec3 col = pal(uPitch) * (smoothstep(.006, 0., d) + .35 * exp(-d * 40.)) * (1. + .5 * uBeat) + vec3(1.) * smoothstep(.002, 0., d) * .4;
  o = vec4(max(col, prev(uncentre(p * .985)) * .86), 1.);
}` },
    { id: 'fireworks', name: 'Fireworks', pal: 'neon', tags: ['🎆 every note launches a firework: high notes burst high, low notes low', '📏 stronger notes fly higher and burst wider', '🌈 each one in its note\'s colour'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float A = G.x / G.y; vec2 p = vec2(q.x * A, q.y);
  vec3 col = vec3(0);
  for (int i = 0; i < 32; i++) {
    vec3 n = note(i); if (n.z < .01 || n.y > 2.5) continue;
    float x0 = (.08 + .84 * fract(n.x * 6.13 + n.z * 3.7)) * A, top = .22 + .6 * n.x, rise = .28;   // high notes burst high
    vec3 c = pal(n.x);
    if (n.y < rise) { float u = n.y / rise; vec2 sh = vec2(x0, top * u * (2. - u)); col += c * (smoothstep(.009, 0., length(p - sh)) * 1.8 + exp(-length(p - sh) * 60.) * .5); continue; }
    float tb = n.y - rise, R = tb * (.22 + .3 * n.z) / (1. + tb * 2.), fade = exp(-tb * 1.8) * smoothstep(32., 22., float(i));
    vec2 ctr = vec2(x0, top);
    if (length(p - ctr) > R + .05 + .1 * tb * tb) continue;
    // 12 sparks flying out evenly; only the one nearest this pixel's direction can touch it.
    vec2 pd = p - ctr + vec2(0., .1 * tb * tb);
    float off = n.x * 9., k = floor((atan(pd.y, pd.x) - off) / .5236 + .5), a = k * .5236 + off;
    float sd = length(pd - vec2(cos(a), sin(a)) * R);
    col += c * (smoothstep(.009, 0., sd) * 2. + exp(-sd * 70.) * .6) * fade;
    col += c * exp(-length(p - ctr) * 30.) * .45 * exp(-tb * 8.);
  }
  o = vec4(max(col, prev(vUv) * .9), 1.);
}` },
    { id: 'constellation', name: 'Constellations', pal: 'ice', tags: ['⭐ every note becomes a star: high notes high, low notes low', '🔗 notes played one after another are joined by lines', '✨ highs → the stars twinkle'], frag: `
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
void main() {
  vec2 p = centred(), F = fitScale() * .5; vec3 col = vec3(0);
  vec2 lastP = vec2(0); float lastA = 99.;
  for (int i = 0; i < 24; i++) {
    vec3 n = note(i); if (n.z < .01) break;
    // Where a star sits comes from its note alone: pitch is height, and a fixed sideways scatter.
    vec2 sp = vec2((fract(n.x * 7.31 + n.z * 3.17) - .5) * 1.8 * F.x, (n.x - .5) * 1.7 * F.y);
    float life = exp(-n.y * .6) * smoothstep(24., 16., float(i)), d = length(p - sp); vec3 c = pal(n.x);
    col += c * (smoothstep(.005 + .01 * n.z, 0., d) * 1.5 + exp(-d * 60.) * .5) * life;
    col += c * life * (exp(-abs(p.x - sp.x) * 500.) + exp(-abs(p.y - sp.y) * 500.)) * exp(-d * 22.) * (.3 + .9 * uTreb);
    if (lastA < 2.5 && n.y < 2.5) col += c * smoothstep(.0025, 0., seg(p, sp, lastP)) * .4 * exp(-max(n.y, lastA) * .9);
    lastP = sp; lastA = n.y;
  }
  col += pal(uPitch) * .03 * uBeat;
  o = vec4(max(col, prev(vUv) * .7), 1.);
}` },
    { id: 'waves', name: 'Ocean Waves', pal: 'ocean', tags: ['🌊 five rows of waves: bass at the back, highs in front', '📏 louder → that row swells higher', '🥁 beats → the crests foam'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float A = G.x / G.y, x = q.x * A;
  vec3 col = mix(vec3(.01, .015, .045), vec3(.03, .05, .12) + pal(uPitch) * .04, q.y);
  for (int i = 0; i < 5; i++) {
    float fi = float(i), band = fi / 4., lv = spec(.06 + band * .8);
    float base = .66 - fi * .12, amp = .012 + .075 * lv * (1. - fi * .13), k = 2.2 + fi * 1.6;
    float dir = mod(fi, 2.) * 2. - 1., ph = uTravel * (5. + fi * 3.) * dir;
    float y = base + amp * sin(x * k * 3.14159 + ph) + amp * .45 * sin(x * k * 6.9 - ph * 1.3 + fi);
    if (q.y < y) {
      col = pal(band) * (.17 + .5 * lv) * (.5 + .5 * smoothstep(y - .14, y, q.y));
      col += vec3(1.) * smoothstep(.007, 0., y - q.y) * (.2 + .7 * lv + .6 * uBeat);
    }
  }
  o = vec4(col, 1.);
}` },
    { id: 'ink', name: 'Ink Bloom', pal: 'candy', tags: ['🎨 every note drops ink: high notes high, low notes low', '📏 stronger notes spread wider', '💧 the ink slowly drifts and fades'], frag: `
void main() {
  vec2 p = centred(), F = fitScale() * .5; vec3 col = vec3(0);
  for (int i = 0; i < 12; i++) {
    vec3 n = note(i); if (n.z < .01) break; if (n.y > 1.6) continue;
    vec2 c = vec2((fract(n.x * 5.13 + n.z * 2.71) - .5) * 1.7 * F.x, (n.x - .5) * 1.4 * F.y), d = p - c;   // pitch is height
    float r = length(d), R = .03 + .2 * n.z * sqrt(n.y / 1.6 + .03);
    float edge = R * (.75 + .5 * softNoise(d / R * 2.2 + n.x * 37.));
    float blot = smoothstep(edge, edge * .55, r), rim = smoothstep(.018, 0., abs(r - edge));
    col += pal(n.x) * (blot * .22 + rim * .4) * exp(-n.y * 1.1) * (.6 + n.z);
  }
  // The ink already on the page drifts a little and fades, so the picture keeps the last few seconds.
  vec2 w = vec2(softNoise(vUv * 5. + uTravel * 2.), softNoise(vUv * 5. + 7.3 - uTravel * 2.)) - .5;
  o = vec4(max(col, prev(vUv + w * .004) * .975), 1.);
}` },
    { id: 'spiro', name: 'Spirograph', pal: 'glow', tags: ['⚙️ three gears: bass the big one, mids the middle, highs the small', '📏 louder → that gear grows, reshaping the pattern', '🥁 beats → it flashes'], frag: `
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
void main() {
  vec2 p = centred(); float ro = uTravel * 2.;
  float R1 = .2 + .1 * uBass + .05 * uBassHit, R2 = .05 + .11 * uMid, R3 = .02 + .08 * uTreb;
  float d = 1e9, at = 0.;
  // Each gear's arm turns by a fixed step per segment: step the rotations instead of calling sin/cos every time.
  vec2 e1 = vec2(cos(ro), sin(ro)), e2 = vec2(cos(-ro * 1.5), sin(-ro * 1.5)), e3 = vec2(cos(ro * 3.), sin(ro * 3.));
  const float st = 6.28318 / 110.;
  vec2 w1 = vec2(cos(st), sin(st)), w2 = vec2(cos(-4. * st), sin(-4. * st)), w3 = vec2(cos(11. * st), sin(11. * st));
  vec2 last = R1 * e1 + R2 * e2 + R3 * e3;
  for (int i = 1; i <= 110; i++) {
    e1 = vec2(e1.x * w1.x - e1.y * w1.y, e1.x * w1.y + e1.y * w1.x);
    e2 = vec2(e2.x * w2.x - e2.y * w2.y, e2.x * w2.y + e2.y * w2.x);
    e3 = vec2(e3.x * w3.x - e3.y * w3.y, e3.x * w3.y + e3.y * w3.x);
    vec2 cur = R1 * e1 + R2 * e2 + R3 * e3;
    float di = seg(p, last, cur); if (di < d) { d = di; at = float(i) * st; }
    last = cur;
  }
  vec3 c = pal(fract(uPitch + .12 * sin(at * 2.)));
  vec3 col = c * (smoothstep(.005, 0., d) + .3 * exp(-d * 45.)) * (1. + .7 * uBeat) + vec3(1.) * smoothstep(.0018, 0., d) * .35;
  float ca = cos(.006), sa = sin(.006);
  o = vec4(max(col, prev(uncentre(mat2(ca, -sa, sa, ca) * p * .995)) * .9), 1.);
}` },
    { id: 'jelly', name: 'Jellyfish', pal: 'ocean', tags: ['🪼 the bell squeezes on every beat', '🎚 a tentacle per pitch, low notes left', '📏 louder → that tentacle trails longer'], frag: `
void main() {
  vec2 p = centred(); vec3 col = vec3(0);
  float sq = pow(1. - fract(uDance), 3.);   // 1 right on the beat, easing back before the next
  float bw = .27 * (1. - .16 * sq), bh = .17 * (1. + .22 * sq);
  vec2 bc = vec2(0., .2 + .03 * sq);
  vec2 b = (p - bc) / vec2(bw, bh); float rb = length(b), top = step(-.2, b.y);
  vec3 c = pal(uPitch);
  col += c * smoothstep(1., .85, rb) * top * (.18 + .3 * uLevel + .3 * sq);
  col += c * smoothstep(.07, 0., abs(rb - 1.)) * top * (.7 + .5 * sq);
  col += mix(c, vec3(1.), .5) * smoothstep(.45, .2, length((p - bc - vec2(0., .02)) / vec2(bw, bh * .7))) * .25 * top;
  float rim = bc.y - bh * .2;
  for (int i = 0; i < 12; i++) {
    float fi = float(i), u = (fi + .5) / 12., v = spec(u), len = .14 + .52 * v;
    float yy = rim - p.y; if (yy < 0. || yy > len) continue;
    float x = (u - .5) * 1.8 * bw * (1. + yy * .5) + .035 * sin(yy * 13. - uTravel * 14. + fi * 1.3) * (yy / len + .15);
    col += pal(u) * smoothstep(.007, 0., abs(p.x - x)) * (1. - yy / len) * (.5 + 1.1 * v);
  }
  o = vec4(max(col, prev(vUv + vec2(0., .0025)) * .86), 1.);
}` },
    { id: 'vinyl', name: 'Record Player', pal: 'sunset', tags: ['💿 the record\'s grooves light up by pitch: low notes at the rim, high notes near the label', '📏 louder → brighter grooves', '🥁 beats → the label flashes'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), a = atan(p.y, p.x), R = .44;
  float spin = a - uTravel * 9.;
  vec3 col = vec3(0);
  if (r < R) {
    float pitch = clamp(1. - (r - .11) / (R - .11), 0., 1.), v = spec(pitch);
    float groove = .5 + .5 * sin(r * 950.);
    float along = .65 + .35 * abs(swav(fract(spin / 6.28318)));   // the wave itself, spinning with the record
    col = vec3(.025) + vec3(.035) * groove + vec3(.12) * pow(abs(cos(spin)), 60.) * groove;
    col += pal(pitch) * sqrt(v) * v * along * (.45 + .55 * groove) * 2.;
    if (r < .11) {
      col = mix(pal(uPitch), pal(fract(uPitch + .5)), step(.075, r)) * (.45 + .55 * uBeat);
      col *= smoothstep(.009, .013, r) * (.85 + .15 * cos(spin * 2.));
    }
  }
  col += pal(uPitch) * smoothstep(.006, 0., abs(r - R)) * (.3 + .5 * uLevel);
  o = vec4(col, 1.);
}` },
    { id: 'galaxy', name: 'Galaxy', pal: 'glow', tags: ['🌌 a spiral galaxy: bass at the core, highs at the edge', '📏 louder → that ring of the arms shines brighter', '⚡ louder → it turns faster'], frag: `
void main() {
  vec2 p = centred(); float ro = uTravel * 3., cr = cos(ro), sr = sin(ro);
  vec2 g = p * .8; g.y /= .62; g = mat2(cr, -sr, sr, cr) * g;   // tilt the disc away from us, then turn it
  float r = length(g), a = atan(g.y, g.x);
  float pitch = clamp(r / .5, 0., 1.), v = spec(pitch);
  float arm = pow(.5 + .5 * cos((a - log(r + .03) * 2.4) * 2.), 3.);
  vec3 col = pal(pitch) * (arm * (.2 + 1.1 * sqrt(v)) + .05) * smoothstep(.55, .05, r);
  vec2 cell = g * 55.; float h = hash(floor(cell));
  col += vec3(1.) * step(.975, h) * smoothstep(.4, .0, length(fract(cell) - .5)) * (arm * .8 + .15) * (.35 + uTreb) * step(r, .55);
  col += mix(pal(0.), vec3(1.), .4) * exp(-r * (16. - 5. * uBeat)) * (.5 + .7 * uBass + .6 * uBeat);
  o = vec4(max(col, prev(vUv) * .45), 1.);
}` },
    { id: 'storm', name: 'Thunderstorm', pal: 'ice', tags: ['⚡ every beat strikes lightning, low sounds left, high sounds right', '🥁 bass → the clouds glow', '📏 louder beats → brighter bolts'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float A = G.x / G.y; vec2 p = vec2(q.x * A, q.y);
  float cl = smoothstep(.62, .95, q.y + .06 * sin(p.x * 4. + uTravel * 2.) + .04 * sin(p.x * 11. - uTravel * 3.));
  vec3 col = mix(vec3(.008, .01, .025), pal(.25) * (.06 + .3 * uBass + .35 * uBeat), cl);
  col += pal(.25) * .12 * uBeat * (1. - q.y);   // the land lit by the flash
  if (uBeat > .8) {
    // The bolt's path is fixed by which beat this is; where it lands follows the sound's pitch.
    float bi = floor(uDance + .5), x = (.12 + .76 * uPitch) * A;
    float yy = (.8 - q.y) / .8 * 14., si = floor(yy), sf = fract(yy);
    float o0 = si < .5 ? 0. : (hash(vec2(si, bi)) - .5) * .11, o1 = (hash(vec2(si + 1., bi)) - .5) * .11;
    float bx = x + mix(o0, o1, sf), d = abs(p.x - bx) * step(0., yy) * step(q.y, .8) + step(.8, q.y) + step(14., yy);
    col += vec3(1.) * smoothstep(.004, 0., d) * uBeat + pal(.6) * exp(-d * 60.) * .6 * uBeat;
  }
  o = vec4(max(col, prev(vUv) * .8), 1.);
}` },
    { id: 'butterfly', name: 'Butterfly', pal: 'candy', tags: ['🦋 the wings beat with the music, two beats per flap', '🌈 colour bands from body to wingtip = low notes to high notes', '📏 louder → that band shines; bass → the eyespots grow'], frag: `
float ell(vec2 p, vec2 c, vec2 r, float a) { p -= c; float ca = cos(a), sa = sin(a); return length(mat2(ca, -sa, sa, ca) * p / r); }
void main() {
  vec2 p = centred(); float flap = .35 + .65 * abs(cos(uDance * 1.5708));
  vec2 w = vec2(abs(p.x) / flap, p.y - .02);
  float s = 1.05 + .12 * uLevel;
  float up = ell(w, vec2(.2, .11) * s, vec2(.21, .15) * s, .45), lo = ell(w, vec2(.15, -.12) * s, vec2(.13, .12) * s, -.5);
  float wing = min(up, lo), inside = smoothstep(1., .96, wing);
  float u = clamp(length(w) / (.42 * s), 0., 1.), v = spec(u);
  float vein = smoothstep(.08, 0., abs(fract(atan(w.y, w.x) * 2.5) - .5)) * .35;
  vec3 col = pal(u) * inside * (.25 + 1.1 * v) * (1. - vein);
  col += pal(u) * smoothstep(.06, 0., abs(wing - 1.)) * .8;   // the wing's edge
  float eye = ell(w, vec2(.26, .14) * s, vec2(1.) * (.025 + .04 * uBass + .02 * uBassHit), 0.);
  col = mix(col, pal(1. - u) * (.8 + .6 * uBeat), smoothstep(1., .85, eye) * inside);
  col = mix(col, vec3(.015), smoothstep(.5, .4, eye) * inside);
  col *= mix(1., .55, smoothstep(.6, 1., 1. - flap));   // wings tilted away look darker
  float body = length(vec2(p.x * 3.2, max(abs(p.y + .02) - .12, 0.)));
  col += mix(pal(uPitch), vec3(1.), .3) * smoothstep(.04, .015, body);
  o = vec4(max(col, prev(vUv) * .5), 1.);
}` },
    { id: 'campfire', name: 'Campfire', pal: 'fire', tags: ['🔥 the flames are the spectrum: bass in the middle, highs at the edges', '📏 louder → that part of the fire leaps higher', '✨ every note throws up an ember'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float A = G.x / G.y; vec2 p = vec2(q.x * A, q.y);
  float u = clamp(abs(q.x - .5) * 2.3, 0., 1.);   // bass in the middle of the fire, highs at its edges
  float sv = (spec(u - .04) + spec(u) + spec(u + .04)) / 3., h = (.07 + .62 * sv * (1. - .5 * u) + .12 * uBeat) * (1. - u * u);
  float n = softNoise(vec2(p.x * 7., p.y * 5. - uTravel * 24.)) + .5 * softNoise(vec2(p.x * 15., p.y * 11. - uTravel * 40.));
  float f = clamp(1. - q.y / max(h, .001) + (n - .75) * .9 * q.y / max(h, .05), 0., 1.);
  vec3 col = pal(f * .95) * smoothstep(.0, .35, f) * (.5 + .8 * f);
  for (int i = 0; i < 20; i++) {
    vec3 e = note(i); if (e.z < .01) break; if (e.y > 2.) continue;
    vec2 ep = vec2((.5 + (fract(e.z * 7.3) > .5 ? 1. : -1.) * e.x * .42) * A + .04 * sin(e.y * 5. + e.x * 30.), .12 + e.y * (.25 + .2 * e.z));
    col += pal(.75) * smoothstep(.006, 0., length(p - ep)) * (1. - e.y / 2.) * 1.5;
  }
  o = vec4(max(col, prev(vUv) * .35), 1.);
}` },
    { id: 'rain', name: 'Rain on Glass', pal: 'neon', tags: ['🌃 blurry lights behind the glass, one per pitch: louder → brighter', '💧 every note lands a raindrop on the window', '📏 stronger notes → bigger drops'], frag: `
void main() {
  vec2 p = centred(), F = fitScale() * .5; vec3 col = vec3(.006, .008, .02);
  for (int i = 0; i < 14; i++) {
    float fi = float(i), b = (fi + .5) / 14., v = spec(b);
    vec2 c = vec2((fract(fi * .618 + .1) - .5) * 1.8 * F.x, (fract(fi * .382 + .3) - .5) * 1.6 * F.y);
    float r = length(p - c), R = .07 + .06 * fract(fi * .77);
    col += pal(b) * (smoothstep(R, R * .8, r) * (.05 + .55 * v) + smoothstep(.012, 0., abs(r - R)) * .12 * v);
  }
  for (int i = 0; i < 24; i++) {
    vec3 n = note(i); if (n.z < .01) break; if (n.y > 4.) continue;
    vec2 c = vec2((fract(n.x * 3.7 + n.z * 5.3) - .5) * 1.8 * F.x, (n.x - .4) * 1.5 * F.y - n.y * n.y * .03);   // pitch is height
    float R = .009 + .016 * n.z, r = length((p - c) * vec2(1., .85)), life = (1. - n.y / 4.) * smoothstep(24., 16., float(i));
    col = mix(col, vec3(.015) + pal(n.x) * .3, smoothstep(R, R * .7, r) * .85 * life);
    col += vec3(1.) * smoothstep(R * .45, 0., length(p - c - vec2(-R * .3, R * .35))) * .8 * life;
    col += pal(n.x) * smoothstep(.0035, 0., abs(r - R)) * .6 * life;
  }
  o = vec4(max(col, prev(vUv) * .55), 1.);
}` },
    { id: 'pendulum', name: 'Pendulum Wave', pal: 'glow', tags: ['⏱ a pendulum per pitch, low notes left, each timed to the beat a little faster than the last', '📏 louder → that pendulum swings wider', '🌀 over a few bars they fall into patterns and back into line'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float A = G.x / G.y; vec2 p = vec2(q.x * A, q.y);
  vec3 col = vec3(0); float N = clamp(floor(A * 14.), 12., 24.);
  for (int i = 0; i < 24; i++) {
    float fi = float(i); if (fi >= N) break;
    float b = (fi + .5) / N, v = spec(b), x = b * A;
    // Pendulum i makes (12 + i) swings every 16 beats, so they line up again every 16 beats.
    float y = .5 + (.07 + .33 * v) * sin(6.28318 * uDance * (12. + fi) / 16.);
    float R = min(.016 + .016 * v, A / N * .42), db = length(p - vec2(x, y));
    col += vec3(.35) * smoothstep(.0022, 0., abs(p.x - x)) * step(y, q.y) * step(q.y, .96) * .5;
    col += pal(b) * (smoothstep(R, R * .7, db) * (.6 + .8 * v) + exp(-db / R * 1.4) * .35 * v);
  }
  col += vec3(.5) * smoothstep(.004, 0., abs(q.y - .96)) * .5;
  o = vec4(max(col, prev(vUv) * .6), 1.);
}` },
    { id: 'tree', name: 'Tree of Light', pal: 'forest', tags: ['🌳 a branching tree: the trunk is the bass, the twigs are the highs', '📏 louder → those branches spread wider and glow', '🥁 the beat → the tree sways'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float A = G.x / G.y; vec2 p = vec2((q.x - .5) * A, q.y - .02);
  float sw = .1 * sin(uDance * 3.14159) * (.3 + uLevel), cs = cos(sw), ss = sin(sw);
  p = mat2(cs, -ss, ss, cs) * p;
  float k = min(1., A * .8); p /= k;   // shrink to fit an upright phone's width
  float len = .24 * (.9 + .25 * uBass), scale = k;
  vec3 col = vec3(0);
  for (int i = 0; i < 10; i++) {
    float b = float(i) / 9., v = spec(.04 + b * .9);
    float sd = length(p - vec2(0., clamp(p.y, 0., len))) * scale, w = .011 * (1. - b * .75);
    col = max(col, pal(b) * (smoothstep(w, w * .3, sd) * (.35 + .9 * v) + exp(-sd / w * .7) * .25 * v));
    p.y -= len; p.x = abs(p.x);
    float a = .32 + .38 * v, ca = cos(a), sa = sin(a);
    p = mat2(ca, sa, -sa, ca) * p;
    float r = .73 + .06 * v; p /= r; scale *= r;
  }
  o = vec4(max(col, prev(vUv) * .5), 1.);
}` },
    { id: 'dandelion', name: 'Dandelion', pal: 'ice', tags: ['🌬 every note blows a seed off the dandelion', '🎚 seeds round the head are pitches: low at the bottom, high at the top', '🥁 bass → the head puffs up'], frag: `
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
void main() {
  vec2 p = centred(), F = fitScale() * .5; vec3 col = vec3(0);
  vec2 hc = vec2(-.12 * min(F.x, 1.), -.02);
  float R = .13 * (1. + .18 * uBass + .1 * uBassHit);
  col += vec3(.3, .45, .3) * smoothstep(.006, .002, seg(p, hc, vec2(hc.x - .03, -F.y))) * .6;
  // The head: 40 seeds round it, each a pitch from the bottom (low) up both sides to the top (high).
  float a = atan(p.y - hc.y, p.x - hc.x), r = length(p - hc);
  float k = floor((a + 3.14159) / 6.28318 * 40.), ak = (k + .5) / 40. * 6.28318 - 3.14159;
  float u = clamp(abs(mod(ak + 1.5708 + 3.14159, 6.28318) - 3.14159) / 3.14159, 0., 1.), v = spec(u);
  vec2 dir = vec2(cos(ak), sin(ak)), tip = hc + dir * R;
  col += vec3(.7) * smoothstep(.0025, 0., seg(p, hc, tip)) * .35;
  col += pal(u) * smoothstep(.016, .004, length(p - tip)) * (.25 + .9 * v);
  col += vec3(.9, .85, .6) * smoothstep(.025, .015, r) * .5;
  // Seeds in flight, one per note, drifting off on the breeze.
  for (int i = 0; i < 24; i++) {
    vec3 n = note(i); if (n.z < .01) break; if (n.y > 4.) continue;
    float sa = -1.5708 + n.x * 3.14159 * (fract(n.z * 9.1) > .5 ? 1. : -1.);
    vec2 st = hc + vec2(cos(sa), sin(sa)) * R;
    vec2 sp = st + vec2(n.y * (.18 + .1 * n.z), n.y * .07 + .03 * sin(n.y * 3. + n.x * 20.));
    float life = (1. - n.y / 4.) * smoothstep(24., 16., float(i)), ds = length(p - sp);
    col += pal(n.x) * (smoothstep(.014, .004, ds) * .9 + exp(-ds * 40.) * .25) * life;
    col += vec3(.6) * smoothstep(.002, 0., seg(p, sp, sp - vec2(.0, .03))) * life * .5;
  }
  o = vec4(max(col, prev(vUv) * .6), 1.);
}` },
    { id: 'shape', name: 'Shape Shifter', pal: 'neon', tags: ['🔺 low sounds → few sides (a triangle); high sounds → many (nearly a circle)', '🥁 bass → it grows', '🌀 its past shapes stream outward'], frag: `
float side(float a, float n) { float s = 6.28318 / n; return cos(s * .5) / cos(mod(a, s) - s * .5); }
void main() {
  vec2 p = centred(); float r = length(p), a = atan(p.y, p.x) + uTravel * 2.;
  float nf = 3. + uPitch * 7., n0 = floor(nf), t = smoothstep(.2, .8, fract(nf));
  float rr = mix(side(a, n0), side(a, n0 + 1.), t);
  float R = .15 + .13 * uBass + .07 * uBassHit, e = r - R * rr;
  vec3 c = pal(uPitch);
  vec3 col = c * (smoothstep(.007, .0, abs(e)) * (1. + uBeat) + exp(-abs(e) * 40.) * .35) + c * step(e, 0.) * (.06 + .12 * uLevel);
  o = vec4(max(col, prev(uncentre(p * .975)) * .86), 1.);
}` },
    { id: 'lanterns', name: 'Sky Lanterns', pal: 'sunset', tags: ['🏮 every note releases a lantern: low notes left, high notes right', '📏 stronger notes → bigger lanterns that rise faster', '🌊 the lake below reflects them'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float A = G.x / G.y; vec2 p = vec2(q.x * A, q.y);
  float hz = .2, refl = step(p.y, hz);
  vec2 pp = refl > .5 ? vec2(p.x + .005 * sin(p.y * 80. + uTravel * 25.), 2. * hz - p.y) : p;
  vec3 col = mix(vec3(.008, .008, .025), vec3(.035, .02, .06), clamp(pp.y, 0., 1.));
  for (int i = 0; i < 32; i++) {
    vec3 n = note(i); if (n.z < .01) break;
    // Older notes fade out before they leave the 32-note history, so nothing pops.
    float life = smoothstep(9., 5., n.y) * smoothstep(32., 22., float(i)); if (life <= 0.) continue;
    vec2 lp = vec2((.06 + .88 * n.x) * A + .025 * sin(n.y * 1.3 + n.x * 17.), hz + .05 + n.y * (.06 + .05 * n.z));
    vec2 d = (pp - lp) / vec2(.011 + .009 * n.z, .015 + .011 * n.z);
    float body = smoothstep(1., .6, max(abs(d.x) * (1. - .25 * d.y), abs(d.y)));
    float glow = exp(-length(pp - lp) * 28.);
    float flame = exp(-length(d - vec2(0., -.75)) * 3.);   // the flame inside, low in the lantern
    col += (pal(n.x) * (body * (.7 + .9 * flame) + glow * .45) + vec3(1., .85, .6) * flame * body * .5) * life * (.85 + .3 * uTreb);
  }
  col *= mix(1., .4, refl);
  col += vec3(.15) * smoothstep(.003, 0., abs(p.y - hz)) * .3;
  o = vec4(col, 1.);
}` },
    { id: 'silk', name: 'Silk Threads', pal: 'candy', tags: ['🧵 a thread per pitch: low notes ripple slowly, high notes quickly', '📏 louder → that thread swings wider', '🥁 beats → they all glow'], frag: `
void main() {
  vec2 q = alongLong(); float L = longRatio(); vec3 col = vec3(0);
  for (int i = 0; i < 20; i++) {
    float fi = float(i), b = (fi + .5) / 20., v = spec(b);
    float k = 1.5 + b * 9., ph = uTravel * (4. + b * 10.) + fi * 1.7;
    float y = (b - .5) * .62 + (.02 + .16 * v) * sin(q.x * L * k + ph) * sin(q.x * 3.14159);
    float d = abs(q.y - y);
    col += pal(b) * (smoothstep(.004, 0., d) * (.4 + .9 * v) + exp(-d * 90.) * .25 * v) * (1. + .6 * uBeat);
  }
  o = vec4(max(col, prev(vUv) * .55), 1.);
}` },
    { id: 'globe', name: 'Snow Globe', pal: 'ice', tags: ['❄️ louder → the snow swirls faster', '🥁 bass hits → the globe gets shaken', '🌈 the glow inside = the main pitch'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), R = .4;
  vec3 col = vec3(0);
  if (r < R) {
    col = mix(vec3(.012, .018, .05), pal(uPitch) * (.22 + .15 * uLevel), smoothstep(R * .9, 0., length(p - vec2(0., -.18))));
    // A little cottage and two trees on a snowy mound.
    float ground = p.y + .26 - .04 * cos(p.x * 6.);
    vec2 h = p - vec2(.02, -.2); float house = max(abs(h.x) - .05, abs(h.y) - .035), roof = max(abs(h.x) * .8 + h.y - .09, -h.y + .035);
    float tree = min(max(abs(p.x + .12) * 2.6 + p.y + .1, -p.y - .24), max(abs(p.x - .14) * 2.6 + p.y + .13, -p.y - .25));
    float solid = min(min(house, roof), tree);
    col = mix(col, vec3(.02, .025, .05), step(solid, 0.));
    col += pal(uPitch) * step(max(abs(h.x - .018) - .012, abs(h.y + .003) - .012), 0.) * (.7 + .6 * uBeat);   // a lit window
    col = mix(col, vec3(.75, .8, .9) * (.5 + .3 * uLevel), step(ground, 0.));
    // Snow: three layers of fixed flakes; how far they've fallen and swirled is the music so far.
    for (int L = 0; L < 3; L++) {
      float fl = float(L), sc = 14. + fl * 9.;
      vec2 g = p * sc + vec2(sin(uTravel * (3. + fl) + p.y * 4.) * 1.2, uTravel * (10. + fl * 4.) - uBassHit * 2.);
      vec2 id = floor(g), f = fract(g) - .5 - (vec2(hash(id), hash(id + 3.1)) - .5) * .6;
      float flake = smoothstep(.12 - fl * .02, 0., length(f)) * step(.55, hash(id + 7.));
      col += vec3(.9, .95, 1.) * flake * (.45 + .25 * fl) * step(0., ground);
    }
    col += vec3(1.) * pow(max(0., 1. - length(p - vec2(-.15, .2)) / .12), 3.) * .25;   // glass highlight
  }
  col += pal(uPitch) * smoothstep(.008, 0., abs(r - R)) * (.35 + .4 * uBeat);
  vec2 bp = p - vec2(0., -R - .02);
  col = mix(col, vec3(.12, .07, .05) + pal(uPitch) * .05, step(max(abs(bp.x) - .26 + bp.y * .4, abs(bp.y) - .04), 0.));
  o = vec4(col, 1.);
}` },
    { id: 'mosaic', name: 'Sound Mosaic', pal: 'glow', tags: ['🔲 64 tiles, one per pitch: low notes at the bottom left, high at the top right', '📏 louder → that tile grows and glows', '🥁 beats → the tiles turn'], frag: `
void main() {
  vec2 p = centred() / .84 + .5; vec3 col = vec3(0);
  if (p.x > 0. && p.x < 1. && p.y > 0. && p.y < 1.) {
    vec2 g = p * 8., id = floor(g), f = fract(g) - .5;
    float b = (id.y * 8. + id.x + .5) / 64., v = spec(b);
    float a = .785 * smoothstep(.0, 1., fract(uDance)) * step(.5, mod(id.x + id.y, 2.)), ca = cos(a), sa = sin(a);
    f = mat2(ca, -sa, sa, ca) * f;
    float s = .12 + .3 * v, d = max(abs(f.x), abs(f.y)) - s;
    col = pal(b) * (smoothstep(.02, -.02, d) * (.25 + 1.1 * v) + exp(-max(d, 0.) * 14.) * .3 * v);
  }
  o = vec4(max(col, prev(vUv) * .5), 1.);
}` },
    { id: 'balls', name: 'Bouncing Balls', pal: 'candy', tags: ['🏀 a ball per pitch, low notes left', '📏 louder → it\'s thrown higher, then falls back', '💥 they squash when they land'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float A = G.x / G.y; vec2 p = vec2(q.x * A, q.y);
  float N = clamp(floor(A * 10.), 8., 16.), floorY = .06; vec3 col = vec3(0);
  for (int i = 0; i < 16; i++) {
    float fi = float(i); if (fi >= N) break;
    float b = (fi + .5) / N, pk = peak(b), R = min(.045, A / N * .38);
    float y = floorY + R + pk * .8;
    float squash = smoothstep(.06, 0., pk) * .35;   // landing: wider and flatter
    vec2 d = (p - vec2(b * A, y - squash * R)) / vec2(R * (1. + squash), R * (1. - squash));
    float r = length(d);
    col += pal(b) * (smoothstep(1., .9, r) * (.55 + .5 * (1. - length(d - vec2(-.35, .35)) * .6)) + exp(-max(r - 1., 0.) * 6.) * .15);
    col += pal(b) * .25 * exp(-abs(p.x - b * A) / R * 1.5) * smoothstep(.02, 0., abs(q.y - floorY)) * (1. - pk);   // shadow-glow on the floor
  }
  col += vec3(.25) * smoothstep(.003, 0., abs(q.y - floorY));
  o = vec4(max(col, prev(vUv) * .35), 1.);
}` },
    { id: 'planet', name: 'Ringed Planet', pal: 'sunset', tags: ['🪐 the rings are the spectrum: low notes inside, high notes outside', '📏 louder → that ring shines', '🥁 bass → the planet glows'], frag: `
void main() {
  vec2 p = centred(); float tilt = .32;
  float ro = uTravel * .6, cr = cos(.35), sr = sin(.35);
  vec2 q = mat2(cr, -sr, sr, cr) * p;
  vec2 e = vec2(q.x, q.y / tilt); float re = length(e);
  float pr = .15 + .015 * uBass, pd = length(q);
  vec3 col = vec3(0);
  // Rings: hidden behind the planet on the far side, crossing in front of it on the near side.
  float u = (re - .2) / .23, inRing = step(0., u) * step(u, 1.);
  float v = spec(clamp(u, 0., 1.)), lanes = .6 + .4 * sin(re * 260.);
  vec3 ring = pal(u) * inRing * (.1 + 1.1 * v) * lanes;
  float front = step(0., -q.y);
  vec3 planet = mix(pal(.15), pal(.55), .5 + .5 * sin(q.y * 40. + ro)) * (.35 + .5 * uBass + .4 * uBeat) * smoothstep(pr, pr - .004, pd) * (.6 + .4 * dot(normalize(vec3(q, sqrt(max(pr * pr - pd * pd, 0.)))), normalize(vec3(-.4, .5, .7))));
  col = step(pd, pr) > .5 ? (front > .5 && inRing > .5 ? planet * .3 + ring : planet) : ring;
  col += pal(.2) * exp(-max(pd - pr, 0.) * 25.) * .25 * (.5 + uBass);
  o = vec4(max(col, prev(vUv) * .3), 1.);
}` },
    { id: 'koi', name: 'Koi Pond', pal: 'fire', tags: ['🐟 three koi: bass, voices and highs, each growing when its part is loud', '⚡ louder → they swim faster', '💧 every note ripples the water'], frag: `
void main() {
  vec2 p = centred(); vec3 col = mix(vec3(.01, .03, .05), vec3(.02, .07, .09), .5 + .5 * sin(p.x * 3. + p.y * 2.));
  // Ripples from the latest notes.
  for (int i = 0; i < 8; i++) {
    vec3 n = note(i); if (n.z < .01) break; if (n.y > 2.5) continue;
    vec2 c = vec2((fract(n.x * 4.7 + n.z * 2.3) - .5) * .8, (n.x - .5) * .7);   // pitch is height
    float r = length(p - c), w = sin((r - n.y * .25) * 90.) * exp(-pow((r - n.y * .25) / .04, 2.)) * n.z * exp(-n.y * 1.5);
    col += vec3(.4, .6, .7) * max(w, 0.) * .5;
  }
  // Three koi circling.
  for (int j = 0; j < 3; j++) {
    float fj = float(j), amt = j == 0 ? uBass : j == 1 ? uMid : uTreb;
    float a = uTravel * (1.6 + fj * .5) * (j == 1 ? -1. : 1.) + fj * 2.1, rp = .17 + fj * .08, dir = j == 1 ? -1. : 1.;
    float sz = .034 * (.85 + .5 * amt), body = 1e9, spot = 0., near = 1e9;
    for (int k = 0; k < 10; k++) {
      float fk = float(k), ak = a - dir * fk * .055;
      vec2 c = rp * vec2(cos(ak), sin(ak));
      vec2 nrm = vec2(cos(ak), sin(ak));
      c += nrm * sin(uDance * 3.14159 + fk * .9) * .014 * fk / 9.;   // the tail swishes on the beat
      float d = length(p - c) - sz * (1. - fk / 11.) * (k == 0 ? .85 : 1.);
      if (d < near) { near = d; spot = step(.5, hash(vec2(floor(fk / 2.), fj))); }
      float h = clamp(.5 + .5 * (d - body) / .015, 0., 1.); body = mix(d, body, h) - .015 * h * (1. - h);   // smooth join
    }
    vec3 koi = mix(vec3(.95, .92, .88), pal(.3 + fj * .3), spot);
    col = mix(col, koi * (.65 + .4 * amt), smoothstep(.003, -.003, body));
    col += pal(.3 + fj * .3) * exp(-max(body, 0.) * 60.) * .12 * amt;
  }
  // Lily pads, fixed, floating above the fish.
  for (int j = 0; j < 4; j++) {
    float fj = float(j); vec2 c = vec2(sin(fj * 2.4) * .38, cos(fj * 1.7) * .3); vec2 d = p - c;
    float pad = step(length(d), .06) * step(.12, abs(atan(d.y, d.x) - .6 - fj));
    col = mix(col, vec3(.06, .22, .1) * (1. + .3 * uLevel), pad);
  }
  o = vec4(col, 1.);
}` },
    { id: 'heart', name: 'Heartbeat', pal: 'candy', tags: ['❤️ the heart beats on every beat', '🥁 bass → it swells', '〰 the line below is the sound wave itself'], frag: `
float heart(vec2 p) {   // a heart shape, about .5 across, centred
  p.x = abs(p.x); p.y -= .02;
  if (p.y + p.x > 1.) return sqrt(dot(p - vec2(.25, .75), p - vec2(.25, .75))) - .3536;
  return sqrt(min(dot(p - vec2(0., 1.), p - vec2(0., 1.)), dot(p - .5 * max(p.x + p.y, 0.), p - .5 * max(p.x + p.y, 0.)))) * sign(p.x - p.y);
}
void main() {
  vec2 p = centred();
  float pump = pow(1. - fract(uDance), 4.);   // a quick swell right on the beat, easing off
  float sc = .3 * (1. + .12 * pump + .1 * uBass);
  float d = heart((p - vec2(0., .05)) / sc + vec2(0., .5)) * sc;
  vec3 c = pal(uPitch);
  vec3 col = c * (smoothstep(.004, -.004, d) * (.45 + .4 * pump + .3 * uLevel) + exp(-max(d, 0.) * 22.) * (.25 + .6 * pump));
  col += vec3(1.) * smoothstep(.006, 0., abs(d)) * .35;
  // The sound wave as a monitor line along the bottom.
  float F = fitScale().x * .5, x = (p.x / F) * .5 + .5, y = -.36 + swav(x) * .14;
  col += pal(x) * smoothstep(.004, 0., abs(p.y - y)) * (.6 + .6 * uLevel);
  o = vec4(max(col, prev(vUv) * .55), 1.);
}` },
    { id: 'city', name: 'Night City', pal: 'neon', tags: ['🏙 a building per pitch, low notes left', '🪟 louder → more windows light up', '🥁 beats → the sky flashes'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float A = G.x / G.y; vec2 p = vec2(q.x * A, q.y);
  float N = clamp(floor(A * 9.), 8., 20.), fx = q.x * N, bi = floor(fx), f = fract(fx), bx = (bi + .5) / N;
  float v = spec(bx), tall = .18 + .32 * fract(bi * .618 + .3);   // each building's own height, fixed
  float roof = tall + .06 * v;
  vec3 sky = mix(vec3(.012, .014, .05), vec3(.03, .04, .12) + pal(uPitch) * .05, q.y) + pal(uPitch) * .14 * uBeat * q.y;
  // A moon that swells with the bass.
  vec2 mc = vec2(A * .8, .78); float mr = .045 + .03 * uBass;
  sky += vec3(1., .95, .85) * (smoothstep(mr, mr - .004, length(p - mc)) * .8 + exp(-length(p - mc) / mr * 2.) * .15);
  vec3 col = sky;
  float wall = step(.06, f) * step(f, .94) * step(q.y, roof);
  if (wall > 0.) {
    vec2 w = vec2((f - .06) / .88 * 4., q.y / roof * floor(roof * 40.));
    vec2 wi = floor(w), wf = fract(w);
    float lit = step(hash(wi + bi * 7.1), v * 1.1), win = step(.25, wf.x) * step(wf.x, .75) * step(.3, wf.y) * step(wf.y, .75);
    col = vec3(.02, .02, .035) + pal(bx) * win * lit * (.8 + .4 * uBeat) + vec3(.05) * win * (1. - lit);
  }
  col += pal(bx) * smoothstep(.004, 0., abs(q.y - roof)) * step(.06, f) * step(f, .94) * v;   // rooftop line
  o = vec4(max(col, prev(vUv) * .3), 1.);
}` },
    { id: 'hypertree', name: 'Hyperbolic Tree', pal: 'glow', opts: [{ name: 'View', choices: [[1, 'Whole disc'], [1.9, 'Close up']], def: 1 }], tags: ['💫 a pulse of light runs along an endless branching tree, one branch per beat', '💥 each beat → it reaches a fork, flashes and sends light down every branch', '🎚 the cells sing their own pitch: bass at the bottom, highs at the top', '🥁 bass → the disc breathes'], frag: `
// The tree is the one dual to the Farey tessellation of the hyperbolic plane: every fork has three branches, every branch
// is the same length, and the cells between them each run out to a point on the rim. The camera rides the pulse,
// so after each branch the view is the same as before it: only the sound decides what you see.
vec2 cm(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
vec2 rot(vec2 z, float t) { float c = cos(t), s = sin(t); return vec2(c * z.x - s * z.y, s * z.x + c * z.y); }
vec2 mob(vec2 z, vec2 a) { return cdv(z + a, vec2(1, 0) + cm(vec2(a.x, -a.y), z)); }   // the isometry taking 0 to a
float ash(float x) { return log(x + sqrt(x * x + 1.)); }
void main() {
  vec2 p = centred();
  float R = .47 * uOpt0 * (1. + .05 * uBass + .07 * uBassHit), rs = length(p) / R;
  vec3 col = vec3(0);
  float rim = abs(rs - 1.) * R;
  col += mix(pal(uPitch), vec3(1), .4) * (smoothstep(.003, 0., rim) * .5 + exp(-rim * 30.) * .12) * (.5 + uLevel);
  if (rs >= 1.) { o = vec4(col, 1.); return; }
  vec2 zs = p / R;
  // The step: from one fork along a branch to the next, turning left or right (a fixed pick per beat), arriving on the beat.
  float b = floor(uDance), f = fract(uDance), turn = hash(vec2(b, 3.7)) < .5 ? 1. : -1.;
  float e = 1. - pow(1. - f, 1.35), alpha = 1.5708 + 1.0472 * turn, L = 1.0986123;   // branch length ln 3
  vec2 a = tanh(e * L * .5) * vec2(cos(alpha), sin(alpha));
  float phi = 1.0472 * turn * e;
  vec2 zw = mob(rot(zs, phi), a);   // the fork we left is 0, the branch we're on points along alpha
  vec2 zn = rot(zw, .5236), RH = vec2(.5, .8660254), RB = vec2(.5, -.8660254);
  vec2 w = cdv(RH - cm(zn, RB), vec2(1, 0) - zn);   // to the upper half-plane, the fork at e^(i pi/3)
  float ga = 1., gb = 0., gc = 0., gd = 1., deep = 0.;
  for (int i = 0; i < 48; i++) {
    float n = floor(w.x + .5); w.x -= n; ga -= n * gc; gb -= n * gd;
    if (dot(w, w) >= 1.) break;
    w = vec2(-w.x, w.y) / dot(w, w);
    float ta = ga, tb = gb; ga = -gc; gb = -gd; gc = ta; gd = tb; deep += 1.;
  }
  // Which rim point this cell runs out to, seen from the screen: its direction picks the cell's pitch.
  vec2 zc = abs(gc) < .5 ? vec2(1, 0) : cdv(vec2(-gd / gc, 0) - RH, vec2(-gd / gc, 0) - RB);
  vec2 sc = rot(mob(rot(zc, -.5236), -a), -phi);
  float k = abs(atan(sc.x, -sc.y)) / 3.14159, lv = spec(k);
  float y = w.y, hp = 2. / (1. - rs * rs) / (R * min(uRes.x, uRes.y));   // one pixel, in hyperbolic lengths
  float fade = smoothstep(.5, .12, hp);   // detail finer than a pixel fades out near the rim
  // Horocycles: rings closing in on the cell's rim point, flowing inward as the music moves.
  float lr = log(y) * 2.4 - uTravel * 2.5, rd = abs(fract(lr) - .5) / 2.4;
  float ring = smoothstep(.035 + hp, 0., rd) * smoothstep(.15, .04, hp);
  // Spokes: the lines running straight into the rim point, lit by the highs.
  float sx = abs(fract(w.x * 6. + .5) - .5) / 6., sd = ash(sx / y);
  float spoke = smoothstep(.02 + hp, 0., sd) * fade;
  vec3 cell = pal(k);
  col += cell * (.05 + .45 * lv * lv) * smoothstep(.7, 2.2, y);   // a soft fill deep in the cell
  col += cell * ring * (.12 + 1.4 * lv);
  col += pal(.9) * spoke * .5 * uTreb * smoothstep(.95, 2., y) * (.3 + lv);
  // The tree itself.
  float dt = ash((dot(w, w) - 1.) / (2. * y));
  float dPulse = 2. * atanh(min(rs, .999));
  float near = exp(-dPulse * .9);
  float line = smoothstep(.04 + hp, .01, dt), glow = exp(-dt / .14) * fade;
  vec3 tc = mix(pal(.55), vec3(.8, .9, 1.), .45);
  col += tc * (line * (.35 + .5 * near) + glow * (.12 + .3 * near));
  // Forks: small knots that twinkle with the highs.
  float dv = min(length(w - RH), length(w - vec2(-.5, .8660254)));
  col += mix(tc, pal(.95), .5) * smoothstep(.13 + hp, 0., dv / sqrt(y)) * (.3 + 1.2 * peak(.8)) * fade;
  // The pulse's trail along the branch it's on and the one before; on the beat it reaches a fork and light runs out
  // along every branch at once.
  float r = length(zw), th = atan(zw.y, zw.x);
  float ds = ash(2. * r * abs(sin(th - alpha)) / (1. - r * r)), al = 2. * atanh(clamp(r * cos(th - alpha), -.999, .999));
  float pa = e * L, trail = step(0., al) * step(al, pa) * exp(-(pa - al) * 1.4);
  float di = ash(2. * r * abs(sin(th + 1.5708)) / (1. - r * r)), ai = 2. * atanh(clamp(-r * sin(th), -.999, .999));
  trail = max(trail, step(0., ai) * step(ai, L) * exp(-(pa + ai) * 1.4));
  float tm = smoothstep(.1, 0., min(mix(9., ds, step(0., al) * step(al, pa)), mix(9., di, step(0., ai) * step(ai, L))));
  vec3 hot = mix(pal(uPitch), vec3(1, .95, .85), .55);
  col += hot * tm * trail * (2. + 2. * uLevel);
  float dz = 2. * atanh(min(r, .999)), front = f * L * 2.6;
  col += hot * line * smoothstep(.35, 0., abs(dz - front)) * exp(-f * 1.6) * (1.2 + 2. * uBassHit + uBeat) * fade;
  // The pulse itself, always at the centre.
  col += hot * (exp(-dPulse * dPulse * 90.) * 2. + exp(-dPulse * 6.) * (.35 + .9 * uBeat) );
  o = vec4(col, 1.);
}` },
    // ---------- Wild (cat 'wild'): give up some clarity to look spectacular. Still only the sound moves them. ----------
    { id: 'hyperwarp', cat: 'wild', name: 'Hyperwarp', pal: 'neon', tags: ['〰 the sound wave rings the centre and gets sucked into a warp', '🥁 bass → the warp rushes outward faster', '🎹 mids → it twists', '✨ highs → the ripples get wobblier'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), a = atan(p.y, p.x);
  float z = .972 - .04 * uBass - .035 * uBassHit, rot = .01 + .045 * uMid * sin(uTravel * 1.7);
  vec2 q = mat2(cos(rot), -sin(rot), sin(rot), cos(rot)) * (p * z);
  q += .006 * vec2(sin(p.y * 7. + uTravel * 5.), sin(p.x * 7. - uTravel * 4.)) * (1. + 2.5 * uTreb);
  vec3 col = prev(uncentre(q)) * .93;
  float x = a / 6.28318 + .5, xx = x < .5 ? x * 2. : 2. - x * 2.;
  float R = .15 + .09 * uBass + swav(xx) * .2 * (.5 + uLevel), d = abs(r - R);
  float hue = abs(fract(uTravel * .4 + xx * .5) * 2. - 1.);
  col += pal(hue) * (smoothstep(.008, 0., d) + exp(-d * 60.) * .12) * (.5 + uLevel);
  col += pal(1. - hue) * exp(-r * 20.) * uBassHit;
  o = vec4(min(col, vec3(1.)), 1.);
}` },
    { id: 'julia', cat: 'wild', name: 'Julia Bloom', pal: 'sunset', tags: ['🌀 a fractal that keeps changing shape as the music plays', '🥁 a kick → it lunges toward you', '📏 louder → brighter', '🎹 mids → it frays and splits'], frag: `
void main() {
  vec2 p = centred() * (2.7 - .55 * uBassHit - .25 * uBass);
  float ca = cos(uTravel * .15), sa = sin(uTravel * .15); p = mat2(ca, -sa, sa, ca) * p;
  float an = uTravel * .9; vec2 c = (.7885 - .035 * uMid) * vec2(cos(an), sin(an));
  vec2 z = p; float n = 0., m = 0.;
  for (int i = 0; i < 48; i++) { z = vec2(z.x * z.x - z.y * z.y, 2. * z.x * z.y) + c; m = dot(z, z); if (m > 64.) break; n += 1.; }
  float s = n < 48. ? clamp((n - log2(log2(m)) + 4.) / 48., 0., 1.) : 0.;   // smooth escape count; 0 inside the set
  float hue = abs(fract(s * 2.5 + uTravel * .3) * 2. - 1.);
  vec3 col = pal(hue) * pow(s, .45) * (.8 + 1. * uLevel + .6 * uBeat);
  col += pal(uPitch) * step(48., n) * .08 * (1. + 3. * uTreb);
  o = vec4(max(col, prev(vUv) * .55), 1.);
}` },
    { id: 'maze', cat: 'wild', name: 'Mirror Maze', pal: 'candy', opts: [{ name: 'Mirrors', choices: [[6, '6'], [8, '8'], [12, '12']], def: 8 }], tags: ['🪞 the spectrum drawn as a flower, then mirrored and echoed outward forever', '🥁 bass → the flower swells and the echoes rush', '🎹 the petals: low notes near the mirror lines, high notes between'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), a = atan(p.y, p.x), seg = 6.28318 / uOpt0;
  float aa = mod(a + uTravel * .8, seg); aa = abs(aa - seg * .5);
  vec2 k = r * (uRes.y > uRes.x ? vec2(sin(aa), cos(aa)) : vec2(cos(aa), sin(aa)));   // echoes stream along the screen's long side, so they never run off it
  vec3 col = prev(uncentre(k * (.975 - .03 * uBass - .02 * uBassHit))) * .9;
  float bx = aa / (seg * .5), R = .1 + .06 * uBass + .05 * uBassHit, h = spec(bx) * .3;
  float hue = abs(fract(bx * .7 + uTravel * .3) * 2. - 1.);
  col += pal(hue) * smoothstep(.008, 0., abs(r - R - h)) * (.5 + .8 * uLevel);
  col += pal(1. - hue) * smoothstep(R * .4, 0., r) * .7 * uBassHit;
  o = vec4(min(col, vec3(1.)), 1.);
}` },
    { id: 'plasma', cat: 'wild', name: 'Plasma Storm', pal: 'glow', tags: ['🌩 a churning storm of light', '🥁 bass → it churns harder', '✨ highs → bright filaments crackle', '📏 louder → brighter, 💥 beats → a flash'], frag: `
float fbm(vec2 p) { float s = .06, a = .5; for (int i = 0; i < 3; i++) { s += a * softNoise(p); p = mat2(1.62, 1.22, -1.22, 1.62) * p + 1.7; a *= .5; } return s; }
void main() {
  vec2 p = centred() * 2.5; float t = uTravel * 1.2;
  vec2 q = vec2(fbm(p + vec2(0., t)), fbm(p + vec2(5.2, 1.3) - t * .7));
  float w = 2. + 3. * uBass + 2. * uBassHit;
  vec2 r = vec2(fbm(p + w * q + vec2(1.7, 9.2) + t * .5), fbm(p + w * q + vec2(8.3, 2.8)));
  float f = fbm(p + w * r);
  float hue = abs(fract(f * 1.6 + length(q) * .6 + uTravel * .15) * 2. - 1.);
  vec3 col = pal(hue) * (.2 + 1.6 * f * f * (.6 + uLevel));
  col += pal(1.) * pow(smoothstep(.55, .85, length(r)), 3.) * (.3 + 2. * uTreb);
  col *= 1. + .6 * uBeat;
  o = vec4(col, 1.);
}` },
    { id: 'neontunnel', cat: 'wild', name: 'Neon Tunnel', pal: 'fire', tags: ['🚇 flying down a tunnel of light', '🎚 the walls light up by pitch: bass along the floor, highs on the ceiling', '📏 louder → faster', '🥁 a kick → the light at the end flares'], frag: `
void main() {
  vec2 p = centred() - .08 * vec2(sin(uTravel * 1.3), cos(uTravel * 1.1));
  float r = max(length(p), .002), a = atan(p.y, p.x) / 6.28318 + .5;
  float z = .3 / r + uTravel * 3., tw = a + .06 * z * sin(uTravel * .5);
  vec2 g = vec2(tw * 10., z * 4.), f = abs(fract(g) - .5);
  float grid = max(smoothstep(.4, .5, f.y), smoothstep(.45, .5, f.x) * .6);
  float ang = abs(fract(tw + .25) * 2. - 1.), e = spec(ang);
  float hue = abs(fract(floor(g.y) * .17 + ang * .3 + uTravel * .1) * 2. - 1.);
  float fog = smoothstep(.03, .5, r);
  vec3 col = pal(hue) * grid * (.25 + 1.6 * e) * fog;
  col += pal(hue) * pow(1. - fract(uDance), 4.) * .08 * fog;
  col += pal(uPitch) * smoothstep(.12, 0., r) * (.2 + uBassHit + .5 * uBass);
  o = vec4(max(col, prev(vUv) * .45), 1.);
}` },
    { id: 'vortex', cat: 'wild', name: 'Rainbow Vortex', pal: 'rainbow', opts: [{ name: 'Arms', choices: [[3, '3'], [5, '5'], [8, '8']], def: 5 }], tags: ['🌀 spiral arms pouring into the centre', '🎚 bass glows near the middle, highs out at the rim', '📏 louder → fatter arms', '🎹 mids → tighter coils'], frag: `
void main() {
  vec2 p = centred(); float r = max(length(p), .001), a = atan(p.y, p.x), lr = log(r);
  float v = a * uOpt0 / 6.28318 + lr * (1.4 + 1.2 * uMid) + uTravel * 2., band = abs(fract(v) - .5);
  float wd = .08 + .25 * uLevel, arm = 1. - smoothstep(wd * .5, wd, band);
  float hue = abs(fract(lr * .5 - uTravel * .3) * 2. - 1.), e = spec(clamp(r * 1.5, 0., 1.));
  vec3 col = pal(hue) * arm * (.25 + 1.4 * e) * smoothstep(.01, .08, r);
  col += pal(1. - hue) * exp(-r * 14.) * (.3 + 1.5 * uBassHit);
  float tw = .02 + .03 * uBass; vec2 q = mat2(cos(tw), -sin(tw), sin(tw), cos(tw)) * p * 1.02;
  o = vec4(max(col, prev(uncentre(q)) * .75), 1.);
}` },
    { id: 'inkmelt', cat: 'wild', name: 'Ink Melt', pal: 'candy', tags: ['💧 every note drops a blot of ink, high notes high, low notes low', '🌊 the ink swirls and melts into marbling', '🥁 bass → it swirls harder'], frag: `
void main() {
  vec2 p = centred(), s = p * 1.8 + uTravel * .8; float e = .05;
  vec2 curl = vec2(softNoise(s + vec2(0., e)) - softNoise(s - vec2(0., e)), softNoise(s - vec2(e, 0.)) - softNoise(s + vec2(e, 0.))) / (2. * e);   // swirls that never sink
  vec3 col = prev(uncentre(p - curl * (.004 + .01 * uBass + .015 * uBassHit))) * .994;
  float H = .45 * fitScale().y;
  for (int i = 0; i < 8; i++) {
    vec3 nt = note(i); if (nt.z <= 0. || nt.y > .2) continue;
    vec2 at = vec2(.42 * fitScale().x * sin(nt.x * 41.), (nt.x - .5) * 2. * H * .85);
    col = max(col, pal(nt.x) * smoothstep(.04 + .08 * nt.z, 0., length(p - at)) * 1.1);
  }
  o = vec4(col, 1.);
}` },
    { id: 'gyroid', cat: 'wild', name: 'Gyroid Flight', pal: 'neon', tags: ['🛸 flying through endless glowing caves', '🥁 bass → the walls thicken and close in', '🎚 the glowing veins light up by pitch: bass nearby, highs far ahead', '💥 beats → bands of light run along the walls'], frag: `
float gy(vec3 q) { return dot(sin(q * 2.), cos(q.yzx * 2.)); }
void main() {
  vec2 p = centred();
  // On the line x = pi/4, y = 0 the gyroid is exactly 1 all the way: the middle of a channel, so we never hit a wall.
  vec3 ro = vec3(.7854, 0., uTravel * 3.), rd = normalize(vec3(p, 1.));
  float ca = cos(uTravel * .25), sa = sin(uTravel * .25); rd.xy = mat2(ca, -sa, sa, ca) * rd.xy;
  float th = .05 + .15 * uBass + .12 * uBassHit, t = 0., n = 0.;
  for (int i = 0; i < 48; i++) {
    float d = (abs(gy(ro + rd * t)) - th) * .3;
    if (d < .003 || t > 8.) break; t += d; n += 1.;
  }
  vec3 q = ro + rd * t; float fog = exp(-t * .45), e = .01, g = gy(q);
  vec3 nr = normalize(vec3(gy(q + vec3(e, 0, 0)), gy(q + vec3(0, e, 0)), gy(q + vec3(0, 0, e))) - g) * sign(g);
  float lit = .35 + .65 * max(dot(nr, -rd), 0.);
  float hue = abs(fract(q.z * .07 + lit * .25) * 2. - 1.);
  float veins = smoothstep(.12, 0., abs(dot(sin(q * 7.), cos(q.yzx * 7.)))), sp = spec(clamp(t / 8., 0., 1.));
  vec3 col = pal(hue) * lit * lit * fog * (.12 + .45 * uLevel) + pal(1. - hue) * veins * fog * (.3 + 2. * sp);
  float z = q.z - uTravel * 3.;
  col += pal(uPitch) * fog * smoothstep(.12, 0., abs(fract(z * .5 - fract(uDance)) - .5)) * pow(1. - fract(uDance), 2.) * .7;
  o = vec4(col, 1.);
}` },
    { id: 'chrome', cat: 'wild', name: 'Liquid Chrome', pal: 'glow', tags: ['🪩 a pool of liquid metal reflecting coloured light', '🥁 bass → ripples spread from the middle', '🎹 mids → it ripples sideways', '✨ highs → the highlights sparkle'], frag: `
float hgt(vec2 p) { float r = length(p);
  return .5 * sin(p.x * 3. + uTravel * 2.) * sin(p.y * 2.7 - uTravel * 1.6)
    + .35 * sin(r * 12. - uTravel * 8.) * (.15 + uBass + uBassHit) * exp(-r * 1.2)
    + .25 * sin((p.x + p.y) * 5. + uTravel * 3.) * uMid; }
void main() {
  vec2 p = centred() * 2.; float e = .01, h = hgt(p);
  vec3 n = normalize(vec3(-(hgt(p + vec2(e, 0.)) - h) / e, -(hgt(p + vec2(0., e)) - h) / e, 2.5));
  vec3 rf = reflect(vec3(0., 0., -1.), n);
  float env = .5 + .5 * sin(rf.y * 9. + rf.x * 3.);
  vec3 col = pal(abs(fract(rf.x * .6 + .5 + uTravel * .1) * 2. - 1.)) * (.2 + .9 * env) * (.6 + .6 * uLevel);
  col += vec3(1.) * pow(max(dot(rf, normalize(vec3(.3, .5, 1.))), 0.), 40.) * (.4 + 2. * uTreb);
  o = vec4(col, 1.);
}` },
    { id: 'prism', cat: 'wild', name: 'Prism Shatter', pal: 'glow', tags: ['💎 a shifting mosaic of glass, each shard tuned to its own pitch', '🎚 a shard lights up when its pitch sounds', '🥁 a kick → the cracks flare', '📏 louder → the shards drift faster'], frag: `
void main() {
  vec2 p = centred() * 5., ip = floor(p), fp = fract(p), best = vec2(0.); float d1 = 9., d2 = 9.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), c = ip + g, h = vec2(hash(c), hash(c + 17.3));
    float d = length(g + .5 + .4 * sin(uTravel * 1.5 + h * 6.28) - fp);
    if (d < d1) { d2 = d1; d1 = d; best = c; } else if (d < d2) d2 = d;
  }
  float k = hash(best + 3.1), e = spec(k), edge = smoothstep(.07, 0., d2 - d1);
  vec3 col = pal(k) * (.12 + 1.4 * e) * (1. - .5 * d1) + pal(1. - k) * edge * (.3 + 1.4 * uBassHit + .4 * uBeat);
  o = vec4(max(col, prev(vUv) * .6), 1.);
}` },
    { id: 'hyperspace', cat: 'wild', name: 'Hyperspace', pal: 'ice', tags: ['🌠 stars streaking past at light speed', '🎚 each star has a pitch and blazes when it sounds', '📏 louder → longer streaks', '🥁 a kick → a jolt forward'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), a = atan(p.y, p.x) / 6.28318 + .5;
  vec3 col = prev(uncentre(p * (.96 - .03 * uBassHit))) * .8;
  for (int k = 0; k < 3; k++) {
    float n = 70. + 40. * float(k), ai = floor(a * n), h = hash(vec2(ai, float(k) * 7.1 + 1.));
    float z = fract(h * 7.1 + uTravel * (.6 + .8 * h)), rr = z * z * 1.3 + .02, len = .02 + (.25 * uLevel + .15 * uBassHit) * z;
    float side = abs(fract(a * n) - .5) / n * 6.28318 * r;
    float streak = smoothstep(.0035 + .004 * z, 0., side) * smoothstep(rr - len, rr, r) * step(r, rr);
    col += pal(h) * streak * z * (.4 + 2.2 * spec(h));
  }
  o = vec4(min(col, vec3(1.2)), 1.);
}` },
    { id: 'flame', cat: 'wild', name: 'Fractal Fire', pal: 'fire', tags: ['🔥 a fractal that copies itself into three smaller, turning copies, over and over', '🥁 bass → the first copy grows', '🎹 mids → the second', '✨ highs → the third', '💥 a kick → a flash at the heart'], frag: `
// Each frame the last picture is shrunk into three turning copies of itself; repeated, that draws the fractal (an IFS) whose
// shape the sound keeps bending. Every copy is tinted toward its own pitch: bass low, mids middle, highs high.
void main() {
  vec2 p = centred(); vec3 col = vec3(0.);
  for (int k = 0; k < 3; k++) {
    float fk = float(k), b = k == 0 ? uBass : k == 1 ? uMid : uTreb;
    float th = uTravel * (.25 + .12 * fk) + fk * 2.094, s = .5 + .14 * b;
    vec2 t = .4 * vec2(cos(fk * 2.094 + uTravel * .11), sin(fk * 2.094 + uTravel * .11));
    vec2 q = p - t; q = mat2(cos(th), sin(th), -sin(th), cos(th)) * q / s;   // undo the copy's turn, shift and shrink
    q *= 1. + .12 * dot(q, q);   // a gentle bulge, so the copies curl like flames instead of tiling
    vec2 uv = uncentre(q); float inside = step(abs(uv.x - .5), .5) * step(abs(uv.y - .5), .5);
    vec3 c = prev(uv) * inside; float lum = max(c.r, max(c.g, c.b));
    col = max(col, mix(c, pal(fk * .5) * lum, .3) * (.8 + .12 * b));
  }
  float r = length(p);
  col = max(col, pal(uPitch) * smoothstep(.16 + .06 * uBassHit, 0., r) * (.5 + .6 * uLevel));
  col += pal(1.) * exp(-r * 18.) * uBassHit * .6;
  o = vec4(min(col, vec3(1.)), 1.);
}` },
    { id: 'spiral2', cat: 'wild', name: 'Double Spiral', pal: 'ultraviolet', opts: [{ name: 'Arms', choices: [[6, '6'], [10, '10'], [16, '16']], def: 10 }], tags: ['🌀 tiles pouring out of one whirlpool and into another', '🎚 each tile has a pitch and lights up when it sounds', '📏 louder → they pour faster', '🥁 a kick → the seams flare'], frag: `
// A loxodromic Möbius flow: w = log((z - A) / (z - B)) turns the plane into a strip, and a plain grid there becomes two
// spirals, one where tiles are born (A) and one where they vanish (B).
void main() {
  vec2 z = centred() * 2.2, A = vec2(-.7, .15 * sin(uTravel * .3)), B = vec2(.7, -.15 * sin(uTravel * .3));
  if (tall()) { A = A.yx; B = B.yx; }
  vec2 u = z - A, v = z - B; float lr = log(length(u) / length(v)), an = atan(u.y * v.x - u.x * v.y, dot(u, v));
  float N = uOpt0, s1 = an * N / 6.28318 + lr * (1.2 + .6 * uMid), s2 = lr * 2.5 - uTravel * 1.6 - an * .4;
  vec2 g = vec2(s1, s2), f = fract(g), fw = max(fwidth(g), vec2(1e-4));
  float id = mod(floor(s1), N) * 7. + mod(floor(s2), 64.), k = hash(vec2(id, 3.7)), e = spec(k);
  float line = max(1. - smoothstep(0., 1.5, min(f.x, 1. - f.x) / fw.x), 1. - smoothstep(0., 1.5, min(f.y, 1. - f.y) / fw.y));
  float fade = smoothstep(.6, .08, max(fw.x, fw.y));   // too fine to draw near the two centres: let it go dark
  vec3 col = pal(k) * (.1 + 1.3 * e) * (1. - .5 * line) + pal(1. - k) * line * (.25 + 1.3 * uBassHit + .3 * uBeat);
  col *= fade;
  col += pal(uPitch) * (exp(-length(u) * 9.) + exp(-length(v) * 9.)) * (.3 + .8 * uLevel);
  o = vec4(col, 1.);
}` },
    { id: 'lightning', cat: 'wild', name: 'Lightning Web', pal: 'ice', opts: [{ name: 'Bolts', choices: [[5, '5'], [7, '7'], [9, '9']], def: 7 }], tags: ['⚡ bolts of lightning from a glowing core, one per pitch', '🎚 a bolt flares when its pitch sounds: bass bolt at the bottom, highs at the top', '📏 louder → wilder crackle', '🥁 a kick → the core blazes'], frag: `
void main() {
  vec2 p = centred(); float R = .42, n = uOpt0; vec3 col = prev(vUv) * .78;
  float core = .05 + .04 * uBass + .04 * uBassHit;
  for (int i = 0; i < 9; i++) {
    if (float(i) >= n) break;
    float fi = float(i), k = fi / (n - 1.), e = spec(k);
    float ang = -1.4 + k * 2.8 + .2 * sin(uTravel * .5 + fi * 1.7);   // bass bolts point down, highs up
    if (fract(fi * .5) > .1) ang = 3.14159 - ang;   // alternate sides
    vec2 end = R * (.75 + .35 * e) * vec2(cos(ang), sin(ang)), dir = normalize(end), nrm = vec2(-dir.y, dir.x);
    float s = dot(p, dir) / length(end), w = dot(p, nrm);
    if (s < -.05 || s > 1.05) continue;
    float jag = (.03 + .07 * uLevel) * sin(3.14159 * clamp(s, 0., 1.));
    float off = jag * (softNoise(vec2(s * 7., uTravel * 9. + fi * 13.)) + .5 * softNoise(vec2(s * 19., uTravel * 13. + fi * 5.)));
    float d = abs(w - off) + max(0., -s) + max(0., s - 1.) * .3;
    float amt = .08 + 1.4 * e * e;
    col += pal(k) * (smoothstep(.006, 0., d) * 1.4 + exp(-d * 40.) * .35) * amt;
    col += pal(k) * smoothstep(.03, 0., length(p - end)) * amt;   // a spark where the bolt lands
  }
  float r = length(p);
  col += pal(uPitch) * (smoothstep(core, core * .4, r) + exp(-r * 12.) * (.3 + uBassHit));
  o = vec4(min(col, vec3(1.)), 1.);
}` },
    { id: 'smoke', cat: 'wild', name: 'Colour Smoke', pal: 'acid', tags: ['💨 coloured smoke rising off the floor, low notes on the left, high on the right', '📏 louder note → a thicker plume at its pitch', '🥁 bass → the smoke swirls harder', '💥 a kick → a puff across the floor'], frag: `
void main() {
  vec2 q = grav(), r = gravRes() / min(gravRes().x, gravRes().y), s = q * r * 3. - vec2(0., uTravel * 1.5); float e = .06;
  vec2 curl = vec2(softNoise(s + vec2(0., e)) - softNoise(s - vec2(0., e)), softNoise(s - vec2(e, 0.)) - softNoise(s + vec2(e, 0.))) / (2. * e);
  vec2 from = q - (vec2(0., .004 + .006 * uLevel) + curl * vec2(1. / r.x, 1. / r.y) * (.0025 + .006 * uBass + .006 * uBassHit));
  vec3 col = prev(gravToUv(from)) * .992;
  float x = q.x, sp = spec(x);
  float src = smoothstep(.05 + .05 * uBassHit, 0., q.y) * (pow(sp, 1.4) * 1.2 + .5 * uBassHit);
  col = max(col, (pal(x) + .05) * src);
  o = vec4(min(col, vec3(1.)), 1.);
}` },
    { id: 'truchet', cat: 'wild', name: 'Truchet Neon', pal: 'rainbow', tags: ['〰 a maze of neon arcs, each tile tuned to its own pitch', '🎚 a tile glows when its pitch sounds', '🥁 every four beats the maze reshuffles', '📏 louder → thicker lines and faster sparks'], frag: `
void main() {
  vec2 p = centred() * 6. + vec2(.4, .7) * uTravel * .5, c = floor(p), f = fract(p);
  float bar = floor(uDance / 4.);
  if (hash(c + 31. * bar) > .5) f.x = 1. - f.x;   // the tile's two arcs: corners (0,0)+(1,1) or flipped
  float d1 = length(f), d2 = length(f - 1.), d = min(abs(d1 - .5), abs(d2 - .5));
  float a = d1 < d2 ? atan(f.y, f.x) : atan(1. - f.y, 1. - f.x);   // 0..pi/2 along the arc
  float k = hash(c + 7.7), e = spec(k), wd = .04 + .06 * uLevel;
  float line = smoothstep(wd, wd * .4, d), glow = exp(-d * 18.) * .35;
  float spark = smoothstep(.25, 0., abs(fract(a / 1.5708 - uTravel * 2. + k) - .5) - .25);
  vec3 col = pal(k) * (line * (.25 + 1.3 * e) * (.6 + .6 * spark) + glow * (.2 + e));
  col *= 1. + .8 * pow(1. - fract(uDance / 4.), 6.);   // the reshuffle lands with a flash
  o = vec4(max(col, prev(vUv) * .5), 1.);
}` },
    { id: 'moire', cat: 'wild', name: 'Moiré Bloom', pal: 'tropical', tags: ['◎ two sets of rings overlapping into shimmering patterns', '🥁 bass → the centres drift apart', '🎹 mids → the rings tighten', '✨ highs → a third set joins in', '🎚 colour runs outward from bass to highs'], frag: `
void main() {
  vec2 p = centred(), dv = vec2(cos(uTravel * .4), sin(uTravel * .53)) * (.12 + .25 * uBass + .1 * uBassHit);
  vec2 c3 = .3 * vec2(sin(uTravel * .31), cos(uTravel * .27));
  float F = 42. + 22. * uMid, r1 = length(p - dv), r2 = length(p + dv), r3 = length(p - c3);
  float v = sin(r1 * F - uTravel * 4.) * sin(r2 * F - uTravel * 4.);
  v = mix(v, v * sin(r3 * F * 1.3 + uTravel * 3.), smoothstep(.05, .5, uTreb));
  float rr = clamp(length(p) * 1.6, 0., 1.), e = spec(rr);
  float hue = abs(fract(rr * .8 + (r1 - r2) * 1.5 + uTravel * .1) * 2. - 1.);
  vec3 col = pal(hue) * smoothstep(.1, .7, v) * (.45 + 1.2 * e) * (1. + .5 * uBeat) + pal(1. - hue) * smoothstep(-.1, -.8, v) * .12;
  o = vec4(col, 1.);
}` },
    { id: 'droste', cat: 'wild', name: 'Droste Frames', pal: 'sunset', opts: [{ name: 'Shape', choices: [[4, 'The screen'], [3, 'Triangles'], [6, 'Hexagons']], def: 4 }], tags: ['🖼 frames inside frames inside frames, turning as they fall inward', '🎚 the outer frame lights up by pitch as you go round it', '🥁 bass → they fall in faster', '🎹 mids → they twist'], frag: `
float side(float a, float n) { float s = 6.28318 / n; return cos(s * .5) / cos(mod(a, s) - s * .5); }
void main() {
  vec2 p = centred(); float tw = .012 + .04 * uMid, z = 1.035 + .03 * uBass + .03 * uBassHit;
  vec2 q = mat2(cos(tw), -sin(tw), sin(tw), cos(tw)) * p * z;
  vec3 col = prev(uncentre(q)) * .965;
  float n = uOpt0, a = atan(p.y, p.x), d;
  if (n == 4.) { vec2 dd = abs(p) - .47 * fitScale(); d = abs(max(dd.x, dd.y)); }   // the screen's own shape
  else d = abs(length(p) / side(a + 1.5708 + 3.14159 / n, n) - .47);   // a polygon, flat side down
  float x = fract(a / 6.28318 + .25), xx = x < .5 ? x * 2. : 2. - x * 2., e = spec(xx);   // bass at the bottom, highs at the top
  col = max(col, pal(xx) * (smoothstep(.012, 0., d) * (.35 + 1.2 * e) + exp(-d * 50.) * .3 * e));
  o = vec4(min(col, vec3(1.)), 1.);
}` },
    { id: 'opart', cat: 'wild', name: 'Op Art Waves', pal: 'berry', tags: ['〰 bold stripes that bend and ripple like a 60s op-art painting', '🥁 bass → the stripes bulge out of the middle', '🎹 mids → they ripple', '🎚 the stripes take on colour by pitch from the bottom of the screen up'], frag: `
void main() {
  vec2 p = centred(); float r = length(p);
  vec2 w = p + .08 * vec2(sin(p.y * 6. + uTravel * 2.), sin(p.x * 5. - uTravel * 1.7)) * (.3 + 1.5 * uMid);
  w *= 1. - (.35 * uBass + .25 * uBassHit) * exp(-r * r * 6.);   // a bulge from the middle
  float s = w.x * 14. + sin(w.y * 3. + uTravel) * 1.5 - uTravel * 2., f = abs(fract(s) - .5) * 2.;
  float band = smoothstep(.5 - fwidth(s) * 2., .5 + fwidth(s) * 2., f);
  float x = clamp(vUv.y, 0., 1.); if (!tall()) x = vUv.x;
  float e = (spec(x - .03) + spec(x) + spec(x + .03)) / 3.;   // smoothed, so the colour flows instead of banding
  vec3 ink = pal(x) * (.06 + 1.1 * e);
  vec3 col = mix(ink, mix(pal(1.), vec3(1.), .5) * (.7 + .35 * uLevel), band);
  col *= 1. + .25 * uBeat;
  o = vec4(col, 1.);
}` },
    { id: 'sunburst', cat: 'wild', name: 'Sunburst', pal: 'sunset', tags: ['☀ a sun throwing rays of light, one ray per pitch', '🎚 a ray streams out when its pitch sounds: bass at the bottom, highs at the top', '🥁 a kick → the sun flares', '📏 louder → the rays stretch further'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), a = atan(p.y, p.x);
  vec3 col = prev(uncentre(p * (.975 - .02 * uBassHit))) * .9;   // the light streams outward
  float x = fract(a / 6.28318 + .25), xx = x < .5 ? x * 2. : 2. - x * 2.;
  float n = 48., ray = abs(fract(xx * n * .5 + .5) - .5) * 2.;
  float e = spec((floor(xx * n * .5) + .5) / (n * .5)), R = .07 + .03 * uBass + .04 * uBassHit;
  float beam = smoothstep(.55, 0., ray) * smoothstep(R, R + .02, r) * smoothstep(R + .08 + .45 * e * (.5 + uLevel), R, r);
  col += pal(xx) * beam * (.05 + 1.3 * e);
  float sun = smoothstep(R, R - .01, r);
  col = max(col, mix(pal(uPitch), vec3(1.), .25 * sun) * (sun * (.55 + .4 * uLevel) + exp(-max(r - R, 0.) * 22.) * (.1 + .7 * uBassHit)));
  o = vec4(min(col, vec3(1.)), 1.);
}` },
    { id: 'warpgrid', cat: 'wild', name: 'Warp Grid', pal: 'neon', tags: ['🕸 a neon grid that every note dents like a ball dropped on a trampoline', '🎚 a dent where each note lands: high notes high, low notes low, colour = pitch', '📏 a stronger note → a deeper dent', '🥁 bass → the whole grid wobbles'], frag: `
void main() {
  vec2 p = centred(), F = fitScale() * .5, w = p; vec3 glow = vec3(0.);
  for (int i = 0; i < 16; i++) {
    vec3 nt = note(i); if (nt.z <= 0. || nt.y > 3.) continue;
    vec2 at = vec2(.8 * F.x * (fract(nt.x * 37.17 + nt.z * 5.3) * 2. - 1.), (nt.x - .5) * 1.7 * F.y);
    vec2 dv = p - at; float d2 = dot(dv, dv), fade = smoothstep(3., .5, nt.y), pull = nt.z * fade * (.6 + .4 * exp(-nt.y * 2.));
    w -= dv * pull * .045 / (d2 + .02);   // the grid is pulled into the dent
    glow += pal(nt.x) * exp(-d2 * 60.) * pull * .6;
  }
  w += .015 * vec2(sin(p.y * 9. + uTravel * 4.), sin(p.x * 9. + uTravel * 3.)) * uBass;
  vec2 g = w * 9. + vec2(0., uTravel * .5), f = abs(fract(g) - .5), fw = fwidth(g);
  float line = max(smoothstep(fw.x * 1.5, 0., .5 - f.x), smoothstep(fw.y * 1.5, 0., .5 - f.y));
  float stretch = clamp(length(fw) * 6., 0., 1.);   // lines bunched into a dent glow hotter
  float hue = clamp(w.y / (1.7 * F.y) + .5, 0., 1.);
  vec3 col = pal(hue) * line * (.25 + .6 * uLevel + 1.2 * stretch) + glow;
  o = vec4(max(col, prev(vUv) * .55), 1.);
}` },
    { id: 'crystal', cat: 'wild', name: 'Crystal Tunnel', pal: 'ocean', opts: [{ name: 'Facets', choices: [[5, '5'], [6, '6'], [8, '8']], def: 6 }], tags: ['💠 flying down a tunnel of mirrored crystal', '🎚 rings of crystal light up by pitch: bass close by, highs far ahead', '📏 louder → faster', '🥁 a kick → the walls flash'], frag: `
void main() {
  vec2 p = centred(); float r = max(length(p), .002), a = atan(p.y, p.x), seg = 6.28318 / uOpt0;
  float aa = abs(mod(a + uTravel * .3, seg) - seg * .5);   // mirrored facets
  float z = .35 / r + uTravel * 2.5;
  vec2 t = vec2(aa * 3., z);
  float c1 = softNoise(t * 2.) * .6 + softNoise(t * 5. + 3.) * .4, edge = smoothstep(.04, 0., abs(c1 - .5));
  float depth = clamp(.35 / r / 8., 0., 1.), ring = spec(depth);   // near = bass, far ahead = highs
  float fog = smoothstep(.06, .5, r);
  float hue = abs(fract(c1 + z * .05) * 2. - 1.);
  vec3 col = pal(depth) * (.08 + .9 * ring) * (.3 + c1) * fog;
  col += pal(hue) * edge * fog * (.25 + .6 * uLevel + 1.2 * uBassHit);
  col += pal(uPitch) * smoothstep(.1, 0., r) * (.3 + .8 * uBass);
  o = vec4(max(col, prev(vUv) * .4), 1.);
}` },
    { id: 'circuit', cat: 'wild', name: 'Circuit Board', pal: 'forest', tags: ['🔌 pulses of light racing along circuit traces', '🎚 each trace has a pitch and lights up when it sounds', '📏 louder → faster pulses', '🥁 a kick → the pads flash'], frag: `
void main() {
  vec2 p = centred() * 8. + vec2(0., uTravel * .4), n = floor(p + .5), f = p - n;
  vec3 col = vec3(0.); float wd = .045 + .02 * uLevel;
  // Traces run along the grid lines between nodes; a fixed hash says which pieces are there, so they join into a network.
  for (int v = 0; v < 2; v++) {
    vec2 id = v == 0 ? vec2(floor(p.x), n.y) : vec2(n.x, floor(p.y));
    if (hash(id * 1.31 + float(v) * 17.) > .55) continue;
    float d = abs(v == 0 ? f.y : f.x), along = v == 0 ? fract(p.x) : fract(p.y);
    float k = hash(id + float(v) * 5.7 + 2.3), e = spec(k);
    float pulse = smoothstep(.2, 0., abs(fract(along - uTravel * 1.5 + k * 3.) - .5) - .3);
    col += pal(k) * (smoothstep(wd, wd * .5, d) * (.08 + (.1 + pulse) * (.2 + 1.4 * e)) + exp(-d * 30.) * .1 * e);
  }
  float pad = step(hash(n + 4.4), .25), dn = length(f);
  col += pal(hash(n + 1.1)) * pad * (smoothstep(.13, .1, dn) * .25 + smoothstep(.02, 0., abs(dn - .13)) * (.4 + 1.3 * uBassHit + .3 * uBeat));
  o = vec4(max(col, prev(vUv) * .55), 1.);
}` },
    { id: 'hexpulse', cat: 'wild', name: 'Hex Pulse', pal: 'candy', tags: ['⬡ a honeycomb with waves of light rolling out from the middle', '🥁 every beat sends a new wave', '🎚 cells light up by pitch: bass in the middle, highs at the edge', '📏 louder → cells lift and glow'], frag: `
void main() {
  vec2 p = centred() * 9.; const vec2 s = vec2(1., 1.7320508);
  vec2 a = mod(p, s) - s * .5, b = mod(p - s * .5, s) - s * .5, g = dot(a, a) < dot(b, b) ? a : b, id = p - g;
  float hx = max(abs(g.x) * .5 + abs(g.y) * .866, abs(g.x));   // distance to the hexagon's edge (.5 at the edge)
  float r = length(id) / 9., x = clamp(r * 1.6, 0., 1.), e = spec(x);
  float ph = fract(uDance), wave = exp(-pow((r - ph * 1.1) * 7., 2.)) * (1. - ph) * (.5 + uBassHit);
  float lift = .1 + 1.2 * e + wave * 1.5;
  float hue = abs(fract(x * .8 + hash(id) * .15) * 2. - 1.);
  float cell = smoothstep(.5, .44, hx), rim = smoothstep(.06, 0., abs(hx - .44));
  vec3 col = pal(hue) * cell * lift * (.5 + .5 * smoothstep(.5, 0., hx)) * (.8 + .5 * uLevel) + pal(1. - hue) * rim * (.15 + wave * 2.);
  o = vec4(col, 1.);
}` },
    { id: 'polyhedra', cat: 'wild', name: 'Neon Polyhedra', pal: 'acid', opts: [{ name: 'Shape', choices: [[0, 'Icosahedron'], [1, 'Cube'], [2, 'Octahedron']], def: 0 }], tags: ['🔷 a glowing wireframe solid tumbling in space', '🥁 bass → it swells', '🎚 each edge has a pitch and lights up when it sounds', '💥 a kick → a shell bursts out of it'], frag: `
float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
vec3 V(int i) {
  if (uOpt0 == 1.) { return vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1) * 2. - 1.; }
  if (uOpt0 == 2.) { vec3 v = vec3(0.); v[i % 3] = i < 3 ? 1.5 : -1.5; return v; }
  float t = 1.618; int k = i / 4; vec2 q = vec2((i & 1) == 0 ? 1. : -1., (i & 2) == 0 ? t : -t);
  return k == 0 ? vec3(0., q) : k == 1 ? vec3(q, 0.) : vec3(q.y, 0., q.x);
}
vec2 proj(vec3 v, mat3 R, float sc) { v = R * v; return v.xy * sc / (4. - v.z * .6); }
void main() {
  vec2 p = centred(); float a = uTravel * .35, b = uTravel * .23 + .5;
  mat3 R = mat3(cos(a), 0., sin(a), 0., 1., 0., -sin(a), 0., cos(a)) * mat3(1., 0., 0., 0., cos(b), -sin(b), 0., sin(b), cos(b));
  float sc = .72 * (1. + .25 * uBass + .15 * uBassHit);
  int n = uOpt0 == 1. ? 8 : uOpt0 == 2. ? 6 : 12; float el = uOpt0 == 1. ? 2. : uOpt0 == 2. ? 2.13 : 2.;
  vec3 col = prev(uncentre(p * .985)) * .82; int m = 0;
  vec3 W[12]; vec2 P[12];
  for (int i = 0; i < 12; i++) { W[i] = V(i); P[i] = proj(W[i], R, sc); }   // corners once, not once per edge
  for (int i = 0; i < 12; i++) { if (i >= n) break;
    for (int j = 0; j < 12; j++) { if (j <= i || j >= n) continue;
      if (abs(length(W[i] - W[j]) - el) > .1) continue;   // only real edges
      float k = fract(float(m) * .618 + .1); m++;
      float d = seg(p, P[i], P[j]), e = spec(k);
      col += pal(k) * (smoothstep(.006, 0., d) * (.35 + 1.3 * e) + exp(-d * 45.) * .25 * e);
    }
  }
  float r = length(p), sh = .45 * fract(uDance) + .1;
  col += pal(uPitch) * smoothstep(.01, 0., abs(r - sh)) * pow(1. - fract(uDance), 3.) * (.3 + uBassHit);
  o = vec4(min(col, vec3(1.)), 1.);
}` },
    { id: 'ribbons', cat: 'wild', name: 'Ribbon Dance', pal: 'tropical', tags: ['🎀 silky ribbons twisting across the screen, one per range of pitch', '🎚 a ribbon flares when its pitch sounds: bass on one side, highs on the other', '📏 louder → they swing wider', '🥁 a kick → they jolt'], frag: `
void main() {
  vec2 q = alongLong(); float L = longRatio(), x = q.x * L; vec3 col = vec3(0.);
  for (int i = 0; i < 6; i++) {
    float fi = float(i), k = (fi + .5) / 6., e = spec(k);
    float base = (k - .5) * .7, amp = .05 + .12 * uLevel + .05 * uBassHit;
    float y = base + amp * sin(x * (2.2 + fi * .4) + uTravel * (1.2 + fi * .25) + fi) + .04 * sin(x * 5.3 - uTravel * 2.);
    float tw = sin(x * (3. + fi * .3) - uTravel * 1.7 + fi * 2.), wd = (.012 + .05 * abs(tw)) * (.6 + .8 * e);
    float d = abs(q.y - y), face = smoothstep(wd, wd * .6, d), shade = .45 + .55 * abs(tw);
    float sheen = pow(abs(tw), 8.) * face;
    col = max(col, pal(k) * face * shade * (.2 + 1.2 * e) + vec3(sheen) * .35 * (.3 + e));
    col += pal(k) * exp(-d * 30.) * .06 * e;
  }
  o = vec4(max(col, prev(vUv) * .6), 1.);
}` },
    { id: 'halftone', cat: 'wild', name: 'Halftone Waves', pal: 'glow', tags: ['⚫ a field of dots swelling and shrinking like a printed photo come alive', '🎚 dots light up by pitch: bass in the middle, highs at the edge', '🥁 bass → big waves roll through', '📏 louder → bigger dots'], frag: `
void main() {
  vec2 p = centred(); float N = 22.; vec2 g = p * N, c = floor(g) + .5, f = g - c, cp = c / N;
  float r = length(cp), x = clamp(r * 1.5, 0., 1.), e = spec(x);
  float h = .5 + .5 * sin(r * 9. - uTravel * 3.) * (.3 + .8 * uBass) + .25 * sin(cp.x * 6. + uTravel * 1.3) * sin(cp.y * 5. - uTravel);
  float R = clamp(.12 + .3 * h * (.5 + uLevel) + .25 * e, .02, .62);
  float dot_ = smoothstep(R, R - .08, length(f));
  float hue = abs(fract(x * .9 + h * .3) * 2. - 1.);
  vec3 col = pal(hue) * dot_ * (.25 + 1.1 * e + .3 * h) * (1. + .5 * uBeat);
  o = vec4(col, 1.);
}` },
    { id: 'mercury', cat: 'wild', name: 'Mercury', pal: 'candy', tags: ['🫧 blobs of liquid metal merging and splitting', '🎚 each blob has a pitch and swells when it sounds', '🥁 a kick → they all bulge', '📏 louder → they move faster'], frag: `
void main() {
  vec2 p = centred(), F = fitScale() * .5; float fld = 0.; vec2 grad = vec2(0.); float hk = 0., wsum = 0.;
  for (int i = 0; i < 8; i++) {
    float fi = float(i), k = (fi + .5) / 8., e = spec(k);
    vec2 c = vec2(.7 * F.x * sin(uTravel * (.31 + .07 * fi) + fi * 2.1), .7 * F.y * sin(uTravel * (.27 + .05 * fi) + fi * 1.3));
    float rr = (.07 + .09 * e + .03 * uBassHit), d2 = dot(p - c, p - c) + 1e-4, v = rr * rr / d2;
    fld += v; grad += -2. * v * (p - c) / d2; hk += k * v; wsum += v;
  }
  float inside = smoothstep(.95, 1.05, fld);
  vec3 n = normalize(vec3(-grad * .12 / fld, 1.));   // the slope of the field's log as a surface normal: smooth even at a blob's heart
  vec3 rf = reflect(vec3(0., 0., -1.), n);
  float k = hk / wsum, env = .5 + .5 * sin(rf.x * 5. + rf.y * 3. + uTravel * .5);
  vec3 col = mix(pal(k), vec3(1.), .15) * (.25 + .9 * env) * inside;
  col += vec3(1.) * pow(max(dot(rf, normalize(vec3(-.4, .6, 1.))), 0.), 30.) * inside * (.5 + uTreb);
  col += pal(k) * smoothstep(.5, .95, fld) * (1. - inside) * .35;   // a glow just outside
  o = vec4(col, 1.);
}` },
    { id: 'snowflake', cat: 'wild', name: 'Snowflake', pal: 'ice', tags: ['❄ a snowflake that keeps growing new branches', '🎚 the arms are the spectrum: bass near the middle, highs at the tips', '🥁 a kick → it sprouts a ring of crystal', '📏 louder → it grows faster'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), a = atan(p.y, p.x), seg = 1.0472;   // six arms, mirrored
  float aa = abs(mod(a + 1.5708, seg) - seg * .5);
  vec2 k = r * vec2(cos(aa), sin(aa));
  vec3 col = prev(uncentre(p * (.99 - .01 * uLevel))) * .9;   // last frame, grown a little outward
  float x = clamp(k.x * 2.2, 0., 1.), e = spec(x);
  float arm = smoothstep(.016 + .012 * e, 0., k.y) * step(k.x, .46);
  float br = smoothstep(.012, 0., abs(k.y - abs(fract(k.x * 7. + .5) - .5) * .5 * (.3 + 1.5 * e))) * step(k.y, .06 + .12 * e) * step(.04, k.x) * step(k.x, .46);
  col = max(col, pal(x) * (arm * (.35 + 1.1 * e) + br * (.3 + 1.3 * e)));
  col = max(col, pal(uPitch) * smoothstep(.01, 0., abs(r - .06 - .05 * uBassHit)) * uBassHit);
  o = vec4(min(col, vec3(1.)), 1.);
}` },
    { id: 'iris', cat: 'wild', name: 'Iris', pal: 'tropical', tags: ['👁 a giant glowing eye whose iris is the spectrum', '🎚 fibres glow by pitch all the way round: bass at the bottom, highs at the top', '🥁 bass → the pupil widens', '💥 a kick → the iris flares'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), a = atan(p.y, p.x);
  float x = fract(a / 6.28318 + .25), xx = x < .5 ? x * 2. : 2. - x * 2., e = spec(xx);
  float pupil = .09 + .07 * uBass + .03 * uBassHit, R = .4;
  float fib = .5 + .5 * softNoise(vec2(a * 18., r * 4. - uTravel * .6)), fib2 = .5 + .5 * softNoise(vec2(a * 45. + 3., r * 9.));
  float t = clamp((r - pupil) / (R - pupil), 0., 1.), inIris = step(pupil, r) * smoothstep(R, R - .01, r);
  float glowv = (.15 + 1.4 * e * (1. - t * .6)) * (.4 + .6 * fib * fib2);
  float hue = abs(fract(xx * .6 + t * .4 + uTravel * .05) * 2. - 1.);
  vec3 col = pal(hue) * glowv * inIris * (1. + .8 * uBassHit * (1. - t));
  col += pal(1. - hue) * smoothstep(.01, 0., abs(r - R)) * (.3 + .7 * uLevel);   // the rim
  col += pal(uPitch) * exp(-abs(r - pupil) * 60.) * (.4 + uBassHit);
  col += vec3(1.) * smoothstep(.035, 0., length(p - vec2(-.06, .07))) * .5 * step(r, pupil + .04);   // a catch light
  o = vec4(max(col, prev(vUv) * .5), 1.);
}` },
    // ---------- Sounds around you (cat 'room'): for talk, parties, nature through the mic. ----------
    // Live ones follow the moment; slow ones draw the last few minutes from hist().
    { id: 'chatter', cat: 'room', name: 'Chatter', pal: 'candy', tags: ['🗣 every sound blows a bubble: high voices high, low voices low', '📏 louder → bigger bubbles', '🌫 hiss and clatter → fizz'], frag: `
void main() {
  vec2 p = centred(), F = fitScale() * .5; vec3 col = vec3(.02, .015, .04) + pal(.5) * .05 * uVoice;
  for (int i = 0; i < 32; i++) {
    vec3 n = note(i); if (n.z < .01 || n.y > 6.) continue;
    float sx = fract(n.x * 7.31 + n.z * 3.17) - .5;
    vec2 c = vec2(sx * 1.8 * F.x + .03 * n.y * (fract(n.x * 13.7) - .5), (n.x - .5) * 1.6 * F.y + .05 * n.y);   // drifts up slowly
    float R = (.025 + .06 * n.z) * (1. + .5 * smoothstep(0., 1.5, n.y)), d = length(p - c), fade = smoothstep(6., 3., n.y);
    float ring = smoothstep(.006, 0., abs(d - R)) * .9 + smoothstep(R, 0., d) * .12;
    vec2 hl = c + vec2(-.35, .35) * R;   // a little highlight, like a soap bubble
    col += pal(n.x) * (ring + smoothstep(R * .25, 0., length(p - hl)) * .7) * fade * (.6 + .6 * n.z);
  }
  vec2 g = floor(vUv * uRes / 3.);
  col += vec3(.5) * step(1. - .025 * uNoise * uLoud, hash(g + floor(uTravel * 60.)));
  o = vec4(col, 1.);
}` },
    { id: 'chorus', cat: 'room', name: 'Dawn Chorus', pal: 'sunset', tags: ['🐦 chirps and high notes fly off as birds, high ones high', '🌫 wind, rain and hiss → mist over the hills', '🌅 a louder world → a brighter dawn'], frag: `
float hills(float x) { return .16 + .05 * sin(x * 5.1 + 1.) + .03 * sin(x * 13.3); }
void main() {
  vec2 q = vUv, F = fitScale(); vec2 p = vec2(q.x * F.x, q.y);
  float dawn = .25 + .5 * hist(1., 0) + .25 * hist(.9, 0);
  vec3 col = mix(vec3(.05, .04, .12), mix(pal(1.), pal(0.), smoothstep(.15, .9, q.y)) * .45, smoothstep(.9, .1, q.y) * dawn);
  col += pal(1.) * exp(-length(vec2((q.x - .5) * F.x, q.y - .12)) * 4.) * .5 * dawn;   // the sun just under the hills
  for (int i = 0; i < 32; i++) {
    vec3 n = note(i); if (n.z < .01 || n.y > 4. || n.x < .35) continue;   // only the higher sounds become birds
    float x0 = fract(n.x * 5.91 + n.z * 2.3), dir = fract(n.x * 17.3) < .5 ? -1. : 1.;
    vec2 c = vec2((x0 + dir * .12 * n.y) * F.x, .3 + .55 * (n.x - .35) / .65 + .05 * n.y * (fract(n.z * 9.1) - .3));
    vec2 d = (p - c) / (.018 + .02 * n.z); d.x *= dir;
    float flap = .5 + .5 * cos(n.y * 16.), wing = abs(d.x) < 1. ? abs(d.y - abs(d.x) * (.9 * flap - .2)) : 9.;
    col = mix(col, vec3(.02, .01, .04), smoothstep(.22, .08, wing) * smoothstep(4., 2.5, n.y));
  }
  float hy = hills(p.x), mist = uNoise * (.35 + uLoud);
  col += vec3(.6, .55, .7) * mist * .5 * exp(-abs(q.y - hy - .03) * 18.) * (.7 + .3 * sin(p.x * 9. + uTravel * 3.));
  col = mix(col, vec3(.03, .02, .06), step(q.y, hy));
  o = vec4(col, 1.);
}` },
    { id: 'fireflies', cat: 'room', name: 'Fireflies', pal: 'forest', tags: ['✨ every sound lights a firefly: high sounds high, low sounds low', '📏 louder → brighter', '🌾 the grass sways with how loud it is'], frag: `
void main() {
  vec2 p = centred(), F = fitScale() * .5; vec3 col = vec3(.01, .02, .03);
  for (int i = 0; i < 32; i++) {
    vec3 n = note(i); if (n.z < .01 || n.y > 8.) continue;
    float s = n.x * 11.3 + n.z * 4.1;
    vec2 c = vec2((fract(s) - .5) * 1.8 * F.x, (n.x - .5) * 1.5 * F.y) + .04 * vec2(sin(n.y * 1.3 + s * 6.), cos(n.y * 1.1 + s * 4.)) * min(n.y, 3.);
    float glow = exp(-n.y * .3) * (.7 + n.z) * (.75 + .25 * cos(n.y * 7. + s * 9.)), d = length(p - c);
    col += pal(.75 + .25 * n.x) * (smoothstep(.011, 0., d) * 2.2 + exp(-d * 28.) * .9) * glow;
  }
  vec2 q = vUv; float sway = (.02 + .05 * uLoud) * sin(q.x * 3. + uTravel * 2.);
  float blade = abs(fract((q.x + sway * q.y * 4.) * 90.) - .5), h = .06 + .06 * hash(vec2(floor((q.x + sway * q.y * 4.) * 90.), 2.));
  col = mix(col, vec3(.01, .03, .015), step(q.y, h * (1. - blade * 1.5)));
  o = vec4(col, 1.);
}` },
    { id: 'voicetrail', cat: 'room', name: 'Voice Trails', pal: 'glow', tags: ['〰 the main pitch draws a ribbon: high voices high, low voices low', '🗣 talk → a thick, glowing ribbon', '🌫 hiss → a hazy band'], frag: `
void main() {
  vec2 q = grav(), G = gravRes(); float px = 1. / G.x;
  vec3 pv = kept(gravToUv(q + vec2(px * 1.5, 0.))) * .997;
  vec3 col = vec3(0);
  if (q.x > 1. - 2.5 * px) {
    // The loudest pitch right now (a voice's own note), not an average, so the ribbon follows who's talking.
    float best = 0., at = .3;
    for (int b = 6; b < 48; b++) { float f = float(b) / 63., v = spec(f); if (v > best) { best = v; at = f; } }
    float y = .08 + .84 * at, w = .003 + .012 * uLoud * (.4 + uVoice);
    col = pal(at) * (smoothstep(w, w * .3, abs(q.y - y)) + .3 * exp(-abs(q.y - y) / w * .4)) * (.4 + 1.2 * uLoud) * (.4 + uVoice) * step(.05, best);
    col += pal(.5) * .18 * uNoise * uLoud * exp(-abs(q.y - y) * 5.);
  }
  o = vec4(max(col, pv), 1.);
}` },
    { id: 'tide', cat: 'room', name: 'Party Tide', pal: 'sunset', tags: ['🌊 the last two minutes of loudness as a tide, now on the right', '🗣 talk → warm colours, 🌫 hiss → cool', '💥 laughter and sudden noise → sparkles at the shore'], frag: `
void main() {
  vec2 q = vUv; vec3 col = vec3(.02, .01, .04);
  for (int k = 0; k < 3; k++) {
    float fk = float(k), x = q.x * (1. - .12 * fk) + .12 * fk;   // back layers are older and softer
    float xs = .5 + .5 * x, d = 1. / 255.;   // the last two minutes, smoothed over a few seconds
    float L = (hist(xs - d, 0) + hist(xs, 0) * 2. + hist(xs + d, 0)) / 4., v = hist(xs, 1), nz = hist(xs, 2), h = .05 + .75 * L * (1. - .15 * fk);
    x = xs;
    h += .008 * sin(q.x * 70. + fk * 2. + uTravel * 4.) * (1. - fk * .3);
    vec3 c = mix(pal(.15 + .7 * hist(x, 3)), mix(pal(.9), vec3(.6, .75, 1.), nz), .5 * nz) * (1. + .6 * v);
    float inside = step(q.y, h), edge = smoothstep(.006, 0., abs(q.y - h));
    col = mix(col, c * (.25 + .35 * q.y / max(h, .01)) * (1. - .25 * fk), inside) + c * edge * .8;
  }
  float sh = smoothstep(.92, 1., q.x) * uHit * uLoud;
  vec2 sg = q * uRes / 9., sid = floor(sg);
  col += vec3(1., .9, .8) * step(1. - .3 * sh, hash(sid + floor(uTravel * 40.))) * smoothstep(.35, .1, length(fract(sg) - .5)) * smoothstep(.9, .6, q.y);
  o = vec4(col, 1.);
}` },
    { id: 'meadow', cat: 'room', name: 'Conversation Garden', pal: 'candy', tags: ['🌷 the last two minutes: every few seconds of talk grows a flower, newest on the right', '📏 louder → taller', '🎨 colour = how high the voices were'], frag: `
void main() {
  vec2 q = vUv, F = fitScale(); vec3 col = mix(vec3(.02, .03, .05), vec3(.05, .03, .08), q.y);
  for (int k = 0; k < 3; k++) {   // each pixel can touch its own stem and its two neighbours
    float N = 40., i = floor(q.x * N) + float(k) - 1., x = (i + .5) / N, slot = .5 + .5 * i / (N - 1.);
    if (i < 0. || i >= N) continue;
    float t = hist(slot, 1) * (.4 + hist(slot, 0)), h = .05 + .7 * t, hue = clamp((hist(slot, 3) - .15) * 2.2, 0., 1.);
    float sway = (.004 + .02 * uLoud) * sin(i * 1.7 + uTravel * 2.) * (q.y / max(h, .05));
    float sx = x + sway * q.y * 3., d = abs(q.x - sx) * F.x;
    col = mix(col, vec3(.08, .3, .12), smoothstep(.003, .001, d) * step(q.y, h) * step(.02, t));
    vec2 fc = vec2(x + sway * h * 3., h), dd = (q - fc) * F; float r = length(dd), a = atan(dd.y, dd.x);
    float petals = (.018 + .04 * t) * (.75 + .25 * cos(a * 5. + i));
    col = mix(col, pal(hue) * (.8 + .5 * hist(slot, 0)), smoothstep(petals, petals * .7, r) * step(.02, t));
    col = mix(col, vec3(1., .9, .5), smoothstep(.006, .003, r) * step(.02, t));
  }
  o = vec4(col, 1.);
}` },
    { id: 'treerings', cat: 'room', name: 'Evening Rings', pal: 'fire', tags: ['🪵 the last four minutes as tree rings: oldest in the middle, now on the outside', '📏 louder → a brighter ring', '🌫 hiss → a rougher ring, 🗣 talk → a warmer one'], frag: `
void main() {
  vec2 p = centred(); float r = length(p), a = atan(p.y, p.x), R = .46;
  float x = r / R; vec3 col = vec3(.02, .015, .01);
  if (x < 1.) {
    float nz = hist(x, 2), rough = nz * .012 * (hash(vec2(floor(a * 30.), floor(x * 256.))) - .5);
    float xs = clamp((r + rough) / R, 0., 1.), L = hist(xs, 0), v = hist(xs, 1);
    float grain = .6 + .4 * smoothstep(.0, .5, abs(fract(xs * 256. / 4.) - .5));
    float lit = smoothstep(.25, .8, L);
    col = mix(vec3(.1, .06, .035), pal(clamp((hist(xs, 3) - .15) * 2.2, 0., 1.)), .2 + .8 * lit) * (.12 + 1.3 * lit) * grain * (1. + .5 * v);
  }
  col += pal(uPitch) * smoothstep(.01, 0., abs(r - R - .006)) * (.3 + 1.5 * uLoud);   // now: the growing edge
  o = vec4(col, 1.);
}` },
    { id: 'weather', cat: 'room', name: 'Room Weather', pal: 'ice', tags: ['☁️ the last two minutes blow past as weather: talk → clouds, hiss → rain', '🌙 a quiet room → a clear night with stars', '⚡ a sudden loud moment → lightning'], frag: `
void main() {
  vec2 q = vUv, F = fitScale(); float x = .5 + .5 * q.x;   // the screen shows the last two minutes, now on the right
  float L = hist(x, 0), v = hist(x, 1), nz = hist(x, 2), busy = hist(.97, 0);
  vec3 col = mix(vec3(.02, .03, .07), vec3(.12, .14, .2), busy) * (1. - .4 * q.y);
  float st = step(.995, hash(floor(q * uRes / 2.))) * (1. - smoothstep(.15, .45, busy));
  col += vec3(.9) * st * smoothstep(.4, .7, q.y);
  col += vec3(1., .97, .85) * smoothstep(.05, .04, length((q - vec2(.8, .8)) * F)) * (1. - busy);   // the moon, hidden by a busy room
  float cy = .78 - .15 * L, cloud = 0.;
  for (int k = -2; k <= 2; k++) {   // a row of puffs, one per two seconds of the last two minutes
    float j = floor(q.x * 60.) + float(k), xj = (j + .5) / 60., sl = .5 + .5 * xj, c = hist(sl, 1) * (.5 + hist(sl, 0));
    vec2 ctr = vec2(xj, .78 - .15 * hist(sl, 0) + .03 * (hash(vec2(j, 4.)) - .5));
    float r = (.015 + .07 * c) * (.8 + .4 * hash(vec2(j, 9.)));
    cloud = max(cloud, smoothstep(r, r * .55, length((q - ctr) * vec2(F.x, 1.))) * smoothstep(.05, .2, c));
  }
  col = mix(col, mix(vec3(.75, .78, .85), vec3(.3, .32, .38), L), clamp(cloud * 1.4, 0., .95));
  float rain = smoothstep(.45, .85, nz) * (.4 + L) * step(q.y, cy) * step(.6, hash(vec2(floor(q.x * uRes.x / 4.), 1.)));
  col += vec3(.5, .6, .8) * rain * .5 * step(.7, fract(q.y * 25. + hash(vec2(floor(q.x * uRes.x / 4.), 3.)) + uTravel * 2.));
  float bolt = uHit * uLoud; vec2 b = q - vec2(.85, 0.);
  float zig = abs(b.x - .03 * sin(b.y * 30.) - .02 * sin(b.y * 71.));
  col += vec3(.85, .9, 1.) * smoothstep(.006, 0., zig) * step(q.y, cy) * smoothstep(.4, .8, bolt) * 2. + vec3(.2, .22, .3) * smoothstep(.5, 1., bolt);
  o = vec4(col, 1.);
}` },
  ];

  const VERT = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main() { vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;
  const COPY = `#version 300 es
precision mediump float;
uniform sampler2D uA, uB; uniform float uMix; in vec2 vUv; out vec4 o;
void main() { o = vec4(mix(texture(uB, vUv).rgb, texture(uA, vUv).rgb, uMix), 1.); }`;

  let gl = null, cv = null, copyProg = null, buf = null, dataTex = null, artTex = null, progs = {};
  let tex = [], fbo = [], snapTex = null, snapFbo = null, front = 0, w = 0, h = 0;
  let current = null, switchT = -1e9, travel = 0, lastT = 0, frameNo = 0;
  const data = new Float32Array(256 * 10), hist = new Float32Array(256 * 4); let histSec = -1, histN = 0; const histAcc = [0, 0, 0, 0, 0];
  const FADE = 900;

  function shader(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
    return s;
  }
  function program(fs) {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p, u };
  }
  function target() {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return [t, f];
  }
  function resize() {
    if (!gl || (cv.width === w && cv.height === h)) return;
    w = cv.width; h = cv.height;
    for (const t of tex.concat([snapTex])) if (t) gl.deleteTexture(t);
    for (const f of fbo.concat([snapFbo])) if (f) gl.deleteFramebuffer(f);
    const a = target(), b = target(), s = target();
    tex = [a[0], b[0]]; fbo = [a[1], b[1]]; snapTex = s[0]; snapFbo = s[1];
  }
  function init(canvas) {
    cv = canvas;
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true });
    if (!gl) return false;
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    copyProg = program(COPY);
    dataTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dataTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 256, 10, 0, gl.RED, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    resize();
    artTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, artTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([60, 20, 80, 255]));
    return true;
  }
  // The picture for Cover Pulse: the playing song's album art, or the Glowmix icon.
  function setArt(img) {
    if (!gl || !img) return;
    if (!artTex) artTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, artTex);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); } catch (e) { return; }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  function look(id) { return LOOKS.find((l) => l.id === id); }
  // Adjust panel options. Every look gets Beats (how hard they hit); looks with trails get Trails; looks that run along a
  // direction (alongLong) get Direction; a look may declare up to two of its own (opts → uOpt0, uOpt1).
  const optVals = {};
  function options(id) {
    const l = look(id); if (!l) return [];
    const list = [];
    if (/alongLong\(/.test(l.frag)) list.push({ key: 'dir', name: 'Direction', choices: [[0, 'Follow the screen'], [1, 'Left to right'], [2, 'Top to bottom']], def: 0 });
    else if (/grav\(/.test(l.frag)) list.push({ key: 'dir', name: 'Direction', choices: [[1, 'Upright'], [2, 'Sideways'], [0, 'Follow the screen']], def: 1 });
    (l.opts || []).slice(0, 2).forEach((o, i) => list.push(Object.assign({ key: 'opt' + i }, o)));
    if (/prev\(/.test(l.frag)) list.push({ key: 'trail', name: 'Trails', choices: [[1, 'Normal'], [0.8, 'Short'], [0, 'None']], def: l.trail != null ? l.trail : 1 });   // line looks default to none: trails wash a thin line out
    list.push({ key: 'punch', name: 'Beats', choices: [[0.5, 'Gentle'], [1, 'Normal'], [1.6, 'Strong']], def: 1 });
    return list;
  }
  function optVal(id, key) {
    const v = optVals[id] && optVals[id][key]; if (v != null) return v;
    const o = options(id).find((x) => x.key === key); return o ? o.def : (key === 'trail' || key === 'punch' ? 1 : 0);
  }
  function setOpt(id, key, v) { if (v == null) { if (optVals[id]) delete optVals[id][key]; } else (optVals[id] = optVals[id] || {})[key] = v; }
  function clearOpts(id) { delete optVals[id]; }
  function prog(id) { if (!progs[id]) progs[id] = program(HEAD + look(id).frag); return progs[id]; }
  function quad() { gl.drawArrays(gl.TRIANGLES, 0, 3); }

  // Switch look: keep a still of the last frame and fade from it over FADE ms.
  function show(id, t, fade = true) {
    if (!look(id)) return false;
    prog(id);
    if (current && fade) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, snapFbo); gl.viewport(0, 0, w, h);
      gl.useProgram(copyProg.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[front]); gl.uniform1i(copyProg.u.uA, 0);
      gl.uniform1i(copyProg.u.uB, 0); gl.uniform1f(copyProg.u.uMix, 1); quad();
      switchT = t;
    } else switchT = -1e9;
    for (const f of fbo) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    current = id;
    return true;
  }

  const slowSpec = new Float32Array(64), lastFire = new Float32Array(64).fill(-1e9); let lastBeats = 0; const born = [], notes = [], smooth = new Float32Array(256), noteBuf = new Float32Array(96); let lastBirth = -1e9;
  function render(S, t) {
    if (!gl || !current) return;
    resize();
    const dt = Math.min(0.1, (t - (lastT || t)) / 1000); lastT = t; frameNo++;
    travel = (travel + dt * (0.03 + 0.3 * S.level + 0.5 * (S.hit || 0) + 0.25 * S.beat)) % 1000;
    data.fill(0);
    data.set(S.spec, 0); data.set(S.peaks, 256); data.set(S.wave, 512); data.set(S.waveL || S.wave, 768); data.set(S.waveR || S.wave, 1024);
    // Row 5: a pitch "fires" on the frame it jumps above its own recent level, and every sounding pitch fires on a beat.
    // Sound Sparks launches a spark from exactly those.
    const beatEdge = S.beats !== lastBeats; lastBeats = S.beats;
    for (let b = 0; b < 64; b++) {
      const v = S.spec[b], rise = v - slowSpec[b]; slowSpec[b] += (v - slowSpec[b]) * Math.min(1, dt * 4);
      let f = 0;
      const note = v >= (S.spec[b - 1] || 0) && v >= (S.spec[b + 1] || 0);   // a peak in the spectrum: a note, not its skirt
      if (note && t - lastFire[b] > 110 && (rise > 0.07 || (beatEdge && v > 0.3))) { f = Math.min(1, 0.35 + Math.max(rise, 0) * 5 + (beatEdge ? 0.3 * v : 0)); lastFire[b] = t; }
      data[1280 + b] = f;
      if (f > 0) born.push([b / 63, f]);
    }
    // Row 5 slots 64+: the 32 most recent notes as (pitch, seconds ago, strength), newest first, so looks can draw
    // things that start on a note and grow with time (ripples, fireworks). At most the 2 strongest new notes every 40 ms.
    born.sort((a, z) => z[1] - a[1]);
    if (t - lastBirth > 40) for (const [pch, str] of born.slice(0, 2).reverse()) { notes.unshift([pch, t, str]); lastBirth = t; }
    born.length = 0; if (notes.length > 32) notes.length = 32;
    for (let i = 0; i < 32; i++) {
      const n = notes[i], k = 1280 + 64 + i * 3;
      data[k] = noteBuf[i * 3] = n ? n[0] : 0; data[k + 1] = noteBuf[i * 3 + 1] = n ? Math.min(60, (t - n[1]) / 1000) : 60; data[k + 2] = noteBuf[i * 3 + 2] = n ? n[2] : 0;
    }
    // Row 0 slots 128..255: the wave smoothed (hiss and cymbals filtered out, so tones draw clean curves), 128 points.
    let y = S.wave[0]; for (let i = 0; i < 256; i++) smooth[i] = y += (S.wave[i] - y) * 0.3;
    for (let i = 255; i >= 0; i--) smooth[i] = y += (smooth[i] - y) * 0.3;
    for (let i = 0; i < 128; i++) data[128 + i] = (smooth[2 * i] + smooth[2 * i + 1]) * 0.5;
    gl.bindTexture(gl.TEXTURE_2D, dataTex);
    // Rows 6-9: the history (see hist()). Each second's slot is that second's average; slot 255 fills in live.
    const sec = Math.floor(t / 1000);
    if (histSec < 0) histSec = sec;
    if (sec !== histSec) {
      const steps = Math.min(256, sec - histSec); histSec = sec;
      for (let k = 0; k < 4; k++) { const row = hist.subarray(k * 256, k * 256 + 256); row.copyWithin(0, steps); row.fill(row[255 - steps] || 0, 256 - steps); }
      histAcc.fill(0); histN = 0;
    }
    const L = S.loud || 0; histAcc[0] += L; histAcc[1] += S.voice || 0; histAcc[2] += S.noise || 0; histAcc[3] += S.pitch * L; histAcc[4] += L; histN++;
    hist[255] = histAcc[0] / histN; hist[511] = histAcc[1] / histN; hist[767] = histAcc[2] / histN; hist[1023] = histAcc[4] > 1e-4 ? histAcc[3] / histAcc[4] : 0.3;
    data.set(hist, 256 * 6);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 10, gl.RED, gl.FLOAT, data);
    const { p, u } = prog(current), back = 1 - front;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[back]); gl.viewport(0, 0, w, h);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[front]); gl.uniform1i(u.uPrev, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, dataTex); gl.uniform1i(u.uData, 1);
    if (u.uArt) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, artTex); gl.uniform1i(u.uArt, 2); }
    const set = (k, v) => { if (u[k]) gl.uniform1f(u[k], v); };
    if (u.uRes) gl.uniform2f(u.uRes, w, h);
    if (u['uNotes[0]']) gl.uniform3fv(u['uNotes[0]'], noteBuf);
    const ps = steps(palOf(current).c, 7);
    if (u['uPal[0]']) gl.uniform3fv(u['uPal[0]'], ps);
    for (const [k, c] of [['uPalA', 0], ['uPalB', 3], ['uPalC', 6]]) if (u[k]) gl.uniform3fv(u[k], ps.slice(c * 3, c * 3 + 3));
    set('uTime', t / 1000); set('uBass', S.bass); set('uMid', S.mid); set('uTreb', S.treb); set('uLevel', S.level);
    const punch = optVal(current, 'punch');
    set('uDir', optVal(current, 'dir')); set('uTrail', optVal(current, 'trail')); set('uOpt0', optVal(current, 'opt0')); set('uOpt1', optVal(current, 'opt1'));
    set('uBeat', S.beat * punch); set('uBassHit', (S.bassHit || 0) * punch); set('uHit', (S.hit || 0) * punch); set('uPitch', S.pitch); set('uTravel', travel); set('uFrame', frameNo % 10000); set('uDance', (S.beatPos || 0) % 4096); set('uLoud', S.loud || 0); set('uNoise', S.noise || 0); set('uVoice', S.voice || 0);
    quad();
    front = back;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.useProgram(copyProg.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[front]); gl.uniform1i(copyProg.u.uA, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, snapTex); gl.uniform1i(copyProg.u.uB, 1);
    gl.uniform1f(copyProg.u.uMix, Math.min(1, Math.max(0, (t - switchT) / FADE)));
    quad();
  }

  // Looks people make (in the editor or from a shared link). Returns an error message, or null when it compiled.
  const HEAD_LINES = HEAD.split('\n').length - 1;
  function check(frag) {
    if (!gl) return 'The picture isn\'t running yet.';
    try { const pr = program(HEAD + frag); gl.deleteProgram(pr.p); return null; }
    catch (e) {
      // Report line numbers as the person sees them, without our header.
      return String(e.message).replace(/^(shader|link): /, '').replace(/ERROR: 0:(\d+)/g, (m, n) => 'Line ' + Math.max(1, n - HEAD_LINES)).trim();
    }
  }
  function addLook(l) {
    const err = check(l.frag); if (err) return err;
    const i = LOOKS.findIndex((x) => x.id === l.id);
    if (i >= 0) LOOKS[i] = l; else LOOKS.push(l);
    if (progs[l.id]) { gl.deleteProgram(progs[l.id].p); delete progs[l.id]; }
    return null;
  }
  function removeLook(id) { const i = LOOKS.findIndex((x) => x.id === id); if (i >= 0 && LOOKS[i].mine) LOOKS.splice(i, 1); delete progs[id]; }

  window.GlowClear = { LOOKS, fancy: (id) => { const l = look(id); return l && l.mine ? !!l.fancy : FANCY.has(id); }, PALETTES, palName: (id) => Object.keys(PALETTES).find((k) => PALETTES[k] === palOf(id)) || 'glow', check, addLook, removeLook, words, colourTag, setPalette: (n) => { palOverride = PALETTES[n] ? n : null; }, options, optVal, setOpt, clearOpts, defaultPal: (id) => (look(id) && look(id).pal) || palOverride || LOOK_PAL[id] || 'glow', setLookPalette: (id, n) => { if (PALETTES[n]) lookPal[id] = n; else delete lookPal[id]; }, init, show, render, look, setArt, get current() { return current; } };
})();
