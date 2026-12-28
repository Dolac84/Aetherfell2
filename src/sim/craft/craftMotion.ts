// Moves every craft by its own speed and turn, carrying whoever stands on it, and keeps its frame in the 3D layer in step
import type { CraftDef, Entity, SimContext, VolumeFrame } from '../../types';
import { slopeOf } from '../../types';
import { thingDef } from '../../content';
import { fittedAt } from '../hullRoom';

/** The craft's cells as a moving frame, put where the craft is now. */
export function frameOf(e: Entity, cd: CraftDef): VolumeFrame | null {
  const c = e.craft;
  if (!c) return null;
  const a = c.anchor;
  const [lx, ly] = cd.low ?? [0, 0];
  return { id: e.id, x0: a.x + lx, y0: a.y + ly, z0: a.z, x1: a.x + cd.size[0], y1: a.y + cd.size[1], z1: a.z + cd.size[2], px: a.x + cd.pivot[0], py: a.y + cd.pivot[1], wx: e.pos.x, wy: e.pos.y, wz: e.z, yaw: e.angle, ...(c.tilt ? { bow: c.tilt[0], side: c.tilt[1] } : {}) };
}

/** Is this world point over the craft's box (seen from above)? */
function inBox(e: Entity, cd: CraftDef, x: number, y: number): boolean {
  const c = Math.cos(e.angle);
  const s = Math.sin(e.angle);
  const dx = x - e.pos.x;
  const dy = y - e.pos.y;
  const lx = cd.pivot[0] + dx * c + dy * s;
  const ly = cd.pivot[1] - dx * s + dy * c;
  const [x0, y0] = cd.low ?? [0, 0];
  return lx >= x0 && lx < cd.size[0] && ly >= y0 && ly < cd.size[1];
}

/**
 * One tick of flight for every craft, the same on the host and in a guest's own foresight: the craft moves by the
 * speed, climb and turn its own system gave it; bodies standing on it (found before it moves) ride along, turned with
 * it; fittings and whoever works a station are set in their places aboard.
 */
