// What ways and water need of a place (middle, size, gate mouths, wall), kept small so near and far ground share it.
/**
 * A city's full plan costs milliseconds and is too big to keep for every place on the horizon; its shape is a few
 * numbers. Ways are routed from shapes (the raw, all-gates layout's mouths and wall), and water keeps round shapes,
 * so the ground seen from afar is worked out from the very same data as the ground underfoot.
 */
import { CONTENT } from '../../content';
import { type Pt, type Rect, REGION_SIZE, type SiteSpot, greatAround, rawSiteInRegion, siteSpot } from './sites';

export interface SiteShape extends SiteSpot {
  /** How far out the place reaches from its middle (m). */
  radius: number;
  /** Where ways enter (a city's street ends); empty = the middle. */
  mouths: Pt[];
  /** The walled ground of a city, `margin` m out: ways never cross it. Empty for places without a wall. */
  walls: Rect[];
  margin: number;
}

const shapes = new Map<string, SiteShape | null>();
type Probe = (x: number, y: number) => number;

/** True when the region's shape is ready (or cheap: only cities lay out a plan). */
export function shapeReady(seed: number, rx: number, ry: number, rawGround: Probe): boolean {
  if (shapes.has(`${seed}:${rx}:${ry}`)) return true;
  const sp = siteSpot(seed, rx, ry, rawGround);
  return !sp || CONTENT.sites[sp.kind]?.layout.shape !== 'city';
}

export function siteShape(seed: number, rx: number, ry: number, rawGround: Probe): SiteShape | null {
  const key = `${seed}:${rx}:${ry}`;
  const hit = shapes.get(key);
  if (hit !== undefined) return hit;
  if (shapes.size > 65536) shapes.clear();
  const sp = siteSpot(seed, rx, ry, rawGround);
  const def = sp ? CONTENT.sites[sp.kind] : undefined;
  let out: SiteShape | null = null;
  if (sp && def) {
    if (def.layout.shape === 'city') {
      const s = rawSiteInRegion(seed, rx, ry, rawGround);
      const l = s?.layout;
      if (s && l?.shape === 'city') out = { ...sp, radius: s.radius, mouths: s.mouths ?? [], walls: s.footprint, margin: 2 };
    }
    out ??= { ...sp, radius: def.radius, mouths: [], walls: [], margin: 0 };
  }
  shapes.set(key, out);
  return out;
}

/** The shapes of the places in the 3x3 regions round a point, and wider ones reaching it (what water keeps clear of). */
const nearBy = new Map<number, SiteShape[]>();
let nearSeed = NaN;

export function shapesNear(seed: number, x: number, y: number, rawGround: Probe): SiteShape[] {
  const rx = Math.floor(x / REGION_SIZE);
  const ry = Math.floor(y / REGION_SIZE);
  // Asked at every ground sample: the list is kept per region (shapes never change once made).
  if (seed !== nearSeed) (nearBy.clear(), (nearSeed = seed));
  const key = (rx + 32768) * 65536 + (ry + 32768);
  const hit = nearBy.get(key);
  if (hit) return hit;
  if (nearBy.size > 65536) nearBy.clear();
  const out: SiteShape[] = [];
  nearBy.set(key, out);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const s = siteShape(seed, rx + i, ry + j, rawGround);
    if (s) out.push(s);
  }
  for (const sp of greatAround(seed, rx, ry, 1, rawGround)) {
    const s = siteShape(seed, sp.rx, sp.ry, rawGround);
    if (s) out.push(s);
  }
  return out;
}
