// The towns and cities seen from far away: each place's planned buildings and walls baked once into a coarse print.
/**
 * A full plan is too big and costly to keep for every place on the horizon, so each village or city is laid out
 * once (the same seeded plan its buildings rise from underfoot), its structures are summed into `places.cell` m
 * squares (how much ground they cover, in which far colour), and the plan is let go. Far samples add those squares
 * up over their own cell: a town shows its true footprint, districts and walls in their own materials, from afar.
 * `warmPrints` makes one print a call, inside the far terrain's frame budget, so a new horizon never stalls a frame.
 */
import { CONTENT } from '../../content';
import { TILES } from '../../content/tiles';
import type { TileKind } from '../../types';
import type { PlannedStructure } from '../../types/structures';
import { REGION_SIZE, type SiteLayout, greatAround, greatest, mayBeGreat, rawSiteInRegion, reachBeyond, siteSpot, siteStep } from './sites';
import { type Land, cellKey } from './wayParts';

interface Print {
  /** World cell of the first square, the squares per side, and the middle and radius (trees keep out of it). */
  x0: number;
  y0: number;
  nx: number;
  ny: number;
  cx: number;
  cy: number;
  radius: number;
  /** Built ground (m²) in each square, and the tile code + 1 of the structure covering most of it. */
  area: Uint16Array;
  tile: Uint16Array;
  /** Share (0..255) of each square the place lays its own ground on (streets, squares, paths), and that tile code + 1. */
  paved: Uint8Array;
  floor: Uint16Array;
}

/** What a far sample sees of the places under it. */
export interface FarBuilt {
  /** Tile code of the main material built there, or null. */
  built: TileKind | null;
  /** 0..1 share of the cell covered by buildings and walls. */
  cover: number;
  /** True inside a place (its ground is cleared of trees). */
  cleared: boolean;
  /** The ground the place lays there (street paving, a square, village paths), or null, and the 0..1 share it covers. */
  floor: TileKind | null;
  paved: number;
}

/** The far tile of a planned structure: its own far tile, else its (district's) wall material. */
export function farTileOf(p: PlannedStructure): TileKind | undefined {
  const def = CONTENT.structures[p.id];
  const id = def?.far ?? p.look?.wall?.[0] ?? def?.materials.wall[0];
  return id !== undefined ? CONTENT.tileIds[id] : undefined;
}

/** The tallest of two tiles (null-safe). */
export function taller(a: TileKind | null, b: TileKind): TileKind {
  return a === null || (TILES[b]?.height ?? 2.8) > (TILES[a]?.height ?? 2.8) ? b : a;
}

const prints = new Map<number, Map<number, Print | null>>();
const printsOf = (seed: number): Map<number, Print | null> => {
  let m = prints.get(seed);
  if (!m) prints.set(seed, (m = new Map()));
  return m;
};

/** Prints being baked, by region (one seed at a time is enough: a new seed starts them again). */
const baking = new Map<number, Generator<void, Print | null>>();
const placed = (kind: string): boolean => {
  const s = CONTENT.sites[kind]?.layout.shape;
  return s === 'village' || s === 'city';
};

/** Bakes a place's print, yielding after each row of squares whose ground it reads (a megacity's streets take ~200 steps). */
function* bake(site: SiteLayout): Generator<void, Print | null> {
  if (site.plan.length === 0) return null;
  const C = CONTENT.world.places.cell;
  let lx = Infinity;
  let ly = Infinity;
  let hx = -Infinity;
  let hy = -Infinity;
  for (const p of site.plan) {
    lx = Math.min(lx, p.x);
    ly = Math.min(ly, p.y);
    hx = Math.max(hx, p.x + p.fx);
    hy = Math.max(hy, p.y + p.fy);
  }
  const x0 = Math.floor(lx / C) * C;
  const y0 = Math.floor(ly / C) * C;
  const nx = Math.ceil((hx - x0) / C);
  const ny = Math.ceil((hy - y0) / C);
  const area = new Uint16Array(nx * ny);
  const tile = new Uint16Array(nx * ny);
  const most = new Uint16Array(nx * ny);
  for (const p of site.plan) {
    const t = farTileOf(p);
    if (t === undefined) continue;
    for (let j = Math.floor((p.y - y0) / C); j * C + y0 < p.y + p.fy; j++) {
      const oy = Math.min(p.y + p.fy, y0 + (j + 1) * C) - Math.max(p.y, y0 + j * C);
      for (let i = Math.floor((p.x - x0) / C); i * C + x0 < p.x + p.fx; i++) {
        const a = oy * (Math.min(p.x + p.fx, x0 + (i + 1) * C) - Math.max(p.x, x0 + i * C));
        const q = j * nx + i;
        area[q] = Math.min(C * C, (area[q] ?? 0) + a);
        if (a > (most[q] ?? 0)) (most[q] = a), (tile[q] = t + 1);
      }
    }
  }
  yield;
  // The ground it lays (streets, squares, paths): its own `paint`, read `places.paint` times along each side of a square.
  const paved = new Uint8Array(nx * ny);
  const floor = new Uint16Array(nx * ny);
  const paint = site.paint;
  if (paint) {
    const n = CONTENT.world.places.paint;
    const step = C / n;
    const r2 = (site.radius + C) ** 2;
    const count = new Map<number, number>();
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const sx = x0 + i * C;
        const sy = y0 + j * C;
        if ((sx + C / 2 - site.cx) ** 2 + (sy + C / 2 - site.cy) ** 2 > r2) continue;
        count.clear();
        let hits = 0;
        for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
          const t = paint(Math.floor(sx + (a + 0.5) * step), Math.floor(sy + (b + 0.5) * step));
          if (t === null) continue;
          hits++;
          count.set(t, (count.get(t) ?? 0) + 1);
        }
        if (hits === 0) continue;
        let top = 0;
        for (const [t, c] of count) if (c > top) (top = c), (floor[j * nx + i] = t + 1);
        paved[j * nx + i] = Math.round((255 * hits) / (n * n));
      }
      yield;
    }
  }
  return { x0, y0, nx, ny, cx: site.cx, cy: site.cy, radius: site.radius, area, tile, paved, floor };
}

