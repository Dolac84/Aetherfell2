// What the co-op session and its guest link share: the timings from `rules.coop`, and what the game handles.
import type { EntitySnapshot, SharedLog, SimEvent } from '../types';

/** Co-op timings (seconds) and tries, set from `rules.coop`. */
export interface CoopTimes {
  /** A friend whose game sends nothing for this long is let go. */
  timeout: number;
  /** Extra time a newly joined friend has before that, while their game builds the world. */
  loadGrace: number;
  /** How long a guest waits for the host's world before giving up. */
  joinWait: number;
  /** How many times a guest that was playing tries to rejoin after losing the host. */
  retries: number;
}

export interface GuestHandlers {
  welcome(playerId: string, save: Uint8Array): void;
  snapshot(snap: EntitySnapshot): void;
  events(events: SimEvent[]): void;
  /** The party's journal, quests, places and faction feelings changed. */
  shared(log: SharedLog): void;
}
