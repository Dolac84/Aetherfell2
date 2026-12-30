// Over a boat's side: hands step from deck to pier, shallows and back, and leap across to a craft lying close alongside
import type { CraftDef, Creature, Entity, SimContext } from '../../types';
import { offHull } from '../hullRoom';
import { toLocal, type P3, toWorld, walkDeck } from './deckWay';

/** Metres a second up over the side, and across. */
const UP = 3.4;
const OVER = 3.6;
/** Longest anyone takes over it (ticks), and how wide a gap between two hulls is leapt. */
const LONG = 90;
const GAP = 3.6;
/** Highest over where they come down that they clamber. */
const STEEP = 5;
/** Deepest water (m) someone steps down into from a boat run ashore. */
const WADE = 1;

/** Off they go: over height `over` to a spot aboard `on`, or in the world. */
export function hopTo(ctx: SimContext, e: Creature, to: P3, over: number, on?: number): void {
  const c = e.crew;
  if (!c) return;
  c.via = null;
  delete c.walk;
  c.hop = { to, over, since: ctx.state.tick, ...(on === undefined ? {} : { on }) };
}

/** One tick of someone on their way over the side; false once they are there (or were never going). */
export function hopping(ctx: SimContext, e: Creature): boolean {
  const c = e.crew;
  const h = c?.hop;
  if (!c || !h) return false;
  const on = h.on === undefined ? undefined : ctx.state.entities.get(h.on);
  const cd = on ? ctx.content.things[on.def]?.craft : undefined;
  if ((h.on !== undefined && (!on || !cd)) || ctx.state.tick - h.since > LONG) {
    delete c.hop;
    return false;
  }
  const at = on && cd ? toWorld(on, cd, h.to[0], h.to[1]) : { x: h.to[0], y: h.to[1] };
  const z = (on?.z ?? 0) + h.to[2];
  const [dx, dy] = [at.x - e.pos.x, at.y - e.pos.y];
  const d = Math.hypot(dx, dy);
  // Something stands in the way (a carved prow, a rail): up over that too.
  if (e.z >= h.over && d > 0.5 && h.was !== undefined && d > h.was - 0.02 && e.z < z + STEEP) h.over = e.z + 0.35;
  const rise = d > 0.5 && e.z < h.over;
  if (rise) delete h.was;
  else h.was = d;
  // Under her flare or a rail: out from her side before going up.
  const s = h.rose !== undefined && rise && e.z < h.rose + 0.04 ? ctx.state.entities.get(e.aboard ?? h.on ?? -1) : undefined;
  if (rise && !s) h.rose = e.z;
  else delete h.rose;
  const sd = s ? ctx.content.things[s.def]?.craft : undefined;
  if (s && sd) {
    const side = toLocal(s, sd, e.pos.x, e.pos.y)[1] < sd.pivot[1] ? -1 : 1;
    e.vel.x = -Math.sin(s.angle) * side * OVER;
    e.vel.y = Math.cos(s.angle) * side * OVER;
    e.vz = 0;
    return true;
  }
  if (d < 0.3 && e.z <= z + 0.15) {
    delete c.hop;
    e.vel.x = e.vel.y = e.vz = 0;
    return false;
  }
  if (d > 0.05) e.angle = Math.atan2(dy, dx);
  const v = rise ? 0 : Math.min(OVER, d / ctx.dt);
  e.vel.x = d > 0.01 ? (dx / d) * v : 0;
  e.vel.y = d > 0.01 ? (dy / d) * v : 0;
  e.vz = rise ? UP : d > 0.6 ? 0 : -Math.min(4.5, Math.max(0, e.z - z) / ctx.dt);
  return true;
}

/** Where the crew of a boat lying by a pier or run up on a shore steps over her side: a spot of her deck, and one on dry (or shallow) ground. */
export interface Gangway {
  deck: P3;
  out: P3;
}
const ways = new WeakMap<Entity, { key: string; way: Gangway | null }>();

