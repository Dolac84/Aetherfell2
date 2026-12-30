import { CONTENT } from '../../content';
import { SPAN, type Land, type Way, centre, dist, gradeOf, mouth, netOf, siteKey, shapesAround } from './wayParts';
import type { Pt, SiteSpot } from './sites';
import { type SiteShape, shapesNear } from './siteShape';
import { type Span, planBridge, spanAt, spanBox } from './decks';
import type { WayGradeDef } from '../../types';
import { hash2 } from './noise';


/** How hard a route is over the land: steps off the allowed ground weigh heavily, climbing a little (water is judged by bridgeUp). */
export function cost(land: Land, pts: Pt[]): { cost: number; wet: number } {
  const r = CONTENT.world.roads;
  let c = 0;
  let bad = 0;
  let n = 0;
  let prev = Number.NaN;
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i] as Pt;
    const q = pts[i + 1] as Pt;
    const steps = Math.max(1, Math.ceil(dist(p, q) / 8));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const g = land.rawGround(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, 3);
      n++;
      if (g < r.lowest || g > r.highest) bad++;
      if (!Number.isNaN(prev)) c += Math.abs(g - prev) * 0.6;
      prev = g;
    }
  }
  return { cost: c + bad * 40, wet: n === 0 ? 0 : bad / n };
}

/** Metres a dry probe vouches for: a route is looked at every 2 m only within this of water. */
const STRIDE = 16;

/**
 * Where the route meets water, makes it cross on a bridge: each run of water becomes a straight deck along the nearer
 * axis, and the route is cut to go into one end and out of the other. Null as soon as one run cannot be bridged
 * (too long, along a slope, banks that do not meet a deck): no road leads into water.
 */
export function bridgeUp(land: Land, pts: Pt[], key: string, def: WayGradeDef): { pts: Pt[]; spans: Span[] } | null {
  const wl = land.streamLevelAt;
  const look = def.bridge;
  if (!wl || !look?.length || !land.ground) return { pts, spans: [] };
  const wet = { waterLevelAt: (x: number, y: number): number => wl.call(land, x, y), groundAt: (x: number, y: number): number => land.ground?.(x, y, 6, false) ?? 0 };
  interface Sample {
    j: number;
    t: number;
    x: number;
    y: number;
    w: boolean;
  }
  const samples: Sample[] = [];
  // Every 2 m along the route, but a stretch a single probe finds clear of water is dry without asking each step.
  const near = land.waterNear;
  for (let j = 0; j + 1 < pts.length; j++) {
    const p = pts[j] as Pt;
    const q = pts[j + 1] as Pt;
    const m = Math.max(1, Math.ceil(dist(p, q) / 2));
    let probed = -1;
    let dry = false;
    for (let k = 0; k < m; k++) {
      const x = p.x + ((q.x - p.x) * k) / m;
      const y = p.y + ((q.y - p.y) * k) / m;
      if (near && k > probed) {
        probed = Math.min(m - 1, k + STRIDE / 2);
        const t = (k + probed) / 2 / m;
        dry = !near.call(land, p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, STRIDE / 2 + 2);
      }
      samples.push({ j, t: k, x, y, w: dry ? false : !Number.isNaN(wet.waterLevelAt(x, y)) });
    }
  }
  const out: Pt[] = [];
  const spans: Span[] = [];
  let keep = 0; // pts before this index are already in `out`
  let i = 0;
  while (i < samples.length) {
    const s = samples[i] as Sample;
    if (!s.w) {
      i++;
      continue;
    }
    let e = i;
    while (e + 1 < samples.length && (samples[e + 1] as Sample).w) e++;
    const a = s;
    const b = samples[e] as Sample;
    // The route must have dry ground on both sides of the run, and not overlap the previous bridge.
    const before = a.t === 0 ? a.j - 1 : a.j;
    const after = b.j + 1;
    if (before >= keep - 1 && before >= 0 && after < pts.length) {
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const pa = samples[Math.max(0, i - 1)] as Sample;
      const pb = samples[Math.min(samples.length - 1, e + 1)] as Sample;
      const span = planBridge(wet, `${key}#${spans.length}`, mid, { x: pb.x - pa.x, y: pb.y - pa.y }, def.width, look);
      // A bridge never lands inside a place (its buildings would stand on the deck): that bend is no way across.
      const inPlace = span !== null && shapesNear(land.seed, mid.x, mid.y, (x, y) => land.rawGround(x, y, 3)).some((p) => {
        const b = spanBox(span);
        return Math.hypot(Math.max(b.x0 - p.cx, 0, p.cx - b.x1), Math.max(b.y0 - p.cy, 0, p.cy - b.y1)) < p.radius;
      });
      if (span && !inPlace) {
        for (let k = keep; k <= before; k++) out.push(pts[k] as Pt);
        const lat = (span.l0 + span.l1 + 1) / 2;
        const A = spanAt(span, span.c0 + 0.5, lat);
        const B = spanAt(span, span.c1 + 0.5, lat);
        // Enter at the end nearer the route's start.
        const first = dist(A, out[out.length - 1] ?? A) <= dist(B, out[out.length - 1] ?? B);
        out.push(first ? A : B, first ? B : A);
        spans.push(span);
        keep = after;
      } else return null;
    } else return null;
    i = e + 1;
  }
  if (spans.length === 0) return { pts, spans };
  for (let k = keep; k < pts.length; k++) out.push(pts[k] as Pt);
  return { pts: out, spans };
}

