// Holes between the realms: whatever drops into one falls on into the realm beneath, whoever flies up a shaft comes out on the land
import { landRealm } from './homes';
import { latticeRealm, thingDef } from '../content';
import type { Departure, Entity, RealmId, SimContext, TravelTicket } from '../types';
import type { SpatialHash } from './physics';
import { emptyRealm } from './world/realms';
import { shaftTop, skylightsNear } from './world/skylights';

/** Over a tile with no floor (`TileInfo.drops`) and below the ground round it: gone from this realm. */
const fallen = (ctx: SimContext, e: Entity): boolean => !!ctx.tiles.info(e.pos.x, e.pos.y).drops && e.z < ctx.tiles.ground(e.pos.x, e.pos.y);

/**
 * Each tick, before the ways are taken. A traveller goes as by any way (a `through` ticket: only whoever is in the hole
 * is taken, still falling). Anything else goes alone, with what it holds: into the realm set aside here, or, where the
 * party may part (`out`), handed over for whoever runs that realm.
 */
export function fallThrough(ctx: SimContext, query: SpatialHash, out?: Departure[]): void {
  const { state, content } = ctx;
  const below = latticeRealm(content);
  if (below === undefined) return;
  if (state.realm === below) {
    for (const id of Object.values(state.players)) {
      const e = state.entities.get(id);
      if (!e || e.dead || e.vz <= 0 || e.player?.cheats?.noclip) continue;
      const s = skylightsNear(state.seed, e.pos.x, e.pos.y, 12)[0];
      if (s && e.z > shaftTop(s)) take(ctx, landRealm(content), e);
    }
    return;
  }
  const gone: Entity[] = [];
  for (const e of query.lively()) {
    if (e.dead || e.heldBy !== null || e.seat !== undefined || e.aboard != null || e.projectile || e.player?.cheats?.noclip) continue;
    if (thingDef(content, e.def).body.ghost || !fallen(ctx, e)) continue;
    if (e.player) take(ctx, below, e);
    else gone.push(e);
  }
  for (const e of gone) {
    // Its rider is thrown out of the saddle and falls by themselves.
    for (const r of query.near(e.pos.x, e.pos.y, 2)) if (r.seat === e.id) {
      delete r.seat;
      r.vz = e.vz;
    }
    send(ctx, below, e, out);
  }
  if (gone.length) query.rebuild(state.entities.values());
}

function take(ctx: SimContext, to: RealmId, e: Entity): void {
  const q = ctx.state.queues.travel;
  const with_ = q.find((t) => t.through && t.to === to && Math.hypot(t.x - e.pos.x, t.y - e.pos.y) < 8);
  if (with_) with_.through?.push(e.id);
  else q.push({ to, x: e.pos.x, y: e.pos.y, by: e.id, through: [e.id] });
}

function send(ctx: SimContext, to: RealmId, e: Entity, out?: Departure[]): void {
  const { state } = ctx;
  const things = [e];
  for (const o of state.entities.values()) if (o.heldBy === e.id && !o.player) things.push(o);
  if (e.npc) e.npc.realm ??= state.realm;
  for (const o of things) state.entities.delete(o.id);
  const ticket: TravelTicket = { to, x: e.pos.x, y: e.pos.y, by: e.id, through: things.map((o) => o.id) };
  const dep: Departure = { ticket, from: state.realm, tick: state.tick, players: {}, things };
  if (out) out.push(dep);
  else fallInto(ctx.state, dep);
}

/** Things fallen into a realm set aside: they hang at the top of its shaft and come down as soon as someone is there. */
export function fallInto(state: SimContext['state'], d: Departure): void {
  for (const e of d.things) comeThrough(state.seed, e, null);
  (state.stash[d.ticket.to] ??= emptyRealm(state.tick)).entities.push(...d.things);
}

/** Set at the far end of the hole with its speed kept: at the top of the shaft below, or (`ground`) at the pit on the land. */
export function comeThrough(seed: number, e: Entity, ground: number | null): void {
  const s = skylightsNear(seed, e.pos.x, e.pos.y, 12).sort((a, b) => Math.hypot(a.cx - e.pos.x, a.cy - e.pos.y) - Math.hypot(b.cx - e.pos.x, b.cy - e.pos.y))[0];
  const step = e.z - e.prevZ;
  e.z = ground !== null ? ground + 0.3 : s ? shaftTop(s) : e.z;
  e.prevZ = e.z - step;
}
