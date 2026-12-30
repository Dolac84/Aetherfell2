// Shared helpers for the checks on hearts: a bare field with a heart's land over it, and what is seen, heard and told there.
import { tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import type { Simulation } from '../src/sim';
import type { Entity, Heart, InputSnapshot, SimContext, SimEvent } from '../src/types';
import { emptyInput, shapeByte } from '../src/types';
import { arena, nextSeq, world } from './smokeKit';

/** A wide level place. */
export const [CX, CY] = [17040, 17160];
export type Made = { sim: Simulation; me: Entity; ctx: SimContext; g: number; heart: (thing: string, high?: number, off?: number) => Heart };

/** Flat bare ground far from anything, with nothing that wanders, and a heart's land laid over it by name. */
export function field(): Made {
  const { sim, me } = world();
  arena(sim, me, CX, CY);
  sim.state.weather.time = 0.5;
  sim.state.hearts = [];
  const heart = (thing: string, high = 0, off = 0): Heart => {
    const h: Heart = { thing, x: me.pos.x + off, y: me.pos.y, z: me.z + high, high, away: true };
    sim.state.hearts?.push(h);
    return h;
  };
  return { sim, me, ctx: (sim as unknown as { ctx: SimContext }).ctx, g: Math.round(me.z), heart };
}
/** Steps the world, and gives back all that happened. */
export const watch = (sim: Simulation, ticks: number, each?: (i: number) => Partial<InputSnapshot> | undefined, who = 'local'): SimEvent[] => {
  const out: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.enqueue({ type: 'input', playerId: who, input: { ...emptyInput(nextSeq(), 0), ...(each?.(i) ?? {}) } });
    out.push(...sim.step());
  }
  return out;
};
export const put = (e: Entity, x: number, y: number, z = e.z): void => {
  Object.assign(e.pos, { x, y });
  Object.assign(e.prev, { x, y });
  e.z = e.prevZ = z;
  e.vel.x = e.vel.y = e.vz = 0;
};
export const wall = (sim: Simulation, x: number, y: number, z: number, tile = 'stoneWall'): void => void sim.state.volume.set(x, y, z, shapeByte(shapeId('cube'), 0), tileCode(tile));
export const acts = (ev: SimEvent[], act: string): number => ev.filter((e) => e.type === 'heart' && e.act === act).length;
export const said = (ev: SimEvent[]): string[] => ev.flatMap((e) => (e.type === 'notice' ? [e.text] : []));
