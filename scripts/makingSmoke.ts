// Headless checks for gathering and making: broken stuff yields to the right tool (ground and 3D cell), butchering,
// recipes learned by touch (also ones added after their goods were touched), timed crafting from the bag (pauses away, needs fire), crates keep what is inside, a hitched cart follows,
// and the whole road from a felled tree to a made thing that a save keeps; messages pick "a" or "an"
import { CONTENT, pieceOf, aName, fillText, itemDef, towSpeed } from '../src/content';
import type { Entity, EffectTarget } from '../src/types';
import { Simulation } from '../src/sim';
import { GROUND_Z, shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { check, failures, run, sheetOf, spawner, world } from './smokeKit';

const loose = (sim: Simulation, id: string): number => [...sim.state.entities.values()].filter((e) => !e.dead && e.item?.id === id).reduce((n, e) => n + (e.item?.count ?? 0), 0);
const blow = (sim: Simulation, me: Entity, target: EffectTarget, amount = 60): void => {
  sim.state.queues.effects.push({ target, effects: [{ type: 'damage', amount, kind: 'cut' }], source: me.id, from: { x: me.pos.x, y: me.pos.y }, swing: 'left' });
  sim.step();
};
const AXE = 'gear:axe:iron:common';

for (const raised of [false, true]) {
  const where = raised ? ' (3D cell)' : ' (ground)';
  const { sim, me } = world();
  const x = Math.floor(me.pos.x) + 2;
  const y = Math.floor(me.pos.y);
  const z = raised ? Math.floor(me.z) + 2 : GROUND_Z;
  const put = (tile: string): EffectTarget => {
    if (raised) {
      sim.state.volume.set(x, y, z, shapeByte(shapeId('cube'), 0), tileCode(tile));
      return { kind: 'cell', x, y, z };
    }
    sim.tiles.setKind(x, y, tileCode(tile));
    return { kind: 'tile', x, y };
  };
  const yieldOf = (tile: string, item: string, weapon: string | null): { n: number; blows: number } => {
    if (me.actor) me.actor.weapon = weapon;
    for (const e of sim.state.entities.values()) if (e.item) e.dead = true;
    const t = put(tile);
    let blows = 0;
    while (sim.matter.info(x, y, z)?.code === tileCode(tile) && blows < 40) {
      blow(sim, me, t);
      blows++;
    }
    return { n: loose(sim, item), blows };
  };
  const tree = raised ? 'woodWall' : 'oak';
  const wood = raised ? 'plank' : 'log';
  const axed = yieldOf(tree, wood, AXE);
  const bare = yieldOf(tree, wood, null);
  check(`an axe fells ${tree} in fewer blows than bare hands${where}`, axed.blows < bare.blows, `${axed.blows} vs ${bare.blows}`);
  check(`broken ${tree} drops ${wood}s, all of them to the axe${where}`, axed.n >= 1 && axed.n >= bare.n, `axe ${axed.n}, hands ${bare.n}`);
  const xp = sheetOf(me).skills.labour.xp;
  check(`gathering raises Labour${where}`, xp > 0, `${xp}`);
  const stone = yieldOf('stoneWall', 'roughStone', 'pick');
  check(`a pick breaks stone into rough stone${where}`, stone.n >= 1, `${stone.n} in ${stone.blows}`);

  // A cart hitched with F follows its puller over the same ground or floor, and loaded it slows them.
  if (raised) {
    for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    me.z = me.prevZ = z + 1;
  }
  sim.state.volume.set(x, y, raised ? z + 1 : z, 0, 0);
  const cart = spawner(sim).spawn('handcart', me.pos.x - 1.5, me.pos.y, { z: me.z, prevZ: me.z });
  if (me.actor) me.actor.wantLift = cart.id;
  sim.step();
  check(`F hitches a cart behind you${where}`, me.actor?.towing === cart.id && cart.towedBy === me.id);
  for (let i = 0; i < 60; i++) {
    me.pos.x -= 0.1;
    sim.step();
  }
  const gap = Math.hypot(cart.pos.x - me.pos.x, cart.pos.y - me.pos.y);
  check(`the cart rolls after you${where}`, me.actor?.towing === cart.id && gap < 3.2 && Math.abs(cart.z - me.z) < 1, `gap ${gap.toFixed(2)} z ${cart.z.toFixed(1)}/${me.z.toFixed(1)}`);
  const empty = towSpeed(CONTENT, cart, 'stone');
  cart.stored = [{ id: 'ironOre', count: 30 }];
  check(`a loaded cart drags more, and more on sand${where}`, towSpeed(CONTENT, cart, 'stone') < empty && towSpeed(CONTENT, cart, 'sand') < towSpeed(CONTENT, cart, 'stone'));
  if (me.actor) me.actor.wantLift = cart.id;
  sim.step();
  check(`F again lets the cart go${where}`, me.actor?.towing == null && cart.towedBy === undefined);

  // A crate lifted full keeps what is inside; broken, it spills it.
  const crate = spawner(sim).spawn('storeCrate', me.pos.x + 1.5, me.pos.y, { z: me.z, prevZ: me.z, stored: [{ id: 'copperOre', count: 4 }] });
  if (me.actor) me.actor.wantLift = crate.id;
  sim.step();
  run(sim, 10, { forward: 1 });
  if (me.actor) me.actor.wantHeave = { yaw: 0, lift: 0, power: 0 };
  sim.step();
  check(`a crate is carried and set down full${where}`, crate.heldBy === null && crate.stored?.[0]?.count === 4);
  crate.hp = 1;
  sim.state.queues.effects.push({ target: { kind: 'entity', id: crate.id }, effects: [{ type: 'damage', amount: 50, kind: 'blunt' }], source: null, from: null });
  sim.step();
  check(`a broken crate spills what was inside${where}`, loose(sim, 'copperOre') === 4, `${loose(sim, 'copperOre')}`);
}

// Real swings: a tool on its own stuff wears little (a pick lasts many walls), and a shovel digs plain grass.
for (const raised of [false, true]) {
  const where = raised ? ' (3D cell)' : ' (ground)';
  const { sim, me } = world();
  // Only the tool and the wall: a wolf coming by would knock the swinger off their spot.
  for (const o of [...sim.state.entities.values()]) if (o.ai && !o.player) sim.state.entities.delete(o.id);
  sim.state.cheats = { ...sim.state.cheats, stopAi: true };
  me.angle = 0;
  const x = Math.floor(me.pos.x) + 1;
  const y = Math.floor(me.pos.y);
  const z0 = Math.floor(me.z);
  const wall = (): void => {
    if (raised) for (let k = 0; k <= 3; k++) sim.state.volume.set(x, y, z0 + k, shapeByte(shapeId('cube'), 0), tileCode('oreVein'));
    else sim.tiles.setKind(x, y, tileCode('oreVein'));
  };
  if (me.actor) me.actor.weapon = 'pick';
  wall();
  for (let i = 0; i < 1200; i++) run(sim, 1, { attack: i % 20 < 2 });
  const held = me.actor?.weapon ?? null;
  const d = held ? itemDef(CONTENT, held) : undefined;
  const lost = d ? (d.durability ?? 0) - (d.wear ?? 0) : Infinity;
  check(`a pick swung at an ore vein wears only a little${where}`, !!d && lost <= 30, `held ${held} lost ${lost}`);
  const oreNow = (): number => ['copperOre', 'tinOre', 'ironOre'].reduce((n, id) => n + loose(sim, id), 0);
  // A vein yields nothing about one time in twelve (yield.ore chances): a second and third vein make the check sure.
  for (let v = 0; v < 2 && oreNow() === 0; v++) {
    wall();
    for (let i = 0; i < 1200; i++) run(sim, 1, { attack: i % 20 < 2 });
  }
  const ore = oreNow();
  check(`the pick breaks an ore vein into ore${where}`, ore >= 1, `${ore}, lost ${lost}`);
  if (raised) continue;
  sim.tiles.setKind(x, y, tileCode('grass'));
  for (let i = -1; i <= 1; i++) sim.tiles.setKind(x + 1, y + i, tileCode('grass'));
  if (me.actor) me.actor.weapon = 'shovel';
  for (let i = 0; i < 400; i++) run(sim, 1, { attack: i % 20 < 2 });
  const dug = ['clay', 'flint', 'fibre'].reduce((n, id) => n + loose(sim, id), 0);
  check('a shovel digs clay, flint and roots out of grass', dug >= 1, `${dug}`);
}

// Ground that breaks into itself gives only to its tool: a shovel digs sand, a blast does not.
{
  const { sim, me } = world();
  const x = Math.floor(me.pos.x) + 1;
  const y = Math.floor(me.pos.y);
  sim.tiles.setKind(x, y, tileCode('sand'));
  if (me.actor) me.actor.weapon = null;
  for (let i = 0; i < 5; i++) blow(sim, me, { kind: 'tile', x, y });
  const dug = (): number => loose(sim, 'flint') + loose(sim, 'clay');
  check('bare blows do not dig sand', dug() === 0);
  if (me.actor) me.actor.weapon = 'shovel';
  for (let i = 0; i < 20; i++) blow(sim, me, { kind: 'tile', x, y });
  check('a shovel turns flint and clay out of the sand', dug() >= 1, `${dug()}`);
}

// Butchering: a fur beast killed with a knife gives a hide; killed bare-handed it gives none.
{
  const { sim, me } = world();
  const kill = (weapon: string | null): number => {
    if (me.actor) me.actor.weapon = weapon;
    for (const e of sim.state.entities.values()) if (e.item) e.dead = true;
    const w = spawner(sim).spawn('wolf', me.pos.x + 2, me.pos.y, { z: me.z, prevZ: me.z });
    sim.state.queues.effects.push({ target: { kind: 'entity', id: w.id }, effects: [{ type: 'damage', amount: 999, kind: 'cut' }], source: me.id, from: null });
    sim.step();
    return loose(sim, 'rawhide');
  };
  check('a knife butchers a hide out of a kill', kill('knife') >= 1);
  check('bare hands butcher nothing', kill(null) === 0);
}

// Recipes: learned by having every input in the bag; worked over real seconds, paused away, needing fire to roast.
{
  const { sim, me } = world();
  const bag = me.actor?.inventory ?? [];
  bag.splice(0, bag.length, { id: 'plank', count: 2 }, { id: 'fibre', count: 4 });
  run(sim, 12);
  const known = sheetOf(me).known ?? [];
  check('picking up the inputs teaches the recipe', known.includes('torch') && known.includes('bandage') && !known.includes('pick'), known.join(','));
  // A piece added to the game after its goods were handled (an older save) is learned from what was touched before.
  known.splice(known.indexOf('fence'), 1);
  run(sim, 12);
  check('a recipe added later is learned from goods already touched', (sheetOf(me).known ?? []).includes('fence'), (sheetOf(me).known ?? []).join(','));
  run(sim, 1, { craft: 'torch' });
  run(sim, 20);
  me.pos.x += 3;
  run(sim, 80);
  check('walking away pauses the work', !bag.some((s) => s.id === 'torch') && !!me.actor?.working);
  me.pos.x -= 3;
  run(sim, 60);
  check('the work done, the torch is in the bag and the inputs are gone', bag.some((s) => s.id === 'torch') && !bag.some((s) => s.id === 'plank' && s.count > 1) && !me.actor?.working, JSON.stringify(bag));
  check('making raises Craft', sheetOf(me).skills.craft.xp > 0);
  bag.push({ id: 'venison', count: 1 });
  run(sim, 12);
  run(sim, 1, { craft: 'roastVenison' });
  check('roasting needs a fire close by', !me.actor?.working);
  spawner(sim).spawn('campfire', me.pos.x + 1.5, me.pos.y, { z: me.z, prevZ: me.z });
  run(sim, 1, { craft: 'roastVenison' });
  run(sim, 120);
  check('by a campfire venison roasts into its own roast', bag.some((s) => s.id === 'roastVenison'), JSON.stringify(bag));
  bag.push({ id: 'log', count: 3 }, { id: 'roughStone', count: 3 });
  run(sim, 12);
  run(sim, 1, { craft: 'campfire' });
  run(sim, 140);
  run(sim, 1, { useItem: pieceOf('campfire') });
  run(sim, 1, { click: true });
  check('a campfire made is held and set down in front', [...sim.state.entities.values()].filter((e) => e.def === 'campfire' && !e.dead).length === 2);
}

// The whole road: fell it, pick up what fell, learn from it, make it, and a save keeps what you know and made.
for (const raised of [false, true]) {
  const where = raised ? ' (3D cell)' : ' (ground)';
  const { sim, me } = world();
  if (me.actor) me.actor.weapon = AXE;
  const bag = me.actor?.inventory ?? [];
  bag.splice(0, bag.length, ...(raised ? [{ id: 'fibre', count: 2 }] : []));
  const x = Math.floor(me.pos.x) + 1;
  const y = Math.floor(me.pos.y);
  const z = raised ? Math.floor(me.z) + 1 : GROUND_Z;
  const [tile, drop, recipe, made] = raised ? ['woodWall', 'plank', 'torch', 'torch'] : ['oak', 'log', 'planks', 'plank'];
  let target: EffectTarget = { kind: 'tile', x, y };
  if (raised) {
    sim.state.volume.set(x, y, z, shapeByte(shapeId('cube'), 0), tileCode(tile));
    target = { kind: 'cell', x, y, z };
  } else sim.tiles.setKind(x, y, tileCode(tile));
  for (let n = 0; n < 40 && sim.matter.info(x, y, z)?.code === tileCode(tile); n++) blow(sim, me, target);
  run(sim, 30);
  for (const e of [...sim.state.entities.values()]) if (!e.dead && e.item?.id === drop) run(sim, 1, { pickUp: e.id });
  const got = bag.filter((s) => s.id === drop).reduce((n, s) => n + s.count, 0);
  check(`what the axe felled is picked up into the bag${where}`, got >= 1 && loose(sim, drop) === 0, `${got} in the bag, ${loose(sim, drop)} left lying`);
  run(sim, 12);
  check(`carrying it teaches ${recipe}${where}`, (sheetOf(me).known ?? []).includes(recipe), (sheetOf(me).known ?? []).join(','));
  run(sim, 1, { craft: recipe });
  run(sim, 40);
  const t = me.actor?.working?.t ?? 0;
  run(sim, 1, { craft: recipe });
  check(`asking again mid-work keeps the progress${where}`, (me.actor?.working?.t ?? 0) > t, `${t} -> ${me.actor?.working?.t ?? 0}`);
  run(sim, 120);
  const has = bag.filter((s) => s.id.split('^')[0] === made).reduce((n, s) => n + s.count, 0);
  check(`${recipe} made from what was gathered${where}`, has >= 1 && !me.actor?.working, JSON.stringify(bag));
  const back = Simulation.fromSave(sim.save());
  const pid = back?.state.players['local'];
  const again = pid !== undefined ? back?.state.entities.get(pid) : undefined;
  const kept = again?.actor?.inventory.filter((s) => s.id.split('^')[0] === made).reduce((n, s) => n + s.count, 0) ?? 0;
  check(`a save keeps the recipe and what was made${where}`, kept === has && !!again?.actor?.sheet.known?.includes(recipe), `${kept} of ${has}`);
}

// Words put "an" before a vowel ("You need to be at an anvil") and "a" otherwise, in code and in {a:slot} text.
check('messages say "an anvil" and "a forge"', aName('anvil') === 'an anvil' && aName('forge') === 'a forge' && aName('iron key') === 'an iron key' && fillText('Just {a:role}.', { role: 'elder' }) === 'Just an elder.');

if (failures()) throw new Error(`${failures()} making check(s) failed`);
console.log('all making checks passed');
