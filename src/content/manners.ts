// How individuals carry themselves: small lasting differences in every body's walk, stoop and strokes, picked with its shape
/**
 * Ranges a body's own manner is drawn from. `stride`: how far legs and arms swing as it walks. `bounce`: its rise and fall. `reach`: how
 * big its strokes and gestures are (both arms alike, so hands stay on what they hold). `bend`: how deep the back bends into them.
 * `stoop` / `nod`: a standing lean of back and head (degrees, minus = back) for bodies that go upright.
 */
export const MANNERS = {
  stride: [0.82, 1.2],
  bounce: [0.6, 1.5],
  reach: [0.92, 1.08],
  bend: [0.78, 1.2],
  stoop: [-3, 6],
  nod: [-6, 7],
} as const satisfies Record<string, readonly [number, number]>;

export type Manner = Record<keyof typeof MANNERS, number>;

/** The manner of the individual whose shape grew from `pick` (0..1 for each trait's index). */
export function mannerOf(pick: (trait: number) => number): Manner {
  const out = { stride: 1, bounce: 1, reach: 1, bend: 1, stoop: 0, nod: 0 };
  (Object.keys(MANNERS) as (keyof Manner)[]).forEach((k, i) => {
    const [a, b] = MANNERS[k];
    out[k] = a + (b - a) * pick(i);
  });
  return out;
}
