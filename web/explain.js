// "How it works" pages: the technical story of each look. Clear looks get a hand-written explanation plus their
// shader; Dreamy (MilkDrop) looks get a primer, their key settings, and their real equations with the lines the
// music drives picked out.
'use strict';
(function () {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const code = (s) => `<pre class="code">${esc(s.trim())}</pre>`;
  const details = (title, body) => `<details><summary>${esc(title)}</summary>${body}</details>`;

  const LISTEN = `
<p>Every look reads the same numbers, worked out about 60 times a second from the newest 1,024 samples of sound
(about 21 ms of audio). On Android that comes from the phone's own output (Android's <code>Visualizer</code> API on
the output mix, so Spotify and Bluetooth both work); in a browser, from a shared tab or the microphone.</p>
<ul>
<li><b>Pitch bands.</b> A Hann window and a 1,024-point FFT split the sound into frequencies, which are grouped into
64 bands spaced evenly in octaves from 40 Hz to 16 kHz (so each octave gets the same room, the way ears hear).
Higher bands get a gentle lift (about +2.5 dB per octave) because music carries far more energy low down.</li>
<li><b>Auto gain.</b> Levels are divided by the loudest recent band, which rises at once and decays with an 8-second
half-life, so quiet and loud songs both fill the screen. The Gentle/Wild slider multiplies on top.</li>
<li><b>Fast up, slow down.</b> Each band jumps up within a frame or two and falls back over about 150 ms; peak marks
hold and fall at a steady rate, like a hi-fi meter.</li>
<li><b>Bass, mids, highs.</b> Averages of 40–150 Hz, 150 Hz–2.2 kHz and above.</li>
<li><b>Hits.</b> Because auto gain keeps levels steady, the punch comes from comparing a fast bass envelope (rising
instantly, falling in ~100 ms) with its one-second average: a kick drum is a sudden jump above that average.</li>
<li><b>Beats.</b> Spectral flux (how much the low bands <i>rose</i> since the last frame) marks onsets. Every half
second, an autocorrelation of the last 6 s of onsets finds the tempo (67–180 bpm) and a comb filter finds where the
beats fall; a beat clock then ticks on the beat, nudged by real hits. Until it locks (a few seconds into a song),
or if the music has no steady pulse, beats come straight from the onsets.</li>
<li><b>Main pitch.</b> The loudness-weighted average band, smoothed over about half a second: it sets colour where a
look has one colour.</li>
<li><b>Colour means pitch.</b> Each look has its own palette, running from its low colour to its high one.</li>
</ul>`;

  // What you see <- what you hear, per clear look.
  const CLEAR = {
    bars: ['A graphic equaliser: the music split by pitch, low notes on the left, high on the right.', [
      ['A bar shooting up on the far left', 'a kick drum or bass note'],
      ['Bars in the middle rising and falling', 'voices, guitars, keys'],
      ['Bars on the far right flickering', 'cymbals, hi-hats, the "s" in singing'],
      ['The white caps hanging, then falling', 'the loudest moment each pitch just had'],
      ['A colour wash rising from the bottom', 'a beat'],
    ]],
    centre: ['The same equaliser folded in half: the bass sits in the middle and pumps; the edges shimmer with the highs.', [
      ['The middle swelling up and down', 'kick drum and bass'],
      ['The bars further out moving', 'voices and instruments'],
      ['The outer edges flickering', 'cymbals and hi-hats'],
    ]],
    ring: ['The equaliser bent into a circle: low notes at the bottom, high notes at the top.', [
      ['Spikes at the bottom of the ring', 'bass'],
      ['Spikes climbing round the sides', 'middle pitches: voices, instruments'],
      ['Spikes near the top', 'the highest sounds'],
      ['The whole ring growing', 'how much bass there is'],
      ['A ring breaking away and drifting outward', 'a loud moment'],
    ]],
    scope: ['The sound wave itself, as an oscilloscope draws it: the line is the actual vibration of the speaker.', [
      ['Big, slow curves', 'bass and low notes'],
      ['Tight, fast wiggles', 'high notes'],
      ['The line jumping hard', 'a loud hit'],
      ['A flat line', 'silence'],
      ['Its colour', 'whether the music is mostly low ({low}) or high ({high}) right now'],
    ]],
    circle: ['The sound wave wrapped into a circle, leaving a spiral of echoes behind it.', [
      ['The circle\'s outline wriggling', 'the sound wave itself'],
      ['The circle growing', 'bass'],
      ['The echoes turning faster', 'busy mid-range: voices, guitars, synths'],
    ]],
    bloom: ['A glowing centre that breathes with the bass and throws a ring for every beat.', [
      ['The centre swelling', 'kick drum and bass'],
      ['A ring flying out to the edge', 'a beat'],
      ['Sparkles around the outside', 'hi-hats and cymbals'],
      ['The centre\'s colour warming or cooling', 'how busy the middle of the music is'],
    ]],
    tunnel: ['Flying down a tunnel: every beat is a bright ring coming at you.', [
      ['A bright ring', 'a beat'],
      ['Flying faster', 'louder music'],
      ['Dim, steady walls', 'the music between beats'],
      ['The rings\' colour', 'whether the music is mostly low ({low}) or high ({high})'],
    ]],
    waterfall: ['A picture of the song so far: each moment is painted at the bottom and scrolls up.', [
      ['Left to right', 'low to high pitch'],
      ['A short bright stripe', 'a drum hit'],
      ['A long line', 'a held note'],
      ['Several lines stacked', 'a chord'],
      ['A dark gap', 'a quiet moment or a break'],
    ]],
    stars: ['Flying through stars, where every star belongs to one pitch.', [
      ['Flying faster', 'louder music'],
      ['Pink stars brightening', 'bass notes'],
      ['Blue stars brightening', 'high notes'],
      ['All the stars flaring', 'a beat'],
    ]],
    hifi: ['A 90s hi-fi display: one column of lights per pitch range, low notes on the left.', [
      ['A column lighting up', 'that pitch range playing'],
      ['Lights reaching yellow, then red', 'that pitch getting loud'],
      ['A single light floating above a column', 'the loudest that pitch just was'],
    ]],
    ridges: ['A mountain range of moments, like the Joy Division album cover: each line is the music an instant ago.', [
      ['The peak in the middle', 'bass'],
      ['Ripples further out', 'higher notes'],
      ['A tall new ridge hiding the ones behind', 'a loud moment'],
      ['Lines marching back into the distance', 'time passing'],
    ]],
    sparks: ['Every note throws up sparks from where it sits on the pitch line along the bottom, like embers off a fire.', [
      ['Sparks rising on the left', 'bass notes'],
      ['Sparks rising on the right', 'high notes, cymbals'],
      ['A big burst', 'a beat'],
      ['Sparks shooting up faster', 'the music suddenly getting louder'],
    ]],
    kaleido: ['A six-fold flower drawn from the spectrum: the further from the centre, the higher the pitch.', [
      ['A fat centre', 'lots of bass'],
      ['Petals widening halfway out', 'voices and instruments'],
      ['Long, spiky tips', 'bright highs: cymbals, hi-hats'],
      ['Turning faster', 'louder music'],
      ['A bloom of echoes outward', 'a beat'],
    ]],
    stereo: ['A goniometer, the meter sound engineers use to see stereo: the left channel against the right.', [
      ['A tall vertical line', 'sound coming equally from both speakers (the voice, the bass)'],
      ['A line leaning left or right', 'an instrument panned to one side'],
      ['Wide, loopy shapes', 'wide stereo: reverb, spread synths, crowd noise'],
      ['A bigger shape', 'louder music'],
    ]],
    cover: ['The album cover of whatever is playing, alive with the song (in the Android app; elsewhere the Glowmix logo stands in).', [
      ['The cover throbbing bigger', 'a kick drum or bass hit'],
      ['A ripple running through it', 'a beat'],
      ['Echoes spreading out and turning', 'the music carrying on; busier mid-range turns them faster'],
    ]],
    liquid: ['A pool of liquid light. The song stirs it and drops ink into it, so it carries a memory of the last few seconds.', [
      ['A splash of ink', 'a beat; its colour is the main pitch at that moment'],
      ['The liquid churning harder', 'bass, especially a sudden hit'],
      ['Fine ripples', 'hi-hats and cymbals'],
      ['The whole pool slowly drawing in', 'louder music'],
    ]],
    aurora: ['Northern lights drawn from the spectrum: each curtain spans the pitches from low (left) to high (right).', [
      ['Curtains reaching higher', 'louder at that pitch'],
      ['The light shimmering', 'hi-hats, cymbals, bright sounds'],
      ['The curtains swaying faster', 'louder, busier music'],
      ['A glow across the sky', 'a beat'],
    ]],
    drive: ['A drive into an 80s sunset. The mountains on the horizon are the spectrum, folded so the bass sits in the middle.', [
      ['Tall peaks in the middle', 'bass'],
      ['Peaks out at the edges', 'high notes and cymbals'],
      ['The road rushing faster', 'louder music, and sudden jumps in loudness'],
      ['The sun pulsing bigger', 'bass hits'],
      ['The road grid flashing', 'a beat'],
    ]],
    lava: ['A lava lamp where each blob belongs to one part of the music.', [
      ['The {low} blobs swelling', 'bass and kick drums'],
      ['The middle-coloured blobs swelling', 'voices and most instruments'],
      ['The {high} blobs swelling', 'hi-hats, cymbals, bright sounds'],
      ['Everything glowing hotter', 'a beat'],
      ['The blobs drifting faster', 'louder music'],
    ]],
  };
  // Rows are written [what you see, what you hear] and shown hear → see (Ari, #visualizer 6980: more intuitive).
  const table = (rows) => '<table class="seehear"><tr><th>You hear</th><th></th><th>You see</th></tr>' +
    rows.map(([see, hear]) => `<tr><td>${esc(hear[0].toUpperCase() + hear.slice(1))}</td><td class="arrow">→</td><td>${esc(see[0].toLowerCase() + see.slice(1))}</td></tr>`).join('') + '</table>';

  function clear(look) {
    // Looks people made: their own "hear → see" tags become the table.
    const own = () => [look.by ? 'Made by ' + look.by + '.' : 'A look made in Glowmix\'s editor.',
      (look.tags || []).filter((t) => t.includes('→')).map((t) => { const [h, v] = t.replace(/^\S+\s/u, '').split('→'); return [v.trim(), h.trim()]; })];
    const [intro, raw] = CLEAR[look.id] || own();
    const w = window.GlowClear.words(look.id), fill = (t) => t.replace('{low}', w[0]).replace('{high}', w[2]);
    const rows = raw.map(([see, hear]) => [fill(see), fill(hear)]);
    return `<p class="lede2">${esc(intro)}</p>${table(rows)}
<p class="hint">Colour means pitch here: ${esc(w[0])} low, ${esc(w[1])} middle, ${esc(w[2])} high.</p>
${details('Under the hood', `<h3>How Glowmix listens</h3>${LISTEN}<h3>The shader (GLSL)</h3>${code(look.frag)}`)}`;
  }

  // ---------- MilkDrop ----------
  const PRIMER = `
<p>The bonus MilkDrop classics are presets made by the MilkDrop community. MilkDrop (Ryan Geiss, 2001, for Winamp) became the most loved visualizer of
its era because anyone could write presets; these are the community's, run in WebGL by Butterchurn.</p>
<ul>
<li><b>Feedback.</b> Every frame starts from the last frame. It is warped (zoomed, rotated, pushed), dimmed by
<code>decay</code>, then new things are drawn on top. Small motions repeated 60 times a second make the trails and
tunnels.</li>
<li><b>Per-frame equations</b> run once a frame and set the motion: <code>zoom</code>, <code>rot</code> (spin),
<code>warp</code> (wobble), <code>dx/dy</code> (drift), <code>cx/cy</code> (centre), colours of the wave and borders.
This is where most presets read the music: <code>bass</code>, <code>mid</code>, <code>treb</code> are the current
levels (1 = average), and <code>bass_att</code> etc. are smoothed versions.</li>
<li><b>Per-vertex equations</b> run for each point of a mesh across the screen, so the warp can differ by place
(<code>x</code>, <code>y</code>, <code>rad</code>, <code>ang</code> are the point's position).</li>
<li><b>Shapes and waves</b> are extra drawn objects with their own equations.</li>
<li><b>Warp and composite shaders</b> (later presets) are GPU programs that sample the old frame and finish the image.</li>
<li><b>q1…q32</b> are variables passed from the per-frame equations to everything else.</li>
</ul>`;
  const BAND_RE = /\b(bass|mid|treb)(_att)?\b/;
  const tidy = (s) => s.replace(/\ba\./g, '').replace(/\bMath\./g, '').replace(/\s+/g, ' ').trim();
  function stmts(c) { return (c || '').split(';').map((s) => s.trim()).filter(Boolean); }
  // Which statements does the music reach (directly or through variables it set)?
  function musical(sources) {
    const all = sources.flatMap(([where, c]) => stmts(c).map((s) => ({ where, s: tidy(s) })));
    const tainted = new Set();
    for (let pass = 0; pass < 4; pass++) for (const st of all) {
      const m = st.s.match(/^([A-Za-z_]\w*)\s*=(?!=)([\s\S]*)$/); if (!m) continue;
      const hit = BAND_RE.test(m[2]) || [...m[2].matchAll(/\b[A-Za-z_]\w*\b/g)].some((v) => tainted.has(v[0]));
      if (hit) { tainted.add(m[1]); st.music = true; }
    }
    return all;
  }
  const BASE = [['decay', 'trail length (1 = forever)'], ['zoom', 'zoom per frame (>1 = in)'], ['rot', 'spin per frame'],
    ['warp', 'wobble amount'], ['wave_mode', 'waveform style (0–7)'], ['echo_zoom', 'echo image zoom'], ['gammaadj', 'brightness boost']];

  function dreamy(name, p, look) {
    const [author, title] = name.includes(' - ') ? [name.slice(0, name.indexOf(' - ')), name.slice(name.indexOf(' - ') + 3)] : ['', name];
    const srcs = [['per frame', p.frame_eqs_str], ['per vertex', p.pixel_eqs_str]];
    (p.shapes || []).forEach((s, i) => { if (s && s.baseVals && s.baseVals.enabled) srcs.push([`shape ${i + 1}`, s.frame_eqs_str]); });
    (p.waves || []).forEach((w, i) => { if (w && w.baseVals && w.baseVals.enabled) { srcs.push([`wave ${i + 1}`, w.frame_eqs_str]); srcs.push([`wave ${i + 1} points`, w.point_eqs_str]); } });
    const all = musical(srcs);
    const mus = all.filter((s) => s.music);
    const shaderMusic = ['warp', 'comp'].filter((k) => typeof p[k] === 'string' && BAND_RE.test(p[k]));
    const bv = p.baseVals || {};
    let h = '';
    // What you see <- what you hear, from the (band, effect) pairs tools/looks/analyze.js traced through the equations.
    const SEE = { zoom: 'The picture zooming in or out', spin: 'The picture turning', wobble: 'The picture wobbling',
      drift: 'The picture sliding sideways or up and down', sway: 'The centre of the motion moving', stretch: 'The picture stretching',
      trails: 'Trails getting longer or shorter', echo: 'The mirrored echo image changing', colour: 'Colours changing',
      waveform: 'The drawn sound wave changing', border: 'The frame round the edge pulsing', shapes: 'The drawn shapes moving or growing',
      ribbons: 'The ribbons and lines moving', glow: 'The whole image brightening or shifting', grid: 'The grid of dots changing' };
    const HEAR = { bass: 'bass: kick drum, bass line', mid: 'the middle: voices, guitars, synths', treb: 'highs: cymbals, hi-hats',
      beat: 'the beat (bass, middle and highs together)' };
    const rows = [];
    for (const [band, eff] of (look && look.r) || []) {
      if (band === 'sound') rows.push(['The line or shape that wriggles', 'the sound wave itself']);
      else if (band !== 'none' && SEE[eff]) rows.push([SEE[eff], HEAR[band] || band]);
    }
    const own = [];
    if (+bv.zoom > 1.005) own.push('slowly zooms in'); else if (+bv.zoom < 0.995) own.push('slowly zooms out');
    if (Math.abs(+bv.rot || 0) > 0.005) own.push('turns');
    if (+bv.warp > 0.5) own.push('wobbles');
    if (+bv.decay >= 0.98) own.push('leaves long trails');
    const still = look && (look.r || []).some(([b]) => b === 'none');
    if (still) h += `<p class="lede2">This one barely listens: it moves on its own clock${own.length ? ` (it ${own.join(', ')})` : ''}, so the music
changes little of what you see. Good for calm moments.</p>`;
    else if (rows.length) h += `<p class="lede2">How it follows the music:</p>` + table(rows) +
      (own.length ? `<p class="hint">Between hits it ${own.join(', ')} on its own.</p>` : '');
    if (mus.length && still) h += '<p class="hint">A few of its equations read the music, but they barely change what you see.</p>';
    h += `<p class="hint">Originally <b>${esc(title.trim())}</b>${author ? ` by <b>${esc(author.replace(/^[_$\s]+/, '').trim())}</b>` : ''}, a MilkDrop preset;
the name above is Glowmix's.</p>`;
    let under = '<h3>The lines that read the music</h3>';
    if (mus.length) under += `<pre class="code">${mus.slice(0, 40).map((s) => `<span class="where">${esc(s.where)}</span>  ${esc(s.s)}`).join('\n')}${mus.length > 40 ? `\n… ${mus.length - 40} more` : ''}</pre>`;
    else under += '<p>None read the music levels directly.</p>';
    if (shaderMusic.length) under += `<p>Its ${shaderMusic.join(' and ')} shader also reads the levels.</p>`;
    under += '<h3>Key settings</h3><table class="kv">' + BASE.filter(([k]) => k in bv).map(([k, d]) =>
      `<tr><td><code>${k}</code></td><td>${esc(+(+bv[k]).toFixed(3))}</td><td>${esc(d)}</td></tr>`).join('') + '</table>';
    const extras = [];
    const ns = (p.shapes || []).filter((s) => s && s.baseVals && s.baseVals.enabled).length, nw = (p.waves || []).filter((w) => w && w.baseVals && w.baseVals.enabled).length;
    if (ns) extras.push(`${ns} custom shape${ns > 1 ? 's' : ''}`); if (nw) extras.push(`${nw} custom wave${nw > 1 ? 's' : ''}`);
    if (p.warp) extras.push('a warp shader'); if (p.comp) extras.push('a composite shader');
    if (extras.length) under += `<p>Uses ${extras.join(', ')}.</p>`;
    under += '<h3>How MilkDrop works</h3>' + PRIMER;
    const codeAll = srcs.filter(([, c]) => c && c.trim()).map(([w, c]) => `// ${w}\n${stmts(c).map(tidy).join(';\n')};`).join('\n\n');
    if (codeAll) under += '<h3>All the equations</h3>' + code(codeAll);
    if (p.warp) under += '<h3>Warp shader</h3>' + code(p.warp);
    if (p.comp) under += '<h3>Composite shader</h3>' + code(p.comp);
    return h + details('Under the hood', under);
  }
  window.GlowExplain = { clear, dreamy, LISTEN };
})();
