// Plucked and hammered strings, struck bars and bells: physical models as data, and the renderer that rings them.
import { type Rendered, evenGain, finish, hash, heardLength, rng } from './soundTypes';

/** A string: a Karplus-Strong loop, tuned to the cent with an allpass, plucked at `pos`, sounding through a wooden body. */
export interface StringModel {
  kind: 'string';
  /** Seconds to fall silent at A3; higher notes die sooner, as on real strings. */
  ring: number;
  /** 0..0.5 along the string: near the end is thin and bright, the middle round and hollow. */
  pos: number;
  /** 0..1 how bright the pluck is (finger 0.2 .. plectrum 0.7 .. hammer 1). */
  hard: number;
  /** Pairs of strings a hair apart (lute courses, dulcimer), shimmering against each other. */
  courses?: number;
  /** Body resonances: [Hz, Q, level]. */
  body?: readonly (readonly [number, number, number])[];
  /** Hammered rather than plucked: a soft round blow instead of a noisy snap. */
  hammer?: boolean;
  /** Seconds the player's hand takes to damp the string after the note's length (absent = let ring). */
  damp?: number;
}

/** A struck body: a bank of resonant modes (bars, bells, tines, skins) hit by a mallet of some hardness. */
export interface ModalModel {
  kind: 'modal';
  /** [frequency ratio, level, seconds to silence]. */
  modes: readonly (readonly [number, number, number])[];
  /** 0..1 mallet hardness: soft yarn .. bare metal. */
  hard: number;
  /** Level of the mallet's own knock (a click of noise). */
  knock?: number;
  /** Something loose on it that rattles while it swings widely (0..1). */
  buzz?: number;
  damp?: number;
}

export type Model = StringModel | ModalModel;

export const MODELS = {
  harp: { kind: 'string', ring: 4.5, pos: 0.3, hard: 0.3, body: [[180, 2, 0.5], [420, 3, 0.3]] },
  lute: { kind: 'string', ring: 1.8, pos: 0.14, hard: 0.55, courses: 2, body: [[120, 3, 0.6], [240, 4, 0.5], [450, 4, 0.3]] },
  lyre: { kind: 'string', ring: 2.6, pos: 0.22, hard: 0.25, body: [[160, 2, 0.6], [330, 3, 0.3]] },
  dulcimer: { kind: 'string', ring: 3, pos: 0.12, hard: 0.85, courses: 2, hammer: true, body: [[260, 3, 0.4], [600, 4, 0.3]] },
  pluckBass: { kind: 'string', ring: 2.4, pos: 0.25, hard: 0.2, body: [[90, 2, 0.7], [180, 3, 0.3]] },
  pizzicato: { kind: 'string', ring: 0.7, pos: 0.2, hard: 0.35, body: [[280, 4, 0.6], [460, 4, 0.5], [1000, 3, 0.25]] },
  psaltery: { kind: 'string', ring: 3.6, pos: 0.1, hard: 0.7, courses: 2, body: [[300, 3, 0.4], [700, 4, 0.25]] },
  oud: { kind: 'string', ring: 1.5, pos: 0.18, hard: 0.5, body: [[100, 3, 0.7], [210, 4, 0.5], [330, 4, 0.3]] },
  theorbo: { kind: 'string', ring: 3.2, pos: 0.2, hard: 0.3, body: [[80, 2, 0.7], [170, 3, 0.4]] },
  cimbalom: { kind: 'string', ring: 4, pos: 0.09, hard: 1, courses: 2, hammer: true, body: [[220, 3, 0.4], [520, 3, 0.3], [1400, 4, 0.15]] },
  marimba: { kind: 'modal', hard: 0.3, knock: 0.15, modes: [[1, 1, 1.3], [3.99, 0.35, 0.45], [10.65, 0.12, 0.15]] },
  celesta: { kind: 'modal', hard: 0.6, knock: 0.05, modes: [[1, 1, 1.9], [2.0, 0.15, 1.2], [5.4, 0.2, 0.35], [8.9, 0.06, 0.15]] },
  musicBox: { kind: 'modal', hard: 0.9, knock: 0.08, modes: [[1, 1, 1.7], [5.4, 0.22, 0.4], [13.3, 0.08, 0.12]] },
  bell: { kind: 'modal', hard: 0.8, knock: 0.05, modes: [[0.5, 0.5, 7], [1, 1, 4.5], [1.183, 0.6, 3.2], [1.506, 0.4, 2.6], [2, 0.5, 2.2], [2.514, 0.2, 1.4], [2.662, 0.15, 1.2], [3.011, 0.12, 1]] },
  handbell: { kind: 'modal', hard: 0.5, knock: 0.03, modes: [[1, 1, 3.2], [2.92, 0.3, 1.6], [5.73, 0.12, 0.7]] },
  tubularBell: { kind: 'modal', hard: 0.7, knock: 0.06, modes: [[1, 1, 6], [2.08, 0.55, 4.5], [2.83, 0.4, 3.5], [3.86, 0.25, 2.5], [5.03, 0.15, 1.5]] },
  /** Thumb piano: a flicked steel tine over a gourd, with a loose ring on it that buzzes. */
  kalimba: { kind: 'modal', hard: 0.35, knock: 0.3, buzz: 0.1, modes: [[1, 1, 1.4], [2, 0.08, 0.7], [5.42, 0.2, 0.22], [6.27, 0.16, 0.18], [14.9, 0.05, 0.06]] },
} satisfies Record<string, Model>;

