// Headless checks: creatures carry a bag (players' own kind), spill all of it when they die, and their brains
// grab loose items (and do not wander off with them) and throw them with the player's pick-up and throw, on the ground and on a 3D floor;
// nothing that leaves your hands, or that you build, ends up inside a wall.
import { CONTENT, pieceOf, thingDef } from '../src/content';
import type { BehaviourKind, BrainDef, Entity } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { addItem, bagOf, shapeByte } from '../src/types';
import { check, failures, hit, run, spawner, world } from './smokeKit';

/** People's likes vary person to person: this one likes doing `kind` above everything but staying alive. */
const likesMost = (e: Entity, kind: BehaviourKind): void => {
  if (e.ai?.likes) e.ai.likes[kind] = 6.8;
};
const brain = (id: string): BrainDef => {
  const b = CONTENT.brains[thingDef(CONTENT, id).brain ?? ''];
  if (!b) throw new Error(`no brain for ${id}`);
  return b;
};
const looseItems = (all: Iterable<Entity>, id: string): Entity[] => [...all].filter((e) => !e.dead && e.item?.id === id);

// Creatures are found carrying things in a bag, filled from their `carries` table.
{
  const { sim, me } = world();
  let filled = 0;
  for (let i = 0; i < 20; i++) if ((spawner(sim).spawn('raider', me.pos.x + 20 + i, me.pos.y + 20, { z: me.z, prevZ: me.z }).actor?.inventory.length ?? 0) > 0) filled++;
  check('raiders are found with things in their bag', filled > 12, `${filled}/20`);
  check('the traveller keeps the start kit in the same kind of bag', JSON.stringify(me.actor?.inventory) === JSON.stringify(CONTENT.rules.start.inventory));
}

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const z0 = Math.floor(me.z) + 2;
  if (raised) {
    for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    me.z = me.prevZ = z0 + 1;
  }
  const at = { z: me.z, prevZ: me.z };

  // Death: the whole bag spills out, every time.
  const dead = spawner(sim).spawn('raider', me.pos.x + 10, me.pos.y + 10, { ...at, worn: {} });
  if (dead.actor) dead.actor.inventory = [{ id: 'bread', count: 3 }, { id: 'antidote', count: 1 }];
  dead.hp = 1;
  hit(sim, dead, 50);
  sim.step();
  const bread = looseItems(sim.state.entities.values(), 'bread').reduce((n, e) => n + (e.item?.count ?? 0), 0);
  check(`a fallen creature always drops its whole bag${where}`, bread === 3 && looseItems(sim.state.entities.values(), 'antidote').length === 1, `bread ${bread}`);

  // Grab: a raider with nothing to fight walks to a loose item and puts it in its bag.
  const g = spawner(sim).spawn('raider', me.pos.x - 8, me.pos.y + 8, { ...at, worn: {}, faction: me.faction });
  if (g.actor) g.actor.inventory = [];
  likesMost(g, 'grab');
  spawner(sim).spawn('looseItem', g.pos.x + 3, g.pos.y, { ...at, item: { id: 'firePot', count: 1 } });
  for (let i = 0; i < 160 && !g.actor?.inventory.length; i++) sim.step();
  check(`a creature's brain grabs a loose item into its bag${where}`, !!g.actor?.inventory.some((s) => s.id === 'firePot') && (!raised || g.z > z0), `bag ${JSON.stringify(g.actor?.inventory)} z ${g.z.toFixed(1)}`);
  // It does not wander off with what it took once everyone is far away (the thing would be gone for good).
  if (!raised) {
    me.pos.x = me.prev.x = me.pos.x + 400;
    for (let i = 0; i < 40; i++) sim.step();
    check('a creature that picked something up does not wander off with it', !g.dead && sim.state.entities.has(g.id), `dead ${g.dead}`);
    me.pos.x = me.prev.x = me.pos.x - 400;
  }

  // Throw: a raider with a fire pot in its bag throws it at the traveller from a distance.
  const t = spawner(sim).spawn('raider', me.pos.x + 7, me.pos.y, { ...at, worn: {} });
  if (t.actor) t.actor.inventory = [{ id: 'firePot', count: 1 }];
  likesMost(t, 'throw');
  let thrown = false;
  for (let i = 0; i < 200 && !thrown; i++) {
    // Held at throwing range, so a brain that chose to close in first gets more chances (the throw is a dice roll).
    t.pos.x = t.prev.x = me.pos.x + 7;
    t.pos.y = t.prev.y = me.pos.y;
    sim.step();
    me.hp = Math.max(me.hp, 50);
    thrown = !t.actor?.inventory.length;
  }
  check(`a creature's brain throws from its bag at an enemy${where}`, thrown, JSON.stringify(t.actor?.inventory));
  // Gone, so the lifter below has nobody to fight or to beat it to the barrel.
  sim.state.entities.delete(t.id);
  sim.state.entities.delete(g.id);

  // Lift: a raider with nothing to fight takes a barrel up in both hands (the player's own lift).
  const l = spawner(sim).spawn('raider', me.pos.x - 8, me.pos.y - 8, { ...at, worn: {}, faction: me.faction });
  likesMost(l, 'lift');
  // A follower would walk off after the traveller between its tries at the barrel.
  if (l.ai?.likes) l.ai.likes.follow = 0;
  const crate = spawner(sim).spawn('barrel', l.pos.x + 3, l.pos.y, at);
  // Lifting is a dice roll on each think, so give it a while.
  for (let i = 0; i < 1200 && l.actor?.holding !== crate.id; i++) sim.step();
  check(`a creature's brain lifts a barrel in both hands${where}`, l.actor?.holding === crate.id && crate.heldBy === l.id, `holding ${l.actor?.holding}`);

  // Heave: a raider carrying a crate throws it at the traveller.
  const h = spawner(sim).spawn('raider', me.pos.x + 5, me.pos.y - 3, { ...at, worn: {} });
  if (h.actor) h.actor.inventory = [];
  likesMost(h, 'heave');
  const pot = spawner(sim).spawn('crate', h.pos.x, h.pos.y, at);
  if (h.actor) h.actor.holding = pot.id;
  pot.heldBy = h.id;
  for (let i = 0; i < 200 && h.actor?.holding === pot.id; i++) {
    h.pos.x = h.prev.x = me.pos.x + 5;
    // Facing the traveller until it notices them: one turned away has nobody to throw at.
    if (h.ai && h.ai.target === null) h.angle = h.ai.yaw = Math.atan2(me.pos.y - h.pos.y, me.pos.x - h.pos.x);
    sim.step();
    me.hp = Math.max(me.hp, 50);
  }
  check(`a creature's brain heaves what it carries at an enemy${where}`, h.actor?.holding === null && pot.thrownBy === h.id, `holding ${h.actor?.holding}`);

  // Smash: a raider breaks a crate open for its loot.
  const sm = spawner(sim).spawn('raider', me.pos.x + 8, me.pos.y + 8, { ...at, worn: {}, faction: me.faction });
  likesMost(sm, 'smash');
  const box = spawner(sim).spawn('crate', sm.pos.x + 2.5, sm.pos.y, at);
  for (let i = 0; i < 1200 && !box.dead; i++) sim.step();
  check(`a creature's brain smashes a crate open${where}`, box.dead, `hp ${box.hp}`);
}

