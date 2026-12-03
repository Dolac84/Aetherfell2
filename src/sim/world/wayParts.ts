import { CONTENT } from '../../content';
import { type Pt, type SiteSpot, greatAround, reachBeyond, siteSpot, siteStep } from './sites';
import { type SiteShape, shapeReady, siteShape } from './siteShape';
import type { Span } from './decks';
import type { WayGradeDef } from '../../types';


/**
 * Roads, paths and trails. Places of the world (villages, cities, ruins, stones, camps…) keep a grade of
 * way (content/sites.ts `way`, grades in content/world.ts) and are joined to their nearest neighbours:
 * a link is as good as the lesser grade of its two ends, bends sideways a little, and picks the easiest of a few
 * routes over the land (dry, low, flat). Everything is a pure function of the seed, so every machine lays
 * the same ways, and other systems (the underworld) can follow them (`waysTouching`).
 */

/** The little the roads need to know of the land. */
export interface Land {
  readonly seed: number;
  rawGround(x: number, y: number, octaves?: number): number;
  /** Height of river or lake water at a point, NaN where dry (the sea is not asked: ways keep to land). Without it ways ignore rivers. */
  streamLevelAt?(x: number, y: number): number;
  /** False when no river or lake lies within `r` m of a point (lets ways skip dry stretches); left out = maybe. */
  waterNear?(x: number, y: number, r: number): boolean;
  /** The land as lived on (water carved in, places levelled). Ways ask without `mounds` (raised on a place's final plan,
   *  which itself waits on the ways), so routing never needs a final plan and reads the same whenever it runs. */
  ground?(x: number, y: number, octaves?: number, mounds?: boolean): number;
  /** Ground `g` with the places levelled ('raw': mounds from plans before gates); far prints stand on it, no water worked out. */
  levelled?(x: number, y: number, g: number, mounds: boolean | 'raw'): number;
}

export interface Way {
  /** Same on every machine, however it is asked for. */
  key: string;
  grade: string;
  def: WayGradeDef;
  a: SiteShape;
  b: SiteShape;
  /** The route, from one place's gate to the other's, in world metres. */
  pts: Pt[];
  /** Bridges over the water the route meets (sim/world/decks.ts); the route runs straight across each. */
  spans: Span[];
}

export interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  half: number;
  rank: number;
  tile: string;
}

export interface WayHit {
  tile: string;
  rank: number;
  half: number;
  /** Metres from the middle of the way. */
  d: number;
}

export interface RegionWays {
  ways: Way[];
  cells: Map<number, Seg[]>;
}

export interface Net {
  chosen: Map<string, string[]>;
  ways: Map<string, Way | null>;
  regions: Map<number, RegionWays>;
  /** Far sight of the ways (farWays.ts): the routed lines near each region, widened for coarse samples. */
  far: Map<number, Seg[]>;
}

export const CELL = 32;
export const SPAN = 3;
export const nets = new Map<number, Net>();
/** The land of each seed in use (set by Terrain), so places can ask which of their gates a road uses. */
export const landsBySeed = new Map<number, Land>();

export function netOf(seed: number): Net {
  let n = nets.get(seed);
  if (!n) {
    if (nets.size > 6) nets.clear();
    n = { chosen: new Map(), ways: new Map(), regions: new Map(), far: new Map() };
    nets.set(seed, n);
  }
  return n;
}

export const siteKey = (s: SiteSpot): string => `${s.rx},${s.ry}`;
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const centre = (s: SiteSpot): Pt => ({ x: s.cx, y: s.cy });
export const cellKey = (cx: number, cy: number): number => (cx + 32768) * 65536 + (cy + 32768);

export function gradeOf(s: SiteSpot): string | undefined {
  return CONTENT.sites[s.kind]?.way?.grade;
}