export type ModelId = keyof typeof MODELS;
export const MODEL: Readonly<Record<string, Model>> = MODELS;

/** Rendered at a modest rate: the notes keep their body and sparkle while the cache stays small. */
export const MODEL_RATE = 32000;
const RING_CAP = 5;

/** A one-pole-pair resonator (RBJ bandpass) run over a block, mixed back in at `lvl`. */
export function resonate(x: Float32Array, rate: number, f: number, q: number, lvl: number, out: Float32Array): void {
  if (f >= rate * 0.45) return;
  const w = (2 * Math.PI * f) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i] ?? 0;
    const y = b0 * xi - b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = xi; y2 = y1; y1 = y;
    out[i] = (out[i] ?? 0) + y * lvl;
  }
}

/** The two ways a plucked string swings: across the bridge it dies soon, along it it sings on, a hair out of tune. [ring, level, tuning]. */
const SWINGS = [[0.7, 1, 1], [1.6, 0.28, 1.0004]] as const;

function pluck(m: StringModel, freq: number, bright: number, out: Float32Array, rate: number, detune: number, seed: number): void {
  for (const [longer, level, tune] of SWINGS) {
    const f = freq * detune * tune;
    const period = rate / f;
    const n = Math.max(2, Math.floor(period - 0.6));
    const d = period - 0.5 - n;
    const c = (1 - d) / (1 + d);
    // Each trip round the loop loses this much, so the note falls 60 dB in `ring` seconds (shorter up high).
    const ring = Math.min(RING_CAP * 1.3, m.ring * longer * Math.pow(220 / f, 0.45));
    const loss = Math.pow(10, -3 / (ring * f));
    const buf = new Float32Array(n);
    const rnd = rng(seed);
    const hard = Math.min(1, m.hard * (0.55 + bright * 0.9));
    const smooth = 1 - hard * 0.9;
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const r = rnd() * 2 - 1;
      const x = m.hammer ? Math.sin((Math.PI * i) / n) * (0.6 + 0.4 * r) : r;
      lp += (x - lp) * (1 - smooth);
      buf[i] = lp;
    }
    // Plucking at `pos` cancels the harmonics with a node there.
    const p = Math.max(1, Math.round(m.pos * n));
    const shaped = buf.slice();
    for (let i = 0; i < n; i++) shaped[i] = (buf[i] as number) - (buf[(i + p) % n] as number) * 0.9;
    buf.set(shaped);
    let idx = 0, prev = 0, apIn = 0, apOut = 0;
    for (let i = 0; i < out.length; i++) {
      const cur = buf[idx] as number;
      const avg = loss * 0.5 * (cur + prev);
      prev = cur;
      const ap = c * avg + apIn - c * apOut;
      apIn = avg;
      apOut = ap;
      buf[idx] = ap;
      out[i] = (out[i] as number) + cur * level;
      idx = idx + 1 === n ? 0 : idx + 1;
    }
  }
}

