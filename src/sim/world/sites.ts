import type { DistrictDef, HouseGeometry, LocationKind, PlannedStructure, SiteDef, SiteLayoutDef, TileKind } from '../../types';
import { CONTENT } from '../../content';
import { finish } from './siteFeatures';
import { villageLayout, villagePaint } from './siteVillage';
import { gateRule } from './gateRule';
import { hash2 } from './noise';
import { isWater, waterNear } from './water';
import { indexPlan } from './siteIndex';
import { cityPlanSteps } from './city';
import type { CityPlan } from './cityParts';

export { structuresIn } from './siteIndex';

import { REGION_SIZE, greatest, kindFor, mayBeGreat, siteName, yieldsToGreater } from './siteKinds';

export { REGION_SIZE, greatest, kindFor, mayBeGreat, siteName } from './siteKinds';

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

/** A street as laid: its middle line (a polyline) and its width. */
export interface StreetRun {
  pts: Pt[];
  w: number;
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
  /** Street runs: where one meets a river it crosses on a bridge (crossings.ts). */
  streets: StreetRun[];
  /** Tile laid at a spot by the layout itself, or null to leave it (cities draw streets this way). */
  paint?: (x: number, y: number) => TileKind | null;
  /** The city district at a cell (how it meets its river: banks, walls, bridges). */
  districtAt?: (x: number, y: number) => DistrictDef | undefined;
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


/** Plans still being worked out a slice at a time (a megacity is thousands of buildings), by `raw:` or `final:` key. */
const pending = new Map<string, Generator<void, CityPlan>>();
/** Slices of a city plan one warming call works (a slice is about a street's houses). */
const SLICES = 8;
const wetter = (seed: number) => (x: number, y: number, margin = 0): boolean => (margin > 0 ? waterNear(seed, x, y, margin) : isWetAt(seed, x, y));

/** Works the plan on by up to `slices`; the plan when done, else undefined (the rest waits for the next call). */
function advance(key: string, make: () => Generator<void, CityPlan>, slices: number): CityPlan | undefined {
  let g = pending.get(key);
  if (!g) {
    if (pending.size > 64) pending.clear();
    g = make();
    pending.set(key, g);
  }
  for (let k = 0; k < slices; k++) {
    const n = g.next();
    if (n.done) {
      pending.delete(key);
      return n.value;
    }
  }
  return undefined;
}

/** True when a region's place needs no more working out (none, not a city, or its city plan is cached). */
export function siteFinished(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): boolean {
  const site = rawSiteInRegion(seed, rx, ry, rawGround);
  return !site || site.layout.shape !== 'city' || !gateRule.current || site.gates.length === 0 || finalCache.has(`${seed}:${rx}:${ry}`);
}

/**
 * One piece of the costly work on a region's place: a few slices of its plan as first laid out, then (`final`) of the
 * plan with only the gates roads use. True once nothing is left; the call that finishes a stage still says false.
 */
export function siteStep(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number, final = true): boolean {
  if (!cache.has(`${seed}:${rx}:${ry}`)) {
    rawStep(seed, rx, ry, rawGround, SLICES);
    return false;
  }
  if (!final || siteFinished(seed, rx, ry, rawGround)) return true;
  // The final plan opens gates only where ways leave: those are routed first, a piece a step.
  const raw = rawSiteInRegion(seed, rx, ry, rawGround);
  if (raw && gateRule.warm && !gateRule.warm(seed, raw)) return false;
  finalStep(seed, rx, ry, rawGround, SLICES);
  return false;
}

/**
 * Pure: which site (if any) sits in region (rx, ry)? Ground suitability is checked by the caller-provided probe.
 * A walled city comes back with gates only where a road uses them (the roads themselves are laid from `rawSiteInRegion`).
 */
export function siteInRegion(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): SiteLayout | null {
  return finalStep(seed, rx, ry, rawGround, Infinity) ?? null;
}

function finalStep(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number, slices: number): SiteLayout | null | undefined {
  const site = rawSiteInRegion(seed, rx, ry, rawGround);
  const l = site?.layout;
  if (!site || l?.shape !== 'city' || !gateRule.current || site.gates.length === 0) return site;
  const key = `${seed}:${rx}:${ry}`;
  const done = finalCache.get(key);
  if (done) return done;
  if (finishing.has(key)) return site;
  finishing.add(key);
  try {
    const open = gateRule.current(seed, site);
    if (!open) return site;
    const c = advance(`final:${key}`, () => cityPlanSteps(seed, rx, ry, site.cx, site.cy, l, wetter(seed), open), slices);
    if (!c) return undefined;
    const out = finish({ ...site, plan: c.plan, index: indexPlan(c.plan), paint: c.paint, mouths: c.mouths, gates: c.gates, houses: c.houses, square: c.square, signs: c.signs, streets: c.streets, districtAt: c.districtAt });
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

/** Regions a place of this radius reaches beyond its neighbours (0 for all but the widest): its middle lies 64..192 m into its region. */
export function reachBeyond(radius: number): number {
  return Math.max(0, Math.ceil((radius + 48 - 64) / REGION_SIZE) - 1);
}

const reaching = new Map<number, SiteSpot[]>();
let reachingSeed = NaN;
const NONE: SiteSpot[] = [];

/**
 * The places so wide (a megacity) that they reach region (rx, ry) from further than `span` regions out. Every scan of
 * the regions round a spot adds these, so a place of any size is found wherever it lies, at the cost of a cached list.
 */
export function greatAround(seed: number, rx: number, ry: number, span: number, rawGround: (x: number, y: number) => number): SiteSpot[] {
  const far = reachBeyond(greatest());
  if (far === 0) return NONE;
  if (seed !== reachingSeed) (reaching.clear(), (reachingSeed = seed));
  const key = ((rx + 32768) * 65536 + (ry + 32768)) * 16 + span;
  const hit = reaching.get(key);
  if (hit) return hit;
  const out: SiteSpot[] = [];
  for (let j = -span - far; j <= span + far; j++) {
    for (let i = -span - far; i <= span + far; i++) {
      const d = Math.max(Math.abs(i), Math.abs(j));
      if (d <= span || !mayBeGreat(seed, rx + i, ry + j)) continue;
      const sp = siteSpot(seed, rx + i, ry + j, rawGround);
      if (sp && d <= span + reachBeyond(CONTENT.sites[sp.kind]?.radius ?? 0)) out.push(sp);
    }
  }
  if (reaching.size > 65536) reaching.clear();
  reaching.set(key, out);
  return out;
}

/** The place as first laid out, every dry gate open: what roads are routed from. */
export function rawSiteInRegion(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): SiteLayout | null {
  return rawStep(seed, rx, ry, rawGround, Infinity) ?? null;
}

function rawStep(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number, slices: number): SiteLayout | null | undefined {
  const key = `${seed}:${rx}:${ry}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const sp = siteSpot(seed, rx, ry, rawGround);
  const def = sp ? CONTENT.sites[sp.kind] : undefined;
  const l = def?.layout;
  let c: CityPlan | undefined;
  if (sp && l?.shape === 'city') {
    c = advance(`raw:${key}`, () => cityPlanSteps(seed, rx, ry, sp.cx, sp.cy, l, wetter(seed)), slices);
    if (!c) return undefined;
  }
  if (cache.size > 4096) cache.clear();
  const site = sp && def ? layout(seed, sp.kind, def, rx, ry, sp.cx, sp.cy, c) : null;
  cache.set(key, site);
  return site;
}

function layout(seed: number, kind: LocationKind, def: SiteDef, rx: number, ry: number, cx: number, cy: number, c?: CityPlan): SiteLayout {
  const l = def.layout;
  const wet = wetter(seed);
  const name = siteName(seed, rx, ry, kind);
  if (l.shape === 'city' && c) {
    return finish({ kind, rx, ry, cx, cy, radius: c.radius, name, layout: l, houses: c.houses, plan: c.plan, index: indexPlan(c.plan), square: c.square, paint: c.paint, mouths: c.mouths, footprint: c.footprint, gates: c.gates, signs: c.signs, streets: c.streets, districtAt: c.districtAt, mounds: [], workplaces: [] });
  }
  const v = l.shape === 'village' ? villageLayout(seed, l, rx, ry, cx, cy, wet) : { houses: [], plan: [] };
  const r = def.radius;
  const paint = l.shape === 'village' ? villagePaint(seed, l, cx, cy, r, v.houses) : undefined;
  return finish({ kind, rx, ry, cx, cy, radius: r, name, layout: l, houses: v.houses, plan: v.plan, index: indexPlan(v.plan), square: { x: cx, y: cy }, ...(paint ? { paint } : {}), footprint: [{ x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r }], gates: [], signs: [], streets: [], mounds: [], workplaces: [] });
}
