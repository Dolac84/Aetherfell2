// Raids as data: bands that waylay travellers on the roads, or fall on a settlement to fight, rob and burn.
import type { ItemId, SiteId, ThingId } from './ids';

/**
 * A kind of raid (content/raids.ts, run by sim/world/raids.ts). A band of `band` gathers out of sight, `from` metres off,
 * and makes for its mark: a traveller on the road (`road`), or the middle of a lived-in place (`place`). On the way and
 * there they fight whoever they hate, smash and rob what holds loot, and with `kindle` set things alight. After `minutes`
 * the survivors make off the way they came. How often: `perDay` chances in a whole day, by day and by night.
 */
export interface RaidDef {
  name: string;
  /** A note it leaves on the record of the place it falls on (content/places.ts). */
  note?: string;
  /** What it falls on: a traveller on a way between places, or a lived-in place. */
  mark: 'road' | 'place' | 'home';
  /** Home raids: a home drawing just the raids of `perDay` keeps this many stacks of goods; more draw more, up to `most` times. `away`: days a home stood empty count at most this far. */
  rich?: { stacks: number; most: number; away: number };
  /** Place raids: the kinds of place it falls on. */
  sites?: readonly SiteId[];
  /** Road raids: the grades of way (content/world.ts `roads.grades`) it lies in wait on, and how far clear of lived-in places. */
  ways?: { grades: readonly string[]; clear: number };
  perDay: { day: number; night: number };
  /** Who comes: each kind of person and how many, [low, high]. */
  band: readonly { thing: ThingId; count: readonly [number, number] }[];
  /** Metres off the traveller (road) or past the place's edge (place; below 0 inside it, over a city's wall) where the band gathers, [low, high]. */
  from: readonly [number, number];
  /** Game minutes before the survivors make off. */
  minutes: number;
  /** Starts only while no more than this many of the band's kind are already within 120 m. */
  crowd: number;
  /** One of them bears this and blows it as they come. */
  horn?: ItemId;
  /** What the journal says as it begins: {place} is the place's name. */
  word?: string;
}
