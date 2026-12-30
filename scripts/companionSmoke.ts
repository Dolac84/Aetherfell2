// COMPANIONS: a hired hand crouches with you, holds until you are found or strike, waits where told (hiding or on guard) through a save and through your trips below (ground and 3D floor)
import { CUBE, STONE } from './matterKit';
import { check, failures, nextSeq, run, spawner, world } from './smokeKit';
import { serialize } from '../src/sim/persistence/persistence';
import { Simulation } from '../src/sim';
import { postChoice } from '../src/sim/social/party';
import { emptyInput, type Entity, type SimContext } from '../src/types';

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const s = sim.state;
  const { spawn } = spawner(sim);
  s.weather.hold = 0;
  s.weather.day = 8;
  s.weather.time = 0.5;
  if (raised) {
    const z0 = Math.floor(me.z) + 8;
    for (let j = -40; j <= 40; j++) for (let i = -40; i <= 40; i++) s.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  const at = raised ? { z: me.z, prevZ: me.z } : {};
  const hand: Entity = spawn('guard', me.pos.x - 2, me.pos.y, { ...at, faction: me.faction, npc: { name: 'Tess', role: 'guard', home: { ...me.pos }, haunts: {}, locationId: 999, questId: null, stock: [], hired: { by: 'local', wage: 1, paid: s.weather.day, owed: 0 } } });
  const steps = (n: number, crouch: boolean, until?: () => boolean): boolean => {
    for (let i = 0; i < n; i++) {
      sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(nextSeq(), 0), crouch } });
      sim.step();
      if (until?.()) return true;
    }
    return false;
  };
  const foeAt = (dx: number): Entity => {
    const e = spawn('raider', me.pos.x + dx, me.pos.y, { ...at });
    e.angle = 0;
    if (e.ai) e.ai.think = 9999;
    if (e.actor) e.actor.inventory = [];
    return e;
  };
  const after = (e: Entity): boolean => hand.ai?.target === e.id;
  if (!hand.ai || !hand.actor) throw new Error('no hand');

  check(`you crouch, they crouch${where}`, steps(60, true, () => !!hand.actor?.crouch));
  let foe = foeAt(9);
  hand.angle = 0;
  check(`crouched, they leave a foe that knows of nobody alone${where}`, !steps(120, true, () => after(foe)) && !!hand.actor.crouch, hand.ai.mode);
  if (foe.ai) foe.ai.target = me.id;
  check(`found, they are up and at it${where}`, steps(60, true, () => after(foe) && !hand.actor?.crouch), hand.ai.mode);
  s.entities.delete(foe.id);
  steps(30, false);
  foe = foeAt(9);
  hand.angle = 0;
  check(`standing beside you, they go for it as before${where}`, steps(80, false, () => after(foe)) && !hand.actor.crouch, hand.ai.mode);
  s.entities.delete(foe.id);
  steps(40, false);

  // Told to wait: they stay while you go, and are marked for you.
  postChoice(ctx, hand, me, 'wait');
  const spot = { ...hand.pos };
  const home = { ...me.pos };
  me.pos = { x: home.x + 22, y: home.y };
  steps(160, false);
  check(`told to wait, they stay when you walk off${where}`, Math.hypot(hand.pos.x - spot.x, hand.pos.y - spot.y) < 2 && me.player?.waiting?.[0]?.id === hand.id, `${Math.hypot(hand.pos.x - spot.x, hand.pos.y - spot.y).toFixed(1)} m`);
  const back = Simulation.fromSave(serialize(s));
  const kept = [...(back?.state.entities.values() ?? [])].find((e) => e.npc?.name === 'Tess');
  check(`and still wait after a save${where}`, !!kept?.ai?.post && Math.hypot(kept.ai.post.x - spot.x, kept.ai.post.y - spot.y) < 0.1);
  postChoice(ctx, hand, me, 'come');
  steps(200, false);
  check(`called along, they come and the mark goes${where}`, Math.hypot(hand.pos.x - me.pos.x, hand.pos.y - me.pos.y) < 6 && !me.player?.waiting, `${Math.hypot(hand.pos.x - me.pos.x, hand.pos.y - me.pos.y).toFixed(1)} m`);

  // The second half of an ambush: hidden, they let the foe come by, and rise once you strike.
  steps(5, true);
  postChoice(ctx, hand, me, 'wait');
  check(`told while you crouch, they hide${where}`, !!hand.ai.post?.low);
  me.pos = home;
  steps(20, false);
  foe = spawn('raider', hand.pos.x + 5, hand.pos.y, { ...at });
  if (foe.ai) foe.ai.think = 9999;
  hand.angle = 0;
  check(`hidden, they let it by${where}`, !steps(100, false, () => (foe.ai && (foe.ai.think = 9999), after(foe))) && !!hand.actor.crouch, hand.ai.mode);
  s.queues.effects.push({ target: { kind: 'entity', id: foe.id }, effects: [{ type: 'damage', amount: 3, kind: 'cut' }], source: me.id, from: null });
  if (foe.ai) foe.ai.target = me.id;
  check(`and rise once you strike${where}`, steps(60, false, () => ((hand.angle = 0), after(foe))), hand.ai.mode);
  s.entities.delete(foe.id);
  // Killed while they waited: you are told, and the mark goes.
  s.queues.effects.push({ target: { kind: 'entity', id: hand.id }, effects: [{ type: 'damage', amount: 9999, kind: 'cut' }], source: null, from: null });
  run(sim, 41);
  check(`killed while waiting, the journal says so${where}`, !me.player?.waiting && s.journal.some((j) => j.text.includes('Tess') && j.text.includes('waiting')));
}

console.log(failures() === 0 ? 'companionSmoke: all passed' : `companionSmoke: ${failures()} failed`);
if (failures() > 0) (globalThis as unknown as { process: { exit: (n: number) => void } }).process.exit(1);
