// FLIGHT: someone badly hurt who runs from you really gets away: they keep going while you walk after them, never stop to rest with you about, and only a lame, winded or cornered one is run down, and kneels (ground and 3D floor)
import { CUBE, STONE } from './matterKit';
import { check, failures, run, spawner, world } from './smokeKit';
import type { Entity } from '../src/types';

type Chase = { far: number; idle: number; knelt: boolean; gone: boolean };

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const s = sim.state;
  const { spawn } = spawner(sim);
  const start = { ...me.pos };
  if (raised) {
    const z0 = Math.floor(me.z) + 8;
    for (let j = -20; j <= 20; j++) for (let i = -10; i <= 150; i++) s.volume.set(Math.floor(start.x) + i, Math.floor(start.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  const at = { z: me.z, prevZ: me.z };
  me.hp = me.maxHp = 1e6;

  /** Sets one going badly hurt `off` metres away and has the traveller walk after it. */
  const chase = (def: string, secs: number, more: (e: Entity) => void = () => {}, off = 9): Chase => {
    for (const e of [...s.entities.values()]) if (e.ai && Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 150) s.entities.delete(e.id);
    me.pos = { ...start };
    Object.assign(me, at);
    const e = spawn(def, start.x + off, start.y, raised ? { ...at } : {});
    e.hp = e.maxHp * 0.3;
    if (e.actor) e.actor.lastAttacker = me.id;
    if (e.ai) Object.assign(e.ai, { mode: 'flee', doing: 'retreat', defiant: true });
    more(e);
    const out: Chase = { far: off, idle: 0, knelt: false, gone: false };
    for (let t = 0; t < secs * 20; t++) {
      out.gone = s.entities.get(e.id) !== e;
      out.knelt = !!e.ai?.yielded;
      if (out.gone || out.knelt) break;
      out.far = Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y);
      if (t > 40 && Math.hypot(e.vel.x, e.vel.y) < 0.3) out.idle += 0.05;
      const yaw = Math.atan2(e.pos.y - me.pos.y, e.pos.x - me.pos.x);
      run(sim, 1, { yaw, forward: 1 });
    }
    return out;
  };
  const said = (c: Chase): string => `${c.far.toFixed(0)} m off, stood ${c.idle.toFixed(1)} s, ${c.knelt ? 'knelt' : c.gone ? 'gone' : 'still going'}`;

  const secs = raised ? 24 : 45;
  let c = chase('raider', secs);
  check(`walked after, a beaten raider gets clean away${where}`, !c.knelt && (c.gone || c.far > (raised ? 20 : 30)) && c.idle < 3, said(c));
  c = chase('raider', secs, (e) => (e.scores = [{ with: 'Tester', marks: [{ what: 'maimed', tick: s.tick }] }] as unknown as NonNullable<Entity['scores']>));
  check(`so does one with a score to settle, and they do not sit down near you${where}`, !c.knelt && (c.gone || c.far > (raised ? 20 : 30)) && c.idle < 3, said(c));
  c = chase('raider', 45, (e) => {
    if (e.ai) Object.assign(e.ai, { beaten: true, routed: me.id });
    if (e.actor) e.actor.lastAttacker = null;
    e.status = { ...e.status, lame: { until: s.tick + 99999, stacks: 1 } } as unknown as Entity['status'];
  }, 14);
  check(`with a leg cut from under them they are run down, and kneel${where}`, c.knelt, said(c));
  if (!raised) {
    c = chase('deer', 30, (e) => e.ai && Object.assign(e.ai, { routed: me.id }));
    check('a badly hurt deer keeps running too', c.gone || c.far > 25, said(c));
  }
}
console.log(failures() === 0 ? 'fleeSmoke: all passed' : `fleeSmoke: ${failures()} failed`);
if (failures() > 0) (globalThis as unknown as { process: { exit: (n: number) => void } }).process.exit(1);
