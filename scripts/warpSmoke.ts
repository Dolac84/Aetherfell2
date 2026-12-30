// AIR WARPS: blasts throw a ring of bent air that spreads and dies, small blows none; big fires shimmer, only the nearest few (the post pass draws them)
import { packKey } from '../src/types';
import { AIR_WARPS } from '../src/content/airWarps';
import { AirWarps, WARP_STRIDE } from '../src/render/vfx/airWarps';
import { A, B, packWarps } from '../src/render/gpu/gpuWarp';
import { camBasis, viewProj } from '../src/render/gpu/glUtil';
import { check, failures, world } from './smokeKit';

const { sim, me } = world();
const w = new AirWarps();
const x = me.pos.x, y = me.pos.y;
w.onEvent({ type: 'spellBurst', spell: 'x', x: x + 4, y, z: me.z + 1 }, sim.state, 10);
w.onEvent({ type: 'hit', target: me.id, source: me.id, damage: 3, blocked: false, parried: false, x, y, z: me.z + 1, power: 0.2 }, sim.state, 10);
w.collect(sim.state, sim.tiles, x, y, 10.1);
const age0 = w.data[6] ?? 0, bend0 = w.data[5] ?? 0;
check('a spell blast throws one ring of bent air; a light blow throws none', w.count === 1 && (w.data[4] ?? 1) === 0 && Math.abs((w.data[0] ?? 0) - x - 4) < 1e-6, `${w.count} warps`);
w.collect(sim.state, sim.tiles, x, y, 10.3);
check('  ... which spreads and fades as it goes', w.count === 1 && (w.data[6] ?? 0) > age0 && (w.data[5] ?? 0) < bend0, `age ${(w.data[6] ?? 0).toFixed(2)}, bend ${(w.data[5] ?? 0).toFixed(2)}`);
w.collect(sim.state, sim.tiles, x, y, 11);
check('  ... and is gone once its time is up', w.count === 0, `${w.count}`);
for (let i = 0; i < 10; i++) sim.state.burning.add(packKey(Math.floor(x) + 2 + i * 2, Math.floor(y)));
w.collect(sim.state, sim.tiles, x, y, 12);
let nearest = true;
for (let i = 0; i < w.count; i++) if ((w.data[i * WARP_STRIDE + 4] ?? 0) !== 1 || (w.data[i * WARP_STRIDE] ?? 0) > x + 2 + AIR_WARPS.heat.most * 2 + 1) nearest = false;
check('a row of burning ground shimmers over its nearest few spots only', w.count === AIR_WARPS.heat.most && nearest, `${w.count} warps`);
// On screen: a fire across the clearing shimmers; the same fire at your feet fades out instead of bending the whole view.
{
  const fire = { data: new Float32Array([10, 0, 0.4, AIR_WARPS.heat.width, 1, AIR_WARPS.heat.bend, 0, AIR_WARPS.heat.tall]), count: 1 };
  const cam = camBasis(0, 0, 70, 16 / 9);
  const seen = (dist: number): number => (packWarps(fire, viewProj({ x: 10 - dist, y: 0, z: 1.6 }, cam, 0.1, 1000), 640, 360, 1) ? (B[1] ?? 0) : 0);
  const far = seen(10), mid = seen(5), close = seen(1);
  check('a fire 10 m off shimmers, one by your feet does not fill the view', far > 0 && close === 0 && (A[3] ?? 0) >= 0, `bend at 10 m ${far.toFixed(2)}, 5 m ${mid.toFixed(2)}, 1 m ${close.toFixed(2)}`);
  const blast = { data: new Float32Array([11.5, 0, 1.6, 1.8, 0, 3, 0.5, 0]), count: 1 };
  const ring = packWarps(blast, viewProj({ x: 10, y: 0, z: 1.6 }, cam, 0.1, 1000), 640, 360, 1);
  check('  ... and a blast wave right in front of your eye fades out too', ring === 0, `${ring} rings`);
}
// Beside or behind you, a fire several metres off once stretched its shimmer over the whole view (it sits almost level with
// the eye along the view, however far away): from every angle at or past your side, it now covers little or nothing.
{
  const cam = (pitch: number) => camBasis(0, pitch, 70, 16 / 9);
  let most = 0, where = '';
  for (let deg = 90; deg <= 180; deg += 15) for (let dist = 1; dist <= 10; dist++) for (let pitch = -1.2; pitch <= 1.21; pitch += 0.2) {
    const a = (deg * Math.PI) / 180;
    const fire = { data: new Float32Array([Math.cos(a) * dist, Math.sin(a) * dist, 0.4, AIR_WARPS.heat.width, 1, AIR_WARPS.heat.bend, 0, AIR_WARPS.heat.tall]), count: 1 };
    if (!packWarps(fire, viewProj({ x: 0, y: 0, z: 1.6 }, cam(pitch), 0.1, 1000), 640, 360, 1)) continue;
    let inside = 0, all = 0;
    for (let py = 0; py < 360; py += 20) for (let px = 0; px < 640; px += 20) {
      all++;
      const u = (px - (A[0] ?? 0)) / Math.max(1, A[2] ?? 0), v = (py - (A[1] ?? 0)) / Math.max(1, B[3] ?? 0);
      if (Math.abs(u) <= 1 && v >= -0.1 && v <= 1) inside++;
    }
    if (inside / all > most) (most = inside / all), (where = `${deg} deg, ${dist} m, pitch ${pitch.toFixed(1)}`);
  }
  check('a fire beside or behind you never shimmers over the whole view', most < 0.3, `most ${(most * 100).toFixed(0)}% of the screen (${where})`);
}
// A thrown thing breaking high on a wall (gone by the time the effect is drawn): its ring is where it broke, not on the ground.
{
  const { sim, me } = world();
  const w = new AirWarps();
  const g = sim.tiles.ground(me.pos.x + 3, me.pos.y);
  w.onEvent({ type: 'impact', entity: 999999, x: me.pos.x + 3, y: me.pos.y, z: g + 2.2, strength: 0.8 }, sim.state, 20);
  w.collect(sim.state, sim.tiles, me.pos.x, me.pos.y, 20.05);
  check('a thing smashing high on a wall throws its ring where it broke, not on the ground', w.count === 1 && Math.abs((w.data[2] ?? 0) - g - 2.2) < 1e-6, `ring at ${((w.data[2] ?? 0) - g).toFixed(2)} m over the ground`);
}
if (failures()) throw new Error(`${failures()} warp check(s) failed`);
console.log('all warp checks passed');
