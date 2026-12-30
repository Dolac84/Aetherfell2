// Which journey a travelling group sets out on next, and where it takes it: the one that eases its needs most among those with somewhere it can get to
import type { Group, JourneyDef, Location, SimContext, SimState, Vec2 } from '../types';
import { ungraded } from '../types';
import { paysIn, seasonWarmth, waysOf } from '../content';
import { landWarmth } from './world/climate';
import { overSea } from './world/seaLanes';
import { makeRng } from './rng';
import { homeTown, warded } from './groupMarks';
import { landfall, offshore, route, seafaring, spoken } from './groupRoutes';
import { wealthOf } from './stores';
import { livedIn } from './homes';
import { below } from './trailMarks';
import { hallNear, hallOff, underRoute } from './world/underRoute';
import { quarryAt, seeks } from './rivals';

/** A group's own dice for one moment: the same rolls on every computer and after a load, never the shared stream. */
export const dice = (state: SimState, id: number, salt: number): ReturnType<typeof makeRng> =>
  makeRng({ rng: (state.seed ^ Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) | 0 });

/** Where a journey takes a group next. */
export interface Leg {
  id: string;
  to: Vec2;
  target?: number;
}

/** A camp of a kind that shuns towns (`shuns`), moved straight out of any lived place it turns out to stand in or by (one found since, or a neighbour of the one it was picked by). */
export function clearHome(ctx: SimContext, kind: string, home: Vec2): Vec2 {
  const { state, content } = ctx;
  if (!content.groups[kind]?.shuns) return home;
  let at = home;
  for (let i = 0; i < 6; i++) {
    const l = state.locations.find((o) => livedIn(state, content, o) && Math.hypot(o.pos.x - at.x, o.pos.y - at.y) < o.radius + content.rules.places.outside);
    if (!l) break;
    const a = Math.atan2(at.y - l.pos.y, at.x - l.pos.x);
    const d = l.radius + content.rules.places.outside * 1.5;
    at = { x: l.pos.x + Math.cos(a) * d, y: l.pos.y + Math.sin(a) * d };
  }
  return at;
}

/** The last spot on a group's road in that lies `rules.places.outside` clear of every lived place (where it is bound for, if none does). */
function roadIn(ctx: SimContext, g: Group): Vec2 {
  const { state, content } = ctx;
  const way = [g.from, ...(g.via ?? []), g.to];
  const lived = state.locations.filter((l) => livedIn(state, content, l));
  for (let i = way.length - 1; i > 0; i--) {
    const [a, b] = [way[i - 1], way[i]] as [Vec2, Vec2];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 20));
    for (let k = n; k >= 0; k--) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
      if (!lived.some((l) => Math.hypot(l.pos.x - p.x, l.pos.y - p.y) < l.radius + content.rules.places.outside)) return p;
    }
  }
  return g.to;
}