/** A route between two points with a gentle sideways bend: `bend` in -1..1 picks which way and how much. */
export function route(a: Pt, b: Pt, bend: number, wander: number, phase: number): Pt[] {
  const len = dist(a, b);
  const n = Math.max(2, Math.ceil(len / 20));
  const nx = -(b.y - a.y) / (len || 1);
  const ny = (b.x - a.x) / (len || 1);
  const pts: Pt[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const s = Math.sin(Math.PI * t);
    const off = len * wander * s * (bend * 0.9 + 0.35 * Math.sin(3 * Math.PI * t + phase));
    pts.push({ x: a.x + (b.x - a.x) * t + nx * off, y: a.y + (b.y - a.y) * t + ny * off });
  }
  return pts;
}

/** Does a route run through the wall of any walled place near it? Roads cross walls only at gates, so such a route is no route. */
function crossesWall(land: Land, pts: Pt[], near: SiteShape): boolean {
  const walls = shapesAround(land, near.rx, near.ry, SPAN).filter((s) => s.walls.length > 0);
  if (walls.length === 0) return false;
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i] as Pt;
    const q = pts[i + 1] as Pt;
    const steps = Math.max(1, Math.ceil(dist(p, q) / 3));
    for (let k = 0; k <= steps; k++) {
      const x = p.x + ((q.x - p.x) * k) / steps;
      const y = p.y + ((q.y - p.y) * k) / steps;
      for (const w of walls) for (const r of w.walls) if (x >= r.x0 - w.margin && x <= r.x1 + w.margin + 1 && y >= r.y0 - w.margin && y <= r.y1 + w.margin + 1) return true;
    }
  }
  return false;
}

/** The cache key of the way between two places (either order). */
export function wayKey(a: SiteSpot, b: SiteSpot): string {
  const [p, q] = siteKey(a) < siteKey(b) ? [a, b] : [b, a];
  return `${siteKey(p)}~${siteKey(q)}`;
}

/** What a link between two places is, before it is routed: its ends (gate to gate), grade and wander phase; null when one end keeps no grade. */
export function linkOf<S extends SiteSpot>(land: Land, a: S, b: S): { p: S; q: S; key: string; grade: string; def: WayGradeDef; pa: Pt; pb: Pt; phase: number } | null {
  const [p, q] = siteKey(a) < siteKey(b) ? [a, b] : [b, a];
  const r = CONTENT.world.roads;
  const gp = gradeOf(p);
  const gq = gradeOf(q);
  const dp = gp !== undefined ? r.grades[gp] : undefined;
  const dq = gq !== undefined ? r.grades[gq] : undefined;
  if (gp === undefined || gq === undefined || !dp || !dq) return null;
  const grade = dp.rank <= dq.rank ? gp : gq;
  const def = dp.rank <= dq.rank ? dp : dq;
  const phase = hash2(land.seed + 410, p.rx * 131 + q.rx, p.ry * 137 + q.ry) * 6.28;
  return { p, q, key: wayKey(a, b), grade, def, pa: mouth(p, centre(q)), pb: mouth(q, centre(p)), phase };
}

/**
 * The way between two places, routed once and shared by the ground underfoot and the far view. Bends are tried from
 * the easiest land first; each is bridged where it meets water (12 a crossing; a crossing it cannot bridge rules the
 * bend out), and the search stops once no easier land is left to beat the best. With no bend left, the link is not made.
 */
export function wayBetween(land: Land, a: SiteShape, b: SiteShape): Way | null {
  const hit = netOf(land.seed).ways.get(wayKey(a, b));
  if (hit !== undefined) return hit;
  while (!wayStep(land, a, b));
  return netOf(land.seed).ways.get(wayKey(a, b)) ?? null;
}

/** Ways being routed a piece at a time (by key). */
const routing = new Map<string, Generator<void, void>>();

/** One piece of routing the way between two places (a bend weighed, or one bridged); true once it is known. Whoever
 *  reads the ground ahead calls this, so no frame ever routes a whole way; the result is the same however it is cut. */
export function wayStep(land: Land, a: SiteShape, b: SiteShape): boolean {
  const key = wayKey(a, b);
  const net = netOf(land.seed);
  if (net.ways.has(key)) return true;
  let g = routing.get(key);
  if (!g) {
    if (routing.size > 64) routing.clear();
    routing.set(key, (g = routeSteps(land, a, b, key)));
  }
  if (!g.next().done) return false;
  routing.delete(key);
  return true;
}

function* routeSteps(land: Land, a: SiteShape, b: SiteShape, key: string): Generator<void, void> {
  const net = netOf(land.seed);
  const r = CONTENT.world.roads;
  const link = linkOf(land, a, b);
  let way: Way | null = null;
  if (link) {
    const { p, q, grade, def, pa, pb, phase } = link;
    const tries: { pts: Pt[]; c: { cost: number; wet: number } }[] = [];
    for (const bend of [0, 0.5, -0.5, 1, -1]) {
      const pts = route(pa, pb, bend, def.wander, phase);
      tries.push({ pts, c: cost(land, pts) });
      yield;
    }
    const ok = tries.filter((t) => t.c.wet <= r.wet).sort((u, v) => u.c.cost - v.c.cost);
    let best: { pts: Pt[]; spans: Span[] } | null = null;
    let bestCost = Infinity;
    for (const t of ok) {
      if (t.c.cost >= bestCost) break;
      if (crossesWall(land, t.pts, p)) continue;
      const bridged = bridgeUp(land, t.pts, key, def);
      yield;
      if (!bridged) continue;
      const score = t.c.cost + bridged.spans.length * 12;
      if (score < bestCost) {
        bestCost = score;
        best = bridged;
      }
    }
    if (best) way = { key, grade, def, a: p, b: q, pts: best.pts, spans: best.spans };
  }
  if (net.ways.size > 40000) net.ways.clear();
  net.ways.set(key, way);
}

export function wayBox(w: Way): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of w.pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0: x0 - 4, y0: y0 - 4, x1: x1 + 4, y1: y1 + 4 };
}
