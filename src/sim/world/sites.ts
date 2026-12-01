import type { HouseGeometry, LocationKind, PlannedStructure, SiteDef, SiteLayoutDef, TileKind } from '../../types';
import { CONTENT, fillText } from '../../content';
import { cityLayout } from './city';
import type { Line } from './cityParts';
import { finish } from './siteFeatures';
import { villageLayout } from './siteVillage';
import { gateRule } from './gateRule';
import { hash2 } from './noise';
import { isWater } from './water';

/** World is divided into 256 m regions; each may hold one site (kinds and odds in content/sites.ts). */
export const REGION_SIZE = 256;

export interface Pt {
  x: number;
  y: number;
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** One dwelling as laid out: the ground it covers (x0..y1), the cell outside its door, and the plan for it. */
export interface House extends Rect {
  /** The cell just outside the door. */
  doorX: number;
  doorY: number;
  /** Which recipe (content/structures.ts). */
  building: string;
  /** Everything it covers, with a margin. */
  bounds: Rect;
  structure: PlannedStructure;
  /** Where its door, way in, home spot and ground-floor room fall. */
  geometry: HouseGeometry;
}

/** A raised mound of earth under a building: a flat top over the box (inclusive), `h` m high, sloping out `skirt` m. */
export interface Mound extends Rect {
  h: number;
  skirt: number;
}

/** A sign to set up: which thing, where, and what it reads (`{place}` is the place's name). */
export interface Signpost {
  thing: string;
  x: number;
  y: number;
  text: string;
}

/** A street along `axis` (its line `c` across, wandering as cityParts `wander` says) from `a` to `b` along. */
export interface StreetRun {
  axis: 'x' | 'y';
  line: Line;
  a: number;
  b: number;
}

export interface SiteLayout {
  kind: LocationKind;
  rx: number;
  ry: number;
  cx: number;
  cy: number;
  radius: number;
  name: string;
  /** How it is laid out, straight from its site definition. */
  layout: SiteLayoutDef;
  /** Where people live (empty for places without houses). */
  houses: House[];
  /** Everything to raise in the 3D layer, in the order it should go up. */
  plan: PlannedStructure[];
  /** The plan sorted into 16 m squares, for quick lookups of what stands where. */
  index: Map<number, PlannedStructure[]>;
  /** Where people gather by day. */
  square: { x: number; y: number };
  /** Where roads join the place from outside (a city's street ends); left out = the middle. */
  mouths?: Pt[];
  /** The ground its built-up parts cover (a city's wards, whole-cell boxes): what water, ports and bridges must fit round. */
  footprint: Rect[];
  /** Where its wall's gates open (cities); empty for places without a wall. */
  gates: Pt[];
  /** Earth raised under buildings that stand on a mound (terrain.ts lifts the ground over them). */
  mounds: Mound[];
  /** Buildings with people working in them (shops, inns, barracks), nearest the middle first; their staff live there. */
  workplaces: House[];
  /** Signposts and shop signs to set up once its buildings stand. */
  signs: Signpost[];
  /** Straight (or wandering) street runs: where one meets a river it crosses on a bridge (crossings.ts). */
  streets: StreetRun[];
  /** Tile laid at a spot by the layout itself, or null to leave it (cities draw streets this way). */
  paint?: (x: number, y: number) => TileKind | null;
}

const SYL_A = ['Ash', 'Bram', 'Cor', 'Dun', 'El', 'Fen', 'Gar', 'Hal', 'Ire', 'Kel', 'Lor', 'Mor', 'Nor', 'Os', 'Pell', 'Rav', 'Sel', 'Thorn', 'Ul', 'Wyn'];
const SYL_B = ['brook', 'ford', 'mere', 'wick', 'stead', 'holt', 'hollow', 'gate', 'barrow', 'moor', 'field', 'crest', 'well', 'dell', 'haven', 'reach'];

/** A made-up name for the place in region (rx, ry), shaped by its site's name pattern. */
export function siteName(seed: number, rx: number, ry: number, kind: LocationKind): string {
  const a = SYL_A[Math.floor(hash2(seed + 11, rx, ry) * SYL_A.length)] ?? 'Ash';
  const b = SYL_B[Math.floor(hash2(seed + 12, rx, ry) * SYL_B.length)] ?? 'ford';
  return fillText(CONTENT.sites[kind]?.name ?? '{base}', { a, base: a + b });
}

/**
 * Is there a river or lake at this spot? Places keep off water. The water of the world is a plain
 * function of the seed that reads no places (so there is no loop); this is where it plugs in.
 */
function isWetAt(seed: number, x: number, y: number): boolean {
  return isWater(seed, x, y);
}

const cache = new Map<string, SiteLayout | null>();
const finalCache = new Map<string, SiteLayout>();
const finishing = new Set<string>();

/** A steady number for a site id, so its rolls depend on its name, not on where it is listed. */
function idSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Which kind of site a region holds. Every kind rolls for itself, by its own id, against its
 * `chance`; kinds whose ground does not suit the spot drop out. If several are left, the higher
 * `priority` wins, then the one that rolled furthest under its chance. So adding a new kind of
 * place never moves an old one, except where the new one wins an overlap (give it a lower priority
 * than the old ones to rule that out too).
 */
export function kindFor(seed: number, rx: number, ry: number, groundAtCentre: number): LocationKind | null {
  let best: LocationKind | null = null;
  let bestPriority = -Infinity;
  let bestScore = Infinity;
  for (const [id, def] of Object.entries(CONTENT.sites)) {
    if (def.chance <= 0) continue;
    const roll = hash2((seed + 3) ^ idSeed(id), rx, ry);
    if (roll >= def.chance) continue;
    if (!(groundAtCentre > def.ground[0] && groundAtCentre < def.ground[1])) continue;
    const priority = def.priority ?? 0;
    const score = roll / def.chance;
    if (priority > bestPriority || (priority === bestPriority && score < bestScore)) {
      best = id;
      bestPriority = priority;
      bestScore = score;
    }
  }
  return best;
}

/** Sites at least this wide claim the ground round them. */
const GREAT = 100;

/** Does a bigger (or equal and earlier) place in a neighbouring region cover this one's spot? */
function yieldsToGreater(seed: number, rx: number, ry: number, cx: number, cy: number, kind: LocationKind, rawGround: (x: number, y: number) => number): boolean {
  const mine = CONTENT.sites[kind];
  if (!mine) return false;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      if (i === 0 && j === 0) continue;
      const nx = rx + i;
      const ny = ry + j;
      const ncx = Math.floor(nx * REGION_SIZE + 64 + hash2(seed + 4, nx, ny) * 128);
      const ncy = Math.floor(ny * REGION_SIZE + 64 + hash2(seed + 5, nx, ny) * 128);
      const k = kindFor(seed, nx, ny, rawGround(ncx, ncy));
      const other = k ? CONTENT.sites[k] : undefined;
      if (!k || !other || other.radius < GREAT) continue;
      const stronger = other.radius > mine.radius || (other.radius === mine.radius && (other.priority ?? 0) >= (mine.priority ?? 0) && (nx < rx || (nx === rx && ny < ry)));
      if (stronger && Math.hypot(ncx - cx, ncy - cy) < other.radius + (mine.radius >= GREAT ? mine.radius : 0) + 30) return true;
    }
  }
  return false;
}

