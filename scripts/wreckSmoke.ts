// SHIPWRECKS: a ship whose envelope is torn or burnt away comes down; a hard landing or a hillside batters its hull; a storm shoves and presses it; a wrecked company's ship stays where it fell and its hands keep their goods
import { check, failures, openSpot, run as step, world } from './matterKit';
import { CONTENT, thingDef } from '../src/content';
import { rainAt } from '../src/content/skyWeather';
import { buildCraft } from '../src/sim/craft/craftBuild';
import { liftLeft } from '../src/sim/craft/craftWreck';
import type { Entity, SimContext, SimEvent } from '../src/types';
import { addItem, bagOf, countItem } from '../src/types';

const { sim, me } = world();
const s = sim.state;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
// Wild beasts are kept off: one that charges you breaks off your work.
const run = (sec: number): SimEvent[] => {
  const out: SimEvent[] = [];
  for (let t = Math.round(sec / ctx.dt); t > 0; t -= 20) {
    for (const o of ctx.query.near(me.pos.x, me.pos.y, 40)) if (o.ai && !o.npc && !o.crew && o !== me) s.entities.delete(o.id);
    out.push(...step(sim, Math.min(20, t)));
  }
  return out;
};
const stand = (x: number, y: number): void => {
  me.pos.x = x;
  me.pos.y = y;
  me.z = me.prevZ = sim.tiles.ground(x, y);
};

const listOf = (): NonNullable<typeof s.groups>['list'] => s.groups?.list ?? [];
delete s.groups;
run(5);
const fleets = listOf().filter((f) => CONTENT.groups[f.kind]?.ship);
const home = openSpot(sim, 300, -300);
stand(home.x, home.y);
for (const f of fleets) Object.assign(f, { stage: 'there', from: { x: home.x + 4000, y: home.y }, to: { x: home.x + 4000, y: home.y }, start: s.tick, end: s.tick + 99999 });
const trader = fleets.find((f) => f.kind === 'traders');
if (!trader) throw new Error('no traders');
Object.assign(trader, { stage: 'out', journey: 'trade', from: { x: me.pos.x + 60, y: me.pos.y }, to: { x: me.pos.x + 60, y: me.pos.y + 900 }, start: s.tick, end: s.tick + 99999 });
run(2);
const ship = trader.live?.[0] !== undefined ? s.entities.get(trader.live[0]) : undefined;
const cd = ship ? thingDef(CONTENT, ship.def).craft : undefined;
if (!ship?.craft || !cd?.lift) throw new Error('no trader ship near');
const hands = (): Entity[] => [...s.entities.values()].filter((o) => o.crew?.craft === ship.id);
const crew = hands();
const goods = (): number => crew.reduce((n, h) => n + bagOf(h).reduce((m, x) => m + x.count, 0), 0);
run(6);
const z0 = ship.z;
check('a trader\'s ship flies with its whole envelope', liftLeft(ctx, ship, cd) > 0.99 && crew.length > 0 && goods() > 0, `lift ${liftLeft(ctx, ship, cd).toFixed(2)}, ${crew.length} hands, ${goods()} goods`);

// Its envelope is torn open by heavy blows (the effects queue reaches the cells of a moving frame).
const cloth = cd.hull.filter((b) => b.mat === cd.lift?.mat && b.shape);
const ca = Math.cos(ship.angle);
const sa = Math.sin(ship.angle);
for (let i = 0; i < cloth.length; i += 4) {
  const b = cloth[i];
  if (!b) continue;
  const dx = b.from[0] - cd.pivot[0];
  const dy = b.from[1] - cd.pivot[1];
  s.queues.effects.push({ target: { kind: 'area', x: ship.pos.x + dx * ca - dy * sa, y: ship.pos.y + dx * sa + dy * ca, z: ship.z + b.from[2] + 0.25, radius: 0.8 }, effects: [{ type: 'damage', amount: 900, kind: 'blunt' }], source: null, from: null });
}
run(3);
const torn = liftLeft(ctx, ship, cd);
check('blows tear its envelope away cell by cell', torn < cd.lift.keep, `lift ${torn.toFixed(2)} of ${cloth.length} cloth cells`);
const w0 = ship.craft.whole ?? 1;
let low = ship.z;
let hit = 0;
for (let t = 0; t < 90 && !hit; t++) {
  const seen = run(1);
  low = Math.min(low, ship.z);
  hit += seen.filter((e) => e.type === 'impact' && e.entity === ship.id).length;
}
const ground = sim.tiles.ground(ship.pos.x, ship.pos.y);
check('with too little envelope left it comes down, its crew unable to hold it', low < z0 - 5 && ship.z - ground < cd.clearance + 2, `from ${z0.toFixed(1)} to ${ship.z.toFixed(1)} over ground ${ground.toFixed(1)}`);
run(3);
check('it strikes the ground hard: a crash the world hears that breaks hull cells where it struck', hit > 0 && (ship.craft.whole ?? 1) < w0 - 0.002, `${hit} impacts, whole ${w0.toFixed(3)} -> ${(ship.craft.whole ?? 1).toFixed(3)}`);
check('a wreck: the company is lost, the ship stays where it fell, its hands are their own folk again with their goods on them', !!trader.lost && s.entities.has(ship.id) && hands().length === 0 && crew.filter((h) => !h.dead).every((h) => !h.crew) && goods() > 0, `lost ${trader.lost}, ${hands().length} still crew, ${goods()} goods`);

