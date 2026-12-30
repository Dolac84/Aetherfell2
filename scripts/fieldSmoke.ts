// FIELDS: farmers reap ripe wheat with a sickle in hand, pick up the grain and carry the sheaves to the store, and sow the bare rows again with grain in hand; fire burns rows to stubble and cuts the bread brought in while nobody watched.
import { check, failures, find, run, visit, world } from './siteKit';
import { spawner } from './smokeKit';
import { CONTENT, hauntNow } from '../src/content';
import { TILES, tileCode } from '../src/content/tiles';
import { sowing } from '../src/sim/places/placeGoods';
import { bookHere } from '../src/sim/homes';
import { hauntSpot } from '../src/sim/world/haunts';
import { storeNear } from '../src/sim/stores';
import { lookAtGroups } from '../src/sim/groupSystem';
import { GROUP_WAYS } from '../src/sim/simLoop';
import type { Entity, SimContext } from '../src/types';
import { GROUND_Z, addItem, countItem } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const v = find(sim, 'farmstead') ?? find(sim, 'village');
sim.state.weather.day = 13; // harvest time
if (v) visit(sim, me, v);
const l = v ? sim.state.locations.find((x) => x.name === v.name) : undefined;
for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(sim, 1);
check('a farm', !!l?.populated && !!v);
// Travelling groups kept far off, so none walks into the fields.
lookAtGroups(ctx, GROUP_WAYS);
for (const g of sim.state.groups?.list ?? []) if (l) g.home = g.from = g.to = { x: l.pos.x + 9000, y: l.pos.y };
const WHEAT = tileCode('wheat');
const fields = v?.fields ?? [];
const at = (x: number, y: number): number => ctx.matter.kind(x, y, GROUND_Z);
const crops: { x: number; y: number }[] = [];
for (const f of fields) for (let y = f.y0; y <= f.y1; y++) for (let x = f.x0; x <= f.x1; x++) if (at(x, y) === WHEAT) crops.push({ x, y });
check('the farm has fields of standing wheat in rows', fields.length >= 2 && crops.length > fields.length * 20, `${fields.length} fields, ${crops.length} wheat`);
const inField = (p: { x: number; y: number }): boolean => fields.some((f) => p.x >= f.x0 - 0.5 && p.x <= f.x1 + 1.5 && p.y >= f.y0 - 0.5 && p.y <= f.y1 + 1.5);
const folk = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.npc?.locationId === l?.id && !e.dead && !!e.ai);
const farmer = folk().find((e) => e.npc?.role === 'farmer');
const book0 = () => (l ? sim.state.ledger?.books[l.id] : undefined);
if (v && farmer?.npc) {
  const spot = hauntSpot(ctx, v, 'field', farmer.npc.home);
  check('a farmer\'s field work is out among the crops', !!spot && inField(spot));
  // A morning: the farmer goes out into the fields.
  sim.state.weather.time = 0.3;
  // A morning their round takes them to the field (some mornings it is the edge of the farm).
  for (let d = 0; d < 12 && hauntNow(CONTENT, sim.state, farmer) !== 'field'; d++) sim.state.weather.day++;
  let out = false;
  for (let i = 0; i < 20 * 120 && !out; i++) {
    sim.state.weather.time = 0.3;
    run(sim, 1);
    out = inField(farmer.pos);
  }
  check('in the morning the farmer is out in the fields', out, `${farmer.pos.x.toFixed(0)},${farmer.pos.y.toFixed(0)} doing ${farmer.ai?.doing} errand ${!!farmer.errand} chore ${JSON.stringify(farmer.ai?.chore)} tend ${farmer.ai?.tend?.job} bag ${JSON.stringify(farmer.actor?.inventory)}`);
  // Out there they reap: sickle in hand, swings at the wheat, the grain picked up, the sheaves carried to the store.
  const st = l ? storeNear(sim.state, CONTENT, l.id, l.pos.x, l.pos.y, true) : undefined;
  check('the farm has a common store standing', !!st?.stored);
  const g0 = countItem(st?.stored ?? [], 'grain');
  const reaped0 = crops.filter((p) => at(p.x, p.y) === tileCode('reaped')).length;
  let sickle = false;
  let swung = false;
  let picked = false;
  let reaped = reaped0;
  let carried = false;
  for (let i = 0; i < 20 * 600 && !(carried && countItem(st?.stored ?? [], 'grain') > g0); i++) {
    sim.state.weather.time = 0.3;
    run(sim, 1);
    sickle ||= farmer.actor?.weapon === 'sickle';
    swung ||= sickle && !!farmer.actor?.swing;
    // (Counted at its most: they sow the first rows again while still reaping.)
    if (i % 20 === 0) reaped = Math.max(reaped, crops.filter((p) => at(p.x, p.y) === tileCode('reaped')).length);
    picked ||= countItem(farmer.actor?.inventory ?? [], 'grain') > 0;
    carried ||= farmer.ai?.chore?.job === 'haul' && farmer.actor?.weapon === 'grain';
  }
  check('the farmer takes the sickle in hand and swings it at the wheat', sickle && swung);
  check('reaped wheat leaves bare earth, and the farmer picks up the grain', reaped > reaped0 && picked, `${reaped0} -> ${reaped} reaped`);
  check('the farmer carries a sheaf in hand to the store and puts the grain in', carried && countItem(st?.stored ?? [], 'grain') > g0, `carried ${carried}, store grain ${g0} -> ${countItem(st?.stored ?? [], 'grain')}`);
  check('the reaped rows are kept to sow again', (book0()?.burnt?.length ?? 0) >= 5 && !book0()?.log.some((e) => e.what === 'burnt'));
}

