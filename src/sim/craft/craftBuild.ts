// Makes a craft: its hull cells written into a quiet corner of the 3D layer and its fittings set aboard
import type { Content, CraftDef, Entity, SimContext, ThingId } from '../../types';
import { thingDef } from '../../content';
import { hullLaid, hullOf, planCells } from '../hulls';
import { aboard } from '../hullRoom';

/** Lays and lists one kind's hull ahead of need (a step each, as a world starts), so no ship's coming is felt. */
export function warmHulls(ctx: SimContext): void {
  for (const cd of crafts(ctx.content)) {
    if (hullLaid(cd)) continue;
    planCells(cd, ctx.state.volume);
    return;
  }
}

const craftsOf = new WeakMap<Content, CraftDef[]>();
function crafts(content: Content): CraftDef[] {
  let all = craftsOf.get(content);
  if (!all) craftsOf.set(content, (all = Object.values(content.things).flatMap((t) => (t.craft ? [t.craft] : []))));
  return all;
}

/** Builds a craft of this kind at a world spot, facing `yaw`. Its cells live at the dock (rules.crafts) and fly as one frame. */
export function buildCraft(ctx: SimContext, thing: ThingId, x: number, y: number, z: number, yaw: number): Entity | null {
  const cd = thingDef(ctx.content, thing).craft;
  if (!cd) return null;
  const e = ctx.spawn(thing, x, y, { z, prevZ: z, angle: yaw });
  fitOut(ctx, e, cd);
  return e;
}

/** Sets up a craft only just made (by a builder's yard, a place's moorings, a crew's coming): its cells laid in a dock slot of its own, its fittings aboard. */
export function fitOut(ctx: SimContext, e: Entity, cd: CraftDef): void {
  const a = freeSlot(ctx, e);
  const yaw = e.angle;
  const z = e.z;
  e.craft = { anchor: a, vel: { x: 0, y: 0 }, vz: 0, spin: 0, prevYaw: yaw, goal: null, ...(e.craft?.moor ? { moor: e.craft.moor } : {}), ...(e.craft?.flood ? { flood: e.craft.flood } : {}) };
  const vol = ctx.state.volume;
  // The slot may have held a bigger ship once: clear room for the biggest kind there is, whole bricks of it (no two slots share one).
  const [lo, hi] = slotRoom(ctx.content);
  vol.clearBox(a.x + (lo[0] & ~15), a.y + (lo[1] & ~15), a.z, a.x + ((hi[0] + 15) & ~15), a.y + ((hi[1] + 15) & ~15), a.z + ((hi[2] + 15) & ~15));
  // Slots stand on whole bricks (rules.crafts), so the finished hull is copied in rather than laid cell by cell.
  vol.stamp(hullOf(cd, vol), a.x >> 4, a.y >> 4, a.z >> 4);
  for (const f of cd.fittings) {
    const at = aboard(e, cd, f.at[0], f.at[1]);
    const o = ctx.spawn(f.thing, at.x, at.y, { z: z + f.at[2], prevZ: z + f.at[2], angle: yaw + (f.face ?? 0) });
    // Loose things lie aboard and ride along like anyone on deck; the rest are fixed in place.
    if (!f.loose) o.ride = { craft: e.id, x: f.at[0], y: f.at[1], z: f.at[2], face: f.face ?? 0 };
    if (f.tie) o.tether = { craft: e.id, x: f.tie[0], y: f.tie[1], z: f.tie[2], len: thingDef(ctx.content, f.thing).chain ?? 10 };
    if (o.control && f.fill) o.control.v = f.fill;
  }
}

/** The first dock slot no living craft holds (rows of `row`, `spacing` apart), so two ships never share their cells. */
function freeSlot(ctx: SimContext, self: Entity): { x: number; y: number; z: number } {
  const { dock, spacing, row } = ctx.content.rules.crafts;
  const used = new Set<number>();
  for (const o of ctx.state.entities.values()) {
    if (o === self || o.dead || !o.craft || o.craft.bare) continue;
    used.add(Math.round((o.craft.anchor.x - dock.x) / spacing) + Math.round((o.craft.anchor.y - dock.y) / spacing) * row);
  }
  let i = 0;
  while (used.has(i)) i++;
  return { x: dock.x + (i % row) * spacing, y: dock.y + Math.floor(i / row) * spacing, z: dock.z };
}

/** The box (from the anchor) that holds every kind of craft: what a slot clears before a ship is built in it. */
function slotRoom(content: Content): [[number, number], [number, number, number]] {
  const lo: [number, number] = [0, 0];
  const hi: [number, number, number] = [0, 0, 0];
  for (const cd of crafts(content)) {
    lo[0] = Math.min(lo[0], cd.low?.[0] ?? 0);
    lo[1] = Math.min(lo[1], cd.low?.[1] ?? 0);
    for (let k = 0; k < 3; k++) hi[k] = Math.max(hi[k] ?? 0, cd.size[k] ?? 0);
  }
  return [lo, hi];
}
