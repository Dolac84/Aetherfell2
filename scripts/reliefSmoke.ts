// Checks the near ground's relief (render/gpu/gpuRelief.ts): what it paints as you walk, jump or fell a tree, and what each ground gives it
import { SURFACE_RELIEF, SURFACES } from '../src/content/surfaces';
import { TILE_IDS, TILES } from '../src/content/tiles';
import { surfaceTexture, TEX } from '../src/render/materials';
import { type Box, boxesNew, boxesWrapped, boxNext, GpuRelief, reliefTables } from '../src/render/gpu/gpuRelief';
import { GPU_RELIEF } from '../src/render/gpu/gpuReliefShader';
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
  const cut = boxesWrapped(b);
  check(`the map's edge cuts ${b} whole`, sum(cut) === cells(b) && cut.every((c) => Math.floor(c[0] / n) === Math.floor((c[2] - 1) / n) && Math.floor(c[1] / n) === Math.floor((c[3] - 1) / n)));
}

// Walking and jumping: the painted box grows gently round the eye and never leaves the land that is known.
const known: Box = [-60, -60, 60, 60];
let box = boxNext(0.5, 0.5, known, null);
let most = 0;
for (let i = 0; i < 20 && box; i++) {
  const next = boxNext(0.5, 0.5, known, box) as Box;
  most = Math.max(most, sum(boxesNew(next, box)));
  box = next;
}
check('it grows to its full reach', box !== null && cells(box) === (2 * GPU_RELIEF.reach) ** 2, String(box));
check('no frame paints more than a small part of it', most < (2 * GPU_RELIEF.reach) ** 2 / 6, String(most));
const jump = boxNext(40.5, 40.5, known, box);
check('a jump begins again at the eye', jump !== null && jump[0] === 40 - GPU_RELIEF.begin && jump[2] === 40 + GPU_RELIEF.begin, String(jump));
const edge = boxNext(55.5, 0.5, known, null);
check('it stays on known land', edge !== null && edge[2] === 60, String(edge));

// The painter itself, on a pretend graphics card: felling a tree paints the ground its roots ran through, once.
const gl = new Proxy({}, { get: (_o, k) => (k === 'getProgramParameter' || k === 'getShaderParameter' ? () => true : k === 'getExtension' || k === 'getProgramInfoLog' ? () => null : typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? 1 : () => ({})) }) as unknown as WebGL2RenderingContext;
const N = 128;
const code = new Uint8Array((N + 1) ** 2).fill(TILE_IDS.grass);
const land = { ox: -64, oy: -64, code, codeTex: {} as WebGLTexture, codes: 1 };
const relief = new GpuRelief(gl);
for (let i = 0; i < 20; i++) relief.step(0.5, 0.5, land, N);
check('all of it gets painted once', relief.painted === (2 * GPU_RELIEF.reach) ** 2, String(relief.painted));
const before = relief.painted;
land.codes++;
relief.step(0.5, 0.5, land, N);
check('looking again at the same ground paints nothing', relief.painted === before);
code[64 * (N + 1) + 64] = TILE_IDS.oak;
land.codes++;
relief.step(0.5, 0.5, land, N);
const around = (2 * GPU_RELIEF.roots.reach + 1) ** 2;
check('a changed tile paints as far as roots reach round it', relief.painted === before + around, String(relief.painted - before));

// What the grounds give: heights inside the map's range, stones and roots where they belong.
const { rise, how } = reliefTables();
check('a table row for every tile', how.length === 1024 && rise.length === (16 * TEX) ** 2);
const of = (id: string): number[] => [...how.slice((TILE_IDS[id] as number) * 4, (TILE_IDS[id] as number) * 4 + 4)];
check('stones lie in gravel more than in grass, and none on a plank floor', (of('gravel')[1] ?? 0) > (of('grass')[1] ?? 0) && (of('grass')[1] ?? 0) > 0 && of('woodFloor')[1] === 0);
check('an oak has roots, grass shows them, a plank floor does not', (of('oak')[3] ?? 0) > 0 && (of('grass')[2] ?? 0) > 0 && of('woodFloor')[2] === 0);
for (const t of Object.values(TILES)) if (t?.roots) check(`${t.name}'s roots fit the reach`, t.roots <= GPU_RELIEF.roots.reach);
for (const [id, s] of Object.entries(SURFACES)) {
  const h = surfaceTexture(id).rise;
  const r = { ...SURFACE_RELIEF, ...s.relief };
  check(`${id} fits the map`, h.every((v) => v / 100 <= GPU_RELIEF.up && v / 100 >= -GPU_RELIEF.down), `${Math.min(...h)} to ${Math.max(...h)}`);
  if (r.rough > 0) check(`${id} is not flat`, Math.max(...h) - Math.min(...h) > 0.2);
}
const cobble = surfaceTexture('cobble');
check('mortar lies under the cobbles', Math.min(...cobble.rise) < -2 && Math.max(...cobble.rise) > 1.5);

failures();
