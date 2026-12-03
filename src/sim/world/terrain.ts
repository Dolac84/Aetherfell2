import type { BiomeDef, BiomeId, SamplerSource, TileKind, WorldSample, WorldSampler } from '../../types';
import { CONTENT } from '../../content';
import { fbm, ridge } from './noise';
import { REGION_SIZE, greatAround, rawSiteInRegion, siteInRegion } from './sites';
import type { SiteLayout } from './sites';
import { moundsAt } from './siteIndex';
import { generateChunk } from './chunkgen';
import { wayHit } from './roads';
import { farWayHit, warmFar } from './farWays';
import { warmLand } from './landWarm';
import { farBuiltAt, farFormsIn, printsMade, warmPrints } from './farPlaces';
import { landsBySeed } from './wayParts';
import type { WayHit } from './roads';
import { carve, waterSpot } from './water';
import { shapesNear, terraceLift } from './siteShape';
import type { WaterSpot } from './water';

/** Metres beyond a place's radius over which its plateau blends into the land. */
const PLATEAU_EDGE = 80;

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function octavesFor(detail: number): number {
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
  constructor(readonly seed: number) {
    landsBySeed.set(seed, this);
  }

  /** The bare shape of the land: the sum of content's land layers (continents, hills, mountains, bumps). */
  rawGround(x: number, y: number, octaves = 6): number {
    const s = this.seed;
    let g = 0;
    for (const l of CONTENT.world.land) {
      if (l.nearOnly !== undefined && octaves < l.nearOnly) continue;
      let m = 1;
      if (l.mask) {
        const k = l.mask;
        m = smoothstep(k.from, k.to, fbm(s + k.salt, x / k.scale, y / k.scale, k.octaves));
        if (!(m > 0)) continue;
      }
      const o = Math.min(octaves, l.octaves);
      const n = l.noise === 'ridge' ? ridge(s + l.salt, x / l.scale, y / l.scale, o) : fbm(s + l.salt, x / l.scale, y / l.scale, o);
      g += l.mask ? (n - l.centre) * l.amount * m : (n - l.centre) * l.amount;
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
    const ws = this.waterSpotAt(x, y, spread);
    if (ws && !ws.flows) g = carve(g, ws);
    g = this.levelled(x, y, g, mounds);
    if (ws && ws.flows) g = carve(g, ws);
    return g;
  }

  /** Ground `g` with the places round (x, y) levelled into their plateaus and mounds raised ('raw': from the plan before gates, no ways). */
  levelled(x: number, y: number, g: number, mounds: boolean | 'raw'): number {
    const probe = (px: number, py: number): number => this.rawGround(px, py, 3);
    for (const s of shapesNear(this.seed, x, y, probe)) {
      const d = Math.hypot(x - s.cx, y - s.cy);
      const outer = s.radius + PLATEAU_EDGE;
      if (d >= outer) continue;
      g = g + (this.flatOf(s) + terraceLift(s, x, y) - g) * (1 - smoothstep(s.radius, outer, d));
      if (!mounds) continue;
      // Mounds raise a building (a keep, a manor) on a flat top with sloping sides (only here is the full plan read).
      for (const m of moundsAt((mounds === 'raw' ? rawSiteInRegion : siteInRegion)(this.seed, s.rx, s.ry, probe)?.mounds ?? [], x, y)) {
        const md = Math.hypot(Math.max(m.x0 - x, 0, x - m.x1 - 1), Math.max(m.y0 - y, 0, y - m.y1 - 1));
        if (md < m.skirt) g += m.h * (1 - smoothstep(0, m.skirt, md));
      }
    }
    return g;
  }

  /** The whole-metre height a place is levelled to, so floors raised on it sit flush with the ground. */
  flatOf(s: { cx: number; cy: number }): number {
    return Math.max(2, Math.round(this.rawGround(s.cx, s.cy, 3)));
  }

  /** The water at or beside a point (sim/world/water.ts), or null. */
  waterSpotAt(x: number, y: number, spread = 0): WaterSpot | null {
    const s = waterSpot(this, x, y, spread);
    if (!s) return null;
    // Never over the sea: where the land lies under it the sea is the water, and near the shore a river sinks to meet it.
    const raw = this.rawGround(x, y, 6);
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
    const m = CONTENT.world.moisture;
    return fbm(this.seed + m.salt, x / m.scale, y / m.scale, m.octaves);
  }

  /** The first biome (in content order) whose height and moisture bounds fit this point. */
  biomeAt(x: number, y: number, g: number): BiomeId {
    let m = Number.NaN;
    let last: BiomeId = 'meadow';
    for (const [id, b] of Object.entries(CONTENT.biomes)) {
      last = id;
      const w = b.when;
      if (w.below !== undefined && !(g < w.below)) continue;
      if (w.above !== undefined && !(g > w.above)) continue;
      if (w.wetter !== undefined || w.drier !== undefined) {
        if (Number.isNaN(m)) m = this.moisture(x, y);
        if (w.wetter !== undefined && !(m > w.wetter)) continue;
        if (w.drier !== undefined && !(m < w.drier)) continue;
      }
      return id;
    }
    return last;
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
    // Far ground reads place shapes (water), routed ways and town prints (farPlaces.ts), each made a piece at a time first.
    const places = detail > 16 && detail <= CONTENT.world.places.sight;
    if (detail > Math.max(r.sight, CONTENT.world.water.farthest) && !places) return true;
    const ways = detail > Math.max(r.sight, CONTENT.world.water.farthest) || (detail > r.farthest ? warmFar(this, x0, y0, x1, y1) : warmLand(this, x0, y0, x1, y1, detail <= 16));
    return ways && (!places || warmPrints(this, x0, y0, x1, y1));
  }

  naturalKinds(cx: number, cy: number): Uint8Array {
    return generateChunk(this, cx, cy).kind;
  }

  /** The road signal of a sample: the routed ways, read per region far off, none past `roads.sight`. */
  private farRoad(x: number, y: number, g: number, detail: number): number {
    const r = CONTENT.world.roads;
    if (detail > r.sight) return 0;
    return this.roadAt(x, y, g, detail * 0.5, detail > r.farthest);
  }

  sample(x: number, y: number, detail: number): WorldSample {
    const o = octavesFor(detail);
    const spread = detail > 2 ? detail * 0.6 : 0;
    let water: number | undefined;
    // Far cells keep places' plateaus (far buildings stand on them) out to `places.sight`, where `prepare` made the shapes.
    let g = detail <= 32 ? this.groundWith(x, y, o, spread) : this.rawGround(x, y, o);
    if (detail > 32 && detail <= CONTENT.world.places.sight) g = this.levelled(x, y, g, false);
    // Rivers and lakes show as far as the seed says (`water.farthest`); far ground is cut by them here, near ground in groundWith.
    if (detail <= CONTENT.world.water.farthest) {
      const ws = this.waterSpotAt(x, y, spread);
      if (ws && detail > 32) g = carve(g, ws);
      if (ws && ws.edge < 0) water = ws.level;
    }
    const biome = this.biomeAt(x, y, g);
    let built: TileKind | null = null;
    let cleared = false;
    if (detail <= 16) {
      for (const s of this.sitesNear(x, y)) {
        if (Math.abs(x - s.cx) > s.radius + 30 || Math.abs(y - s.cy) > s.radius + 30) continue;
        const l = s.layout;
        if (s.paint) {
          // A town (it lays its own ground) is cleared of trees; its buildings are drawn as shapes (`farForms`).
          if (Math.hypot(x - s.cx, y - s.cy) < s.radius) cleared = true;
        } else if (l.shape === 'rings') {
          const d = Math.hypot(x - s.cx, y - s.cy);
          for (const r of l.rings) if (Math.abs(d - r) < Math.max(0.7, detail * 0.5)) built = l.wall;
        }
      }
    }
    let floor: TileKind | null = null;
    let paved = 0;
    if (detail > 4 && detail <= CONTENT.world.places.sight) {
      // Streets, squares and paths from the place's print.
      const f = farBuiltAt(this, x, y, detail);
      (floor = f.floor), (paved = f.paved);
      if (detail > 16) cleared = f.cleared;
    } else if (detail <= 4 && cleared) {
      // Fine cells read the place's own ground where they stand.
      for (const s of this.sitesNear(x, y)) {
        const t = s.paint?.(Math.floor(x - detail / 2), Math.floor(y - detail / 2)) ?? null;
        if (t !== null) (floor = t), (paved = 1);
      }
    }
    const nearSite = built !== null || cleared;
    const out: WorldSample = { ground: g, biome, trees: nearSite ? 0 : this.treeDensity(x, y, biome), road: this.farRoad(x, y, g, detail), built };
    if (floor !== null && paved > 0) (out.floor = floor), (out.paved = paved);
    if (water !== undefined) out.water = water;
    return out;
  }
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
