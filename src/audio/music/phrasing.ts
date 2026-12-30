// How players shape the music, as data: a touch of lateness per role, a swell over each four bars, a walking bass, motifs developed phrase by phrase.
import type { MotifNote, Section } from './composer';
import { INSTRUMENTS, type Instrument, type InstrumentId } from './instruments';
import type { LayerRole } from './styleTypes';
import type { MusicRng } from './theory';

export const FEEL = {
  /** Most a note of each role may sit behind the grid, in seconds (players are never machine-tight; drums the tightest). */
  lag: { melody: 0.016, counter: 0.02, pad: 0.025, drone: 0.03, arp: 0.006, ostinato: 0.004, stab: 0.006, bass: 0.008, perc: 0.003, texture: 0.04 } as Partial<Record<LayerRole, number>>,
  /** Loudness over a four-bar phrase: it leans in towards the third bar and settles at the cadence. */
  arch: [0.9, 0.98, 1.06, 0.94] as readonly number[],
  /** Chance the bass walks a step into the next chord on the last beat before it changes. */
  approach: 0.45,
};

/**
 * Motif development: the first phrase of a section states the motif plainly, each later one reworks it, so a tune
 * grows instead of looping. sequence = moved up/down the scale, invert = upside down, retro = pitches backwards,
 * ornament = passing and neighbour notes in the long notes, fragment = its opening echoed a step higher.
 */
export const DEVELOP = {
  weights: { repeat: 3, sequence: 3, invert: 2, retro: 1, ornament: 3, fragment: 2 },
  sequence: [1, 2, -1, -2, 3] as readonly number[],
  ornament: 0.5,
};
export type DevelopId = keyof typeof DEVELOP.weights;
const IDS = Object.keys(DEVELOP.weights) as DevelopId[];

export function develop(motif: readonly MotifNote[], r: MusicRng, span: number, plain: boolean): MotifNote[] {
  const first = motif[0];
  if (plain || !first) return motif.slice();
  const id = r.weighted(IDS, (d) => DEVELOP.weights[d]);
  switch (id) {
    case 'sequence': {
      const k = r.pick(DEVELOP.sequence);
      return motif.map((n) => ({ ...n, deg: n.deg + k }));
    }
    case 'invert':
      return motif.map((n) => ({ ...n, deg: first.deg - (n.deg - first.deg) }));
    case 'retro': {
      const degs = motif.map((n) => n.deg).reverse();
      return motif.map((n, k) => ({ ...n, deg: degs[k] ?? n.deg }));
    }
    case 'ornament': {
      const out: MotifNote[] = [];
      motif.forEach((n, k) => {
        if (n.len < 2 || !r.chance(DEVELOP.ornament)) return void out.push({ ...n });
        const next = motif[k + 1]?.deg ?? n.deg;
        out.push({ ...n, len: n.len - 1 });
        out.push({ step: n.step + n.len - 1, len: 1, deg: next > n.deg ? n.deg + 1 : next < n.deg ? n.deg - 1 : n.deg + 1 });
      });
      return out;
    }
    case 'fragment': {
      const half = Math.floor(span / 2);
      const head = motif.filter((n) => n.step < half);
      if (head.length === 0) return motif.slice();
      return [...head.map((n) => ({ ...n, len: Math.min(n.len, half - n.step) })), ...head.map((n) => ({ ...n, step: n.step + half, len: Math.min(n.len, half - n.step), deg: n.deg + 1 }))];
    }
    default:
      return motif.slice();
  }
}

/** This phrase's take on a section's motif (plain first, then developed), worked out once per four bars. */
export class Phrases {
  private of: readonly MotifNote[] | null = null;
  private phrase = -1;
  private notes: readonly MotifNote[] = [];

  motif(sec: Section, bar: number, r: MusicRng): readonly MotifNote[] {
    const phrase = Math.floor(bar / 4);
    if (this.of !== sec.motif || this.phrase !== phrase) {
      this.of = sec.motif;
      this.phrase = phrase;
      this.notes = develop(sec.motif, r, sec.span * 2, phrase === 0);
    }
    return this.notes;
  }
}

/** Delay of each chord note as a hand spreads it up (now and then down) the strings; unplucked voices sound together. */
export function strumOf(inst: InstrumentId, r: MusicRng, count: number): (k: number) => number {
  const i: Instrument = INSTRUMENTS[inst];
  const gap = (i.strum ?? 0) * (0.6 + r.next() * 0.8);
  const down = r.chance(0.25);
  return (k) => gap * (down ? count - 1 - k : k);
}
