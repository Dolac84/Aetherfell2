// CREDIT: a job is moved on by whatever the party is behind: a foe that gives up or runs, a hired hand's kill, a fire they lit, none left about; each creature once, a stranger's kill never (ground and 3D floor)
import { CUBE, STONE } from './matterKit';
import { check, failures, run, spawner, world } from './smokeKit';
import { GROUND_Z, Tile, spotKey, type Entity, type Quest, type SimContext } from '../src/types';

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const s = sim.state;
  // Dry summer ground: spring snow would put the fires out.
  s.weather.day = 8;
  s.weather.hold = 0;
  const { spawn } = spawner(sim);
  if (raised) {
    const z0 = Math.floor(me.z) + 8;
    for (let j = -40; j <= 40; j++) for (let i = -40; i <= 40; i++) s.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  const at = { z: me.z, prevZ: me.z };
  const q: Quest = { id: 9100, title: 'Raiders', giver: 999999, giverName: 'Ada', kind: 'cull', targetKind: 'raider', targetLocation: null, needed: 50, progress: 0, state: 'active', reward: 20 };
  s.quests.push(q);
  const raider = (dx: number, dy = 0): Entity => spawn('raider', me.pos.x + dx, me.pos.y + dy, raised ? { ...at } : {});
  const wound = (e: Entity, by: number | null, amount: number, lit?: number): void => {
    s.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount, kind: 'cut' }], source: by, from: null, ...(lit !== undefined ? { lit } : {}) });
  };
  const clear = (): void => {
    for (const e of [...s.entities.values()]) if (e.ai && !e.npc) s.entities.delete(e.id);
  };

  // A hired hand's kill counts, a stranger's does not.
  const hand = spawn('villager', me.pos.x + 2, me.pos.y + 2, { ...at, faction: me.faction, npc: { name: 'Tess', role: 'farmer', home: { ...me.pos }, haunts: {}, locationId: 999, questId: null, stock: [], hired: { by: 'local', wage: 1, paid: s.weather.day, owed: 0 } } });
  const stranger = spawn('villager', me.pos.x - 2, me.pos.y + 2, { ...at, npc: { name: 'Odo', role: 'farmer', home: { ...me.pos }, haunts: {}, locationId: 999, questId: null, stock: [] } });
  let r = raider(6);
  wound(r, stranger.id, 9999);
  run(sim, 2);
  check(`a passing stranger's kill does not count${where}`, r.dead && q.progress === 0, `${q.progress}`);
  r = raider(6);
  wound(r, hand.id, 9999);
  run(sim, 2);
  check(`a hired hand's kill counts${where}`, r.dead && q.progress === 1, `${q.progress}`);
  s.entities.delete(hand.id);
  s.entities.delete(stranger.id);
  clear();

  // Beaten to its knees: once, spared or killed after; spared, it leaves for good and starts nothing.
  let downed: Entity | undefined;
  for (let i = 0; i < 40 && !downed; i++) {
    clear();
    const foe = raider(3);
    foe.angle = Math.PI;
    foe.hp = foe.maxHp * 0.15 + 1;
    wound(foe, me.id, 1);
    for (let t = 0; t < 30 && !foe.ai?.yielded; t++) run(sim, 1);
    if (foe.ai?.yielded) downed = foe;
  }
  run(sim, 2);
  check(`a raider on its knees counts${where}`, !!downed && q.progress === 2, `${q.progress}`);
  if (downed?.ai) {
    const spot = { ...me.pos };
    me.pos = { x: spot.x - 25, y: spot.y };
    for (let t = 0; t < 700 && downed.ai.yielded; t++) run(sim, 1);
    const d0 = Math.hypot(downed.pos.x - me.pos.x, downed.pos.y - me.pos.y);
    run(sim, 200);
    const d1 = Math.hypot(downed.pos.x - me.pos.x, downed.pos.y - me.pos.y);
    check(`spared, it gets up and goes away from you${where}`, !downed.ai.yielded && d1 > d0 + 4 && !['attack', 'chase'].includes(downed.ai.mode), `${d0.toFixed(0)} -> ${d1.toFixed(0)} m, ${downed.ai.mode}`);
    me.pos = spot;
    wound(downed, me.id, 9999);
    run(sim, 2);
    check(`killed after all, it does not count twice${where}`, downed.dead && q.progress === 2, `${q.progress}`);
  }
  clear();

  // Badly hurt and running: once it is clear of the party it has had enough.
  const runner = raider(5);
  if (runner.ai && runner.actor) {
    runner.ai.defiant = true;
    runner.hp = runner.maxHp * 0.1;
    runner.actor.lastAttacker = me.id;
    runner.ai.raid = { until: s.tick + 99999, off: { ...me.pos } };
    let fled = false;
    for (let t = 0; t < 600 && !runner.ai.beaten; t++) {
      run(sim, 1);
      fled ||= runner.ai.mode === 'flee';
    }
    run(sim, 2);
    check(`a raider beaten off counts once it is clear, and its raid is over${where}`, fled && !!runner.ai.beaten && q.progress === 3 && !runner.ai.raid, `fled ${fled}, ${q.progress}, ${runner.ai.mode}`);
  }
  clear();

  // A fire the traveller lit is theirs wherever it spreads; the same fire lit by nobody is not.
  const burn = (dx: number, lit: boolean): Entity => {
    const e = raider(dx, 6);
    e.hp = 2;
    if (e.ai) e.ai.think = 9999;
    const x = Math.floor(e.pos.x);
    const y = Math.floor(e.pos.y);
    const z = raised ? Math.floor(me.z) - 1 : GROUND_Z;
    ctx.matter.set('oil', x, y, z, 255);
    s.queues.effects.push({ target: raised ? { kind: 'cell', x, y, z } : { kind: 'tile', x, y }, effects: [{ type: 'heat', amount: 2 }], source: lit ? me.id : null, from: null });
    for (let t = 0; t < 300 && !e.dead; t++) run(sim, 1);
    if (lit) check(`the fire knows who lit it${where}`, e.litBy === me.id, `${e.litBy}`);
    return e;
  };
  const other = burn(8, false);
  check(`a raider burnt in a fire nobody here lit does not count${where}`, other.dead && q.progress === 3, `${other.dead} ${q.progress}`);
  const mine = burn(-8, true);
  check(`a raider burnt in a fire you lit counts, without a blow${where}`, mine.dead && q.progress === 4, `${mine.dead} ${q.progress}`);
  if (!raised) {
    // Spread through dry grass keeps its story.
    const gx = Math.floor(me.pos.x) + 14;
    const gy = Math.floor(me.pos.y) - 14;
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) sim.tiles.setKind(gx + i, gy + j, Tile.Flagstone as 0);
    for (let i = 0; i <= 5; i++) ctx.matter.set('oil', gx + i, gy, GROUND_Z, 255);
    s.queues.effects.push({ target: { kind: 'tile', x: gx, y: gy }, effects: [{ type: 'heat', amount: 2 }], source: me.id, from: null });
    let far = false;
    for (let t = 0; t < 400 && !far; t++) {
      run(sim, 1);
      far = s.lit?.get(spotKey(gx + 4, gy, GROUND_Z)) === me.id;
    }
    check('a fire keeps who lit it as it spreads', far);
  }
}

console.log(failures() === 0 ? 'creditSmoke: all passed' : `creditSmoke: ${failures()} failed`);
if (failures() > 0) (globalThis as unknown as { process: { exit: (n: number) => void } }).process.exit(1);
