import type { DistrictDef, HouseGeometry, LocationKind, PlannedStructure, SiteDef, SiteLayoutDef, TileKind } from '../../types';
import { CONTENT } from '../../content';
import { finish } from './siteFeatures';
import { villageFields, villageLayout, villagePaint } from './siteVillage';
import { gateRule } from './gateRule';
import { countryOf } from './countries';
import { hash2 } from './noise';
import { isWater, warmWaterAround, waterNear } from './water';
import { indexPlan } from './siteIndex';
import { massFeet, massSquares } from './siteMass';
import { rareAt, rareCovers } from './rareSites';
import { cityPlanSteps, cityRadius } from './city';
import type { CityPlan } from './cityParts';

export { structuresIn } from './siteIndex';

import { shorePlace } from './siteShore';
import { REGION_SIZE, builtIn, greatest, kindFor, mayBeGreat, siteName, villageIn, yieldsToGreater } from './siteKinds';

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

/** A place folk gather: its middle, how far they spread over it (m), and how strongly it draws them. */
export interface GatherSpot {
  x: number;
  y: number;
  r: number;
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
  /** The middle of its main square. */
  square: { x: number; y: number };
  /** Every place folk gather (plazas, a village square, the steps of a church): each picks one near home. */
  gathers: GatherSpot[];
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
  /** A city's open grounds (parks, commons, a cathedral's close): their name and whole-cell box. */
  grounds?: NamedRect[];
  /** Where its common stores stand (a city: by the heart's plaza and each quarter's); left out, by the main square. */
  stores?: Pt[];
  /** A village's worked fields (whole-cell boxes): rows of crop its farmers tend. */
  fields?: Rect[];
}

