// Grapnels: a hook on a line that lands on another craft bites there, and the line hauls the two together till someone throws it off
import type { Entity, SimContext, TetherData } from '../../types';
import { thingDef } from '../../content';
import { aboard, offHull } from '../hullRoom';
import { tellAboard } from './floating';

/** Metres of line taken in a second, the shortest it is hauled to, the fastest (m/s) it draws them, and how far past its length it is torn out. */
const HAUL = 0.8;
const SHORT = 3.5;
const DRAW = 1.4;
const TORN = 6;

/** Another craft the hook lies on, and where aboard her. */
function lies(ctx: SimContext, o: Entity, own: number): TetherData['bit'] {
  for (const q of ctx.query.lively()) {
    const cd = q.craft && !q.dead && q.id !== own && Math.hypot(q.pos.x - o.pos.x, q.pos.y - o.pos.y) < 30 ? thingDef(ctx.content, q.def).craft : undefined;
    if (!cd || o.z < q.z || o.z > q.z + cd.size[2] || (cd.float && offHull(q, cd, o.pos.x, o.pos.y) > 0.6)) continue;
    const deck = ctx.state.volume.floorOn(q.id, o.pos.x, o.pos.y, o.z + 0.4);
    if (!(o.z - deck < 0.5)) continue;
    const [c, s] = [Math.cos(q.angle), Math.sin(q.angle)];
    const [dx, dy] = [o.pos.x - q.pos.x, o.pos.y - q.pos.y];
    return { craft: q.id, x: cd.pivot[0] + dx * c + dy * s, y: cd.pivot[1] - dx * s + dy * c, z: o.z - q.z };
  }
  return undefined;
}

/** One tick of a craft `e`'s hook `o`: true while it holds fast to another craft. In someone's hand, or thrown overboard, it holds nothing. */
export function grapple(ctx: SimContext, o: Entity, t: TetherData, e: Entity, top: { x: number; y: number; z: number }): boolean {
  if (o.heldBy !== null || t.reel) {
    delete t.bit;
    return false;
  }
  if (!t.bit) {
    if (o.aboard === e.id || o.vz > 0.5) return false;
    t.bit = lies(ctx, o, e.id);
    if (!t.bit) return false;
    const q = ctx.state.entities.get(t.bit.craft);
    ctx.emit({ type: 'impact', entity: o.id, x: o.pos.x, y: o.pos.y, z: o.z, strength: 0.5 });
    if (q) tellAboard(ctx, q, 'A grapnel bites into her side! Pick it up and throw it off.');
    tellAboard(ctx, e, 'The grapnel bites. The line draws the two of you together.');
  }
  const b = t.bit;
  const q = ctx.state.entities.get(b.craft);
  const qd = q?.craft && !q.dead ? thingDef(ctx.content, q.def).craft : undefined;
  const c = e.craft;
  if (!q?.craft || !qd || !c) {
    delete t.bit;
    return false;
  }
  const at = aboard(q, qd, b.x, b.y);
  [o.pos.x, o.pos.y, o.z] = [at.x, at.y, q.z + b.z];
  o.vel.x = o.vel.y = o.vz = 0;
  const [dx, dy, dz] = [at.x - top.x, at.y - top.y, o.z - top.z];
  const d = Math.hypot(dx, dy, dz);
  if (d > (thingDef(ctx.content, o.def).chain ?? 12) + TORN || (q.craft.flood ?? 0) >= 1 || (c.flood ?? 0) >= 1) {
    delete t.bit;
    t.reel = true;
    return false;
  }
  c.fast = ctx.state.tick;
  t.len = Math.max(SHORT, Math.min(t.len, d + 0.5) - HAUL * ctx.dt);
  const h = Math.hypot(dx, dy);
  if (d <= t.len || h < 0.1) return true;
  // Both are drawn, the lighter the more; one tied up not at all.
  const [ux, uy] = [dx / h, dy / h];
  const need = Math.min(DRAW, (d - t.len) * 1.5) - ((c.vel.x - q.craft.vel.x) * ux + (c.vel.y - q.craft.vel.y) * uy);
  if (need <= 0) return true;
  const heft = (x: typeof qd, tied: boolean): number => (tied ? 0 : 1 / (x.float?.bears ?? 20000));
  const [wa, wb] = [heft(thingDef(ctx.content, e.def).craft ?? qd, !!c.moor), heft(qd, !!q.craft.moor)];
  if (wa + wb === 0) return true;
  c.vel.x += (ux * need * wa) / (wa + wb);
  c.vel.y += (uy * need * wa) / (wa + wb);
  q.craft.vel.x -= (ux * need * wb) / (wa + wb);
  q.craft.vel.y -= (uy * need * wb) / (wa + wb);
  return true;
}

/** The craft a craft's own hook holds fast to now. */
export function heldFast(ctx: SimContext, ship: Entity): number | undefined {
  if ((ship.craft?.fast ?? -99) < ctx.state.tick - 2) return undefined;
  for (const o of ctx.query.near(ship.pos.x, ship.pos.y, 40)) if (o.tether?.craft === ship.id && o.tether.bit) return o.tether.bit.craft;
  return undefined;
}

/** A hand of the ship's throws her hook at a spot: from where its line is made fast, in an arc that comes down there (led by how the spot moves). */
export function heave(ctx: SimContext, ship: Entity, by: Entity, to: { x: number; y: number; z: number; vx?: number; vy?: number }): boolean {
  const o = ctx.query.near(ship.pos.x, ship.pos.y, 40).find((q) => q.tether?.craft === ship.id && thingDef(ctx.content, q.def).hooks && q.heldBy === null && q.aboard === ship.id && !q.tether.bit && !q.tether.reel);
  if (!o) return false;
  const [x, y, z] = [by.pos.x, by.pos.y, by.z + 1.8];
  const d = Math.hypot(to.x - x, to.y - y);
  const t = Math.max(0.5, d / 11);
  [o.pos.x, o.pos.y, o.z, o.prev.x, o.prev.y, o.prevZ] = [x, y, z, x, y, z];
  o.vel.x = (to.x - x) / t + (to.vx ?? 0);
  o.vel.y = (to.y - y) / t + (to.vy ?? 0);
  o.vz = (to.z - z) / t + (ctx.content.rules.gravity * t) / 2;
  delete o.aboard;
  ctx.emit({ type: 'line', entity: by.id, what: 'cast', x, y, z });
  return true;
}
