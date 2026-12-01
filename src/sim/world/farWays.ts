// The ways seen from far away: the same links between the same places, each drawn as a cheap line made from the seed (no water or bridge costing), so far ground shows its roads without routing them.
/**
 * Routing a way properly (wayRoute.ts) costs milliseconds; the far ground covers thousands of links. So far off, each
 * link takes the bend the real router would most likely take, judged on coarse ground samples alone. It is a pure
 * function of the seed: what you see on the horizon never depends on where anyone has been. It reads only where each
 * place is (siteSpot), never its layout, so a far line runs middle to middle rather than gate to gate.
 */
import { CONTENT } from '../../content';
import { REGION_SIZE, type Pt, type SiteSpot } from './sites';
import { type Land, SPAN, type Seg, type WayHit, cellKey, chosen, dist, netOf, siteKey, spotsAround } from './wayParts';
import { linkOf, route } from './wayRoute';

/** Lines reach this far past a region's edge (metres): the widest far sample spread plus the widest way. */
const MARGIN = 160;
/** Metres between the coarse ground samples that choose a far line's bend. */
const STEP = 48;

function sketch(land: Land, a: SiteSpot, b: SiteSpot): Seg[] {
  const link = linkOf(land, a, b);
  if (!link) return [];
  const net = netOf(land.seed);
  const hit = net.sketches.get(link.key);
  if (hit) return hit;
  if (net.sketches.size > 40000) net.sketches.clear();
  const r = CONTENT.world.roads;
  let best: Pt[] | null = null;
  let bestCost = Infinity;
  for (const bend of [0, 0.5, -0.5, 1, -1]) {
    const pts = route(link.pa, link.pb, bend, link.def.wander, link.phase);
    let c = 0;
    let bad = 0;
    let n = 0;
    let prev = Number.NaN;
    let left = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i] as Pt;
      const q = pts[i + 1] as Pt;
      const len = dist(p, q);
      for (; left < len; left += STEP) {
        const t = left / len;
        const g = land.rawGround(p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t, 3);
        n++;
        if (g < r.lowest || g > r.highest) bad++;
        if (!Number.isNaN(prev)) c += Math.abs(g - prev) * 0.6;
        prev = g;
      }
      left -= len;
    }
    if (n > 0 && bad / n > r.wet) continue;
    if (c + bad * 40 < bestCost) {
      bestCost = c + bad * 40;
      best = pts;
    }
  }
  const segs: Seg[] = [];
  const d = link.def;
  if (best) for (let i = 0; i + 1 < best.length; i++) {
    const p = best[i] as Pt;
    const q = best[i + 1] as Pt;
    segs.push({ ax: p.x, ay: p.y, bx: q.x, by: q.y, half: d.width / 2, rank: d.rank, tile: d.tile });
  }
  net.sketches.set(link.key, segs);
  return segs;
}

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
  const sites = spotsAround(land, rx, ry, SPAN + 1);
  const byKey = new Map(sites.map((s) => [siteKey(s), s] as const));
  const out: Seg[] = [];
  const seen = new Set<Seg[]>();
  for (const a of sites) {
    for (const bk of chosen(land, a)) {
      const b = byKey.get(bk);
      if (!b) continue;
      const segs = sketch(land, a, b);
      if (seen.has(segs)) continue;
      seen.add(segs);
      for (const s of segs) if (Math.max(s.ax, s.bx) >= x0 && Math.min(s.ax, s.bx) <= x1 && Math.max(s.ay, s.by) >= y0 && Math.min(s.ay, s.by) <= y1) out.push(s);
    }
  }
  net.far.set(k, out);
  return out;
}

/** Works out at most one region's far lines in the box; true when all there are ready. */
export function warmFar(land: Land, x0: number, y0: number, x1: number, y1: number): boolean {
  const net = netOf(land.seed);
  for (let ry = Math.floor(y0 / REGION_SIZE); ry <= Math.floor(y1 / REGION_SIZE); ry++) {
    for (let rx = Math.floor(x0 / REGION_SIZE); rx <= Math.floor(x1 / REGION_SIZE); rx++) {
      if (net.far.has(cellKey(rx, ry))) continue;
      farRegion(land, rx, ry);
      return false;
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
