// Headless checks for gathering, brewing and learning: every wild plant and stone gives something up (ground and 3D cell) and grows back, hands pick
// into the bag in season, alchemists forage and brew at a cauldron, every secret craft can be learned somewhere, all bindings can be had, guild rank pays
import { CONTENT, halfKnown, isNight, itemDef, takeName, yearPhase } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { TURNS } from '../src/content/year';
import { shapeId } from '../src/content/shapes';
import { GROUND_Z, type Entity, type SimContext, addItem, bagOf, countItem, packKey, shapeByte } from '../src/types';
import { planWay } from '../src/sim/world/errandPlan';
import type { Simulation } from '../src/sim';
import { landOf } from '../src/sim/world/terrain';
import { arena, check, failures, run, sheetOf, spawner, world } from './smokeKit';

const WILD = ['bush', 'berryBush', 'birch', 'willow', 'oak', 'pine', 'log', 'stump', 'pineStump', 'birchStump', 'willowStump', 'fern', 'mushrooms', 'flowers', 'reeds', 'nightshade', 'cairn', 'crystals', 'dryBones'];
/** Sets the traveller down on open ground in a meadow. */
const meadow = (sim: Simulation, me: Entity): void => {
  const land = landOf(sim.state.seed);
  for (let i = 0; i < 4000; i++) {
    const x = 18000 + (i % 64) * 90;
    const y = 18000 + Math.floor(i / 64) * 90;
    const g = land.ground(x, y, 6, false);
    if (g < 1 || land.biomeAt(x, y, g) !== 'meadow') continue;
    arena(sim, me, x, y, 14);
    return;
  }
  throw new Error('no meadow');
};
/** Puts the traveller on a level floor of cells above the ground. */
const slab = (sim: Simulation, me: Entity): void => {
  let top = me.z;
  for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) top = Math.max(top, sim.tiles.ground(me.pos.x + i, me.pos.y + j));
  const z0 = Math.floor(top) + 2;
  for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
  me.z = me.prevZ = z0 + 1;
};
const TOOLS: Record<string, string> = { cut: 'sickle', chop: 'gear:axe:iron:common', quarry: 'pick', dig: 'shovel' };
const ctxOf = (sim: Simulation): SimContext => (sim as unknown as { ctx: SimContext }).ctx;
const tileOf = (id: string) => CONTENT.tiles[tileCode(id)];
/** Sets the day so that a yearly turn stands near `keep` full. */
const dayWhen = (w: { day: number; time: number }, ok: (p: number) => boolean): void => {
  for (w.day = 1; w.day < 60 && !ok(yearPhase(w as never)); w.day++);
};

for (const raised of [false, true]) {
  const where = raised ? ' (3D cell)' : ' (ground)';
  const { sim, me } = world();
  dayWhen(sim.state.weather, (p) => p > 0.46 && p < 0.5);
  const x = Math.floor(me.pos.x) + 2;
  const y = Math.floor(me.pos.y);
  const z = raised ? Math.floor(me.z) + 2 : GROUND_Z;
  const put = (id: string): void => void (raised ? sim.state.volume.set(x, y, z, shapeByte(shapeId('cube'), 0), tileCode(id)) : sim.tiles.setKind(x, y, tileCode(id)));
  const poor: string[] = [];
  for (const id of WILD) {
    const t = tileOf(id);
    if (!t?.yield) {
      poor.push(`${id}: no yield`);
      continue;
    }
    if (me.actor) me.actor.weapon = TOOLS[t.yield.tool] ?? null;
    let got = 0;
    // (What a plant gives is rolled, bones least surely of all.)
    for (let go = 0; go < 12 && !got; go++) {
      put(id);
      for (let i = 0; i < 12 && sim.matter.info(x, y, z)?.code === tileCode(id); i++) {
        sim.state.queues.effects.push({ target: raised ? { kind: 'cell', x, y, z } : { kind: 'tile', x, y }, effects: [{ type: 'damage', amount: 40, kind: 'cut' }], source: me.id, from: null, swing: 'left' });
        sim.step();
      }
      for (const e of sim.state.entities.values()) if (e.item && !e.dead) (got += e.item.count), (e.dead = true);
    }
    if (!got) poor.push(id);
  }
  check(`every wild plant, tree and stone gives something to the right tool${where}`, !poor.length, poor.join(', '));
}

