// checks that culled sprites never pop: what leaves the view dissolves with its shadow, then is gone; far things dither out
import { artPaintBudget } from '../src/render/entities/assembler';
import { SpriteRenderer } from '../src/render/entities/spriteRenderer';
import { CULL_FADE } from '../src/render/entities/cullFade';
import { GPU_CASTERS, GpuCasters } from '../src/render/gpu/gpuCasters';
import { GPU_SOLID, SOLID_UNIFORMS } from '../src/render/gpu/gpuSolid';
import { project, type Camera } from '../src/render/raycaster/camera';
import { tileCode } from '../src/content/tiles';
import { spawner, world } from './smokeKit';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

{
  const { sim, me } = world();
  const { spawn } = spawner(sim);
  const x = Math.floor(me.pos.x);
  const y = Math.floor(me.pos.y);
  sim.tiles.setKind(x + 12, y, tileCode('oak') as 0);
  sim.tiles.setKind(x + 12, y + 6, tileCode('oak') as 0);
  const wolf = spawn('wolf', me.pos.x + 8, me.pos.y - 3, {});
  const edge = spawn('wolf', me.pos.x + 150, me.pos.y, {});
  for (const w of [wolf, edge]) if (w.ai) w.ai.think = 1e9;
  const sr = new SpriteRenderer();
  const frame = (yaw: number, time: number) => {
    artPaintBudget(-1);
    const cam = { x: me.pos.x, y: me.pos.y, z: me.z + 1.6, yaw, pitch: 0 } as Camera;
    return sr.collect(project(cam, 320, 200), sim.state, sim.tiles, me.id, () => 1, time, new Map());
  };
  const at = (bb: ReturnType<typeof frame>, px: number, py: number) => bb.find((b) => Math.abs(b.x - px) < 0.5 && Math.abs(b.y - py) < 0.5);
  const tree = { x: x + 12.5, y: y + 0.5 };
  const seen = frame(0, 1);
  check('a tree and a wolf ahead are drawn whole', at(seen, tree.x, tree.y)?.fade === 1 && at(seen, wolf.pos.x, wolf.pos.y)?.shade === 1);
  const far = at(seen, edge.pos.x, edge.pos.y);
  check('a creature near the end of its range dithers out instead of stopping dead', far !== undefined && far.fade > 0 && far.fade < 1, `fade ${far?.fade.toFixed(2)}`);
  sim.tiles.setWet(x + 13, y, 1);
  const wet = frame(0, 1.005);
  check('a tile changing nearby (rain) leaves no fading copies of the trees still in view', wet.filter((b) => Math.abs(b.x - tree.x) < 0.5 && Math.abs(b.y - tree.y) < 0.5).length === 1);
  // Turned round: what was ahead is culled and dissolves over the fade, picture and shadow together.
  frame(Math.PI, 1.01);
  sim.tiles.setKind(x + 12, y + 6, tileCode('grass') as 0);
  const mid = frame(Math.PI, 1.01 + CULL_FADE.time / 2);
  const t = at(mid, tree.x, tree.y);
  const w = at(mid, wolf.pos.x, wolf.pos.y);
  check('a tree just turned away from fades out with its shadow, not at once', t !== undefined && t.fade > 0.3 && t.fade < 0.7 && t.shade === t.fade, `fade ${t?.fade.toFixed(2)}, shade ${t?.shade.toFixed(2)}`);
  check('a creature just turned away from fades out with its shadow', w !== undefined && w.shade > 0.3 && w.shade < 0.7);
  check('a felled tree crumbles instead of fading out', !at(mid, x + 12.5, y + 6.5));
  const after = frame(Math.PI, 1.02 + CULL_FADE.time);
  check('once faded, nothing out of view is kept (culling costs nothing)', !at(after, tree.x, tree.y) && !at(after, wolf.pos.x, wolf.pos.y), `${after.length} billboards`);
  const back = frame(0, 2);
  check('turned back, it is drawn whole again', at(back, tree.x, tree.y)?.fade === 1 && back.filter((b) => Math.abs(b.x - tree.x) < 0.5 && Math.abs(b.y - tree.y) < 0.5).length === 1);
  const shades = [0, 0.1, 0.2, 0.3, 0.42].map((dt) => at(frame(0, 2 + dt), tree.x, tree.y)?.shade ?? -1);
  check('its shadow comes in over the fade, not at once', shades.every((s, i) => s >= 0 && (i === 0 ? s <= 0.25 : s >= (shades[i - 1] ?? 0))) && (shades[2] ?? 0) < 0.8 && shades[4] === 1, shades.map((s) => s.toFixed(2)).join(' '));
  frame(Math.PI, 2.43);
  const half = at(frame(Math.PI, 2.53), tree.x, tree.y)?.shade ?? 0;
  const flick = at(frame(0, 2.54), tree.x, tree.y)?.shade ?? 0;
  check('a quick look away and back goes on from the shadow left, never a jump', half > 0.5 && half < 1 && flick >= half && flick < half + 0.1, `${half.toFixed(2)} then ${flick.toFixed(2)}`);
  frame(0, 3);
  frame(0, 3.1), frame(0, 3.2), frame(0, 3.3);
  sim.tiles.setWet(x + 13, y, 0);
  check('ground changing under a tree in view leaves its shadow whole', at(frame(0, 3.31), tree.x, tree.y)?.shade === 1);
}

