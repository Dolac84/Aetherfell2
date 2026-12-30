// Workplaces, crafters and enchanting: recipes at a bench/forge/anvil, smelting, gear made (as chosen) and mended, teaching for coin or by being watched, crafters stocking their rack, orders and rent, runes bound at an altar (ground and 3D floor)
import { CUBE, STONE, check, failures, run, world } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT, gather, halfKnown, pieceOf, parseGear, withWear, workTicks } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { makeRng } from '../src/sim/rng';
import { makeOf } from '../src/content/gearMakes';
import type { Entity, RoleId } from '../src/types';
import { addItem, bagOf, countItem } from '../src/types';

const AXE = 'gear:axe:iron:common';

// No wolves or boar wandering in from the woods round the start while the crafters work.
(CONTENT.habitats as unknown[]).length = 0;
for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const s = sim.state;
  const { spawn } = spawner(sim);
  if (raised) {
    // Above the highest ground under it, so no hillside pokes through the floor.
    let top = me.z;
    for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) top = Math.max(top, sim.tiles.ground(me.pos.x + i, me.pos.y + j));
    const z0 = Math.floor(top) + 2;
    for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) s.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  const at = { z: me.z, prevZ: me.z };
  const bag = bagOf(me);
  const known = (me.actor?.sheet.known ?? []) as string[];
  if (me.actor) me.actor.sheet.known = known;
  // A workbench or crate is made as a piece, then held and placed with a click.
  const craft = (id: string, ticks: number, yaw = 0): void => {
    run(sim, 1, () => ({ craft: id }));
    run(sim, ticks);
    if (!bag.some((x) => x.id === pieceOf(id))) return;
    run(sim, 1, () => ({ useItem: pieceOf(id), yaw }));
    run(sim, 1, () => ({ click: true, yaw }));
  };

  bag.splice(0, bag.length, { id: 'plank', count: 12 }, { id: 'log', count: 2 }, { id: 'gear:axe:iron:common', count: 1 });
  known.push('crate', 'workbench', 'ironBar');
  craft('crate', 4);
  check(`a crate needs a workbench${where}`, !me.actor?.working);
  craft('workbench', 300);
  const bench = [...s.entities.values()].find((e) => e.def === 'workbench' && !e.dead);
  check(`a workbench is made and set down${where}`, !!bench);
  // Set down beside you, not into the bench in front.
  craft('crate', 260, Math.PI / 2);
  check(`at the workbench the crate is made${where}`, [...s.entities.values()].some((e) => e.def === 'storeCrate' && !e.dead));

  addItem(bag, 'ironOre', 2);
  addItem(bag, 'peat', 1);
  craft('ironBar', 4);
  check(`smelting needs a forge${where}`, !me.actor?.working);
  spawn('forge', me.pos.x - 1.6, me.pos.y, at);
  craft('ironBar', 200);
  // (Of whatever grade the dice give: plain, crude or fine.)
  check(`at a forge ore smelts into a bar${where}`, bag.filter((x) => x.id.split('^')[0] === 'ironBar').reduce((n, x) => n + x.count, 0) === 1, JSON.stringify(bag));

  // Gear from bars at an anvil, graded by skill; a worn blade mended with a bar of its metal.
  spawn('anvil', me.pos.x, me.pos.y + 1.6, at);
  if (me.actor) me.actor.sheet.skills.craft.level = 9;
  addItem(bag, 'ironBar', 3);
  run(sim, 12);
  check(`handling bars never teaches ironwork, but the window shows it is there to learn${where}`, !known.includes('make:helm:iron') && halfKnown(CONTENT, me).some((id) => CONTENT.recipes[id]?.lore === 'iron'), known.join());
  addItem(bag, 'notes:iron', 1);
  run(sim, 12);
  check(`notes on iron gear teach every piece of it${where}`, known.includes('make:helm:iron') && known.includes('make:axe:iron') && !known.includes('make:helm:steel'));
  craft('make:dagger:iron', 400);
  const dagger = bag.find((x) => x.id.startsWith('gear:dagger:iron:'));
  check(`at the anvil iron bars become a dagger, finer for a skilled hand${where}`, !!dagger && !dagger.id.includes(':common') && !dagger.id.includes(':crude'), JSON.stringify(bag));
  if (me.actor) me.actor.weapon = withWear(CONTENT, 'gear:sword:steel:common', 3);
  addItem(bag, 'steelBar', 1);
  craft('mend', 300);
  check(`a worn steel blade is mended with a steel bar${where}`, me.actor?.weapon === 'gear:sword:steel:common' && countItem(bag, 'steelBar') === 0, `${me.actor?.weapon}`);
  if (me.actor) me.actor.weapon = withWear(CONTENT, AXE, 3);
  const bars = countItem(bag, 'ironBar');
  craft('mend', 300);
  check(`mending at the anvil takes a bar and makes the axe whole${where}`, me.actor?.weapon === AXE && countItem(bag, 'ironBar') === bars - 1, `${me.actor?.weapon} ${bars}`);

  addItem(bag, 'ironBar', 3);
  craft('make:dagger:iron?guard=cross&length=long', 400);
  const chosen = bag.find((x) => x.id.startsWith('gear:dagger:iron:') && x.id !== dagger?.id)?.id ?? '';
  const look = makeOf(CONTENT.gear, 'dagger', parseGear(CONTENT.gear, chosen)?.make ?? 0);
  check(`a dagger comes out with the cross guard and long blade chosen${where}`, look.parts.includes('guard.cross') && look.words.includes('long'), `${chosen} ${look.parts.join(',')} ${look.words.join(',')}`);

  // What it is made from, where and how: masterwork bars worked with care beat crude bars rushed, at the same hand and anvil.
  if (me.actor) me.actor.sheet.skills.craft.level = 3;
  const daggersNow = (): string[] => bag.filter((x) => x.id.startsWith('gear:dagger:iron:')).map((x) => x.id);
  let had = daggersNow();
  // Graded work takes the best bars first, so only the crude ones are carried.
  for (let k = bag.length - 1; k >= 0; k--) if (bag[k]?.id.startsWith('ironBar')) bag.splice(k, 1);
  addItem(bag, 'ironBar^crude', 3);
  craft('make:dagger:iron?pace=rush', 400);
  const rushed = daggersNow().find((d) => !had.includes(d)) ?? '';
  had = daggersNow();
  addItem(bag, 'ironBar^masterwork', 3);
  const steady = me.actor ? workTicks(CONTENT, CONTENT.recipes['make:dagger:iron']!, me, 1, {}) : 0;
  const careful = me.actor ? workTicks(CONTENT, CONTENT.recipes['make:dagger:iron']!, me, 1, { pace: 'care' }) : 0;
  craft('make:dagger:iron?pace=care', 800);
  const cared = daggersNow().find((d) => !had.includes(d)) ?? '';
  check(`crude bars rushed make a crude dagger, masterwork bars worked with care a masterwork one, and care takes longer${where}`, rushed.includes(':crude') && cared.includes(':masterwork') && careful > steady, `${rushed} ${cared} ${steady}/${careful}`);
  if (me.actor) me.actor.sheet.skills.craft.level = 9;
  addItem(bag, 'ironOre^fine', 2);
  addItem(bag, 'peat', 1);
  craft('ironBar', 400);
  check(`fine ore smelted by a skilled hand at a forge gives a graded bar, named so${where}`, bag.some((x) => x.id.startsWith('ironBar^')), JSON.stringify(bag.filter((x) => x.id.startsWith('iron'))));
  const deep = CONTENT.tiles[tileCode('deepVein')]?.yield;
  const rng = makeRng({ rng: 7 });
  const ore = deep ? Array.from({ length: 30 }, () => gather(CONTENT, deep, me, rng)).flat() : [];
  check(`a deep vein gives ore of better grades than plain${where}`, ore.some((x) => x.id.includes('^fine') || x.id.includes('^masterwork')), JSON.stringify(ore.slice(0, 4)));
  check(`a recipe with one input handled shows as half known${where}`, halfKnown(CONTENT, me).includes('loom') && !known.includes('loom'));

  // A smith teaches for coin; a carpenter at the workbench teaches by being watched.
  const person = (role: RoleId, dx: number, dy: number): Entity => spawn('villager', me.pos.x + dx, me.pos.y + dy, { ...at, npc: { name: role, role, home: { x: me.pos.x, y: me.pos.y }, haunts: {}, locationId: 999, questId: null, stock: [] } });
  const smith = person('smith', 1.2, 1.2);
  addItem(bag, CONTENT.rules.currency, 200);
  s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: smith.id });
  run(sim, 1);
  const i = me.player?.dialogue?.options.findIndex((o) => o.action === 'teach') ?? -1;
  run(sim, 1, () => ({ choice: i }));
  check(`the smith teaches a recipe for coin${where}`, i >= 0 && known.includes('forge') && countItem(bag, CONTENT.rules.currency) < 200, `${i} ${known.join(',')}`);
  if (me.player) me.player.dialogue = null;
  const ask = (who: Entity, action: string, arg?: string): string => {
    s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: who.id });
    run(sim, 1);
    const n = me.player?.dialogue?.options.findIndex((o) => o.action === action && (arg === undefined || o.arg === arg)) ?? -1;
    run(sim, 1, () => ({ choice: n }));
    const said = me.player?.dialogue?.text ?? '';
    if (me.player) me.player.dialogue = null;
    return n < 0 ? `(no ${action})` : said;
  };
  const told = ask(smith, 'hint');
  check(`asked what goes into a recipe, the smith names its parts and the window shows it${where}`, told.includes('ore') && !!me.actor?.sheet.hinted?.length && halfKnown(CONTENT, me).includes(me.actor.sheet.hinted[0] ?? ''), told);
  addItem(bag, 'ironBar', 3);
  craft('make:dagger:iron', 6);
  const refused = !me.actor?.working;
  ask(smith, 'rent');
  craft('make:dagger:iron', 6);
  check(`the smith's anvil is theirs while they stand by it, until you rent it${where}`, refused && !!me.actor?.working, `${refused}`);
  run(sim, 1, () => ({ craft: '' }));
  const rack = smith.npc?.stock ?? [];
  rack.push({ id: 'ironBar', count: 1 });
  check(`a crafter out of goods says so${where}`, ask(smith, 'order', 'make:sword:iron').includes('out of'));
  rack.push({ id: 'ironBar', count: 20 });
  const daggers = bag.filter((x) => x.id.startsWith('gear:dagger:')).length;
  const coin = countItem(bag, CONTENT.rules.currency);
  // Told to wait while it is at something for its own rack, you ask again.
  for (let k = 0; k < 5 && !smith.actor?.working?.for; k++) {
    if (smith.actor) delete smith.actor.working;
    ask(smith, 'order', 'make:dagger:iron');
  }
  const busy = !!smith.actor?.working;
  run(sim, 600);
  check(`an ordered dagger is forged at the smith's anvil and comes to you${where}`, busy && bag.filter((x) => x.id.startsWith('gear:dagger:')).length === daggers + 1 && countItem(bag, CONTENT.rules.currency) < coin, `${busy} ${JSON.stringify(bag)}`);
  run(sim, 4000);
  const stocked = rack.filter((x) => x.id.startsWith('gear:')).length;
  check(`the smith stocks the rack from their bars and stops when out${where}`, stocked >= 3 && countItem(rack, 'ironBar') < 20, `${stocked} ${JSON.stringify(rack)}`);
  smith.dead = true;
  const carpenter = person('carpenter', 0.5, -1.6);
  // Kept at the bench, as a carpenter's day would wander them off it.
  const stand = bench ? { x: bench.pos.x + 1.1, y: bench.pos.y } : carpenter.pos;
  // You stand by to watch (a shove earlier in the day may have moved you off), then go back.
  const stood = { ...me.pos };
  me.pos = { x: stand.x - 1.5, y: stand.y };
  known.splice(0, known.length, ...known.filter((id) => id !== 'longship'));
  const watchFor = (id: string, secs: number): void => {
    for (let k = 0; k < secs * 20 && !known.includes(id); k++) {
      carpenter.pos = { ...stand };
      if (carpenter.actor) carpenter.actor.working = id === 'idle' ? undefined : { recipe: id, t: 0, x: stand.x, y: stand.y, hp: carpenter.hp };
      run(sim, 1);
    }
  };
  const before = known.length;
  watchFor('idle', 25);
  check(`a carpenter standing idle teaches nothing${where}`, known.length === before, known.join(','));
  watchFor('longship', 30);
  const early = known.includes('longship');
  watchFor('longship', 80);
  check(`watching one at work teaches what they are making, hard work slower${where}`, !early && known.includes('longship'), known.join(','));
  me.pos = stood;
  carpenter.dead = true;

  // Enchanting at an altar: the rune picks the enchantment, every shard adds strength; a misfire bursts the rune.
  spawn('altar', me.pos.x - 1.2, me.pos.y - 1.4, at);
  if (me.actor) {
    me.actor.sheet.skills.evocation.level = 9;
    me.actor.weapon = 'gear:sword:iron:common';
  }
  addItem(bag, 'rune:fire', 1);
  addItem(bag, 'aetherCrystal', 2);
  run(sim, 12);
  craft('enchant', 400);
  check(`at an altar a fire rune and two shards bind embers twice over${where}`, me.actor?.weapon === 'gear:sword:iron:common:embers*2' && countItem(bag, 'aetherCrystal') === 0 && countItem(bag, 'rune:fire') === 0, `${me.actor?.weapon}`);
  const m = CONTENT.rules.crafting.misfire;
  const was = { ...m };
  Object.assign(m, { base: 1, perLevel: 0 });
  addItem(bag, 'rune:fire', 1);
  addItem(bag, 'aetherCrystal', 1);
  const hp = me.hp;
  craft('enchant', 400);
  Object.assign(m, was);
  check(`a misfire spends the rune and one shard and bursts fire on you${where}`, me.actor?.weapon === 'gear:sword:iron:common:embers*2' && countItem(bag, 'rune:fire') === 0 && (me.hp < hp || (me.status.burning ?? 0) > 0), `${me.hp}/${hp} ${me.actor?.weapon}`);
  // A slip with spare shards keeps them; you choose how many to bind.
  if (me.actor) me.actor.weapon = 'gear:axe:iron:common';
  addItem(bag, 'rune:fire', 1);
  addItem(bag, 'aetherCrystal', 3);
  Object.assign(m, { base: 1, perLevel: 0 });
  me.hp = me.maxHp;
  // (Out of the last misfire's flames, which may still be burning round you: being hurt breaks the binding off.)
  me.status = {};
  craft('enchant', 400);
  Object.assign(m, was);
  const kept = countItem(bag, 'aetherCrystal');
  addItem(bag, 'rune:fire', 1);
  me.hp = me.maxHp;
  craft('enchant?shards=1', 400);
  check(`a slip keeps the spare shards, and binding one shard of three leaves two${where}`, kept === 2 && me.actor?.weapon === 'gear:axe:iron:common:embers' && countItem(bag, 'aetherCrystal') === 1, `${kept} ${me.actor?.weapon} ${countItem(bag, 'aetherCrystal')}`);
}

if (failures()) throw new Error(`${failures()} station check(s) failed`);
