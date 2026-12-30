// Shared helpers for the checks on wonders and their hearts: a world by a wonder, walking its ledges, counting its cells.
import { CONTENT } from '../src/content';
import { tileCode } from '../src/content/tiles';
import type { Simulation } from '../src/sim';
import { type Ledge, type MassPlan, massPlan, onLedge } from '../src/sim/massPlan';
import { type RareSpot, raresIn } from '../src/sim/world/rareSites';
import { massSeed } from '../src/sim/world/siteMass';
import { landOf } from '../src/sim/world/terrain';
import type { Entity, Heart, InputSnapshot } from '../src/types';
import { run, world } from './siteKit';

export const probe = (seed: number) => (x: number, y: number): number => landOf(seed).rawGround(x, y, 3);
export const near = (seed: number, far: number): RareSpot[] => raresIn(seed, -far, -far, far, far, probe(seed)).sort((a, b) => Math.hypot(a.cx, a.cy) - Math.hypot(b.cx, b.cy));

export const planOf = (kind: string, seed: number, s: { cx: number; cy: number }): MassPlan => {
  const def = CONTENT.structures[kind];
  if (!def?.mass) throw new Error(kind);
  return massPlan(def.name, def.mass, massSeed(seed, s.cx, s.cy));
};

/** A world standing by its nearest wonder of a kind, the wonder raised. */
export function at(kind: string, seed: number): { sim: Simulation; me: Entity; s: RareSpot; h: Heart; heart: Entity; stand: (x: number, y: number, z?: number) => void; base: number } {
  const { sim, me } = world(seed);
  const s = near(seed, 9000).find((q) => q.kind === kind);
  if (!s) throw new Error(`no ${kind} in ${seed}`);
  const stand = (x: number, y: number, z = sim.tiles.ground(x, y)): void => {
    Object.assign(me.pos, { x, y });
    me.z = z;
    me.vel.x = me.vel.y = me.vz = 0;
  };
  for (let i = 0; i < 230; i++) stand(s.cx + 40, s.cy + 80), run(sim, 1);
  const h = sim.state.hearts?.find((q) => q.seat?.cx === s.cx && q.seat.cy === s.cy);
  const heart = sim.state.entities.get(h?.id ?? -1);
  if (!h || !heart) throw new Error(`${kind}: no heart`);
  return { sim, me, s, h, heart, stand, base: Math.ceil(sim.tiles.ground(s.cx, s.cy) - 0.05) };
}
export const clear = (sim: Simulation, me: Entity): void => {
  for (const e of sim.state.entities.values()) if (e.actor && e !== me) sim.state.entities.delete(e.id);
};
export const face = (me: Entity, x: number, y: number): number => Math.atan2(y - me.pos.y, x - me.pos.x);

/** Cells of a tile round a middle, between two heights. */
export function count(sim: Simulation, cx: number, cy: number, z0: number, z1: number, tile: string, r = 24): number {
  const v = sim.state.volume;
  const code = tileCode(tile);
  let n = 0;
  for (let z = z0; z < z1; z++) for (let y = cy - r; y < cy + r; y++) for (let x = cx - r; x < cx + r; x++) if (v.shapeAt(x, y, z) && v.matAt(x, y, z) === code) n++;
  return n;
}

/** Walks (or, where the way is a gap, leaps, letting go of the jump on the way down so no glider opens and carries it past) a line of points round a middle, with nobody about to stop it. How many it reached. */
export function walk(sim: Simulation, me: Entity, s: { cx: number; cy: number }, way: readonly (readonly number[])[], ticks: number, leap?: (d: number) => boolean): number {
  let k = 0;
  for (let i = 0; i < ticks && k < way.length; i++) {
    const [x = 0, y = 0] = way[k] ?? [];
    const d = Math.hypot(s.cx + x - me.pos.x, s.cy + y - me.pos.y);
    if (d < 1.2) k++;
    else run(sim, 1, () => ({ yaw: face(me, s.cx + x, s.cy + y), forward: 1, ...(leap ? { jump: leap(d), jumpHeld: me.vz >= 0 } : {}) }) as Partial<InputSnapshot>);
    if (i % 10 === 0) clear(sim, me);
    me.hp = me.maxHp;
  }
  return k;
}

/** The way up (or down) a ledge, a point every half metre of height. */
export function ledgeWay(plan: MassPlan, n: number, from: number, to: number): [number, number][] {
  const l = plan.prims.filter((p) => p.k === 'ledge')[n] as Ledge;
  const out: [number, number][] = [];
  for (let z = from; from < to ? z <= to : z >= to; z += from < to ? 0.5 : -0.5) out.push(onLedge(l, z).slice(0, 2) as [number, number]);
  return out;
}
