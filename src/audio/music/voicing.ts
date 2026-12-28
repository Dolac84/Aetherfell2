// Chords laid out in the hands: opened wide, and an inner voice that moves while the others hold.
import type { Section } from './composer';
import type { Chord, MusicRng } from './theory';
import { localScale } from './theory';

export const INNER = {
  /** Chance an inner voice moves, and that a chord is opened wide, when the vibe has no say. */
  chance: 0.12,
  spread: 0.12,
  /** Seconds a chord must last for a voice to move inside it. */
  least: 3,
};

/** The voicing with its middle lifted an octave (or its second voice dropped one), so the chord breathes; as it was when it will not fit. */
export function opened(v: readonly number[], lo: number, hi: number, open: boolean): readonly number[] {
  if (!open || v.length < 3) return v;
  const mid = v[1] ?? 0;
  if (v.length === 3 && mid + 12 <= hi + 4) return v.map((n, k) => (k === 1 ? n + 12 : n));
  const from = v.length - 2;
  const drop = (v[from] ?? 0) - 12;
  return drop >= lo - 5 ? v.map((n, k) => (k === from ? drop : n)) : v;
}

/** What a moving voice does over its chord: shares of the chord's length, the note, how loud. */
export function innerLine(sec: Section, chord: Chord, midi: number, r: MusicRng): { at: number; len: number; midi: number; vel: number }[] {
  const scale = localScale(sec.mode, chord);
  const step = (dir: 1 | -1): number => {
    for (let k = 1; k <= 3; k++) if (scale.some((s) => (((sec.key + s - midi - dir * k) % 12) + 12) % 12 === 0)) return midi + dir * k;
    return midi;
  };
  // Leaning in: the note above first, falling into place.
  if (r.chance(0.5)) return [{ at: 0, len: 0.4, midi: step(1), vel: 0.95 }, { at: 0.34, len: 0.66, midi, vel: 0.85 }];
  return [{ at: 0, len: 0.45, midi, vel: 1 }, { at: 0.4, len: 0.3, midi: step(r.chance(0.5) ? 1 : -1), vel: 0.8 }, { at: 0.66, len: 0.34, midi, vel: 0.9 }];
}