/**
 * Pure: which site (if any) sits in region (rx, ry)? Ground suitability is checked by the caller-provided probe.
 * A walled city comes back with gates only where a road uses them (the roads themselves are laid from `rawSiteInRegion`).
 */
/** True when a region's place needs no more working out (none, not a city, or its city plan is cached). */
export function siteFinished(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): boolean {
  const site = rawSiteInRegion(seed, rx, ry, rawGround);
  return !site || site.layout.shape !== 'city' || !gateRule.current || site.gates.length === 0 || finalCache.has(`${seed}:${rx}:${ry}`);
}

export function siteInRegion(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): SiteLayout | null {
  const site = rawSiteInRegion(seed, rx, ry, rawGround);
  if (!site || site.layout.shape !== 'city' || !gateRule.current || site.gates.length === 0) return site;
  const key = `${seed}:${rx}:${ry}`;
  const done = finalCache.get(key);
  if (done) return done;
  if (finishing.has(key)) return site;
  finishing.add(key);
  try {
    const open = gateRule.current(seed, site);
    if (!open) return site;
    const c = cityLayout(seed, rx, ry, site.cx, site.cy, site.layout, (x, y) => isWetAt(seed, x, y), open);
    const out = finish({ ...site, plan: c.plan, index: indexPlan(c.plan), paint: c.paint, mouths: c.mouths, gates: c.gates, houses: c.houses, square: c.square, signs: c.signs, streets: c.streets });
    if (finalCache.size > 1024) finalCache.clear();
    finalCache.set(key, out);
    return out;
  } finally {
    finishing.delete(key);
  }
}

