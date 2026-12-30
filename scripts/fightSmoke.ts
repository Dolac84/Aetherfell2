// Headless checks: fights last (several charged blows, limbs go before death) and creatures fight with tactics: keep spacing, circle, strike and step back, guard or back off from a wound-up blow, fan out round a foe, give ground when hurt, run down a foe that runs; on the ground and on a 3D floor
import type { Entity } from '../src/types';
import { shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { check, failures, run, spawner, world } from './smokeKit';

const bearing = (e: Entity, me: Entity): number => Math.atan2(e.pos.y - me.pos.y, e.pos.x - me.pos.x);
const turn = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));

for (const raised of [false, true]) {
  const where = raised ? 'on a 3D floor' : 'on the ground';
  const { sim, me } = world();
  let z = me.z;
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 70; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    z = z0 + 1;
    me.z = me.prevZ = z;
  }
  me.hp = me.maxHp = 1e7;
  // Tactics checks compare fighters, so each holds the same plain axe: a rolled weapon's make changes its reach and so its spacing.
  const make = (thing: string, x: number, y: number): Entity => {
    const e = spawner(sim).spawn(thing, me.pos.x + x, me.pos.y + y, { z, prevZ: z });
    if (e.actor?.weapon) e.actor.weapon = 'gear:axe:iron:common';
    return e;
  };
  const clear = (): void => {
    for (const e of [...sim.state.entities.values()]) if (!e.player) sim.state.entities.delete(e.id);
  };

  // Fight length: charged axe blows (about what a traveller lands) on an armed, armoured raider.
  let blows = 0;
  let maimed = 0;
  const fights = 30;
  for (let i = 0; i < fights; i++) {
    const e = make('raider', 40 + (i % 10) * 2, -10 + Math.floor(i / 10) * 3);
    if (e.ai) e.ai.think = 1e9;
    let k = 0;
    for (; k < 60 && !e.dead; k++) {
      sim.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount: 26, kind: 'cut' }], source: null, from: { x: e.pos.x - 1, y: e.pos.y }, full: 1 });
      sim.step();
    }
    blows += k;
    if (e.severed) maimed++;
  }
  check(`a raider takes several charged blows to bring down (${where})`, blows / fights >= 4, `${(blows / fights).toFixed(1)} on average`);
  check(`most raiders lose a limb before they die (${where})`, maimed >= fights * 0.6, `${maimed} of ${fights}`);
  clear();

  // A raider sizes you up: keeps just out of reach much of the time, circles, and still strikes now and then.
  const r = make('raider', 6, 0);
  let spar = 0;
  let swung = 0;
  let moved = 0;
  let last = bearing(r, me);
  for (let t = 0; t < 300; t++) {
    run(sim, 1);
    if (r.ai?.mode === 'spar') spar++;
    if (r.actor?.swing) swung++;
    const b = bearing(r, me);
    moved += Math.abs(turn(b, last));
    last = b;
  }
  check(`a raider spends time circling instead of only running in (${where})`, spar > 60, `${spar} of 300 ticks`);
  check(`it circles round its foe (${where})`, moved > 1.2, `${moved.toFixed(2)} rad`);
  check(`it still steps in and strikes (${where})`, swung > 0);

  // Winding up a heavy blow at it: it guards or backs out of reach.
  let answered = 0;
  for (let i = 0; i < 6; i++) {
    clear();
    const g = make('raider', 2.2, 0);
    run(sim, 10);
    let ok = false;
    const d0 = Math.hypot(g.pos.x - me.pos.x, g.pos.y - me.pos.y);
    for (let t = 0; t < 16; t++) {
      run(sim, 1, { attack: true, yaw: Math.atan2(g.pos.y - me.pos.y, g.pos.x - me.pos.x) });
      if (g.actor?.guard || (g.ai?.mode === 'spar' && Math.hypot(g.pos.x - me.pos.x, g.pos.y - me.pos.y) > d0 + 0.3)) ok = true;
    }
    run(sim, 10);
    if (ok) answered++;
  }
  check(`a wound-up blow makes it guard or back off (${where})`, answered >= 3, `${answered} of 6`);

  // A pack fans out round its foe instead of queueing up in front.
  clear();
  const pack = [make('wolf', 7, -0.5), make('wolf', 7, 0), make('wolf', 7, 0.5)];
  for (const w of pack) if (w.actor) w.actor.lastAttacker = me.id;
  // The foe stands its ground (bites through cloth stagger and shove it; a foe sliding away is a chase, not a ring).
  const stand = { x: me.pos.x, y: me.pos.y };
  const pin = (): void => {
    me.pos.x = me.prev.x = stand.x;
    me.pos.y = me.prev.y = stand.y;
    me.kb = undefined;
  };
  for (let t = 0; t < 60; t++) {
    run(sim, 1);
    pin();
  }
  let spread = 0;
  for (let t = 0; t < 80; t++) {
    run(sim, 1);
    pin();
    const bs = pack.filter((w) => !w.dead).map((w) => bearing(w, me));
    let most = 0;
    for (const a of bs) for (const b of bs) most = Math.max(most, Math.abs(turn(a, b)));
    spread += most / 80;
  }
  check(`a pack spreads round its foe (${where})`, spread > 1, `${spread.toFixed(2)} rad apart on average`);

  // Badly hurt (but not yet running), it keeps further off than a fresh one.
  const far = (hurt: boolean): number => {
    clear();
    const e = make('raider', 5, 0);
    e.angle = Math.PI; // facing the traveller, and looking about at once: it sees what is ahead of it
    // (One step first, so the world's lookup of who is where has it: its first look then finds you.)
    const at = { x: e.pos.x, y: e.pos.y };
    if (e.ai) Object.assign(e.ai, { think: 1e9, mode: 'idle', goal: null });
    run(sim, 1);
    e.pos = { ...at };
    e.prev = { ...at };
    e.angle = Math.PI;
    if (e.ai) Object.assign(e.ai, { think: 0, mode: 'idle', goal: null, yaw: Math.PI });
    // (Hurt enough to fight warily, not yet to hide or reach for a draught.)
    if (e.actor) e.actor.inventory = [];
    if (hurt) e.hp = e.maxHp * 0.37;
    let sum = 0;
    for (let t = 0; t < 200; t++) {
      run(sim, 1);
      sum += Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y);
    }
    return sum / 200;
  };
  // (A few goes each: one bout can circle close or wide by chance.)
  const goes = (hurt: boolean): number => (far(hurt) + far(hurt) + far(hurt)) / 3;
  const fresh = goes(false);
  const hurt = goes(true);
  check(`a hurt fighter gives ground (${where})`, hurt > fresh, `${hurt.toFixed(2)} m vs ${fresh.toFixed(2)} m`);

  // A foe that runs off is run down: the hunter keeps its full pace while the gap grows, instead of easing in behind it.
  {
    clear();
    // (Run it along the flattest way out, a floor laid under it when raised: a hill would only show which legs climb better.)
    const ox = Math.floor(me.pos.x);
    const oy = Math.floor(me.pos.y);
    const rise = ([dx, dy]: number[]): number => {
      let most = 0;
      for (let k = 5; k <= 55; k += 5) most = Math.max(most, Math.abs(sim.tiles.ground(ox + dx * k, oy + dy * k) - sim.tiles.ground(ox, oy)));
      return most;
    };
    const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]].sort((a, b) => rise(a) - rise(b))[0];
    if (raised) for (let k = -2; k <= 60; k++) for (let w = -3; w <= 3; w++) sim.state.volume.set(ox + dx * k + dy * w, oy + dy * k + dx * w, z - 1, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    // (A wolf is quicker on its feet than a running villager.)
    const prey = make('villager', 8 * dx, 8 * dy);
    const hunter = make('wolf', 4 * dx, 4 * dy);
    const pa = prey.ai;
    const ha = hunter.ai;
    // (The tester keeps out of it: unseen, so the wolf has only the villager to go for.)
    const pl = me.player;
    if (pa && ha && pl) {
      // (Winded already: a sprint buys seconds, no more.)
      if (prey.actor) prey.actor.sheet.stamina = 0;
      pl.cheats = { ...pl.cheats, unseen: true };
      let gap = Infinity;
      for (let t = 0; t < 200; t++) {
        Object.assign(pa, { mode: 'flee', goal: { x: prey.pos.x + 20 * dx, y: prey.pos.y + 20 * dy }, think: 1e6, target: null });
        run(sim, 1);
        if (t > 60) gap = Math.min(gap, Math.hypot(prey.pos.x - hunter.pos.x, prey.pos.y - hunter.pos.y));
      }
      check(`a hunter runs down a foe that runs from it (${where})`, gap < 3.5, `came within ${gap.toFixed(1)} m`);
      pl.cheats = { ...pl.cheats, unseen: false };
    }
  }
}
if (failures()) throw new Error(`${failures()} fight check(s) failed`);
