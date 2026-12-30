// LEAVES: a blow on a tree showers leaves from its crown (bark chips fly as crumbs); trees near the eye shed leaves, more in the wind
import { CONTENT } from '../src/content';
import { TILES, tileCode } from '../src/content/tiles';
import { LEAVES } from '../src/content/leaves';
import { dropLeaves, shakeLeaves } from '../src/render/vfx/leafFall';
import type { KindMote } from '../src/render/vfx/particleKinds';
import { arena, check, failures, world } from './smokeKit';

const { sim, me } = world();
arena(sim, me);
// Full summer leaf.
sim.state.weather.day = 7;
const x0 = Math.floor(me.pos.x);
const y0 = Math.floor(me.pos.y);
const got: KindMote[] = [];
const sink = { spawn: (p: KindMote): void => void got.push(p) };
const oak = tileCode('oak');
sim.tiles.setKind(x0 + 2, y0, oak);
const h = TILES[oak].height;
const g = sim.tiles.ground(x0 + 2.5, y0 + 0.5);
const strike = (tile: number, material: string) => ({ type: 'strike', source: me.id, x: x0 + 2.1, y: y0 + 0.5, z: g + 1, tile, material, weapon: 'cut', power: 1, recoil: false } as const);
shakeLeaves(sink, strike(oak, 'wood'), sim.tiles, sim.state.weather);
check('chopping an oak shakes a shower of leaves out of its crown', got.length >= LEAVES.struck && got.every((p) => p.kind === 'leaf' && p.z > g + h * 0.4 && p.z <= g + h + 0.01 && Math.hypot(p.x - (x0 + 2.5), p.y - (y0 + 0.5)) < h * LEAVES.wide + 0.01), `${got.length} leaves`);
check('  ... the oak\'s own green', got.every((p) => Math.abs(p.g - ((TILES[oak].leaf ?? 0) >> 8 & 255)) < 60));
got.length = 0;
shakeLeaves(sink, strike(tileCode('stoneWall'), 'stone'), sim.tiles, sim.state.weather);
check('striking stone (a wall of 3D cells) shakes none', got.length === 0);
check('bark chips fly as bouncing crumbs from any struck wood', CONTENT.materials.wood?.debris?.kind === 'crumb');
const fall = (wind: number, secs = 10): number => {
  got.length = 0;
  for (let t = 0; t < secs * 30; t++) dropLeaves(sink, sim.tiles, { ...sim.state.weather, wind: { x: wind, y: 0 } }, x0, y0, 1 / 30);
  return got.length;
};
sim.tiles.setKind(x0 + 2, y0, tileCode('grass'));
check('with no trees about, no leaves fall', fall(12) === 0);
for (let i = -10; i <= 10; i += 3) for (let j = -10; j <= 10; j += 3) sim.tiles.setKind(x0 + i, y0 + j, oak);
const calm = fall(0);
const gale = fall(12);
check('among oaks a leaf comes loose now and then in calm air', calm > 0, `${calm} in 10 s`);
check('  ... and many more in a strong wind', gale > calm * 4, `${gale} in 10 s`);
check('  ... each from a crown near the eye', got.every((p) => p.kind === 'leaf' && Math.abs(p.x - x0) < LEAVES.reach + 3 && p.z > sim.tiles.ground(p.x, p.y)));
if (failures()) throw new Error(`${failures()} leaf check(s) failed`);
console.log('all leaf checks passed');
