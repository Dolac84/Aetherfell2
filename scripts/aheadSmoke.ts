// AHEAD: a step worked out piece by piece in the frames before it is due gives the very world a step done at once gives, and a save in the middle of one is whole.
import { JobPool } from '../src/jobs/jobPool';
import { groundMaker } from '../src/jobs/groundMaker';
import { Simulation } from '../src/sim';
import { fallsOf } from '../src/sim/world/ports';
import { check, failures, find, run, world } from './siteKit';

declare const process: { exit(code: number): never };
const SEED = 4242;

/** Walks into the nearest village from far off, `pieces(step)` pieces of each step done ahead; `peek` looks on in the middle of each. */
function walkIn(pieces: (i: number) => number, peek: (sim: Simulation) => void = () => {}): Simulation {
  const { sim, me } = world(SEED);
  const town = find(sim, 'village');
  if (!town) throw new Error('no village');
  me.pos.x = town.cx - 170;
  me.pos.y = town.cy + 6;
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y) + 2;
  for (let i = 0; i < 360; i++) {
    me.pos.x += 0.45;
    me.z = Math.max(me.z, sim.tiles.ground(me.pos.x, me.pos.y));
    let left = pieces(i);
    if (left > 0) sim.ahead(() => --left > 0);
    peek(sim);
    run(sim, 1);
  }
  return sim;
}

// Town plans are kept for the session, so whoever walks first loads ground a little later: both walks here come after one.
walkIn(() => 0);
const whole = walkIn(() => 0);
let half: Uint8Array | null = null;
const cut = walkIn(
  (i) => [0, 1, 7, 40, 3, 100000, 15][i % 7] ?? 0,
  (sim) => {
    const l = sim.state.locations.find((q) => q.filled !== undefined && q.filled > 4);
    if (l && !half) half = sim.save();
  },
);
const folk = (s: Simulation): number => [...s.state.entities.values()].filter((e) => e.npc?.seat !== undefined).length;
const [a, b] = [whole.save(), cut.save()];
check('the village is lived in by the end of the walk', folk(whole) > 5, `${folk(whole)} folk`);
check('steps cut up any way at all leave the same world, to the last byte', a.length === b.length && a.every((v, i) => v === b[i]), `${a.length} and ${b.length} bytes`);

const back = half ? Simulation.fromSave(half) : null;
if (back) {
  back.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  back.step();
  run(back, 200);
}
const seats = back ? [...back.state.entities.values()].flatMap((e) => (e.npc?.seat !== undefined ? [`${e.npc.locationId}:${e.npc.seat}`] : [])) : [];
check('a game saved while a village fills up goes on filling it: nobody twice', seats.length > 5 && new Set(seats).size === seats.length, `${seats.length} folk`);

// The other cores look for how places are come at by sea; what they find is what would be found here.
const sim = cut;
const pool = new JobPool(null);
const maker = groundMaker(pool, SEED);
const places = sim.state.locations.filter((l) => l.falls?.pier !== undefined).slice(0, 6);
let same = 0;
for (const l of places) {
  maker.falls(l, false);
  let got: ReturnType<typeof maker.falls>;
  for (let i = 0; i < 400 && !got; i++) (pool.pump(50), (got = maker.falls(l, false)));
  const here = fallsOf(SEED, l, false);
  let n = here.next();
  while (!n.done) n = here.next();
  if (JSON.stringify(got) === JSON.stringify(n.value)) same++;
}
check('where places are come at from the sea is the same worked out on another core', places.length > 0 && same === places.length, `${same} of ${places.length}`);
if (failures()) process.exit(1);