// By hand: E picks what is in front into the bag, in its season only, and it comes up again.
{
  const { sim, me } = world();
  const w = sim.state.weather;
  meadow(sim, me);
  const x = Math.floor(me.pos.x) + 2;
  const y = Math.floor(me.pos.y);
  const bag = bagOf(me);
  if (me.actor) me.actor.weapon = null;
  const pick = (id: string): string => {
    sim.tiles.setKind(x, y, tileCode(id));
    sim.state.queues.use.push({ player: me.id, tileX: x, tileY: y, z: GROUND_Z, entity: null });
    run(sim, 2);
    return CONTENT.tiles[sim.tiles.kind(x, y)]?.id ?? '';
  };
  dayWhen(w, (p) => p > 0.46 && p < 0.5);
  let left = '';
  for (let i = 0; i < 8; i++) left = pick('berryBush');
  const berries = countItem(bag, 'berries');
  check('late in summer E picks berries straight into the bag and leaves the bush', berries >= 5 && left === 'pickedBush', `${berries} ${left}`);
  for (let i = 0; i < 8; i++) pick('nightshade');
  check('and nightshade sprigs', countItem(bag, 'nightshadeSprig') >= 3);
  sim.state.later.set(packKey(x, y), 0);
  run(sim, 1300);
  check('a cut plant comes up again while the air is warm', CONTENT.tiles[sim.tiles.kind(x, y)]?.id === 'nightshade', `${CONTENT.tiles[sim.tiles.kind(x, y)]?.id} in air ${sim.tiles.heat(x, y).toFixed(2)}`);
  dayWhen(w, (p) => p > 0.2 && p < 0.26);
  for (let i = 0; i < 8; i++) pick('flowers');
  check('flowers in bloom give healing herbs', countItem(bag, 'herb') >= 4, `${countItem(bag, 'herb')}`);
  dayWhen(w, (p) => p > 0.85);
  const had = countItem(bag, 'berries') + countItem(bag, 'herb');
  const bush = pick('berryBush');
  const bare = pick('flowers');
  check('in winter there is nothing on either, and they are left standing', countItem(bag, 'berries') + countItem(bag, 'herb') === had && bush === 'berryBush' && bare === 'flowers', `${bush} ${bare}`);
  sim.tiles.setKind(x, y, tileCode('fern'));
  sim.state.queues.effects.push({ target: { kind: 'area', x: x + 0.5, y: y + 0.5, z: me.z, radius: 1 }, effects: [{ type: 'damage', amount: 60, kind: 'blunt' }], source: null, from: null });
  run(sim, 2);
  check('a blast flattens plants and leaves nothing to gather', CONTENT.tiles[sim.tiles.kind(x, y)]?.id === 'cutFern' && ![...sim.state.entities.values()].some((e) => e.item?.id === 'fibre' && !e.dead));
}

// The tables: whatever turns has its row; what is scattered can be worked; secret crafts, bindings and brews can all be had.
{
  const c = CONTENT;
  const loot = new Set(Object.values(c.loot).flatMap((l) => l.entries.map((e) => e.item)));
  const secret = Object.entries(c.recipes).filter(([, r]) => r.discover === false);
  const lost = secret.filter(([id, r]) => {
    const taught = Object.values(c.roles).some((o) => o.trade?.teach?.recipes.some((t) => t === id || (r.lore !== undefined && c.recipes[t]?.lore === r.lore)));
    return !taught || !loot.has(`notes:${r.lore ?? id}`);
  });
  check('every craft you cannot guess has a teacher in town and notes in old places', secret.length > 6 && !lost.length, lost.map(([id]) => id).join());
  check('no loot or lesson names a recipe that is not there', Object.values(c.roles).every((o) => [...(o.trade?.teach?.recipes ?? []), ...(o.trade?.make?.recipes ?? [])].every((r) => !!c.recipes[r])) && [...loot].filter((i) => i.startsWith('notes:')).every((i) => !!itemDef(c, i)?.recipe));
  check('all six bindings can be bound, each by something you can come by', Object.values(c.gear.enchants).length === 6 && Object.values(c.gear.enchants).every((e) => !!e.binds && !!itemDef(c, e.binds)), Object.values(c.gear.enchants).map((e) => e.binds).join());
  const dead = Object.values(c.tiles).filter((t) => t.yield?.turn && !TURNS[t.yield.turn]);
  check('seasons named by plants exist', !dead.length);
  const idle = Object.values(c.biomes).flatMap((b) => b.scatter ?? []).filter((s) => !tileOf(s.tile)?.yield && !c.materials[tileOf(s.tile)?.material ?? '']?.yield).map((s) => s.tile);
  check('nothing scattered over the land is only for show', !idle.length, [...new Set(idle)].join());
  check('a recipe asking for a rare kind names what will do', takeName(c, { tag: 'marvel', count: 1 }) === 'dark pearl or serpent tooth', takeName(c, { tag: 'marvel', count: 1 }));
  const s = c.sites.stones?.population ?? [];
  const altar = s.find((p) => p.thing === 'altar')?.place as { offset?: number[] } | undefined;
  const way = s.find((p) => p.thing === 'wayDown')?.place as { offset?: number[] } | undefined;
  check('standing stones keep an altar clear of the way down', !!altar?.offset && !!way?.offset && Math.hypot((altar.offset[0] ?? 0) - (way.offset[0] ?? 0), (altar.offset[1] ?? 0) - (way.offset[1] ?? 0)) > 4);
}

