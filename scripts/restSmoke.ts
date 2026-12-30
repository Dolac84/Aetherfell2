// Resting: Z lies down anywhere, a bed sleeps better; the hours heal and ease tiredness, a new part of the day wakes the rested, a foe or a blow wakes anyone.
import { tileCode } from '../src/content/tiles';
import { CONTENT, nightLater } from '../src/content';
import type { Entity, SimEvent } from '../src/types';
import { allResting } from '../src/sim/rest';
import { CUBE, STONE, check, failures, flatten, run, world } from './matterKit';
import { spawner } from './smokeKit';

const HOUR = Math.round((CONTENT.rules.day.minutes * 60 * 20) / 24);
const said = (ev: SimEvent[], bit: string): boolean => ev.some((e) => e.type === 'notice' && e.text.includes(bit));

for (const raised of [false, true]) {
  const where = raised ? ' (3D floor)' : '';
  const { sim, me } = world();
  const s = sim.state;
  const X = Math.floor(me.pos.x);
  const Y = Math.floor(me.pos.y);
  flatten(sim, X, Y, 30, tileCode('grass'));
  // No wild beast wandering by has a part in this: called before each stage.
  const alone = (): void => {
    for (const e of [...s.entities.values()]) if (e.ai && !e.player && Math.hypot(e.pos.x - X, e.pos.y - Y) < 150) s.entities.delete(e.id);
  };
  for (const e of [...s.entities.values()]) if (!e.player && Math.hypot(e.pos.x - X, e.pos.y - Y) < 60) s.entities.delete(e.id);
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) s.volume.set(X + i, Y + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  run(sim, 40);
  const p = me.player!;
  const a = me.actor!;
  s.weather.time = 0.3;
  a.sheet.needs = { ...(a.sheet.needs ?? {}), rest: 0.5 };
  me.hp = 40;
  let ev = run(sim, 1, () => ({ rest: true }));
  check(`Z lies down on the ground${where}`, !!p.rest && p.rest.bed === null && said(ev, 'lie down'), JSON.stringify(p.rest));
  check(`the world may run fast with every traveller lying down${where}`, allResting(s));
  const x0 = me.pos.x;
  run(sim, HOUR + 2);
  check(`an hour sleeping rough heals a little and eases tiredness${where}`, me.hp > 41 && me.hp < 50 && (a.sheet.needs?.rest ?? 1) < 0.5 && !!p.rest, `hp ${me.hp.toFixed(1)} rest ${(a.sheet.needs?.rest ?? 0).toFixed(3)}`);
  check(`a sleeper stays where they lay${where}`, Math.abs(me.pos.x - x0) < 0.01);
  ev = run(sim, 1, () => ({ forward: 1 }));
  check(`walking gets you up, saying how long it was${where}`, !p.rest && said(ev, '1 hour passed') && !allResting(s));

  // Rested by the time the day turns: up with the morning. Still weary: sleep on through it.
  a.sheet.needs!.rest = 0;
  s.weather.time = 0.213 - nightLater(s.weather);
  run(sim, 1, () => ({ rest: true }));
  ev = run(sim, 400);
  check(`the rested wake as the morning comes${where}`, !p.rest && said(ev, 'morning'), `time ${s.weather.time.toFixed(3)}`);
  a.sheet.needs!.rest = 0.9;
  s.weather.time = 0.213 - nightLater(s.weather);
  run(sim, 1, () => ({ rest: true }));
  for (let k = 0; k < 8; k++) {
    alone();
    run(sim, 50);
  }
  check(`the weary sleep on past dawn${where}`, !!p.rest && p.rest.part === 'morning');
  ev = run(sim, 1, () => ({ rest: true }));
  check(`Z again gets you up${where}`, !p.rest && said(ev, 'get up'));

  // A bed: sleeps better than the ground.
  const bed: Entity = spawner(sim).spawn('bed', me.pos.x + 1.2, me.pos.y, { z: me.z, prevZ: me.z });
  a.sheet.needs!.rest = 0.5;
  me.hp = 40;
  s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: bed.id });
  run(sim, 2);
  check(`using a bed lies you down in it${where}`, p.rest?.bed === bed.id);
  run(sim, HOUR + 2);
  check(`an hour in a bed heals more than the ground${where}`, me.hp >= 49 && a.sheet.stamina >= a.sheet.maxStamina - 1, `hp ${me.hp.toFixed(1)}`);

  for (const e of [...s.entities.values()]) if (e.ai) s.entities.delete(e.id);
  // Starving: an hour's sleep all the same, until it gets dangerous.
  run(sim, 1, () => ({ rest: true }));
  a.sheet.needs!.hunger = 0.95;
  a.sheet.needs!.rest = 0.9;
  me.hp = 60;
  run(sim, 2);
  s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: bed.id });
  run(sim, 2);
  const tired = a.sheet.needs!.rest;
  const last = run(sim, HOUR + 2).flatMap((e) => (e.type === 'notice' ? [e.text] : []));
  check(`the starving sleep too, and are rested by it${where}`, !!p.rest && (me.status.starving ?? 0) > 0 && a.sheet.needs!.rest < tired - 0.05, `${JSON.stringify(p.rest)} hp ${me.hp} rest ${tired.toFixed(2)} -> ${a.sheet.needs!.rest.toFixed(2)} ${last.join('|')}`);
  me.hp = me.maxHp * CONTENT.rules.rest.ail + 0.5;
  if (p.rest) p.rest.hp = me.hp;
  a.sheet.needs!.hunger = 0.95;
  alone();
  ev = run(sim, 700);
  check(`hunger wakes them once it is dangerous${where}`, !p.rest && said(ev, 'weak and shaking'), `hp ${me.hp.toFixed(1)} of ${me.maxHp} ${ev.flatMap((e) => (e.type === 'notice' ? [e.text] : [])).join('|')}`);
  a.sheet.needs!.hunger = 0;
  alone();
  me.hp = 40;
  run(sim, 40);
  s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: bed.id });
  run(sim, 2);

  // A blow wakes you.
  s.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'damage', amount: 3, kind: 'blunt' }], source: null, from: null });
  ev = run(sim, 2);
  check(`a blow wakes the sleeper${where}`, !p.rest && said(ev, 'Pain'));

  // A foe coming for you: no lying down, and it wakes a sleeper.
  run(sim, 1, () => ({ rest: true }));
  const wolf: Entity = spawner(sim).spawn('wolf', me.pos.x + 8, me.pos.y, { z: me.z, prevZ: me.z });
  let woke = false;
  for (let t = 0; t < 200 && !woke; t++) {
    if (wolf.ai) Object.assign(wolf.ai, { target: me.id, mode: 'chase' });
    woke = said(run(sim, 1), 'wake with a start');
  }
  check(`a foe coming wakes the sleeper${where}`, woke && !p.rest);
  if (wolf.ai) Object.assign(wolf.ai, { target: me.id, mode: 'chase' });
  ev = run(sim, 1, () => ({ rest: true }));
  check(`no lying down with a foe about${where}`, !p.rest && said(ev, 'cannot rest'));
}

if (failures()) throw new Error(`${failures()} rest check(s) failed`);
console.log('rest smoke ok');
