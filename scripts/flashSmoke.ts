// FLASH: a near lightning strike lights the open world for a split second from the bolt (sun's place, shadows away from it), flickering; under rock it lights nothing
import { FLASH_LIGHT } from '../src/content/flashLight';
import { FlashLight, boltShare } from '../src/render/flashLight';
import { computeEnv } from '../src/render/env';
import { check, failures, world } from './smokeKit';

const { sim, me } = world();
const eye = { x: me.pos.x, y: me.pos.y, z: sim.tiles.ground(me.pos.x, me.pos.y) + 1.6 };
const base = computeEnv(sim.state, 0, eye.x, eye.y, 1, eye.z);
check('the world round the player is under open sky', base.open);
const fl = new FlashLight();
fl.strike(eye.x + 600, eye.y, 10, eye.x, eye.y);
const lit = fl.light(base, 10.01, eye, sim.tiles);
check('a strike 600 m east is bright at once', fl.level(10.01) > 0.6, `${fl.level(10.01).toFixed(2)}`);
check('its light comes from the east and from above (shadows fall west)', lit.lx > 0.8 && lit.lz > 0.1 && Math.abs(lit.ly) < 0.05, `${lit.lx.toFixed(2)} ${lit.lz.toFixed(2)}`);
check('it is brighter than the sun it stands in for', lit.sunR + lit.sunG + lit.sunB > base.sunR + base.sunG + base.sunB, `${(lit.sunR + lit.sunG + lit.sunB).toFixed(2)}`);
check('and takes the place of the cloud-shaded sun', boltShare(lit.flash) > 0.9);
let t = 10;
let falls = 0;
let rises = 0;
let last = fl.level(t);
for (; t < 10.6; t += 1 / 60) {
  const v = fl.level(t);
  if (v < last - 1e-4) falls++;
  if (v > last + 1e-4) rises++;
  last = v;
}
check('it is gone within a second', fl.level(11) < 0.01 && fl.light(base, 11, eye, sim.tiles) === base, `${fl.level(11).toFixed(3)}`);
const many = new FlashLight();
let flicker = false;
for (let i = 0; i < 20 && !flicker; i++) {
  many.strike(eye.x + 300 + i * 37, eye.y + i * 11, 20 + i, eye.x, eye.y);
  let up = 0;
  let prev = many.level(20 + i);
  for (let s = 20 + i; s < 20.6 + i; s += 1 / 60) {
    const v = many.level(s);
    if (v > prev + 0.05) up++;
    prev = v;
  }
  if (up > 0) flicker = true;
}
check('some strikes flicker: the light flares again after it dims', flicker && falls > 0, `rises ${rises}`);
const far = new FlashLight();
far.strike(eye.x + FLASH_LIGHT.reach + 10, eye.y, 5, eye.x, eye.y);
check(`a strike past ${FLASH_LIGHT.reach} m lights nothing`, far.level(5.01) === 0);
check('under rock a strike changes no light', fl.light({ ...base, open: false }, 10.01, eye, sim.tiles).lx === base.lx);
failures();