function strike(m: ModalModel, freq: number, bright: number, out: Float32Array, rate: number, seed: number): void {
  const hard = Math.min(1, m.hard * (0.6 + bright * 0.8));
  // A softer mallet stays in contact longer and so cannot excite the high modes.
  const contact = Math.max(2, Math.round(rate * (0.004 - hard * 0.0035)));
  const rnd = rng(seed);
  for (const [ratio, lvl, secs] of m.modes) {
    // Nothing cast or carved is perfectly round: a long ring is two tones a hair apart, slowly beating.
    for (const [apart, share] of secs > 1 ? [[1, 0.7], [1.0006 + rnd() * 0.0012, 0.4]] as const : [[1, 1]] as const) {
      const f = freq * ratio * apart;
      if (f >= rate * 0.45) continue;
      const w = (2 * Math.PI * f) / rate;
      const r = Math.exp(-6.9 / (Math.max(0.02, secs) * rate));
      const a1 = 2 * r * Math.cos(w);
      const a2 = -r * r;
      // sin(w) evens out the resonators, which would otherwise ring louder the lower they sit.
      const amp = lvl * share * Math.pow(1 / ratio, 1.2 - hard) * Math.sin(w);
      let y1 = 0, y2 = 0;
      for (let i = 0; i < out.length; i++) {
        const x = i < contact ? Math.sin((Math.PI * i) / contact) : 0;
        const y = x * amp + a1 * y1 + a2 * y2;
        y2 = y1; y1 = y;
        out[i] = (out[i] as number) + y;
        if (i > contact && i % 4096 === 0 && Math.abs(y) < 1e-5 && Math.abs(y2) < 1e-5) break;
      }
    }
  }
  if (m.buzz) {
    let peak = 0;
    for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i] as number));
    // The loose ring only leaves the tine near the top of a wide swing.
    for (let i = 0; i < out.length; i++) {
      const over = (out[i] as number) / peak - 0.35;
      if (over > 0) out[i] = (out[i] as number) + (rnd() * 2 - 1) * over * m.buzz * peak * 4;
    }
  }
  if (!m.knock) return;
  const knock = Math.round(rate * 0.012);
  let lp = 0;
  for (let i = 0; i < knock && i < out.length; i++) {
    lp += (rnd() * 2 - 1 - lp) * (0.15 + hard * 0.6);
    out[i] = (out[i] as number) + lp * m.knock * 8 * (1 - i / knock) * (1 - i / knock);
  }
}

/** Low notes have nothing audible past 11 kHz to keep. */
export const modelRate = (freq: number): number => (freq < 300 ? 24000 : MODEL_RATE);

/** Renders one note with a peak of 1. Pure, so any core can make it and it can be checked without WebAudio. */
export function renderModel(id: ModelId, freq: number, bright: number, rate = modelRate(freq), cap = RING_CAP): Rendered {
  const m = MODEL[id] as Model;
  const longest = m.kind === 'string' ? m.ring * Math.pow(220 / freq, 0.45) : Math.max(...m.modes.map((x) => x[2]));
  const out = new Float32Array(Math.max(1, Math.round(rate * Math.min(cap, longest * 1.05 + 0.05))));
  const seed = hash(id) ^ Math.round(freq * 100);
  if (m.kind === 'string') {
    const courses = m.courses ?? 1;
    for (let k = 0; k < courses; k++) pluck(m, freq, bright, out, rate, 1 + (k - (courses - 1) / 2) * 0.0016, seed + k * 977);
    if (m.body) {
      const dry = out.slice();
      for (const [f, q, lvl] of m.body) resonate(dry, rate, f, q, lvl * 2.5, out);
    }
  } else strike(m, freq, bright, out, rate, seed);
  finish([out], rate);
  const data = out.slice(0, heardLength(out));
  finish([data], rate, 0.02);
  return { data: [data], rate, even: evenGain([data], rate, 0) };
}
