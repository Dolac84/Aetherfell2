// Falls and ropes: landing hurts by the body's own row (a share of full health past a safe speed), on the ground and on a 3D floor; a rope let down a drop is climbed and taken back; a fallen traveller wakes at their home
import { CUBE, STONE, check, failures, run, world } from './matterKit';
import { arena } from './smokeKit';
import { CONTENT } from '../src/content';
import type { Entity } from '../src/types';
import { addItem, bagOf, countItem } from '../src/types';

const drop = (sim: ReturnType<typeof world>['sim'], me: Entity, floor: number, h: number): number => {
  me.hp = me.maxHp;
  me.z = me.prevZ = floor + h;
  me.vz = 0;
  for (let t = 0; t < 120 && me.z > floor + 0.05; t++) run(sim, 1);
  run(sim, 2);
  return 1 - Math.max(0, me.hp) / me.maxHp;
};

for (const raised of [false, true]) {
  const where = raised ? ' onto a 3D floor' : ' onto the ground';
  const { sim, me } = world();
  arena(sim, me);
  const g = sim.tiles.ground(me.pos.x, me.pos.y);
  let floor = g;
  if (raised) {
    floor = Math.floor(g) + 3;
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, floor - 1, CUBE, STONE);
  }
  const low = drop(sim, me, floor, 2);
  const mid = drop(sim, me, floor, 12);
  const high = drop(sim, me, floor, 45);
  check(`a short drop does no harm${where}`, low === 0, low.toFixed(2));
  check(`a long fall hurts by a share of full health${where}`, mid > 0.15 && mid < 0.9, mid.toFixed(2));
  check(`a great fall without a glider is deadly${where}`, high >= 1 || (me.player?.downed ?? 0) > 0, high.toFixed(2));
}
check('every body row has its own fall rule', Object.values(CONTENT.motions).every((m) => m.fall.safe > 0 && m.fall.share > 0));

for (const below3d of [false, true]) {
  const where = below3d ? ' down to a 3D floor' : ' down to the ground';
  const { sim, me } = world();
  arena(sim, me);
  const x0 = Math.floor(me.pos.x);
  const y0 = Math.floor(me.pos.y);
  const g = Math.floor(sim.tiles.ground(me.pos.x, me.pos.y));
  const base = below3d ? g + 2 : g;
  if (below3d) for (let j = -4; j <= 4; j++) for (let i = -4; i <= 10; i++) sim.state.volume.set(x0 + i, y0 + j, base - 1, CUBE, STONE);
  // A stone tower 9 m tall; you stand at its east edge looking east.
  const top = base + 9;
  for (let z = base; z < top; z++) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) sim.state.volume.set(x0 + i, y0 + j, z, CUBE, STONE);
  me.pos.x = me.prev.x = x0 + 2.6;
  me.pos.y = me.prev.y = y0 + 0.5;
  me.z = me.prevZ = top;
  addItem(bagOf(me), 'rope', 1);
  run(sim, 4, () => ({ yaw: 0 }));
  const stood = me.z;
  const foot = below3d ? base : sim.tiles.ground(x0 + 3.5, y0 + 0.5);
  run(sim, 1, () => ({ yaw: 0, useItem: 'rope' }));
  const rope = [...sim.state.entities.values()].find((e) => e.def === 'hungRope');
  check(`a rope is tied at the edge and let down${where}`, !!rope?.tether?.top && countItem(bagOf(me), 'rope') === 0 && Math.abs((rope?.z ?? 0) - foot) < 0.6 && Math.abs((rope?.tether?.top?.z ?? 0) - stood) < 0.6, `${rope?.z.toFixed(1)} -> ${rope?.tether?.top?.z.toFixed(1)}`);
  if (!rope) continue;
  me.pos.x = me.prev.x = rope.pos.x + 0.3;
  me.pos.y = me.prev.y = rope.pos.y;
  me.z = me.prevZ = base;
  let peak = me.z;
  for (let t = 0; t < 120; t++) {
    run(sim, 1, () => ({ yaw: Math.PI, forward: 1, pitch: 0.2 }));
    peak = Math.max(peak, me.z);
  }
  check(`a rope can be climbed${where}`, peak > base + 5, `up to ${(peak - base).toFixed(1)} m`);
  me.pos.x = me.prev.x = rope.pos.x + 0.4;
  me.pos.y = me.prev.y = rope.pos.y;
  me.z = me.prevZ = base;
  run(sim, 2);
  run(sim, 1, () => ({ yaw: Math.PI, pitch: -0.6, pickUp: rope.id }));
  check(`the rope is taken back from its foot${where}`, countItem(bagOf(me), 'rope') === 1 && !sim.state.entities.has(rope.id));
}

{
  // A traveller who falls far from anywhere comes to at the home they made.
  const { sim, me } = world();
  arena(sim, me);
  const s = sim.state;
  const home = { x: me.pos.x + 30, y: me.pos.y + 5 };
  (s.homes ??= []).push({ realm: s.realm, ...home, z: sim.tiles.ground(home.x, home.y), radius: 6, owners: ['local'], guarded: false });
  me.hp = 1;
  s.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'damage', amount: 50, kind: 'blunt' }], source: null, from: null });
  run(sim, 1);
  for (let i = 0; i < 20 * 40 && (me.player?.downed ?? 0) > 0; i++) run(sim, 1);
  const d = Math.hypot(me.pos.x - home.x, me.pos.y - home.y);
  check('a fallen traveller wakes at their own home', (me.player?.downed ?? 1) === 0 && d < 2, `${d.toFixed(1)} m from home`);
}

console.log(failures() === 0 ? 'climbSmoke: all passed' : `climbSmoke: ${failures()} failed`);
