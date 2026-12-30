// A travelling group's ship's company near a traveller, in the air or at sea: who is aboard and ashore, their goods shared out and gathered in, time to leave, and the whole of it a record again
import type { CraftDef, Entity, Group, SimContext } from '../../types';
import { thingDef } from '../../content';
import { weatherbound } from '../adrift';
import { finish, legTicks, lose, waitsForFare } from '../groupClock';
import { pool } from '../delving';
import { dealAt, endDeals, gather, goodsOf, handOut } from '../groupGoods';
import { wrecked } from './craftWreck';

/** Metres from a set-down ship to a place's square its hands still walk into; from a boat's landing, out on its pier or beach. */
const INTO = 260;
const LANDED = 520;
/** Nearer than this one of hers is as good as aboard (m). */
const NEARLY = 35;

/** A ship's company: whoever keeps a post of hers and lives. */
export function handsOf(ctx: SimContext, ship: Entity): Entity[] {
  const out: Entity[] = [];
  for (const o of ctx.state.entities.values()) if (o.crew?.craft === ship.id && !o.dead) out.push(o);
  return out;
}

/** Set down there: the journey's `ashore` posts go ashore, toward the place (`on`); or everyone is called back aboard. */
export function shore(ctx: SimContext, f: Group, ship: Entity, on: boolean): void {
  const v = ctx.content.journeys[f.journey];
  const l = on && v?.to === 'place' && f.target !== undefined ? ctx.state.locations[f.target] : undefined;
  const a = l ? Math.atan2(l.pos.y - ship.pos.y, l.pos.x - ship.pos.x) : ship.angle;
  const hands = handsOf(ctx, ship);
  // Come to trade: those who go ashore deal with the place's sellers nearest its square; called back, the deals are off.
  const goers = hands.filter((o) => on && !!v?.land && !!o.crew && !!v.ashore?.includes(o.crew.post));
  if (!on) {
    endDeals(hands);
    pool(ctx, f, hands);
    for (const o of hands) if (o.ai) delete o.ai.seek;
  } else if (l && v?.finds) {
    for (const o of goers) if (o.ai) o.ai.seek ??= { place: l.id };
  } else if (l && !v?.storms && !goers.some((o) => o.ai?.deal)) dealAt(ctx, f, goers, l.id, l.landmarks?.['square'] ?? l.pos);
  for (const o of hands) {
    const c = o.crew;
    if (!c) continue;
    // A new way to walk: the walkway point it was keeping is no use now.
    if (!on || !v?.land || !v.ashore?.includes(c.post)) {
      if (c.ashore) c.via = null;
      delete c.ashore;
      continue;
    }
    if (!c.ashore) c.via = null;
    // Raiders set down: their hands ashore fall on the place till the stay is up, then make back for the ship.
    if (v.storms && l && o.ai && o.ai.raid?.until !== f.end) {
      o.ai.raid = { until: f.end, off: { x: ship.pos.x, y: ship.pos.y } };
      o.ai.home = { ...(l.landmarks?.['square'] ?? l.pos) };
    }
    const k = (o.id % 7) - 3;
    // Bound for a place close by: into it, about its square (their business there); else a little way off the ship.
    const into = l && !v.storms ? (l.landmarks?.['square'] ?? l.pos) : undefined;
    if (into && Math.hypot(into.x - ship.pos.x, into.y - ship.pos.y) < (thingDef(ctx.content, ship.def).craft?.float ? LANDED : INTO)) {
      const r = 3 + (o.id % 3) * 2;
      c.ashore = { x: into.x + Math.cos(o.id * 2.4) * r, y: into.y + Math.sin(o.id * 2.4) * r };
      continue;
    }
    c.ashore = { x: ship.pos.x + Math.cos(a) * 16 + Math.cos(a + Math.PI / 2) * k * 2.5, y: ship.pos.y + Math.sin(a) * 16 + Math.sin(a + Math.PI / 2) * k * 2.5 };
  }
}

/** Its goods are carried by those who go ashore with them (any hand if none of its posts does). */
export function shareOut(ctx: SimContext, f: Group, hands: readonly Entity[]): void {
  const v = ctx.content.journeys[f.journey];
  const goers = hands.filter((h) => h.crew && v?.ashore?.includes(h.crew.post));
  handOut(f, goers.length ? goers : hands);
}

