// SPLASHES AND CURRENTS: falling, wading and swinging into water stir it by the body's or weapon's own data; running water carries what is in it downstream; a 3D floor over it keeps both off.
import { countryAt } from '../src/sim/world/countries';
import { Simulation, createState } from '../src/sim';
import { tileCode } from '../src/content/tiles';
import { emptyInput, shapeByte } from '../src/types';
import type { Entity, InputSnapshot, SimEvent, SwingDir } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { landOf } from '../src/sim/world/terrain';
import { GROUND_Z, waterCurrent } from '../src/types';
import type { Current } from '../src/types';
import { spawner, sheetOf } from './smokeKit';
import { CONTENT, dirAngle, dragLook } from '../src/content';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}
type Splash = Extract<SimEvent, { type: 'splash' }>;

function findRiver(seed: number): { x: number; y: number; level: number } | null {
  // The deepest stretch of running river near the start (wide enough to swim and swing in).
  const land = landOf(seed);
  let best: { x: number; y: number; level: number } | null = null;
  let most = 1.5;
  for (let y = -2400; y < 2400; y += 7) {
    for (let x = -2400; x < 2400; x += 7) {
      const s = land.waterSpotAt(x, y);
      if (!s || !s.flows || s.edge > -s.span * 0.5 || s.level < 5 || s.span < 4 || countryAt(seed, x, y)) continue;
      const cx = Math.floor(x) + 0.5;
      const cy = Math.floor(y) + 0.5;
      const c = land.waterSpotAt(cx, cy);
      const deep = c && c.edge < -2 ? c.level - land.ground(cx, cy) : 0;
      // (a gentle stretch: on a steep one the surface is not level under a body)
      if (c && deep > most && Math.abs((land.waterSpotAt(cx + 3, cy)?.level ?? 99) - c.level) + Math.abs((land.waterSpotAt(cx, cy + 3)?.level ?? 99) - c.level) < 0.04) (most = deep), (best = { x: cx, y: cy, level: c.level });
    }
  }
  return best;
}

