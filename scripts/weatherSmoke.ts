// Weather checks: no global weather; wet air the wind carries grows storms that rain (a curtain seen from afar), the air reshapes slowly, ground stays wet where a shower passed, and damp places breathe fog.
import { CONTENT, airAt, rainAt, setAirWater, soakAt, wetAt } from '../src/content';
import { AirSmoke } from '../src/render/airSmoke';
import { fogFeed } from '../src/render/airFog';
import type { ReadonlyTiles, WeatherState } from '../src/types';
import { check, failures } from './smokeKit';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { shapeByte } from '../src/types';
import { Simulation, createState } from '../src/sim';
import { computeEnv } from '../src/render/env';
import { FallingStars } from '../src/render/fallingStars';
import type { SimEvent } from '../src/types';

const SKY = CONTENT.sky;
/** The natural air (no pin) at day `day`, carried `dx` metres east by the wind. */
const weather = (dx = 0, time = 0.5, day = 1): WeatherState => ({ time, day, wind: { x: 5, y: 0 }, windTarget: { x: 5, y: 0 }, aurora: 0, nextShift: 1e9, drift: { x: dx, y: 0 } });
const spots = (f: (x: number, y: number) => void): void => {
  for (let j = 0; j < 60; j++) for (let i = 0; i < 60; i++) f(i * 2000, j * 2000);
};

// No global weather: across 120 km at one moment, storms rain in some places, other places are dry, some clear.
{
  const w = weather();
  let wet = 0;
  let dry = 0;
  let clearAir = 0;
  spots((x, y) => {
    const r = rainAt(SKY, w, x, y);
    if (r > 0.3) wet++;
    else if (r < 0.02) dry++;
    if (wetAt(w, x, y) < 0.35) clearAir++;
  });
  check('at one moment some places rain while most stay dry', wet > 20 && dry > 1800, `${wet} wet, ${dry} dry of 3600`);
  check('somewhere the air is dry and clear at the same time', clearAir > 300, `${clearAir} dry-air spots`);
  // The storms ride the wind: what rains at x now rains 3 km downwind once the wind has carried the air 3 km.
  const moved = weather(3000);
  let same = 0;
  let n = 0;
  spots((x, y) => {
    const a = rainAt(SKY, w, x, y);
    if (a < 0.3) return;
    n++;
    if (Math.abs(rainAt(SKY, moved, x + 3000, y) - a) < 0.05) same++;
  });
  check('a storm drifts with the wind, so it is seen coming', n > 0 && same / n > 0.8, `${same}/${n}`);
  // Weather changes shape slowly: a quarter hour later the air is nearly the same everywhere (no pops); days later it is not.
  let jump = 0;
  let change = 0;
  spots((x, y) => {
    jump = Math.max(jump, Math.abs(wetAt(weather(0, 0.51), x, y) - wetAt(w, x, y)));
    change += Math.abs(wetAt(weather(0, 0.5, 4), x, y) - wetAt(w, x, y)) / 3600;
  });
  check('the air changes only a little in a quarter hour', jump < 0.08, jump.toFixed(3));
  check('over days the weather reshapes itself', change > 0.1, change.toFixed(3));
  const held = { ...w, hold: 0 };
  check('dry air rains nowhere', Array.from({ length: 400 }, (_, i) => rainAt(SKY, held, i * 1500, (i % 20) * 1500)).every((r) => r === 0));
  // Rain is seen from afar: below a raining cloud the air holds a curtain of falling rain; below a dry sky it is clear.
  let veil = 0;
  let clear = 0;
  spots((x, y) => {
    const r = rainAt(SKY, w, x, y);
    const d = airAt(SKY, w, x, y, 60).dens;
    if (r > 0.5 && d > 0.005) veil++;
    if (r === 0 && d < 0.001) clear++;
  });
  check('a raining cloud shows a curtain of rain beneath it, a dry sky none', veil > 5 && clear > 100, `${veil} curtains, ${clear} clear`);
  let under = 0;
  let above = 0;
  spots((x, y) => {
    if (rainAt(SKY, w, x, y, 60) > 0.5) under++;
    if (rainAt(SKY, w, x, y, 6000) > 0) above++;
  });
  check('rain falls on you only under the cloud, never above it', under > 5 && above === 0, `${under} under, ${above} above`);
  let soaked = 0;
  let parched = 0;
  spots((x, y) => {
    const s = soakAt(w, x, y);
    if (s > 0.6) soaked++;
    if (s < 0.1) parched++;
  });
  check('open ground stays wet only where a shower has passed', soaked > 20 && parched > 1000, `${soaked} soaked, ${parched} dry`);
}