{
  // Casters filed under one column: `list` is [height, shade, rooted] each, at the same spot; what each blocks there.
  let grid: Uint32Array = new Uint32Array(0);
  const gl = new Proxy({}, { get: (_o, k) => (k === 'texSubImage2D' ? (...a: unknown[]) => { if (a[8] instanceof Uint32Array) grid = a[8]; } : k === 'createTexture' ? () => ({}) : typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? 1 : () => null) }) as unknown as WebGL2RenderingContext;
  const casters = new GpuCasters(gl);
  const shares = (list: [number, number, number][]): number[] => {
    const data = new Float32Array(list.length * 24);
    list.forEach(([h, shade, rooted], i) => data.set([20.5, 20.5, 0], i * 24) ?? data.set([1, h, shade], i * 24 + 16) ?? data.set([rooted], i * 24 + 23));
    casters.update({ data, count: list.length, stride: 24, atlas: {}, pal: {} } as unknown as Parameters<GpuCasters['update']>[0], 0, 0);
    const out = list.map(() => 0);
    for (let s = 0; s < GPU_CASTERS.slots; s++) {
      const v = grid[(20 * GPU_SOLID.size + 20) * 4 + s] ?? 0;
      if (v) out[(v & 0xffff) - 1] = (v >>> 16) / 0xffff;
    }
    return out;
  };
  let was = shares([[3, 1, 1], [8, 1, 1], [12, 0, 1]]);
  let jump = 0;
  for (let k = 0.1; k < 1.05; k += 0.1) {
    const now = shares([[3, 1, 1], [8, 1, 1], [12, Math.min(1, k), 1]]);
    now.forEach((s, i) => (jump = Math.max(jump, Math.abs(s - (was[i] ?? 0)))));
    was = now;
  }
  check('in a thick wood a taller tree coming into view takes over a bush\'s shadow little by little', jump < 0.11 && was.map(Math.round).join() === '0,1,1', `${was.map((s) => s.toFixed(2)).join(' ')}, most at once ${jump.toFixed(2)}`);
  check('a creature keeps its shadow under the trees, wherever it is in the list', (shares([[12, 1, 1], [8, 1, 1], [1.8, 1, 0]])[2] ?? 0) === 1);
}

{
  // The shader's own line for one speck of a fading shadow, run here: over the whole fade at 60 frames a second.
  const body = /float softShare\(float share, float dither\)\{ return (.*?); \}/.exec(SOLID_UNIFORMS)?.[1] ?? 'NaN';
  const soft = new Function('share', 'dither', 'clamp', `return ${body}`) as (s: number, d: number, clamp: (v: number, a: number, b: number) => number) => number;
  const at = (s: number, d: number): number => soft(s, d, (v, a, b) => Math.min(b, Math.max(a, v)));
  let snap = 0;
  let ends = true;
  for (let d = 0; d < 1; d += 1 / 16) {
    ends &&= at(0, d) === 0 && at(1, d) === 1;
    for (let k = 0, step = 1 / 60 / CULL_FADE.time; k < 1; k += step) snap = Math.max(snap, at(k + step, d) - at(k, d));
  }
  check('each speck of a fading shadow comes in softly, none snaps', ends && snap < 0.1, `at most ${snap.toFixed(2)} a frame`);
  check('and not all at once', at(0.4, 0.05) > 0.7 && at(0.4, 0.95) === 0);
}

if (failed) throw new Error(`${failed} cull check(s) failed`);
console.log('all cull checks passed');
