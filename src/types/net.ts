import type { InputSnapshot } from './input';
import type { Heart } from './hearts';
import type { Tale } from './tales';
import type { SimEvent } from './events';
import type { Entity } from './entities';
import type { JournalEntry, Location, Quest, WeatherState } from './world';
import type { FactionId } from './defs';
import type { Making } from './player';
import type { CheatValue } from './cheats';
import type { Groups } from './groups';

/** Guest → host */
export type GuestMessage =
  /** `id` is the friend's own lasting id (kept in their browser), so their character waits for them between sessions. */
  /** `build`: which build of the game we run (net/build.ts); the host turns away another. */
  /** `cannot`: a station of this party we were sent to and could not reach (the host then carries our link there). */
  | { t: 'hello'; name: string; id?: string; making?: Making; build?: string; cannot?: string }
  /** `earlier`: the few inputs before this one again, so one lost on the fast road costs nothing. */
  /** `ack`: the newest update we have built (the host builds the next ones on it); -1 = none yet. */
  | { t: 'input'; input: InputSnapshot; earlier?: InputSnapshot[]; ack?: number }
  /** "Still here": sent on a timer, so a friend whose game is in the background is not let go. */
  | { t: 'ping'; ack?: number }
  /** Asking the host to run a debug cheat; the host decides whether friends may. */
  | { t: 'cheat'; cheat: string; value: CheatValue }
  /** The party's own business (src/party): a road whose first message is one belongs to the party layer, not to play. */
  | { t: 'party'; msg: unknown };

/** The world as a guest takes it in (built from a SnapDelta, or whole in the checks). */
export interface EntitySnapshot {
  tick: number;
  entities: Entity[];
  weather: WeatherState;
  players: Record<string, number>;
}

/** A thing as it travels: no `prev`/`prevZ` (redrawn from `pos`), and the tick it was born instead of its age. */
export type WireThing = Omit<Entity, 'prev' | 'prevZ' | 'age'> & { born: number };

/** A thing's changed fields: id, fields set (`"ai.mode"` is one field of an object field), fields gone. */
export type ThingPatch = [id: number, set: Record<string, unknown>, drop?: string[]];

/**
 * One update to one friend: only what changed since an update they said they have (`base`; -1 = from nothing).
 * `put` = things new to them (whole), `patch` = changed fields, `gone` = things out of their reach or no more.
 */
export interface SnapDelta {
  tick: number;
  base: number;
  put: WireThing[];
  patch: ThingPatch[];
  gone: number[];
  weather: WeatherState;
  players: Record<string, number>;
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
  /** The sky companies' legs (ships only, their needs left out: only the host chooses), so a friend sees far ships fly where the host's do. */
  groups?: Groups;
  /** Where the wonders' hearts are: what they do to the land, and to the wonders they left, shows for everyone. */
  hearts?: Heart[];
  /** Named pieces out in the world, so a friend can read the name on one. */
  tales?: Tale[];
}

/** Host → guest */
export type HostMessage =
  | { t: 'welcome'; playerId: string; save: Uint8Array; build?: string }
  /** Turned away at the door: the friend runs another build (`build` = the host's). */
  | { t: 'refuse'; build: string }
  | { t: 'shared'; log: SharedLog }
  | { t: 'snap'; snap: SnapDelta }
  | { t: 'events'; events: SimEvent[] }
  /**
   * Your character is in a realm another friend runs: play there (`station`, its id on the meeting server). `wait`:
   * knock there again after this long (ms), even at the same station (the party is moving a realm and will know soon).
   */
  | { t: 'go'; station: string; wait?: number }
  /** The party's own business (src/party), checked there. */
  | { t: 'party'; msg: unknown };

export type NetRole = 'solo' | 'host' | 'guest';

export interface NetStatus {
  role: NetRole;
  code: string | null;
  peers: number;
  message: string;
}