// Brewing: a fire for the plain ones, a cauldron for the strong; an alchemist brews from picked herbs, goes out for more, and takes less of a fellow.
for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const s = sim.state;
  const { spawn } = spawner(sim);
  if (raised) slab(sim, me);
  const at = raised ? { z: me.z, prevZ: me.z } : {};
  const bag = bagOf(me);
  bag.splice(0, bag.length, { id: 'herb', count: 9 }, { id: 'caveCaps', count: 4 }, { id: 'aetherCrystal', count: 1 }, { id: 'darkPearl', count: 1 });
  sheetOf(me).skills.craft.level = 5;
  run(sim, 12);
  const known = (sheetOf(me).known ??= []);
  check(`handling herbs and caps teaches a healing draught, a pearl only hints at regrowth${where}`, known.includes('healingDraught') && !known.includes('regrowthDraught') && halfKnown(CONTENT, me).includes('regrowthDraught'));
  const craft = (id: string, ticks: number): void => {
    run(sim, 1, { craft: id });
    run(sim, ticks);
  };
  craft('healingDraught', 260);
  const cold = countItem(bag, 'healingDraught');
  const pot = spawn('cauldron', me.pos.x + 1.6, me.pos.y, at);
  craft('healingDraught', 260);
  check(`a draught wants a fire, and a cauldron is one${where}`, cold === 0 && countItem(bag, 'healingDraught') === 1, JSON.stringify(bag));
  craft('manaTonic', 420);
  check(`one crystal brews four aether tonics${where}`, countItem(bag, 'manaTonic') === 4 && countItem(bag, 'aetherCrystal') === 0, JSON.stringify(bag));

  const al: Entity = spawn('villager', pot.pos.x + 1.2, pot.pos.y, { ...at, npc: { name: 'Orla', role: 'alchemist', home: { x: me.pos.x, y: me.pos.y }, haunts: {}, locationId: 999, questId: null, stock: [{ id: 'herb', count: 8 }, { id: 'caveCaps', count: 4 }, { id: 'nightshadeSprig', count: 2 }] } });
  const stock = al.npc?.stock ?? [];
  addItem(bag, CONTENT.rules.currency, 500);
  const talk = (): { label: string; action: string; arg?: string }[] => {
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: al.id });
    run(sim, 1);
    return (me.player?.dialogue?.options ?? []) as { label: string; action: string; arg?: string }[];
  };
  const price = (l: string | undefined): number => Number(/\((\d+)c\)/.exec(l ?? '')?.[1] ?? 0);
  const secret = (): string | undefined => talk().find((o) => o.action === 'teach' && o.arg === 'regrowthDraught')?.label;
  const full = price(secret());
  if (me.player) me.player.guilds = { healers: 5 };
  const less = price(secret());
  if (me.player) me.player.guilds = { healers: 16 };
  const free = secret() ?? '';
  check(`rank in the House makes the lesson cheaper, then free${where}`, full > 30 && less < full * 0.75 && less > 0 && free.includes('for nothing'), `${full} ${less} ${free}`);
  const coins = countItem(bag, CONTENT.rules.currency);
  const n = talk().findIndex((o) => o.action === 'teach' && o.arg === 'regrowthDraught');
  run(sim, 1, { choice: n });
  check(`and an elder is taught the regrowth draught for nothing${where}`, known.includes('regrowthDraught') && countItem(bag, CONTENT.rules.currency) === coins);
  if (me.player) me.player.dialogue = null;
  for (let k = 0; k < 900; k++) {
    al.pos = { x: pot.pos.x + 1.2, y: pot.pos.y };
    run(sim, 1);
  }
  check(`the alchemist brews draughts and antidotes out of the herbs on the rack${where}`, countItem(stock, 'healingDraught') >= 2 && countItem(stock, 'antidote') >= 1 && countItem(stock, 'herb') < 8, JSON.stringify(stock));
}

