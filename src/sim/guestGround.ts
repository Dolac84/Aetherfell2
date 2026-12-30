// A guest's copy of the world: ground round and ahead of its own traveller is built a little each tick, the way the host builds it
import type { SimState, Vec2 } from '../types';
import { CONTENT } from '../content';
import type { Terrain, WorldTiles } from './world';
import { loadAhead } from './world/worldLoad';

/** Without this a guest built each new chunk whole the moment anything touched it, a stall every few steps on fresh land. */
export class GuestGround {
  private was = new Map<number, Vec2>();

  ready(sim: { state: SimState; tiles: WorldTiles; terrain: Terrain }, playerId: string): void {
    const id = sim.state.players[playerId];
    const e = id !== undefined ? sim.state.entities.get(id) : undefined;
    if (!e) return;
    const ch = CONTENT.rules.chunks;
    for (const _ of loadAhead(sim.state, [e], sim.tiles, ch.ahead, ch.lead, { left: ch.rows, warm: sim.terrain }, this.was)) continue;
  }
}
