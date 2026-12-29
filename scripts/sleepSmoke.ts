// SLEEPING FOLK: people go to bed at night and sleep in it, see nothing while they do, are woken by noise, blows and talk, and a hired hand lies down when you do (ground and 3D floor)
import { CUBE, STONE, check, failures, flatten, run, world } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { sees } from '../src/sim/witness';
import { sleepersIn } from '../src/sim/rest';
import type { Entity, SimContext, SimEvent } from '../src/types';

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const s = sim.state;
  const X = Math.floor(me.pos.x);
  const Y = Math.floor(me.pos.y);
  flatten(sim, X, Y, 30, tileCode('grass'));
  for (const e of [...s.entities.values()]) if (!e.player && Math.hypot(e.pos.x - X, e.pos.y - Y) < 80) s.entities.delete(e.id);
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) s.volume.set(X + i, Y + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  run(sim, 40);
  s.weather.time = 0.9;
  const at = { z: me.z, prevZ: me.z };
  const { spawn } = spawner(sim);
  const person = (def: string, x: number, y: number, home: { x: number; y: number }, more: object = {}): Entity =>
    spawn(def, x, y, { ...at, npc: { name: 'Tess', role: 'farmer', home, haunts: {}, locationId: 999, questId: null, stock: [], ...more } });
  const steps = (n: number, until: () => boolean): SimEvent[] | null => {
    const all: SimEvent[] = [];
    for (let i = 0; i < n; i++) {
      all.push(...run(sim, 1));
      if (until()) return all;
    }
    return null;
  };

  const bed = spawn('bed', X + 7, Y, at);
  const home = { x: X + 6, y: Y };
  const one = person('villager', X + 3, Y + 4, home);
  const two = person('villager', X + 4, Y - 4, home);
  const three = person('villager', X + 5, Y + 5, home);
  const folk = [one, two, three];
  const down = (e: Entity): boolean => !!e.ai?.asleep;
  steps(900, () => folk.every(down));
  check(`at night they go home and lie down${where}`, folk.every(down), folk.map((e) => `${e.ai?.doing} ${e.pos.x.toFixed(1)},${e.pos.y.toFixed(1)}`).join(' / '));
  check(`two share the bed, a third has the floor${where}`, sleepersIn(ctx, bed).length === 2 && folk.filter((e) => e.ai?.asleep?.bed === null).length === 1);
  const abed = sleepersIn(ctx, bed)[0] ?? one;
  const other = sleepersIn(ctx, bed)[1] ?? two;
  run(sim, 4);
  check(`they lie on the bed, not beside or under it${where}`, Math.hypot(abed.pos.x - bed.pos.x, abed.pos.y - bed.pos.y) < 0.7 && abed.z > bed.z + 0.2, `${(abed.z - bed.z).toFixed(2)}`);
  const lie = CONTENT.things['bed']?.sleep?.lie;
  check(`on the mattress, not over it, head to its head end${where}`, !!lie && Math.abs(abed.z - bed.z - lie.up) < 0.01 && [abed, other].every((e) => Math.cos(e.angle - bed.angle) > 0.999), `${(abed.z - bed.z).toFixed(2)}, turned ${(abed.angle - bed.angle).toFixed(2)}`);
  check(`asleep they see no theft${where}`, !sees(ctx, abed, me.pos.x, me.pos.y, me.z + 1));
  check(`they sleep on in quiet${where}`, steps(200, () => !down(abed)) === null);

  s.queues.effects.push({ target: { kind: 'entity', id: abed.id }, effects: [{ type: 'damage', kind: 'blunt', amount: 3 }], source: me.id, from: null });
  let ev = steps(3, () => !down(abed));
  check(`a blow wakes them, with a start${where}`, !!ev?.some((e) => e.type === 'woken') && Math.hypot(abed.pos.x - bed.pos.x, abed.pos.y - bed.pos.y) > 0.4);
  check(`up, they see again${where}`, sees(ctx, abed, me.pos.x, me.pos.y, me.z + 1));
  s.entities.delete(abed.id);

  // A block smashed close by; then a word in the ear of the last one lying there.
  check(`and wakes who lies beside them${where}`, !down(other));
  if (other.ai) delete other.ai.roused;
  steps(600, () => down(other));
  const cz = Math.floor(me.z);
  s.volume.set(X + 9, Y + 3, cz, CUBE, tileCode('woodWall'));
  s.queues.effects.push({ target: { kind: 'cell', x: X + 9, y: Y + 3, z: cz }, effects: [{ type: 'damage', kind: 'blunt', amount: 999 }], source: me.id, from: null });
  ev = steps(3, () => !down(other));
  check(`something smashed close by wakes them, and they look to it${where}`, !!ev && !!other.ai?.heard);
  s.entities.delete(other.id);
  for (const f of folk) if (!down(f) && f.ai) delete f.ai.roused;
  const last = folk.find((e) => s.entities.has(e.id));
  if (last) {
    steps(600, () => down(last));
    check(`left be, the woken one goes back to bed${where}`, down(last) && last.ai?.asleep?.bed === bed.id, `${last.ai?.doing}`);
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: last.id });
    steps(3, () => !down(last));
    check(`spoken to, they get up to talk${where}`, !down(last));
  }
  for (const f of folk) s.entities.delete(f.id);

  // A hired hand beds down when you do, and is up when you are.
  s.weather.time = 0.5;
  const hand = person('guard', me.pos.x + 2, me.pos.y, { ...me.pos }, { role: 'guard', hired: { by: 'local', wage: 1, paid: s.weather.day, owed: 0 } });
  hand.faction = me.faction;
  // (Too worn out to sit up with the fire: campSmoke has the watch.)
  if (hand.actor) (hand.actor.sheet.needs ??= {})['rest'] = 0.95;
  run(sim, 20);
  run(sim, 1, () => ({ rest: true }));
  steps(200, () => down(hand));
  check(`you lie down and your hired hand does too${where}`, down(hand) && !!me.player?.rest, `${hand.ai?.doing}`);
  run(sim, 1, () => ({ forward: 1 }));
  steps(80, () => !down(hand));
  check(`you get up, they get up${where}`, !down(hand) && !me.player?.rest);
}
if (failures()) throw new Error(`${failures()} sleep check(s) failed`);
console.log('sleep smoke ok');
