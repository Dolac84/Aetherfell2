// Puts one thing in the world at a spot on the ground (never inside the floor beneath it).
import type { Entity, SimContext, SpawnInit } from '../../types';
import { thingDef } from '../../content';


/** Spawns `thing` at (x, y) standing on the floor there, never inside it (a house floor or a plinth over the ground). */
export function place(ctx: SimContext, thing: string, x: number, y: number, init: SpawnInit = {}): Entity {
  // On the floor here, never inside it (a house floor or a plinth over the ground).
  const z = ctx.state.volume.standAt(x, y, ctx.tiles.ground(x, y), thingDef(ctx.content, thing).body.height);
  return ctx.spawn(thing, x, y, { z, prevZ: z, ...init });
}
