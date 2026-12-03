// The ways seen from far away: the very routes laid underfoot (wayRoute.ts), gathered per region and widened for coarse samples.
/**
 * Far ground covers thousands of links, so its ways are made a piece at a time (`warmFar`: one place shape or one
 * route a call, inside the far terrain's frame budget) and kept: walking up to a road seen on the horizon finds the
 * same road, bend for bend, because both read one cached route of the seed.
 */
import { REGION_SIZE, type Pt } from './sites';
import { type Land, SPAN, type Seg, type WayHit, cellKey, chosen, netOf, shapesAround, siteKey, warmShapes } from './wayParts';
import { wayBetween, wayKey } from './wayRoute';

/** Lines reach this far past a region's edge (metres): the widest far sample spread plus the widest way. */
const MARGIN = 160;

/** The far lines passing near region (rx, ry), worked out once. */
function farRegion(land: Land, rx: number, ry: number): Seg[] {
  const net = netOf(land.seed);
  const k = cellKey(rx, ry);
  const hit = net.far.get(k);
  if (hit) return hit;
  if (net.far.size > 8192) net.far.clear();
  const x0 = rx * REGION_SIZE - MARGIN;
  const y0 = ry * REGION_SIZE - MARGIN;
  const x1 = (rx + 1) * REGION_SIZE + MARGIN;
  const y1 = (ry + 1) * REGION_SIZE + MARGIN;
  const sites = shapesAround(land, rx, ry, SPAN + 1);
  const byKey = new Map(sites.map((s) => [siteKey(s), s] as const));
  const out: Seg[] = [];
  const seen = new Set<string>();
  for (const a of sites) {
    for (const bk of chosen(land, a)) {
      const b = byKey.get(bk);
      const w = b ? wayBetween(land, a, b) : null;
      if (!w || seen.has(w.key)) continue;
      seen.add(w.key);
      const d = w.def;
      for (let i = 0; i + 1 < w.pts.length; i++) {
        const p = w.pts[i] as Pt;
        const q = w.pts[i + 1] as Pt;
        if (Math.max(p.x, q.x) >= x0 && Math.min(p.x, q.x) <= x1 && Math.max(p.y, q.y) >= y0 && Math.min(p.y, q.y) <= y1) out.push({ ax: p.x, ay: p.y, bx: q.x, by: q.y, half: d.width / 2, rank: d.rank, tile: d.tile });
      }
    }
  }
  net.far.set(k, out);
  return out;
}

/** Makes at most one missing piece (a place shape or a route) of the far lines in the box; true when all there are ready. */
export function warmFar(land: Land, x0: number, y0: number, x1: number, y1: number): boolean {
  const net = netOf(land.seed);
  for (let ry = Math.floor(y0 / REGION_SIZE); ry <= Math.floor(y1 / REGION_SIZE); ry++) {
    for (let rx = Math.floor(x0 / REGION_SIZE); rx <= Math.floor(x1 / REGION_SIZE); rx++) {
      if (net.far.has(cellKey(rx, ry))) continue;
      if (!warmShapes(land, rx, ry, SPAN + 1)) return false;
      const sites = shapesAround(land, rx, ry, SPAN + 1);
      const byKey = new Map(sites.map((s) => [siteKey(s), s] as const));
      for (const a of sites) {
        for (const bk of chosen(land, a)) {
          const b = byKey.get(bk);
          if (!b || net.ways.has(wayKey(a, b))) continue;
          wayBetween(land, a, b);
          return false;
        }
      }
      farRegion(land, rx, ry);
    }
  }
  return true;
}

/** The best far line under a point (highest grade, then nearest), widened by `spread` metres, or null. */
export function farWayHit(land: Land, x: number, y: number, spread: number): WayHit | null {
  let best: WayHit | null = null;
  for (const s of farRegion(land, Math.floor(x / REGION_SIZE), Math.floor(y / REGION_SIZE))) {
    const vx = s.bx - s.ax;
    const vy = s.by - s.ay;
    const len = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * vx + (y - s.ay) * vy) / len));
    const d = Math.hypot(x - (s.ax + vx * t), y - (s.ay + vy * t));
    if (d > s.half + spread) continue;
    if (best === null || s.rank > best.rank || (s.rank === best.rank && d < best.d)) best = { tile: s.tile, rank: s.rank, half: s.half, d };
  }
  return best;
}
