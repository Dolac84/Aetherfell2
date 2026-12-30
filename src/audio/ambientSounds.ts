// Ambient one-shots as data: birds, owls, frogs, drips, rumbles… each says where it belongs (under open sky or deep below).

/** One voice of a sound: a tone (wave) or a noise burst (noise filter), repeated `count` times. */
export interface AmbientPart {
  wave?: OscillatorType;
  noise?: BiquadFilterType;
  /** Hz range, picked once per playing. */
  freq: readonly [number, number];
  dur: number;
  level: number;
  /** Repeats and the seconds between them (plus a little jitter). */
  count?: readonly [number, number];
  gap?: number;
  /** Each repeat's pitch is the last one's times this. */
  drift?: number;
  /** Seconds after the sound starts. */
  at?: number;
  /** Tone: glide in from freq·from over `glide` s; slide to freq·to over the note. Noise: sweep to freq·to. */
  from?: number;
  glide?: number;
  to?: number;
  vibrato?: number;
  vibratoRate?: number;
  tremolo?: number;
  tremoloRate?: number;
  /** Tone: a resonant body (Hz, Q). Noise: Q of the filter. */
  band?: number;
  q?: number;
  attack?: number;
  hold?: number;
}

/** What around you a sound goes by, 0..1 each. `cold`: 0.5 is freezing; `sand`: dry sand, no beach; `high`: mountain country; `built`: roofs about; `folk`: people out talking. */
export type AmbientNeed = 'trees' | 'grass' | 'water' | 'fire' | 'wind' | 'dry' | 'bare' | 'cold' | 'sand' | 'high' | 'built' | 'folk';

export interface AmbientSound {
  /** 'sky' plays only in a realm with open sky (the surface); 'deep' only in a realm without one (below). */
  where: 'sky' | 'deep';
  time?: 'day' | 'night';
  /** At least this much of each. */
  needs?: Partial<Record<AmbientNeed, number>>;
  /** No more than this much of each. */
  below?: Partial<Record<AmbientNeed, number>>;
  /** Only in these districts of a city (content/districts.ts). */
  wards?: readonly string[];
  /** Seconds between playings when its needs are just met (more of what it needs = more often). */
  every: readonly [number, number];
  /** Distance range in metres (sets loudness and stereo). */
  far: readonly [number, number];
  parts: readonly AmbientPart[];
}

