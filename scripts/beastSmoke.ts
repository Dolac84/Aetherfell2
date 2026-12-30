// LIFE IN THE SEA: the serpent hears a hull and sees her lamps, breaks her open and takes a thrown meal instead; blood draws the shark; seals bask and slip away; gulls show where the fish run; haunted water costs the towns their boats and they ask for its death
import { check, failures, world } from './matterKit';
import { openSea } from './seaKit';
import { herdLeft, herdTake } from '../src/sim/herds';
import { shoalsNear } from '../src/sim/shoals';
import { castAway, peril, takenBy } from '../src/sim/adrift';
import { sits } from '../src/sim/craft/floating';
import { CONTENT, thingDef } from '../src/content';
import type { Creature, Entity, Group, InputSnapshot, SimContext, SimEvent } from '../src/types';
import { emptyInput } from '../src/types';

const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const s = sim.state;
let seq = 0;
const run = (ticks: number, each?: () => void, input?: Partial<InputSnapshot>): SimEvent[] => {
  const seen: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    each?.();
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, 0), ...input } });
    seen.push(...sim.step());
    me.hp = me.maxHp;
  }
  return seen;
};
const put = (x: number, y: number, z: number): void => {
  Object.assign(me.pos, { x, y });
  Object.assign(me.prev, { x, y });
  me.z = me.prevZ = z;
  me.vel.x = me.vel.y = me.vz = 0;
};
const calm = (): void => {
  s.weather.wind = { x: 0, y: 0 };
  s.weather.windTarget = { x: 0, y: 0 };
};
const open = openSea(sim, 9, 150);
const clear = (): void => {
  for (const e of [...s.entities.values()]) if (!e.player && (e.ai || e.craft || e.item || e.def === 'campfire')) s.entities.delete(e.id);
};
const launch = (kind: string, x: number, y: number): Entity => {
  const d = thingDef(CONTENT, kind);
  const e = ctx.spawn(kind, x, y, { angle: 0, z: -(d.craft?.float?.draught ?? 1) });
  const f = d.craft?.float;
  if (f) e.z = e.prevZ = sits(e, f);
  return e;
};
calm();
put(open.x, open.y, 40);
s.weather.time = 0.45;
for (let k = 0; k < 20; k++) run(5, () => put(open.x, open.y, 30));
clear();
const over = (e: Entity): (() => void) => () => { calm(); put(e.pos.x, e.pos.y, 60); };

