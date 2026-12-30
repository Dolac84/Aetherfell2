// TIERED HALLS: some underworld halls stand three floors high round an open well; walk up both flights, look over the drop
import { check, failures, run, world } from './matterKit';
import { underAt, underFloor } from '../src/sim/world/underSpot';
import { biomeOf } from '../src/sim/world/underBiome';
import { roomOf } from '../src/sim/world/underBiome';
import { CONTENT } from '../src/content';
import { TILES } from '../src/content/tiles';
import type { Entity } from '../src/types';
import { emptyInput } from '../src/types';
import type { Simulation } from '../src/sim';

const seed = 4242;
const floor = underFloor();

// ---- the plan: how many, which kinds, both flights in each ------------------------------------------------------
interface Found { i: number; j: number; f1: { x: number; y: number; step: number; dir: number }[]; f2: { x: number; y: number; step: number; dir: number }[]; d1: number; d2: number; ceil: number; ramp: boolean; height: number }
const halls = new Map<string, Found>();
for (let y = -720; y < 720; y++) for (let x = -720; x < 720; x++) {
  const u = underAt(seed, x, y);
  if (!u.tier || (!u.tier.decks && !u.tier.flight)) continue;
  const i = Math.floor(x / 16);
  const j = Math.floor(y / 16);
  const k = `${i},${j}`;
  const h = halls.get(k) ?? { i, j, f1: [], f2: [], d1: 0, d2: 0, ceil: 0, ramp: false, height: u.tier.height };
  const f = u.tier.flight;
  if (f) (f.level === 1 ? h.f1 : h.f2).push({ x, y, step: f.step, dir: f.dir });
  if (f?.ramp) h.ramp = true;
  if (u.tier.decks & 1) h.d1++;
  if (u.tier.decks & 2) h.d2++;
  h.ceil = Math.max(h.ceil, u.ceil);
  halls.set(k, h);
}
const all = [...halls.values()];
const three = all.filter((h) => h.d2 > 0);
check('some halls stand on several floors (not just a balcony)', all.length > 40 && three.length > 20, `${all.length} tiered, ${three.length} on three floors`);
const kinds = new Set(all.map((h) => biomeOf(seed, h.i, h.j).id));
check('tiered halls are dug in more than one region (old halls, mines, archives)', kinds.size >= 2, [...kinds].join(', '));
const whole = all.every((h) => h.f1.length >= h.height && (h.d2 === 0 || h.f2.length >= h.height));
check('every tiered hall has a flight up to each of its decks', whole, all.filter((h) => !(h.f1.length >= h.height && (h.d2 === 0 || h.f2.length >= h.height))).slice(0, 3).map((h) => `${h.i},${h.j}: ${h.f1.length}/${h.f2.length}`).join('; '));
check('a tiered hall is tall enough to stand on its top deck', all.every((h) => h.ceil >= (h.d2 > 0 ? 2 : 1) * h.height + 3));
const rooms = Object.values(CONTENT.realms['underworld']?.lattice?.biomes ?? {}).flatMap((b) => b.rooms.filter((r) => r.tiers));
check('tiered rooms are data (biome rooms with `tiers`)', rooms.length >= 3 && all.every((h) => roomOf(seed, h.i, h.j).def.tiers !== undefined));

