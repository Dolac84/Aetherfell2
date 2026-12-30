// Headless checks: how a blow feels: a guest feels its own blows at once (the host's copy dropped), a body shoved into a wall slams, running into a blow hits harder, a blow from behind on one unaware hits harder; on the ground and on a 3D floor
import { Simulation, createState } from '../src/sim';
import { snapshotFor } from '../src/net/messages';
import { GuestView } from '../src/net/prediction';
import type { Entity, EntitySnapshot, InputSnapshot, SimEvent } from '../src/types';
import { emptyInput, shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { check, failures, spawner, world } from './smokeKit';

const cube = shapeByte(shapeId('cube'), 0);
const stone = tileCode('stoneWall');

/** A stone floor under the spot (raised) and the height to stand at. */
function floorAt(sim: Simulation, x: number, y: number, z: number, raised: boolean): number {
  if (!raised) return z;
  const z0 = Math.floor(z) + 2;
  for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) sim.state.volume.set(Math.floor(x) + i, Math.floor(y) + j, z0, cube, stone);
  return z0 + 1;
}

/** A dummy that stands still and lives through anything. */
function dummy(sim: Simulation, thing: string, x: number, y: number, z: number, angle: number): Entity {
  const e = spawner(sim).spawn(thing, x, y, { z, prevZ: z });
  e.angle = angle;
  e.hp = e.maxHp = 1e6;
  if (e.ai) e.ai.think = 1e9;
  return e;
}

let seq = 1000;
/** Your blows on `foe` over a few taps of the attack button (fresh each time), with `push` (m/s) carrying you at it. */
function blows(sim: Simulation, me: Entity, foe: Entity, push: number): number[] {
  const out: number[] = [];
  for (let n = 0; n < 5; n++) {
    me.pos.x = me.prev.x = foe.pos.x - 1.6;
    me.pos.y = me.prev.y = foe.pos.y;
    for (let t = 0; t < 24; t++) {
      if (push) {
        me.kb = { x: push, y: 0 };
        me.pos.x = me.prev.x = foe.pos.x - 1.6;
      }
      sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, 0), tilt: -0.45, attack: t === 0 } });
      for (const ev of sim.step()) if (ev.type === 'hit' && ev.source === me.id && ev.target === foe.id) out.push(ev.damage);
      foe.kb = undefined;
      foe.vel.x = foe.vel.y = 0;
      // (A dummy: the noise of the blows must not wake it to turn and fight back.)
      if (foe.ai) Object.assign(foe.ai, { think: 1e9, mode: 'idle', goal: null });
      for (const o of [...sim.state.entities.values()]) if (o !== foe && o.actor && !o.player && !o.npc) sim.state.entities.delete(o.id);
    }
  }
  return out;
}