{
  const w = ctx.spawn('seaSerpent', open.x, open.y, { z: -5 }) as Creature;
  let [low, high, far] = [Infinity, -Infinity, 0];
  const from = { ...w.pos };
  run(900, () => {
    calm();
    put(open.x, open.y, 60);
    low = Math.min(low, w.z);
    high = Math.max(high, w.z + 1.6);
    far = Math.max(far, Math.hypot(w.pos.x - from.x, w.pos.y - from.y));
  });
  check('the serpent roams its water, deep and then with its back out of it', far > 15 && low < -5 && high > 0.2, `${far.toFixed(0)} m, ${low.toFixed(1)}..${high.toFixed(1)}`);
  clear();
}
{
  // Where the fish run: gulls let loose a way off come and wheel over them.
  let at = { ...open };
  for (let k = 0; k < 400 && !shoalsNear(ctx, at.x, at.y, 90).length; k++) at = { x: open.x + ((k % 20) - 10) * 40, y: open.y + (Math.floor(k / 20) - 10) * 40 };
  for (let k = 0; k < 10; k++) run(5, () => put(at.x, at.y, 40));
  clear();
  const shoal = shoalsNear(ctx, at.x, at.y, 90)[0];
  if (!shoal) throw new Error('no shoal');
  const birds = [0, 1, 2, 3].map((i) => ctx.spawn('gull', shoal.x + 50 + i * 2, shoal.y + i, { z: 9 }));
  const away = (): number => birds.reduce((n, b) => n + Math.hypot(b.pos.x - shoal.x, b.pos.y - shoal.y), 0) / birds.length;
  let near = Infinity;
  run(900, () => { put(shoal.x, shoal.y, 60); near = Math.min(near, away()); });
  check('gulls gather over a shoal and show where it runs', near < 25, `${near.toFixed(0)} m`);
  clear();
}
{
  // A beach with the sea by it: a seal asleep on the sand slips in when somebody comes.
  let spot: { x: number; y: number } | null = null;
  for (let d = 150; d < 4000 && !spot; d += 6) for (let a = 0; a < 6.28 && !spot; a += 0.4) {
    const [x, y] = [open.x + Math.cos(a) * d, open.y + Math.sin(a) * d];
    const wet = (k: number): boolean => sim.terrain.ground(x + Math.cos(a + k) * 12, y + Math.sin(a + k) * 12) < -1.6;
    if (sim.terrain.ground(x, y) > 0.3 && sim.terrain.ground(x, y) < 1.2 && [0, 1.6, 3.1, 4.7].some(wet)) spot = { x, y };
  }
  if (!spot) throw new Error('no beach');
  const { x, y } = spot;
  for (let k = 0; k < 20; k++) run(5, () => put(x, y + 40, 30));
  clear();
  const seal = ctx.spawn('seal', x, y, {}) as Creature;
  const dry = sim.tiles.ground(seal.pos.x, seal.pos.y) > 0;
  const land = [0, 1.6, 3.1, 4.7].map((a) => ({ x: x + Math.cos(a) * 5, y: y + Math.sin(a) * 5 })).sort((p, q) => sim.tiles.ground(q.x, q.y) - sim.tiles.ground(p.x, p.y))[0] ?? spot;
  run(300, () => put(land.x, land.y, sim.tiles.ground(land.x, land.y) + 0.1));
  check('a seal on the beach slips into the water when somebody comes up', dry && sim.tiles.ground(seal.pos.x, seal.pos.y) < -0.9, `${sim.tiles.ground(seal.pos.x, seal.pos.y).toFixed(1)} m`);
  clear();
}
// No shoals from here on: a full belly would settle it.
for (const k of Object.keys(CONTENT.fish)) delete (CONTENT.fish as Record<string, unknown>)[k];
/** A serpent `d` m from a boat for `ticks`: how hard she was struck. */
function stalk(kind: string, d: number, ticks: number, set: (b: Entity, w: Creature) => void, each?: (b: Entity) => void, lamps = false): { flood: number; hits: number; boat: Entity; beast: Creature } {
  const b = launch(kind, open.x, open.y);
  const w = ctx.spawn('seaSerpent', open.x + d, open.y, { z: -5 }) as Creature;
  w.ai.home = { ...w.pos };
  set(b, w);
  let hits = 0;
  for (let k = 0; k < ticks; k++) {
    each?.(b);
    // Her lanterns shuttered, unless they are what is looked at.
    if (!lamps && k < 3) for (const o of [...s.entities.values()]) if (o.ride?.craft === b.id && o.def === 'shipLamp') o.def = 'shipLampShut';
    hits += run(1, over(b)).filter((e) => e.type === 'impact' && e.entity === b.id).length;
  }
  return { flood: b.craft?.flood ?? 0, hits, boat: b, beast: w };
}
{
  s.weather.time = 0.02;
  const still = stalk('smack', 45, 500, () => undefined);
  check('lying still with no light, a boat goes unnoticed in the dark', still.hits === 0);
  clear();
  const going = stalk('smack', 45, 400, () => undefined, (b) => { if (b.craft) b.craft.vel.x = 3; });
  check('under way she is heard, and rammed', going.hits > 0, `${going.hits} blows`);
  check('the blow opens her planks and she takes in water', going.flood > 0, going.flood.toFixed(2));
  clear();
  const lit = stalk('smack', 45, 500, () => undefined, undefined, true);
  check('a lantern left open is seen from below', lit.hits > 0, `${lit.hits} blows`);
  clear();
  const cog = stalk('seaCog', 40, 400, () => undefined, (b) => { if (b.craft) b.craft.vel.x = 2.5; });
  check('a great ship hardly feels it', cog.flood < 0.02, cog.flood.toFixed(3));
  clear();
  const fed = stalk('smack', 40, 500, (b) => {
    ctx.spawn('item', b.pos.x + 26, b.pos.y + 6, { z: 0, item: { id: 'sealMeat', count: 1 } });
  }, (b) => { if (b.craft) b.craft.vel.x = 1.5; });
  check('thrown a meal, it lets the boat be', fed.hits === 0 && fed.beast.ai.fed !== undefined, `${fed.hits} blows, fed ${fed.beast.ai.fed}`);
  clear();
}
{
  // Clear of where the hulls lay.
  const sea = { x: open.x + 60, y: open.y + 60 };
  s.weather.time = 0.45;
  const w = ctx.spawn('shark', sea.x + 45, sea.y, { z: -2 }) as Creature;
  w.ai.home = { ...w.pos };
  put(sea.x, sea.y, -1);
  run(200, () => put(sea.x, sea.y, -1));
  const cold = w.ai.mode === 'chase' || w.ai.mode === 'attack';
  me.status.bleeding = 200;
  let bit = 0;
  for (let k = 0; k < 1000 && bit < 2; k++) {
    me.hp = me.maxHp;
    const was = me.hp;
    sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(++seq, 0) });
    put(sea.x, sea.y, -1);
    sim.step();
    if (me.hp < was - 3) bit++;
    me.status.bleeding = 200;
  }
  check('a shark a way off leaves a swimmer be until there is blood in the water', !cold && bit > 0, `${bit} bites`);
  delete me.status.bleeding;
  clear();
}
{
  // A home stretch of the serpent's: boats are lost there, the place knows what did it, killing it brings the sea back.
  let at = { ...open };
  for (let k = 0; k < 400 && herdLeft(ctx, 'seaSerpent', at.x, at.y) <= 0; k++) at = { x: open.x + (k % 20) * 768, y: open.y + Math.floor(k / 20) * 768 };
  const g = { id: 1, kind: 'fishers', name: 'Grey Gull', stage: 'out', from: at, to: at, start: 0, end: 1, n: 4, journey: 'fish' } as unknown as Group;
  const [haunted] = [peril(ctx, g, at)];
  check('ships are lost there, and to it', takenBy(ctx, g, at, 0.5) === 'seaSerpent');
  s.groups ??= { list: [], next: 1 };
  s.groups.adrift = [];
  castAway(ctx, g, at, 'seaSerpent');
  check('what is left of her tells what did it', s.groups.adrift?.[0]?.by === 'seaSerpent' && !!CONTENT.rules.groups.adrift.signs.seaSerpent);
  herdTake(ctx, 'seaSerpent', at.x, at.y, 1);
  check('with the serpent dead its water is safe to sail', peril(ctx, g, at) < haunted / 2, `${haunted.toFixed(1)} then ${peril(ctx, g, at).toFixed(1)}`);
}
if (failures()) throw new Error(`${failures()} failed`);
