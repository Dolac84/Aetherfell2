// How deep the ground sinks inside a passage's walls (a barrow): one rule for the chunks and the drawn land.
import { CONTENT } from '../../content';
import { structuresIn, type SiteLayout } from './sites';
import type { PlannedStructure } from '../../types';

/** Metres the ground sinks inside this structure's wall ring (0 if it is no passage). */
export function passageDepth(st: PlannedStructure): number {
  const P = CONTENT.structures[st.id]?.passage;
  return P ? P.down[0] + P.down[1] + 3 : 0;
}

/** How far the ground corner (x, y) sinks: inside a passage's wall ring, below its lowest floor. */
export function passageSink(sites: readonly SiteLayout[], x: number, y: number): number {
  let sink = 0;
  for (const site of sites) {
    for (const st of structuresIn(site, x - 1, y - 1, x, y)) {
      if (x < st.x + 1 || x > st.x + st.fx - 1 || y < st.y + 1 || y > st.y + st.fy - 1) continue;
      sink = Math.max(sink, passageDepth(st));
    }
  }
  return sink;
}
