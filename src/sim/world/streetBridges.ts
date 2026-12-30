// Bridges where a town's own streets cross its water: planned once per place, a few streets a step ahead of the ground that reads them.
import { CONTENT } from '../../content';
import { hash2 } from './noise';
import type { SiteLayout } from './sites';
import type { Terrain } from './terrain';
import { planBridge } from './decks';
import { quayTop } from './banks';
import type { Span, Wet } from './decks';
import { lengthOf, pointAt } from './cityLines';
import { spansMeet } from './crossings';

/** Street metres walked between two steps of a plan (a few milliseconds of work). */
const STEP_METRES = 600;

const bridged = new Map<number, Map<string, Span[]>>();
/** Plans begun but not finished, by seed and place. */
const planning = new Map<string, Generator<void, Span[]>>();

function cacheOf(seed: number): Map<string, Span[]> {
  let byKey = bridged.get(seed);
  if (!byKey) {
    if (bridged.size > 6) bridged.clear();
    byKey = new Map();
    bridged.set(seed, byKey);
  }
  return byKey;
}

const keyOf = (site: SiteLayout): string => `${site.rx}:${site.ry}:${site.streets.length}`;

/**
 * Bridges where a place's streets cross its river or lake: each wet run along a street gets a span (decks.ts `planBridge`)
 * of a kind its district builds (`DistrictDef.river`: none, or now and then none, in a poor one). Widest streets first;
 * a bridge that would touch one already planned is left out, so no two cross.
 */
function* bridgeSteps(land: Terrain, site: SiteLayout): Generator<void, Span[]> {
  const out: Span[] = [];
  // Ramps plan onto the quay a walled district fills its bank up to, so a bridge lands on it rather than in a dip cut into it.
  const wet: Wet = {
    waterLevelAt: (x, y) => land.waterLevelAt(x, y),
    groundAt: (x, y) => {
      const q = quayTop(land, site, Math.floor(x), Math.floor(y));
      const g = land.ground(x, y);
      return Number.isNaN(q) ? g : Math.max(g, q);
    },
  };
  const order = site.streets.map((st, i) => ({ st, i })).sort((a, b) => b.st.w - a.st.w || a.i - b.i);
  let walked = 0;
  for (const { st, i } of order) {
    // Walk the street a metre at a time; each wet stretch gets one span across it.
    const len = lengthOf(st.pts);
    let from: number | null = null;
    for (let t = 0; t <= len + 1; t++) {
      const p = pointAt(st.pts, t).p;
      const isWet = t <= len && !Number.isNaN(land.streamLevelAt(p.x, p.y));
      if (isWet && from === null) from = t;
      if (isWet || from === null) continue;
      const mid = pointAt(st.pts, (from + t - 1) / 2);
      const river = site.districtAt?.(Math.floor(mid.p.x), Math.floor(mid.p.y))?.river;
      const f = from;
      from = null;
      if (river?.ford && hash2(land.seed + 911, Math.floor(mid.p.x), Math.floor(mid.p.y)) < river.ford) continue;
      const span = planBridge(wet, `st:${site.rx}:${site.ry}:${i}:${f}`, mid.p, mid.dir, st.w, river?.bridges ?? CONTENT.world.water.town.bridge);
      if (span && !out.some((o) => spansMeet(o, span, 1))) out.push(span);
    }
    walked += len;
    if (walked >= STEP_METRES) {
      walked = 0;
      yield;
    }
  }
  return out;
}

/** Works a place's plan `steps` steps on (Infinity: to the end); its bridges once done, else null. */
function planOn(land: Terrain, site: SiteLayout, steps: number): Span[] | null {
  const byKey = cacheOf(land.seed);
  const key = keyOf(site);
  const hit = byKey.get(key);
  if (hit) return hit;
  const pk = `${land.seed}:${key}`;
  let g = planning.get(pk);
  if (!g) {
    if (planning.size > 64) planning.clear();
    planning.set(pk, (g = bridgeSteps(land, site)));
  }
  for (let n = 0; n < steps; n++) {
    const r = g.next();
    if (!r.done) continue;
    planning.delete(pk);
    byKey.set(key, r.value);
    return r.value;
  }
  return null;
}

export function streetBridges(land: Terrain, site: SiteLayout): Span[] {
  return planOn(land, site, Infinity) ?? [];
}

/** Works one step of a missing street-bridge plan for the places round the box; true when all there are ready. */
export function warmBridges(land: Terrain, x0: number, y0: number, x1: number, y1: number): boolean {
  for (const site of land.sitesNear((x0 + x1) / 2, (y0 + y1) / 2)) if (!planOn(land, site, 1)) return false;
  return true;
}
