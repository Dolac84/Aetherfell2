// Falling: a long drop onto the ground or a 3D floor hurts; into water deep enough to swim it is a dive and does not.
import { check, failures, run, world } from './smokeKit';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { shapeByte } from '../src/types';
import type { Entity } from '../src/types';
import type { Simulation } from '../src/sim';

/** Hit points lost dropping `h` m onto whatever is at (x, y). */
function drop(sim: Simulation, me: Entity, x: number, y: number, top: number, h: number): number {
  const set = (): void => {
    me.pos.x = me.prev.x = x;
    me.pos.y = me.prev.y = y;
    me.z = me.prevZ = top + h;
    me.vz = me.vel.x = me.vel.y = 0;
    me.hp = me.maxHp;
  };
  set();
  run(sim, 3);
  set();
  const hp = me.hp;
  run(sim, 60);
  return hp - me.hp;
}

const { sim, me } = world();
const t = sim.tiles;
const depth = (x: number, y: number): number => t.waterLevel(x, y) - t.ground(x, y);
/** A spot near the start where `ok` holds once its ground (and any pier or bridge of the 3D layer over it) has loaded. */
const find = (ok: (x: number, y: number) => boolean): { x: number; y: number } | null => {
  const x0 = me.pos.x;
  const y0 = me.pos.y;
  for (let k = 0; k < 40000; k++) {
    const x = x0 + (k % 200) * 13 - 1300;
    const y = y0 + Math.floor(k / 200) * 13 - 1300;
    if (!ok(x, y) || t.blocked(x, y)) continue;
    me.pos.x = me.prev.x = x;
    me.pos.y = me.prev.y = y;
    run(sim, 2);
    if (ok(x, y) && !t.blocked(x, y) && !(sim.state.volume.floorBelow(x, y, 60) > t.ground(x, y))) return { x, y };
  }
  return null;
};
const land = find((x, y) => depth(x, y) < -1);
const deep = find((x, y) => depth(x, y) > 3);
const shallow = find((x, y) => depth(x, y) > 0.3 && depth(x, y) < 1);
check('dry land, deep water and shallow water are all near (else this proves nothing)', !!land && !!deep && !!shallow);
if (land && deep && shallow) {
  check('a 20 m drop onto the ground hurts', drop(sim, me, land.x, land.y, t.ground(land.x, land.y), 20) > 0);
  const dove = drop(sim, me, deep.x, deep.y, t.waterLevel(deep.x, deep.y), 20);
  check('a 20 m drop into deep water is a dive and does not', dove === 0, `lost ${dove} in ${depth(deep.x, deep.y).toFixed(1)} m at ${me.pos.x.toFixed(0)},${me.pos.y.toFixed(0)} status ${JSON.stringify(me.status)}`);
  check('a 20 m drop into shallow water still hurts', drop(sim, me, shallow.x, shallow.y, t.waterLevel(shallow.x, shallow.y), 20) > 0);
  // A stone floor of the 3D layer laid over the deep water: landing on it is landing on stone.
  const fz = Math.floor(t.waterLevel(deep.x, deep.y)) + 1;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) sim.state.volume.set(Math.floor(deep.x) + i, Math.floor(deep.y) + j, fz, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
  check('a 20 m drop onto a 3D floor over deep water hurts', drop(sim, me, deep.x, deep.y, fz + 1, 20) > 0);
}

if (failures()) throw new Error(`${failures()} fall check(s) failed`);
console.log('all fall checks passed');
