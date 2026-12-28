/**
 * Music theory helpers: scales and modes, chords stacked inside a mode, voice leading, Euclidean
 * rhythms and a small seeded random source. Pure functions, no WebAudio.
 */
import { CHAOS } from './chaos';

export type ModeId =
  | 'ionian'
  | 'dorian'
  | 'phrygian'
  | 'lydian'
  | 'mixolydian'
  | 'aeolian'
  | 'locrian'
  | 'harmonicMinor'
  | 'phrygianDominant'
  | 'melodicMinor';

/** Seven-note scales as semitone offsets from the root. Chords are stacked in thirds inside these. */
export const MODES: Readonly<Record<ModeId, readonly number[]>> = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  phrygianDominant: [0, 1, 4, 5, 7, 8, 10],
  melodicMinor: [0, 2, 3, 5, 7, 9, 11],
};

export function mtof(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Semitone offset of a scale degree (any integer, wraps into higher/lower octaves). */
export function degreeToSemis(mode: readonly number[], degree: number): number {
  const n = mode.length;
  const oct = Math.floor(degree / n);
  const idx = ((degree % n) + n) % n;
  return (mode[idx] ?? 0) + oct * 12;
}

export type ChordColor = 'triad' | 'seventh' | 'sus2' | 'sus4' | 'add9' | 'power' | 'sixth' | 'ninth' | 'quartal';

export interface Chord {
  /** Scale degree of the root, 0-based (0 = tonic). */
  degree: number;
  color: ChordColor;
  /** Bars this chord lasts. */
  bars: number;
  /** Applied chord: it is the dominant (or leading-tone chord) of this degree, so it borrows that key's notes. */
  of?: number;
  /** Borrowed from another mode on the same tonic (a minor iv in major, a major V in minor). */
  borrow?: ModeId;
  /** Which chord tone is in the bass: 0 root, 1 third, 2 fifth. */
  inv?: number;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const HARMONIC = [0, 2, 3, 5, 7, 8, 11];

/**
 * The seven notes in play while a chord sounds. An applied chord takes them from the key of the degree it leads to,
 * letter by letter (V/V in C sharpens F, V/vi sharpens G), so melody and bass bend with it; a borrowed chord uses its mode.
 */
export function localScale(mode: readonly number[], c: Chord): readonly number[] {
  if (c.borrow) return MODES[c.borrow];
  if (c.of === undefined) return mode;
  const of = ((c.of % 7) + 7) % 7;
  const r = mode[of] ?? 0;
  const minor = ((((mode[(of + 2) % 7] ?? 0) - r) % 12) + 12) % 12 === 3;
  const key = minor ? HARMONIC : MAJOR;
  return mode.map((m, d) => {
    const p = r + (key[(((d - of) % 7) + 7) % 7] ?? 0);
    return m + ((((p - m + 6) % 12) + 12) % 12) - 6;
  });
}

/** Scale degree in the bass: the root, or the third or fifth when the chord is inverted. */
export function bassDegree(c: Chord): number {
  return c.degree + (c.inv === 1 ? 2 : c.inv === 2 ? 4 : 0);
}

/** Scale degrees (relative to the tonic) that make up a chord. */
export function chordDegrees(c: Chord): number[] {
  const d = c.degree;
  switch (c.color) {
    case 'seventh':
      return [d, d + 2, d + 4, d + 6];
    case 'sus2':
      return [d, d + 1, d + 4];
    case 'sus4':
      return [d, d + 3, d + 4];
    case 'add9':
      return [d, d + 2, d + 4, d + 8];
    case 'power':
      return [d, d + 4, d + 7];
    case 'sixth':
      return [d, d + 2, d + 4, d + 5];
    case 'ninth':
      return [d, d + 2, d + 6, d + 8];
    case 'quartal':
      return [d, d + 3, d + 6];
    default:
      return [d, d + 2, d + 4];
  }
}

/** Pitch classes (0..11, relative to C) of a chord in a key. */
export function chordPitchClasses(root: number, mode: readonly number[], c: Chord): number[] {
  const scale = localScale(mode, c);
  return chordDegrees(c).map((d) => (((root + degreeToSemis(scale, d)) % 12) + 12) % 12);
}

/** Room to work in for `voiceLead`, kept so it makes nothing but its answer. */
let SPAN: number[] = new Array<number>(8).fill(0);

/**
 * Picks a voicing (MIDI notes) of the chord within [lo, hi] that moves the least from the previous
 * voicing — smooth, singing pads instead of chords jumping around.
 */
export function voiceLead(pcs: readonly number[], prev: readonly number[] | null, lo: number, hi: number, voices: number): number[] {
  const led = prev !== null && prev.length > 0;
  const n = pcs.length;
  const wide = SPAN.length >= voices ? SPAN : (SPAN = new Array<number>(voices).fill(0));
  let bestInv = -1;
  let bestAt = 0;
  let bestCost = Infinity;
  for (let inv = 0; inv < n; inv++) {
    // This inversion's shape: how far each voice stands above the lowest.
    const low = pcs[inv] ?? 0;
    let up = 0;
    let sum = 0;
    for (let v = 0; v < voices; v++) {
      if (v > 0) up += (((((pcs[(inv + v) % n] ?? 0) - (pcs[(inv + v - 1) % n] ?? 0)) % 12) + 12) % 12) || 12;
      wide[v] = up;
      sum += up;
    }
    const base = lo + ((((low - lo) % 12) + 12) % 12);
    for (let at = base; at + up <= hi; at += 12) {
      let cost = 0;
      if (led) for (let i = 0; i < voices; i++) cost += Math.abs(at + (wide[i] ?? 0) - (prev[i < prev.length ? i : prev.length - 1] ?? 0));
      else cost = Math.abs(at + sum / voices - (lo + hi) / 2);
      if (cost < bestCost) {
        bestCost = cost;
        bestInv = inv;
        bestAt = at;
      }
    }
  }
  const out: number[] = [];
  if (bestInv < 0) {
    // Range too narrow for the chord: stack upwards from lo.
    for (let v = 0; v < Math.min(voices, n); v++) out.push(lo + (((((pcs[v] ?? 0) - lo) % 12) + 12) % 12));
    return out;
  }
  let at = bestAt;
  for (let v = 0; v < voices; v++) {
    if (v > 0) at += (((((pcs[(bestInv + v) % n] ?? 0) - (pcs[(bestInv + v - 1) % n] ?? 0)) % 12) + 12) % 12) || 12;
    out.push(at);
  }
  return out;
}

/** Euclidean rhythm: k hits spread as evenly as possible over n steps, rotated by r. */
export function euclid(k: number, n: number, r = 0): boolean[] {
  const out: boolean[] = [];
  const kk = Math.max(0, Math.min(n, Math.round(k)));
  for (let i = 0; i < n; i++) {
    const j = (((i + r) % n) + n) % n;
    out.push(kk > 0 && Math.floor((j * kk) / n) !== Math.floor(((j + 1) * kk) / n));
  }
  // Rotate so the first hit falls on step 0 when r = 0 (classic tresillo shapes).
  if (r === 0 && kk > 0 && !out[0]) {
    const first = out.indexOf(true);
    return out.slice(first).concat(out.slice(0, first));
  }
  return out;
}

/** Small seeded random source (mulberry32). Music uses its own so a world can have its own theme. */
export class MusicRng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 0x9e3779b9;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  chance(p: number): boolean {
    return this.next() < Math.min(p, CHAOS.maxChance);
  }
  pick<T>(arr: readonly T[]): T {
    const v = arr[Math.floor(this.next() * arr.length)];
    if (v === undefined) throw new Error('pick from empty list');
    return v;
  }
  /** Picks by weight; weights may be zero. */
  weighted<T>(items: readonly T[], weight: (t: T) => number): T {
    let total = 0;
    for (const it of items) total += Math.max(0, weight(it));
    let r = this.next() * total;
    for (const it of items) {
      r -= Math.max(0, weight(it));
      if (r <= 0) return it;
    }
    return this.pick(items);
  }
}