/** Those who work its levers already have them in hand as it is made (far from a player the crew does not walk to them). */
export function manHelm(ctx: SimContext, ship: Entity, hands: readonly Entity[]): void {
  const { state, content } = ctx;
  const free = hands.filter((h) => h.crew && content.crewPosts[h.crew.post]?.works);
  for (const o of state.entities.values()) {
    if (o.ride?.craft !== ship.id || !o.control) continue;
    const i = free.findIndex((h) => content.crewPosts[h.crew?.post ?? '']?.at.includes(o.def));
    const h = i >= 0 ? free.splice(i, 1)[0] : undefined;
    if (h) o.control.by = h.id;
  }
}

/** The ship, its fittings, crew and anything aboard or held by them leave the world: the company is a unit again. */
export function fold(ctx: SimContext, f: Group, ship: Entity): void {
  const { state } = ctx;
  const gone = new Set<number>([ship.id]);
  for (const o of state.entities.values()) {
    if (o.ride?.craft === ship.id || o.tether?.craft === ship.id || o.crew?.craft === ship.id || (o.aboard === ship.id && !o.player)) gone.add(o.id);
  }
  for (const o of state.entities.values()) if (o.heldBy !== null && gone.has(o.heldBy)) gone.add(o.id);
  gather(ctx, f, handsOf(ctx, ship));
  for (const id of gone) state.entities.delete(id);
  state.volume.dropFrame(ship.id);
  // Its leg goes on from here, by the clock.
  const at = { x: ship.pos.x, y: ship.pos.y };
  if (f.stage === 'out') {
    f.from = at;
    f.start = state.tick;
    f.end = state.tick + legTicks(ctx, f, at, f.to);
  } else f.to = at;
  delete f.live;
}

/** Its ship and living hands; null: the ship is gone, or wrecked, or nobody of its crew is left, and the group is lost (a ship left whole is free for the taking). */
export function companyOf(ctx: SimContext, f: Group): { ship: Entity; cd: CraftDef; hands: Entity[] } | null {
  const ship = f.live?.[0] === undefined ? undefined : ctx.state.entities.get(f.live[0]);
  const cd = ship ? thingDef(ctx.content, ship.def).craft : undefined;
  if (!ship?.craft || ship.dead || !cd) {
    lose(ctx, f);
    return null;
  }
  const hands = handsOf(ctx, ship);
  if (hands.length && !wrecked(ctx, ship, cd) && (ship.craft.flood ?? 0) < 1) return { ship, cd, hands };
  // The ship stays where it came down with whatever is aboard, and its hands are their own folk now, their goods still on them.
  for (const h of hands) {
    delete h.crew;
    if (h.ai) h.ai.home = { x: h.pos.x, y: h.pos.y };
  }
  delete ship.craft.course;
  lose(ctx, f);
  return null;
}

/** Its stay is up: everyone back aboard first; whoever is still ashore a while later is left behind. True once it has set out on its next leg. */
export function leaves(ctx: SimContext, f: Group, ship: Entity, hands: readonly Entity[]): boolean {
  const at = { x: ship.pos.x, y: ship.pos.y };
  if (waitsForFare(ctx, f, at) || weatherbound(ctx, f, at)) return false;
  shore(ctx, f, ship, false);
  const out = hands.filter((o) => o.aboard !== ship.id);
  // Held a while more for anyone in sight along the pier.
  const recall = Math.round(ctx.content.rules.groups.ship.recall / ctx.dt);
  const late = ctx.state.tick - f.end;
  if (out.length && (late < recall || (late < recall * 2 && out.some((o) => Math.hypot(o.pos.x - at.x, o.pos.y - at.y) < NEARLY)))) return false;
  for (const o of out) {
    delete o.crew;
    if (o.ai) o.ai.home = { x: o.pos.x, y: o.pos.y };
  }
  finish(ctx, f, at, goodsOf(ctx, f, hands));
  return true;
}

/** Whether a traveller is aboard, at one of its levers, or near enough for it to stay about for real. */
export function watched(ctx: SimContext, f: Group, ship: Entity, players: readonly Entity[]): boolean {
  const { state, content } = ctx;
  const reach = content.rules.groups.ways[content.groups[f.kind]?.way ?? '']?.fold ?? 0;
  return players.some((o) => o.aboard === ship.id || (o.player?.station != null && state.entities.get(o.player.station)?.ride?.craft === ship.id) || Math.hypot(o.pos.x - ship.pos.x, o.pos.y - ship.pos.y) < reach);
}
