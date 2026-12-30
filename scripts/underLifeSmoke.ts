// Checks: every underworld biome holds life of its own (bats, cave rats and the rest by floor); flyers under a roof keep below it and perch beneath; rats carry off food, not gear
import { check, CUBE, failures, flatSpot, run, STONE, world } from './matterKit';
import { arena, spawner } from './smokeKit';
import { CONTENT, isCreature } from '../src/content';
import type { Creature, Entity } from '../src/types';

const place = (e: Entity, x: number, y: number, z: number): void => {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z;
};
const creature = (e: Entity): Creature => {
  if (!isCreature(e)) throw new Error(`${e.def} is no creature`);
  return e;
};
const flying = (e: Creature): boolean => e.ai.mode === 'fly' || e.ai.mode === 'land';

// ---- Life below: wandering the underworld meets bats and rats, on more than one biome's floor ----------------------------------
{
  const { sim, me } = world();
  sim.state.queues.travel.push({ to: 'underworld', x: 400, y: 400, by: me.id });
  run(sim, 2);
  me.hp = me.maxHp = 1e9;
  const kinds = new Set(CONTENT.habitats.filter((h) => h.realm === 'underworld').map((h) => h.thing));
  const seen: Record<string, number> = {};
  const floors = new Set<string>();
  for (let k = 0; k < 8; k++) {
    for (const e of [...sim.state.entities.values()]) if (!e.player && kinds.has(e.def)) sim.state.entities.delete(e.id);
    place(me, 400 + k * 640, 400 + (k % 3) * 520, me.z);
    run(sim, 3);
    place(me, me.pos.x, me.pos.y, sim.tiles.ground(me.pos.x, me.pos.y));
    run(sim, 600);
    for (const e of sim.state.entities.values()) {
      if (!kinds.has(e.def)) continue;
      seen[e.def] = (seen[e.def] ?? 0) + 1;
      floors.add(CONTENT.tiles[sim.tiles.kind(e.pos.x, e.pos.y)]?.name ?? '?');
    }
  }
  check('bats roost below', (seen['bat'] ?? 0) > 0, JSON.stringify(seen));
  check('cave rats scurry below', (seen['caveRat'] ?? 0) > 0, JSON.stringify(seen));
  check('life turns up on more than one biome floor', floors.size >= 3, [...floors].join(', '));
}

// ---- Under a roof (3D cells) a flyer keeps below it and comes down on the floor beneath, never on the roof's top ---------------
{
  const { sim, me } = world();
  const { x: X, y: Y } = flatSpot(sim, me);
  arena(sim, me, X, Y, 44);
  run(sim, 5);
  place(me, X + 25, Y + 25, sim.tiles.ground(X + 25, Y + 25));
  (CONTENT.habitats as unknown[]).length = 0;
  const g = sim.tiles.ground(X, Y);
  const roofZ = Math.floor(g) + 4;
  const R = 40;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) sim.state.volume.set(X + i, Y + j, roofZ, CUBE, STONE);
  const ctx = spawner(sim);
  const bats = [0, 1, 2, 3].map((k) => {
    const b = creature(ctx.spawn('bat', X - 6 + k * 0.7, Y, { z: g + 1.5, prevZ: g + 1.5 }));
    b.actor.aloft = true;
    b.ai.mode = 'fly';
    b.ai.goal = { x: X + 8, y: Y };
    return b;
  });
  let high = -Infinity;
  const perches = new Map<number, number>();
  // One that flies out from under it is free to come back to its top, as any bird may.
  const out = new Set<number>();
  for (let i = 0; i < 1600 && perches.size + out.size < bats.length; i++) {
    run(sim, 1);
    for (const b of bats) {
      if (Math.abs(b.pos.x - X) < R - 1 && Math.abs(b.pos.y - Y) < R - 1) high = Math.max(high, b.z);
      if (Math.abs(b.pos.x - X) > R || Math.abs(b.pos.y - Y) > R) out.add(b.id);
      if (!b.dead && !flying(b) && !out.has(b.id)) perches.set(b.id, b.z);
    }
  }
  check('bats under a roof fly below it', high < roofZ, `highest ${(high - g).toFixed(2)} m up, roof at ${(roofZ - g).toFixed(1)} m`);
  const tops = [...perches.values()];
  check('bats under a roof come down beneath it, not on top of it', tops.length >= 2 && tops.every((z) => z < roofZ), `${tops.length} came down, at ${tops.map((z) => (z - g).toFixed(1)).join(', ')} m`);
}

// ---- A rat carries off food lying about, on the ground and on a raised floor of cells, and leaves a sword be ------------------
for (const raised of [false, true]) {
  const { sim, me } = world();
  const { x: X, y: Y } = flatSpot(sim, me);
  arena(sim, me, X, Y, 30);
  run(sim, 5);
  place(me, X + 25, Y + 25, sim.tiles.ground(X + 25, Y + 25));
  (CONTENT.habitats as unknown[]).length = 0;
  let z = sim.tiles.ground(X, Y);
  if (raised) {
    const fz = Math.floor(z) + 1;
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) sim.state.volume.set(X + i, Y + j, fz, CUBE, STONE);
    z = fz + 1;
  }
  const ctx = spawner(sim);
  const rat = creature(ctx.spawn('caveRat', X, Y, { z, prevZ: z }));
  const sword = ctx.spawn('looseItem', X - 3, Y, { z, prevZ: z, item: { id: 'gear:axe:iron:common', count: 1 } });
  const bread = ctx.spawn('looseItem', X + 4, Y + 1, { z, prevZ: z, item: { id: 'bread', count: 1 } });
  run(sim, 400);
  const has = (id: string): boolean => rat.actor.inventory.some((st) => st.id === id);
  check(`a rat carries off bread lying ${raised ? 'on a floor of cells' : 'on the ground'}`, has('bread') && !sim.state.entities.has(bread.id), `bag ${rat.actor.inventory.map((st) => st.id).join(',') || 'empty'}`);
  check(`a rat leaves a sword lying ${raised ? 'on a floor of cells' : 'on the ground'}`, sim.state.entities.has(sword.id) && sword.heldBy === null);
}

console.log(failures() === 0 ? 'underworld life checks passed' : `${failures()} underworld life checks FAILED`);
if (failures() > 0) throw new Error('underworld life checks failed');
