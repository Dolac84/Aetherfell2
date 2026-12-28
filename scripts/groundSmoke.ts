// Checks the ground laid out over the world (render/gpu/gpuGround.ts): what it paints as you walk, jump or fell a tree, and each ground's recipe
import { SURFACES } from '../src/content/surfaces';
import { TILE_IDS, TILES } from '../src/content/tiles';
import { TEX } from '../src/render/materials';
import { type Box, boxesNew, boxesWrapped, boxNext, GpuGround } from '../src/render/gpu/gpuGround';
import { SHEET } from '../src/render/gpu/gpuGroundShader';
import { RECIPE, recipes } from '../src/render/gpu/gpuGroundRecipe';
import { GPU_RELIEF } from '../src/render/gpu/gpuReliefShader';
import { cutOf, SHEET_IDS } from '../src/render/gpu/gpuSheetCut';
import { check, failures } from './smokeKit';

const cells = (b: Box): number => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const sum = (bs: Box[]): number => bs.reduce((n, b) => n + cells(b), 0);

// New ground only, each cell once, however the box moved; and nothing painted over the map's own edge.
const had: Box = [0, 0, 56, 56];
check('one step along paints one strip', sum(boxesNew([1, 0, 57, 56], had)) === 56);
check('a step across paints two strips and their corner once', sum(boxesNew([1, 1, 57, 57], had)) === 56 + 55);
check('standing still paints nothing', boxesNew(had, had).length === 0);
const n = GPU_RELIEF.size / TEX;
for (const b of [[-70, -3, -14, 53], [n - 5, 2 * n - 1, n + 51, 2 * n + 55]] as Box[]) {
  const cut = boxesWrapped(b, n);
  check(`the map's edge cuts ${b} whole`, sum(cut) === cells(b) && cut.every((c) => Math.floor(c[0] / n) === Math.floor((c[2] - 1) / n) && Math.floor(c[1] / n) === Math.floor((c[3] - 1) / n)));
}

// Walking and jumping: each map's painted box grows gently round the eye and never leaves the land that is known.
const known: Box = [-60, -60, 60, 60];
const full = (m: { reach: number }): number => (2 * m.reach) ** 2;
for (const [name, m] of Object.entries(GPU_RELIEF.maps)) {
  let box = boxNext(0.5, 0.5, known, null, m);
  let most = 0;
  for (let i = 0; i < 20 && box; i++) {
    const next = boxNext(0.5, 0.5, known, box, m) as Box;
    most = Math.max(most, sum(boxesNew(next, box)));
    box = next;
  }
  check(`the ${name} map grows to its full reach`, box !== null && cells(box) === full(m), String(box));
  check(`no frame paints more than a part of the ${name} map`, most < full(m) / 5, String(most));
  check(`the ${name} map wraps round itself`, 2 * m.reach + m.stride <= (GPU_RELIEF.size * m.step) / TEX);
  const jump = boxNext(300, 300, [240, 240, 360, 360], box, m);
  check(`a jump begins the ${name} map again at the eye`, jump !== null && jump[0] === 300 - m.begin && jump[2] === 300 + m.begin, String(jump));
  const edge = boxNext(55.5, 0.5, known, null, m);
  check(`the ${name} map stays on known land`, edge !== null && edge[2] === 60, String(edge));
}

// The painter itself, on a pretend graphics card: felling a tree paints the ground its roots ran through, once.
const gl = new Proxy({}, { get: (_o, k) => (k === 'getProgramParameter' || k === 'getShaderParameter' ? () => true : k === 'getExtension' || k === 'getProgramInfoLog' ? () => null : typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? 1 : () => ({})) }) as unknown as WebGL2RenderingContext;
const N = 128;
const code = new Uint8Array((N + 1) ** 2).fill(TILE_IDS.grass);
const land = { ox: -64, oy: -64, code, codeTex: {} as WebGLTexture, codes: 1 };
const ground = new GpuGround(gl);
const look = (): void => { for (let i = 0; i < 30; i++) ground.step(0.5, 0.5, land, N); };
look();
const whole = [full(GPU_RELIEF.maps.near), full(GPU_RELIEF.maps.wide)];
check('all of both maps gets painted once', String(ground.painted) === String(whole), String(ground.painted));
land.codes++;
look();
check('looking again at the same ground paints nothing', String(ground.painted) === String(whole));
code[64 * (N + 1) + 64] = TILE_IDS.oak;
land.codes++;
look();
const around = (2 * GPU_RELIEF.roots.reach + 1) ** 2;
check('a changed tile paints as far as roots reach round it', ground.painted.every((p, i) => p === (whole[i] as number) + around), String(ground.painted));

// What the grounds give: stones and roots where they belong, and enough at several sizes that no metre is like the next.
const table = recipes(GPU_RELIEF.roots.reach);
check('a recipe for every tile', table.length === 256 * RECIPE.rows * 4 && table.every((v) => Number.isFinite(v)));
const row = (id: string, r: number): number[] => [...table.slice((r * 256 + (TILE_IDS[id] as number)) * 4, (r * 256 + (TILE_IDS[id] as number)) * 4 + 4)];
const stones = (id: string): number => row(id, 3)[0] as number;
const roots = (id: string): number => row(id, 3)[1] as number;
check('stones lie in gravel more than in grass, and none on a plank floor', stones('gravel') > stones('grass') && stones('grass') > 0 && stones('woodFloor') === 0);
check('an oak has roots, grass shows them, a plank floor does not', (row('oak', 3)[2] as number) > 0 && roots('grass') > 0 && roots('woodFloor') === 0);
check('water and paving are marked, so no ground creeps from them', row('water', 3)[3] === 2 && row('cobble', 3)[3] === 1 && row('grass', 3)[3] === 0);
for (const t of Object.values(TILES)) if (t?.roots) check(`${t.name}'s roots fit the reach`, t.roots <= GPU_RELIEF.roots.reach);
for (const [id, s] of Object.entries(SURFACES)) {
  check(`${id}'s layers fit its recipe`, s.layers.length <= RECIPE.layers, String(s.layers.length));
  const g = s.ground;
  if (!g) continue;
  check(`${id} differs over the land at two sizes or more`, (g.patches?.length ?? 0) + (g.blades ? 1 : 0) + (g.ripples ? 1 : 0) + (g.lay ? 1 : 0) >= 2 && (g.patches?.length ?? 0) <= RECIPE.patches);
}
check('cobbles vary in size, some sunken or gone', !!SURFACES.cobble?.ground?.lay?.jitter && !!SURFACES.cobble.ground.lay.missing && !!SURFACES.cobble.ground.lay.sunk);

// Walls, floors and roofs: every surface has a sheet, and its courses can trade places without a seam.
check('every sheet has a number a texel can hold', SHEET_IDS.length < 256, String(SHEET_IDS.length));
const two = (v: number, most: number): boolean => v <= most && Number.isInteger(Math.log2(v));
for (const id of SHEET_IDS) {
  const s = SURFACES[id];
  if (!s) { check(`${id} is a surface`, false); continue; }
  const c = cutOf(s);
  check(`${id}'s courses fit its sheet over and over`, (c.band === 0 || two(c.band, 32)) && two(c.unit, SHEET.run), `${c.band} by ${c.unit}`);
}
for (const id of ['stone', 'brick', 'wood', 'roof', 'halfTimber', 'mineRock', 'hull']) check(`${id} differs over the world`, !!SURFACES[id]?.ground);

failures();