/** A named whole-cell box. */
export interface NamedRect extends Rect {
  name: string;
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
/**
 * A city's plan is several MB (its street grid, district map, thousands of buildings): only the most recently used few
 * are kept in each cache. One asked for again is worked out again, the same (the world system warms the plans of
 * cities the party comes near a few streets a step, so none is ever worked out in one long step where anyone is).
 */
const CITY_KEEP = 6;

/** Keys of each cache's cities, least recently used first (a handful: asking the same city again is one comparison). */
const order = new Map<Map<string, unknown>, string[]>([[cache, []], [finalCache, []]]);

/** The cached place at `key`; a city is marked used last. */
function recall<T extends SiteLayout | null>(m: Map<string, T>, key: string): T | undefined {
  const hit = m.get(key);
  if (hit?.layout.shape === 'city') {
    const o = order.get(m)!;
    if (o[o.length - 1] !== key) {
      const i = o.indexOf(key);
      if (i >= 0) o.splice(i, 1);
      o.push(key);
    }
  }
  return hit;
}

/** Keeps `v` at `key`; past CITY_KEEP cities the least recently used city plans go. */
function keep<T extends SiteLayout | null>(m: Map<string, T>, key: string, v: T): void {
  const o = order.get(m)!;
  if (m.size > (m === cache ? 4096 : 1024)) (m.clear(), (o.length = 0));
  m.set(key, v);
  if (v?.layout.shape !== 'city') return;
  const i = o.indexOf(key);
  if (i >= 0) o.splice(i, 1);
  o.push(key);
  while (o.length > CITY_KEEP) m.delete(o.shift()!);
}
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

/** The same, answered without laying anything out: is a city's finished plan at hand? */
export function siteAtHand(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): boolean {
  const key = `${seed}:${rx}:${ry}`;
  return finalCache.has(key) || (cache.has(key) && siteFinished(seed, rx, ry, rawGround));
}

/**
 * One piece of the costly work on a region's place: a few slices of its plan as first laid out, then (`final`) of the
 * plan with only the gates roads use. True once nothing is left; the call that finishes a stage still says false.
 */
export function siteStep(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number, final = true): boolean {
  return sitePiece(seed, rx, ry, rawGround, final, SLICES) === 'done';
}

/** The same step's work on a region's finished place, handed out a slice at a time. */
export function* sitePieces(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): Generator<void, boolean> {
  for (let k = 0; k < SLICES; k++) {
    const did = sitePiece(seed, rx, ry, rawGround, true, 1);
    if (did === 'done') return true;
    yield;
    if (did === 'piece') return false;
  }
  return false;
}

/** 'slice': some of a plan was worked, more may follow in the same step; 'piece': something costly of its own was (rivers, a way). */
function sitePiece(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number, final: boolean, slices: number): 'done' | 'slice' | 'piece' {
  if (!cache.has(`${seed}:${rx}:${ry}`)) {
    // A city's plan asks for the water all over its ground: those rivers are traced a few a step first.
    if (!pending.has(`raw:${seed}:${rx}:${ry}`) && !riversReady(seed, rx, ry, rawGround)) return 'piece';
    rawStep(seed, rx, ry, rawGround, slices);
    return 'slice';
  }
  if (!final || siteFinished(seed, rx, ry, rawGround)) return 'done';
  // The final plan opens gates only where ways leave: those are routed first, a piece a step.
  const raw = rawSiteInRegion(seed, rx, ry, rawGround);
  if (raw && gateRule.warm && !gateRule.warm(seed, raw)) return 'piece';
  finalStep(seed, rx, ry, rawGround, slices);
  return 'slice';
}

/** True once the rivers under a city's whole ground (its widest outline and the streets past it) are traced, or it is no city. */
function riversReady(seed: number, rx: number, ry: number, rawGround: (x: number, y: number) => number): boolean {
  const sp = siteSpot(seed, rx, ry, rawGround);
  const l = sp ? CONTENT.sites[sp.kind]?.layout : undefined;
  if (!sp || l?.shape !== 'city') return true;
  return warmWaterAround(seed, sp.cx, sp.cy, l.size[1] * (1 + l.wobble) + 48);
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
  const done = recall(finalCache, key);
  if (done) return done;
  if (finishing.has(key)) return site;
  finishing.add(key);
  try {
    const open = gateRule.current(seed, site);
    if (!open) return site;
    const c = advance(`final:${key}`, () => cityPlanSteps(seed, rx, ry, site.cx, site.cy, l, wetter(seed), open), slices);
    if (!c) return undefined;
    const out = finish(seed, { ...site, plan: c.plan, index: indexPlan(c.plan), paint: c.paint, mouths: c.mouths, gates: c.gates, houses: c.houses, square: c.square, gathers: c.gathers, stores: c.stores, signs: c.signs, streets: c.streets, districtAt: c.districtAt, grounds: c.grounds }, wetter(seed));
    keep(finalCache, key, out);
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
  const rare = rareAt(seed, rx, ry, rawGround);
  if (rare) {
    spots.set(key, rare);
    return rare;
  }
  let cx = Math.floor(rx * REGION_SIZE + 64 + hash2(seed + 4, rx, ry) * 128);
  let cy = Math.floor(ry * REGION_SIZE + 64 + hash2(seed + 5, rx, ry) * 128);
  let kind = kindFor(seed, rx, ry, cx, cy, rawGround(cx, cy));
  // Nothing inland: a place of the coast, if a shore runs through the region.
  const coast = kind ? null : shorePlace(seed, rx, ry, rawGround);
  if (coast) ({ kind, cx, cy } = coast);
  // Great places claim their room: a small place does not spring up inside a neighbouring city.
  if (kind && (rareCovers(seed, cx, cy, CONTENT.sites[kind]?.radius ?? 0, rawGround) || yieldsToGreater(seed, rx, ry, cx, cy, kind, rawGround))) kind = null;
  const out = kind ? { kind, rx, ry, cx, cy } : null;
  spots.set(key, out);
  return out;
}

/** How far a place reaches from its middle, without laying it out. */
export function spotRadius(seed: number, s: SiteSpot): number {
  const def = CONTENT.sites[s.kind];
  return def?.layout.shape === 'city' ? cityRadius(seed, s.rx, s.ry, s.cx, s.cy, def.layout) : (def?.radius ?? 0);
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
  const hit = recall(cache, key);
  if (hit !== undefined) return hit;
  const sp = siteSpot(seed, rx, ry, rawGround);
  const def = sp ? CONTENT.sites[sp.kind] : undefined;
  const l = def?.layout;
  let c: CityPlan | undefined;
  if (sp && l?.shape === 'city') {
    c = advance(`raw:${key}`, () => cityPlanSteps(seed, rx, ry, sp.cx, sp.cy, l, wetter(seed)), slices);
    if (!c) return undefined;
  }
  const site = sp && def ? layout(seed, sp.kind, def, rx, ry, sp.cx, sp.cy, c) : null;
  keep(cache, key, site);
  return site;
}

function layout(seed: number, kind: LocationKind, def: SiteDef, rx: number, ry: number, cx: number, cy: number, c?: CityPlan): SiteLayout {
  const country = def.villagers || def.layout.shape === 'city' ? countryOf(seed, cx, cy) : undefined;
  const l = def.layout.shape === 'village' ? villageIn(def.layout, country) : def.layout;
  const wet = wetter(seed);
  const name = siteName(seed, rx, ry, kind);
  if (l.shape === 'city' && c) {
    const plan = builtIn(c.plan, country);
    return finish(seed, { kind, rx, ry, cx, cy, radius: c.radius, name, layout: l, houses: c.houses, plan, index: indexPlan(plan), square: c.square, gathers: c.gathers, paint: c.paint, mouths: c.mouths, footprint: c.footprint, gates: c.gates, signs: c.signs, streets: c.streets, districtAt: c.districtAt, grounds: c.grounds, mounds: [], workplaces: [] }, wet);
  }
  const v = l.shape === 'village' ? villageLayout(seed, l, rx, ry, cx, cy, wet) : { houses: [], plan: l.shape === 'mass' ? massSquares(seed, l, cx, cy) : [] };
  const plan = builtIn(v.plan, country);
  const r = def.radius;
  const fields = l.shape === 'village' ? villageFields(seed, l, cx, cy, r, v.houses, wet) : [];
  const paint = l.shape === 'village' ? villagePaint(seed, l, cx, cy, r, v.houses, fields) : undefined;
  return finish(seed, { kind, rx, ry, cx, cy, radius: r, name, layout: l, houses: v.houses, plan, index: indexPlan(plan), square: { x: cx, y: cy }, gathers: l.shape === 'village' && l.square > 0 ? [{ x: cx, y: cy, r: Math.max(4, l.square * 0.7), w: l.square }] : [], ...(paint ? { paint } : {}), ...(fields.length ? { fields } : {}), ...(l.shape === 'mass' ? { mouths: massFeet(l, cx, cy) } : {}), footprint: [{ x0: cx - r, y0: cy - r, x1: cx + r, y1: cy + r }], gates: [], signs: [], streets: [], mounds: [], workplaces: [] }, wet);
}
