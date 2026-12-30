// What the renderer sees of the land at a point and detail (ground, water, biome, trees, ways, places' ground): Terrain.sample.
import type { TileKind, WorldSample } from '../../types';
import { CONTENT } from '../../content';
import { octavesFor, type Terrain } from './terrain';
import { carve } from './water';
import { farBuiltAt } from './farPlaces';
import { nearGround } from './bridgeEnds';
import { passageSink } from './passageDig';
import { skySink } from './skylights';

function farRoad(land: Terrain, x: number, y: number, g: number, detail: number): number {
  const r = CONTENT.world.roads;
  if (detail > r.sight) return 0;
  return land.roadAt(x, y, g, detail * 0.5, detail > r.farthest);
}

/** The land as the renderer samples it (Terrain.sample). */
export function sampleLand(land: Terrain, x: number, y: number, detail: number): WorldSample {
  const o = octavesFor(detail);
  const spread = detail > 2 ? detail * 0.6 : 0;
  let water: number | undefined;
  // Far cells keep places' plateaus (far buildings stand on them) out to `places.sight`, where `prepare` made the shapes.
  // Pads and mounds under single buildings are read only up close: they need the whole plan, which is not kept for every far city.
  let g = detail <= 32 ? land.groundWith(x, y, o, spread, detail <= 16) : land.rawGround(x, y, o);
  if (detail > 32 && detail <= CONTENT.world.places.sight) g = land.levelled(x, y, g, false);
  // Rivers and lakes show as far as the seed says (`water.farthest`); far ground is cut by them here, near ground in groundWith.
  if (detail <= CONTENT.world.water.farthest) {
    const ws = land.waterSpotAt(x, y, spread);
    if (ws && detail > 32) g = carve(g, ws);
    if (ws && ws.edge < 0) water = ws.level;
  }
  // Near cells show bridge ends level with their ramps and barrows' (and skylights') sunk ground, as the chunks have them (else the land is drawn over the stair).
  const sunk = detail <= 2 ? passageSink(land.sitesNear(x, y), x, y) + skySink(land.seed, x, y) : 0;
  if (detail <= 2) g = nearGround(land, x, y, g) - sunk;
  const biome = land.biomeAt(x, y, g);
  let built: TileKind | null = null;
  let cleared = false;
  if (detail <= 16) {
    for (const s of land.sitesNear(x, y)) {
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
    const f = farBuiltAt(land, x, y, detail);
    (floor = f.floor), (paved = f.paved);
    if (detail > 16) cleared = f.cleared;
  } else if (detail <= 4 && cleared) {
    // Fine cells read the place's own ground where they stand.
    for (const s of land.sitesNear(x, y)) {
      const t = s.paint?.(Math.floor(x - detail / 2), Math.floor(y - detail / 2)) ?? null;
      if (t !== null) (floor = t), (paved = 1);
    }
  }
  const nearSite = built !== null || cleared;
  const out: WorldSample = { ground: g, biome, heat: land.heat(x, y, g), trees: nearSite ? 0 : land.treeDensity(x, y, biome), road: farRoad(land, x, y, g, detail), built };
  if (floor !== null && paved > 0) (out.floor = floor), (out.paved = paved);
  // Sunk ground is a barrow's dry floor (chunkgen lays it after the water), never a river's bed.
  if (water !== undefined && sunk <= 0) out.water = water;
  if (sunk > 0) out.sunk = sunk;
  return out;
}