check('lift, heave and smash are brain behaviours any creature can list', ['lift', 'heave', 'smash'].every((k) => brain('raider').behaviours.some((b) => b.do === k)));
check('grab and throw are brain behaviours any creature can list', brain('raider').behaviours.some((b) => b.do === 'grab') && brain('raider').behaviours.some((b) => b.do === 'throw'));

// Dropped, set down or thrown while pressed against a wall (a tile wall, or a wall of the 3D layer): it lands this side.
for (const raised of [false, true]) {
  const where = raised ? ' (3D wall)' : '';
  const { sim, me } = world();
  const s = sim.state;
  const item = 'bread';
  const mine = (): Entity[] => [...s.entities.values()].filter((e) => !e.dead && (e.item?.id === item || e.item?.id.startsWith(`${item}@`)));
  const wx = Math.floor(me.pos.x) + 2;
  const y0 = Math.floor(me.pos.y);
  const stone = tileCode('stoneWall');
  for (let j = -4; j <= 4; j++) {
    if (raised) for (let k = 0; k < 4; k++) s.volume.set(wx, y0 + j, Math.floor(sim.tiles.ground(wx + 0.5, y0 + j + 0.5)) + k, shapeByte(shapeId('cube'), 0), stone);
    else sim.tiles.setKind(wx, y0 + j, stone);
  }
  const r = thingDef(CONTENT, me.def).body.radius;
  const lost: string[] = [];
  const ways: [string, () => void][] = [
    ['dropped', () => run(sim, 1, { dropItem: item, yaw: 0 })],
    ['set down', () => run(sim, 1, { throwItem: { item, yaw: 0, lift: 0, power: 0 }, yaw: 0 })],
    ['thrown', () => run(sim, 1, { throwItem: { item, yaw: 0, lift: 0, power: 1 }, yaw: 0 })],
  ];
  for (const [how, act] of ways) {
    me.pos.x = me.prev.x = wx - r - 0.05;
    me.pos.y = me.prev.y = y0 + 0.5;
    me.vel.x = me.vel.y = 0;
    run(sim, 2, { yaw: 0 });
    for (const e of mine()) s.entities.delete(e.id);
    addItem(bagOf(me), item, 1);
    act();
    // A few ticks on (food thrown hard at a wall gets squashed, and soon goes).
    run(sim, 4, { yaw: 0 });
    const it = mine()[0];
    if (!it || it.pos.x >= wx) lost.push(`${how} ${it ? (it.pos.x - wx).toFixed(2) : 'none'}`);
  }
  check(`what leaves the hands against a wall lands on this side of it${where}`, lost.length === 0, lost.join(', '));

  // A campfire (or any made thing) placed while pressed against a wall never goes into or past it: with no room this side it stays in hand.
  me.pos.x = me.prev.x = wx - r - 0.05;
  me.pos.y = me.prev.y = y0 + 0.5;
  if (me.player) me.player.cheats = { quickCraft: true, freeCraft: true };
  const before = new Set(s.entities.keys());
  run(sim, 1, { craft: 'campfire', yaw: 0 });
  run(sim, 3, { yaw: 0 });
  run(sim, 1, { useItem: pieceOf('campfire'), yaw: 0 });
  run(sim, 1, { click: true, yaw: 0 });
  const fire = [...s.entities.values()].find((e) => !before.has(e.id) && e.def === 'campfire');
  const kept = me.actor?.weapon === pieceOf('campfire');
  check(`a campfire placed facing a wall never goes into it${where}`, fire ? fire.pos.x < wx : kept, fire ? (fire.pos.x - wx).toFixed(2) : `none built, kept ${kept}`);
}

if (failures()) throw new Error(`${failures()} hands check(s) failed`);
console.log('all hands checks passed');
