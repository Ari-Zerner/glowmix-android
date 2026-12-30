// "How it works" pages: for each look, what you hear and what you see, then how Lumisong listens and the shader.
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
    waterfall: ['A picture of the song so far: each moment is painted at the top and pours down.', [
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
      ['A spark launching', 'that pitch suddenly getting louder: a note starting'],
      ['Sparks rising on the left', 'bass notes'],
      ['Sparks rising on the right', 'high notes, cymbals'],
      ['A row of sparks at once', 'a beat: every pitch that\'s sounding fires'],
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
    spirits: ['Glowing figures dancing to the song, leaving smoky afterimages that rise.', [
      ['Every figure swaying and stepping', 'the beat (two beats per sway)'],
      ['Knees bending, the figures dropping into a bounce', 'bass and kick drums'],
      ['Arms rising overhead', 'voices and most instruments getting louder'],
      ['The figures shimmering and their edges rippling', 'hi-hats, cymbals, bright sounds'],
      ['A brighter glow', 'louder music, and a pulse on each beat'],
    ]],
    garden: ['A row of flowers, one for each stretch of pitch, low notes on the left.', [
      ['A flower growing taller and opening wider', 'its pitch getting louder'],
      ['All the flowers swaying together', 'the beat (one sway every two beats)'],
      ['Flower centres flashing', 'a beat'],
      ['Petals turning', 'the music as a whole: louder turns them faster'],
    ]],
    ripples: ['A pond where every note drops a ripple: high notes land high on the screen, low notes low.', [
      ['A new ripple', 'a note starting: a pitch suddenly getting louder, or sounding on a beat'],
      ['A big, bright ripple', 'a strong note'],
      ['Many ripples crossing', 'lots of notes at once: chords, fast runs'],
      ['The colour of a ripple', 'its note\'s pitch'],
    ]],
    harmono: ['The sound wave plotted against itself a split second later, like a pendulum drawing machine.', [
      ['A clean round loop', 'one clear note or a hum'],
      ['Loops inside loops', 'a chord or a few instruments'],
      ['A knotted tangle', 'a rich, busy sound'],
      ['The shape turning', 'the music as a whole: louder turns it faster'],
    ]],
    fireworks: ['A fireworks show where every note launches a shell: high notes burst high in the sky, low notes burst low.', [
      ['A shell going up', 'a note starting: a pitch suddenly getting louder, or sounding on a beat'],
      ['A high burst / a low burst', 'a high note / a low note'],
      ['A wide, bright burst', 'a strong note'],
      ['Lots of fireworks at once', 'chords, fast runs, a big beat'],
      ['The colour of a burst', 'its note\'s pitch'],
    ]],
    constellation: ['A night sky drawn by the notes: each note lights a star, and notes played one after another are joined into constellations.', [
      ['A new star', 'a note starting'],
      ['A big, bright star', 'a strong note'],
      ['Stars high up / low down', 'high notes / low notes'],
      ['Long chains of lines', 'a melody or a run of notes'],
      ['Stars twinkling', 'hi-hats, cymbals, bright sounds'],
    ]],
    waves: ['A night sea in five rows of waves, each row listening to its own part of the sound: bass at the back, highs at the front.', [
      ['The back rows heaving up', 'bass and kick drums'],
      ['The middle rows rising', 'voices and most instruments'],
      ['Quick chop in the front row', 'hi-hats, cymbals, bright sounds'],
      ['White foam along the crests', 'a beat, and louder music'],
    ]],
    ink: ['Coloured ink dropped onto water, one drop per note, slowly drifting and fading.', [
      ['A new blot of ink', 'a note starting'],
      ['A wide, bright blot', 'a strong note'],
      ['Blots high up / low down', 'high notes / low notes'],
      ['The ink swirling faster', 'louder music'],
    ]],
    spiro: ['A spirograph drawn by three spinning gears, each one sized by part of the sound.', [
      ['The big outer loop swelling', 'bass and kick drums'],
      ['The loops along it growing', 'voices and most instruments'],
      ['Tiny curls appearing', 'hi-hats, cymbals, bright sounds'],
      ['The whole pattern spinning faster', 'louder music'],
      ['A flash', 'a beat'],
    ]],
    jelly: ['A glowing jellyfish swimming to the beat, its tentacles drawn from the spectrum.', [
      ['The bell squeezing and stretching', 'the beat'],
      ['A tentacle trailing longer', 'its pitch getting louder (low notes on the left)'],
      ['Tentacles waving faster', 'louder music'],
      ['A brighter bell', 'louder music'],
    ]],
    vinyl: ['A spinning record whose grooves light up with the song: low notes at the rim, high notes near the label.', [
      ['A bright band of grooves', 'that pitch getting louder'],
      ['Light flickering along the grooves', 'the sound wave itself, spinning with the record'],
      ['The record spinning faster', 'louder music'],
      ['The label flashing', 'a beat'],
    ]],
    galaxy: ['A spiral galaxy seen at an angle. Its arms are the spectrum: bass at the core, high notes at the outer edge.', [
      ['A ring of the arms brightening', 'that pitch getting louder'],
      ['A blazing core', 'bass, and a flare on each beat'],
      ['Stars sparkling', 'hi-hats, cymbals, bright sounds'],
      ['The galaxy turning faster', 'louder music'],
    ]],
    storm: ['A night storm where the beat is the lightning.', [
      ['A lightning strike', 'a beat'],
      ['A strike on the left / right', 'the sound low / high at that moment'],
      ['The clouds glowing', 'bass'],
      ['A brighter bolt', 'a harder beat'],
    ]],
    butterfly: ['A butterfly whose wings are painted by the spectrum and beat in time with the song.', [
      ['The wings flapping', 'the beat (one flap every two beats)'],
      ['A band of the wing shining', 'its pitch getting louder (low notes by the body, high notes at the tips)'],
      ['The eyespots growing', 'bass and kick drums'],
      ['Bigger wings', 'louder music'],
    ]],
    campfire: ['A campfire whose flames are the spectrum: bass in the middle of the fire, high notes at its edges.', [
      ['Part of the fire leaping higher', 'that pitch getting louder'],
      ['The whole fire flaring', 'a beat'],
      ['An ember drifting up', 'a note starting'],
      ['Flames flickering faster', 'louder music'],
    ]],
    rain: ['A rainy window at night: blurry city lights behind the glass, raindrops landing on it.', [
      ['A light behind the glass brightening', 'its pitch getting louder (each light has its own pitch)'],
      ['A raindrop landing', 'a note starting (high notes land high, low notes low)'],
      ['A big drop', 'a strong note'],
      ['Drops sliding down', 'time passing since that note'],
    ]],
    pendulum: ['A row of pendulums, one per pitch, each timed to the beat a little faster than its neighbour, so together they make waves and patterns.', [
      ['A pendulum swinging wider', 'its pitch getting louder (low notes on the left)'],
      ['The swinging speeding up or slowing', 'the song\'s tempo'],
      ['All the pendulums lining up again', 'every 16 beats'],
    ]],
    tree: ['A glowing tree that branches again and again; each level of branching listens to a different pitch, from the bass trunk to the treble twigs.', [
      ['The trunk growing taller', 'bass'],
      ['Branches at one level spreading and glowing', 'that pitch getting louder (low near the trunk, high at the tips)'],
      ['The tree swaying', 'the beat (one sway every two beats)'],
    ]],
    dandelion: ['A dandelion clock: its seeds stand for pitches round the head, and each note blows one away on the breeze.', [
      ['A seed blowing away', 'a note starting'],
      ['A seed round the head glowing', 'its pitch sounding (low at the bottom, high at the top)'],
      ['The head puffing up', 'bass and kick drums'],
    ]],
    shape: ['One shape that changes with the sound: the higher the sound, the more sides it has.', [
      ['A triangle or square', 'low sounds: bass, low voices'],
      ['Many sides, nearly round', 'high sounds: bright instruments, cymbals'],
      ['The shape growing', 'bass and kick drums'],
      ['A brighter outline', 'a beat'],
      ['The shape turning faster', 'louder music'],
    ]],
    lanterns: ['Sky lanterns drifting up over a still lake, one released for every note.', [
      ['A new lantern', 'a note starting (low notes left, high notes right)'],
      ['A big lantern rising fast', 'a strong note'],
      ['Lanterns flickering brighter', 'hi-hats, cymbals, bright sounds'],
    ]],
    silk: ['Twenty silk threads, one per pitch, rippling along the screen: low notes on one side, high notes on the other.', [
      ['A thread swinging wider', 'its pitch getting louder'],
      ['Slow, wide ripples', 'low notes'],
      ['Quick, fine ripples', 'high notes'],
      ['All the threads glowing', 'a beat'],
    ]],
    globe: ['A snow globe with a little cottage inside. The music keeps the snow swirling.', [
      ['Snow swirling faster', 'louder music'],
      ['The snow jolted upward, as if shaken', 'bass hits and kick drums'],
      ['The window and the glow changing colour', 'the main pitch of the sound'],
      ['The window flashing', 'a beat'],
    ]],
    mosaic: ['A grid of 64 tiles, one per pitch, read like a page: low notes at the bottom left, high notes at the top right.', [
      ['A tile growing and glowing', 'its pitch getting louder'],
      ['Every other tile turning', 'the beat'],
      ['The bottom rows lit', 'bass and low voices'],
      ['The top rows lit', 'cymbals and bright sounds'],
    ]],
    balls: ['A row of bouncing balls, one per pitch, thrown up by the music and pulled back down.', [
      ['A ball thrown high', 'its pitch getting loud (low notes on the left)'],
      ['A ball falling back', 'that pitch getting quieter'],
      ['A ball squashing on the floor', 'that pitch going quiet'],
    ]],
    planet: ['A ringed planet whose rings are the spectrum: low notes on the inner rings, high notes on the outer ones.', [
      ['A ring shining', 'its pitch getting louder'],
      ['The planet glowing and swelling', 'bass, and a pulse on each beat'],
      ['The planet\'s bands drifting', 'the music as a whole'],
    ]],
    koi: ['A koi pond seen from above, with three fish circling under the lily pads.', [
      ['The inner koi growing', 'bass and kick drums'],
      ['The middle koi growing', 'voices and most instruments'],
      ['The outer koi growing', 'hi-hats, cymbals, bright sounds'],
      ['Tails swishing', 'the beat'],
      ['Ripples spreading', 'notes starting (high notes high, low notes low)'],
    ]],
    heart: ['A glowing heart that beats along with the song, above a line tracing the sound wave.', [
      ['The heart pumping', 'each beat'],
      ['The heart swelling', 'bass and kick drums'],
      ['Its colour', 'the main pitch of the sound'],
      ['The wiggly line', 'the sound wave itself'],
    ]],
    city: ['A night skyline with one building for each stretch of pitch, low notes on the left.', [
      ['More windows lit in a building', 'its pitch getting louder'],
      ['A rooftop glowing', 'that pitch sounding'],
      ['The sky flashing', 'a beat'],
      ['The moon swelling', 'bass'],
    ]],
    chatter: ['Bubbles for the sounds around you: each sound blows one, at the height of its pitch, and it drifts up and fades.', [
      ['A new bubble', 'a sound starting: a word, a laugh, a clink (high sounds high, low sounds low)'],
      ['A bigger bubble', 'a louder sound'],
      ['White fizz', 'hiss and clatter: a crowd, wind, running water'],
      ['A soft glow behind', 'talking'],
    ]],
    chorus: ['Hills at dawn. High sounds fly off as birds; steady hiss becomes mist.', [
      ['A bird taking off', 'a chirp or other high sound (higher ones fly higher)'],
      ['Mist over the hills', 'wind, rain, traffic, any steady hiss'],
      ['A brighter dawn', 'the world getting louder over the last few seconds'],
    ]],
    fireflies: ['A dark field where every sound lights a firefly, which glows, drifts and fades.', [
      ['A firefly lighting up', 'a sound starting (high sounds high, low sounds low)'],
      ['A brighter firefly', 'a louder sound'],
      ['The grass swaying more', 'the room getting louder'],
    ]],
    voicetrail: ['The main pitch drawn as a ribbon that flows left, so you can see the last few seconds of who was talking.', [
      ['The ribbon moving up and down', 'the main pitch: high voices high, low voices low'],
      ['A thick, glowing ribbon', 'talking'],
      ['A hazy band around it', 'hiss and background noise'],
      ['Thin lines underneath', 'music and other steady tones'],
    ]],
    tide: ['The last four minutes of loudness as a tide, oldest on the left, now on the right.', [
      ['The tide rising', 'the room getting louder'],
      ['Warmer, brighter colours', 'talking'],
      ['Cooler colours', 'hiss and roar: a crowd, wind, rain'],
      ['Sparkles at the right edge', 'laughter and sudden noises'],
    ]],
    meadow: ['A garden of the last four minutes: each stretch of talk grows a flower, newest on the right.', [
      ['A taller flower', 'more, and louder, talking at that moment'],
      ['Its colour', 'how high the voices were'],
      ['No flower', 'a quiet stretch'],
      ['The flowers swaying', 'how loud it is now'],
    ]],
    treerings: ['The last four minutes as tree rings: the oldest in the middle, now growing at the edge.', [
      ['A bright ring', 'a loud moment'],
      ['A warmer ring', 'talking'],
      ['A rough, jagged ring', 'hiss and noise'],
      ['The glowing outer edge', 'how loud it is right now'],
    ]],
    weather: ['The last two minutes blowing past as weather, now on the right.', [
      ['Clouds', 'talking (louder → darker, lower clouds)'],
      ['Rain', 'hiss and noise'],
      ['A clear sky with stars and the moon', 'a quiet room'],
      ['Lightning', 'a sudden loud moment'],
    ]],
    // Wild looks: spectacle first, so the tables say what nudges them rather than what draws them.
    hyperwarp: ['A wild one: the sound wave is drawn as a ring, and every frame the last picture is zoomed, turned and rippled, so it streams outward into a warp tunnel.', [
      ['The wobbling ring in the middle', 'the sound wave itself'],
      ['The warp rushing outward faster', 'bass, and kicks most of all'],
      ['The tunnel twisting', 'voices and instruments in the middle range'],
      ['The ripples getting wobblier', 'cymbals and hi-hats'],
      ['A flash in the centre', 'a kick drum'],
    ]],
    julia: ['A wild one: a Julia set, the fractal you get by squaring a number over and over. The music steers the number it adds each time, so the shape keeps melting into new ones.', [
      ['The fractal changing shape', 'the music going on (it changes faster when it is busy and loud)'],
      ['It lunging toward you', 'a kick drum'],
      ['It getting brighter', 'louder music and beats'],
      ['Its edges fraying and splitting', 'the middle range: voices and instruments'],
    ]],
    maze: ['A wild one: the spectrum drawn as a flower, mirrored into a kaleidoscope, and every frame the last picture is folded and pushed outward, so echoes of the flower pour off the screen.', [
      ['Petals poking out', 'loud pitches: low notes near the mirror lines, high notes between them'],
      ['The flower swelling and the echoes rushing out', 'bass'],
      ['A burst in the centre', 'a kick drum'],
      ['The mirrors turning', 'the music going on'],
    ]],
    plasma: ['A wild one: layers of smooth noise bent through each other (domain warping), so it looks like a storm of glowing gas.', [
      ['The storm churning harder', 'bass and kicks'],
      ['Bright filaments crackling', 'cymbals and hi-hats'],
      ['Everything brighter', 'louder music'],
      ['A flash', 'a beat'],
      ['It drifting along', 'the music going on (faster when it is busy)'],
    ]],
    neontunnel: ['A wild one: a tunnel drawn with one trick (depth is 1 divided by the distance from the centre), its walls lit by the spectrum.', [
      ['The floor of the tunnel lighting up', 'bass'],
      ['The sides lighting up', 'the middle range'],
      ['The ceiling lighting up', 'the highest sounds'],
      ['Flying faster', 'louder, busier music'],
      ['The light at the end flaring', 'a kick drum'],
    ]],
    vortex: ['A wild one: spiral arms drawn in log-polar coordinates, so they coil forever into the centre.', [
      ['The arms glowing near the middle', 'bass'],
      ['The arms glowing out at the rim', 'the highest sounds'],
      ['Fatter arms', 'louder music'],
      ['Tighter coils', 'the middle range: voices and instruments'],
      ['A burst in the centre', 'a kick drum'],
    ]],
    inkmelt: ['A wild one: notes drop blots of ink, and every frame the last picture is pushed along a swirling flow, so the blots melt into marbling.', [
      ['A new blot of ink', 'a note starting (high notes high, low notes low; colour = pitch)'],
      ['A bigger blot', 'a stronger note'],
      ['The ink swirling harder', 'bass, and kicks most of all'],
    ]],
    gyroid: ['A wild one: a flight through a gyroid, a curved surface that repeats forever, drawn by ray marching.', [
      ['The walls thickening and closing in', 'bass and kicks'],
      ['Flying faster, brighter walls', 'louder, busier music'],
      ['A band of light running down the walls', 'a beat'],
      ['Glowing veins lighting up nearby', 'bass'],
      ['Glowing veins lighting up far ahead', 'the highest sounds'],
    ]],
    chrome: ['A wild one: a pool of liquid metal; the slope at each point picks which colour it reflects.', [
      ['Rings spreading from the middle', 'bass and kicks'],
      ['Ripples running across it', 'the middle range: voices and instruments'],
      ['Highlights sparkling', 'cymbals and hi-hats'],
      ['Everything brighter', 'louder music'],
    ]],
    prism: ['A wild one: a Voronoi mosaic (every point belongs to its nearest seed), each shard given its own pitch.', [
      ['A shard lighting up', 'its pitch sounding (low pitches {low}, high ones {high})'],
      ['The cracks flaring', 'a kick drum, and a little on every beat'],
      ['The shards drifting faster', 'louder, busier music'],
    ]],
    hyperspace: ['A wild one: star streaks flying out from the centre, each star given its own pitch.', [
      ['A star blazing', 'its pitch sounding'],
      ['Longer streaks', 'louder music'],
      ['A jolt forward', 'a kick drum'],
      ['Flying faster', 'busier music'],
    ]],
    flame: ['A wild one: each frame the last picture is shrunk into three turning copies of itself, so a fractal (an iterated function system) grows out of a glowing seed and keeps reshaping.', [
      ['The first copy growing (tinted {low})', 'bass'],
      ['The second copy growing', 'the middle range: voices and instruments'],
      ['The third copy growing (tinted {high})', 'cymbals and high notes'],
      ['The copies turning', 'the music moving'],
      ['A flash at the heart', 'a kick drum'],
    ]],
    spiral2: ['A wild one: a Möbius flow (w = log((z − A) / (z − B))) bends a plain grid into two spirals, one where tiles are born and one where they vanish.', [
      ['A tile lighting up', 'its pitch sounding'],
      ['The tiles pouring faster', 'louder, busier music'],
      ['The spirals winding tighter', 'the middle range: voices and instruments'],
      ['The seams flaring', 'a kick drum, and a little on every beat'],
    ]],
    lightning: ['A wild one: bolts of lightning from a core, one per pitch, jagged with smooth noise.', [
      ['A bolt flaring and reaching further', 'its pitch sounding: bass bolts at the bottom, highs at the top'],
      ['Wilder crackle', 'louder music'],
      ['The core blazing', 'bass and kicks'],
    ]],
    smoke: ['A wild one: coloured smoke pours off the floor and every frame the last picture drifts up along a swirling flow.', [
      ['A thicker plume', 'a louder note at that pitch (low notes left, high notes right)'],
      ['The smoke swirling harder', 'bass'],
      ['Rising faster', 'louder music'],
      ['A puff all along the floor', 'a kick drum'],
    ]],
    truchet: ['A wild one: Truchet tiles, squares with two quarter-circle arcs that join into a maze; each tile has a pitch.', [
      ['A tile glowing', 'its pitch sounding'],
      ['The maze reshuffling, with a flash', 'every fourth beat'],
      ['Thicker lines', 'louder music'],
      ['Sparks running faster along the arcs', 'busier music'],
    ]],
    moire: ['A wild one: two sets of rings laid over each other; where they line up and where they don\'t makes a moiré pattern.', [
      ['The centres drifting apart, the pattern changing', 'bass and kicks'],
      ['Tighter rings', 'the middle range: voices and instruments'],
      ['A third set of rings joining in', 'cymbals and high notes'],
      ['Rings glowing near the middle', 'bass'],
      ['Rings glowing at the edge', 'the highest sounds'],
    ]],
    droste: ['A wild one: an outer frame drawn from the spectrum, then the picture shrunk and turned every frame, so frames fall inward forever (the Droste effect).', [
      ['The frame lighting up as you go round it', 'pitches sounding: bass at the bottom, highs at the top'],
      ['Frames falling in faster', 'bass and kicks'],
      ['Frames twisting', 'the middle range: voices and instruments'],
    ]],
    opart: ['A wild one: bold stripes, bent by smooth waves and a bulge in the middle, like a 1960s op-art painting.', [
      ['The stripes bulging out of the middle', 'bass and kicks'],
      ['The stripes rippling', 'the middle range: voices and instruments'],
      ['The dark stripes filling with colour, from the bottom of the screen up', 'pitches sounding: bass at the bottom, highs at the top'],
      ['The stripes sliding faster', 'louder, busier music'],
    ]],
    sunburst: ['A wild one: a sun throws one ray per pitch, and every frame the light streams a little further outward.', [
      ['A ray streaming out', 'its pitch sounding: bass at the bottom, highs at the top'],
      ['Longer rays', 'louder music'],
      ['The sun flaring and swelling', 'a kick drum'],
      ['The sun\'s colour', 'the main pitch right now'],
    ]],
    warpgrid: ['A wild one: a neon grid, pulled toward every note that sounds as if each were a weight on a trampoline.', [
      ['A dent in the grid', 'a note starting (high notes high, low notes low; colour = pitch)'],
      ['A deeper dent', 'a stronger note'],
      ['The whole grid wobbling', 'bass'],
      ['Brighter lines', 'louder music'],
    ]],
    crystal: ['A wild one: a tunnel whose walls are smooth noise folded into mirrored facets, so it looks like crystal.', [
      ['Crystal lighting up close by', 'bass'],
      ['Crystal lighting up far ahead', 'the highest sounds'],
      ['Flying faster', 'louder, busier music'],
      ['The edges of the crystal flashing', 'a kick drum'],
    ]],
    circuit: ['A wild one: traces along a grid, with a fixed pattern of which pieces are there, so they join into a circuit; each trace has a pitch.', [
      ['A trace lighting up, pulses racing along it', 'its pitch sounding'],
      ['Faster pulses', 'louder, busier music'],
      ['The pads flashing', 'a kick drum, and a little on every beat'],
    ]],
    hexpulse: ['A wild one: a honeycomb, with a wave rolling out from the middle on every beat.', [
      ['A wave of light rolling outward', 'each beat, stronger with a kick'],
      ['Cells lifting near the middle', 'bass'],
      ['Cells lifting at the edge', 'the highest sounds'],
      ['Everything brighter', 'louder music'],
    ]],
    polyhedra: ['A wild one: a wireframe solid (icosahedron, cube or octahedron) turning in 3D, each edge given its own pitch.', [
      ['An edge lighting up', 'its pitch sounding'],
      ['The solid swelling', 'bass and kicks'],
      ['A ring bursting out of it', 'each beat, brighter with a kick'],
      ['Turning faster', 'louder, busier music'],
    ]],
    ribbons: ['A wild one: six twisting ribbons, one per range of pitch, from bass at one side to highs at the other.', [
      ['A ribbon widening and flaring', 'its range of pitch sounding'],
      ['The ribbons swinging wider', 'louder music'],
      ['A jolt', 'a kick drum'],
      ['Twisting faster', 'busier music'],
    ]],
    halftone: ['A wild one: a grid of dots whose sizes follow waves, like a printed photo come alive.', [
      ['Dots lighting up near the middle', 'bass'],
      ['Dots lighting up at the edge', 'the highest sounds'],
      ['Big waves rolling through', 'bass'],
      ['Bigger dots', 'louder music'],
    ]],
    mercury: ['A wild one: metaballs, blobs whose fields add up so they merge when close, shaded like liquid metal; each blob has a pitch.', [
      ['A blob swelling', 'its pitch sounding'],
      ['All the blobs bulging', 'a kick drum'],
      ['Moving faster', 'louder, busier music'],
      ['Highlights sparkling', 'cymbals and hi-hats'],
    ]],
    snowflake: ['A wild one: six mirrored arms drawn from the spectrum, and every frame the last picture grows outward a little, so it keeps sprouting.', [
      ['The arm glowing near the middle', 'bass'],
      ['The arm glowing at the tips', 'the highest sounds'],
      ['Longer side branches', 'a stronger sound at that point of the arm'],
      ['A ring of crystal', 'a kick drum'],
      ['Growing faster', 'louder music'],
    ]],
    iris: ['A wild one: an eye whose iris fibres are the spectrum, wrapped round the pupil.', [
      ['Fibres glowing round the iris', 'pitches sounding: bass at the bottom, highs at the top'],
      ['The pupil widening', 'bass and kicks'],
      ['The iris flaring', 'a kick drum'],
      ['The rim glowing', 'louder music'],
    ]],
    hypertree: ['A pulse of light riding an endless tree in the hyperbolic plane (the Poincaré disc): every fork splits in three, every branch is the same length, and the camera follows the pulse forever.', [
      ['The pulse reaching the next fork', 'each beat'],
      ['Light running out along every branch', 'the beat landing, stronger with a kick'],
      ['A cell glowing, its rings brighter', 'its pitch sounding: bass at the bottom, highs at the top'],
      ['Rings flowing into the rim', 'the music moving'],
      ['Fine spokes and twinkling forks', 'cymbals and high notes'],
      ['The disc breathing', 'bass'],
    ]],
  };
  // Rows are written [what you see, what you hear] and shown hear → see.
  const table = (rows) => '<table class="seehear"><tr><th>You hear</th><th></th><th>You see</th></tr>' +
    rows.map(([see, hear]) => `<tr><td>${esc(hear[0].toUpperCase() + hear.slice(1))}</td><td class="arrow">→</td><td>${esc(see[0].toLowerCase() + see.slice(1))}</td></tr>`).join('') + '</table>';

  function clear(look) {
    // Looks people made: their own "hear → see" tags become the table.
    const own = () => [look.by ? 'Made by ' + look.by + '.' : 'A look made in Lumisong\'s editor.',
      (look.tags || []).filter((t) => t.includes('→')).map((t) => { const [h, v] = t.replace(/^\S+\s/u, '').split('→'); return [v.trim(), h.trim()]; })];
    const [intro, raw] = CLEAR[look.id] || own();
    const w = window.GlowClear.words(look.id), fill = (t) => t.replace('{low}', w[0]).replace('{high}', w[2]);
    const rows = raw.map(([see, hear]) => [fill(see), fill(hear)]);
    return `<p class="lede2">${esc(intro)}</p>${table(rows)}
<p class="hint">Colour means pitch here: ${esc(w[0])} low, ${esc(w[1])} middle, ${esc(w[2])} high.</p>
${details('Under the hood', `<h3>How Lumisong listens</h3>${LISTEN}<h3>The shader (GLSL)</h3>${code(look.frag)}`)}`;
  }

  window.GlowExplain = { clear, LISTEN };
})();
