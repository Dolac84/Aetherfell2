// SHOPS WITH MONEY BEHIND THEM: a guard takes up the better blade you sold, a healer runs a draught to the badly hurt, scrap melts down (ground and 3D floor); in a real town a seller fetches silver from the store to buy a fine blade, and what is bought in leaves with a caravan
import { check, failures, find, run, visit, world } from './siteKit';
import { CUBE, STONE } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT, itemDef, withWear } from '../src/content';
import { makeRng } from '../src/sim/rng';
import { dressed } from '../src/sim/racks';
import { purseOf, storeNear, storesOf } from '../src/sim/stores';
import { loadCargo } from '../src/sim/groupGoods';
import { addItem, bagOf, countItem, emptyInput, type Entity, type Group, type ItemStack, type RoleId, type SimContext } from '../src/types';

const coin = CONTENT.rules.currency;
const PLATE = 'gear:cuirass:steel:fine';
const BLADE = 'gear:sword:steel:fine';
(CONTENT.habitats as unknown[]).length = 0;
/** Kept at their work: no needs, noises or chats call them off. */
const calm = (e: Entity): void => {
  if (!e.ai) return;
  delete e.ai.heard;
  delete e.ai.chat;
  if (e.ai.mode === 'spar') [e.ai.mode, e.ai.target] = ['idle', null];
  if (!e.ai.chore) e.ai.think = Math.min(e.ai.think, 5);
  for (const k of Object.keys(e.actor?.sheet.needs ?? {})) if (e.actor?.sheet.needs) e.actor.sheet.needs[k] = 0;
};

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const s = sim.state;
  const { spawn } = spawner(sim);
  if (raised) {
    let top = me.z;
    for (let j = -24; j <= 24; j++) for (let i = -24; i <= 24; i++) top = Math.max(top, sim.tiles.ground(me.pos.x + i, me.pos.y + j));
    const z0 = Math.floor(top) + 2;
    for (let j = -24; j <= 24; j++) for (let i = -24; i <= 24; i++) s.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  const at = { z: me.z, prevZ: me.z };
  s.weather.time = 0.5;
  const person = (role: RoleId, def: string, dx: number, stock: ItemStack[]): Entity =>
    spawn(def, me.pos.x + dx, me.pos.y + 1, { ...at, site: 999, npc: { name: role, role, home: { x: me.pos.x + dx, y: me.pos.y + 1 }, haunts: {}, locationId: 999, questId: null, stock } });
  const smith = person('smith', 'villager', 2, [{ id: BLADE, count: 1 }]);
  const guard = person('guard', 'guard', 7, []);
  if (guard.actor) [guard.actor.weapon, guard.actor.sheathed] = ['gear:sword:iron:common', null];
  const healer = person('healer', 'villager', -2, [{ id: 'healingDraught', count: 2 }]);
  const hurt = person('farmer', 'villager', -9, []);
  hurt.hp = hurt.maxHp * 0.45;
  const low = hurt.hp;
  const said: string[] = [];
  let carried = false;
  for (let i = 0; i < 20 * 90 && (guard.actor?.weapon !== BLADE || countItem(healer.npc?.stock ?? [], 'healingDraught') > 1 || hurt.hp <= low + 20); i++) {
    s.weather.time = 0.5;
    for (const e of [guard, healer, smith, hurt]) calm(e);
    sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(i, 0) });
    for (const e of sim.step()) if (e.type === 'say') said.push(e.text);
    carried ||= healer.actor?.weapon === 'healingDraught';
  }
  check(`the watch takes up a better blade off the smith's rack and leaves the old one${where}`, guard.actor?.weapon === BLADE && !countItem(smith.npc?.stock ?? [], BLADE) && (smith.npc?.stock ?? []).some((x) => x.id === 'gear:sword:iron:common'), JSON.stringify([guard.actor?.weapon, smith.npc?.stock]));
  check(`a healer carries a draught off the shelf to someone badly hurt${where}`, carried && hurt.hp > low + 20 && countItem(healer.npc?.stock ?? [], 'healingDraught') === 1, `${low} -> ${hurt.hp}, ${JSON.stringify(healer.npc?.stock)}`);
  check(`and both say so${where}`, CONTENT.talk.trade.fund.nurse.some((l) => said.includes(l)) && said.some((l) => l.includes('fine steel')), said.slice(-4).join(' | '));

  // Old steel: picked up, it teaches what it is good for; at a forge a battered blade gives back a bar, a sound one is left alone.
  const bag = bagOf(me);
  const old = withWear(CONTENT, BLADE, 5);
  bag.splice(0, bag.length, { id: old, count: 1 }, { id: BLADE, count: 1 });
  check(`a blade worn to nothing is battered, and scrap${where}`, !!itemDef(CONTENT, old)?.name.startsWith('Battered') && !!itemDef(CONTENT, old)?.tags?.includes('scrap steel') && !itemDef(CONTENT, BLADE)?.tags?.length);
  s.entities.delete(smith.id);
  spawn('forge', me.pos.x, me.pos.y - 1.5, at);
  run(sim, 12);
  run(sim, 1, () => ({ craft: 'scrap:steel' }));
  run(sim, 400);
  check(`it melts down to a bar at a forge, and the sound blade stays${where}`, countItem(bag, old) === 0 && countItem(bag, BLADE) === 1 && bag.some((x) => x.id.split('^')[0] === 'steelBar'), JSON.stringify(bag));
}