/** Which places with a way lie near, and where (no shapes): what links are chosen from. */
export function spotsAround(land: Land, rx: number, ry: number, span: number): SiteSpot[] {
  const out: SiteSpot[] = [];
  for (const [x, y] of regionsAround(land, rx, ry, span)) {
    const s = siteSpot(land.seed, x, y, (px, py) => land.rawGround(px, py, 3));
    if (s && gradeOf(s) !== undefined) out.push(s);
  }
  return out;
}

/** The regions within `span` of (rx, ry), then those further out whose place is wide enough to reach in (sites.ts greatAround). */
function regionsAround(land: Land, rx: number, ry: number, span: number): [number, number][] {
  const out: [number, number][] = [];
  for (let j = -span; j <= span; j++) for (let i = -span; i <= span; i++) out.push([rx + i, ry + j]);
  for (const s of greatAround(land.seed, rx, ry, span, (x, y) => land.rawGround(x, y, 3))) out.push([s.rx, s.ry]);
  return out;
}

/** The shape of every place with a way, in the regions within `span` of (rx, ry): what ways are routed from. */
export function shapesAround(land: Land, rx: number, ry: number, span: number): SiteShape[] {
  const out: SiteShape[] = [];
  const probe = (x: number, y: number): number => land.rawGround(x, y, 3);
  for (const [x, y] of regionsAround(land, rx, ry, span)) {
    const s = siteShape(land.seed, x, y, probe);
    if (s && gradeOf(s) !== undefined) out.push(s);
  }
  return out;
}

/** Lays out at most one missing city shape within `span` of (rx, ry); true when all there are ready. */
export function warmShapes(land: Land, rx: number, ry: number, span: number): boolean {
  const probe = (x: number, y: number): number => land.rawGround(x, y, 3);
  for (const [x, y] of regionsAround(land, rx, ry, span)) {
    if (shapeReady(land.seed, x, y, probe)) continue;
    // A big city's plan is worked a few streets a call; its shape is read once the plan is done.
    if (siteStep(land.seed, x, y, probe, false)) siteShape(land.seed, x, y, probe);
    return false;
  }
  return true;
}

/** The neighbours a place reaches out to: nearest first, skipping any that lie behind a nearer one on the same line. */
export function chosen(land: Land, a: SiteSpot): string[] {
  const net = netOf(land.seed);
  const key = siteKey(a);
  const hit = net.chosen.get(key);
  if (hit) return hit;
  const links = CONTENT.sites[a.kind]?.way?.links ?? 0;
  const reach = CONTENT.world.roads.reach;
  const ca = centre(a);
  // Reach runs edge to edge, so a wide place links as readily as a small one (and looks as far further out as it is wide).
  const rad = (s: SiteSpot): number => CONTENT.sites[s.kind]?.radius ?? 0;
  const near = spotsAround(land, a.rx, a.ry, SPAN + reachBeyond(rad(a)))
    .filter((s) => s !== a && siteKey(s) !== key)
    .map((s) => ({ s, d: dist(ca, centre(s)) }))
    .filter((e) => e.d - rad(a) - rad(e.s) <= reach)
    .sort((p, q) => p.d - q.d || (siteKey(p.s) < siteKey(q.s) ? -1 : 1));
  const out: SiteSpot[] = [];
  for (const e of near) {
    if (out.length >= links) break;
    const shadowed = out.some((c) => dist(ca, centre(c)) + dist(centre(c), centre(e.s)) < e.d * 1.12);
    if (!shadowed) out.push(e.s);
  }
  const keys = out.map(siteKey);
  net.chosen.set(key, keys);
  return keys;
}

/** Where a way enters a place coming from `from`: its nearest mouth (a city's street ends), or its middle. */
export function mouth(s: SiteSpot, from: Pt): Pt {
  const ms = s.mouths;
  if (!ms || ms.length === 0) return centre(s);
  let best = ms[0] as Pt;
  for (const m of ms) if (dist(m, from) < dist(best, from)) best = m;
  return best;
}
