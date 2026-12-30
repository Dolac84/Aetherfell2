// The towns and cities seen from far away: each place's planned buildings and walls baked once into a coarse print.
/**
 * A full plan is too big and costly to keep for every place on the horizon, so each village or city is laid out
 * once (the same seeded plan its buildings rise from underfoot): each building's far shape is kept (`FORM` floats, drawn by
 * render/gpu/gpuFarBuildings.ts), the ground it lays is summed into `places.cell` m squares, and the plan is let go.
 * Far samples add those squares up over their own cell, so far streets and squares show in their own paving.
 * `warmPrints` makes one print a call, inside the far terrain's frame budget, so a new horizon never stalls a frame.
 */
import { CONTENT, thingDef } from '../../content';
import type { StructureDef, TileKind } from '../../types';
import { farForm } from '../buildRolls';
import { farBlocks } from '../massFill';
import { massPlan } from '../massPlan';
import { REGION_SIZE, type SiteLayout, greatAround, greatest, mayBeGreat, reachBeyond, siteInRegion, siteSpot, siteStep } from './sites';
import { raresIn } from './rareSites';
import { pierLampOf } from './crossings';
import type { Terrain } from './terrain';
import { type Land, cellKey, warmShapes } from './wayParts';

interface Print {
  /** World cell of the first square, the squares per side, and the middle and radius (trees keep out of it). */
  x0: number;
  y0: number;
  nx: number;
  ny: number;
  cx: number;
  cy: number;
  radius: number;
  /** Every building's far shape, `FORM` floats each (see `farFormsIn`). */
  forms: Float32Array;
  /** Share (0..255) of each square the place lays its own ground on (streets, squares, paths), and that tile code + 1. */
  paved: Uint8Array;
  floor: Uint16Array;
}

/** What a far sample sees of the places under it (their buildings are drawn as shapes: `farFormsIn`). */
export interface FarBuilt {
  /** True inside a place (its ground is cleared of trees). */
  cleared: boolean;
  /** The ground the place lays there (street paving, a square, village paths), or null, and the 0..1 share it covers. */
  floor: TileKind | null;
  paved: number;
}

/** Floats per far building: corner x, y, extent fx, fy, floor z, wall top, roof peak (m over the floor), roof kind
 * (0 gable, 1 hip, 2 flat), wall and roof tile codes, then its glow (`litOf`): lights inside, colour (0xRRGGBB of
 * rgb / 1.25), mean reach. */
export const FORM = 13;

/** How many house lamps the one at a pier's end shines like from out at sea. */
const PIER_GLOW = 6;
/** A light's colour as a print holds it (0xRRGGBB of rgb / 1.25). */
const tint = (r: number, g: number, b: number): number => [r, g, b].reduce((v, k) => v * 256 + Math.max(0, Math.min(255, Math.round((k / 1.25) * 255))), 0);

const lit = new WeakMap<StructureDef, readonly [number, number, number]>();
/** How lit a building is from its recipe: the lights it is furnished with (count x chance, less what decay takes), their mean colour and reach. */
function litOf(def: StructureDef): readonly [number, number, number] {
  let got = lit.get(def);
  if (got) return got;
  let n = 0, r = 0, g = 0, b = 0, reach = 0;
  for (const f of def.furnish ?? []) {
    const L = thingDef(CONTENT, f.thing).light;
    if (!L) continue;
    const k = (f.chance ?? 1) * (typeof f.count === 'number' ? f.count : (f.count[0] + f.count[1]) / 2) * (1 - (def.decay ?? 0));
    n += k;
    r += L.r * k;
    g += L.g * k;
    b += L.b * k;
    reach += L.radius * k;
  }
  got = n > 0 ? [n, tint(r / n, g / n, b / n), reach / n] : [0, 0, 0];
  lit.set(def, got);
  return got;
}
/** Goes up whenever a print is made, so a view of far buildings knows to look again. */
export let printsMade = 0;
const prints = new Map<number, Map<number, Print | null>>();
const printsOf = (seed: number): Map<number, Print | null> => {
  let m = prints.get(seed);
  if (!m) prints.set(seed, (m = new Map()));
  return m;
};

/** Prints being baked, by region (one seed at a time is enough: a new seed starts them again). */
const baking = new Map<number, Generator<void, Print | null>>();
/** Regions whose surrounding shapes are all made (for the current seed: prints are per seed, see `printsOf`). */
const shaped = new Set<number>();
let shapedSeed = NaN;
const placed = (kind: string): boolean => {
  const s = CONTENT.sites[kind]?.layout.shape;
  return s === 'village' || s === 'city' || s === 'mass';
};

/** Roof kind of a wonder's blocks: flat, and told apart from houses (they stay drawn much further off). */
export const MASS_ROOF = 2.5;
/** The same for its living parts and its lights, gone from sight once its heart is out of it. */
const MASS_LIVE = 2.75;