export function craftMotion(ctx: SimContext): void {
  const { state, dt, content } = ctx;
  const vol = state.volume;
  // One walk over everything, once a tick: what is fixed aboard each craft and who was standing on it. Each craft then
  // looks only at these and at what is near it, so many ships cost little more than one.
  const crafts = ctx.query.lively().filter((e) => e.craft);
  if (crafts.length === 0) return;
  const fixed = new Map<number, Entity[]>();
  const was = new Map<number, Entity[]>();
  const hung = new Map<number, Entity[]>();
  for (const o of state.entities.values()) {
    if (o.ride) push(fixed, o.ride.craft, o);
    else if (o.aboard != null) push(was, o.aboard, o);
    // Holding on to a chain tied to a craft (its ladder, its anchor's): carried with that craft, not left behind as it moves.
    const tie = o.clings !== undefined && !o.dead ? state.entities.get(o.clings)?.tether?.craft : undefined;
    if (tie !== undefined && o.aboard === undefined) push(hung, tie, o);
    else if (o.hangs !== undefined) {
      // Let go: off with the speed of the craft it hung from.
      const k = o.aboard === undefined ? state.entities.get(o.hangs)?.craft : undefined;
      if (k) {
        o.vel.x += k.vel.x;
        o.vel.y += k.vel.y;
        o.vz += k.vz;
      }
      delete o.hangs;
    }
  }
  for (const e of crafts) {
    const c = e.craft;
    const cd = c ? thingDef(content, e.def).craft : undefined;
    const f0 = cd ? frameOf(e, cd) : null;
    if (!c || !cd || !f0) continue;
    if (e.dead) {
      vol.dropFrame(e.id);
      continue;
    }
    vol.setFrame(f0);
    // Whoever is inside its box, from the keel to a little over its top, is carried with it: standing, climbing stairs,
    // jumping or falling. Only what is over its own cells comes aboard (never a house's furniture the box sweeps past).
    // Their speed is their own relative to the craft; coming in they lose the craft's speed, and leaving (a jump over
    // the side, the plank) they keep it.
    const riders: Entity[] = [];
    const reach = Math.hypot(cd.size[0], cd.size[1]) + 4;
    const near = ctx.query.near(e.pos.x, e.pos.y, reach).filter((o) => o.aboard !== e.id);
    for (const o of [...(was.get(e.id) ?? []), ...near]) {
      // A thing chained to another craft is held by that one's chain, never carried off by this one's box.
      if (o === e || o.dead || o.ride || o.craft || o.heldBy !== null || o.player?.station != null || (o.tether && o.tether.craft !== e.id)) continue;
      const inBody = (c.flood ?? 0) < 1 && o.z >= e.z - 0.1 && o.z < e.z + cd.size[2] + 1.5 && inBox(e, cd, o.pos.x, o.pos.y);
      const deck = inBody && o.aboard !== e.id ? vol.floorOn(e.id, o.pos.x, o.pos.y, o.z + 0.1) : -Infinity;
      // Two hulls lying close: whoever stands on the other's deck is hers till they step up onto this one.
      // Stepped off onto a pier or the ground close by her side, with none of her under them: no longer hers.
      const off = inBody && o.aboard === e.id && ctx.tiles.loaded(o.pos.x, o.pos.y) && Math.abs(o.z - Math.max(ctx.tiles.ground(o.pos.x, o.pos.y), vol.worldTop(o.pos.x, o.pos.y))) < 0.15 && vol.floorOn(e.id, o.pos.x, o.pos.y, o.z + 0.1) < o.z - 0.3;
      const inside = inBody && !off && (o.aboard === e.id || (deck > -Infinity && !(o.aboard !== undefined && vol.floorOn(o.aboard, o.pos.x, o.pos.y, o.z + 0.1) > deck - 0.3)));
      if (inside === (o.aboard === e.id)) {
        if (inside) riders.push(o);
        continue;
      }
      // Off its ladder onto the deck its speed was already the craft's own.
      const k = o.hangs === e.id ? 0 : inside ? -1 : 1;
      o.vel.x += k * (c.vel.x - c.spin * (o.pos.y - e.pos.y));
      o.vel.y += k * (c.vel.y + c.spin * (o.pos.x - e.pos.x));
      o.vz += k * c.vz;
      if (inside) {
        o.aboard = e.id;
        riders.push(o);
      } else delete o.aboard;
    }
    c.prevYaw = e.angle;
    const ox = e.pos.x;
    const oy = e.pos.y;
    e.vel.x = 0;
    e.vel.y = 0;
    e.vz = 0;
    e.pos.x += c.vel.x * dt;
    e.pos.y += c.vel.y * dt;
    e.z += c.vz * dt;
    e.angle += c.spin * dt;
    const [up0, up1] = [slopeOf(...(c.wasTilt ?? [])), slopeOf(...(c.tilt ?? []))];
    const cs = Math.cos(c.spin * dt);
    const sn = Math.sin(c.spin * dt);
    for (const o of hung.get(e.id) ?? []) {
      o.hangs = e.id;
      if (o.aboard !== e.id) riders.push(o);
    }
    for (const o of riders) {
      // The spot they do a piece of work at goes along too, or work under way would be left behind.
      for (const p of o.actor?.working ? [o.pos, o.actor.working] : [o.pos]) {
        const rx = p.x - ox;
        const ry = p.y - oy;
        p.x = e.pos.x + rx * cs - ry * sn;
        p.y = e.pos.y + rx * sn + ry * cs;
      }
      o.z += c.vz * dt;
      if (c.tilt) {
        // The deck tips under their feet.
        const [dx, dy] = [o.pos.x - e.pos.x, o.pos.y - e.pos.y];
        const [u, v] = [dx * Math.cos(e.angle) + dy * Math.sin(e.angle), dy * Math.cos(e.angle) - dx * Math.sin(e.angle)];
        o.z += (up1[0] - up0[0]) * u + (up1[1] - up0[1]) * v;
      }
      // Things that do not steer themselves turn with it (a player's view follows their own mouse).
      if (!o.player) o.angle += c.spin * dt;
    }
    const f1 = frameOf(e, cd);
    if (f1) vol.setFrame(f1);
    for (const o of fixed.get(e.id) ?? []) {
      if (!o.ride) continue;
      const at = fittedAt(e, cd, o.ride.x, o.ride.y, o.ride.z);
      o.pos.x = at.x;
      o.pos.y = at.y;
      o.z = at.z;
      // A vane (the windsock) points downwind; anything else faces the way it was set.
      const w = state.weather.wind;
      if (!thingDef(content, o.def).vane) o.angle = e.angle + o.ride.face;
      else if (Math.hypot(w.x, w.y) > 0.2) o.angle = Math.atan2(w.y, w.x);
      o.vel.x = 0;
      o.vel.y = 0;
      o.vz = 0;
      const by = o.control?.by;
      const pl = by != null ? state.entities.get(by) : undefined;
      const st = thingDef(content, o.def).station;
      if (!pl || (pl.player ? pl.player.station !== o.id : !st?.held || !pl.crew || pl.crew.hop || pl.dead)) continue;
      // Whoever works it stands (or sits) at its seat.
      const seat = st?.seat ?? [0.9, 0];
      pl.pos.x = o.pos.x - Math.cos(o.angle) * seat[0] - Math.sin(o.angle) * seat[1];
      pl.pos.y = o.pos.y - Math.sin(o.angle) * seat[0] + Math.cos(o.angle) * seat[1];
      pl.z = o.z + (seat[2] ?? 0);
      pl.vel.x = 0;
      pl.vel.y = 0;
      pl.vz = 0;
    }
  }
}

function push(m: Map<number, Entity[]>, k: number, o: Entity): void {
  const l = m.get(k);
  if (l) l.push(o);
  else m.set(k, [o]);
}