// ---- A real town: the till is the town's silver ----------------------------------------------------------------------------
{
  const { sim, me } = world(4242);
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const v = find(sim, 'village');
  if (v) visit(sim, me, v);
  const loc = () => sim.state.locations.find((l) => l.name === v?.name);
  for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
  const id = loc()?.id ?? -1;
  sim.state.tick += CONTENT.rules.places.every - (sim.state.tick % CONTENT.rules.places.every) - 1;
  run(sim, 2);
  const sellers = [...sim.state.entities.values()].filter((e) => e.npc?.locationId === id && !e.dead && !!CONTENT.roles[e.npc.role]?.stock.length);
  const all = sellers.reduce((n, e) => n + countItem(e.npc?.stock ?? [], coin), 0);
  check('every seller has silver in the till', sellers.length > 0 && sellers.every((e) => countItem(e.npc?.stock ?? [], coin) >= CONTENT.rules.places.till.range[0]), `${sellers.length} sellers, ${all} in tills, ${purseOf(sim.state, CONTENT, id)} in store`);
  const by = (e: Entity): number => {
    const st = storeNear(sim.state, CONTENT, id, e.pos.x, e.pos.y, true);
    return st ? Math.hypot(st.pos.x - e.pos.x, st.pos.y - e.pos.y) : 999;
  };
  const seller = sellers.filter((e) => CONTENT.roles[e.npc?.role ?? '']?.trade?.favours?.length && !e.errand).sort((a, b) => by(a) - by(b))[0];
  const st = seller ? storeNear(sim.state, CONTENT, id, seller.pos.x, seller.pos.y, true) : undefined;
  if (seller?.npc && st?.stored) {
    addItem(st.stored, coin, 200);
    const bag = bagOf(me);
    bag.splice(0, bag.length, { id: PLATE, count: 1 });
    const till0 = countItem(seller.npc.stock, coin);
    const store0 = countItem(st.stored, coin);
    const beside = (): void => {
      me.pos.x = me.prev.x = seller.pos.x + 1;
      me.pos.y = me.prev.y = seller.pos.y;
      me.z = me.prevZ = seller.z;
    };
    const talk = (action: string): void => {
      beside();
      sim.state.weather.time = 0.5;
      delete seller.actor?.working;
      if (seller.ai) delete seller.ai.chore;
      sim.state.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: seller.id });
      run(sim, 1);
      const i = me.player?.dialogue?.options.findIndex((o) => o.action === action) ?? -1;
      run(sim, 1, () => ({ choice: i }));
    };
    talk('trade');
    const bid = me.player?.dialogue?.trade?.bids[PLATE] ?? 0;
    const opts = me.player?.dialogue?.options.map((o) => o.action).join();
    check('a fine steel cuirass is worth more than the till, and they offer to fetch more', bid > till0 && !!opts?.includes('fund'), `bid ${bid}, till ${till0}, ${opts}`);
    talk('fund');
    let held = false;
    for (let i = 0; i < 20 * 150 && countItem(seller.npc.stock, coin) <= till0; i++) {
      sim.state.weather.time = 0.5;
      calm(seller);
      run(sim, 1);
      held ||= seller.actor?.weapon === coin;
    }
    const till1 = countItem(seller.npc.stock, coin);
    check('they walk to the store and carry the silver back in hand', held && till1 > till0 && countItem(st.stored, coin) < store0, `till ${till0} -> ${till1}, store ${store0} -> ${countItem(st.stored, coin)}`);
    talk('trade');
    const price = Math.min(me.player?.dialogue?.trade?.bids[PLATE] ?? 0, me.player?.dialogue?.trade?.goods.find((g) => g.id === coin)?.count ?? 0);
    check('their silver is the first thing on their side of the box', me.player?.dialogue?.trade?.goods[0]?.id === coin);
    run(sim, 1, () => ({ barter: { give: [{ id: PLATE, count: 1 }], take: [{ id: coin, count: price }] } }));
    check('and it is sold for the town\'s silver, onto the rack', countItem(bag, coin) === price && price > till0 && countItem(seller.npc.stock, PLATE) === 1, `${price} silver, ${JSON.stringify(seller.npc.stock)}`);
  } else check('a seller by a store', false);

  // Bought-in arms lying in the store leave with a caravan, to be sold where it goes.
  const store = storesOf(sim.state, CONTENT, id)[0];
  const l = loc();
  if (store?.stored && l) {
    addItem(store.stored, 'gear:cuirass:steel:fine', 1);
    const g = { id: 77, kind: 'caravan', journey: 'haul', name: 'test carts', home: { ...l.pos }, needs: {} } as unknown as Group;
    loadCargo(ctx, g);
    check('arms bought in leave with a caravan, among what it sells', countItem(g.cargo ?? [], 'gear:cuirass:steel:fine') === 1 && !!g.haul?.includes('gear:cuirass:steel:fine'), JSON.stringify(g.cargo));
  } else check('a store in the village', false);
}

{
  const hung = dressed(CONTENT, Array.from({ length: 200 }, (_, k) => ({ id: `gear:sword:steel:fine${k % 2 ? '~1' : ''}`, count: 1 })), 9, makeRng({ rng: 5 }));
  check('the richest shop hangs up fine steel, never masterwork', hung.some((i) => i.id.includes(':fine')) && !hung.some((i) => i.id.includes('masterwork')), hung.slice(0, 4).map((i) => i.id).join());
}
console.log(failures() === 0 ? 'shopSmoke: all passed' : `shopSmoke: ${failures()} failed`);
