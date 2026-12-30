// SNOW: where the air is cold the clouds let fall snow, which settles on open ground and roofs (not under them), slows feet and is the ground underfoot once deep, melts into wet by a fire's heat or in warm air.
import { countryOf } from '../src/sim/world/countries';
import { check, failures, run, world } from './smokeKit';
import { CONTENT, airChill, rainAt, snowShare } from '../src/content';
import { groundTile } from '../src/content/matterStates';
import { footing } from '../src/sim/footing';
import { warm } from '../src/sim/effects/temperature';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { GROUND_Z, shapeByte, unpackSpot } from '../src/types';
import type { SimContext } from '../src/types';

const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const w = sim.state.weather;
w.time = 0.5;
w.hold = 1;
w.nextShift = 1e9;
w.wind = { x: 0, y: 0 };
w.windTarget = { x: 0, y: 0 };
const T = sim.tiles;
let cold: { x: number; y: number } | null = null;
let hot: { x: number; y: number } | null = null;
for (let j = 0; j < 24 && (!cold || !hot); j++)
  for (let i = 0; i < 24; i++) {
    const x = i * 6000 + 500;
    const y = j * 6000 + 500;
    if (T.ground(x, y) <= T.waterLevel(x, y) + 0.5) continue;
    if (countryOf(sim.state.seed, x, y)) continue;
    const c = airChill(T.heat(x, y), 0);
    if (!cold && c > 0.14) cold = { x, y };
    if (!hot && c < -0.15) hot = { x, y };
  }
check('the world has cold land and warm land', !!cold && !!hot);
const stand = (x: number, y: number): void => {
  me.pos.x = me.prev.x = x + 0.5;
  me.pos.y = me.prev.y = y + 0.5;
  me.z = me.prevZ = T.ground(x + 0.5, y + 0.5);
  me.vel.x = me.vel.y = me.vz = 0;
};
if (cold && hot) {
  const { x, y } = cold;
  // Ride the drifting air until a storm stands over the cold spot.
  for (let k = 0; k < 400 && rainAt(CONTENT.sky, w, x, y) < 0.4; k++) w.drift = { x: k * 700, y: k * 300 };
  const fall = rainAt(CONTENT.sky, w, x, y);
  check('a storm hangs over the cold spot and what falls there is snow', fall >= 0.4 && snowShare(airChill(T.heat(x, y), 0)) > 0.9, `fall ${fall.toFixed(2)}`);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) T.setKind(x + i, y + j, tileCode('grass') as 0);
  // A flat stone roof 4 m up just east of you.
  const rz = Math.floor(T.ground(x + 6.5, y + 0.5)) + 4;
  for (let j = -1; j <= 1; j++) for (let i = 5; i <= 7; i++) sim.state.volume.set(x + i, y + j, rz, shapeByte(shapeId('cube'), 0), tileCode('flagstone'));
  stand(x, y);
  // The cold land's own spring snow, cleared away first.
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) ctx.matter.set('snow', x + i, y + j, GROUND_Z, 0);
  const step0 = footing(ctx, me).step;
  run(sim, 20 * 40);
  const here = ctx.matter.get('snow', x, y, GROUND_Z);
  check('snow settles on the open ground round you while it snows', here >= (CONTENT.matterStates.snow.lies?.from ?? 0), `snow ${here}`);
  const roof = ctx.matter.get('snow', x + 6, y, rz);
  const under = ctx.matter.get('snow', x + 6, y, GROUND_Z);
  check('snow settles on a roof (a 3D cell) but not on the ground under it', roof > 60 && under === 0, `roof ${roof}, under ${under}`);
  check('deep snow is the ground underfoot: snow, not grass', groundTile(T, x, y) === tileCode('snow'));
  const step1 = footing(ctx, me).step;
  check('settled snow slows your feet', step1 < step0 * 0.85, `${step0.toFixed(2)} -> ${step1.toFixed(2)}`);
  me.pos.x = me.prev.x = x + 6.5;
  me.z = me.prevZ = rz + 1;
  check('snow on a roof slows your feet there too', footing(ctx, me).step < 0.85, `${footing(ctx, me).step.toFixed(2)}`);
  stand(x, y);
  const wet0 = ctx.matter.get('wet', x + 1, y, GROUND_Z) + ctx.matter.get('frost', x + 1, y, GROUND_Z);
  warm(ctx, x + 1, y, GROUND_Z, 120);
  const s1 = ctx.matter.get('snow', x + 1, y, GROUND_Z);
  const wet1 = ctx.matter.get('wet', x + 1, y, GROUND_Z);
  check("a fire's heat melts snow into wet ground", s1 < 20 && wet1 > wet0, `snow ${s1}, wet ${wet0} -> ${wet1}`);

  // On through the storm: what lies far behind is let go, on the ground and on a roof, so a long walk in snow costs no more than a short one.
  const roofFar = ctx.matter.get('snow', x + 6, y, rz);
  const kept: number[] = [];
  for (let d = 1; d <= 1600; d++) {
    if (d % 50 === 1) for (let k = 0; k < 400 && rainAt(CONTENT.sky, w, x + d, y) < 0.4; k++) w.drift = { x: k * 700, y: k * 300 };
    stand(x + d, y);
    run(sim, 1);
    if (d % 400 === 0) kept.push(sim.state.damp.size);
  }
  check('snow far behind you is let go: a long walk through it keeps no more than a short one', Math.max(...kept) > 500 && ctx.matter.damp().map(unpackSpot).every((p) => Math.abs(p.x - me.pos.x) < 200 || ctx.matter.get('blood', p.x, p.y, p.z) > 0), kept.join(', '));
  check('on a roof far behind too', roofFar > 0 && ctx.matter.get('snow', x + 6, y, rz) === ctx.matter.seasonLies(x + 6, y, rz), `${roofFar} -> ${ctx.matter.get('snow', x + 6, y, rz)}`);

  // Carried to warm land, snow lying there melts away into wet.
  w.hold = 0;
  stand(hot.x, hot.y);
  run(sim, 2);
  ctx.matter.set('snow', hot.x, hot.y, GROUND_Z, 200);
  run(sim, 20 * 30);
  const left = ctx.matter.get('snow', hot.x, hot.y, GROUND_Z);
  const melt = ctx.matter.get('wet', hot.x, hot.y, GROUND_Z);
  check('in warm air lying snow melts into wet', left < 200 && melt > 0, `snow 200 -> ${left}, wet ${melt}`);
}
if (failures()) throw new Error(`${failures()} snow check(s) failed`);
console.log('all snow checks passed');
