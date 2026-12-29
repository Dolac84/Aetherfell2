// TRACKS: feet press fading prints into snow, sand and wet ground and squash grass darker (not dry road), never through a 3D floor walked on above
import { CONTENT, thingDef } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import { TRACKS } from '../src/content/tracks';
import { SURFACES } from '../src/content/surfaces';
import { shapeByte } from '../src/types';
import { Tracks } from '../src/render/vfx/tracks';
import { check, failures, world } from './smokeKit';

const { sim, me } = world();
sim.state.weather.day = 7; // summer: no snow lies
const r = thingDef(CONTENT, me.def).body.radius;
const x0 = Math.floor(me.pos.x) + 0.5;
const y0 = Math.floor(me.pos.y) + 0.5;
const lay = (tile: string, wet: number): void => {
  for (let x = -2; x < 10; x++) for (let y = -2; y <= 2; y++) {
    sim.tiles.setKind(x0 + x, y0 + y, tileCode(tile));
    sim.tiles.setWet(x0 + x, y0 + y, wet);
  }
};
/** Walks 6 m east at 1.5 m/s, `above` the ground (or at `floorZ`); returns the prints on each side of the path. */
const walk = (t: Tracks, floorZ?: number, above = 0): [number, number] => {
  for (let i = 0; i <= 240; i++) {
    const x = x0 + i * 0.025;
    const z = floorZ ?? sim.tiles.ground(x, y0) + above;
    t.step([{ id: me.id, x, y: y0, z, vx: 1.5, vy: 0, radius: r }], sim.tiles, sim.state.volume, x0, y0, 1 / 60);
  }
  const side = TRACKS.side * r;
  const count = (y: number): number => {
    let n = 0;
    let was = false;
    for (let x = x0; x < x0 + 7; x += 0.02) {
      const on = t.at(x, y)[0] > 0;
      if (on && !was) n++;
      was = on;
    }
    return n;
  };
  return [count(y0 + side), count(y0 - side)];
};
const prints = (p: [number, number]): number => p[0] + p[1];

lay('snow', 0);
const snow = new Tracks();
const [l, rt] = walk(snow);
const steps = 6 / (TRACKS.stride * r);
check('walking through snow leaves a print each step', Math.abs(l + rt - steps) <= 2, `${l + rt} prints for ${steps.toFixed(1)} steps`);
check('  ... left and right feet in turn', Math.abs(l - rt) <= 1 && l > 0 && rt > 0, `${l} left, ${rt} right`);
check('  ... dented and a little darker in the middle', snow.at(x0 + 3, y0)[0] === 0 && (() => { for (let x = x0; x < x0 + 6; x += 0.02) { const [d, k] = snow.at(x, y0 + TRACKS.side * r); if (d > 200 && k > 0) return true; } return false; })());
for (let s = 0; s < TRACKS.life + 2; s++) snow.step([], sim.tiles, sim.state.volume, x0, y0, 1);
check('  ... and they fill back in with time', prints(walk(new Tracks())) > 0 && (() => { for (let x = x0; x < x0 + 7; x += 0.02) if (snow.at(x, y0 + TRACKS.side * r)[0] > 0) return false; return true; })());
const far = new Tracks();
walk(far);
far.step([], sim.tiles, sim.state.volume, x0 + 400, y0, 1 / 60);
far.step([], sim.tiles, sim.state.volume, x0, y0, 1 / 60);
check('prints left far behind are wiped, not shown again on new ground', far.data.every((v) => v === 0));

lay('sand', 0);
check('sand takes prints', prints(walk(new Tracks())) > 0);
check('  ... plain to see: each ground that takes prints darkens by a quarter or more under them', Object.values(SURFACES).every((d) => !d.print || d.print.dark * TRACKS.dark >= 0.25));
lay('grass', 0);
const trod = new Tracks();
const trodden = prints(walk(trod));
let dent = 0;
let dark = 0;
for (let x = x0; x < x0 + 7; x += 0.02) for (const y of [y0 + TRACKS.side * r, y0 - TRACKS.side * r]) {
  const [a, b] = trod.at(x, y);
  dent = Math.max(dent, a);
  dark = Math.max(dark, b);
}
check('grass is squashed darker where feet tread, barely dented', trodden > 0 && dark > 100 && dent < dark / 3, `prints ${trodden} dent ${dent} dark ${dark}`);
lay('tallGrass', 0);
const tall = new Tracks();
walk(tall);
let [dug, laid, sole, deepest] = [0, 0, 0, 0];
for (let x = x0; x < x0 + 7; x += 0.02) for (let y = y0 - 1.5; y < y0 + 1.5; y += 0.02) {
  const [, b, c] = tall.at(x, y);
  if (b > 0) sole++;
  if (c > 0) laid++;
  if (c > 0 && b === 0) dug++;
  deepest = Math.max(deepest, b);
}
check('standing grass is laid flat wider than the sole, but the ground darkens only under the sole, and only a little', sole > 0 && dug > sole && laid * 0.0004 < 6 && deepest < 80, `laid ${laid} sole ${sole} dark ${deepest}`);
lay('road', 0);
check('a dry road takes none', prints(walk(new Tracks())) === 0);
lay('road', 255);
check('  ... but a wet one turns to mud that does', prints(walk(new Tracks())) > 0);
lay('mud', 0);
check('mud always does', prints(walk(new Tracks())) > 0);

lay('snow', 0);
check('a body in the air over snow leaves none', prints(walk(new Tracks(), undefined, 1)) === 0);
const zf = Math.floor(sim.tiles.ground(x0, y0)) + 3;
for (let x = -2; x < 10; x++) sim.state.volume.set(Math.floor(x0) + x, Math.floor(y0), zf, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
check('walking on a 3D floor over snow leaves no print on the snow below (3D cell)', prints(walk(new Tracks(), zf + 1)) === 0);
check('snow, sand, mud and grass take prints; stone never', ['snow', 'sand', 'mud', 'grass'].every((s) => !!SURFACES[s]?.print) && !SURFACES['stone']?.print);
if (failures()) throw new Error(`${failures()} tracks check(s) failed`);
console.log('all tracks checks passed');
