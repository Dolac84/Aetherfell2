// TOWN STORES: each city quarter has a real common store (a chest you can open and rob); sellers walk there and carry stock back in hand, crafters fetch what they work; unseen days are caught up; raids take, hunts and traders bring; prices follow scarcity.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, harvest, isNight, thingDef, ticksPerHour } from '../src/content';
import { crafterWork } from '../src/sim/rpg/crafting';
import { rackWants, dearAt, foodIn, goodsOf, purseOf, storeNear, storesOf, shortage, takeFrom } from '../src/sim/stores';
import { addItem, bagOf, countItem, removeItem, type Entity, type Group, type SimContext, countKind } from '../src/types';
import { provisioned } from '../src/sim/world/errandBand';
import { barter, tradeView } from '../src/sim/social/trade';
import { loadCargo } from '../src/sim/groupGoods';

const G = CONTENT.rules.places.goods;
/** Kept at their chore: a guard's friendly bout or a noise they go to look at would call them off it (that is life, not this check). */
const busy = (e: Entity): void => {
  if (!e.ai) return;
  delete e.ai.heard;
  delete e.ai.chat;
  if (e.ai.mode === 'spar' || e.ai.mode === 'chase') [e.ai.mode, e.ai.target] = ['idle', null];
};
/** Needs eased, so they stay at home and work (no errand calls them away). */
const calm = (e: Entity): void => {
  for (const k of Object.keys(e.actor?.sheet.needs ?? {})) if (e.actor?.sheet.needs) e.actor.sheet.needs[k] = 0;
};
const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const v = find(sim, 'city');
check('a city', !!v);
/** Jumps `days` on and runs the next upkeep of the records. */
const later = (days: number): void => {
  sim.state.tick += Math.round(ticksPerHour(CONTENT) * 24 * days);
  sim.state.tick += CONTENT.rules.places.every - (sim.state.tick % CONTENT.rules.places.every) - 1;
  run(sim, 2);
};
if (v) {
  visit(sim, me, v);
  const loc = () => sim.state.locations.find((l) => l.name === v.name);
  for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
  const l = loc();
  const id = l?.id ?? -1;
  check('the city fills', !!l?.populated);
  later(0);
  const b = () => sim.state.ledger?.books[id];
  const stores = storesOf(sim.state, CONTENT, id);
  check('the city has a common store by its plaza and each quarter\'s', stores.length >= 1 && stores.length === (v.stores?.length ?? 1) && stores.every((s) => !!thingDef(CONTENT, s.def).store?.common), `${stores.length} stores of ${v.stores?.length}`);
  const folk = [...sim.state.entities.values()].filter((e): e is Entity => !!e.npc && e.npc.locationId === id && !e.dead);
  const inn = folk.find((e) => (CONTENT.roles[e.npc?.role ?? '']?.stock ?? []).some((s) => s.id === 'bread'));
  const st = inn ? storeNear(sim.state, CONTENT, id, inn.pos.x, inn.pos.y, true) : undefined;
  const goods = () => st?.stored ?? [];
  check('its store starts with a larder and silver', foodIn(CONTENT, goods()) > 0 && purseOf(sim.state, CONTENT, id) > 0, `${foodIn(CONTENT, goods())} food, ${purseOf(sim.state, CONTENT, id)} silver`);
  // Watched: a seller whose rack runs bare walks to the store and carries the bread back in hand.
  if (inn?.npc && inn.ai && st?.stored) {
    inn.npc.stock = inn.npc.stock.filter((s) => s.id !== 'bread');
    delete inn.errand;
    calm(inn);
    addItem(st.stored, 'bread', 10);
    const bread0 = countItem(st.stored, 'bread');
    sim.state.weather.time = 0.5;
    let walked = false;
    let held = false;
    for (let i = 0; i < 20 * 240 && countItem(inn.npc.stock, 'bread') === 0; i++) {
      sim.state.weather.time = 0.5;
      // (Thinking often: a chore starts on a roll of 1 in 20 each think, and an idle seller may think only every half minute.)
      if (!inn.ai.chore) inn.ai.think = Math.min(inn.ai.think, 10);
      busy(inn);
      run(sim, 1);
      walked ||= inn.ai.chore?.job === 'fetch' && inn.ai.chore.item === 'bread';
      held ||= walked && inn.actor?.weapon === 'bread';
    }
    check('a seller fetches bread from the store by hand to a bare rack', walked && held && countItem(inn.npc.stock, 'bread') > 0 && countItem(st.stored, 'bread') < bread0, `fetch ${walked}, in hand ${held}, rack ${countItem(inn.npc.stock, 'bread')},, store ${bread0} -> ${countItem(st.stored, 'bread')}`);
  } else check('a seller of bread by a store', false);
  // Unseen days are caught up: racks filled, farmers' grain and bread in, food eaten.
  if (inn?.npc) inn.npc.stock = inn.npc.stock.filter((s) => s.id !== 'bread');
  later(1);
  check('days nobody saw: a bare rack is filled again from the store', !!inn && countItem(inn.npc?.stock ?? [], 'bread') > 0, `rack bread ${countItem(inn?.npc?.stock ?? [], 'bread')}`);
  // Emptied of grain and bread, what a day later brings can only be the farmers' (the bakers may have baked it all by then).
  const loaves = (): number => storesOf(sim.state, CONTENT, id).reduce((n, s) => n + countItem(s.stored ?? [], 'grain') + countItem(s.stored ?? [], 'bread'), 0);
  for (const s of storesOf(sim.state, CONTENT, id)) if (s.stored) s.stored = s.stored.filter((x) => x.id !== 'grain' && x.id !== 'bread');
  // (At harvest time: early in the year the fields have nothing to give.)
  const today = sim.state.weather.day;
  for (let d = 0; d < 24 && harvest(sim.state.weather) < 1; d++) sim.state.weather.day++;
  // (Nobody eats that day: a crowded city would have had the lot.)
  const eats = G.eat;
  (G as { eat: number }).eat = 0;
  later(1);
  (G as { eat: number }).eat = eats;
  sim.state.weather.day = today;
  check('days nobody saw: farmers\' grain comes into the store', loaves() > 0, `${loaves()} grain and bread`);
  // Hunters bring their game home.
  const venison0 = countItem(goodsOf(sim.state, CONTENT, id), 'venison');
  sim.state.queues.places.push({ place: id, what: 'stocked', by: 'Tam', goods: [{ id: 'venison', count: 3 }] });
  run(sim, 1);
  check('a hunt brings its game into the store', countItem(goodsOf(sim.state, CONTENT, id), 'venison') >= venison0 + 3);
  check('hunting and mining errands bring home what they went for', !!CONTENT.errands['hunt']?.store?.includes('food') && !!CONTENT.errands['mine']?.store?.includes('material'));
  // A raid carries off a share of it, silver too.
  const all = (): number => goodsOf(sim.state, CONTENT, id).reduce((n, s) => n + s.count, 0);
  const before = all();
  const purse0 = purseOf(sim.state, CONTENT, id);
  sim.state.queues.places.push({ place: id, what: 'raided' });
  run(sim, 1);
  check('a raid takes a share of the store and its silver', all() < before && purseOf(sim.state, CONTENT, id) < purse0, `${before} -> ${all()}, silver ${purse0} -> ${purseOf(sim.state, CONTENT, id)}`);
  // An empty larder: food gets dear, folk go hungry and say so.
  const trader = folk.find((e) => e.npc?.role === 'trader') ?? folk[0];
  for (const s of storesOf(sim.state, CONTENT, id)) addItem(s.stored ?? [], 'bread', 200);
  run(sim, 1);
  const cheap = trader ? dearAt(sim.state, CONTENT, trader, 'bread') : 0;
  for (const s of storesOf(sim.state, CONTENT, id)) for (const g of [...(s.stored ?? [])]) if (CONTENT.items[g.id]?.category === 'food') removeItem(s.stored ?? [], g.id, g.count);
  run(sim, 1);
  const dear = trader ? dearAt(sim.state, CONTENT, trader, 'bread') : 0;
  check('bread grows dear when the larder is bare', dear > cheap && dear <= G.price[1], `${cheap.toFixed(2)} -> ${dear.toFixed(2)}`);
  // Nobody gains by emptying a rack and selling it straight back, at any charm.
  const asker = Object.values(sim.state.players).map((p) => sim.state.entities.get(p)).find((p) => p?.player);
  if (asker?.actor) {
    const gains: string[] = [];
    const level = asker.actor.sheet.skills.charisma.level;
    for (const lvl of [1, 5, 10]) for (const f of folk) for (const g of (f.npc?.stock ?? []).map((x) => ({ ...x }))) {
      asker.actor.sheet.skills.charisma.level = lvl;
      const price = (tradeView(ctx, f, asker).goods.find((x) => x.id === g.id)?.ask ?? 0) * g.count;
      removeItem(f.npc?.stock ?? [], g.id, g.count);
      addItem(bagOf(asker), g.id, g.count);
      const back = (tradeView(ctx, f, asker).bids[g.id] ?? 0) * g.count;
      removeItem(bagOf(asker), g.id, g.count);
      addItem(f.npc?.stock ?? [], g.id, g.count);
      if (back > price) gains.push(`${f.npc?.role} ${g.id} ${price} -> ${back}`);
    }
    asker.actor.sheet.skills.charisma.level = level;
    check('buying out a rack and selling it back never pays', gains.length === 0, gains.slice(0, 5).join('; '));
  }
  const hunger0 = trader?.actor?.sheet.needs?.hunger ?? 0;
  for (const g of sim.state.groups?.list ?? []) Object.assign(g, { lost: true, end: Number.MAX_SAFE_INTEGER });
  for (const f of folk) if (f.npc && CONTENT.roles[f.npc.role]?.yields) f.npc.role = 'trader';
  later(3);
  check('a dry larder is remembered and folk grow hungry', !!b()?.log.some((e) => e.what === 'hungry') && (trader?.actor?.sheet.needs?.hunger ?? 0) > hunger0);
  // Traders off a sky ship trade in the goods they carry (nothing out of thin air: a note with none brings none).
  const food = (): number => foodIn(CONTENT, goodsOf(sim.state, CONTENT, id));
  const lack = food();
  sim.state.queues.places.push({ place: id, what: 'skyTrade', by: 'Kestrel' });
  run(sim, 1); // (Someone may eat in that tick.)
  check('traders with no goods bring no food', food() <= lack, `${lack} -> ${food()}`);
  sim.state.queues.places.push({ place: id, what: 'skyTrade', by: 'Kestrel', goods: [{ id: 'bread', count: 6 }] });
  run(sim, 1);
  check('traders bring the food they carry into the store', food() > lack, `${lack} -> ${food()}`);
  // A smith out of bars fetches them from the store, then forges from the rack.
  const smith = folk.find((e) => e.npc?.role === 'smith');
  const at = CONTENT.recipes['make:helm:iron']?.at;
  const anvil = smith ? [...sim.state.entities.values()].find((o) => o.site === id && thingDef(CONTENT, o.def).workplace === at) : undefined;
  const sst = smith ? storeNear(sim.state, CONTENT, id, smith.pos.x, smith.pos.y, true) : undefined;
  if (smith?.npc && smith.actor && smith.ai && anvil && sst?.stored) {
    smith.npc.stock = smith.npc.stock.filter((s) => s.id !== 'ironBar' && !s.id.startsWith('gear:'));
    // Their rack has all else it keeps, so the bars are what they go for.
    for (const [k, n] of rackWants(CONTENT, smith)) if (k !== 'ironBar' && !k.startsWith('gear:')) addItem(smith.npc.stock, k, Math.max(0, n - countItem(smith.npc.stock, k)));
    for (const [k] of rackWants(CONTENT, smith)) if (k.startsWith('gear:')) removeItem(sst.stored, k, countItem(sst.stored, k));
    smith.actor.working = undefined;
    delete smith.errand;
    calm(smith);
    // At the smithy and minded to work: mending the town's burnt walls or the day's talk could keep them away for hours.
    if (smith.ai.likes) smith.ai.likes['chores'] = 9;
    const shop = smith.npc.haunts['smithy'];
    if (shop) [smith.pos, smith.z] = [{ ...shop }, sim.tiles.ground(shop.x, shop.y)];
    addItem(sst.stored, 'ironBar', 9);
    const bars = countItem(sst.stored, 'ironBar');
    sim.state.weather.time = 0.5;
    let fetched = false;
    // (The least it held: the smith works meanwhile, and new bars may come in the same day.)
    let least = bars;
    // Long enough for the 1-in-20 chore roll to come up whatever the dice did before (other ways win most thinks).
    for (let i = 0; i < 20 * 1200 && countItem(smith.npc.stock, 'ironBar') === 0; i++) {
      sim.state.weather.time = 0.5;
      if (!smith.ai.chore) smith.ai.think = Math.min(smith.ai.think, 10);
      busy(smith);
      run(sim, 1);
      least = Math.min(least, countItem(sst.stored, 'ironBar'));
      fetched ||= smith.ai.chore?.job === 'fetch' && smith.ai.chore.item === 'ironBar' && smith.actor.weapon === 'ironBar';
    }
    check('a smith out of bars carries them from the store to the rack', fetched && countItem(smith.npc.stock, 'ironBar') > 0 && least < bars, `carried ${fetched}, rack ${countItem(smith.npc.stock, 'ironBar')}, store ${countItem(sst.stored, 'ironBar')}/${bars}`);
    smith.pos = { x: anvil.pos.x + 0.6, y: anvil.pos.y };
    smith.z = anvil.z;
    smith.actor.working = undefined;
    crafterWork(ctx, smith);
    check('then forges from the rack', !!smith.actor.working);
  } else check('a smith in the city by a store', false);
  // The innkeeper bakes the farmers' grain into bread by the hearth.
  const keeper = folk.find((e) => e.npc?.role === 'innkeeper');
  const hearth = keeper ? [...sim.state.entities.values()].find((o) => o.site === id && o.def === 'hearth' && Math.hypot(o.pos.x - (keeper.npc?.haunts['tavern']?.x ?? 0), o.pos.y - (keeper.npc?.haunts['tavern']?.y ?? 0)) < 20) : undefined;
  if (keeper?.npc && keeper.actor && hearth) {
    keeper.npc.stock = keeper.npc.stock.filter((s) => s.id !== 'bread');
    addItem(keeper.npc.stock, 'grain', 6);
    keeper.pos = { x: hearth.pos.x + 0.8, y: hearth.pos.y };
    keeper.z = hearth.z;
    keeper.actor.working = undefined;
    crafterWork(ctx, keeper);
    const job = keeper.actor.working as { recipe: string } | undefined;
    check('the innkeeper bakes grain into bread by the hearth', job?.recipe === 'bake', `${job?.recipe}`);
  } else check('an innkeeper by a hearth', false, `${!!keeper} ${!!hearth}`);
  // Days nobody saw: makers make what the store is short of from what it holds (the innkeeper's bread from the farmers' grain).
  const kst = keeper ? storeNear(sim.state, CONTENT, id, keeper.npc?.home.x ?? keeper.pos.x, keeper.npc?.home.y ?? keeper.pos.y) : undefined;
  if (kst?.stored) {
    kst.stored = kst.stored.filter((s) => !(CONTENT.items[s.id]?.category === 'food') && s.id !== 'grain');
    addItem(kst.stored, 'grain', 30);
    later(1);
    check('days nobody saw: the innkeeper bakes the store\'s grain into bread', countItem(kst.stored, 'grain') < 30, `grain 30 -> ${countItem(kst.stored, 'grain')}, bread ${countItem(kst.stored, 'bread')}`);
  } else check('a store by the innkeeper', false);
  // Food sold to a townsperson past what they eat goes to the town's larder, carried there by hand.
  const seller = folk.find((e) => e.npc && !e.dead && storeNear(sim.state, CONTENT, id, e.pos.x, e.pos.y, true) && e !== keeper);
  const sst2 = seller ? storeNear(sim.state, CONTENT, id, seller.pos.x, seller.pos.y, true) : undefined;
  if (seller?.actor && sst2?.stored) {
    while (isNight(CONTENT.rules.day, sim.state.weather)) run(sim, 10);
    // Face to face, as a sale is (a seller standing far from anyone rests, and a resting mind does nothing).
    me.pos = { x: seller.pos.x + 1, y: seller.pos.y };
    me.z = seller.z;
    // One who puts chores first (likes are rolled per person, and one who'd rather stand about may never get to it).
    if (seller.ai?.likes) seller.ai.likes['chores'] = 9;
    // (none there yet: what the others eat of it would hide what is carried in)
    sst2.stored = sst2.stored.filter((g) => g.id !== 'bread');
    addItem(bagOf(me), 'bread', 6);
    barter(ctx, seller, me, [{ id: 'bread', count: 6 }], []);
    const inBag = countItem(bagOf(seller), 'bread');
    const store0 = countItem(sst2.stored, 'bread');
    for (let t = 0; t < 20 * 300 && countItem(sst2.stored, 'bread') <= store0; t++) {
      if (seller.ai && !seller.ai.chore) seller.ai.think = Math.min(seller.ai.think, 10);
      busy(seller);
      run(sim, 1);
    }
    check('bread sold to a townsperson goes in their bag, and what they won\'t eat is carried to the store', inBag >= 6 && countItem(sst2.stored, 'bread') > store0, `bag ${inBag}, store ${store0} -> ${countItem(sst2.stored, 'bread')}`);
  } else check('a townsperson by a store', false);
  // Hungry with an empty bag: they walk to the store, take a portion or two by hand and eat; nobody leaves for the wilds unfed.
  const larder = stores.find((o) => sim.state.entities.has(o.id));
  const poor = [...sim.state.entities.values()].find((e) => e.npc?.locationId === id && !e.dead && !e.errand && !e.actor?.working && larder && Math.hypot(e.pos.x - larder.pos.x, e.pos.y - larder.pos.y) < 60);
  if (larder?.stored && poor?.actor && poor.ai) {
    addItem(larder.stored, 'bread', 6);
    poor.actor.inventory = poor.actor.inventory.filter((it) => CONTENT.items[it.id]?.category !== 'food');
    calm(poor);
    (poor.actor.sheet.needs ??= {}).hunger = 0.7;
    const out = provisioned(ctx, poor);
    const food0 = foodIn(CONTENT, goodsOf(sim.state, CONTENT, id, true));
    let went = false;
    for (let t = 0; t < 2400 && (poor.actor.sheet.needs.hunger ?? 0) > 0.5; t++) {
      if (t % 20 === 0) busy(poor);
      run(sim, 1);
      went ||= poor.ai.chore?.job === 'feed';
    }
    check('a hungry townsperson fetches food from the store and eats it', went && (poor.actor.sheet.needs.hunger ?? 1) < 0.5 && foodIn(CONTENT, goodsOf(sim.state, CONTENT, id, true)) < food0, `went ${went}, hunger ${poor.actor.sheet.needs.hunger}, store ${food0} -> ${foodIn(CONTENT, goodsOf(sim.state, CONTENT, id, true))}`);
    check('and does not set out on a trip with an empty bag while there is food', !out);
  } else check('a townsperson near a store', false);
  // A caravan setting out from here takes its goods out of the town's stores: nothing made from nothing.
  const all0 = goodsOf(sim.state, CONTENT, id, true).reduce((n, s) => n + s.count, 0);
  const g = { id: 77, kind: 'caravan', journey: 'haul', name: 'test carts', home: { ...l!.pos }, needs: {} } as unknown as Group;
  loadCargo(ctx, g);
  const took = (g.cargo ?? []).reduce((n, s) => n + s.count, 0);
  check('a caravan loads its cargo out of its home town\'s stores', took > 0 && goodsOf(sim.state, CONTENT, id, true).reduce((n, s) => n + s.count, 0) === all0 - took, `${took} taken, ${all0} -> ${goodsOf(sim.state, CONTENT, id, true).reduce((n, s) => n + s.count, 0)}`);
  // Better-made goods are the same goods: they fill a shortage and are worth more in one.
  const short = shortage(CONTENT, [], { folk: [], want: new Map([['cloth', 16]]), larder: 0 }, 'cloth^fine');
  const filled = shortage(CONTENT, [{ id: 'cloth^fine', count: 16 }], { folk: [], want: new Map([['cloth', 16]]), larder: 0 }, 'cloth');
  check('fine cloth is wanted where cloth is, and fills the want', short.want === 16 && short.have === 0 && filled.have === 16, JSON.stringify([short, filled]));
  const chest = stores[0]?.stored;
  if (chest) {
    chest.push({ id: 'cloth^fine', count: 5 });
    const had = countKind(chest, 'cloth');
    const out: { id: string; count: number }[] = [];
    const got = takeFrom(sim.state, CONTENT, id, 'cloth', 999, out);
    check('taken out plain first, every grade kept as it is', got >= had && countKind(chest, 'cloth') === 0 && out.some((x) => x.id === 'cloth^fine' && x.count >= 5), JSON.stringify(out));
  }
  check('the store stays small', JSON.stringify(goods()).length < 2000, `${JSON.stringify(goods()).length} bytes`);
}
if (failures() > 0) throw new Error(`${failures()} town store check(s) failed`);
