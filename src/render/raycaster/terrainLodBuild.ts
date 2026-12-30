// Builds one far-land block a row at a time (seed samples first, then colours), so a block never stalls a frame.
import { type BiomeId, type WorldSampler, cornerWater, shoreLevel } from '../../types';
import { CONTENT } from '../../content';
import { TILES } from '../../content/tiles';
import { SURFACES } from '../../content/surfaces';
import { turnRow } from '../../content/yearClock';
import { biomeLook, farColours } from './lodLooks';
import { pack, rhash, vnoise } from '../color';
import { BLOCK, type LodBlock } from './terrainLodPaint';

const HW = BLOCK + 1;

/** Cell size (metres) per level. Level 0 is drawn straight from live tiles, so it is not cached here. */
export const LEVEL_CELL = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512] as const;

/** One block's rows: each `next()` works one row; the last returns the block (changed chunks are painted on by the caller). */
export function* blockRows(sampler: WorldSampler, level: number, bx: number, by: number): Generator<void, LodBlock> {
  const cs = LEVEL_CELL[level] ?? 128;
  const ox = bx * BLOCK * cs;
  const oy = by * BLOCK * cs;
  const N = BLOCK * BLOCK;
  const h = new Float32Array(HW * HW);
  const col = new Uint32Array(N);
  const nrm = new Int8Array(N * 3);
  const water = new Uint8Array(N);
  const canopy = new Uint8Array(N);
  const lift = new Uint8Array(N);
  const glow = new Uint8Array(N);
  const turn = new Uint8Array(N);
  const heat = new Float32Array(N);
  const base = { ground: new Uint32Array(N), tree: new Uint32Array(N), cover: new Uint8Array(N), canopy: new Uint8Array(N), lift: new Uint8Array(N), water: new Uint8Array(N) };
  const biomes: BiomeId[] = new Array<BiomeId>(HW * HW);
  const heats = new Float32Array(HW * HW);
  const trees = new Float32Array(HW * HW);
  const road = new Float32Array(HW * HW);
  const built = new Uint16Array(HW * HW);
  /** The ground a town lays (tile code + 1) and the share of the cell it covers: far streets and squares. */
  const floor = new Uint16Array(HW * HW);
  const paved = new Float32Array(HW * HW);
  /** How far a river's or lake's surface lies over the bed at each corner (0 = none; the sea is told by the ground sinking under 0). */
  const wdep = new Float32Array(HW * HW);
  /** Water over each corner (NaN: dry), one ring wider than the block so its edge corners see the tiles beyond it. */
  const E = HW + 1;
  const wl = new Float32Array(E * E).fill(NaN);
  const sunk = new Float32Array(HW * HW);
  const farW = CONTENT.world.far;
  const far = farColours();
  let maxH = -Infinity;
  for (let j = -1; j < HW; j++) {
    // The land's costly pieces under this row (ways, city plans, far lines of the ways) are made one per yield, inside the frame budget.
    while (!sampler.prepare(ox - cs, oy + j * cs - cs, ox + HW * cs, oy + j * cs + cs, cs)) yield;
    for (let i = -1; i < HW; i++) {
      const s = sampler.sample(ox + i * cs, oy + j * cs, cs);
      wl[(j + 1) * E + i + 1] = cornerWater(s.ground, s.water);
      if (i < 0 || j < 0) continue;
      const k = j * HW + i;
      const g = s.ground;
      if (s.sunk) sunk[k] = s.sunk;
      biomes[k] = s.biome;
      heats[k] = s.heat;
      trees[k] = s.trees;
      road[k] = s.road;
      built[k] = s.built === null ? 0 : s.built + 1;
      if (s.floor !== undefined) (floor[k] = s.floor + 1), (paved[k] = s.paved ?? 1);
      let top = g < 0 ? 0 : g;
      if (s.water !== undefined && s.water > g) {
        top = s.water;
        wdep[k] = s.water - g;
      }
      h[k] = top;
      if (top > maxH) maxH = top;
      // Far samples are costly (rivers, lakes and far roads widened over big cells): a step is a quarter row.
      if ((i & 15) === 15) yield;
    }
    yield;
  }
  for (let j = 0; j < BLOCK; j++) {
    for (let i = 0; i < BLOCK; i++) {
      const k = j * HW + i;
      const q = j * BLOCK + i;
      const x = ox + i * cs;
      const y = oy + j * cs;
      const hc = h[k] ?? 0;
      const gx = ((h[k + 1] ?? hc) - hc) / cs;
      const gy = ((h[k + HW] ?? hc) - hc) / cs;
      const il = 1 / Math.sqrt(1 + gx * gx + gy * gy);
      const nz = il;
      nrm[q * 3] = Math.round(-gx * il * 127);
      nrm[q * 3 + 1] = Math.round(-gy * il * 127);
      nrm[q * 3 + 2] = Math.round(nz * 127);
      const look = biomeLook(biomes[k] ?? 'meadow');
      const bfar = look.far;
      let r = bfar[0];
      let g = bfar[1];
      let b = bfar[2];
      heat[q] = heats[k] ?? 0.5;
      const vary = vnoise(x * 0.013, y * 0.013, 5) * 0.5 + vnoise(x * 0.06, y * 0.06, 6) * 0.3 + rhash(x, y, 7) * 0.2;
      const m = 0.82 + vary * 0.36;
      r *= m;
      g *= m;
      b *= m;
      let cover = 0;
      let can = 0;
      const inland = (wdep[k] ?? 0) > 0;
      if ((hc <= 0 && look.water) || inland) {
        // Deeper water is darker and bluer.
        const depth = inland ? Math.min(1, (wdep[k] ?? 0) / 8) : Math.min(1, -sampler.sample(x, y, cs * 4).ground / 30);
        r = 46 - depth * 26;
        g = 104 - depth * 50;
        b = 120 - depth * 30;
        water[q] = 1;
        nrm[q * 3] = 0;
        nrm[q * 3 + 1] = 0;
        nrm[q * 3 + 2] = 127;
      } else {
        if (nz < farW.steep && look.bareSlopes) {
          // Steep slopes show bare rock.
          const t = Math.min(1, (farW.steep - nz) * 4);
          r += (farW.rock[0] - r) * t;
          g += (farW.rock[1] - g) * t;
          b += (farW.rock[2] - b) * t;
        }
        const fl = floor[k] ?? 0;
        // How it turns with the year; what a town lays as its floor there does, built-over ground never.
        const ground = (built[k] ?? 0) > 0 ? 0 : fl > 0 && (paved[k] ?? 0) > 0.4 ? turnRow(SURFACES[TILES[fl - 1]?.floor ?? '']?.turn) : look.turn;
        turn[q] = ground + 16 * look.treeTurn;
        if (fl > 0) {
          // A town's own ground (paving, squares, paths) in its tile's far colour, as much as it covers.
          const pv = Math.min(1, (paved[k] ?? 0) * 1.3);
          r += ((far[(fl - 1) * 3] ?? r) - r) * pv;
          g += ((far[(fl - 1) * 3 + 1] ?? g) - g) * pv;
          b += ((far[(fl - 1) * 3 + 2] ?? b) - b) * pv;
        }
        const rd = road[k] ?? 0;
        if (rd > CONTENT.world.roads.above) {
          // A way is metres wide: over big far cells it shows as a fainter track, so it reads as a line, not a band.
          const tint = 0.8 * Math.max(0.3, Math.min(1, 8 / cs));
          r += (farW.road[0] - r) * tint;
          g += (farW.road[1] - g) * tint;
          b += (farW.road[2] - b) * tint;
        }
        // Buildings and walls: their tile's far colour, standing as tall as the tile is.
        const bt = built[k] ?? 0;
        if (bt > 0) {
          const code = bt - 1;
          r = far[code * 3] ?? 110;
          g = far[code * 3 + 1] ?? 100;
          b = far[code * 3 + 2] ?? 100;
          lift[q] = Math.min(255, Math.round((TILES[code]?.height ?? 2.8) * 10));
        }
        const tr = trees[k] ?? 0;
        if (tr > 0.01) {
          const clump = vnoise(x * 0.09, y * 0.09, 9);
          const raw = Math.min(1, tr * 4) * (0.6 + clump * 0.6);
          cover = Math.min(1, raw);
          can = Math.min(255, Math.round(raw * look.canopy * (0.6 + clump * 0.8)));
        }
      }
      const tree = look.tree;
      base.ground[q] = pack(r, g, b);
      base.tree[q] = pack(tree[0], tree[1], tree[2]);
      base.cover[q] = Math.round(cover * 255);
      base.canopy[q] = can;
      base.lift[q] = lift[q] ?? 0;
      base.water[q] = water[q] ?? 0;
      canopy[q] = can;
      col[q] = pack(r + (tree[0] - r) * cover, g + (tree[1] - g) * cover, b + (tree[2] - b) * cover);
      const top = hc + (lift[q] ?? 0) * 0.1;
      if (top > maxH) maxH = top;
    }
    yield;
  }
  // Shores: each dry corner beside water takes the water's height, as the chunks' ground does (cornerWater, shoreLevel),
  // so the bank meets the water on one line and you walk on the ground you see.
  for (let j = 0; j < HW; j++) {
    for (let i = 0; i < HW; i++) {
      const e = (j + 1) * E + i + 1;
      if (!Number.isNaN(wl[e] ?? NaN)) continue;
      const m = shoreLevel(wl[e - E - 1] ?? NaN, wl[e - E] ?? NaN, wl[e - 1] ?? NaN);
      if (!Number.isNaN(m)) h[j * HW + i] = m - (sunk[j * HW + i] ?? 0);
    }
  }
  const block: LodBlock = { level, cs, ox, oy, h, col, nrm, water, canopy, lift, glow, turn, heat, maxH, used: 0, base };
  return block;
}