// ---- walk it: up the ground flight, along the first deck, up to the top, then over the edge of the well ----------
const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
let seq = 0;
const ramps = three.filter((h) => h.ramp);
check('mine workings climb by gentle ramps where a hall is wide enough', ramps.length >= 2, `${ramps.length}`);
const near = three.sort((a, b) => Math.hypot(a.i, a.j) - Math.hypot(b.i, b.j)).slice(0, 4);
if (ramps[0] && !near.includes(ramps[0])) near.push(ramps[0]);
let climbed = 0;
let dropped = 0;
for (const h of near) {
  const foot1 = h.f1.reduce((a, b) => (b.step < a.step ? b : a));
  const top1 = h.f1.reduce((a, b) => (b.step > a.step ? b : a));
  const foot2 = h.f2.reduce((a, b) => (b.step < a.step ? b : a));
  const top2 = h.f2.reduce((a, b) => (b.step > a.step ? b : a));
  const d1 = DIR[foot1.dir] ?? [1, 0];
  const d2 = DIR[foot2.dir] ?? [1, 0];
  const c = (p: { x: number; y: number }, d: readonly number[] = [0, 0], k = 0): { x: number; y: number } => ({ x: p.x + 0.5 + (d[0] ?? 0) * k, y: p.y + 0.5 + (d[1] ?? 0) * k });
  const path = [c(foot1, d1, -1), c(top1), c(top1, d1, 1), c(foot2, d2, -1), c(top2), c(top2, d2, 1.2)];
  const { sim, me } = world(seed);
  const start = path[0] ?? { x: 0, y: 0 };
  sim.state.queues.travel.push({ to: 'underworld', x: start.x, y: start.y, by: me.id });
  run(sim, 8);
  place(sim, me, start.x, start.y, floor + 0.1);
  run(sim, 4);
  const z1 = walk(sim, me, path.slice(1, 3));
  const z2 = walk(sim, me, path.slice(3));
  if (Math.abs(z1 - (floor + h.height)) < 0.3 && Math.abs(z2 - (floor + 2 * h.height)) < 0.3) climbed++;
  else check(`the flights of the tiered hall at ${h.i},${h.j} can be climbed`, false, `deck 1 at ${(z1 - floor).toFixed(2)} m, deck 2 at ${(z2 - floor).toFixed(2)} m`);
  // Room to stand up top, and under the decks.
  const end = path[5] ?? start;
  const roof = sim.state.volume.solidBetween(end.x, end.y, floor + 2 * h.height + 0.1, floor + 2 * h.height + 2.4);
  const under = sim.state.volume.solidBetween(c(top1, d1, 1).x, c(top1, d1, 1).y, floor + 0.1, floor + h.height - 0.8);
  if (roof || under) check(`the tiered hall at ${h.i},${h.j} has head room on every floor`, false, `top ${roof}, under ${under}`);
  // Off the first deck into the well: a drop to the floor.
  const lip = lipOf(h);
  if (!lip) continue;
  place(sim, me, lip.x + 0.5, lip.y + 0.5, floor + h.height + 0.05);
  run(sim, 4);
  const hp = me.hp;
  walk(sim, me, [{ x: lip.x + 0.5 + lip.dx * 2, y: lip.y + 0.5 + lip.dy * 2 }], 90, false);
  run(sim, 40);
  if (me.z < floor + 0.5 && me.hp > 0 && hp > 0) dropped++;
}
check('a delver climbs from the floor to the first deck and on to the top deck', near.length >= 4 && climbed === near.length, `${climbed}/${near.length}`);
check('the well is an open drop: step off the first deck and land on the floor below', dropped === near.length, `${dropped}/${near.length}`);

function place(sim: Simulation, e: Entity, x: number, y: number, z: number): void {
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z;
  e.vel.x = e.vel.y = e.vz = 0;
  void sim;
}

/** A first-deck tile with open well two tiles out from it, and which way that is. */
function lipOf(h: Found): { x: number; y: number; dx: number; dy: number } | null {
  const open = (x: number, y: number): boolean => {
    const u = underAt(seed, x, y);
    return u.spot === 'hall' && !TILES[u.tile ?? 0]?.solid && Number.isNaN(u.level) && !u.tier?.flight && !((u.tier?.decks ?? 0) & 1);
  };
  for (let y = h.j * 16; y < h.j * 16 + 16; y++) for (let x = h.i * 16; x < h.i * 16 + 16; x++) {
    const t = underAt(seed, x, y).tier;
    if (!t || t.flight || t.decks !== 1) continue;
    for (const [dx, dy] of DIR) if (open(x + dx, y + dy) && open(x + dx * 2, y + dy * 2) && open(x + dx * 3, y + dy * 3)) return { x, y, dx, dy };
  }
  return null;
}

/** Walks through the points in turn (giving up after `limit` ticks each); returns the height it ends at. */
function walk(sim: Simulation, e: Entity, pts: { x: number; y: number }[], limit = 160, guard = true): number {
  for (const p of pts) {
    for (let t = 0; t < limit && Math.hypot(p.x - e.pos.x, p.y - e.pos.y) > 0.35; t++) {
      sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, Math.atan2(p.y - e.pos.y, p.x - e.pos.x)), forward: 1 } });
      sim.step();
      if (guard) e.hp = Math.max(e.hp, 50);
    }
  }
  for (let t = 0; t < 20; t++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(++seq, 0) });
    sim.step();
  }
  return e.z;
}

if (failures()) throw new Error(`${failures()} tiered hall check(s) failed`);
