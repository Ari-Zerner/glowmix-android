// What in the music moves each preset: follows the audio variables (bass, mid, treb and their _att forms) through each
// preset's equations to the motion or colour they end up driving. Prints JSON {preset: [[band, effect], ...]}.
// Usage: node analyze.js > reacts.json
const path = require('path');
const V = (f) => require(path.join(__dirname, '../../web/vendor', f));
const g = (m) => (m.default || m).getPresets();
const P = Object.assign({}, g(V('butterchurnPresetsExtra2.min.js')), g(V('butterchurnPresetsExtra.min.js')), g(V('butterchurnPresets.min.js')));

const BANDS = { bass: /\ba\.bass(_att)?\b/, mid: /\ba\.mid(_att)?\b/, treb: /\ba\.treb(_att)?\b/ };
// Milkdrop variable -> what you'd see.
const EFFECT = [
  [/^zoom(exp)?$/, 'zoom'], [/^rot$/, 'spin'], [/^warp$/, 'wobble'], [/^(dx|dy)$/, 'drift'], [/^(cx|cy)$/, 'sway'],
  [/^(sx|sy)$/, 'stretch'], [/^decay$/, 'trails'], [/^echo_/, 'echo'],
  [/^(wave_[rgb]|ob_[rgb]|ib_[rgb]|mv_[rgb]|r|g|b|r2|g2|b2)$/, 'colour'], [/^(wave_a|wave_scale|wave_mystery|wave_x|wave_y)$/, 'waveform'],
  [/^(ob_size|ib_size|ob_a|ib_a)$/, 'border'], [/^(rad|ang|x|y|sides|tex_zoom|tex_ang)$/, 'shapes'], [/^(mv_[xyla]|mv_dx|mv_dy)$/, 'grid'],
];
const effectOf = (v) => (EFFECT.find(([re]) => re.test(v)) || [])[1];

// Taint: which bands reach each variable, iterated to a fixpoint over the statements.
function stmts(code) { return (code || '').split(';').map((s) => s.trim()).filter(Boolean); }
function flow(code, start = {}) {
  const t = Object.assign({}, start); // var -> Set(bands)
  const st = stmts(code).map((s) => { const m = s.match(/^a\.([A-Za-z_][\w]*)\s*=(?!=)([\s\S]*)$/); return m ? [m[1], m[2]] : null; }).filter(Boolean);
  for (let pass = 0; pass < 4; pass++) {
    for (const [lhs, rhs] of st) {
      const bands = new Set(t[lhs] || []);
      for (const [b, re] of Object.entries(BANDS)) if (re.test(rhs)) bands.add(b);
      for (const v of rhs.match(/\ba\.([A-Za-z_]\w*)/g) || []) for (const b of t[v.slice(2)] || []) bands.add(b);
      if (bands.size) t[lhs] = bands;
    }
  }
  return t;
}
const out = {};
for (const [name, p] of Object.entries(P)) {
  const hits = {}; // effect -> Set(bands)
  const add = (eff, bands) => { if (!eff || !bands || !bands.size) return; hits[eff] = hits[eff] || new Set(); bands.forEach((b) => hits[eff].add(b)); };
  const frame = flow(p.frame_eqs_str);
  const qs = {}; for (const [v, b] of Object.entries(frame)) if (/^q\d+$/.test(v)) qs[v] = b;
  for (const [v, b] of Object.entries(frame)) add(effectOf(v), b);
  for (const [v, b] of Object.entries(flow(p.pixel_eqs_str, qs))) add(effectOf(v), b);
  // q variables used in the shaders: the warp/comp effect itself pulses with the music
  const shaderBands = new Set(); for (const [q, b] of Object.entries(qs)) if (new RegExp('\\b' + q + '\\b').test((p.warp || '') + (p.comp || ''))) b.forEach((x) => shaderBands.add(x));
  // Shaders can also read the audio uniforms directly.
  for (const [b, re] of Object.entries({ bass: /\bbass(_att)?\b/, mid: /\bmid(_att)?\b/, treb: /\btreb(_att)?\b/ })) if (re.test((p.warp || '') + (p.comp || ''))) shaderBands.add(b);
  add('glow', shaderBands);
  for (const s of [...(p.shapes || []), ...(p.waves || [])]) {
    if (!s.baseVals || !s.baseVals.enabled) continue;
    const isShape = 'sides' in s.baseVals;
    const fl = flow((s.frame_eqs_str || '') + ';' + (s.point_eqs_str || ''), qs);
    const b = new Set(); Object.values(fl).forEach((x) => x.forEach((y) => b.add(y)));
    add(isShape ? 'shapes' : 'ribbons', b);
  }
  // Rank: what you'd notice most first; keep 2.
  const ORDER = ['zoom', 'spin', 'shapes', 'ribbons', 'wobble', 'glow', 'colour', 'drift', 'sway', 'stretch', 'waveform', 'border', 'trails', 'echo', 'grid'];
  out[name] = ORDER.filter((e) => hits[e]).slice(0, 2).map((e) => {
    const b = [...hits[e]]; const band = b.length >= 3 ? 'beat' : b.length === 2 ? (b.includes('bass') ? 'bass' : b[0]) : b[0];
    return [band, e];
  });
  // Nothing driven by the bands: most still draw the sound wave itself; the rest move on their own.
  if (!out[name].length) out[name] = (p.baseVals.wave_a ?? 1) > 0.05 ? [['sound', 'waveform']] : [['none', 'flow']];
}
console.log(JSON.stringify(out, null, 0));