export function gangway(ctx: SimContext, s: Entity, cd: CraftDef): Gangway | null {
  const f = cd.float;
  if (!f) return null;
  const key = `${Math.round(s.pos.x * 2)},${Math.round(s.pos.y * 2)},${Math.round(s.angle * 12)},${Math.floor(ctx.state.tick / 200)}`;
  const had = ways.get(s);
  if (had?.key === key) return had.way;
  const [x0, y0, x1, y1] = f.keel;
  const mid = (y0 + y1) / 2;
  const tries: [number, number][] = [];
  for (let x = x0 + 1.5; x <= x1 - 1.5; x += 1) for (const off of [1.2, 1.9, 2.6, 3.3]) tries.push([x, y0 - off], [x, y1 + off]);
  for (const off of [0.6, 1.4, 2.4, 3.4]) for (const y of [mid, mid - 1, mid + 1]) tries.push([x1 + off, y]);
  let best: Gangway | null = null;
  let least = Infinity;
  for (const [x, y] of tries) {
    const p = toWorld(s, cd, x, y);
    if (!ctx.tiles.loaded(p.x, p.y) || ctx.tiles.blocked(p.x, p.y)) continue;
    const top = Math.max(ctx.tiles.ground(p.x, p.y), ctx.state.volume.worldTop(p.x, p.y));
    const wet = Math.max(0, ctx.tiles.waterLevel(p.x, p.y) - top);
    const up = top - (s.z + f.rim);
    if (wet > WADE || up > 2.4 || up < -5.5 || ctx.state.volume.rawSolid(p.x, p.y, top + 0.3, top + 1.7)) continue;
    const off = Math.max(x0 - x, x - x1, y0 - y, y - y1);
    // Off the edge of a pier and clear of what stands on it, where there is the choice.
    let rough = 0;
    for (const [i, j] of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]] as const) if (Math.abs(Math.max(ctx.tiles.ground(p.x + i, p.y + j), ctx.state.volume.worldTop(p.x + i, p.y + j)) - top) > 0.6) rough++;
    const cost = off + rough * 2 + wet * 2 + Math.abs(up) * 0.3 + Math.abs(x - (x0 + x1) / 2) * 0.05;
    if (cost >= least) continue;
    const deck = nearest(cd, x, y, f.rim);
    if (deck) [best, least] = [{ deck, out: [p.x, p.y, top] }, cost];
  }
  ways.set(s, { key, way: best });
  return best;
}

/** The walkway point nearest a spot by her side, of those not down in the hold. */
function nearest(cd: CraftDef, x: number, y: number, z: number): P3 | undefined {
  let best: P3 | undefined;
  let bd = Infinity;
  for (const p of cd.walk?.points ?? []) {
    const d = Math.hypot(p[0] - x, p[1] - y) + Math.abs(p[2] - z) * 1.5;
    if (d < bd) [best, bd] = [p, d];
  }
  return best;
}

/** From one craft's deck to another's lying close by: to the side, then over the gap. False: too far off to leap. */
export function across(ctx: SimContext, e: Creature, a: Entity, ad: CraftDef, b: Entity, bd: CraftDef, speed: number): boolean {
  let from: P3 | undefined;
  let to: P3 | undefined;
  let least = Infinity;
  for (const p of ad.walk?.points ?? []) {
    const w = toWorld(a, ad, p[0], p[1]);
    for (const q of bd.walk?.points ?? []) {
      const v = toWorld(b, bd, q[0], q[1]);
      const d = Math.hypot(w.x - v.x, w.y - v.y) + Math.abs(a.z + p[2] - b.z - q[2]) * 0.7;
      if (d < least) [from, to, least] = [p, q, d];
    }
  }
  if (!from || !to) return false;
  const w = toWorld(a, ad, from[0], from[1]);
  const half = ad.float ? (ad.float.keel[3] - ad.float.keel[1]) / 2 : 2;
  if (offHull(b, bd, w.x, w.y) > half + GAP) return false;
  if (walkDeck(ctx, e, a, ad, from, speed, 0.7)) return true;
  hopTo(ctx, e, to, Math.max(a.z + (ad.float?.rim ?? from[2] + 1), b.z + (bd.float?.rim ?? to[2] + 1), e.z) + 0.3, b.id);
  return true;
}
