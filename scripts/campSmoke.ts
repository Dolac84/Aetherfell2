// FIRE AT NIGHT: wolves stop where a fire's light ends and come in once it is out, a hired hand sits up with it, feeds it and shakes you awake, rain puts it out, and raiders see it from afar (ground and 3D floor)
import { CUBE, STONE, check, failures, flatten, run, world } from './matterKit';
import { spawner } from './smokeKit';
import { tileCode } from '../src/content/tiles';
import { CONTENT } from '../src/content';
import type { Entity, SimContext, SimEvent } from '../src/types';

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const s = sim.state;
  const X = Math.floor(me.pos.x);
  const Y = Math.floor(me.pos.y);
  const clear = (): void => {
    for (const e of [...s.entities.values()]) if (!e.player && Math.hypot(e.pos.x - X, e.pos.y - Y) < 120 && !kept.has(e.id)) s.entities.delete(e.id);
  };
  const kept = new Set<number>();
  flatten(sim, X, Y, 40, tileCode('grass'));
  clear();
  if (raised) {
    const z0 = Math.floor(me.z) + 7;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) s.volume.set(X + i, Y + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  run(sim, 40);
  s.weather.time = 0.93;
  const { spawn } = spawner(sim);
  const at = { z: me.z, prevZ: me.z };
  const put = (def: string, x: number, y: number, more: object = {}): Entity => {
    const e = spawn(def, x, y, { ...at, ...more });
    kept.add(e.id);
    return e;
  };
  const steps = (n: number, until: (ev: SimEvent[]) => boolean, input?: () => object): boolean => {
    for (let i = 0; i < n; i++) {
      const ev = run(sim, 1, input);
      if (i % 20 === 0) clear();
      if (until(ev)) return true;
    }
    return false;
  };
  const from = (e: Entity): number => Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y);

  // A wolf that has your scent, and a fire at your feet.
  const fire = put('campfire', me.pos.x + 1.5, me.pos.y, { stored: [{ id: 'log', count: 6 }] });
  const wolf = put('wolf', me.pos.x + 13, me.pos.y);
  if (wolf.ai) wolf.ai.target = me.id;
  let nearest = 99;
  let round = 0;
  let was = Math.atan2(wolf.pos.y - fire.pos.y, wolf.pos.x - fire.pos.x);
  steps(20 * 25, () => {
    if (wolf.ai) wolf.ai.target ??= me.id;
    nearest = Math.min(nearest, from(wolf));
    const a = Math.atan2(wolf.pos.y - fire.pos.y, wolf.pos.x - fire.pos.x);
    round += Math.abs(Math.atan2(Math.sin(a - was), Math.cos(a - was)));
    was = a;
    return false;
  });
  check(`a wolf keeps to the edge of the firelight and goes round it${where}`, nearest > 4 && round > 1 && !!wolf.ai?.shied, `nearest ${nearest.toFixed(1)} m, went ${round.toFixed(1)} rad`);
  s.queues.effects.push({ target: { kind: 'entity', id: fire.id }, effects: [{ type: 'soak', amount: 3 }], source: me.id, from: null });
  run(sim, 4);
  const dark = fire.def;
  if (wolf.ai) wolf.ai.target = me.id;
  me.hp = me.maxHp;
  const came = steps(20 * 30, () => from(wolf) < 2.4);
  check(`water on the fire puts it out, and then the wolf comes in${where}`, dark === 'deadCampfire' && came, `${dark}, ${from(wolf).toFixed(1)} m`);
  kept.delete(wolf.id);
  s.entities.delete(wolf.id);
  s.entities.delete(fire.id);

  // Asleep by a low fire, with someone you pay sitting up.
  me.hp = me.maxHp;
  me.status = {};
  const low = put('lowCampfire', me.pos.x + 1.5, me.pos.y, { stored: [{ id: 'log', count: 1 }] });
  const hire = (name: string, x: number): Entity => {
    const h = put('guard', me.pos.x + x, me.pos.y + 1.5, { npc: { name, role: 'guard', home: { ...me.pos }, haunts: {}, locationId: 999, questId: null, stock: [], hired: { by: 'local', wage: 1, paid: s.weather.day, owed: 0 } } });
    h.faction = me.faction;
    if (h.actor) h.actor.inventory.push({ id: 'log', count: 3 });
    return h;
  };
  const a = hire('Tess', 2);
  const b = hire('Bram', -2);
  run(sim, 30);
  run(sim, 1, () => ({ rest: true }));
  const sat = steps(400, () => a.actor?.act?.stance === 'sit' || b.actor?.act?.stance === 'sit');
  const watcher = a.actor?.act?.stance === 'sit' ? a : b;
  const other = watcher === a ? b : a;
  steps(200, () => !!other.ai?.asleep);
  check(`one hand sits up by the fire while you and the other sleep${where}`, sat && !!other.ai?.asleep && !watcher.ai?.asleep && !!me.player?.rest, `${watcher.ai?.doing}, ${other.ai?.doing}, rest ${!!me.player?.rest}`);
  const fed = steps(1200, () => (low.stored ?? []).reduce((n, i) => n + i.count, 0) > 1 || low.def === 'campfire');
  check(`they put another log on before it dies${where}`, fed, `${low.def} ${JSON.stringify(low.stored)}`);
  check(`you are still asleep${where}`, !!me.player?.rest);
  const said: string[] = [];
  const foe = put('raider', me.pos.x + 14, me.pos.y + 4);
  if (foe.ai) foe.ai.target = me.id;
  const woke = steps(300, (ev) => {
    for (const e of ev) if (e.type === 'say' && e.speaker === watcher.id) said.push(e.text);
    return !me.player?.rest;
  });
  check(`someone comes out of the dark: they shake you awake and say what and where${where}`, woke && from(foe) > 3 && said.some((t) => /raider/i.test(t)), `${from(foe).toFixed(1)} m: ${said.join(' | ')}`);
  for (const e of [a, b, foe]) s.entities.delete(e.id);

  // Too weary to sit up: nobody does.
  const c = hire('Wil', 2);
  if (c.actor) (c.actor.sheet.needs ??= {})['rest'] = 0.95;
  run(sim, 20);
  run(sim, 1, () => ({ rest: true }));
  check(`one worn out nods off instead${where}`, steps(300, () => !!c.ai?.asleep), `${c.ai?.doing}`);
  run(sim, 1, () => ({ forward: 1 }));
  s.entities.delete(c.id);

  // Alone in the open, with a fire, and raiders a good way off.
  if (low.def !== 'campfire') low.stored = [{ id: 'log', count: 6 }];
  const far = put('raider', me.pos.x + 24, me.pos.y);
  if (far.ai) far.ai.home = { ...far.pos };
  const reach = (CONTENT.things[low.def]?.light?.radius ?? 0) * CONTENT.rules.camp.seen;
  const drawn = steps(20 * 90, () => far.ai?.lit !== undefined && from(far) < 14);
  check(`a raider sees the fire from afar and comes to look${where}`, reach > 28 && drawn, `sees it at ${reach} m, now ${from(far).toFixed(1)} m, lit ${far.ai?.lit}`);
  void ctx;
}
if (failures()) throw new Error(`${failures()} camp check(s) failed`);
console.log('camp smoke ok');