/** The ground underfoot there, just as chunks lay it. */
const groundAt = (land: Land, x: number, y: number): number => land.ground?.(x, y) ?? land.rawGround(x, y, 6);

/** A wonder's print: its far blocks (sim/massFill.ts, summed from the very cells it is raised from), and its lamp. */
function* bakeMass(site: SiteLayout, l: Extract<SiteLayout['layout'], { shape: 'mass' }>, land: Land): Generator<void, Print | null> {
  const def = CONTENT.structures[l.structure];
  const sq = site.plan[0];
  if (!def?.mass || !sq) return null;
  const blocks = yield* farBlocks(massPlan(def.name, def.mass, sq.seed), def.mass);
  const base = Math.ceil(groundAt(land, site.cx, site.cy) - 0.05);
  const lamps = def.mass.beacons ?? [];
  const forms = new Float32Array((blocks.length + lamps.length) * FORM);
  blocks.forEach((b, n) => forms.set([site.cx + b.x, site.cy + b.y, b.w, b.d, base + b.z, b.h, b.h, b.live ? MASS_LIVE : MASS_ROOF, b.mat, b.mat, 0, 0, 0], n * FORM));
  lamps.forEach((lamp, n) => {
    const c = lamp.color.map((v) => Math.round(Math.min(1, v) * 255));
    forms.set([site.cx + lamp.at[0], site.cy + lamp.at[1], 0, 0, base + lamp.at[2], 0, 0, MASS_LIVE, 0, 0, lamp.lights, (c[0] ?? 0) * 65536 + (c[1] ?? 0) * 256 + (c[2] ?? 0), lamp.reach], (blocks.length + n) * FORM);
  });
  const C = CONTENT.world.places.cell;
  const r = Math.ceil(site.radius / C);
  return { x0: Math.floor(site.cx / C - r) * C, y0: Math.floor(site.cy / C - r) * C, nx: 2 * r + 1, ny: 2 * r + 1, cx: site.cx, cy: site.cy, radius: l.clear, forms, paved: NOTHING, floor: NOTHING_16 };
}
const NOTHING = new Uint8Array(0);
const NOTHING_16 = new Uint16Array(0);

/** Bakes a place's print, yielding after each row of squares whose ground it reads (a megacity's streets take ~200 steps). */
function* bake(site: SiteLayout, land: Land): Generator<void, Print | null> {
  if (site.plan.length === 0) return null;
  if (site.layout.shape === 'mass') return yield* bakeMass(site, site.layout, land);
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
  // Each building's outline, rolled as the builder will roll it (sim/buildRolls.ts), standing on the levelled ground.
  const forms = new Float32Array((site.plan.length + 1) * FORM);
  let n = 0;
  for (const p of site.plan) {
    const recipe = CONTENT.structures[p.id];
    if (!recipe) continue;
    const f = farForm(p.look ? { ...recipe, materials: { ...recipe.materials, ...p.look } } : recipe, p);
    // The builder's own rule on the builder's own ground (rivers and all: a town's hills sink toward one, so a floor worked out
    // without it hangs metres over the real house): the floor at the highest of its middle and corners.
    const [xm, ym, x1, y1] = [p.x + (p.fx >> 1), p.y + (p.fy >> 1), p.x + p.fx - 1, p.y + p.fy - 1];
    const z = Math.ceil(Math.max(groundAt(land, xm, ym), groundAt(land, p.x, p.y), groundAt(land, x1, p.y), groundAt(land, p.x, y1), groundAt(land, x1, y1)) - 0.05);
    forms.set([p.x, p.y, p.fx, p.fy, Math.max(0, z), f.top, f.peak, f.roof, f.wall, f.roofMat, ...litOf(recipe)], n * FORM);
    if (++n % 256 === 0) yield;
  }
  yield;
  // The light at the end of its pier, to steer home by.
  const at = 'waterLevelAt' in land ? pierLampOf(land as Terrain, site) : null;
  const L = thingDef(CONTENT, 'pierLamp').light;
  if (at && L) forms.set([at.x, at.y, 0, 0, at.z + (L.at ?? 1), 0, 0, MASS_ROOF, 0, 0, PIER_GLOW, tint(L.r, L.g, L.b), L.radius], n * FORM);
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
  return { x0, y0, nx, ny, cx: site.cx, cy: site.cy, radius: site.radius, forms: forms.subarray(0, n * FORM), paved, floor };
}

