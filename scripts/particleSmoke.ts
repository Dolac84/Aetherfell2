// PARTICLES: every effect's particles move in the one particle system by their kind's data (weight, wind, bounce, landing), on ground and on a 3D cell
import { CONTENT } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import { PARTICLE_KINDS, shapeByte } from '../src/types';
import { Particles } from '../src/render/vfx/particles';
import { footfall } from '../src/render/vfx/footfalls';
import type { TileKind } from '../src/types';
import { PARTICLE_RULES } from '../src/content/particles';
import { FogStirs } from '../src/render/vfx/fogStirs';
import { eventPuffs } from '../src/render/vfx/eventPuffs';
import { check, failures, world } from './smokeKit';

for (const onCell of [false, true]) {
  const { sim, me } = world();
  sim.state.weather.day = 7; // summer: no snow lies
  const at = onCell ? ' (3D cell)' : '';
  const x = Math.floor(me.pos.x) + 0.5, y = Math.floor(me.pos.y) + 0.5;
  let fz = sim.tiles.ground(x, y);
  if (onCell) {
    const z0 = Math.floor(fz) + 3;
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) sim.state.volume.set(Math.floor(x) + i, Math.floor(y) + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    fz = z0 + 1;
  }
  const p = new Particles();
  const m = p.motes;
  const step = (s: number, wind = { x: 0, y: 0 }): void => { for (let t = 0; t < s * 60; t++) p.update(1 / 60, wind, sim.tiles, sim.state.volume); };
  const one = (kind: 'spark' | 'smoke' | 'dust', vz: number): void => p.spawn({ kind, x, y, z: fz + 1, vx: 0, vy: 0, vz, life: 3, size: 0.6, r: 200, g: 100, b: 50, glow: kind === 'spark' });
  one('spark', 3);
  let top = 0, low = Infinity;
  for (let t = 0; t < 30; t++) { step(1 / 60); top = Math.max(top, m.data[2] ?? 0); low = Math.min(low, m.data[2] ?? Infinity); }
  check(`a spark flies up, falls by its weight and stops on the floor${at}`, top > fz + 1.3 && low >= fz - 1e-3, `top ${(top - fz).toFixed(2)}, low ${(low - fz).toFixed(2)}`);
  step(1);
  check(`  ... and dies soon after it lands (its kind's landLife)${at}`, m.count === 0, `${m.count} left`);
  one('smoke', 0);
  step(1, { x: 3, y: 0 });
  check(`smoke rises and the wind carries it${at}`, (m.data[2] ?? 0) > fz + 1 && (m.data[0] ?? 0) > x + 1, `dz ${((m.data[2] ?? 0) - fz - 1).toFixed(2)}, dx ${((m.data[0] ?? 0) - x).toFixed(2)}`);
  const size = m.data[3] ?? 0;
  check(`every particle is whole pixels, no bigger than its kind allows${at}`, Math.abs(size - CONTENT.particles.smoke.pixels * PARTICLE_RULES.pixel) < 1e-6, `${size}`);
  // Gusts: the same rows that stir the fog push particles, the light ones most; one lying still is lifted.
  const stirs = new FogStirs();
  let time = 10;
  const gusty = (s: number): void => { for (let t = 0; t < s * 60; t++) { time += 1 / 60; stirs.collect([], sim.tiles, null, time); p.update(1 / 60, { x: 0, y: 0 }, sim.tiles, sim.state.volume, stirs.gusts); } };
  m.count = 0;
  p.spawn({ kind: 'crumb', x, y, z: fz + 0.05, vx: 0, vy: 0, vz: 0, life: 5, size: 0.1, r: 200, g: 100, b: 50, glow: false });
  step(0.5);
  const lying = m.resting[0] === 1;
  stirs.onEvent({ type: 'spellBurst', spell: 'x', x: x + 1, y, z: fz + 0.2 }, sim.state, time);
  let up = 0;
  for (let t = 0; t < 20; t++) { gusty(1 / 60); up = Math.max(up, (m.data[2] ?? 0) - fz); }
  check(`a spell blast lifts a crumb lying on the floor and throws it away from the blast${at}`, lying && up > 0.05 && (m.data[0] ?? 0) < x - 0.1, `lying ${lying}, up ${up.toFixed(2)}, dx ${((m.data[0] ?? 0) - x).toFixed(2)}`);
  // A steady gale: every kind still ends (its life runs while it slides too), and a crumb on the floor settles.
  m.count = 0;
  const gale = { x: 12, y: 0 };
  for (const kind of PARTICLE_KINDS) for (let i = 0; i < 8; i++) p.spawn({ kind, x, y, z: fz + 1, vx: Math.cos(i) * 2, vy: Math.sin(i) * 2, vz: 1, life: 3, size: 0.1, r: 200, g: 200, b: 200, glow: false });
  step(6, gale);
  check(`in a steady gale no particle outlives its life by more than its fall${at}`, m.count === 0, `${m.count} left`);
  p.spawn({ kind: 'crumb', x, y, z: fz + 0.05, vx: 0, vy: 0, vz: 0, life: 30, size: 0.1, r: 200, g: 100, b: 50, glow: false });
  step(1, gale);
  const sx = m.data[0] ?? 0;
  step(2, gale);
  check(`  ... and a crumb on the floor settles instead of sliding on with it${at}`, m.resting[0] === 1 && Math.abs((m.data[0] ?? 0) - sx) < 0.01, `resting ${m.resting[0]}, slid ${((m.data[0] ?? 0) - sx).toFixed(2)} m`);
  if (!onCell) {
    m.count = 0;
    const ax = me.pos.x + Math.cos(me.angle) * 1.1, ay = me.pos.y + Math.sin(me.angle) * 1.1, az = me.z + 1.1;
    p.spawn({ kind: 'smoke', x: ax, y: ay, z: az, vx: 0, vy: 0, vz: 0, life: 3, size: 0.2, r: 90, g: 90, b: 90, glow: false });
    p.spawn({ kind: 'spark', x: ax, y: ay, z: az, vx: 0, vy: 0, vz: 0, life: 3, size: 0.1, r: 255, g: 200, b: 90, glow: true });
    stirs.onEvent({ type: 'swing', entity: me.id, dir: 'right', angle: 0, x: me.pos.x, y: me.pos.y, power: 1 }, sim.state, time);
    gusty(0.4);
    const moved = (i: number): number => Math.hypot((m.data[i * 12] ?? 0) - ax, (m.data[i * 12 + 1] ?? 0) - ay);
    check('a swung blade sweeps the smoke in its path away, a heavy spark barely moves', moved(0) > 0.4 && moved(1) < moved(0) * 0.5, `smoke ${moved(0).toFixed(2)} m, spark ${moved(1).toFixed(2)} m`);
  }
}
// FOOTFALLS: a step on loose ground (sand) kicks its debris up; firm ground does not, nor a stone 3D floor over sand; wet sand throws mud.
{
  const { sim, me } = world();
  sim.state.weather.day = 7; // summer: no snow lies
  const kindOf = (mat: string): TileKind => Number(Object.keys(CONTENT.tiles).find((k) => CONTENT.tiles[Number(k)]?.material === mat && !CONTENT.tiles[Number(k)]?.solid)) as TileKind;
  const x = Math.floor(me.pos.x), y = Math.floor(me.pos.y);
  const got: { kind: string; z: number; r: number }[] = [];
  const sink = { spawn: (p: { kind: string; z: number; r: number }): void => { got.push(p); } };
  const step = (): number => { got.length = 0; me.prev.x = me.pos.x - 0.25; me.prev.y = me.pos.y; footfall(sink, { type: 'footstep', entity: me.id, x: me.pos.x, y: me.pos.y, surface: 'sand' }, sim.state, sim.tiles, me.pos.x, me.pos.y); return got.length; };
  sim.tiles.setKind(x, y, kindOf('sand'));
  sim.tiles.setWet(x, y, 0);
  const sand = step();
  const dry = got.every((p) => p.kind === 'dust');
  check('a running step on sand kicks up sand-coloured dust', sand > 0 && dry, `${sand} motes`);
  sim.tiles.setWet(x, y, 255);
  step();
  check('  ... and wet sand throws mud drops instead', got.length > 0 && got.every((p) => p.kind === 'water'), `${got.map((p) => p.kind).join(',')}`);
  sim.tiles.setWet(x, y, 0);
  got.length = 0;
  footfall(sink, { type: 'land', entity: me.id, speed: 9 }, sim.state, sim.tiles, me.pos.x, me.pos.y);
  check('a hard landing on sand throws more than a step', got.length > sand, `${got.length} vs ${sand}`);
  sim.tiles.setKind(x, y, kindOf('stone'));
  check('a step on stone kicks nothing up', step() === 0);
  sim.tiles.setKind(x, y, kindOf('sand'));
  const z0 = Math.floor(sim.tiles.ground(me.pos.x, me.pos.y)) + 2;
  sim.state.volume.set(x, y, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
  me.z = z0 + 1;
  check('a step on a stone 3D floor over sand kicks nothing up (3D cell)', step() === 0, `${got.length}`);
}
// EVENT PUFFS: a door swinging stirs dust along its foot at the tile's middle, a fire going out leaves ash smoke and embers, nothing far off.
{
  const { sim, me } = world();
  sim.state.weather.day = 7; // summer: no snow lies
  const got: { kind: string; x: number; y: number; z: number }[] = [];
  const sink = { one: (d: { kind: string }, x: number, y: number, z: number): void => { got.push({ kind: d.kind, x, y, z }); } };
  const tx = Math.floor(me.pos.x) + 2, ty = Math.floor(me.pos.y);
  const g = sim.tiles.ground(tx + 0.5, ty + 0.5);
  eventPuffs(sink, { type: 'doorToggled', x: tx, y: ty, open: true }, sim.state, sim.tiles, me.pos.x, me.pos.y);
  const near = got.every((p) => Math.abs(p.x - tx - 0.5) <= 0.4 && Math.abs(p.y - ty - 0.5) <= 0.4);
  check('a door swinging puffs dust at its foot and frame, around the tile middle', got.length > 0 && got.every((p) => p.kind === 'dust') && near && got.some((p) => p.z < g + 0.2) && got.some((p) => p.z > g + 1.5), `${got.length} motes`);
  got.length = 0;
  eventPuffs(sink, { type: 'burntOut', x: tx, y: ty }, sim.state, sim.tiles, me.pos.x, me.pos.y);
  const kinds = new Set(got.map((p) => p.kind));
  check('a fire going out leaves ash smoke, ash flecks and last embers', kinds.has('smoke') && kinds.has('crumb') && kinds.has('spark'), [...kinds].join(','));
  got.length = 0;
  eventPuffs(sink, { type: 'fizzle', entity: me.id }, sim.state, sim.tiles, me.pos.x, me.pos.y);
  const ahead = got.length > 0 && got.every((p) => Math.hypot(p.x - me.pos.x, p.y - me.pos.y) > 0.4 && p.z > me.z + 1);
  check('a fizzled spell smokes at the hand in front of the caster', ahead, `${got.length} motes`);
  got.length = 0;
  eventPuffs(sink, { type: 'doorToggled', x: tx, y: ty, open: false }, sim.state, sim.tiles, me.pos.x + 200, me.pos.y);
  check('  ... and nothing puffs far from the eye', got.length === 0, `${got.length}`);
}
if (failures()) throw new Error(`${failures()} particle check(s) failed`);
console.log('all particle checks passed');
