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
<li><b>Beats.</b> Spectral flux: how much the low bands <i>rose</i> since the last frame. A beat fires when that jump
beats its running average by 1.6 standard deviations, at most once every 260 ms.</li>
<li><b>Main pitch.</b> The loudness-weighted average band, smoothed over about half a second: it sets colour where a
look has one colour.</li>
<li><b>Colour means pitch.</b> Pink is low, purple middle, blue high, in every clear look.</li>
</ul>`;

  const CLEAR = {
    bars: `<p>The classic graphic equaliser. The 64 bands are read across 48 bars, low notes on the left. A bar's height is
that band's level; the white cap is its peak, which hangs and then falls. The faint reflection is the same bar at
30% height. A beat washes a little colour up from the bottom. Each frame keeps half of the last one, which softens
the motion without smearing it.</p>`,
    centre: `<p>The spectrum folded in half: bass in the middle, highs out at both edges, each bar growing up and down from
the centre line. Folding puts the most active part of most music (the kick and bass) front and centre, so the
middle pumps with the rhythm while the edges shimmer with cymbals and voices.</p>`,
    ring: `<p>The spectrum bent into a circle: the angle from the bottom is pitch (bass at the bottom, highs at the top,
mirrored left and right). The ring's radius swells with the bass level and kicks out on beats. Each frame the
previous picture is scaled up by 1.6% and dimmed to 86%, so loud moments leave rings drifting outward.</p>`,
    scope: `<p>An oscilloscope: the raw sound wave, drawn left to right across the screen (the newest ~21 ms of audio, at
256 points). Low notes are slow, wide waves; high notes are tight wiggles; a loud kick bends the whole line. Line
thickness is measured at right angles to the curve, so steep parts don't thin out. Old frames drift away from the
centre and fade, leaving a glowing wake.</p>`,
    circle: `<p>The sound wave wrapped around a circle (mirrored so the ends meet). The circle's size follows the bass, the
wave's height follows loudness, and each frame the old picture is rotated a little (faster when the mids are busy)
and scaled outward, so the circle leaves a spiral of echoes.</p>`,
    bloom: `<p>The centre disc's radius is the bass level, so you can see every kick and bass note as a swell. On a beat a
thin ring is drawn at the disc's edge; the feedback (the old frame scaled up 3.8% each frame) carries it outward,
so each beat becomes a ring flying off. Random sparkles, more of them the louder the highs, cover the outer area.</p>`,
    tunnel: `<p>A small square is redrawn at the centre every frame with brightness from loudness, much brighter on a
beat. The previous frame is scaled up by 1.2% to 5% (faster when louder), so every square streams outward:
a tunnel whose bright rings are the beats and whose speed is the volume.</p>`,
    waterfall: `<p>A spectrogram. Each frame the newest spectrum is painted as a thin line at the bottom (pitch left to right,
brightness = level) and everything above moves up two pixels. The screen becomes a picture of the last several
seconds of the song: drums are vertical stripes, sustained notes horizontal lines, a chord a stack of them.</p>`,
    stars: `<p>Five layers of stars on a grid, each layer zooming toward you and recycled when it passes. How fast you travel
is the overall loudness plus a push on beats. Each star is assigned a random pitch band and glows (and grows) with
that band's level, in that band's colour, so a hi-hat lights up the blue stars and a bass line the pink ones.</p>`,
    hifi: `<p>A 90s hi-fi spectrum display: 16 columns (low to high), each with 18 LED segments. The lit height is the
band's level, segments go green, then yellow (60%), then red (83%), and the peak segment stays lit as it falls.
This look breaks the colour = pitch rule on purpose: here colour means loudness, as on the real thing.</p>`,
    ridges: `<p>Stacked ridge lines, like the cover of Joy Division's <i>Unknown Pleasures</i> (itself a plot of a pulsar).
Every sixth frame the current spectrum is drawn as a line, bass in the middle and highs fading toward the edges,
and the whole picture scrolls up. The area under the newest line is painted black, so fresh peaks hide the older
lines behind them, which is what gives the depth.</p>`,
  };

  function clear(look) {
    return `<p class="tagline">${look.tags.map(esc).join(' · ')}</p>${CLEAR[look.id] || ''}
<h3>How Glowmix listens</h3>${LISTEN}
${details('The shader (GLSL)', code(look.frag))}`;
  }

  // ---------- MilkDrop ----------
  const PRIMER = `
<p>The Dreamy looks are MilkDrop presets. MilkDrop (Ryan Geiss, 2001, for Winamp) became the most loved visualizer of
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
    if (look && look.tags.length) h += `<p class="tagline">${look.tags.map(esc).join(' · ')}</p>`;
    h += `<p>Originally <b>${esc(title.trim())}</b>${author ? ` by <b>${esc(author.replace(/^[_$\s]+/, '').trim())}</b>` : ''}.
The name above is Glowmix's, picked from how it looks; the tags come from reading its equations.</p>`;
    h += '<h3>What the music drives</h3>';
    const still = look && look.tags.some((t) => t.startsWith('🌊'));
    if (mus.length && still) h += `<p>Some lines below read the music, but Glowmix couldn't trace them to anything you'd see
move (they feed values the preset may barely use), which is why its tag says it moves by itself.</p>`;
    if (mus.length) h += `<p>These lines read the music (directly, or through a variable that does):</p>` +
      `<pre class="code">${mus.slice(0, 40).map((s) => `<span class="where">${esc(s.where)}</span>  ${esc(s.s)}`).join('\n')}${mus.length > 40 ? `\n… ${mus.length - 40} more` : ''}</pre>`;
    else h += '<p>No equation reads the music levels directly.</p>';
    if (shaderMusic.length) h += `<p>Its ${shaderMusic.join(' and ')} shader also reads the levels.</p>`;
    if (!mus.length && !shaderMusic.length) h += (bv.wave_a > 0.05 || (p.waves || []).some((w) => w && w.baseVals && w.baseVals.enabled))
      ? '<p>It still draws the sound wave itself, so that part moves with the music.</p>'
      : '<p>So it mostly moves by itself, on its own clock.</p>';
    h += '<h3>Key settings</h3><table class="kv">' + BASE.filter(([k]) => k in bv).map(([k, d]) =>
      `<tr><td><code>${k}</code></td><td>${esc(+(+bv[k]).toFixed(3))}</td><td>${esc(d)}</td></tr>`).join('') + '</table>';
    const extras = [];
    const ns = (p.shapes || []).filter((s) => s && s.baseVals && s.baseVals.enabled).length, nw = (p.waves || []).filter((w) => w && w.baseVals && w.baseVals.enabled).length;
    if (ns) extras.push(`${ns} custom shape${ns > 1 ? 's' : ''}`); if (nw) extras.push(`${nw} custom wave${nw > 1 ? 's' : ''}`);
    if (p.warp) extras.push('a warp shader'); if (p.comp) extras.push('a composite shader');
    if (extras.length) h += `<p>Uses ${extras.join(', ')}.</p>`;
    h += '<h3>How MilkDrop works</h3>' + PRIMER;
    const codeAll = srcs.filter(([, c]) => c && c.trim()).map(([w, c]) => `// ${w}\n${stmts(c).map(tidy).join(';\n')};`).join('\n\n');
    if (codeAll) h += details('All the equations', code(codeAll));
    if (p.warp) h += details('Warp shader', code(p.warp));
    if (p.comp) h += details('Composite shader', code(p.comp));
    return h;
  }
  window.GlowExplain = { clear, dreamy, LISTEN };
})();
