import { type Chunk, packKey } from '../../types';
import type { BiomeDef, BiomeId, CountryId, SamplerSource, WorldSample, WorldSampler } from '../../types';
import { CONTENT } from '../../content';
import { fbm, ridge } from './noise';
import { REGION_SIZE, greatAround, siteInRegion } from './sites';
import type { SiteLayout } from './sites';
import { moundsAt, structuresIn } from './siteIndex';
import { generateChunk } from './chunkgen';
import { wayHit } from './roads';
import { farWayHit, warmFar } from './farWays';
import { warmLand } from './landWarm';
import { skylightLand } from './skylights';
import { warmBridges } from './streetBridges';
import { warmHarbours } from './crossings';
import { farFormsIn, printsMade, warmPrints } from './farPlaces';
import { landsBySeed } from './wayParts';
import type { WayHit } from './roads';
import { carve, warmWater, waterSpot } from './water';
import { reliefLift, shapesNear, terraceLift } from './siteShape';
import type { WaterSpot } from './water';
import { sampleLand } from './terrainSample';
import { biomeOf, heatAt, moistureAt } from './climate';
import { countryAt, countryShare } from './countries';

/** Metres past a building's footprint its pad stays level, and where it has eased back into the land. */
const PAD_FLAT = 1;
const PAD_EASE = 5;
/** Over this many metres inside a place's edge the pads ease out, so no step forms where they end. */
const PAD_RIM = 10;

/** Ground `g` eased onto the level pads of the buildings round (x, y): each pad at the land's height under its middle. */
function padded(site: Pick<SiteLayout, 'index' | 'layout'>, x: number, y: number, g: number, level: (p: { x: number; y: number }) => number): number {
  let sum = 0;
  let w = 0;
  if (site.layout.shape === 'mass') return g;
  for (const p of structuresIn(site, Math.floor(x - PAD_EASE), Math.floor(y - PAD_EASE), Math.floor(x + PAD_EASE), Math.floor(y + PAD_EASE))) {
    const md = Math.hypot(Math.max(p.x - x, 0, x - p.x - p.fx), Math.max(p.y - y, 0, y - p.y - p.fy));
    const k = 1 - smoothstep(PAD_FLAT, PAD_EASE, md);
    if (k <= 0) continue;
    // Whole metres, like a plateau: the floor raised on it sits flush, no steps up to the door.
    sum += k * Math.round(level({ x: p.x + p.fx / 2, y: p.y + p.fy / 2 }));
    w += k;
  }
  if (w <= 0) return g;
  // Where pads meet (an alley between two) they share the ground; past them the land comes back.
  return w >= 1 ? sum / w : sum + g * (1 - w);
}

/** Metres beyond a place's radius over which its plateau blends into the land. */
const PLATEAU_EDGE = 80;

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 0..1 noise as `count` flat levels, each easing up to the next over the top `rise` share of its band. */
function stepped(n: number, count: number, rise: number): number {
  const v = Math.max(0, Math.min(0.9999, n)) * count;
  const level = Math.floor(v);
  return (level + smoothstep(1 - rise, 1, v - level)) / count;
}

export function octavesFor(detail: number): number {
  if (detail <= 1) return 6;
  if (detail <= 4) return 5;
  if (detail <= 16) return 4;
  if (detail <= 64) return 3;
  return 2;
}

/**
 * The shape of the land: continents, rolling hills, ridged mountains, a moisture field for biomes,
 * winding old roads, and flattened plateaus where settlements sit. Pure function of the seed.
 */
export class Terrain implements WorldSampler {
  /** The water found by the last `groundWith`, for callers that want both (chunkgen). */
  lastWater: WaterSpot | null = null;
  private readonly flats = new Map<number, number>();
  constructor(readonly seed: number) {
    landsBySeed.set(seed, this);
  }

