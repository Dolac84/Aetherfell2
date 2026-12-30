// CAUSTICS: the solid field knows how near open water each corner is and the water's height (frozen water counts for none); the light pass uses it
import { tileCode } from '../src/content/tiles';
import { CHUNK_SIZE } from '../src/types';
import type { ReadonlyTiles } from '../src/types';
import { fillWater, WATER_REACH } from '../src/render/gpu/gpuSolidWater';
import { LIGHT_DEFAULT } from '../src/render/gpu/gpuLight';
import { lightFs } from '../src/render/gpu/gpuLightShader';
import { check, failures, world } from './smokeKit';

// A lake west of x = 10 (surface 5, bed 4), dry ground at 5.5 east of it, and a frozen pond from y = 30.
const CS = CHUNK_SIZE;
const chunk = (cx: number, cy: number) => {
  const kind = new Uint16Array(CS * CS);
  const level = new Float32Array(CS * CS);
  for (let k = 0; k < CS * CS; k++) {
    const x = cx * CS + (k % CS);
    const y = cy * CS + Math.floor(k / CS);
    kind[k] = tileCode(x < 10 ? (y >= 30 ? 'ice' : 'water') : 'grass');
    level[k] = x < 10 ? 5 : 0;
  }
  return { kind, level };
};
const fake = { peekChunk: chunk, ground: (x: number) => (x < 10 ? 4 : 5.5) } as unknown as ReadonlyTiles;
const N = 40;
const W = N + 1;
const out = new Float32Array(W * W * 4);
const scratch = [new Float32Array(W * W), new Float32Array(W * W)] as const;
const oz = 2;
for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) out[(j * W + i) * 4] = (i < 10 ? 4 : 5.5) - oz;
fillWater(out, fake, 0, 0, oz, N, scratch[0], scratch[1]);
const at = (x: number, y: number): [number, number] => [(out[(y * W + x) * 4 + 1] ?? 0) + oz, out[(y * W + x) * 4 + 2] ?? 0];
check('a corner in the lake is at water, with the lake surface height', at(5, 10)[1] === 1 && at(5, 10)[0] === 5, `${at(5, 10)}`);
check('the shore corner touches the water', at(10, 10)[1] === 1, `${at(10, 10)}`);
const mid = at(11, 10);
check('a bank corner 1 m from the water is part near, and knows its surface', mid[1] > 0.5 && mid[1] < 0.8 && mid[0] === 5, `${mid}`);
const far = at(10 + WATER_REACH + 1, 10);
check(`past ${WATER_REACH} m from water nothing is near, and the height stays the ground`, far[1] === 0 && Math.abs(far[0] - 5.5) < 1e-6, `${far}`);
check('frozen water throws no light net', at(5, 36)[1] === 0, `${at(5, 36)}`);
const fs = lightFs(LIGHT_DEFAULT);
check('the light pass adds caustic light in the open from every surface it lights, walls and 3D cells alike', fs.includes('causticGain(p, n, sd, netAt, netRay)') && fs.includes('causticAt(p, netAt)') && fs.includes('uniform float uCTime'));

// Cost on the real world round the player: the solid field's size, as each rebuild does it.
const { sim, me } = world();
const S = 96;
const big = new Float32Array((S + 1) * (S + 1) * 4);
const sc = [new Float32Array((S + 1) * (S + 1)), new Float32Array((S + 1) * (S + 1))] as const;
const ox = Math.floor(me.pos.x) - S / 2;
const oy = Math.floor(me.pos.y) - S / 2;
const t0 = performance.now();
for (let r = 0; r < 20; r++) fillWater(big, sim.tiles, ox, oy, 0, S, sc[0], sc[1]);
const ms = (performance.now() - t0) / 20;
check('filling the field round the player takes under 3 ms', ms < 3, `${ms.toFixed(2)} ms`);
console.log(`caustics fill: ${ms.toFixed(2)} ms per field rebuild`);
failures();
