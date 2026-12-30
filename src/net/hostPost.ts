// The host's word to its friends after each tick: events, gathered tile changes, world updates and the shared record
import type { SimEvent, SimState, Vec2 } from '../types';
import { SharedLogTracker, packFast } from './messages';
import { FriendFeed, ThingBook } from './feed';
import type { Road } from './roads';

/** Snapshots go out every this many ticks (events every tick). */
export const SNAP_EVERY = 2;

export interface Guest {
  /** Both roads to this friend (roads.ts): the sure one for joining, presses, events, the shared record; the fast one for movement and updates. */
  road: Road;
  playerId: string;
  heard: number;
  /** What this friend has been sent and has said it has (each update carries only what changed since). */
  feed: FriendFeed;
}

/** What a host sends its friends: gathered once, packed once, shared by every friend's feed. */
export class HostPost {
  private shared = new SharedLogTracker();
  /** Everything any friend may be sent, recorded once per update for all of them. */
  private book = new ThingBook();
  /** Tile changes gathered between snapshots; only the latest state of each tile is sent. */
  private tiles = new Map<string, SimEvent>();

  clear(): void {
    this.tiles.clear();
  }

  send(state: SimState, events: SimEvent[], guests: ReadonlyMap<string, Guest>, snapTick: boolean): void {
    // Tile changes (a big fire makes hundreds) wait for the next snapshot and are sent once per tile.
    const now: SimEvent[] = [];
    for (const e of events) {
      if (e.type === 'tileChanged') this.tiles.set(`${e.x},${e.y}`, e);
      else if (e.type === 'volumeChanged') this.tiles.set(`b${e.brick.bx},${e.brick.by},${e.brick.bz}`, e);
      else now.push(e);
    }
    if (snapTick && this.tiles.size) {
      now.push(...this.tiles.values());
      this.tiles.clear();
    }
    if (now.length) {
      // Packed once for everyone (a big fire's tile changes shrink several times over).
      const msg = packFast({ t: 'events', events: now });
      for (const g of guests.values()) if (g.road.open) g.road.send(msg);
    }
    if (!snapTick) return;
    const centers: Vec2[] = [];
    for (const g of guests.values()) {
      const id = state.players[g.playerId];
      const e = id !== undefined ? state.entities.get(id) : undefined;
      if (e) centers.push(e.pos);
    }
    this.book.refresh(state, centers);
    // A friend whose line is still busy with the last one skips this one: the next carries its changes too.
    for (const g of guests.values()) {
      const room = { fast: g.road.fastReady, sure: g.road.hasRoom() };
      const up = g.feed.next(this.book, state, g.playerId, room);
      if (!up) continue;
      if (!up.sure && g.road.sendFast(up.bytes)) continue;
      if (!g.road.open) continue;
      g.road.send(up.bytes);
      g.feed.wentSure(up.tick);
    }
    const log = this.shared.next(state);
    if (log) {
      const m = packFast({ t: 'shared', log });
      for (const g of guests.values()) if (g.road.open) g.road.send(m);
    }
  }
}
