// How things that never walk (props, chests, bells, levers) rock when something is done to them, and how hung ones swing in the wind
import type { PropRockDef } from '../types';

/** Each happening that rocks a thing: `who` names the event's field holding it, `lean` its first throw at the top (share of its height) for one of `ROCK.mass` kg. */
export const PROP_ROCKS: readonly PropRockDef[] = [
  { on: 'hit', who: 'target', lean: 0.13, secs: 0.7 },
  { on: 'containerOpened', who: 'entity', lean: 0.07, secs: 0.5 },
  { on: 'storeOpened', who: 'entity', lean: 0.05, secs: 0.5 },
  { on: 'switched', who: 'entity', lean: 0.06, secs: 0.6 },
  { on: 'station', who: 'station', lean: 0.05, secs: 0.6 },
  { on: 'rung', who: 'bell', lean: 0.09, secs: 2.6 },
  { on: 'locked', who: 'entity', lean: 0.04, secs: 0.35 },
];

/**
 * `mass`: heavier things rock less and slower (by the power `heavy`), at `hz` beats a second. No two times are the same: throw
 * and beat vary by `vary`. `wind`: how far a hung thing (`ThingDef.hangs`) swings at its foot in a wind of `full` m/s, `still` of that indoors and in a calm.
 */
export const ROCK = { mass: 30, heavy: 0.3, hz: 4.2, vary: 0.35, most: 0.2, wind: 0.3, full: 12, still: 0.08 } as const;
