// SURFACE FOG: bodies moving on the ground, swings and spell blasts stir it (data rows), a body on a 3D floor above it does not.
import { Simulation, createState } from '../src/sim';
import { tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import { shapeByte } from '../src/types';
import type { Entity } from '../src/types';
import { CONTENT } from '../src/content';
import { Wakes } from '../src/render/vfx/wakes';
import { SeaSurface } from '../src/render/vfx/seaSurface';
import { FogStirs } from '../src/render/vfx/fogStirs';
import { Ripples } from '../src/render/gpu/gpuWater';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

const sim = new Simulation(createState(1));
sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
sim.step();
const id = sim.state.players['local'];
const me: Entity | undefined = id !== undefined ? sim.state.entities.get(id) : undefined;
if (!me) throw new Error('no player');
for (const e of [...sim.state.entities.values()]) if (e.id !== me.id) sim.state.entities.delete(e.id);
const wakes = new Wakes();
const stirs = new FogStirs();
const ripples = new Ripples();
// Walks the body 2 m/s east over a few frames at height `up` over the ground, then gathers the stirs.
const walk = (up: number): void => {
  for (let i = 0; i < 8; i++) {
    me.prev.x = me.pos.x;
    me.pos.x += 0.1;
    me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y) + up;
    wakes.collect(sim.state, sim.tiles, me.pos.x, me.pos.y, () => 1, 0.05, i * 0.05, ripples, { one: () => undefined }, new SeaSurface(ripples.swell));
  }
  stirs.collect(wakes.bodies, sim.tiles, { x: 0, y: 0 }, 100);
};
walk(0);
check('a body walking on the ground stirs the fog along its way', stirs.count === 1 && (stirs.data[4] ?? 0) > 1 && Math.abs(stirs.data[5] ?? 0) < 0.1, `${stirs.count} stirs, push ${stirs.data[4]?.toFixed(2)}`);
// A 3D floor 3 m up: the fog lies on the land under it, so a body walking up there leaves it be.
const gx = Math.floor(me.pos.x);
const gy = Math.floor(me.pos.y);
const fz = Math.floor(sim.tiles.ground(gx, gy)) + 3;
for (let i = -2; i <= 4; i++) for (let j = -2; j <= 2; j++) sim.state.volume.set(gx + i, gy + j, fz, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
walk(4);
check('a body walking on a 3D floor above the fog does not stir it', stirs.count === 0, `${stirs.count} stirs`);
me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
me.angle = Math.PI / 2;
stirs.onEvent({ type: 'swing', entity: me.id, dir: 'right', angle: 0, x: me.pos.x, y: me.pos.y, power: 1 }, sim.state, 100);
stirs.onEvent({ type: 'spellBurst', spell: 'x', x: me.pos.x + 5, y: me.pos.y, z: me.z }, sim.state, 100);
stirs.collect([], sim.tiles, null, 100.05);
const swing = CONTENT.surfaceFog.stirs.find((r) => r.from === 'swing');
const [sx0, sy0] = [(stirs.data[8] ?? 0) - me.pos.x, (stirs.data[9] ?? 0) - me.pos.y];
check('a level cut to the right starts on the swinger\'s left, out front, and pushes the fog rightwards', stirs.count === 2 && sx0 > 0.1 && sy0 > 0 && Math.abs(Math.hypot(sx0, sy0) - (swing?.ahead ?? 0)) < 0.01 && (stirs.data[12] ?? 0) < 0, `${stirs.count} stirs at ${sx0.toFixed(2)},${sy0.toFixed(2)}`);
const hard = Math.hypot(stirs.data[12] ?? 0, stirs.data[13] ?? 0);
stirs.onEvent({ type: 'swing', entity: me.id, dir: 'thrust', angle: -Math.PI / 2, x: me.pos.x, y: me.pos.y, power: 0 }, sim.state, 50);
stirs.collect([], sim.tiles, null, 50.05);
check('a thrust pushes straight ahead, and a light blow pushes less than a wound-up one', Math.abs((stirs.data[0] ?? 0) - me.pos.x) < 0.01 && (stirs.data[5] ?? 0) > 0 && Math.hypot(stirs.data[4] ?? 0, stirs.data[5] ?? 0) < hard);
stirs.onEvent({ type: 'swing', entity: me.id, dir: 'right', angle: 0, x: me.pos.x, y: me.pos.y, power: 1 }, sim.state, 100);
stirs.onEvent({ type: 'spellBurst', spell: 'x', x: me.pos.x + 5, y: me.pos.y, z: me.z }, sim.state, 100);
stirs.collect([], sim.tiles, null, 100.05);
check('a spell blast pushes the fog outward without burning it away', (stirs.data[6] ?? 0) > 0 && stirs.data[4] === 0 && stirs.data[3] === 0);
check('a swing also shoves fog aside, leaving a hollow', (stirs.data[14] ?? 0) > 0);
stirs.collect([], sim.tiles, { x: 3, y: 0 }, 103);
check('event stirs fade away; the wind pushes by its share', stirs.count === 0 && stirs.wind.x > 0 && stirs.wind.x < 3, `wind ${stirs.wind.x}`);
if (failed) throw new Error(`${failed} fog check(s) failed`);
console.log('all fog checks passed');
