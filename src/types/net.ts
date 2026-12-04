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
  | { t: 'cheat'; cheat: string; value: CheatValue }
  /** "I have lost the thread of your updates: send a whole picture next time." */
  | { t: 'resync' };

/** Compact per-entity snapshot streamed host → guests. */
export interface EntitySnapshot {
  tick: number;
  entities: Entity[];
  weather: WeatherState;
  players: Record<string, number>;
}

/**
 * What goes on the wire for one friend's snapshot. An entity is its own JSON text (the same bytes a whole
 * snapshot used to carry), so a delta can name just the ones that changed instead of repeating every entity
 * ten times a second. Both forms end with the friend holding exactly what `snapshotFor` gave the host.
 */
export type SnapWire =
  /** A whole picture: every entity in reach. */
  | { t: 'snap'; tick: number; entities: string[]; weather: WeatherState; players: Record<string, number> }
  /** Only the changes since the picture at `from`: `up` replaces or adds, `gone` removes. */
  | { t: 'snapd'; from: number; tick: number; up: string[]; gone: number[]; weather: WeatherState; players: Record<string, number> };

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

/** Host → guest */
export type HostMessage =
  | { t: 'welcome'; playerId: string; save: Uint8Array }
  | { t: 'shared'; log: SharedLog }
  | { t: 'snap'; snap: EntitySnapshot }
  /** A keyframe or a delta of the snapshot stream (see SnapWire): the guest rebuilds the picture from these. */
  | { t: 'wire'; wire: SnapWire }
  | { t: 'events'; events: SimEvent[] };

export type NetRole = 'solo' | 'host' | 'guest';

export interface NetStatus {
  role: NetRole;
  code: string | null;
  peers: number;
  message: string;
}
