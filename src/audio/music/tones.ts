// Held voices (strings, winds, brass, reeds, singers, pads) as data: how the tone is made, the body that colours it, and how its players breathe, bow and drift (rendered by toneRender.ts).

/** [Hz, Q, gain]: a resonance of the body (a violin's plate, a horn's bell, a vowel). */
export type Resonance = readonly [number, number, number];

export interface Tone {
  /**
   * The tone before the body: saw = a bowed string (every harmonic, falling 1/k), odd = a closed pipe (odd harmonics
   * strong), flute = an open pipe (the fundamental and a little second), brass = lips, rich and bright, reed = a double
   * reed (weak at the bottom, thick above), throat = a singer's cords, sine = a rubbed glass or blade.
   */
  source: 'saw' | 'odd' | 'flute' | 'brass' | 'reed' | 'throat' | 'sine';
  /** Extra slope in dB per octave, and how much of it a loud note wins back. */
  tilt: number;
  brighter: number;
  /** Where the bow excites the string: harmonics at multiples of 1/pos fall silent (0 = none). */
  pos?: number;
  body: readonly Resonance[];
  /** The body when played loud, where it changes shape (an opening mouth). */
  open?: readonly Resonance[];
  /** What passes between the resonances (1: all of it; a mouth lets little through). */
  floor?: number;
  /** Above this the body passes little. */
  top: number;
  /** dB of fine unevenness in the body: vibrato moves each harmonic across it, so the tone shimmers as wood does. */
  grain?: number;
  /** How many players, how far apart they tune (cents) and how wide they sit (0 mono .. 1 wide). */
  players: number;
  spread: number;
  width: number;
  /** Vibrato: rate (Hz), depth (cents), and how long after the start it begins (seconds). */
  vibrato: readonly [number, number, number];
  /** Slow wandering of pitch per player (cents). */
  drift: number;
  /** Breath or bow hair: level against the tone, band centre (times the pitch), its Q, and the burst at the start. */
  noise: readonly [number, number, number, number];
  /** Cents the note starts flat and rises from (a brass lip, a singer's scoop), and seconds it takes. */
  scoop?: readonly [number, number];
  /** Seconds the tone takes to open from dull to itself (lips, a slow bow). */
  opens?: number;
  /** Loudness beating: times a second, depth (a trembling bow, a hurdy-gurdy's wheel). */
  tremble?: readonly [number, number];
  /** What sounds along with it: [pitch ratio, level]. Below 1 in the same voice, above 1 as a pure tone (ranks of pipes, strings that ring in sympathy). */
  along?: readonly (readonly [number, number])[];
}

const FIDDLE: readonly Resonance[] = [[280, 3, 1.5], [460, 4, 1.2], [1100, 3, 0.4], [2800, 1.5, 1.8]];
const QUIET = [0, 1, 1, 0] as const;

