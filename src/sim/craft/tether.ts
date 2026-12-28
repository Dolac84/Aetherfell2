// Chains from a loose thing to a point aboard a craft (the anchor's): never longer than the chain; lying still on the ground it holds the craft; a call or winch winds it in
import type { CraftDef, Entity, SimContext, ThingId } from '../../types';
import { thingDef } from '../../content';
import { aboard, fittedAt } from '../hullRoom';
import { grapple } from './grapnel';
import { landNet } from './netting';

/**
 * Each tick, after the crafts have worked out their speed and before they move: every chained thing learns where its
 * tie is in the world (`top`, for climbing and drawing). If the chain is pulled taut, a thing lying still (an anchor on
 * the ground) holds the craft: it cannot move further off, is drawn back and swings its bow toward the anchor. Anything else swings in on the chain: a
 * falling or dangling anchor, or whoever carries it, is held at the chain's length.
 */
export function holdChains(ctx: SimContext): void {
  const { state, content } = ctx;
  for (const o of state.entities.values()) {
    const t = o.tether;
    if (!t) continue;
    if (t.craft === undefined) {
      t.top = { x: t.x, y: t.y, z: t.z };
      continue;
    }
    const e = state.entities.get(t.craft);
    const c = e?.craft;
    const cd = e && c && !e.dead ? thingDef(content, e.def).craft : undefined;
    if (!e || !c || !cd || o.dead) {
      delete o.tether;
      continue;
    }
    const top = fittedAt(e, cd, t.x, t.y, t.z);
    t.top = top;
    // A fixed fitting's line (a rope ladder) only hangs there: it never holds the craft.
    if (o.ride) continue;
    const def = thingDef(content, o.def);
    if (def.hooks && grapple(ctx, o, t, e, top)) continue;
    const dx = o.pos.x - top.x;
    const dy = o.pos.y - top.y;
    const dz = o.z - top.z;
    const d = Math.hypot(dx, dy, dz);
    if (t.reel) {
      // Wound in: the chain shortens, dragging and lifting the thing up to its tie; close (or stuck under the hull), it is stowed.
      t.len = Math.max(0.5, Math.min(t.len, d) - (cd.reel ?? 4) * ctx.dt);
      if (d < 2 || t.len <= 0.5) {
        if (def.nets) landNet(ctx, e, o);
        stow(ctx, e, cd, o);
        continue;
      }
    }
    const holder = o.heldBy !== null ? state.entities.get(o.heldBy) : undefined;
    // A hook with no hold drags, and a net tows: only an anchor holds.
    const lying = !def.hooks && !def.nets && !t.reel && !holder && o.vz === 0 && Math.hypot(o.vel.x, o.vel.y) < 0.05;
    const h = Math.hypot(dx, dy);
    if (lying && d > t.len - 1 && h > 0.01) {
      // A taut chain swings the bow round toward the anchor, so it leads ahead and not under the hull.
      const off = Math.atan2(o.pos.y - e.pos.y, o.pos.x - e.pos.x) - e.angle;
      c.spin += Math.max(-0.25, Math.min(0.25, Math.atan2(Math.sin(off), Math.cos(off)) * 0.5));
    }
    if (d <= t.len) continue;
    const ux = dx / d;
    const uy = dy / d;
    const uz = dz / d;
    const over = d - t.len;
    if (lying) {
      // Held: no speed away from the anchor, and a pull back toward it along the ground.
      const away = -(c.vel.x * ux + c.vel.y * uy + c.vz * uz);
      if (away > 0) {
        c.vel.x += ux * away;
        c.vel.y += uy * away;
        c.vz += uz * away;
      }
      if (h > 0.01) {
        // At most this speed toward it (added each tick it would fling a resting ship off at tens of m/s).
        const pull = Math.min(3, over * 2);
        const toward = (c.vel.x * dx + c.vel.y * dy) / h;
        if (toward < pull) {
          c.vel.x += (dx / h) * (pull - toward);
          c.vel.y += (dy / h) * (pull - toward);
        }
      }
      continue;
    }
    // Swinging in: the thing itself, or the one carrying it (held back along the ground).
    const b = holder ?? o;
    b.pos.x -= ux * over;
    b.pos.y -= uy * over;
    if (!holder) b.z -= uz * over;
    const out = b.vel.x * ux + b.vel.y * uy + (holder ? 0 : b.vz * uz);
    if (out > 0) {
      b.vel.x -= ux * out;
      b.vel.y -= uy * out;
      if (!holder) b.vz -= uz * out;
    }
  }
}