// Lightning: wet air full of storms strikes now and then, only out of strong rain cores, near or far.
{
  const sim = new Simulation(createState(4321));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Watcher' });
  sim.step();
  sim.state.weather.hold = 1;
  let bolts = 0;
  let cored = 0;
  for (let i = 0; i < 1200; i++) for (const e of sim.step()) if (e.type === 'thunder') { bolts++; if (rainAt(SKY, sim.state.weather, e.x, e.y) > SKY.lightning.core * 0.95) cored++; }
  check('storms throw lightning out of their rain cores', bolts > 0 && cored === bolts, `${cored}/${bolts} strikes`);
  sim.state.weather.hold = 0;
  let dry = 0;
  for (let i = 0; i < 600; i++) for (const e of sim.step()) if (e.type === 'thunder') dry++;
  check('dry air never strikes', dry === 0, `${dry}`);
}
// A close bolt comes down on the highest thing there: it jolts a body in the open, and a roof overhead takes it instead.
{
  const land = SKY.lightning.land as { tries: number; reach: number };
  const keep = { ...land };
  land.tries = 40;
  land.reach = 0;
  const sim = new Simulation(createState(4321));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Watcher' });
  sim.step();
  const me = sim.state.entities.get(sim.state.players.local ?? -1);
  const w = sim.state.weather;
  w.hold = 1;
  // Slide the drifting air so a strong rain core sits over the watcher.
  if (me) {
    let best = 0;
    let at = { x: 0, y: 0 };
    for (let j = -40; j <= 40; j++) for (let i = -40; i <= 40; i++) {
      const r = rainAt(SKY, w, me.pos.x + i * 250, me.pos.y + j * 250);
      if (r > best) [best, at] = [r, { x: i * 250, y: j * 250 }];
    }
    w.drift = { x: (w.drift?.x ?? 0) - at.x, y: (w.drift?.y ?? 0) - at.y };
  }
  const strike = (): boolean => {
    for (let i = 0; i < 600; i++)
      for (const e of sim.step())
        if (e.type === 'thunder' && me && Math.hypot(e.x - me.pos.x, e.y - me.pos.y) < 0.5) {
        sim.step();
        return true;
      }
    return false;
  };
  const hp = me?.hp ?? 0;
  const hit0 = strike();
  check('a bolt that comes down on you in the open jolts you', !!me && hit0 && me.hp < hp, `${hit0} ${hp} -> ${me?.hp}`);
  if (me) {
    me.hp = me.maxHp;
    me.status = {};
    const X = Math.floor(me.pos.x);
    const Y = Math.floor(me.pos.y);
    const z = Math.floor(sim.tiles.ground(me.pos.x, me.pos.y)) + 3;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) sim.state.volume.set(X + i, Y + j, z, shapeByte(shapeId('cube'), 0), tileCode('thatch'));
    const hit = strike();
    let heat = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) heat = Math.max(heat, sim.matter.get('fire', X + i, Y + j, z) + sim.matter.get('temp', X + i, Y + j, z));
    // A roof soaked by the downpour only scorches; a dry one, ahead of the rain, catches.
    check('under a roof the roof takes the bolt, not you', hit && heat > 0 && me.hp === me.maxHp, `heat ${heat}, ${me.hp}/${me.maxHp}`);
  }
  Object.assign(land, keep);
}

