// Headless check that a grass/brush fire spreads with the wind, creeps a little over green grass and dies and is put out by real rain.
import { CONTENT, rainAt } from '../src/content';
import { Simulation, createState } from '../src/sim';
import { Tile } from '../src/types';
import { check, failures } from './smokeKit';

const REACH = 30;
const HALF = 20 * 15;
const DRY = 0;
const STORM = 0.95;

interface Burn {
  /** Tiles alight when the sky changes, and at the end. */
  mid: number;
  end: number;
  /** Tiles burnt out by the time the sky changes, and in all. */
  burntMid: number;
  burnt: number;
  /** Flames put out with fuel still left. */
  doused: number;
  east: number;
  west: number;
}

/** Lights one tile (or the square `r` tiles around it) in a wide field where a storm would pour, under one sky for 15 s and another for 15 s more. */
function burn(seed: number, tile: number, wind: number, first: number, then: number, r = 0): Burn {
  const sim = new Simulation(createState(seed));
  const w = sim.state.weather;
  w.day = 7; // summer: no snow lies on the field
  w.wind = { x: wind, y: 0 };
  w.windTarget = { x: wind, y: 0 };
  w.nextShift = 99999;
  // Wet air alone is no rain: the field must lie under a cloud that pours on all of it.
  w.hold = STORM;
  const pours = (x: number, y: number): boolean =>
    [-REACH, 0, REACH].every((a) => [-REACH, 0, REACH].every((b) => rainAt(CONTENT.sky, w, x + a, y + b, sim.tiles.ground(x, y)) > 0.7));
  let k = 0;
  while (k < 4000 && !pours(5000 + (k % 60) * 97, 5000 + Math.floor(k / 60) * 97)) k++;
  if (k === 4000) throw new Error(`no downpour found near the field (seed ${seed})`);
  const X = 5000 + (k % 60) * 97;
  const Y = 5000 + Math.floor(k / 60) * 97;
  w.hold = first;
  // Longer downwind, so the fire never runs out of the field into whatever grows beyond it.
  for (let y = -REACH; y <= REACH; y++) for (let x = -REACH; x <= REACH * 2; x++) sim.tiles.setKind(X + x, Y + y, tile as 0);
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) sim.state.queues.effects.push({ target: { kind: 'tile', x: X + x, y: Y + y }, effects: [{ type: 'heat', amount: 1 }], source: null, from: null });
  const out: Burn = { mid: 0, end: 0, burntMid: 0, burnt: 0, doused: 0, east: 0, west: 0 };
  for (let t = 0; t < HALF * 2; t++) {
    if (t === HALF) {
      out.mid = sim.state.burning.size;
      out.burntMid = out.burnt;
      w.hold = then;
    }
    for (const e of sim.step()) {
      if (e.type === 'doused') out.doused++;
      if (e.type !== 'burntOut') continue;
      out.burnt++;
      out.east = Math.max(out.east, e.x - X);
      out.west = Math.max(out.west, X - e.x);
    }
  }
  out.end = sim.state.burning.size;
  return out;
}

for (const seed of [99, 4242, 7]) {
  const say = (b: Burn): string => `seed ${seed}: ${JSON.stringify(b)}`;
  const windy = burn(seed, Tile.Brush, 6, DRY, DRY);
  check('a spark in dry brush grows into a big fire', windy.burnt > 300, say(windy));
  check('the wind drives a brush fire downwind, not back upwind', windy.east > 15 && windy.west < 5, say(windy));
  const calm = burn(seed, Tile.Brush, 0, DRY, DRY);
  check('with no wind a brush fire spreads both ways', calm.east > 8 && calm.west > 8, say(calm));
  const grass = burn(seed, Tile.Grass, 6, DRY, DRY, 1);
  check('a fire on green grass creeps a little past where it was lit, then goes out by itself', grass.burnt > 9 && grass.burnt < 60 && grass.end === 0, say(grass));
  const rained = burn(seed, Tile.Brush, 0, DRY, STORM);
  check('rain puts out a brush fire that is well alight', rained.mid > 30 && rained.doused > rained.mid / 2 && calm.doused === 0 && rained.end === 0 && rained.burnt < calm.burnt / 3, say(rained));
  const soaked = burn(seed, Tile.Brush, 0, STORM, STORM);
  check('a spark on brush in pouring rain does not spread', soaked.burnt === 0 && soaked.end === 0, say(soaked));
}

if (failures()) throw new Error(`${failures()} fire check(s) failed`);
console.log('fire checks passed');