const r = findRiver(1);
if (!r) check('a deep river to splash in', false);
else {
  const sim = new Simulation(createState(1));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
  sim.step();
  const id = sim.state.players['local'];
  const me: Entity | undefined = id !== undefined ? sim.state.entities.get(id) : undefined;
  if (!me) throw new Error('no player');
  for (const e of [...sim.state.entities.values()]) if (!e.player && Math.hypot(e.pos.x - r.x, e.pos.y - r.y) < 80) sim.state.entities.delete(e.id);
  let seq = 0;
  const run = (n: number, f: (i: number) => Partial<InputSnapshot> = () => ({})): Splash[] => {
    const out: Splash[] = [];
    for (let i = 0; i < n; i++) {
      sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(seq++, me.angle), ...f(i) } });
      for (const ev of sim.step()) if (ev.type === 'splash') out.push(ev);
    }
    return out;
  };
  const drop = (h: number): Splash[] => {
    me.pos.x = me.prev.x = r.x;
    me.pos.y = me.prev.y = r.y;
    me.z = me.prevZ = r.level + h;
    me.vel.x = me.vel.y = me.vz = 0;
    return run(50).filter((s) => s.vz < 0 && Math.hypot(s.x - r.x, s.y - r.y) < 5); // creatures far off may fall in water too
  };
  const low = drop(1.2);
  const high = drop(6);
  const big = high[0];
  check('a body falling into the river splashes at its surface, going down', !!big && Math.abs(big.z - r.level) < 0.05 && big.vz < -2, big ? `z ${big.z.toFixed(2)} river ${r.level.toFixed(2)} vz ${big.vz.toFixed(1)}` : 'none');
  check('a harder fall makes a stronger splash (force from mass and speed)', !!big && (low[0]?.force ?? 0) < big.force, `${low[0]?.force.toFixed(2) ?? 'none'} vs ${big?.force.toFixed(2)}`);
  check('the splash is as big as the body', !!big && big.r > 0.1 && big.r < 1);
  const wake = run(40, () => ({ forward: 1 })).filter((s) => s.vz === 0);
  check('swimming along leaves a wake now and then, running the way it moves', wake.length >= 2 && wake.length <= 10 && Math.hypot(wake[0]?.vx ?? 0, wake[0]?.vy ?? 0) > 0.5, `${wake.length} wakes`);
  run(30);
  const swing = (dir: SwingDir): Splash | undefined => {
    sheetOf(me).stamina = 100;
    // Start the blow looking ahead, then turn the view the way it should cut.
    const y0 = me.angle;
    const to = dragLook(y0, 0, dirAngle(dir), 0.2);
    return [...run(2, (i) => ({ attack: true, ...(i > 0 ? to : { yaw: y0 }) })), ...run(30, () => to)].find((s) => s.vz <= 0 && Math.hypot(s.vx, s.vy) + Math.abs(s.vz) > 3 && Math.hypot(s.x - me.pos.x, s.y - me.pos.y) < 5);
  };
  // (back out in the stream: the swim may have ended on the bank)
  me.pos.x = me.prev.x = r.x;
  me.pos.y = me.prev.y = r.y;
  me.z = me.prevZ = r.level - 0.6;
  run(10);
  const chop = swing('overhead');
  const sweep = swing('right');
  check('a chop into the water slaps down into it', !!chop && -chop.vz > Math.hypot(chop.vx, chop.vy), chop ? `down ${(-chop.vz).toFixed(1)} across ${Math.hypot(chop.vx, chop.vy).toFixed(1)}` : 'none');
  check('a sweep through the water sprays across it', !!sweep && Math.hypot(sweep.vx, sweep.vy) > -sweep.vz, sweep ? `down ${(-sweep.vz).toFixed(1)} across ${Math.hypot(sweep.vx, sweep.vy).toFixed(1)}` : 'none');
  // Running water carries things downstream: a floating crate goes with it, a swimmer is pushed along.
  const cr = CONTENT.rules.current;
  const cur: Current = { x: 0, y: 0, rush: 0, drop: 0 };
  let spot: { x: number; y: number; ux: number; uy: number } | null = null;
  for (let k = 0; k < 4000 && !spot; k++) {
    const x = Math.floor(r.x + ((k * 37) % 121) - 60) + 0.5;
    const y = Math.floor(r.y + Math.floor(k / 121) * 3 - 60) + 0.5;
    if (!waterCurrent(sim.tiles, cr, x, y, cur) || sim.tiles.ground(x, y) > sim.tiles.waterLevel(x, y) - 1.5) continue;
    const v = Math.hypot(cur.x, cur.y);
    if (v > cr.speed * 0.6) spot = { x, y, ux: cur.x / v, uy: cur.y / v };
  }
  if (!spot) check('a running stretch of river near the deep spot', false);
  else {
    const s0 = spot;
    // Toward the bank the water slows (rules.current.bank): the last wet step before dry ground runs slower than out here.
    const v0 = Math.hypot(waterCurrent(sim.tiles, cr, s0.x, s0.y, cur) ? cur.x : 0, cur.y);
    let edge = v0;
    for (let t = 0.5; t < 60 && waterCurrent(sim.tiles, cr, s0.x - s0.uy * t, s0.y + s0.ux * t, cur); t += 0.5) edge = Math.hypot(cur.x, cur.y);
    check('the river runs slower at its bank than out in the stream', edge < v0 * 0.5, `${edge.toFixed(2)} vs ${v0.toFixed(2)} m/s`);
    const along = (e: Entity): number => (e.pos.x - s0.x) * s0.ux + (e.pos.y - s0.y) * s0.uy;
    const crate = spawner(sim).spawn('crate', s0.x, s0.y, { z: sim.tiles.waterLevel(s0.x, s0.y) - 0.1 });
    me.pos.x = me.prev.x = s0.x - s0.uy * 1.5;
    me.pos.y = me.prev.y = s0.y + s0.ux * 1.5;
    me.z = me.prevZ = sim.tiles.waterLevel(me.pos.x, me.pos.y) - 0.6;
    me.vel.x = me.vel.y = me.vz = 0;
    const meFrom = (me.pos.x - s0.x) * s0.ux + (me.pos.y - s0.y) * s0.uy;
    run(40);
    check('a crate afloat in running water drifts downstream', along(crate) > 1, `${along(crate).toFixed(2)} m along the current`);
    const meGone = (me.pos.x - s0.x) * s0.ux + (me.pos.y - s0.y) * s0.uy - meFrom;
    check('a swimmer is carried downstream, less than a light crate', meGone > 0.3 && meGone < along(crate), `${meGone.toFixed(2)} m`);
    sim.state.entities.delete(crate.id);
    // Blood spilt in running water clouds it and goes with the current, thinning as it goes.
    const bx = Math.floor(s0.x);
    const by = Math.floor(s0.y);
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) sim.matter.set('blood', bx + i, by + j, GROUND_Z, 0);
    sim.matter.set('blood', bx, by, GROUND_Z, 255);
    run(60);
    let sum = 0;
    let mid = 0;
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
      const v = sim.matter.get('blood', bx + i, by + j, GROUND_Z);
      sum += v;
      mid += v * (i * s0.ux + j * s0.uy);
    }
    check('blood in a river flows downstream with the water and thins out', sum > 0 && sum < 255 && mid / sum > 0.5, `${sum} left, ${(mid / Math.max(1, sum)).toFixed(2)} m downstream`);
  }
  // A 3D floor (a deck, a raft) over the water: landing on it is landing on a floor, no splash.
  const z0 = Math.floor(r.level) + 1;
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) sim.state.volume.set(Math.floor(r.x) + i, Math.floor(r.y) + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
  const onDeck = drop(z0 + 4 - r.level);
  check('a body landing on a 3D floor over the water makes no splash', onDeck.length === 0 && me.z > r.level, `${onDeck.length} splashes, z ${me.z.toFixed(2)}`);
  const x0 = me.pos.x;
  const y0 = me.pos.y;
  run(40);
  check('on the 3D floor over the water no current carries you', Math.hypot(me.pos.x - x0, me.pos.y - y0) < 0.01);
}
check('puddles ripple: the wet state is a film that ripples, frost (a crust) does not', (CONTENT.matterStates.wet.ripple ?? 0) > 0 && !CONTENT.matterStates.frost.ripple);
if (failed) throw new Error(`${failed} splash check(s) failed`);
console.log('all splash checks passed');