export const TONES = {
  /** A string section: five players, wide, a slow vibrato that blooms after the bow settles. */
  strings: { source: 'saw', tilt: -1.5, brighter: 2.5, pos: 0.11, body: [[290, 2.5, 1.2], [480, 3, 0.9], [2600, 1.2, 1.1]], top: 6500, grain: 2.5, players: 5, spread: 9, width: 0.85, vibrato: [5.3, 9, 0.22], drift: 4, noise: [0.025, 6, 0.8, 0.18], opens: 0.09 },
  /** The same section shivering: every bow trembling on its own. */
  tremolo: { source: 'saw', tilt: -2, brighter: 3, pos: 0.08, body: [[290, 2.5, 1], [480, 3, 0.8], [3000, 1.2, 1.3]], top: 6500, grain: 2.5, players: 5, spread: 11, width: 0.9, vibrato: [5, 3, 0.2], drift: 5, noise: [0.07, 7, 0.7, 0.2], tremble: [12.5, 0.75] },
  /** A solo fiddle: one bright player, a quicker, wider vibrato and a little rosin on the attack. */
  fiddle: { source: 'saw', tilt: 0, brighter: 2, pos: 0.13, body: FIDDLE, top: 7000, grain: 4, players: 1, spread: 0, width: 0, vibrato: [5.9, 15, 0.16], drift: 4, noise: [0.035, 7, 0.7, 0.35], opens: 0.05 },
  /** Nyckelharpa: a keyed fiddle over a dozen strings nobody bows, ringing on in sympathy. */
  nyckelharpa: { source: 'saw', tilt: -0.5, brighter: 2, pos: 0.15, body: [[230, 3, 1.4], [390, 4, 1.3], [900, 3, 0.7], [2300, 1.6, 1.4]], top: 5500, grain: 4, players: 1, spread: 0, width: 0, vibrato: [5.2, 5, 0.3], drift: 4, noise: [0.045, 6, 0.7, 0.4], opens: 0.06, along: [[1.4985, 0.05], [2.002, 0.09], [2.996, 0.07], [4.005, 0.05], [5.99, 0.025]] },
  /** Cellos and basses together: dark body, a deep air resonance. */
  cello: { source: 'saw', tilt: -2, brighter: 2.5, pos: 0.12, body: [[110, 3, 1.5], [220, 3, 1], [620, 2, 0.6], [1800, 1.5, 0.5]], top: 4500, grain: 3, players: 3, spread: 6, width: 0.4, vibrato: [5, 11, 0.28], drift: 3, noise: [0.02, 5, 0.8, 0.25], opens: 0.1 },
  /** Bowed double bass: a big dark box and a heavy bow. */
  bowedBass: { source: 'saw', tilt: -3, brighter: 3, pos: 0.12, body: [[62, 3, 1.4], [112, 3, 1.5], [235, 3, 1], [700, 2, 0.6], [1500, 1.5, 0.3]], top: 2800, grain: 3.5, players: 2, spread: 7, width: 0, vibrato: [4.6, 6, 0.32], drift: 4, noise: [0.035, 7, 0.7, 0.45], opens: 0.12 },
  /** Viola da gamba: gentle and reedy, gut strings, hardly any vibrato. */
  gamba: { source: 'saw', tilt: -2.5, brighter: 2, pos: 0.17, body: [[185, 3, 1.1], [390, 4, 1.4], [860, 3, 0.9], [1900, 2, 0.6]], top: 4200, grain: 4, players: 1, spread: 0, width: 0, vibrato: [4.9, 6, 0.35], drift: 5, noise: [0.05, 6, 0.8, 0.4], opens: 0.09 },
  /** Hurdy-gurdy: a turning wheel for a bow, two drone strings and a buzz. */
  hurdyGurdy: { source: 'saw', tilt: 0.5, brighter: 1.5, pos: 0.07, body: [[420, 3, 0.8], [980, 2.5, 1.8], [2100, 2.5, 1.6]], top: 5000, grain: 3, players: 1, spread: 0, width: 0, vibrato: [5.5, 4, 0.2], drift: 5, noise: [0.09, 5, 1.4, 0.2], tremble: [3.1, 0.14], along: [[0.5, 0.45], [0.7491, 0.2]] },
  /** A wooden flute: the fundamental, a soft octave, breath around it, a chiff at the start. */
  flute: { source: 'flute', tilt: -1, brighter: 3, body: [[1500, 1, 0.3]], top: 5000, grain: 1.5, players: 1, spread: 0, width: 0, vibrato: [5.1, 10, 0.3], drift: 3, noise: [0.07, 2.2, 1.6, 0.6] },
  /** An ocarina: rounder still, darker, a slow vibrato. */
  ocarina: { source: 'flute', tilt: -5, brighter: 2, body: [], top: 2500, players: 1, spread: 0, width: 0, vibrato: [4.4, 11, 0.35], drift: 4, noise: [0.05, 3, 2, 0.4] },
  /** Low whistle: a long breathy tube that speaks with a cough of air. */
  lowWhistle: { source: 'flute', tilt: -2, brighter: 3, body: [[700, 1.2, 0.5], [2400, 1.5, 0.4]], top: 4200, grain: 1.5, players: 1, spread: 0, width: 0, vibrato: [4.9, 12, 0.36], drift: 5, noise: [0.13, 2, 1.8, 0.9], scoop: [35, 0.04] },
  /** Pan pipes: stopped tubes, a hollow tone behind a lot of wind. */
  panpipe: { source: 'odd', tilt: -7, brighter: 2.5, body: [[1200, 1, 0.3]], top: 3500, players: 1, spread: 0, width: 0, vibrato: [4.5, 9, 0.3], drift: 5, noise: [0.14, 3, 2, 1.2], scoop: [45, 0.03] },
  /** Bone flute: thin and uneven, more breath than tone. */
  boneFlute: { source: 'flute', tilt: 0, brighter: 2, body: [[1900, 2.5, 0.8]], top: 5000, grain: 3, players: 1, spread: 0, width: 0, vibrato: [3.8, 18, 0.36], drift: 12, noise: [0.32, 1.02, 5, 0.9], scoop: [70, 0.05] },
  /** A pair of horns: rich brass, warmer when soft, a little scoop up into the note. */
  horn: { source: 'brass', tilt: -3.5, brighter: 4, body: [[450, 1.5, 1], [1100, 1.8, 0.7]], top: 3200, grain: 1, players: 2, spread: 5, width: 0.3, vibrato: [5, 4, 0.35], drift: 3, noise: [0.01, 4, 1, 0.12], scoop: [25, 0.035], opens: 0.13 },
  /** One trumpet: soft it is nearly a horn, loud it blazes. */
  trumpet: { source: 'brass', tilt: -4, brighter: 5, body: [[1150, 1.6, 1.1], [2500, 2, 1]], top: 6000, grain: 1, players: 1, spread: 0, width: 0, vibrato: [5.4, 9, 0.36], drift: 3, noise: [0.012, 4, 1, 0.2], scoop: [30, 0.025], opens: 0.09 },
  /** Three trombones, broad and slow to open. */
  trombones: { source: 'brass', tilt: -3.5, brighter: 5, body: [[330, 1.5, 0.8], [720, 1.8, 0.9], [1700, 1.6, 0.5]], top: 4500, grain: 1, players: 3, spread: 8, width: 0.55, vibrato: [4.7, 4, 0.36], drift: 4, noise: [0.012, 5, 1, 0.12], scoop: [30, 0.05], opens: 0.17 },
  /** Low brass: warm, wide and slow. */
  tuba: { source: 'brass', tilt: -6, brighter: 4, body: [[190, 1.5, 0.8], [430, 1.8, 0.5]], top: 2200, players: 1, spread: 0, width: 0, vibrato: [4.6, 4, 0.36], drift: 3, noise: [0.02, 4, 1, 0.16], scoop: [30, 0.04], opens: 0.16 },
  /** War horn: a beast's horn blown too hard, not quite in tune with itself. */
  warHorn: { source: 'brass', tilt: -2, brighter: 4, body: [[380, 2, 1.4], [820, 2.5, 1.6], [1500, 2, 0.7]], top: 3500, grain: 2, players: 2, spread: 19, width: 0, vibrato: [5.5, 7, 0.3], drift: 12, noise: [0.05, 5, 1, 0.3], scoop: [120, 0.07], opens: 0.2, tremble: [27, 0.12], along: [[0.5, 0.35]] },
  /** Duduk: a huge soft reed on an apricot-wood pipe; wide slow vibrato and a slide into every note. */
  duduk: { source: 'odd', tilt: -3.5, brighter: 2.5, body: [[430, 2, 1.4], [980, 2.5, 1], [2300, 2, 0.3]], top: 3000, grain: 2.5, players: 1, spread: 0, width: 0, vibrato: [4.4, 24, 0.34], drift: 7, noise: [0.05, 2.5, 1.2, 0.25], scoop: [90, 0.06], opens: 0.13 },
  /** Chalumeau: the clarinet's woody low cousin. */
  chalumeau: { source: 'odd', tilt: -1.5, brighter: 3, body: [[420, 1.4, 0.7], [1500, 1.6, 0.6]], top: 3200, grain: 2, players: 1, spread: 0, width: 0, vibrato: [4.8, 4, 0.34], drift: 3, noise: [0.03, 3, 1.2, 0.22], opens: 0.05 },
  /** Shawm: a loud nasal double reed of fairs and processions. */
  shawm: { source: 'reed', tilt: 0, brighter: 2, body: [[1150, 2.5, 2.2], [2900, 2.5, 1.6]], top: 5500, grain: 2, players: 1, spread: 0, width: 0, vibrato: [5.8, 9, 0.25], drift: 4, noise: [0.03, 5, 1, 0.3], scoop: [35, 0.03] },
  /** Rough little reed pipe: buzzy, a bit wild. */
  reed: { source: 'reed', tilt: 0.5, brighter: 1.5, body: [[720, 3, 1.6], [1700, 3, 2]], top: 4500, grain: 3, players: 1, spread: 0, width: 0, vibrato: [6, 13, 0.15], drift: 9, noise: [0.06, 4, 1, 0.4], scoop: [50, 0.03] },
  /** Bagpipes: a hard steady reed that never takes a breath. */
  pipes: { source: 'reed', tilt: 1.5, brighter: 1, body: [[880, 2, 1.4], [1900, 2.5, 2], [3600, 2.5, 1.2]], top: 6500, grain: 2, players: 2, spread: 5, width: 0, vibrato: [1.1, 2, 0.2], drift: 3, noise: [0.02, 5, 1, 0.1] },
  /** Small church organ: ranks of pipes, a chiff, no swell. */
  organ: { source: 'flute', tilt: 1, brighter: 3, body: [], top: 6000, players: 2, spread: 5, width: 0, vibrato: [0.3, 1, 0.2], drift: 1, noise: [0.025, 3, 1.4, 0.35], along: [[0.5, 0.55], [2, 0.42], [2.997, 0.16], [4, 0.2], [6, 0.07]] },
  /** A choir of eight on each note, spread across the loft; soft it hums a closed "oo", loud it opens to "ah". */
  choir: { source: 'throat', tilt: 0, brighter: 1.5, body: [[340, 5, 7], [760, 7, 2.4], [2600, 9, 1.4]], open: [[760, 6, 7], [1180, 8, 4.5], [2800, 10, 3.4], [3700, 11, 1.6]], floor: 0.22, top: 5000, grain: 2, players: 8, spread: 15, width: 0.85, vibrato: [5, 15, 0.24], drift: 9, noise: [0.035, 3, 0.8, 0.06], scoop: [35, 0.09], opens: 0.12 },
  /** One woman's voice with no words. */
  singer: { source: 'throat', tilt: 0.5, brighter: 1.5, body: [[430, 5, 7], [880, 7, 3], [2750, 9, 2.4]], open: [[800, 5, 7], [1250, 7, 4], [2950, 9, 4], [3900, 11, 2]], floor: 0.2, top: 5500, grain: 2, players: 1, spread: 0, width: 0, vibrato: [5.5, 30, 0.34], drift: 7, noise: [0.04, 3, 0.8, 0.12], scoop: [90, 0.07], opens: 0.1 },
  /** Monks: deep voices in a stone room, on one dark vowel. */
  monks: { source: 'throat', tilt: 0, brighter: 1.5, body: [[310, 5, 6], [640, 7, 2.6], [2350, 9, 0.9]], open: [[430, 5, 6], [820, 7, 3.4], [2400, 9, 1.4]], floor: 0.3, top: 3000, grain: 2, players: 6, spread: 13, width: 0.5, vibrato: [4.5, 7, 0.36], drift: 9, noise: [0.03, 5, 0.8, 0.05], scoop: [45, 0.1] },
  /** Low choir: a hushed crowd, mouths nearly shut. */
  lowChoir: { source: 'throat', tilt: -1.5, brighter: 1.5, body: [[290, 4, 5], [720, 7, 1.6]], open: [[420, 5, 5], [800, 7, 2.6], [2400, 9, 0.6]], floor: 0.3, top: 2600, grain: 2, players: 7, spread: 18, width: 0.8, vibrato: [4.3, 8, 0.3], drift: 12, noise: [0.07, 4, 0.7, 0.03] },
  /** Overtone singer's bare throat, for the patch to whistle through. */
  throats: { source: 'saw', tilt: 0, brighter: 0.5, body: [[250, 3, 1]], top: 7000, grain: 1.5, players: 1, spread: 0, width: 0, vibrato: [4.8, 5, 0.33], drift: 4, noise: [0.02, 6, 1, 0] },
  /** A warm pad: soft hollow tones, many players, wide, no vibrato, only drift. */
  warmPad: { source: 'odd', tilt: -4, brighter: 3.5, body: [[700, 0.7, 0.4]], top: 3000, players: 5, spread: 12, width: 1, vibrato: [0.25, 3, 0.2], drift: 7, noise: QUIET },
  /** Detuned strings under a heavy cloth, beating slowly together. */
  darkPad: { source: 'saw', tilt: -8, brighter: 4.5, body: [[260, 1.2, 0.8]], top: 1600, players: 5, spread: 16, width: 0.8, vibrato: [0.2, 3, 0.2], drift: 6, noise: QUIET },
  /** A dark drone with its fifth and the octave under it. */
  drone: { source: 'saw', tilt: -6, brighter: 4, body: [[190, 1.5, 0.8], [520, 2, 0.6]], top: 1800, grain: 2, players: 3, spread: 13, width: 0.5, vibrato: [0.15, 3, 0.2], drift: 7, noise: [0.02, 6, 0.7, 0], along: [[0.5, 0.6], [0.7495, 0.12], [1.4985, 0.1]] },
  /** Wraith: a bowed blade, or someone singing far down a corridor. */
  wraith: { source: 'flute', tilt: -3, brighter: 4, body: [[620, 4, 1.2], [1450, 5, 1]], top: 4000, grain: 3, players: 1, spread: 0, width: 0, vibrato: [5.2, 32, 0.36], drift: 14, noise: [0.05, 2, 3, 0.05], scoop: [140, 0.14] },
  /** Glass harmonica: wet fingers on turning bowls, two of them never quite agreeing. */
  glass: { source: 'sine', tilt: 0, brighter: 0, body: [], top: 9000, players: 2, spread: 5, width: 0.6, vibrato: [0.3, 2, 0.2], drift: 3, noise: [0.012, 3, 2, 0.02], along: [[2.32, 0.12], [3.01, 0.09], [4.25, 0.04]] },
  /** Singing bowl: a rubbed ring that beats against itself. */
  bowl: { source: 'sine', tilt: 0, brighter: 0, body: [], top: 9000, players: 2, spread: 7, width: 0.5, vibrato: [0.2, 1, 0.2], drift: 1, noise: [0.01, 5, 2, 0.02], along: [[2.71, 0.3], [2.719, 0.2], [5.15, 0.1]] },
  /** Neighbouring notes at once, rubbing together: unease. */
  cluster: { source: 'flute', tilt: -4, brighter: 3, body: [], top: 3000, players: 2, spread: 12, width: 0.7, vibrato: [0.4, 7, 0.2], drift: 12, noise: [0.03, 2, 2, 0], along: [[1.0595, 0.8], [1.122, 0.7]] },
} as const satisfies Record<string, Tone>;

export type ToneId = keyof typeof TONES;

/** Rendered as an onset (long enough for the vibrato to bloom) then a held part that loops with a crossfade (seconds); `brief` is for a machine with no spare core. */
export const RENDER = { onset: 0.62, fade: 0.14, loop: 1.4, brief: 0.45 };