export const AMBIENT_SOUNDS: Readonly<Record<string, AmbientSound>> = {
  // --- Under open sky --------------------------------------------------------------------------
  trill: { where: 'sky', time: 'day', needs: { trees: 0.05, dry: 0.7 }, below: { cold: 0.45 }, every: [3, 12], far: [6, 30], parts: [{ wave: 'sine', freq: [2600, 4200], dur: 0.06, level: 0.03, count: [3, 6], gap: 0.1, drift: 0.96, from: 1.4, glide: 0.04 }, { wave: 'sine', freq: [3000, 4500], dur: 0.025, level: 0.02, count: [4, 9], gap: 0.05, from: 1.25, glide: 0.02, at: 0.6 }] },
  whistle: { where: 'sky', time: 'day', needs: { trees: 0.05, dry: 0.7 }, below: { cold: 0.45 }, every: [5, 16], far: [8, 30], parts: [{ wave: 'sine', freq: [1800, 2900], dur: 0.35, level: 0.025, from: 1.4, glide: 0.3, vibrato: 0.06, vibratoRate: 30 }] },
  chatter: { where: 'sky', time: 'day', needs: { trees: 0.1, dry: 0.7 }, below: { cold: 0.5 }, every: [6, 18], far: [6, 25], parts: [{ wave: 'sine', freq: [2400, 3600], dur: 0.04, level: 0.022, count: [4, 8], gap: 0.075, drift: 1.03, from: 0.7, glide: 0.03 }] },
  crow: { where: 'sky', time: 'day', needs: { dry: 0.5 }, below: { sand: 0.3, cold: 0.5 }, every: [25, 70], far: [20, 60], parts: [{ wave: 'sawtooth', freq: [520, 680], dur: 0.22, level: 0.03, count: [2, 4], gap: 0.4, to: 0.8, band: 1300, q: 3, tremolo: 0.4, tremoloRate: 40 }] },
  woodpecker: { where: 'sky', time: 'day', needs: { trees: 0.3 }, every: [30, 80], far: [12, 35], parts: [{ noise: 'bandpass', freq: [1200, 1800], dur: 0.02, level: 0.2, count: [8, 14], gap: 0.055, q: 4 }] },
  gull: { where: 'sky', time: 'day', needs: { water: 0.2 }, every: [10, 30], far: [20, 60], parts: [{ wave: 'triangle', freq: [1200, 1600], dur: 0.35, level: 0.045, count: [1, 4], gap: 0.45, from: 0.8, glide: 0.06, to: 0.7, band: 2000, q: 4, attack: 0.03, vibrato: 0.02, vibratoRate: 18 }] },
  buzz: { where: 'sky', time: 'day', needs: { trees: 0.15, dry: 0.9 }, below: { cold: 0.45 }, every: [15, 40], far: [2, 6], parts: [{ wave: 'sawtooth', freq: [180, 260], dur: 1.4, level: 0.022, band: 620, q: 5, tremolo: 0.45, tremoloRate: 24, vibrato: 0.04, vibratoRate: 3, hold: 0.6 }] },
  crickets: { where: 'sky', time: 'night', needs: { dry: 0.8 }, below: { cold: 0.45, sand: 0.5 }, every: [0.3, 1.2], far: [4, 18], parts: [{ wave: 'sine', freq: [4200, 5200], dur: 0.03, level: 0.018, count: [3, 4], gap: 0.045, attack: 0.004, tremolo: 0.6, tremoloRate: 180 }] },
  owl: { where: 'sky', time: 'night', needs: { trees: 0.1 }, every: [20, 60], far: [15, 45], parts: [{ wave: 'sawtooth', freq: [330, 420], dur: 0.35, level: 0.045, band: 640, q: 1, count: [2, 4], gap: 0.55, from: 1.06, glide: 0.08, to: 0.84, drift: 0.97, attack: 0.05, hold: 0.5 }, { noise: 'bandpass', freq: [420, 700], dur: 0.35, level: 0.16, count: [2, 4], gap: 0.55, q: 3, attack: 0.07, hold: 0.4 }] },
  frogs: { where: 'sky', time: 'night', needs: { water: 0.1 }, below: { cold: 0.45 }, every: [2, 7], far: [6, 25], parts: [{ wave: 'sawtooth', freq: [110, 180], dur: 0.18, level: 0.06, count: [2, 5], gap: 0.22, band: 600, q: 4, tremolo: 0.8, tremoloRate: 28 }] },
  nightjar: { where: 'sky', time: 'night', needs: { bare: 0.4, dry: 0.8 }, below: { cold: 0.4, sand: 0.5 }, every: [25, 70], far: [20, 50], parts: [{ wave: 'sawtooth', freq: [700, 900], dur: 1.8, level: 0.01, band: 1500, q: 4, tremolo: 0.95, tremoloRate: 32, vibrato: 0.03, vibratoRate: 0.7, attack: 0.15, hold: 0.7 }] },
  creak: { where: 'sky', needs: { trees: 0.2, wind: 0.35 }, every: [8, 25], far: [4, 20], parts: [{ wave: 'sawtooth', freq: [70, 110], dur: 0.9, level: 0.045, band: 700, q: 8, to: 1.3, tremolo: 0.9, tremoloRate: 22 }] },
  rustle: { where: 'sky', needs: { trees: 0.15, wind: 0.2 }, below: { cold: 0.5 }, every: [4, 14], far: [3, 15], parts: [{ noise: 'highpass', freq: [2500, 4000], dur: 0.6, level: 0.03, attack: 0.2, hold: 0.3, q: 0.7 }] },
  /** Wind combing standing grass: a long dry breath near your knees. */
  grassSigh: { where: 'sky', needs: { grass: 0.12, wind: 0.12 }, every: [2, 7], far: [2, 8], parts: [{ noise: 'bandpass', freq: [2600, 3900], dur: 1.3, level: 0.035, attack: 0.5, hold: 0.3, to: 0.7, q: 0.5 }, { noise: 'highpass', freq: [4200, 5600], dur: 0.8, level: 0.012, attack: 0.3, hold: 0.2, q: 0.6, at: 0.3 }] },
  lap: { where: 'sky', needs: { water: 0.25 }, below: { cold: 0.6 }, every: [3, 9], far: [3, 12], parts: [{ noise: 'lowpass', freq: [700, 1100], dur: 0.4, level: 0.075, count: [1, 3], gap: 0.5, to: 0.6, attack: 0.08 }, { wave: 'sine', freq: [420, 760], dur: 0.06, level: 0.02, count: [0, 3], gap: 0.17, to: 1.7, attack: 0.004, at: 0.15 }] },
  // Cold: hardly a bird, wood tightening, dry snow running before the wind.
  loneCrow: { where: 'sky', time: 'day', needs: { cold: 0.5, dry: 0.3 }, below: { sand: 0.3 }, every: [45, 120], far: [35, 75], parts: [{ wave: 'sawtooth', freq: [480, 600], dur: 0.3, level: 0.032, count: [1, 2], gap: 0.6, to: 0.76, band: 1200, q: 3, tremolo: 0.4, tremoloRate: 36 }] },
  snowHiss: { where: 'sky', needs: { cold: 0.55, wind: 0.3, bare: 0.4 }, every: [5, 16], far: [3, 14], parts: [{ noise: 'bandpass', freq: [4200, 6500], dur: 2.2, level: 0.035, q: 1.2, to: 0.7, attack: 0.9, hold: 0.3 }] },
  boughCrack: { where: 'sky', needs: { cold: 0.6, trees: 0.12 }, every: [18, 60], far: [8, 35], parts: [{ noise: 'bandpass', freq: [900, 1500], dur: 0.03, level: 0.16, q: 3, attack: 0.001 }, { wave: 'sawtooth', freq: [90, 140], dur: 0.7, level: 0.03, band: 800, q: 8, to: 0.8, tremolo: 0.9, tremoloRate: 17, at: 0.05 }] },
  snowSlump: { where: 'sky', needs: { cold: 0.45, trees: 0.12 }, every: [25, 80], far: [5, 22], parts: [{ noise: 'lowpass', freq: [900, 1400], dur: 0.5, level: 0.06, to: 0.4, attack: 0.12, q: 0.7 }, { noise: 'lowpass', freq: [160, 260], dur: 0.2, level: 0.12, at: 0.45, attack: 0.01 }] },
  // Sand: nothing at all by day but the wind; insects ring at night, and the dunes hiss.
  sandHiss: { where: 'sky', needs: { sand: 0.4, wind: 0.2 }, every: [5, 15], far: [3, 16], parts: [{ noise: 'highpass', freq: [3500, 5500], dur: 2.8, level: 0.022, q: 0.7, to: 0.75, attack: 1.1, hold: 0.3 }] },
  sandInsects: { where: 'sky', time: 'night', needs: { sand: 0.4, dry: 0.7 }, below: { cold: 0.6 }, every: [2, 7], far: [6, 24], parts: [{ wave: 'sine', freq: [5600, 6300], dur: 1.6, level: 0.006, tremolo: 0.9, tremoloRate: 46, attack: 0.3, hold: 0.6 }, { wave: 'sine', freq: [6700, 7600], dur: 1.4, level: 0.005, tremolo: 0.9, tremoloRate: 39, attack: 0.25, hold: 0.6, at: 0.1 }, { noise: 'highpass', freq: [5200, 6000], dur: 1.5, level: 0.012, attack: 0.3, hold: 0.6 }] },
  // Heights: the wind finds edges to sing on, and loose stone lets go.
  ridgeWind: { where: 'sky', needs: { high: 0.4, wind: 0.25 }, every: [8, 26], far: [15, 50], parts: [{ noise: 'bandpass', freq: [420, 760], dur: 3.6, level: 0.26, q: 7, to: 1.25, attack: 1.3, hold: 0.35 }] },
  scree: { where: 'sky', needs: { high: 0.4, bare: 0.6 }, every: [50, 140], far: [20, 60], parts: [{ noise: 'bandpass', freq: [1300, 2200], dur: 0.04, level: 0.09, count: [4, 10], gap: 0.12, drift: 0.94, q: 2 }] },
  // A street at night, once the talk has died: timbers give up the day's warmth.
  settle: { where: 'sky', time: 'night', needs: { built: 0.25 }, below: { folk: 0.3 }, every: [14, 45], far: [5, 20], parts: [{ noise: 'bandpass', freq: [500, 900], dur: 0.05, level: 0.3, count: [1, 3], gap: 0.35, q: 5, attack: 0.001 }] },
  // The districts of a city, each by ear: iron and saws, crates and carts, hawkers, drill, bells and prayer, coughing alleys, clipped hedges.
  anvils: { where: 'sky', time: 'day', wards: ['craft quarter', 'workshops', 'garrison'], every: [2.5, 8], far: [10, 38], parts: [{ wave: 'triangle', freq: [1150, 1500], dur: 0.32, level: 0.05, count: [3, 7], gap: 0.46, band: 2600, q: 6, attack: 0.001 }, { noise: 'bandpass', freq: [2600, 3600], dur: 0.03, level: 0.09, count: [3, 7], gap: 0.46, q: 3, attack: 0.001 }] },
  sawing: { where: 'sky', time: 'day', wards: ['craft quarter', 'workshops'], every: [4, 12], far: [8, 28], parts: [{ noise: 'bandpass', freq: [1500, 2100], dur: 0.3, level: 0.06, count: [4, 9], gap: 0.42, q: 1.6, to: 1.35, attack: 0.06, hold: 0.4 }] },
  planing: { where: 'sky', time: 'day', wards: ['craft quarter'], every: [9, 24], far: [8, 24], parts: [{ noise: 'highpass', freq: [2200, 3000], dur: 0.55, level: 0.03, count: [2, 5], gap: 0.8, q: 0.7, to: 1.3, attack: 0.1, hold: 0.4 }] },
  bellows: { where: 'sky', time: 'day', wards: ['workshops'], every: [5, 14], far: [6, 22], parts: [{ noise: 'lowpass', freq: [420, 640], dur: 0.9, level: 0.12, count: [2, 5], gap: 1.25, to: 1.5, attack: 0.3, hold: 0.3 }] },
  hawker: { where: 'sky', time: 'day', wards: ['market', 'bazaar'], needs: { folk: 0.05 }, every: [4, 13], far: [12, 40], parts: [{ wave: 'sawtooth', freq: [230, 340], dur: 0.34, level: 0.045, count: [2, 3], gap: 0.4, drift: 1.12, from: 0.85, glide: 0.08, band: 900, q: 3, attack: 0.03, hold: 0.5, vibrato: 0.015, vibratoRate: 6 }, { wave: 'sawtooth', freq: [330, 420], dur: 0.7, level: 0.05, at: 1.1, to: 0.72, band: 1150, q: 3, attack: 0.04, hold: 0.4, vibrato: 0.02, vibratoRate: 6 }] },
  scales: { where: 'sky', time: 'day', wards: ['market', 'bazaar', 'trade quarter'], every: [5, 16], far: [5, 18], parts: [{ wave: 'triangle', freq: [3100, 4300], dur: 0.12, level: 0.02, count: [3, 7], gap: 0.07, band: 4200, q: 5, attack: 0.001 }] },
  tambour: { where: 'sky', time: 'day', wards: ['bazaar'], every: [12, 34], far: [20, 50], parts: [{ noise: 'bandpass', freq: [420, 560], dur: 0.09, level: 0.14, count: [6, 14], gap: 0.27, q: 2.4, attack: 0.002 }, { noise: 'highpass', freq: [5200, 7000], dur: 0.07, level: 0.02, count: [6, 14], gap: 0.27, at: 0.135 }] },
  crates: { where: 'sky', time: 'day', wards: ['trade quarter', 'bazaar', 'garrison'], every: [5, 15], far: [6, 26], parts: [{ noise: 'bandpass', freq: [260, 420], dur: 0.12, level: 0.2, count: [1, 3], gap: 0.8, q: 1.8, attack: 0.002 }, { noise: 'bandpass', freq: [700, 1000], dur: 0.5, level: 0.05, q: 2, at: 0.15, attack: 0.1, to: 0.8 }] },
  cartwheels: { where: 'sky', time: 'day', wards: ['trade quarter', 'market', 'farmland'], every: [10, 30], far: [14, 45], parts: [{ noise: 'lowpass', freq: [240, 340], dur: 3.4, level: 0.09, attack: 0.8, hold: 0.4 }, { noise: 'bandpass', freq: [900, 1300], dur: 0.03, level: 0.07, count: [6, 12], gap: 0.31, q: 3 }, { wave: 'sawtooth', freq: [340, 460], dur: 0.35, level: 0.012, count: [2, 4], gap: 0.85, from: 0.9, glide: 0.2, band: 1500, q: 6 }] },
  drill: { where: 'sky', time: 'day', wards: ['garrison'], every: [9, 24], far: [18, 50], parts: [{ wave: 'sawtooth', freq: [170, 230], dur: 0.3, level: 0.06, count: [2, 2], gap: 0.62, drift: 1.25, band: 760, q: 3, attack: 0.02, hold: 0.5 }, { noise: 'lowpass', freq: [300, 420], dur: 0.09, level: 0.2, count: [6, 12], gap: 0.52, at: 1.5, attack: 0.004 }] },
  tattoo: { where: 'sky', wards: ['garrison'], every: [30, 80], far: [25, 60], parts: [{ noise: 'bandpass', freq: [240, 300], dur: 0.12, level: 0.2, count: [8, 14], gap: 0.24, q: 2, attack: 0.002 }, { noise: 'highpass', freq: [1900, 2500], dur: 0.05, level: 0.03, count: [8, 14], gap: 0.24, attack: 0.002 }] },
  chapelBell: { where: 'sky', wards: ['cloister'], every: [18, 46], far: [20, 45], parts: [{ wave: 'sine', freq: [264, 270], dur: 3.4, level: 0.034, count: [3, 3], gap: 2.6, attack: 0.002 }, { wave: 'sine', freq: [526, 538], dur: 3.2, level: 0.042, count: [3, 3], gap: 2.6, attack: 0.002 }, { wave: 'sine', freq: [630, 642], dur: 2.8, level: 0.034, count: [3, 3], gap: 2.6, attack: 0.002 }, { wave: 'sine', freq: [1250, 1284], dur: 2.2, level: 0.026, count: [3, 3], gap: 2.6, attack: 0.002 }, { wave: 'sine', freq: [2110, 2150], dur: 1.2, level: 0.014, count: [3, 3], gap: 2.6, attack: 0.002 }] },
  plainsong: { where: 'sky', wards: ['cloister'], every: [14, 34], far: [14, 34], parts: [{ wave: 'sawtooth', freq: [146, 148], dur: 2.6, level: 0.045, count: [2, 3], gap: 2.7, drift: 1.122, band: 520, q: 4, attack: 0.5, hold: 0.5, vibrato: 0.006, vibratoRate: 4.5 }, { wave: 'sawtooth', freq: [219, 222], dur: 2.6, level: 0.03, count: [2, 3], gap: 2.7, drift: 1.122, band: 640, q: 4, attack: 0.6, hold: 0.5, vibrato: 0.006, vibratoRate: 5 }] },
  fountain: { where: 'sky', wards: ['estates', 'merchant homes'], every: [2, 5], far: [8, 22], parts: [{ noise: 'highpass', freq: [2400, 3200], dur: 3.2, level: 0.016, attack: 1, hold: 0.5 }, { wave: 'sine', freq: [900, 1700], dur: 0.05, level: 0.012, count: [6, 14], gap: 0.17, to: 1.5, attack: 0.004 }] },
  shears: { where: 'sky', time: 'day', wards: ['estates'], every: [9, 26], far: [8, 24], parts: [{ noise: 'highpass', freq: [3600, 4800], dur: 0.05, level: 0.05, count: [4, 9], gap: 0.38, q: 2, attack: 0.002 }] },
  peacock: { where: 'sky', time: 'day', wards: ['estates'], every: [35, 90], far: [25, 60], parts: [{ wave: 'sawtooth', freq: [620, 700], dur: 0.6, level: 0.05, count: [1, 3], gap: 0.9, from: 0.6, glide: 0.18, to: 0.7, band: 1300, q: 4, attack: 0.04, hold: 0.3 }] },
  shutters: { where: 'sky', wards: ['residential', 'merchant homes', 'tenements'], every: [10, 32], far: [8, 28], parts: [{ noise: 'bandpass', freq: [420, 640], dur: 0.05, level: 0.18, count: [1, 2], gap: 0.22, q: 2.5, attack: 0.002 }, { wave: 'sawtooth', freq: [420, 560], dur: 0.35, level: 0.01, from: 0.8, glide: 0.2, band: 1700, q: 7, at: 0.4 }] },
  sweeping: { where: 'sky', time: 'day', wards: ['residential', 'merchant homes', 'cloister'], every: [6, 18], far: [6, 20], parts: [{ noise: 'highpass', freq: [2600, 3400], dur: 0.32, level: 0.028, count: [3, 8], gap: 0.62, attack: 0.09, hold: 0.2 }] },
  coughing: { where: 'sky', wards: ['tenements', 'shanties', 'outskirts'], every: [6, 20], far: [6, 26], parts: [{ noise: 'bandpass', freq: [480, 760], dur: 0.13, level: 0.17, count: [2, 5], gap: 0.27, drift: 0.94, q: 1.6, attack: 0.006 }, { wave: 'sawtooth', freq: [120, 170], dur: 0.11, level: 0.03, count: [2, 5], gap: 0.27, band: 620, q: 3, attack: 0.006 }] },
  quarrel: { where: 'sky', wards: ['tenements'], every: [14, 40], far: [14, 36], parts: [{ wave: 'sawtooth', freq: [210, 260], dur: 0.16, level: 0.05, count: [4, 8], gap: 0.2, drift: 1.03, band: 820, q: 3, attack: 0.01 }, { wave: 'sawtooth', freq: [330, 400], dur: 0.18, level: 0.045, count: [3, 7], gap: 0.21, drift: 0.98, at: 1.2, band: 1200, q: 3, attack: 0.01 }, { noise: 'bandpass', freq: [1900, 2600], dur: 0.25, level: 0.08, q: 4, at: 2.7, attack: 0.001 }] },
  dripping: { where: 'sky', wards: ['tenements', 'shanties'], every: [3, 10], far: [3, 12], parts: [{ wave: 'sine', freq: [900, 1500], dur: 0.05, level: 0.025, count: [2, 5], gap: 0.55, to: 1.7, attack: 0.002 }] },
  streetDog: { where: 'sky', wards: ['tenements', 'shanties', 'outskirts', 'farmland'], every: [12, 40], far: [20, 60], parts: [{ wave: 'sawtooth', freq: [290, 400], dur: 0.12, level: 0.07, count: [2, 6], gap: 0.34, to: 0.6, band: 850, q: 2.5, attack: 0.008 }, { noise: 'bandpass', freq: [800, 1200], dur: 0.08, level: 0.05, count: [2, 6], gap: 0.34, q: 1.5 }] },
  pigs: { where: 'sky', time: 'day', wards: ['farmland', 'outskirts', 'shanties'], every: [8, 24], far: [8, 30], parts: [{ noise: 'bandpass', freq: [320, 520], dur: 0.16, level: 0.13, count: [2, 6], gap: 0.3, q: 3, tremolo: 0.8, tremoloRate: 34, attack: 0.02 }] },
  cockerel: { where: 'sky', time: 'day', wards: ['farmland', 'outskirts'], every: [28, 80], far: [20, 60], parts: [{ wave: 'sawtooth', freq: [520, 620], dur: 0.16, level: 0.045, count: [2, 2], gap: 0.2, drift: 1.18, band: 1500, q: 4 }, { wave: 'sawtooth', freq: [760, 860], dur: 0.85, level: 0.05, at: 0.42, to: 0.62, band: 1700, q: 4, hold: 0.4, vibrato: 0.02, vibratoRate: 9 }] },
  // --- Deep below --------------------------------------------------------------------------------
  plink: { where: 'deep', every: [6, 18], far: [8, 35], parts: [{ wave: 'sine', freq: [1400, 2200], dur: 0.04, level: 0.03, count: [2, 4], gap: 0.9, drift: 0.94, to: 1.8, attack: 0.001 }] },
  rumble: { where: 'deep', every: [40, 110], far: [40, 90], parts: [{ noise: 'lowpass', freq: [80, 140], dur: 3, level: 0.32, attack: 0.8, hold: 0.4, to: 0.7 }] },
  rockfall: { where: 'deep', every: [60, 150], far: [25, 70], parts: [{ noise: 'lowpass', freq: [400, 900], dur: 0.12, level: 0.24, count: [4, 9], gap: 0.13, drift: 0.9 }, { noise: 'lowpass', freq: [120, 200], dur: 1.2, level: 0.2, attack: 0.05 }] },
  groan: { where: 'deep', every: [30, 90], far: [15, 50], parts: [{ wave: 'sawtooth', freq: [45, 65], dur: 1.6, level: 0.1, band: 260, q: 6, to: 0.85, tremolo: 0.6, tremoloRate: 9, attack: 0.4 }, { noise: 'bandpass', freq: [150, 420], dur: 1.5, level: 0.13, q: 1.2, to: 0.7, attack: 0.4, hold: 0.4 }] },
  moan: { where: 'deep', every: [20, 60], far: [15, 45], parts: [{ noise: 'bandpass', freq: [300, 480], dur: 4, level: 0.2, q: 6, to: 0.7, attack: 1.4, hold: 0.4 }] },
  skitter: { where: 'deep', every: [15, 45], far: [4, 18], parts: [{ noise: 'highpass', freq: [3000, 5000], dur: 0.015, level: 0.03, count: [5, 11], gap: 0.045, q: 1 }] },
  bats: { where: 'deep', every: [30, 90], far: [6, 25], parts: [{ wave: 'sine', freq: [6000, 8200], dur: 0.03, level: 0.012, count: [3, 7], gap: 0.09, from: 1.2, glide: 0.02 }] },
  chain: { where: 'deep', every: [50, 140], far: [15, 45], parts: [{ noise: 'bandpass', freq: [2400, 3800], dur: 0.05, level: 0.1, count: [3, 6], gap: 0.12, drift: 1.07, q: 10 }] },
  knock: { where: 'deep', every: [60, 160], far: [25, 70], parts: [{ noise: 'lowpass', freq: [500, 750], dur: 0.06, level: 0.2, count: [2, 4], gap: 0.7, q: 2 }] },
  sigh: { where: 'deep', every: [70, 180], far: [10, 35], parts: [{ noise: 'bandpass', freq: [600, 900], dur: 1.8, level: 0.12, q: 5, to: 0.65, attack: 0.6 }] },
  trickle: { where: 'deep', needs: { water: 0.1 }, every: [2, 6], far: [4, 18], parts: [{ wave: 'sine', freq: [700, 1300], dur: 0.04, level: 0.02, count: [3, 6], gap: 0.08, drift: 1.1, to: 1.6 }] },
};