const book = l ? bookHere(sim.state, CONTENT, l) : undefined;
const c = crops[Math.floor(crops.length / 2)];
if (l && book && c) {
  sim.state.weather.time = 0.5;
  // Wheat burns out to stubble; the farm keeps the spot to sow again.
  ctx.matter.set('fuel', c.x, c.y, GROUND_Z, 1);
  ctx.matter.set('fire', c.x, c.y, GROUND_Z, 100);
  run(sim, 3);
  const s = book.burnt ?? [];
  check('burnt wheat is stubble, and the farm keeps the row to sow again', at(c.x, c.y) === tileCode('stubble') && s.some((_, i) => i % 5 === 0 && s[i] === c.x && s[i + 1] === c.y && s[i + 4] === tileCode('furrow')) && sowing(CONTENT, book) >= 1, `${TILES[at(c.x, c.y)]?.name}`);
  // The store's bread: a day with the fields standing against a day with them burnt.
  const st = storeNear(sim.state, CONTENT, l.id, l.pos.x, l.pos.y, true);
  const sg = st?.stored ?? [];
  const bread = (): number => countItem(sg, 'bread');
  const day = (): number => {
    const was = bread();
    if (st) st.fed = sim.state.tick - Math.round((CONTENT.rules.day.minutes * 60 * 20) * 2);
    run(sim, CONTENT.rules.places.every + 1);
    return bread() - was;
  };
  const kept = book.burnt;
  delete book.burnt;
  const standing = day();
  book.burnt = Array.from({ length: 60 }, (_, i) => [c.x + 900 + i, c.y, GROUND_Z, 0, tileCode('furrow')]).flat();
  const burnt = day();
  book.burnt = kept;
  check('days nobody saw: with its fields burnt the farm brings in less bread', burnt < standing - 1, `${standing} vs ${burnt} bread in two days`);
  // Sown again from the store's grain: a farmer comes and sows the row, which will sprout and ripen.
  book.burnt = [c.x, c.y, GROUND_Z, 0, tileCode('furrow')];
  addItem(sg, 'grain', 6);
  const grain = countItem(sg, 'grain');
  book.mendAt = sim.state.tick;
  let sower = false;
  let seed = false;
  // One of the farm's folk near the row, at midday with nothing else on, whatever became of the day before.
  const hand = folk().find((e) => e.npc?.role === 'farmer') ?? folk()[0];
  const free = (): void => {
    sim.state.weather.time = 0.5;
    for (const k of Object.keys(hand?.actor?.sheet.needs ?? {})) if (hand?.actor?.sheet.needs) hand.actor.sheet.needs[k] = 0;
  };
  if (hand?.ai) {
    hand.pos = { x: c.x + 4, y: c.y + 0.5 };
    hand.z = hand.prevZ = sim.tiles.ground(hand.pos.x, hand.pos.y);
    [hand.ai.mode, hand.ai.target] = ['idle', null];
    delete hand.ai.tend;
    delete hand.errand;
  }
  for (let i = 0; i < 20 * 150 && at(c.x, c.y) !== tileCode('furrow'); i++) {
    free();
    run(sim, 1);
    sower ||= folk().some((e) => e.ai?.tend?.job === 'sow');
    seed ||= folk().some((e) => e.ai?.tend?.job === 'sow' && e.actor?.weapon === 'grain');
  }
  check('someone fetches grain from the store and sows the row with it in hand', sower && seed && at(c.x, c.y) === tileCode('furrow') && countItem(sg, 'grain') <= grain - 1, `${TILES[at(c.x, c.y)]?.name}, seed in hand ${seed}, grain ${countItem(sg, 'grain')}/${grain}`);
  const F = TILES[tileCode('furrow')];
  const S = TILES[tileCode('sprouts')];
  check('a sown furrow sprouts, and the shoots ripen to wheat', F?.later?.into === tileCode('sprouts') && S?.later?.into === WHEAT);
}

// A raider set on the farm puts its fields to the torch.
const raidAt = crops[crops.length - 1];
if (l && raidAt) {
  const { spawn } = spawner(sim);
  // The farm's folk fled indoors, nobody about to fight: the raider turns to burning.
  for (const e of folk()) sim.state.entities.delete(e.id);
  const raider = spawn('raider', raidAt.x + 0.5, raidAt.y + 1.5, {});
  if (raider.ai) {
    raider.ai.raid = { until: sim.state.tick + 20 * 120, off: { x: raidAt.x, y: raidAt.y + 30 } };
    raider.ai.home = { x: raidAt.x + 0.5, y: raidAt.y + 0.5 };
  }
  me.pos = { x: raidAt.x, y: raidAt.y - 60 };
  let lit = false;
  for (let i = 0; i < 20 * 90 && !lit; i++) {
    run(sim, 1);
    for (const f of fields) for (let y = f.y0; y <= f.y1 && !lit; y++) for (let x = f.x0; x <= f.x1 && !lit; x++) lit = ctx.matter.get('fire', x, y, GROUND_Z) > 0 || at(x, y) === tileCode('stubble') && !(c && x === c.x && y === c.y);
  }
  check('a raider on the farm sets the wheat alight', lit);
}

// Anyone can reap ripe wheat (a sickle best) for grain, and bake grain into bread at a fire.
const W = TILES[WHEAT];
check('reaped, ripe wheat gives grain and leaves bare earth to sow again', W?.yield?.loot === 'yield.grain' && W.breaksInto === tileCode('reaped') && !!CONTENT.loot['yield.grain']?.entries.some((e) => e.item === 'grain'));
check('grain bakes into bread at a fire', !!Object.values(CONTENT.recipes).some((r) => r.makes.item === 'bread' && r.heat && r.takes.some((t) => t.tag === 'grain')));
if (failures() > 0) throw new Error(`${failures()} field check(s) failed`);