/** Makes at most one missing print for the places that may reach into the box; true when all there are ready. */
export function warmPrints(land: Land, x0: number, y0: number, x1: number, y1: number): boolean {
  const m = printsOf(land.seed);
  const probe = (x: number, y: number): number => land.rawGround(x, y, 3);
  // Places in and round the box, and (further out) the few wide enough to reach into it.
  const far = 1 + reachBeyond(greatest());
  const [a0, a1, b0, b1] = [Math.floor(x0 / REGION_SIZE), Math.floor(x1 / REGION_SIZE), Math.floor(y0 / REGION_SIZE), Math.floor(y1 / REGION_SIZE)];
  for (let ry = b0 - far; ry <= b1 + far; ry++) {
    for (let rx = a0 - far; rx <= a1 + far; rx++) {
      const k = cellKey(rx, ry);
      if (m.has(k)) continue;
      if ((rx < a0 - 1 || rx > a1 + 1 || ry < b0 - 1 || ry > b1 + 1) && !mayBeGreat(land.seed, rx, ry)) continue;
      const sp = siteSpot(land.seed, rx, ry, probe);
      if (!sp || !placed(sp.kind)) {
        m.set(k, null);
        continue;
      }
      // A big city's plan is worked a few streets a call; it is printed once done, a row of squares a call.
      if (!siteStep(land.seed, rx, ry, probe, false)) return false;
      let b = baking.get(k);
      if (!b) {
        const site = rawSiteInRegion(land.seed, rx, ry, probe);
        if (!site) {
          m.set(k, null);
          return false;
        }
        baking.set(k, (b = bake(site)));
      }
      const r = b.next();
      if (r.done) {
        baking.delete(k);
        if (m.size > 16384) m.clear();
        m.set(k, r.value);
      }
      return false;
    }
  }
  return true;
}

/** The places under a far cell of `detail` m whose corner is (x, y) (the cell reaches back to x - detail, y - detail).
 * Reads only prints already made (warmPrints); a missing one shows nothing yet. */
export function farBuiltAt(land: Land, x: number, y: number, detail: number): FarBuilt {
  const m = printsOf(land.seed);
  const C = CONTENT.world.places.cell;
  const rx = Math.floor(x / REGION_SIZE);
  const ry = Math.floor(y / REGION_SIZE);
  let sum = 0;
  let best = 0;
  let built: TileKind | null = null;
  let cleared = false;
  let laid = 0;
  let most = 0;
  let floor: TileKind | null = null;
  const near: number[] = greatAround(land.seed, rx, ry, 1, (px, py) => land.rawGround(px, py, 3)).map((s) => cellKey(s.rx, s.ry));
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) near.push(cellKey(rx + i, ry + j));
  {
    for (const k of near) {
      const p = m.get(k);
      if (!p) continue;
      if (Math.hypot(x - detail / 2 - p.cx, y - detail / 2 - p.cy) < p.radius) cleared = true;
      const a0 = Math.max(0, Math.floor((x - detail - p.x0) / C));
      const b0 = Math.max(0, Math.floor((y - detail - p.y0) / C));
      const a1 = Math.min(p.nx, Math.ceil((x - p.x0) / C));
      const b1 = Math.min(p.ny, Math.ceil((y - p.y0) / C));
      for (let b = b0; b < b1; b++) {
        for (let a = a0; a < a1; a++) {
          const q = b * p.nx + a;
          const ar = p.area[q] ?? 0;
          sum += ar;
          if (ar > best) (best = ar), (built = (p.tile[q] ?? 1) - 1);
          const pv = p.paved[q] ?? 0;
          laid += pv;
          if (pv > most) (most = pv), (floor = (p.floor[q] ?? 1) - 1);
        }
      }
    }
  }
  const squares = Math.max(1, (detail / C) ** 2);
  return { built, cover: Math.min(1, sum / (detail * detail)), cleared, floor, paved: Math.min(1, laid / 255 / squares) };
}