// Its horn tells you so: it does not set out, and says where it lies.
ship.craft.deed = 'test';
me.pos = { x: ship.pos.x - 150, y: ship.pos.y };
ship.craft.goal = null;
s.queues.calls.push({ thing: ship.def, x: me.pos.x, y: me.pos.y, by: me.id, horn: 'horn#test' });
const heard = run(0.2).filter((e) => e.type === 'notice').map((e) => (e.type === 'notice' ? e.text : ''));
check('the horn of a wrecked ship says it lies broken and where, and it stays', heard.some((x) => x.includes('lies broken') && x.includes('to the east')) && !ship.craft.goal, heard.join(' | '));

// Cloth and planks put it right where it lies: the sail from the ground beside it, the hull from its deck.
me.player!.cheats = { ...(me.player!.cheats ?? {}), god: true };
const hold = me.actor!.inventory;
const work = (recipe: string, sec: number): string[] => {
  const words: string[] = [];
  me.actor!.sheet.known = [...(me.actor!.sheet.known ?? []), recipe];
  words.push(...step(sim, 1, () => ({ craft: recipe })).flatMap((e) => (e.type === 'notice' ? [e.text] : [])));
  words.push(...run(sec).flatMap((e) => (e.type === 'notice' ? [e.text] : [])));
  return words;
};
const beside = openSpot(sim, ship.pos.x - me.pos.x, ship.pos.y - me.pos.y);
stand(beside.x, beside.y);
hold.length = 0;
addItem(hold, 'cloth', 40);
addItem(hold, 'plank', 60);
check('far from any ship there is nothing to patch', Math.hypot(beside.x - ship.pos.x, beside.y - ship.pos.y) < 40 || work('patchSail', 0.2).some((x) => x.includes('beside one')));
const by = { x: ship.pos.x - Math.sin(ship.angle) * 5.5, y: ship.pos.y + Math.cos(ship.angle) * 5.5 };
stand(by.x, by.y);
const bare = liftLeft(ctx, ship, cd);
let words = work('patchSail', 3.9);
run(0.5);
const once = liftLeft(ctx, ship, cd);
// (Held to the spot: a boar or a passing hand can shove the mender out of reach.)
const mend = (sec: number, x: number, y: number, z: number): void => {
  for (let i = 0; i < sec; i++) {
    Object.assign(me.pos, { x, y });
    me.z = me.prevZ = z;
    words.push(...run(1).flatMap((e) => (e.type === 'notice' ? [e.text] : [])));
  }
};
mend(150, by.x, by.y, me.z);
check('one load of cloth closes some of the tears, and work goes on load after load until the sail is whole', once >= bare && liftLeft(ctx, ship, cd) > 0.98 && countItem(hold, 'cloth') < 40 && words.some((x) => x.includes('last of it')), `${bare.toFixed(2)} -> ${once.toFixed(2)} -> ${liftLeft(ctx, ship, cd).toFixed(2)}, ${40 - countItem(hold, 'cloth')} cloth, ${words.join(' | ')}`);
me.pos = { x: ship.pos.x, y: ship.pos.y };
me.z = me.prevZ = s.volume.standAt(ship.pos.x, ship.pos.y, ship.z + 3, 1.75);
run(0.5);
words = work('patchHull', 1);
mend(119, ship.pos.x, ship.pos.y, me.z);
check('planks mend the broken hull from aboard', (ship.craft.whole ?? 0) > 0.98 && countItem(hold, 'plank') < 60, `whole ${(ship.craft.whole ?? 0).toFixed(2)}, ${60 - countItem(hold, 'plank')} planks, ${words.join(' | ')}`);
me.pos = { x: ship.pos.x - 150, y: ship.pos.y };
me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
s.queues.calls.push({ thing: ship.def, x: me.pos.x, y: me.pos.y, by: me.id, horn: 'horn#test' });
const from = { ...ship.pos, z: ship.z };
run(40);
check('mended, it rises and comes when its horn is blown', Math.hypot(ship.pos.x - from.x, ship.pos.y - from.y) > 40, `moved ${Math.hypot(ship.pos.x - from.x, ship.pos.y - from.y).toFixed(0)} m, up ${(ship.z - from.z).toFixed(0)}`);

// A storm: under heavy rain the downdraught presses a ship down that holds its height in dry air.
s.weather.hold = 1;
let wet: { x: number; y: number } | null = null;
for (let i = 0; i < 4000 && !wet; i++) {
  const x = home.x + ((i * 7919) % 6000) - 3000;
  const y = home.y + ((i * 104729) % 6000) - 3000;
  if (rainAt(CONTENT.sky, s.weather, x, y) > 0.6) wet = { x, y };
}
const dry = wet;
const drop = (at: { x: number; y: number }, hold: number): number => {
  s.weather.hold = hold;
  stand(at.x + 30, at.y);
  run(1);
  const g = sim.tiles.ground(at.x, at.y);
  const e = buildCraft(ctx, 'skyCog', at.x, at.y, g + 25, 0);
  if (!e) return NaN;
  run(0.5);
  const a = e.z;
  run(2);
  const d = a - e.z;
  s.entities.delete(e.id);
  s.volume.dropFrame(e.id);
  return d;
};
if (wet && dry) {
  const dd = drop(dry, 0);
  const dw = drop(wet, 1);
  check('a storm presses a ship down where the same spot in dry air leaves it be', dw > dd + 1, `dry ${dd.toFixed(2)} m, storm ${dw.toFixed(2)} m in 2 s`);
} else check('a storm somewhere to try', false, `${!!wet} ${!!dry}`);

if (failures() > 0) throw new Error(`${failures()} wreck check(s) failed`);