  /** The bare shape of the land: the sum of content's land layers (continents, hills, mountains, bumps), each where its masks allow. */
  rawGround(x: number, y: number, octaves = 6): number {
    const s = this.seed;
    let g = 0;
    let moist = Number.NaN;
    let warm = Number.NaN;
    const { land } = CONTENT.world;
    if (land !== ownedOf) ownLayers(land);
    const here = countryAt(s, x, y)?.id;
    for (let i = 0; i < land.length; i++) {
      const own = owned[i];
      if (own !== undefined && own !== here) continue;
      const l = land[i] as (typeof land)[number];
      if (l.nearOnly !== undefined && octaves < l.nearOnly) continue;
      let m = 1;
      if (l.mask) {
        for (const k of Array.isArray(l.mask) ? l.mask : [l.mask]) {
          let v: number;
          if (!('field' in k)) v = fbm(s + k.salt, x / k.scale, y / k.scale, k.octaves);
          else if (k.field === 'land') v = g;
          else if (k.field === 'country') v = countryShare(s, x, y, k.of);
          else if (k.field === 'moisture') v = Number.isNaN(moist) ? (moist = this.moisture(x, y)) : moist;
          else v = Number.isNaN(warm) ? (warm = this.heat(x, y, 0)) : warm;
          m *= smoothstep(k.from, k.to, v);
          if (!(m > 0)) break;
        }
        if (!(m > 0)) continue;
      }
      if (l.level) {
        g += (l.level.to - g) * (1 - l.level.keep) * m;
        continue;
      }
      const o = Math.min(octaves, l.octaves);
      let n = l.noise === 'ridge' ? ridge(s + l.salt, x / l.scale, y / l.scale, o) : fbm(s + l.salt, x / l.scale, y / l.scale, o);
      if (l.steps) n = stepped(n, l.steps.count, l.steps.rise);
      g += (n - l.centre) * l.amount * m;
    }
    return g;
  }

