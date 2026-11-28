import type { InputSnapshot } from './input';
import type { SimEvent } from './events';
import type { Entity } from './entities';
import type { JournalEntry, Location, Quest, WeatherState } from './world';
import type { FactionId } from './defs';
import type { CheatValue } from './cheats';

/** Guest → host */
export type GuestMessage =
  /** `id` is the friend's own lasting id (kept in their browser), so their character waits for them between sessions. */
  | { t: 'hello'; name: string; id?: string }
  | { t: 'input'; input: InputSnapshot }
  /** "Still here": sent on a timer, so a friend whose game is in the background is not let go. */
  | { t: 'ping' }
  /** Asking the host to run a debug cheat; the host decides whether friends may. */
  | { t: 'cheat'; cheat: string; value: CheatValue };

/** Compact per-entity snapshot streamed host → guests. Entities are sent whole for now (lean first). */
export interface EntitySnapshot {
  tick: number;
  entities: Entity[];
  weather: WeatherState;
  players: Record<string, number>;
  /** The world's own state at `tick`: what is alight, soaked, warm, changing by itself and worn. */
  world?: WorldSnapshot;
}

/**
 * The party's shared record, sent to friends whenever part of it changes: new journal lines (from
 * `journalFrom` on), quests, known places and how factions feel. Missing parts did not change.
 */
export interface SharedLog {
  journalFrom: number;
  journal: JournalEntry[];
  quests?: Quest[];
  nextQuestId?: number;
  locations?: Location[];
  factions?: Record<FactionId, Record<FactionId, number>>;
}

/**
 * The world's own state, apart from its entities: what is on fire, what is soaked, what is warm and
 * what will change by itself. Packed keys (`packKey`), so a tile costs one number per set, not a pair.
 */
export interface WorldSnapshot {
  tick: number;
  /** Tile keys currently on fire. Drives the fire light and the embers on a guest's screen. */
  burning: number[];
  /** Tile keys whose own dampness is drying out. */
  damp: number[];
  /** Spot key → degrees, for spots warmer or colder than their surroundings. */
  temp: [number, number][];
  /** Tile keys that change by themselves (ash greening over) → the tick each turns. */
  later: [number, number][];
  /** Damage taken by breakable tiles: tile key → wear. */
  wear: [number, number][];
}

/**
 * Host → guest
 *
 * The world's own state rides inside `EntitySnapshot.world` rather than in a message of its own: one
 * deflate stream instead of two, and the two are then always from the same tick, so a guest cannot
 * see a body standing in a fire it has not been told about.
 */
export type HostMessage =
  | { t: 'welcome'; playerId: string; save: Uint8Array }
  | { t: 'shared'; log: SharedLog }
  | { t: 'snap'; snap: EntitySnapshot }
  | { t: 'events'; events: SimEvent[] };

export type NetRole = 'solo' | 'host' | 'guest';

export interface NetStatus {
  role: NetRole;
  code: string | null;
  peers: number;
  message: string;
}
