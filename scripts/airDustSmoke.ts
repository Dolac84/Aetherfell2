// AIR DUST: fine motes hang in sheltered air near the eye (under a roof of 3D cells, underground) and in sky shafts; none out under the open sky
import { tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import { AIR_DUST } from '../src/content/airDust';
import { CONTENT } from '../src/content';
import { shapeByte } from '../src/types';
import type { Env } from '../src/render/env';
import { AirDust } from '../src/render/vfx/airDust';
import type { KindMote } from '../src/render/vfx/particleKinds';
import { arena, check, failures, world } from './smokeKit';

const { sim, me } = world();
arena(sim, me);
const g = sim.tiles.ground(me.pos.x, me.pos.y);
const eye = { x: me.pos.x, y: me.pos.y, z: g + 1.6 };
const v = sim.state.volume;
const run = (env: Partial<Env>, secs = 20): KindMote[] => {
  const got: KindMote[] = [];
  const d = new AirDust();
  for (let t = 0; t < secs * 30; t++) d.emit({ spawn: (p) => void got.push(p) }, sim.tiles, v, { open: true, holes: [], ...env } as Env, eye, 1 / 30);
  return got;
};
check('no dust hangs about out under the open sky', run({}).length === 0);
let top = g;
for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) top = Math.max(top, sim.tiles.ground(eye.x + i, eye.y + j));
const roofZ = Math.floor(top) + 4;
for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) v.set(Math.floor(eye.x) + i, Math.floor(eye.y) + j, roofZ, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
const roofed = run({});
const life = (AIR_DUST.life[0] + AIR_DUST.life[1]) / 2;
check('under a roof of 3D cells the air fills with fine dust', roofed.length > AIR_DUST.count && roofed.length < AIR_DUST.count * (20 / life + 1.2), `${roofed.length} in 20 s`);
check('  ... all of it in the air, under the roof, near the eye', roofed.every((p) => p.z > g && p.z < roofZ && v.shapeAt(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) === 0 && !v.openSky(p.x, p.y, p.z) && Math.hypot(p.x - eye.x, p.y - eye.y) < AIR_DUST.reach * 1.5));
check('  ... the fine kind that hangs and drifts, lit only by the light that falls on it', roofed.every((p) => p.kind === 'mote' && !p.glow) && CONTENT.particles.mote.weight < 0.05);
const hole = { x: eye.x + 8, y: eye.y, z: roofZ - 0.5, radius: 3 };
const shaft = run({ open: false, holes: [hole] }).filter((p) => Math.hypot(p.x - hole.x, p.y - hole.y) < hole.radius * AIR_DUST.wide + 0.01);
check('down a sky shaft underground more dust drifts in its light', shaft.length >= AIR_DUST.shaft * 20 * 0.8, `${shaft.length} in the shaft`);
for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) v.set(Math.floor(eye.x) + i, Math.floor(eye.y) + j, roofZ, 0, 0);
check('  ... and once the roof is gone, none again', run({}).length === 0);
if (failures()) throw new Error(`${failures()} air dust check(s) failed`);
console.log('all air dust checks passed');
