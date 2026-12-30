// What ways and water need of a place (middle, size, gate mouths, wall), kept small so near and far ground share it.
/**
 * A city's full plan costs milliseconds and is too big to keep for every place on the horizon; its shape is a few
 * numbers. Ways are routed from shapes (the raw, all-gates layout's mouths and wall), and water keeps round shapes,
 * so the ground seen from afar is worked out from the very same data as the ground underfoot.
 */
import { CONTENT } from '../../content';
import { hash2 } from './noise';
import { massFeet } from './siteMass';
import { type Pt, type Rect, REGION_SIZE, type SiteSpot, greatAround, rawSiteInRegion, siteSpot } from './sites';

export interface SiteShape extends SiteSpot {
  /** How far out the place reaches from its middle (m). */
  radius: number;
  /** Where ways enter (a city's street ends); empty = the middle. */
  mouths: Pt[];
  /** The walled ground of a city, `margin` m out: ways never cross it. Empty for places without a wall. */
  walls: Rect[];
  margin: number;
  /** Terraces climbing toward the middle (content `layout.terrace`, rolled for this place), or none. */
  terrace?: Terrace;
  /** The land's own rise kept inside it (content `relief`, rolled for this place), or none: dead flat. */
  relief?: Relief;
}

interface Relief {
  keep: number;
  most: number;
  r0: number;
  r1: number;
  /** The broad land at the middle: relief is zero there. */
  mid: number;
}

interface Terrace {
  levels: number;
  step: number;
  reach: number;
  ramp: number;
  wobble: number;
  p1: number;
  p2: number;
}

/** A city's terraces from its layout and its own rolls (0 levels: a flat city). */
function terraceOf(seed: number, l: { terrace?: { levels: readonly [number, number]; step: number; reach: number; ramp: number; wobble: number } }, radius: number, cx: number, cy: number): Terrace | undefined {
  const t = l.terrace;
  if (!t) return undefined;
  const h = (k: number): number => hash2(seed + 9001 + k, cx, cy);
  const levels = t.levels[0] + Math.floor(h(1) * (t.levels[1] - t.levels[0] + 1));
  if (levels <= 0) return undefined;
  return { levels, step: t.step, reach: t.reach * radius, ramp: t.ramp, wobble: t.wobble, p1: h(2) * 6.283, p2: h(3) * 6.283 };
}

/**
 * Metres a place's terraces raise the ground at (x, y): rings of level ground stepping up toward the middle, bent by slow
 * waves round it, each rise a walkable `ramp`. Pure and cheap (asked at every ground sample).
 */
export function terraceLift(s: SiteShape, x: number, y: number): number {
  const t = s.terrace;
  if (!t) return 0;
  const dx = x - s.cx;
  const dy = y - s.cy;
  const d2 = dx * dx + dy * dy;
  const far = t.reach * (1 + t.wobble);
  if (d2 >= far * far) return 0;
  const a = Math.atan2(dy, dx);
  const bend = 1 + t.wobble * (0.6 * Math.sin(3 * a + t.p1) + 0.4 * Math.sin(5 * a + t.p2));
  const u = (1 - Math.sqrt(d2) / (t.reach * bend)) * t.levels;
  if (u <= 0) return 0;
  const k = Math.floor(u);
  if (k >= t.levels) return t.levels * t.step;
  // The last `ramp` metres of each ring rise to the next level (a smooth slope, so streets climb it).
  const w = Math.min(0.9, (t.ramp * t.levels) / (t.reach * bend));
  const f = Math.max(0, (u - k - (1 - w)) / w);
  return (k + f * f * (3 - 2 * f)) * t.step;
}

function reliefOf(seed: number, def: { relief?: { keep: readonly [number, number]; most: number; reach: readonly [number, number] } }, radius: number, cx: number, cy: number, rawGround: Probe): Relief | undefined {
  const r = def.relief;
  if (!r) return undefined;
  const keep = r.keep[0] + hash2(seed + 9101, cx, cy) * (r.keep[1] - r.keep[0]);
  if (keep <= 0) return undefined;
  return { keep, most: r.most, r0: r.reach[0] * radius, r1: r.reach[1] * radius, mid: rawGround(cx, cy) };
}

/**
 * Metres the land's own shape lifts (or lowers) a place's level ground at (x, y), given the raw land there (3 octaves, as `mid`):
 * a share of its rise from the middle, eased to at most `most`, fading out toward the edge (or wall). Pure and cheap.
 */
export function reliefLift(s: SiteShape, x: number, y: number, raw: number): number {
  const r = s.relief;
  if (!r) return 0;
  const d = Math.hypot(x - s.cx, y - s.cy);
  if (d >= r.r1) return 0;
  const t = d <= r.r0 ? 1 : 1 - (d - r.r0) / (r.r1 - r.r0);
  return r.most * Math.tanh(((raw - r.mid) * r.keep) / r.most) * t * t * (3 - 2 * t);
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
      if (s && l?.shape === 'city') {
        const terrace = terraceOf(seed, l, s.radius, sp.cx, sp.cy);
        const relief = reliefOf(seed, def, s.radius, sp.cx, sp.cy, rawGround);
        out = { ...sp, radius: s.radius, mouths: s.mouths ?? [], walls: s.footprint, margin: 2, ...(terrace ? { terrace } : {}), ...(relief ? { relief } : {}) };
      }
    }
    if (!out) {
      const relief = reliefOf(seed, def, def.radius, sp.cx, sp.cy, rawGround);
      out = { ...sp, radius: def.radius, mouths: def.layout.shape === 'mass' ? massFeet(def.layout, sp.cx, sp.cy) : [], walls: [], margin: 0, ...(relief ? { relief } : {}) };
    }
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
