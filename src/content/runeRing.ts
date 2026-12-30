// Where each known rune floats round a raised runebook: one ring, elements then forms then augments, a gap between kinds
import type { Content, RingSpot, RuneId } from '../types';

/** The ring for the runes you know: the same for the hand that draws (input) and the eye that sees (render). */
export function runeRing(c: Content, known: readonly RuneId[]): { spots: RingSpot[]; radius: number } {
  const R = c.rules.ring;
  const kinds = [(id: RuneId) => !!c.runes[id]?.essence, (id: RuneId) => !!c.runes[id]?.form, (id: RuneId) => !!c.runes[id]?.augment];
  const groups = kinds.map((k) => c.runeOrder.filter((id) => k(id) && known.includes(id))).filter((g) => g.length);
  const steps = groups.reduce((n, g) => n + g.length, 0) + (groups.length > 1 ? groups.length : 0);
  const radius = Math.min(R.most, Math.max(R.least, (steps * R.step) / (Math.PI * 2)));
  const spots: RingSpot[] = [];
  let i = 0;
  for (const g of groups) {
    for (const rune of g) {
      // Clockwise from the top, the first kind centred on it.
      const a = ((i - (groups[0]?.length ?? 1) / 2 + 0.5) / Math.max(1, steps)) * Math.PI * 2;
      spots.push({ rune, x: Math.sin(a) * radius, y: Math.cos(a) * radius });
      i++;
    }
    if (groups.length > 1) i++;
  }
  return { spots, radius };
}
