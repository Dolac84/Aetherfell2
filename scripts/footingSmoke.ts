// Feet on the ground: snow, mud and wading slow you, ice keeps you sliding (on the ground and on a 3D floor), and crouching makes you lower, slower and harder to see.
import { check, failures, run, spawner, world } from './smokeKit';
import { CONTENT, bodyHeight, bodyPace } from '../src/content';
import { footing } from '../src/sim/footing';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { sense } from '../src/sim/ai/senses';
import { shapeByte } from '../src/types';
import type { Creature, SimContext } from '../src/types';

const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
sim.state.weather.day = 7; // summer: no snow lies
sim.state.weather.hold = 0;
sim.state.weather.nextShift = 99999;
const X = 18000;
const Y = 18000;
/** Lays `tile` under a 12 m run eastward from (x, y) and stands you at its start. */
function lane(x: number, y: number, tile: string): void {
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 13; i++) sim.tiles.setKind(x + i, y + j, tileCode(tile) as 0);
  me.pos.x = me.prev.x = x + 0.5;
  me.pos.y = me.prev.y = y + 0.5;
  me.z = me.prevZ = sim.tiles.ground(x + 0.5, y + 0.5);
  me.vel.x = me.vel.y = me.vz = 0;
  run(sim, 4);
}
/** Metres walked east in `ticks` (crouching or not). */
function walk(ticks: number, crouch = false): number {
  const x0 = me.pos.x;
  run(sim, ticks, { forward: 1, crouch });
  return me.pos.x - x0;
}
/** Metres slid on after letting the keys go at full walk. */
function coast(): number {
  run(sim, 20, { forward: 1 });
  const x0 = me.pos.x;
  run(sim, 30);
  return me.pos.x - x0;
}

lane(X, Y, 'flagstone');
const stone = walk(20);
lane(X, Y + 4, 'snow');
const snow = walk(20);
check('deep snow slows your feet', snow < stone * 0.85, `stone ${stone.toFixed(2)} m, snow ${snow.toFixed(2)} m`);
lane(X, Y + 8, 'road');
for (let i = -1; i <= 13; i++) ctx.matter.set('wet', X + i, Y + 8, -2048, 255);
const mud = walk(20);
check('soaked earth is mud and drags at the feet', mud < stone * 0.85, `mud ${mud.toFixed(2)} m`);
lane(X, Y + 12, 'flagstone');
const stop = coast();
lane(X, Y + 16, 'ice');
const slide = coast();
check('on ice you slide on after letting go; on stone you stop', slide > 1 && stop < 0.3, `ice ${slide.toFixed(2)} m, stone ${stop.toFixed(2)} m`);
lane(X, Y + 20, 'flagstone');
for (let i = -1; i <= 13; i++) ctx.matter.set('frost', X + i, Y + 20, -2048, 255);
const frosty = coast();
check('a rime of frost on stone barely lets you slide (only ice really does)', frosty < 0.5, `frost ${frosty.toFixed(2)} m`);

// Any brain walks by the same pace rule: a wolf on the snow lane is slowed as you are.
{
  const w = spawner(sim).spawn('wolf', X + 6.5, Y + 4.5) as Creature;
  run(sim, 3);
  const onSnow = bodyPace(CONTENT, w, { held: null, swimming: false, ground: footing(ctx, w).step });
  w.pos.x = w.prev.x = X + 6.5;
  w.pos.y = w.prev.y = Y + 12.5;
  w.z = w.prevZ = sim.tiles.ground(w.pos.x, w.pos.y);
  const onStone = bodyPace(CONTENT, w, { held: null, swimming: false, ground: footing(ctx, w).step });
  check('a creature on deep snow is slowed by the same rule', onSnow < onStone * 0.85, `snow ${onSnow.toFixed(2)}, stone ${onStone.toFixed(2)}`);
  sim.state.entities.delete(w.id);
}
// A 3D floor of ice (a frozen deck): the same rule underfoot.
const fz = Math.floor(sim.tiles.ground(X, Y + 22)) + 3;
for (let j = -1; j <= 1; j++) for (let i = -1; i <= 14; i++) sim.state.volume.set(X + i, Y + 22 + j, fz, shapeByte(shapeId('cube'), 0), tileCode('ice'));
me.pos.x = me.prev.x = X + 0.5;
me.pos.y = me.prev.y = Y + 22.5;
me.z = me.prevZ = fz + 1;
me.vel.x = me.vel.y = me.vz = 0;
run(sim, 4);
const deck = coast();
check('on an ice floor of the 3D layer you slide too', deck > 1, `${deck.toFixed(2)} m, z ${me.z.toFixed(1)} on ${fz + 1}`);

