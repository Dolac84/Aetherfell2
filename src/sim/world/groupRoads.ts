// The roads a band on foot keeps to: the network of links between places (from the seed), each leg along its routed way where it is known and along the way it will be routed where not
import type { Vec2 } from '../../types';
import { REGION_SIZE } from './siteKinds';
import { type Land, chosen, dist, landsBySeed, netOf, siteKey, spotsAround } from './wayParts';
import { linkOf, route } from './wayRoute';
import type { SiteSpot } from './sites';

/** A place this far (m) from a leg's end still counts as where it starts or ends. */
const REACH = 450;
/** Points along the road at least this far apart (m): a band's waypoints, and what its record keeps. */
const STEP = 18;
/** Regions looked at round a leg's box (the road may swing out past its ends). */
const MARGIN = 2;
/** Most regions one leg looks over: a leg longer than this goes straight (no band walks that far in one go). */
const MOST = 900;

interface Edge {
  to: string;
  a: SiteSpot;
  b: SiteSpot;
  len: number;
}

/** The road between two linked places as points from `a` to `b`: its routed way when known, else the bend it is first tried on; null when it was found to have no way. */
function legPts(land: Land, a: SiteSpot, b: SiteSpot): Vec2[] | null {
  const link = linkOf(land, a, b);
  if (!link) return null;
  const w = netOf(land.seed).ways.get(link.key);
  if (w === null) return null;
  const pts = w ? w.pts : route(link.pa, link.pb, 0, link.def.wander, link.phase);
  const fwd = siteKey(link.p) === siteKey(a);
  return fwd ? pts : [...pts].reverse();
}

/**
 * The road from `from` to `to` over the links between places (the same on every machine: the network is the seed's,
 * and a way not routed yet is followed along the bend it is tried on first), as points STEP apart; null when no link
 * joins places near both ends or the road is far longer than going straight.
 */
export function roadVia(seed: number, from: Vec2, to: Vec2): Vec2[] | null {
  const land = landsBySeed.get(seed);
  if (!land) return null;
  const rx0 = Math.floor(Math.min(from.x, to.x) / REGION_SIZE) - MARGIN;
  const ry0 = Math.floor(Math.min(from.y, to.y) / REGION_SIZE) - MARGIN;
  const rx1 = Math.floor(Math.max(from.x, to.x) / REGION_SIZE) + MARGIN;
  const ry1 = Math.floor(Math.max(from.y, to.y) / REGION_SIZE) + MARGIN;
  if ((rx1 - rx0 + 1) * (ry1 - ry0 + 1) > MOST) return null;
  const cx = (rx0 + rx1) >> 1;
  const cy = (ry0 + ry1) >> 1;
  const spots = new Map<string, SiteSpot>();
  for (const s of spotsAround(land, cx, cy, Math.max(cx - rx0, cy - ry0))) if (s.rx >= rx0 && s.rx <= rx1 && s.ry >= ry0 && s.ry <= ry1) spots.set(siteKey(s), s);
  const edges = new Map<string, Edge[]>();
  const add = (a: SiteSpot, b: SiteSpot): void => {
    const k = siteKey(a);
    const l = edges.get(k) ?? edges.set(k, []).get(k);
    const to = siteKey(b);
    if (l && !l.some((e) => e.to === to)) l.push({ to, a, b, len: dist({ x: a.cx, y: a.cy }, { x: b.cx, y: b.cy }) });
  };
  let start = '';
  let goal = '';
  let ds = REACH;
  let dg = REACH;
  for (const [k, s] of spots) {
    for (const o of chosen(land, s)) {
      const t = spots.get(o);
      if (!t) continue;
      add(s, t);
      add(t, s);
    }
    const c = { x: s.cx, y: s.cy };
    if (dist(c, from) < ds) [start, ds] = [k, dist(c, from)];
    if (dist(c, to) < dg) [goal, dg] = [k, dist(c, to)];
  }
  if (!start || !goal || start === goal) return null;
  const best = new Map<string, number>([[start, 0]]);
  const came = new Map<string, Edge>();
  const open = new Set([start]);
  while (open.size) {
    let n = '';
    let nd = Infinity;
    for (const k of open) if ((best.get(k) ?? Infinity) < nd) [n, nd] = [k, best.get(k) ?? Infinity];
    open.delete(n);
    if (n === goal) break;
    for (const ed of edges.get(n) ?? []) {
      const d = nd + ed.len;
      if (d >= (best.get(ed.to) ?? Infinity)) continue;
      best.set(ed.to, d);
      came.set(ed.to, ed);
      open.add(ed.to);
    }
  }
  const total = best.get(goal);
  if (total === undefined || total > dist(from, to) * 2.5 + 400) return null;
  const legs: Edge[] = [];
  for (let k = goal; k !== start; ) {
    const c = came.get(k);
    if (!c) return null;
    legs.unshift(c);
    k = siteKey(c.a);
  }
  const out: Vec2[] = [];
  let last: Vec2 = from;
  for (const ed of legs) {
    // A link found to have no way (water it cannot bridge): straight on to the next place.
    for (const p of legPts(land, ed.a, ed.b) ?? [{ x: ed.b.cx, y: ed.b.cy }]) {
      if (dist(p, last) < STEP) continue;
      out.push((last = { x: p.x, y: p.y }));
    }
  }
  // Joined part way along (a band met on the road): from the point by where it stands to the one by its leg's end.
  const near = (q: Vec2): number => out.reduce((bi, p, i) => (dist(p, q) < dist(out[bi] as Vec2, q) ? i : bi), 0);
  const i = near(from);
  const j = near(to);
  const kept = i <= j ? out.slice(i, j + 1) : [];
  return kept.length ? kept : null;
}
