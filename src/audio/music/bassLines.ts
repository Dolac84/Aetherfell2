// Basslines as data: figures (pedal, halves, walks, tresillo, gallop, drive, descents…) picked per section by energy, in key.
import type { Section } from './composer';
import type { LayerDef } from './styleTypes';
import type { MusicRng } from './theory';

interface BassNote {
  /** Sixteenth in the figure's bar (`of` steps long); stretched onto the real bar. */
  at: number;
  /** Scale degrees above the chord root (negative = below). Ignored for `next`. */
  deg?: number;
  /** Octave up. */
  up?: boolean;
  /** Approach the next chord's root from this many scale steps away (only when the chord changes next bar). */
  next?: number;
  len: number;
  vel?: number;
}

interface BassFigure {
  /** The energies it suits. */
  energy: readonly [number, number];
  /** 16 = written for duple bars, 12 = for triple and compound ones. */
  of: 16 | 12;
  notes: readonly BassNote[];
}

export const BASS_FIGURES = {
  pedal: { energy: [0, 0.4], of: 16, notes: [{ at: 0, deg: 0, len: 15 }] },
  halves: { energy: [0.15, 0.6], of: 16, notes: [{ at: 0, deg: 0, len: 7 }, { at: 8, deg: 4, len: 7, vel: 0.8 }] },
  lilt: { energy: [0.25, 0.7], of: 16, notes: [{ at: 0, deg: 0, len: 5 }, { at: 6, deg: 4, len: 2, vel: 0.7 }, { at: 8, deg: 0, len: 5 }, { at: 14, next: -1, len: 2, vel: 0.7 }] },
  walk: { energy: [0.35, 0.8], of: 16, notes: [{ at: 0, deg: 0, len: 3.5 }, { at: 4, deg: 2, len: 3.5, vel: 0.8 }, { at: 8, deg: 4, len: 3.5, vel: 0.85 }, { at: 12, next: -1, len: 3.5, vel: 0.8 }] },
  descent: { energy: [0.3, 0.8], of: 16, notes: [{ at: 0, deg: 0, len: 3.5 }, { at: 4, deg: -1, len: 3.5, vel: 0.8 }, { at: 8, deg: -2, len: 3.5, vel: 0.8 }, { at: 12, deg: -3, len: 3.5, vel: 0.85 }] },
  tresillo: { energy: [0.45, 0.95], of: 16, notes: [{ at: 0, deg: 0, len: 5 }, { at: 6, deg: 4, len: 5, vel: 0.85 }, { at: 12, deg: 0, up: true, len: 2, vel: 0.8 }, { at: 14, next: -1, len: 2, vel: 0.7 }] },
  climb: { energy: [0.4, 0.85], of: 16, notes: [{ at: 0, deg: 0, len: 2 }, { at: 3, deg: 1, len: 1, vel: 0.6 }, { at: 4, deg: 2, len: 2, vel: 0.75 }, { at: 6, deg: 4, len: 2, vel: 0.8 }, { at: 8, deg: 0, up: true, len: 4 }, { at: 12, deg: 4, len: 2, vel: 0.75 }, { at: 14, next: -1, len: 2, vel: 0.7 }] },
  gallop: { energy: [0.55, 1], of: 16, notes: [{ at: 0, deg: 0, len: 2 }, { at: 3, deg: 0, len: 1, vel: 0.6 }, { at: 4, deg: 0, len: 2, vel: 0.85 }, { at: 8, deg: 0, len: 2 }, { at: 11, deg: 0, len: 1, vel: 0.6 }, { at: 12, deg: 4, len: 2, vel: 0.85 }] },
  drive: { energy: [0.65, 1], of: 16, notes: [0, 2, 4, 6, 8, 10, 12, 14].map((at) => ({ at, deg: at === 12 ? 4 : 0, up: at === 6 || at === 14, len: 1.6, vel: at % 4 === 0 ? 1 : 0.65 })) },
  sway: { energy: [0, 0.55], of: 12, notes: [{ at: 0, deg: 0, len: 5 }, { at: 6, deg: 4, len: 5, vel: 0.75 }] },
  waltz: { energy: [0.25, 0.75], of: 12, notes: [{ at: 0, deg: 0, len: 3 }, { at: 4, deg: 4, len: 3, vel: 0.75 }, { at: 8, deg: 2, len: 3, vel: 0.75 }] },
  jig: { energy: [0.45, 1], of: 12, notes: [{ at: 0, deg: 0, len: 2 }, { at: 3, deg: 0, len: 1, vel: 0.6 }, { at: 4, deg: 2, len: 1, vel: 0.65 }, { at: 6, deg: 4, len: 2, vel: 0.9 }, { at: 9, deg: 4, len: 1, vel: 0.6 }, { at: 10, next: -1, len: 2, vel: 0.7 }] },
  roll: { energy: [0.6, 1], of: 12, notes: [0, 2, 4, 6, 8, 10].map((at) => ({ at, deg: at === 6 ? 4 : 0, up: at === 10, len: 1.6, vel: at % 6 === 0 ? 1 : 0.65 })) },
} satisfies Record<string, BassFigure>;

export type BassFigureId = keyof typeof BASS_FIGURES;
const TABLE: Readonly<Record<string, BassFigure>> = BASS_FIGURES;
const IDS = Object.keys(BASS_FIGURES);

/** How many scale degrees away a note is, so it can be placed in the bass register by `midiOf`. */
export interface BassHit {
  deg: number;
  up: boolean;
  len: number;
  vel: number;
}

/** Picks a figure per section and bass layer, and reads which note (if any) falls on a step. */
export class BassLines {
  private chosen = new WeakMap<Section, Map<number, string>>();

  constructor(private rng: MusicRng) {}

  hit(sec: Section, i: number, l: LayerDef, step: number, energy: number, chordDeg: number, nextDeg: number | null): BassHit | null {
    const id = this.figure(sec, i, l, energy);
    const f = TABLE[id];
    if (!f) return null;
    const n = sec.meter.steps;
    for (const m of f.notes) {
      if (Math.min(n - 1, Math.round((m.at * n) / f.of)) !== step) continue;
      const len = (m.len * n) / f.of;
      if (m.next !== undefined) {
        // No change coming: sit on the fifth instead of leading nowhere.
        return nextDeg === null ? { deg: chordDeg + 4, up: false, len, vel: m.vel ?? 0.7 } : { deg: nextDeg + m.next, up: false, len, vel: m.vel ?? 0.7 };
      }
      return { deg: chordDeg + (m.deg ?? 0), up: m.up === true, len, vel: m.vel ?? 1 };
    }
    return null;
  }

  private figure(sec: Section, i: number, l: LayerDef, energy: number): string {
    let m = this.chosen.get(sec);
    if (!m) {
      m = new Map();
      this.chosen.set(sec, m);
    }
    const cur = m.get(i);
    const fits = (id: string, slack: number): boolean => {
      const f = TABLE[id];
      const triple = sec.meter.beats.length === 3 || sec.meter.beats[1] === 6;
      return f !== undefined && (f.of === 12) === triple && energy >= f.energy[0] - slack && energy <= f.energy[1] + slack;
    };
    // Keep the figure while it still suits the energy, so a section has one recognisable bassline.
    if (cur && fits(cur, 0.15)) return cur;
    const pool = (l.figures ?? IDS).filter((id) => fits(id, 0));
    const pick = pool.length ? this.rng.pick(pool) : (l.figures?.[0] ?? 'pedal');
    m.set(i, pick);
    return pick;
  }
}
