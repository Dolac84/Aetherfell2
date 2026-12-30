// When a hand's deed meets the thing and when the hand is free of it (rows: handDeeds.ts): one reckoning for what is seen, heard and drawn
import type { HandDeedDef } from '../types';

/** Seconds of reach before it has hold. */
export const reachOf = (d: HandDeedDef): number => d.keys[0]?.secs ?? 0;

/** Seconds after that before the hand may leave for something else: the work done on the thing itself. */
export function workOf(d: HandDeedDef): number {
  let n = 0;
  for (const k of d.keys.slice(1)) {
    if (!k.spot) break;
    n += k.secs;
  }
  return n;
}