// A crafter goes over to the pot by themselves when it stands across the room.
{
  const { sim, me } = world();
  slab(sim, me);
  const s = sim.state;
  const at = { z: me.z, prevZ: me.z };
  for (s.weather.time = 0; s.weather.time < 1 && isNight(CONTENT.rules.day, s.weather); s.weather.time += 0.05);
  s.weather.time += 0.1;
  const { spawn } = spawner(sim);
  const pot = spawn('cauldron', me.pos.x + 8, me.pos.y, at);
  const spot = { x: me.pos.x, y: me.pos.y + 2 };
  const al = spawn('villager', spot.x, spot.y, { ...at, npc: { name: 'Orla', role: 'alchemist', home: spot, haunts: Object.fromEntries(['home', 'workshop', 'square', 'tavern', 'edge'].map((h) => [h, spot])), locationId: 999, questId: null, stock: [{ id: 'herb', count: 8 }, { id: 'caveCaps', count: 4 }] } });
  let near = Infinity;
  let brewed = 0;
  for (let k = 0; k < 90 && !brewed; k++) {
    run(sim, 20);
    near = Math.min(near, Math.hypot(al.pos.x - pot.pos.x, al.pos.y - pot.pos.y));
    brewed = countItem(al.npc?.stock ?? [], 'healingDraught');
  }
  check('an alchemist walks over to a pot across the room to brew', near < 3 && brewed > 0, `${near.toFixed(1)} m, ${brewed} brewed, ${al.ai?.mode} ${JSON.stringify(al.ai?.chore)}`);
}

// Out for herbs: the errand leads where they grow, and there they cut them for real.
{
  const { sim, me } = world();
  const s = sim.state;
  dayWhen(s.weather, (p) => p > 0.2 && p < 0.26);
  meadow(sim, me);
  const { spawn } = spawner(sim);
  const def = CONTENT.errands.forage;
  const way = def ? planWay(CONTENT, s.seed, def, { id: 1, pos: { ...me.pos }, radius: 40 } as never, { ...me.pos }, [], ctxOf(sim).rng) : null;
  check('a forager finds somewhere herbs grow within reach', !!way && way.way.length === 2);
  const spot = { x: me.pos.x + 9, y: me.pos.y };
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) sim.tiles.setKind(Math.floor(spot.x) + i, Math.floor(spot.y) + j, tileCode((i + j * 3) % 5 === 0 ? 'flowers' : 'grass'));
  const al = spawn('villager', spot.x, spot.y, { npc: { name: 'Orla', role: 'alchemist', home: { ...me.pos }, haunts: {}, locationId: 999, questId: null, stock: [] } });
  if (al.actor) al.actor.inventory.push({ id: 'sickle', count: 1 });
  al.errand = { kind: 'forage', stage: 'there', way: [{ ...me.pos }, spot], start: s.tick, end: s.tick + 1e6, next: 1 };
  run(sim, 1600);
  const cut = [...Array(81).keys()].filter((k) => sim.tiles.kind(Math.floor(spot.x) + (k % 9) - 4, Math.floor(spot.y) + Math.floor(k / 9) - 4) === tileCode('cutFlowers')).length;
  check('there an alchemist cuts flowers with a sickle and pockets the herbs', cut >= 2 && countItem(al.actor?.inventory ?? [], 'herb') >= 2, `${cut} cut, ${JSON.stringify(al.actor?.inventory)}, mode ${al.ai?.mode}`);
}

// A workshop has the tools of whoever works in it, however small it is and wherever its stairs go; so has a smithy.
{
  const { sim, me } = world();
  const def = CONTENT.structures.workshop;
  const roles = def?.staff?.roles ?? [];
  const wrong: string[] = [];
  if (def) for (let seed = 40; seed < 140; seed++) {
    const r = ctxOf(sim).build(def, { x: Math.floor(me.pos.x) + 20, y: Math.floor(me.pos.y), rot: 0, z: 60 }, seed);
    const brews = ['alchemist', 'healer'].includes(roles[seed % roles.length] ?? '');
    if (r.furnishings.some((f) => f.thing === 'cauldron') !== brews) wrong.push(`${seed}`);
  }
  const smithy = CONTENT.structures.smithy;
  const cold: number[] = [];
  if (smithy) for (let seed = 40; seed < 100; seed++) {
    const has = new Set(ctxOf(sim).build(smithy, { x: Math.floor(me.pos.x) + 20, y: Math.floor(me.pos.y), rot: 0, z: 60 }, seed).furnishings.map((f) => f.thing));
    if (!has.has('forge') || !has.has('anvil')) cold.push(seed);
  }
  check('every smithy has its forge and anvil', !!smithy && !cold.length, cold.join());
  check('alchemists and healers have a cauldron in their workshop, tailors and carpenters none', !!def && !wrong.length, wrong.join());
}

if (failures()) throw new Error(`${failures()} gathering check(s) failed`);