  /** Sites near (x, y): the 3×3 regions around the point, and any place wide enough to reach it from further out. */
  sitesNear(x: number, y: number): SiteLayout[] {
    const rx = Math.floor(x / REGION_SIZE);
    const ry = Math.floor(y / REGION_SIZE);
    const out: SiteLayout[] = [];
    const probe = (px: number, py: number): number => this.rawGround(px, py, 3);
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const s = siteInRegion(this.seed, rx + i, ry + j, probe);
        if (s) out.push(s);
      }
    }
    for (const sp of greatAround(this.seed, rx, ry, 1, probe)) {
      const s = siteInRegion(this.seed, sp.rx, sp.ry, probe);
      if (s) out.push(s);
    }
    return out;
  }

  /** Ground height with rivers and lakes cut in and settlements levelled into gentle plateaus. */
  ground(x: number, y: number, octaves = 6, mounds = true): number {
    return this.groundWith(x, y, octaves, 0, mounds);
  }

  /** As `ground`, with water widened by `spread` metres (distant samples, so rivers still show). */
  groundWith(x: number, y: number, octaves: number, spread: number, mounds = true): number {
    let g = this.rawGround(x, y, octaves);
    // A lake cuts its bed first (it keeps out of places, see waterSpotAt), then the places level what is left, so no bed is
    // left hanging beside a plateau. A river is cut after: it runs on through a place, just under its levelled ground.
    const ws = this.waterSpotAt(x, y, spread, octaves === 6 ? g : undefined);
    this.lastWater = ws;
    if (ws && !ws.flows) g = carve(g, ws);
    // A place's relief fades out toward a river running through it, so its banks and quays stand at the place's level.
    g = this.levelled(x, y, g, mounds, ws && ws.flows ? smoothstep(0, ws.reach ?? ws.bank, ws.edge) : 1);
    if (ws && ws.flows) g = carve(g, ws);
    return g;
  }

  /** Ground `g` with the places round (x, y) levelled into their plateaus and mounds raised. */
  levelled(x: number, y: number, g: number, mounds: boolean, relief = 1): number {
    const probe = (px: number, py: number): number => this.rawGround(px, py, 3);
    for (const s of shapesNear(this.seed, x, y, probe)) {
      const d = Math.hypot(x - s.cx, y - s.cy);
      const outer = s.radius + PLATEAU_EDGE;
      if (d >= outer) continue;
      const lift = terraceLift(s, x, y) + (s.relief && relief > 0 ? reliefLift(s, x, y, probe(x, y)) * relief : 0);
      g = g + (this.flatOf(s) + lift - g) * (1 - smoothstep(s.radius, outer, d));
      if (!mounds) continue;
      const plan = siteInRegion(this.seed, s.rx, s.ry, probe);
      // On sloping ground each building stands on its own level pad, cut into the rise and filled below, easing out to the land.
      const fade = 1 - smoothstep(s.radius - PAD_RIM, s.radius, d);
      if (plan && s.relief && fade > 0) g += (padded(plan, x, y, g, (p) => this.flatOf(s) + terraceLift(s, p.x, p.y) + reliefLift(s, p.x, p.y, probe(p.x, p.y)) * relief) - g) * fade;
      // Mounds raise a building (a keep, a manor) on a flat top with sloping sides (only here is the full plan read).
      for (const m of moundsAt(plan?.mounds ?? [], x, y)) {
        const md = Math.hypot(Math.max(m.x0 - x, 0, x - m.x1 - 1), Math.max(m.y0 - y, 0, y - m.y1 - 1));
        if (md < m.skirt) g += m.h * (1 - smoothstep(0, m.skirt, md));
      }
    }
    return g;
  }

  /** The whole-metre height a place is levelled to, so floors raised on it sit flush with the ground. */
  flatOf(s: { cx: number; cy: number }): number {
    const key = s.cx * 67108864 + s.cy;
    let f = this.flats.get(key);
    if (f === undefined) this.flats.set(key, (f = Math.max(2, Math.round(this.rawGround(s.cx, s.cy, 3)))));
    return f;
  }

  /** The water at or beside a point (sim/world/water.ts), or null. */
  waterSpotAt(x: number, y: number, spread = 0, raw0?: number): WaterSpot | null {
    const s = waterSpot(this, x, y, spread);
    if (!s) return null;
    // Never over the sea: where the land lies under it the sea is the water, and near the shore a river sinks to meet it.
    const raw = raw0 ?? this.rawGround(x, y, 6);
    if (raw < 0) return null;
    if (s.flows && raw < 3) s.level = Math.min(s.level, -0.3 + (s.level + 0.3) * smoothstep(0, 3, raw));
    const T = CONTENT.world.water.town;
    let k = 1;
    // Places bend the water by their shape alone (cheap and cached), so far ground sees the same water as near.
    for (const p of shapesNear(this.seed, x, y, (px, py) => this.rawGround(px, py, 3))) {
      const near = 1 - smoothstep(p.radius, p.radius + PLATEAU_EDGE, Math.hypot(x - p.cx, y - p.cy));
      if (near <= 0) continue;
      if (s.flows) {
        // A river runs on through, its surface settling just under the levelled ground between low banks.
        s.reach ??= s.bank;
        s.level += (this.flatOf(p) - T.sink - s.level) * near;
        s.bank += (T.bank - s.bank) * near;
      } else k = Math.min(k, 1 - Math.min(1, near / 0.125));
    }
    // A lake keeps out of a place and its levelled margin, shrinking away so no bed ends in a cliff beside the plateau.
    if (k <= 0) return null;
    if (k < 1) s.edge = s.bank + 1 + (s.edge - s.bank - 1) * k;
    return s;
  }

  /** False when no river or lake lies within `r` m (water.ts edges are distances), so ways skip dry stretches. */
  waterNear(x: number, y: number, r: number): boolean {
    const s = waterSpot(this, x, y, r);
    return s !== null && s.edge < 0;
  }

  /** Height of the river or lake water over this point, NaN where dry (ways plan their bridges with it). */
  streamLevelAt(x: number, y: number): number {
    const s = this.waterSpotAt(x, y);
    return s !== null && s.edge < 0 ? s.level : Number.NaN;
  }

  /** Height of the river, lake or sea water over this point, NaN where dry (ports plan their quays and piers with it). */
  waterLevelAt(x: number, y: number): number {
    const r = this.streamLevelAt(x, y);
    if (!Number.isNaN(r)) return r;
    return this.ground(x, y) < 0 ? 0 : Number.NaN;
  }

  /** Moisture 0..1 at a point: wet land grows forests and marshes, dry land steppe. */
  moisture(x: number, y: number): number {
    return moistureAt(this.seed, x, y);
  }

  /** Warmth 0..1 at a point `g` m high (climate.ts). */
  heat(x: number, y: number, g: number): number {
    return heatAt(this.seed, x, y, g);
  }

  /** The biome at a point `g` m high (climate.ts). */
  biomeAt(x: number, y: number, g: number): BiomeId {
    return biomeOf(this.seed, x, y, g);
  }

  biome(id: BiomeId): BiomeDef | undefined {
    return CONTENT.biomes[id];
  }

  /** Share of tiles that are trees here: the biome's density, made patchy by woodland clumps. */
  treeDensity(x: number, y: number, biome: BiomeId): number {
    const base = CONTENT.biomes[biome]?.trees?.density ?? 0;
    const w = CONTENT.world.woods;
    const patch = smoothstep(w.from, w.to, fbm(this.seed + w.salt, x / w.scale, y / w.scale, 2));
    return base * (w.min + patch * w.gain);
  }

  /** The way (road, path or trail) under a point, if any: the places of the world are joined by them (sim/world/roads.ts). */
  wayAt(x: number, y: number, spread = 0): WayHit | null {
    return wayHit(this, x, y, spread);
  }

  /** 0..1 how close to the middle of a way (0 where none runs); `spread` widens it for coarse samples; `far` reads the
   * ways gathered per region for coarse samples (farWays.ts): the same routes, found a cheaper way. */
  roadAt(x: number, y: number, g: number, spread = 0, far = false): number {
    if (g < CONTENT.world.roads.lowest || g > CONTENT.world.roads.highest) return 0;
    const h = far ? farWayHit(this, x, y, spread) : this.wayAt(x, y, spread);
    if (!h) return 0;
    return Math.max(0, 1 - h.d / (h.half + spread + 0.001));
  }

  /** Far shapes of the towns' buildings reaching into the box (only places already printed), and how many prints exist. */
  farForms(x0: number, y0: number, x1: number, y1: number): { forms: readonly Float32Array[]; version: number } {
    return { forms: farFormsIn(this, x0, y0, x1, y1), version: printsMade };
  }
  source(): SamplerSource {
    return { seed: this.seed, ground: 'land' };
  }
  prepare(x0: number, y0: number, x1: number, y1: number, detail: number): boolean {
    const r = CONTENT.world.roads;
    // A chunk's skylights read the ways and water round halls further out (skylights.ts): only those are readied that far.
    if (detail <= 2) for (const b of skylightLand(this.seed, x0, y0, x1, y1)) if (!(warmWater(this, ...b) && warmLand(this, ...b, false))) return false;
    if (detail <= 16) {
      // Ground built here levels into bridges whose ends stand this far round it (bridgeEnds.ts spansNear): ready them too.
      const A = CONTENT.world.water.approach;
      const pad = A.flat + A.blend + 3;
      x0 -= pad;
      y0 -= pad;
      x1 += pad;
      y1 += pad;
    }
    // Far ground reads place shapes (water), routed ways and town prints (farPlaces.ts), each made a piece at a time first.
    const places = detail > 16 && detail <= CONTENT.world.places.sight;
    if (detail > Math.max(r.sight, CONTENT.world.water.farthest) && !places) return true;
    // River courses under the box are traced a few at a time before it is sampled.
    if (detail <= CONTENT.world.water.farthest && !warmWater(this, x0, y0, x1, y1)) return false;
    const ways = detail > Math.max(r.sight, CONTENT.world.water.farthest) || (detail > r.farthest ? warmFar(this, x0, y0, x1, y1) : warmLand(this, x0, y0, x1, y1, detail <= 16));
    // Ground close enough to be built reads the bridges over its places' streets: planned a few streets a step first.
    return ways && (detail > 16 || (warmBridges(this, x0, y0, x1, y1) && warmHarbours(this, (x0 + x1) / 2, (y0 + y1) / 2))) && (!places || warmPrints(this, x0, y0, x1, y1));
  }

  /** The tiles the seed laid in the chunks made lately, so the far view need not make a whole chunk again to tell what changed. */
  private readonly kinds = new Map<number, Uint8Array>();
  laid(c: Chunk): void {
    if (this.kinds.size > 1500) this.kinds.clear();
    this.kinds.set(packKey(c.cx, c.cy), c.kind.slice());
  }
  naturalKinds(cx: number, cy: number): Uint8Array {
    return this.kinds.get(packKey(cx, cy)) ?? generateChunk(this, cx, cy).kind;
  }

  /** The road signal of a sample: the routed ways, read per region far off, none past `roads.sight`. */
  sample(x: number, y: number, detail: number): WorldSample {
    return sampleLand(this, x, y, detail);
  }
}

/** Per land layer, the only country it stands in (none: it runs everywhere), so a spot skips every other country's. */
let owned: (CountryId | undefined)[] = [];
let ownedOf: typeof CONTENT.world.land | undefined;
function ownLayers(land: typeof CONTENT.world.land): void {
  ownedOf = land;
  owned = land.map((l) => [l.mask ?? []].flat().flatMap((k) => ('field' in k && k.field === 'country' ? [k.of] : []))[0]);
}

const lands = new Map<number, Terrain>();

/** The land of a seed, made once: other realms read it (the underworld lies under it). */
export function landOf(seed: number): Terrain {
  let t = lands.get(seed);
  if (!t) {
    if (lands.size > 4) lands.clear();
    lands.set(seed, (t = new Terrain(seed)));
  }
  return t;
}