/** Makes at most one missing print for the places that may reach into the box; true when all there are ready. */
export function warmPrints(land: Land, x0: number, y0: number, x1: number, y1: number): boolean {
  const m = printsOf(land.seed);
  const probe = (x: number, y: number): number => land.rawGround(x, y, 3);
  // Places in and round the box, and (further out) the few wide enough to reach into it.
  const far = 1 + reachBeyond(greatest());
  const [a0, a1, b0, b1] = [Math.floor(x0 / REGION_SIZE), Math.floor(x1 / REGION_SIZE), Math.floor(y0 / REGION_SIZE), Math.floor(y1 / REGION_SIZE)];
  if (shapedSeed !== land.seed) (shaped.clear(), (shapedSeed = land.seed));
  // The shapes round each region first (far ground is levelled to their plateaus), one piece a call.
  for (let ry = b0; ry <= b1; ry++) {
    for (let rx = a0; rx <= a1; rx++) {
      const k = cellKey(rx, ry);
      if (shaped.has(k)) continue;
      if (!warmShapes(land, rx, ry, 1)) return false;
      if (shaped.size > 65536) shaped.clear();
      shaped.add(k);
    }
  }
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
      // A big city's plan (and its final streets, which its levelled ground reads) is worked a few streets a call; it is
      // printed once done, a row of squares a call.
      if (!siteStep(land.seed, rx, ry, probe)) return false;
      let b = baking.get(k);
      if (!b) {
        const site = siteInRegion(land.seed, rx, ry, probe); // the plan it is raised from, its gates only where roads use them
        if (!site) {
          m.set(k, null);
          return false;
        }
        baking.set(k, (b = bake(site, land)));
      }
      const r = b.next();
      if (r.done) {
        baking.delete(k);
        if (m.size > 16384) m.clear();
        m.set(k, r.value);
        printsMade++;
      }
      return false;
    }
  }
  return true;
}

/** The wonders in a box, printed: they are seen from much further than towns, so they are asked for on their own. */
export function* rarePrints(land: Land, x0: number, y0: number, x1: number, y1: number): Generator<void, [number, Float32Array][]> {
  const probe = (x: number, y: number): number => land.rawGround(x, y, 3);
  const out: [number, Float32Array][] = [];
  for (const s of raresIn(land.seed, x0, y0, x1, y1, probe)) {
    yield;
    while (!warmPrints(land, s.cx, s.cy, s.cx, s.cy)) yield;
    const k = cellKey(s.rx, s.ry);
    const p = printsOf(land.seed).get(k);
    if (p?.forms.length) out.push([k, p.forms]);
  }
  return out;
}

/** The places under a far cell of `detail` m whose corner is (x, y) (the cell reaches back to x - detail, y - detail).
 * Reads only prints already made (warmPrints); a missing one shows nothing yet. */
export function farBuiltAt(land: Land, x: number, y: number, detail: number): FarBuilt {
  const m = printsOf(land.seed);
  const C = CONTENT.world.places.cell;
  const rx = Math.floor(x / REGION_SIZE);
  const ry = Math.floor(y / REGION_SIZE);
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
          const pv = p.paved[q] ?? 0;
          laid += pv;
          if (pv > most) (most = pv), (floor = (p.floor[q] ?? 1) - 1);
        }
      }
    }
  }
  const squares = Math.max(1, (detail / C) ** 2);
  return { cleared, floor, paved: Math.min(1, laid / 255 / squares) };
}

/** The far shapes (`FORM` floats per building) of every printed place reaching into the box; only prints already made. */
export function farFormsIn(land: Land, x0: number, y0: number, x1: number, y1: number): Float32Array[] {
  return farPrintsIn(land, x0, y0, x1, y1).map((p) => p[1]);
}

/** The same, each with its place's key (its region), so a far drawer can keep every place once. */
export function farPrintsIn(land: Land, x0: number, y0: number, x1: number, y1: number): [number, Float32Array][] {
  const m = printsOf(land.seed);
  const out: [number, Float32Array][] = [];
  const seen = new Set<number>();
  for (let ry = Math.floor(y0 / REGION_SIZE) - 1; ry <= Math.floor(y1 / REGION_SIZE) + 1; ry++) {
    for (let rx = Math.floor(x0 / REGION_SIZE) - 1; rx <= Math.floor(x1 / REGION_SIZE) + 1; rx++) {
      const keys = [cellKey(rx, ry), ...greatAround(land.seed, rx, ry, 1, (px, py) => land.rawGround(px, py, 3)).map((g) => cellKey(g.rx, g.ry))];
      for (const k of keys) {
        const p = m.get(k);
        if (!p || seen.has(k)) continue;
        seen.add(k);
        if (p.x0 > x1 || p.y0 > y1 || p.x0 + p.nx * CONTENT.world.places.cell < x0 || p.y0 + p.ny * CONTENT.world.places.cell < y0) continue;
        if (p.forms.length > 0) out.push([k, p.forms]);
      }
    }
  }
  return out;
}