for (const raised of [false, true]) {
  const where = raised ? 'on a 3D floor' : 'on the ground';

  // A body thrown into a wall slams into it: a thud and harm. A gentle shove into the same wall does nothing.
  {
    const { sim, me } = world();
    const z = floorAt(sim, me.pos.x, me.pos.y, me.z, raised);
    me.z = me.prevZ = z;
    const wx = Math.floor(me.pos.x) + 4;
    const at = (x: number): number => (raised ? z : sim.tiles.ground(x, me.pos.y));
    for (let j = -4; j <= 4; j++) for (let k = -1; k < 3; k++) sim.state.volume.set(wx, Math.floor(me.pos.y) + j, Math.floor(at(wx + 0.5)) + k, cube, stone);
    const slam = (speed: number): { harm: number; thud: boolean } => {
      const e = dummy(sim, 'raider', wx - 1.2, me.pos.y, at(wx - 1.2), Math.PI);
      const hp0 = e.hp;
      let thud = false;
      for (let t = 0; t < 12; t++) {
        if (t === 0) e.kb = { x: speed, y: 0 };
        sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(5000 + t) });
        for (const ev of sim.step()) if (ev.type === 'impact' && ev.entity === e.id) thud = true;
      }
      const harm = hp0 - e.hp;
      sim.state.entities.delete(e.id);
      return { harm, thud };
    };
    const hard = slam(11);
    const soft = slam(2);
    check(`a body thrown into a wall slams: a thud and harm (${where})`, hard.thud && hard.harm > 0, `harm ${hard.harm}, thud ${hard.thud}`);
    check(`a gentle shove into a wall does no harm (${where})`, !soft.thud && soft.harm === 0, `harm ${soft.harm}`);
  }

  // Charging into a blow (here carried at the foe) hits harder than standing still.
  {
    const { sim, me } = world();
    const z = floorAt(sim, me.pos.x, me.pos.y, me.z, raised);
    me.z = me.prevZ = z;
    const foe = dummy(sim, 'wolf', me.pos.x + 1.6, me.pos.y, z, Math.PI);
    if (foe.ai) foe.ai.target = me.id;
    // (The hardest of each: a tap may land on the legs or the body, and how many of each is down to the dice.)
    const still = Math.max(0, ...blows(sim, me, foe, 0));
    const rush = Math.max(0, ...blows(sim, me, foe, 6));
    check(`running into a blow hits harder (${where})`, still > 0 && rush > still * 1.15, `${still.toFixed(1)} standing, ${rush.toFixed(1)} charging`);
  }

  // A blow from behind on one that is not fighting you hits harder than on one that has you in its sights.
  {
    const { sim, me } = world();
    const z = floorAt(sim, me.pos.x, me.pos.y, me.z, raised);
    me.z = me.prevZ = z;
    const hurt = (aware: boolean): number => {
      const e = dummy(sim, 'wolf', me.pos.x + 1.2, me.pos.y, z, 0);
      if (e.ai) e.ai.target = aware ? me.id : null;
      let d = 0;
      sim.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount: 60, kind: 'cut' }], source: me.id, from: { x: me.pos.x, y: me.pos.y }, swing: 'right', angle: 0, scale: 1 });
      sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(7000 + (aware ? 1 : 0)) });
      for (const ev of sim.step()) if (ev.type === 'hit' && ev.target === e.id) d = ev.damage;
      sim.state.entities.delete(e.id);
      return d;
    };
    const known = hurt(true);
    const unaware = hurt(false);
    check(`a blow from behind on one unaware hits harder (${where})`, unaware > known * 1.3, `${unaware} unaware, ${known} aware`);
  }

  // A friend on a laggy line feels their own blow land at once, and the host's late copy of it is not shown again.
  {
    const host = new Simulation(createState(9191));
    host.enqueue({ type: 'join', playerId: 'local', name: 'Host' });
    host.step();
    host.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
    host.step();
    host.state.weather.nextShift = 1e9;
    const fid = host.state.players['friend'] ?? -1;
    const f = host.state.entities.get(fid);
    if (!f) throw new Error('no friend');
    const z = floorAt(host, f.pos.x, f.pos.y, f.z, raised);
    f.z = f.prevZ = z;
    const foe = dummy(host, 'wolf', f.pos.x + 1.4, f.pos.y, z, Math.PI);
    if (foe.ai) foe.ai.target = fid;
    for (let i = 0; i < 4; i++) {
      host.enqueue({ type: 'input', playerId: 'local', input: emptyInput(100 + i) });
      host.enqueue({ type: 'input', playerId: 'friend', input: emptyInput(i + 1, 0) });
      host.step();
    }
    const guest = Simulation.fromSave(host.save());
    if (!guest) throw new Error('no guest copy');
    const gid = guest.state.players['friend'] ?? -1;
    const view = new GuestView();
    const LAG = 4;
    const toHost: { at: number; input: InputSnapshot }[] = [];
    const toGuest: { at: number; snap?: EntitySnapshot; events?: SimEvent[] }[] = [];
    let felt = -1;
    let landed = -1;
    let twice = 0;
    let seq = 10;
    for (let t = 0; t < 40; t++) {
      const input: InputSnapshot = { ...emptyInput(++seq, 0), tilt: -0.45, attack: t === 2 };
      for (const ev of view.tick(guest, 'friend', input)) if (ev.type === 'hit' && ev.source === gid && felt < 0) felt = t;
      toHost.push({ at: t + LAG, input });
      while (toHost[0] && toHost[0].at <= t) {
        const m = toHost.shift();
        if (m) host.enqueue({ type: 'input', playerId: 'friend', input: m.input });
      }
      host.enqueue({ type: 'input', playerId: 'local', input: emptyInput(200 + t) });
      const evs = host.step();
      if (landed < 0 && evs.some((ev) => ev.type === 'hit' && ev.source === fid)) landed = t;
      toGuest.push({ at: t + LAG, events: JSON.parse(JSON.stringify(evs)) as SimEvent[] });
      if (t % 2 === 0) toGuest.push({ at: t + LAG, snap: JSON.parse(JSON.stringify(snapshotFor(host.state, 'friend', 220))) as EntitySnapshot });
      while (toGuest[0] && toGuest[0].at <= t) {
        const m = toGuest.shift();
        if (m?.snap) view.adopt(guest, 'friend', m.snap);
        if (m?.events) for (const ev of [...view.events(m.events, t * 50), ...view.due(t * 50 + 1e6)]) if (ev.type === 'hit' && ev.source === gid) twice++;
      }
    }
    check(`a friend's own blow lands on their screen at once (${where})`, felt >= 0 && landed >= 0 && landed - felt >= LAG, `felt at ${felt}, host landed at ${landed}`);
    check(`the host's late copy of that blow is not shown again (${where})`, twice === 0, `${twice} shown again`);
  }
}

if (failures()) throw new Error(`${failures()} blow feel check(s) failed`);