/** Starts winding every loose chained thing of a craft (or only those of one kind) that is off it or in someone's hands back aboard. */
export function haulIn(ctx: SimContext, e: Entity, only?: ThingId): void {
  for (const o of ctx.state.entities.values()) {
    if (o.dead || o.tether?.craft !== e.id || (only !== undefined && o.def !== only) || o.ride || o.tether.reel || (o.aboard === e.id && o.heldBy === null)) continue;
    const holder = o.heldBy !== null ? ctx.state.entities.get(o.heldBy) : undefined;
    if (holder?.actor?.holding === o.id) holder.actor.holding = null;
    o.heldBy = null;
    o.tether.reel = true;
  }
}

/** Someone at a cleat or a net's drum `t`: what it lets go (`thing`), lying aboard, goes over the side on its chain; out already, it is wound back in. */
export function letGo(ctx: SimContext, pl: Entity, t: Entity, thing: ThingId): void {
  const e = t.ride ? ctx.state.entities.get(t.ride.craft) : undefined;
  const cd = e ? thingDef(ctx.content, e.def).craft : undefined;
  if (!e || !cd) return;
  const o = [...ctx.state.entities.values()].find((q) => !q.dead && !q.ride && q.def === thing && q.tether?.craft === e.id);
  if (!o?.tether) {
    ctx.emit({ type: 'notice', player: pl.id, text: `Her ${thingDef(ctx.content, thing).name} is gone.` });
    return;
  }
  const out = o.aboard !== e.id && o.heldBy === null;
  if (o.tether.reel) return;
  if (out) haulIn(ctx, e, thing);
  else {
    const holder = o.heldBy !== null ? ctx.state.entities.get(o.heldBy) : undefined;
    if (holder?.actor?.holding === o.id) holder.actor.holding = null;
    o.heldBy = null;
    // Over the nearer side of its tie, clear of the hull; a net over the stern.
    const box = cd.float?.keel ?? [0, 0, cd.size[0], cd.size[1]];
    const at = thingDef(ctx.content, thing).nets ? aboard(e, cd, box[0] - 1.5, cd.pivot[1]) : aboard(e, cd, o.tether.x, o.tether.y < cd.pivot[1] ? box[1] - 0.8 : box[3] + 0.8);
    o.pos.x = o.prev.x = at.x;
    o.pos.y = o.prev.y = at.y;
    o.z = o.prevZ = e.z + o.tether.z;
    o.vel.x = e.craft?.vel.x ?? 0;
    o.vel.y = e.craft?.vel.y ?? 0;
    o.vz = -1;
    delete o.aboard;
  }
  ctx.emit({ type: 'station', entity: pl.id, station: t.id, act: out ? 'weigh' : 'drop' });
}

/** Wound all the way in: set back where it was fitted, its chain paid out to full length again. */
function stow(ctx: SimContext, e: Entity, cd: CraftDef, o: Entity): void {
  const f = cd.fittings.find((g) => g.thing === o.def && g.tie);
  if (o.tether) {
    delete o.tether.reel;
    o.tether.len = thingDef(ctx.content, o.def).chain ?? 10;
  }
  if (!f) return;
  const at = aboard(e, cd, f.at[0], f.at[1]);
  o.pos.x = o.prev.x = at.x;
  o.pos.y = o.prev.y = at.y;
  o.z = o.prevZ = e.z + f.at[2];
  o.vel.x = o.vel.y = o.vz = 0;
  o.aboard = e.id;
  o.angle = e.angle + (f.face ?? 0);
}