// Crouching: lower and slower.
lane(X, Y + 28, 'flagstone');
const low = walk(20, true);
const a = me.actor;
check('crouching lowers the body', !!a?.crouch && bodyHeight(CONTENT, sim.state.tick, me) < 1.3, `height ${bodyHeight(CONTENT, sim.state.tick, me).toFixed(2)}`);
check('crouching is slower than walking', low < stone * 0.6, `${low.toFixed(2)} m`);
// Under a beam lower than you stand you can't get up; once clear you rise again.
let spot: { x: number; gz: number; bz: number } | null = null;
for (let i = 0; i < 30 && !spot; i++) {
  const gz = sim.tiles.ground(X + 20.5 + i, Y + 28.5);
  const bz = Math.ceil(gz + 1.2);
  if (bz - gz < 1.6) spot = { x: X + 20 + i, gz, bz };
}
check('a spot for a low beam is near (else this proves nothing)', !!spot);
if (spot && a) {
  sim.state.volume.set(spot.x, Y + 28, spot.bz, shapeByte(shapeId('cube'), 0), tileCode('flagstone'));
  me.pos.x = me.prev.x = spot.x + 0.5;
  me.pos.y = me.prev.y = Y + 28.5;
  me.z = me.prevZ = spot.gz;
  a.crouch = true;
  run(sim, 4);
  check('a beam overhead keeps you crouched', !!a.crouch, `beam ${(spot.bz - spot.gz).toFixed(2)} m up`);
  me.pos.x = me.prev.x = spot.x + 6.5;
  run(sim, 2);
  check('clear of it you stand up again', !a.crouch);
}
// A wolf makes out a traveller standing farther off than one crouching (both on a flat stone walk above the land).
let top = -Infinity;
for (let i = -1; i <= 14; i++) top = Math.max(top, sim.tiles.ground(X + i + 0.5, Y + 40.5));
const wz = Math.ceil(top) + 2;
for (let j = -1; j <= 1; j++) for (let i = -1; i <= 14; i++) sim.state.volume.set(X + i, Y + 40 + j, wz, shapeByte(shapeId('cube'), 0), tileCode('flagstone'));
const wolf = spawner(sim).spawn('wolf', X + 0.5, Y + 40.5, { z: wz + 1, prevZ: wz + 1 }) as Creature;
const brain = CONTENT.brains[CONTENT.things[wolf.def]?.brain ?? ''];
if (brain && a) {
  me.pos.x = me.prev.x = X + 0.5 + Math.min(13, brain.senses.sight * 0.65);
  me.pos.y = me.prev.y = Y + 40.5;
  me.z = me.prevZ = wz + 1;
  delete a.crouch;
  run(sim, 1);
  const seenStanding = sense(ctx, wolf, brain, false).seen.some((s) => s.e === me);
  a.crouch = true;
  // (A fresh look: eyes that just saw you standing keep track of you crouched too.)
  delete wolf.ai.aware;
  wolf.ai.target = null;
  const seenLow = sense(ctx, wolf, brain, false).seen.some((s) => s.e === me);
  check('crouching, you are seen from less far off', seenStanding && !seenLow, `standing ${seenStanding}, crouched ${seenLow}, ${Math.hypot(me.pos.x - wolf.pos.x, me.pos.y - wolf.pos.y).toFixed(1)} m of ${brain.senses.sight}`);
}
if (failures()) throw new Error(`${failures()} footing check(s) failed`);
console.log('all footing checks passed');
