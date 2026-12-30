// GIVING: the hungry eat what you give them, the cold put it on, a child plays with it, silver and flowers find their takers, and someone fond of you feeds you when you starve (ground and 3D floor)
import { CUBE, STONE, check, failures, flatten, run, world } from './matterKit';
import { spawner } from './smokeKit';
import { tileCode } from '../src/content/tiles';
import { CONTENT, feelingOf } from '../src/content';
import { addItem, bagOf, countItem } from '../src/types';
import type { Entity, SimEvent } from '../src/types';

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const s = sim.state;
  const X = Math.floor(me.pos.x);
  const Y = Math.floor(me.pos.y);
  flatten(sim, X, Y, 30, tileCode('grass'));
  if (raised) {
    const z0 = Math.floor(me.z) + 7;
    for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) s.volume.set(X + i, Y + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  run(sim, 40);
  s.weather.time = 0.5;
  const { spawn } = spawner(sim);
  const meet = (def: string, needs: Record<string, number>): Entity => {
    const e = spawn(def, me.pos.x + 1.6, me.pos.y, { z: me.z, prevZ: me.z, npc: { name: 'Tess Alder', role: def === 'child' ? 'child' : 'farmer', home: { ...me.pos }, haunts: {}, locationId: 999, questId: null, stock: [], ...(def === 'child' ? { born: s.tick } : {}) } });
    if (e.actor) Object.assign((e.actor.sheet.needs ??= {}), { hunger: 0, thirst: 0, cold: 0, coin: 0, ...needs });
    return e;
  };
  const talk = (e: Entity): string[] => {
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: e.id });
    run(sim, 2);
    return me.player?.dialogue?.options.map((o) => o.action) ?? [];
  };
  const pickOpt = (action: string, arg?: string): SimEvent[] => {
    const k = me.player?.dialogue?.options.findIndex((o) => o.action === action && (arg === undefined || o.arg === arg)) ?? -1;
    return k < 0 ? [] : run(sim, 1, () => ({ choice: k }));
  };
  /** Give it, and watch them for `secs`: every stance they took. */
  const give = (e: Entity, item: string, secs = 5): Set<string> => {
    talk(e);
    pickOpt('gifts');
    const seen = new Set<string>();
    pickOpt('give', item);
    for (let i = 0; i < secs * 20; i++) {
      run(sim, 1);
      if (e.actor?.act) seen.add(e.actor.act.stance);
    }
    return seen;
  };
  const done = (e: Entity): void => {
    if (me.player) me.player.dialogue = null;
    s.entities.delete(e.id);
    me.actor?.inventory.splice(0);
  };
  const liking = (e: Entity): number => feelingOf(s.factions, e, me);
  me.actor?.inventory.splice(0);

  const hungry = meet('villager', { hunger: 0.8 });
  check(`with nothing they want, nothing is offered${where}`, !talk(hungry).includes('gifts'));
  if (me.player) me.player.dialogue = null;
  addItem(bagOf(me), 'bread', 2);
  bagOf(hungry).splice(0);
  const liked = liking(hungry);
  const ate = give(hungry, 'bread');
  check(`a hungry man takes the bread, sits down and eats it${where}`, ate.has('offer') && ate.has('supper') && countItem(bagOf(me), 'bread') === 1 && countItem(bagOf(hungry), 'bread') === 0 && (hungry.actor?.sheet.needs?.['hunger'] ?? 1) < 0.6, `${[...ate]} hunger ${hungry.actor?.sheet.needs?.['hunger']}`);
  check(`and thinks the better of you${where}`, liking(hungry) > liked + 0.1, `${liked.toFixed(2)} -> ${liking(hungry).toFixed(2)}`);
  done(hungry);

  const cold = meet('villager', { cold: 0.6 });
  const wool = 'gear:tunic:wool:common:rime';
  addItem(bagOf(me), wool, 1);
  give(cold, wool);
  check(`someone freezing puts the warm thing on${where}`, Object.values(cold.worn ?? {}).includes(wool), `${wool}: ${JSON.stringify(cold.worn)}`);
  done(cold);

  const kid = meet('child', {});
  addItem(bagOf(me), 'woodenHorse', 1);
  const played = give(kid, 'woodenHorse');
  check(`a child plays with the toy, in their hand${where}`, played.has('play') && kid.actor?.weapon === 'woodenHorse', `${[...played]} ${kid.actor?.weapon}`);
  done(kid);

  const poor = meet('villager', { coin: 0.9 });
  addItem(bagOf(me), CONTENT.rules.currency, 9);
  const had = countItem(bagOf(poor), CONTENT.rules.currency);
  give(poor, CONTENT.rules.currency, 2);
  check(`silver goes from your purse to theirs${where}`, countItem(bagOf(poor), CONTENT.rules.currency) === had + 5 && countItem(bagOf(me), CONTENT.rules.currency) === 4);
  addItem(bagOf(me), 'posy', 1);
  const red = give(poor, 'posy');
  check(`flowers make them blush${where}`, red.has('blush') && poor.actor?.weapon === 'posy', `${[...red]}`);
  done(poor);

  // One who has yielded to you, fed.
  const foe = spawn('raider', me.pos.x + 1.6, me.pos.y, { z: me.z, prevZ: me.z });
  if (foe.ai && foe.actor) {
    foe.ai.yielded = { at: s.tick, to: me.id, last: s.tick };
    foe.ai.beaten = true;
    foe.actor.weapon = null;
    (foe.actor.sheet.needs ??= {})['hunger'] = 0.8;
    addItem(bagOf(me), 'bread', 1);
    const cold0 = liking(foe);
    talk(foe);
    const words = pickOpt('give', 'bread').filter((e) => e.type === 'say');
    run(sim, 60);
    check(`a beaten raider eats what you give them, and softens${where}`, words.length > 0 && countItem(bagOf(me), 'bread') === 0 && liking(foe) > cold0, `${me.player?.dialogue?.options.map((o) => o.action)} ${cold0} -> ${liking(foe)}`);
  }
  done(foe);

  // The other way round.
  const friend = meet('villager', {});
  if (friend.ai) friend.ai.feels = { [me.id]: 0.6 };
  addItem(bagOf(friend), 'bread', 3);
  if (me.player && me.actor) (me.actor.sheet.needs ??= {})['hunger'] = 0.8;
  const before = liking(friend);
  talk(friend);
  check(`starving, you are fed by someone fond of you${where}`, countItem(bagOf(me), 'bread') === 1, `liking ${before.toFixed(2)}, ${JSON.stringify(bagOf(friend))}`);
}
if (failures()) throw new Error(`${failures()} gift check(s) failed`);
console.log('gift smoke ok');
