// Pictures of the wonders, near cells beside the far view's blocks, from the front and the side: `bash scripts/run.sh`-style, args id, out path.
import { CONTENT } from '../src/content';
import { TILES } from '../src/content/tiles';
import { farBlocks, fillTile } from '../src/sim/massFill';
import { massPlan } from '../src/sim/massPlan';
declare const process: { argv: string[] };
import { png } from './shotPng';

const fs = (await import('node:fs' as string)) as { writeFileSync(p: string, b: Uint8Array): void };
const [id = 'greatTree', out = 'wonder.png', seed = '7'] = process.argv.slice(2);
const def = CONTENT.structures[id]?.mass;
if (!def) throw new Error(`no wonder '${id}'`);
const t0 = performance.now();
const plan = massPlan(id, def, Number(seed));
const R = 128;
const H = plan.z1 + 12;
const W = R * 2;
const px = new Uint32Array(W * 4 * H).fill(0xffd8c8b0);
const deep = new Float32Array(W * 4 * H).fill(1e9);
const dot = (pane: number, u: number, z: number, d: number, m: number, k: number): void => {
  const y = H - 1 - (z + 6);
  if (u < 0 || u >= W || y < 0 || y >= H) return;
  const i = y * W * 4 + pane * W + u;
  if (d >= (deep[i] as number)) return;
  deep[i] = d;
  const f = TILES[m as never]?.far ?? [200, 0, 200];
  const s = k * (1.15 - 0.55 * ((d + R) / W));
  const c = (v: number): number => Math.max(0, Math.min(255, Math.round(v * s)));
  px[i] = (0xff000000 | (c(f[2]) << 16) | (c(f[1]) << 8) | c(f[0])) >>> 0;
};
let cells = 0;
let worst = 0;
for (const [tx, ty] of plan.tiles) {
  const t = performance.now();
  const s = fillTile(plan, tx, ty);
  worst = Math.max(worst, performance.now() - t);
  for (let i = 0; i < s.mat.length; i++) {
    const m = s.mat[i] as number;
    if (!m) continue;
    cells++;
    const x = tx * 16 + (i & 15);
    const y = ty * 16 + ((i >> 4) & 15);
    const z = (i >> 8) + plan.z0;
    const k = 0.9 + 0.2 * (((x * 7 + y * 13 + z * 5) % 11) / 11);
    dot(0, x + R, z, -y, m - 1, k);
    dot(1, y + R, z, x, m - 1, k);
  }
}
const t1 = performance.now();
const it = farBlocks(plan, def);
let r = it.next();
while (!r.done) r = it.next();
const t2 = performance.now();
for (const b of r.value) for (let a = 0; a < b.w; a++) for (let c = 0; c < b.h; c++) for (let e = 0; e < b.d; e++) {
  if (a > 0 && a < b.w - 1 && e > 0 && e < b.d - 1) continue;
  dot(2, b.x + a + R, b.z + c, -(b.y + e), b.mat, 1);
  dot(3, b.y + e + R, b.z + c, b.x + a, b.mat, 1);
}
fs.writeFileSync(out, png(W * 4, H, px, 1));
console.log(`${id}: ${plan.tiles.length} squares, ${cells} cells, z ${plan.z0}..${plan.z1}, ${plan.prims.length} solids; filled in ${(t1 - t0).toFixed(0)} ms (worst square ${worst.toFixed(1)}), ${r.value.length} far blocks in ${(t2 - t1).toFixed(0)} ms`);