/** Where a journey takes a group standing at `at`: home, its prey's next stop, or one of the three nearest (`draw`: weighed by size too) known places of its kinds not on guard or taken by another group (not the one it is at). */
function whereTo(ctx: SimContext, g: Group, id: string, j: JourneyDef, at: Vec2, r: ReturnType<typeof makeRng>): Leg | null {
  const { state } = ctx;
  if (j.to === 'home') return { id, to: { ...(g.home = clearHome(ctx, g.kind, g.home)) } };
  const sea = seafaring(ctx, g.kind);
  const deep = below(ctx, g.kind);
  if (j.to === 'hall') {
    // Finds turn up where travellers go, and so do they.
    const near = Object.values(state.players).flatMap((p) => state.entities.get(p)?.pos ?? []).sort((a, b) => Math.hypot(a.x - g.home.x, a.y - g.home.y) - Math.hypot(b.x - g.home.x, b.y - g.home.y))[0];
    const h = hallOff(state.seed, g.home, j.out ?? [60, 200], r.int(1e6), near);
    return h && { id, to: h };
  }
  if (j.to === 'sea') {
    const p = offshore(ctx, at, j.out ?? [200, 600], r);
    return p ? { id, to: p } : null;
  }
  if ((j.asks || (j.arms && !j.note)) && !seeks(ctx, g)) return null;
  // At a place's edge, on the side they come from.
  const by = (l: Location, off: number): Leg => {
    const a = Math.atan2(at.y - l.pos.y, at.x - l.pos.x) + r.range(-0.4, 0.4);
    return { id, to: { x: l.pos.x + Math.cos(a) * l.radius * off, y: l.pos.y + Math.sin(a) * l.radius * off }, target: l.id };
  };
  if (j.to === 'quarry') {
    const l = quarryAt(ctx, g);
    return l ? by(l, j.off ?? 1) : null;
  }
  if (j.to === 'prey') {
    let best: Group | null = null;
    let bd = Infinity;
    for (const o of state.groups?.list ?? []) {
      if (o === g || o.lost || !j.prey?.includes(o.kind)) continue;
      // Below ground they follow a trail: one still at its own fire has laid none.
      if (deep && !o.trail?.laid) continue;
      const d = Math.hypot(o.to.x - at.x, o.to.y - at.y);
      if (j.reach !== undefined && d > j.reach) continue;
      if (d < bd) [best, bd] = [o, d];
    }
    // At sea they lie in wait off the harbour it is bound for, never in it.
    // On land they wait on its road in, clear of every town: robbers inside the walls are nobody's ambush.
    // Below ground, after them into whatever hall they are bound for.
    const to = best && (sea ? (best.via?.at(-1) ?? best.to) : deep ? (ctx.content.journeys[best.journey]?.to === 'home' ? best.home : best.to) : roadIn(ctx, best));
    return best && to && ((!sea && !deep) || route(ctx, g.kind, at, to)) ? { id, to: { ...to }, target: best.id } : null;
  }
  const off = j.off ?? 1;
  // Nearest first; goods (`draw`) go where most folk are to buy them: a city far off outweighs a hamlet next door; raiders (`rich`) go where the silver is; traders where what they carry sells best.
  const from = j.cargo && waysOf(ctx.content, homeTown(ctx, g));
  const sells = (l: (typeof state.locations)[number]): number => {
    const pay = (j.cargo?.goods ?? []).map((i) => paysIn(ctx.content, from, waysOf(ctx.content, l), i)).sort((a, b) => b - a);
    return ((pay[0] ?? 1) + (pay[1] ?? 1)) / 2;
  };
  const weigh = (l: (typeof state.locations)[number]): number => ((j.draw ? l.radius * l.radius : 1) * (j.rich ? wealthOf(state, ctx.content, l.id) : 1) * sells(l) ** 2) / Math.max(1, (l.pos.x - at.x) ** 2 + (l.pos.y - at.y) ** 2);
  // `apart`: a place another group is bound for (or at) on the same journey, or that had one within `apart` days, is passed over (no pile of raiders or ships on one place).
  const taken = new Set<number>();
  if (j.apart) for (const o of state.groups?.list ?? []) if (o !== g && !o.lost && o.journey === id && o.target !== undefined) taken.add(o.target);
  const lately = (l: (typeof state.locations)[number]): boolean => !!j.apart && !!j.note && !!state.ledger?.books[l.id]?.log.some((e) => e.what === j.note && state.weather.day - e.day < (j.apart ?? 0));
  const near = state.locations
    .filter((l) => j.sites?.includes(l.kind) && !taken.has(l.id) && !lately(l) && Math.hypot(l.pos.x - at.x, l.pos.y - at.y) > l.radius * off + 60 && (state.ledger?.books[l.id]?.safety ?? 1) >= (j.wary ?? 0) && !(j.raid && warded(state, ctx.content, l.pos)))
    .sort((a, b) => weigh(b) - weigh(a));
  if (sea) {
    // Only where she can land, with nobody else lying there, and some sea joins the two.
    const ports: Leg[] = [];
    for (const l of near) {
      const f = landfall(ctx, g.kind, l);
      if (!f || Math.hypot(f.at.x - at.x, f.at.y - at.y) < 60 || spoken(ctx, f.at, g) || !route(ctx, g.kind, at, f.at)) continue;
      if (ports.push({ id, to: { ...f.at }, target: l.id }) === 3) break;
    }
    return ports.length ? r.pick(ports) : null;
  }
  if (deep) {
    // Only what can be walked to, and is no great way.
    for (const l of near.filter((o) => Math.hypot(o.pos.x - at.x, o.pos.y - at.y) < (j.reach ?? 400)).slice(0, 2)) {
      const leg = by(l, off);
      const h = hallNear(state.seed, leg.to.x, leg.to.y);
      if (h && underRoute(state.seed, at, h)) return { ...leg, to: h };
    }
    return null;
  }
  // Nobody walks over the sea.
  const land = near.slice(0, 6).filter((l) => ctx.content.groups[g.kind]?.way !== 'ground' || !overSea(state.seed, at, l.pos)).slice(0, 3);
  return land.length ? by(r.pick(land), off) : null;
}

/** The journey (of its kind's list) that eases its needs most and has somewhere to go, from `at`; none: it rests where it is. */
export function choose(ctx: SimContext, g: Group, at: Vec2): Leg {
  const { content, state } = ctx;
  const r = dice(state, g.id, state.tick);
  let best: Leg | null = null;
  let score = -1;
  const least = content.groups[g.kind]?.winters;
  const shut = least !== undefined && landWarmth(state.seed, at.x, at.y) + seasonWarmth(state.weather) < least;
  for (const id of content.groups[g.kind]?.journeys ?? []) {
    const j = content.journeys[id];
    if (!j || (shut && j.to !== 'home')) continue;
    // Goods in hand want selling.
    const s = Object.entries(j.pull ?? j.eases).reduce((n, [k, w]) => n + (g.needs[k] ?? 0) * w, 0) + (j.cargo && g.cargo?.some((o) => j.cargo?.goods.includes(o.id) || g.haul?.includes(ungraded(o.id))) ? 0.6 : 0) + r.next() * 0.05;
    if (s <= score) continue;
    const leg = whereTo(ctx, g, id, j, at, r);
    if (leg) [best, score] = [leg, s];
  }
  return best ?? { id: 'home', to: { ...at } };
}