/** Which place a region holds and where its middle is, without laying it out (cheap: the far view reads thousands). */
export type SiteSpot = Pick<SiteLayout, 'kind' | 'rx' | 'ry' | 'cx' | 'cy'> & { mouths?: Pt[] };
const spots = new Map<string, SiteSpot | null>();

export function siteSpot(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): SiteSpot | null {
  const key = `${seed}:${rx}:${ry}`;
  const hit = spots.get(key);
  if (hit !== undefined) return hit;
  if (spots.size > 65536) spots.clear();
  const cx = Math.floor(rx * REGION_SIZE + 64 + hash2(seed + 4, rx, ry) * 128);
  const cy = Math.floor(ry * REGION_SIZE + 64 + hash2(seed + 5, rx, ry) * 128);
  let kind = kindFor(seed, rx, ry, rawGround(cx, cy));
  // Great places claim their room: a small place does not spring up inside a neighbouring city.
  if (kind && yieldsToGreater(seed, rx, ry, cx, cy, kind, rawGround)) kind = null;
  const out = kind ? { kind, rx, ry, cx, cy } : null;
  spots.set(key, out);
  return out;
}

/** The place as first laid out, every dry gate open: what roads are routed from. */
export function rawSiteInRegion(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): SiteLayout | null {
  const key = `${seed}:${rx}:${ry}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  if (cache.size > 4096) cache.clear();
  const sp = siteSpot(seed, rx, ry, rawGround);
  const def = sp ? CONTENT.sites[sp.kind] : undefined;
  const site = sp && def ? layout(seed, sp.kind, def, rx, ry, sp.cx, sp.cy) : null;
  cache.set(key, site);
  return site;
}

function layout(seed: number, kind: LocationKind, def: SiteDef, rx: number, ry: number, cx: number, cy: number): SiteLayout {
  const l = def.layout;
  const wet = (x: number, y: number): boolean => isWetAt(seed, x, y);
  const name = siteName(seed, rx, ry, kind);
  if (l.shape === 'city') {
    const c = cityLayout(seed, rx, ry, cx, cy, l, wet);
    return finish({ kind, rx, ry, cx, cy, radius: c.radius, name, layout: l, houses: c.houses, plan: c.plan, index: indexPlan(c.plan), square: c.square, paint: c.paint, mouths: c.mouths, footprint: c.footprint, gates: c.gates, signs: c.signs, streets: c.streets, mounds: [], workplaces: [] });
  }
  const v = l.shape === 'village' ? villageLayout(seed, l, rx, ry, cx, cy, wet) : { houses: [], plan: [] };
  const r = def.radius;
  return finish({ kind, rx, ry, cx, cy, radius: r, name, layout: l, houses: v.houses, plan: v.plan, index: indexPlan(v.plan), square: { x: cx, y: cy }, footprint: [{ x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r }], gates: [], signs: [], streets: [], mounds: [], workplaces: [] });
}

const BUCKET = 16;
const bucketKey = (bx: number, by: number): number => (bx + 65536) * 131072 + (by + 65536);

function indexPlan(plan: readonly PlannedStructure[]): Map<number, PlannedStructure[]> {
  const out = new Map<number, PlannedStructure[]>();
  for (const s of plan) {
    for (let by = Math.floor(s.y / BUCKET); by <= Math.floor((s.y + s.fy - 1) / BUCKET); by++) {
      for (let bx = Math.floor(s.x / BUCKET); bx <= Math.floor((s.x + s.fx - 1) / BUCKET); bx++) {
        const k = bucketKey(bx, by);
        const list = out.get(k);
        if (list) list.push(s);
        else out.set(k, [s]);
      }
    }
  }
  return out;
}

/** The planned structures touching a box of world cells (inclusive). */
export function structuresIn(site: SiteLayout, x0: number, y0: number, x1: number, y1: number): PlannedStructure[] {
  const out: PlannedStructure[] = [];
  for (let by = Math.floor(y0 / BUCKET); by <= Math.floor(y1 / BUCKET); by++) {
    for (let bx = Math.floor(x0 / BUCKET); bx <= Math.floor(x1 / BUCKET); bx++) {
      for (const s of site.index.get(bucketKey(bx, by)) ?? []) if (!out.includes(s) && s.x <= x1 && s.x + s.fx > x0 && s.y <= y1 && s.y + s.fy > y0) out.push(s);
    }
  }
  return out;
}
