// Headless checks: creatures mend (drink a healing draught from the bag, or rest out of sight, never beside the foe that just hurt it), take cover behind walls and big things, and lure a foe over a trap; on the ground and on a 3D floor
import type { Entity } from '../src/types';
import { shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { CONTENT, thingDef } from '../src/content';
import { check, failures, run, spawner, world } from './smokeKit';
import { sense } from '../src/sim/ai/senses';
import { attempt } from '../src/sim/ai/behaviours';
import type { Creature, SimContext } from '../src/types';

const CUBE = shapeByte(shapeId('cube'), 0);
const STONE = tileCode('stoneWall');

for (const raised of [false, true]) {
  const where = raised ? 'on a 3D floor' : 'on the ground';
  const { sim, me } = world();
  const X = Math.floor(me.pos.x);
  const Y = Math.floor(me.pos.y);
  let z = me.z;
  if (raised) {
    let top = me.z;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 50; i++) top = Math.max(top, sim.tiles.ground(X + i + 0.5, Y + j + 0.5));
    const z0 = Math.floor(top) + 2;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 50; i++) sim.state.volume.set(X + i, Y + j, z0, CUBE, STONE);
    z = z0 + 1;
    me.z = me.prevZ = z;
  }
  me.hp = me.maxHp = 1e7;
  const make = (thing: string, x: number, y: number): Entity => spawner(sim).spawn(thing, me.pos.x + x, me.pos.y + y, { z: raised ? z : sim.tiles.ground(me.pos.x + x, me.pos.y + y), prevZ: raised ? z : sim.tiles.ground(me.pos.x + x, me.pos.y + y) });
  const clear = (): void => {
    for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
  };
  const eye = (e: Entity): number => e.z + thingDef(CONTENT, e.def).body.height * 0.85;
  const bag = (e: Entity): NonNullable<Entity['actor']> => {
    if (!e.actor) throw new Error('no actor');
    return e.actor;
  };
  const seesMe = (e: Entity): boolean => sim.matter.clearLine(me.pos.x, me.pos.y, eye(me), e.pos.x, e.pos.y, eye(e));

  // Hurt, with a healing draught in its bag: it drinks it.
  clear();
  const r = make('raider', 35, 0);
  bag(r).inventory = [{ id: 'healingDraught', count: 1 }];
  r.hp = r.maxHp * 0.3;
  run(sim, 200);
  check(`a hurt raider drinks its healing draught (${where})`, !bag(r).inventory.length && r.hp > r.maxHp * 0.45, `${r.hp.toFixed(0)} of ${r.maxHp}`);

  // Hurt, nothing to drink, no foe in sight: it rests and gets better.
  clear();
  const w = make('wolf', 35, 0);
  w.hp = w.maxHp * 0.3;
  run(sim, 200);
  check(`a hurt wolf out of sight rests and heals (${where})`, w.hp > w.maxHp * 0.4, `${w.hp.toFixed(1)} of ${w.maxHp}`);

  // But not with the foe that just hurt it close by, however a post hides it: that is only standing still to be bitten.
  clear();
  const v = make('villager', 35, 0);
  const foe = make('wolf', 37.5, 0);
  for (let k = 0; k < 3; k++) sim.state.volume.set(X + 36, Y, Math.floor(raised ? z : sim.tiles.ground(X + 36.5, Y + 0.5)) + k, CUBE, STONE);
  // (Only these two: no stray beast wandering in.)
  for (const e of [...sim.state.entities.values()]) if (!e.player && e !== v && e !== foe) sim.state.entities.delete(e.id);
  if (v.actor && v.ai && foe.ai) {
    v.actor.inventory = [];
    v.hp = v.maxHp * 0.3;
    v.actor.lastAttacker = foe.id;
    foe.ai.think = 1e9;
    v.ai.think = 1e9;
    // (One step, so the world's lookup of who is where forgets the creatures just cleared away.)
    run(sim, 1);
    v.actor.lastAttacker = foe.id;
    const brain = CONTENT.brains[thingDef(CONTENT, v.def).brain ?? ''];
    const way = brain?.behaviours.find((b) => b.do === 'mend');
    const ctx = (sim as unknown as { ctx: SimContext }).ctx;
    const rests = !!brain && !!way && attempt(sense(ctx, v as Creature, brain, false), way);
    check(`a hurt villager does not stop to rest beside the wolf that bit it, hidden by a post (${where})`, !!way && !rests);
  }
  for (let k = 0; k < 3; k++) sim.state.volume.set(X + 36, Y, Math.floor(raised ? z : sim.tiles.ground(X + 36.5, Y + 0.5)) + k, 0, 0);

  // A wall of 3D cells nearby: a hurt raider, and a hexer between spells, get out of sight behind it.
  const wall = (on: boolean): void => {
    for (let j = -3; j <= 3; j++) for (let k = 0; k < 4; k++) sim.state.volume.set(X + 13, Y + j, Math.floor(raised ? z : sim.tiles.ground(X + 13.5, Y + j + 0.5)) + k, on ? CUBE : 0, on ? STONE : 0);
  };
  wall(true);
  for (const who of ['raider', 'hexer']) {
    clear();
    const e = make(who, 10, 0);
    e.angle = Math.PI; // facing the traveller: it sees what is ahead of it
    // (One step first, so the world's lookup of who is where has it: its first look then finds you.)
    const at = { x: e.pos.x, y: e.pos.y };
    if (e.ai) Object.assign(e.ai, { think: 1e9, mode: 'idle', goal: null });
    run(sim, 1);
    e.pos = { ...at };
    e.prev = { ...at };
    e.angle = Math.PI;
    if (e.ai) Object.assign(e.ai, { think: 0, mode: 'idle', goal: null, yaw: Math.PI });
    bag(e).inventory = [];
    if (who === 'raider') e.hp = e.maxHp * 0.3;
    else bag(e).castCooldown = 1e6;
    // Its rolled likes may put hunting over cover (a close call by design): this checks how it hides, not the roll.
    if (e.ai?.likes) e.ai.likes.retreat = 0;
    if (e.ai?.likes) e.ai.likes.cover = Math.max(e.ai.likes.cover ?? 0, (e.ai.likes.hunt ?? 0) + 0.5);
    let hid = 0;
    for (let t = 0; t < 200; t++) {
      run(sim, 1);
      if (!e.dead && !seesMe(e) && Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 16) hid++;
    }
    check(`a ${who === 'raider' ? 'hurt raider' : 'hexer between spells'} takes cover behind a wall (${where})`, hid > 60, `${hid} of 200 ticks hidden`);
  }
  wall(false);

  // A big solid thing (a sarcophagus) counts as cover too.
  clear();
  const box = make('sarcophagus', 9, 0);
  const h = make('raider', 7, 1.5);
  h.angle = Math.PI;
  bag(h).inventory = [];
  if (h.ai?.likes) h.ai.likes.retreat = 0;
  h.hp = h.maxHp * 0.3;
  let behind = 0;
  for (let t = 0; t < 200; t++) {
    run(sim, 1);
    const bx = box.pos.x - me.pos.x;
    const by = box.pos.y - me.pos.y;
    const l = Math.hypot(bx, by);
    const along = ((h.pos.x - box.pos.x) * bx + (h.pos.y - box.pos.y) * by) / l;
    const across = Math.abs(((h.pos.x - box.pos.x) * -by + (h.pos.y - box.pos.y) * bx) / l);
    if (along > 0.3 && across < 0.7) behind++;
  }
  check(`a hurt raider crouches behind a sarcophagus (${where})`, behind > 60, `${behind} of 200 ticks`);

  // A fire plate between: a raider goes round it and waits beyond, so the way to it runs over the plate.
  let lured = 0;
  for (let i = 0; i < 4; i++) {
    clear();
    const trap = make('fireTrap', 5, 1.5);
    const e = make('raider', 8, -1);
    bag(e).inventory = [];
    let waited = 0;
    for (let t = 0; t < 300; t++) {
      run(sim, 1);
      const tx = trap.pos.x - me.pos.x;
      const ty = trap.pos.y - me.pos.y;
      const beyond = ((e.pos.x - trap.pos.x) * tx + (e.pos.y - trap.pos.y) * ty) / Math.hypot(tx, ty);
      if (beyond > 2.4 && e.ai?.doing === 'lure') waited++;
    }
    if (waited > 40 && trap.cooldown === 0 && !e.dead) lured++;
  }
  check(`a raider lures its foe over a fire plate (${where})`, lured >= 2, `${lured} of 4`);
}
if (failures()) throw new Error(`${failures()} wiles check(s) failed`);