// Fog: a river breathes fog into the cells just above it; the wind rolls it away downwind and it thins slowly.
{
  const tiles = { surface: () => 10, ground: () => 10, peekChunk: () => ({}) } as unknown as ReadonlyTiles;
  const w = { ...weather(0, 0.1), hold: 0 };
  // Drawing never builds world: over chunks not in memory the fog feeds nothing and never asks for the ground there.
  {
    const unloaded = { peekChunk: () => undefined, surface: () => { throw new Error('built a chunk'); } } as unknown as ReadonlyTiles;
    const none = new AirSmoke(SKY.fog);
    setAirWater((x) => Math.abs(x) - 4);
    let ok = true;
    try { for (let i = 0; i < 4; i++) none.update(0.25, w, 0, 0, 12, fogFeed(unloaded)); } catch { ok = false; }
    check('fog never builds unloaded world', ok && none.at(w, 0, 0, 12.5) === 0, ok ? 'no ground read' : 'read the ground of an unloaded chunk');
  }
  const fog = new AirSmoke(SKY.fog);
  // A river along x = 0 (setAirWater is the world's hook; here a straight band).
  setAirWater((x) => Math.abs(x) - 4);
  const feed = fogFeed(tiles);
  for (let i = 0; i < 40; i++) fog.update(0.25, w, 0, 0, 12, feed);
  const over = fog.at(w, 0, 0, 12.5);
  const far = fog.at(w, 200, 0, 12.5);
  check('fog gathers over the river, not over dry land', over > 0.05 && far < over * 0.2, `${over.toFixed(3)} over, ${far.toFixed(3)} 200 m off`);
  // Wind 5 m/s for 30 s: the fog bank drifts 150 m downwind and keeps going rather than snapping back to the water.
  const before = over;
  setAirWater(null);
  for (let i = 0; i < 120; i++) {
    w.drift = { x: (w.drift?.x ?? 0) + 5 * 0.25, y: 0 };
    fog.update(0.25, w, 0, 0, 12, fogFeed(tiles));
  }
  const carried = fog.at(w, 150, 0, 12.5);
  const left = fog.at(w, 0, 0, 12.5);
  check('the wind rolls the fog away and it thins slowly', carried > before * 0.3 && left < carried * 0.5, `${carried.toFixed(3)} 150 m downwind, ${left.toFixed(3)} left over the water`);
}
// The night sky: stars fall after dark only, a shower's all fly out from one point, and what burns overhead lights the land.
{
  const sim = new Simulation(createState(4321));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Watcher' });
  sim.step();
  const w = sim.state.weather;
  w.hold = 0;
  w.shower = SKY.nightSky.falling.times;
  type Fall = Extract<SimEvent, { type: 'fallingStar' }>;
  const watch = (time: number, steps: number): Fall[] => {
    const seen: Fall[] = [];
    for (let i = 0; i < steps; i++) { w.time = time; for (const e of sim.step()) if (e.type === 'fallingStar') seen.push(e); }
    return seen;
  };
  const day = watch(0.5, 400);
  const night = watch(0.02, 1600);
  const due = (1600 / 20 / SKY.nightSky.falling.every) * SKY.nightSky.falling.times;
  check('stars fall by night at the shower\'s pace, never by day', day.length === 0 && night.length > due * 0.5 && night.length < due * 1.6, `${night.length} by night (${due.toFixed(0)} due), ${day.length} by day`);
  const sky = new FallingStars();
  for (const e of night) sky.add(e, 0);
  // Two paths flown backwards meet at the shower's point; every other path runs through it too (its circle holds it).
  const cross = (a: readonly number[], b: readonly number[]): number[] => [0, 1, 2].map((i) => (a[(i + 1) % 3] ?? 0) * (b[(i + 2) % 3] ?? 0) - (a[(i + 2) % 3] ?? 0) * (b[(i + 1) % 3] ?? 0));
  const rings = sky.list.map((s) => cross(s.from, s.way));
  const pt = cross(rings[0] ?? [], rings[1] ?? []);
  const size = Math.hypot(...pt);
  const miss = Math.max(...rings.map((r) => Math.abs(r.reduce((n, v, i) => n + v * (pt[i] ?? 0), 0)) / size));
  check('a shower streaks out of one point of the sky', rings.length > 3 && miss < 0.01 && sky.list.every((s) => s.from[2] > 0.2), `off by ${miss.toFixed(4)}`);
  w.aurora = 0;
  const dark = computeEnv(sim.state, 0);
  w.aurora = 1;
  const lit = computeEnv(sim.state, 0);
  check('an aurora tints the land under it', lit.ambG > dark.ambG * 1.1 && lit.ambG - dark.ambG > lit.ambR - dark.ambR, `${dark.ambG.toFixed(3)} -> ${lit.ambG.toFixed(3)}`);
  const one = new FallingStars();
  one.add({ type: 'fallingStar', az: 1, el: 0.8, way: 3, bright: 1 }, 10);
  const flash = one.light(dark, 11.2);
  check('a fireball lights the land and goes out', flash.ambG > dark.ambG * 1.3 && one.light(dark, 13).ambG === dark.ambG, `${dark.ambG.toFixed(3)} -> ${flash.ambG.toFixed(3)}`);
}
console.log(failures() === 0 ? 'weather checks passed' : `${failures()} weather checks FAILED`);
if (failures() > 0) throw new Error('weather checks failed');
