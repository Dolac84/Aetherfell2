// Waves on a beach: they run up the sand and leave it, higher in a storm, and what they reach they wet, put out, wash clean and carry; a sheltered or frozen shore lies quiet, and the drawn sea is the one the sim feels
import { check, failures } from './matterKit';
import { atSea } from './seaKit';
import { CONTENT, thingDef } from '../src/content';
import { GROUND_Z, type SurfSpot, TICK_RATE, isSea, surfNow, surfSpot, swellHeight } from '../src/types';
import { kindled } from '../src/sim/hearthwood';
import { breakers, broach, overSurf, washOver, washed } from '../src/sim/surf';
import { Ripples } from '../src/render/gpu/gpuWater';
import { shoreField } from '../src/render/gpu/gpuShore';
import { SeaSurface } from '../src/render/vfx/seaSurface';
import { Tracks } from '../src/render/vfx/tracks';

const { sim, me, s, ctx, run, put, haven } = atSea();
const R = CONTENT.rules.sea.surf;
const T = sim.tiles;
const at: SurfSpot = { d: 0, nx: 0, ny: 0, open: 0 };
const beat = R.period * TICK_RATE;
const weather = (wind: number, rain: number): void => {
  Object.assign(s.weather.wind, { x: wind, y: 0 });
  Object.assign(s.weather.windTarget, { x: wind, y: 0 });
  s.weather.nextShift = 1e9;
  s.weather.hold = rain;
};

// An open, gently rising beach by the haven.
const from = haven.falls!.beach!.at;
let best = { score: 9, x: 0, y: 0, nx: 0, ny: 0 };
for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) {
  const [x, y] = [from.x + i * 25, from.y + j * 25];
  if (!T.loaded(x, y) || Math.abs(T.ground(x, y)) > 1.5 || !surfSpot(T, R, x, y, at) || at.open < 0.9) continue;
  const [sx, sy, nx, ny] = [x + at.nx * at.d, y + at.ny * at.d, at.nx, at.ny];
  const [g2, g6, g20, g60] = [2, 6, 20, 60].map((d) => T.ground(sx + nx * d, sy + ny * d)) as [number, number, number, number];
  if (g2 < 0.05 || g6 < g2 || g20 < 1.3 || g60 < 1.5) continue;
  const score = Math.abs(g2 - 0.2) + Math.abs(g6 - 0.6) + Math.hypot(i, j) * 0.01;
  if (score < best.score) best = { score, x: sx, y: sy, nx, ny };
}
check('there is an open beach by the haven', best.score < 1, best.score.toFixed(2));
const up = (d: number): [number, number] => [best.x + best.nx * d, best.y + best.ny * d];
const highest = (): { most: number; dry: number; far: number } => {
  let [most, dry, far] = [0, 0, 0];
  const t = s.tick;
  for (let k = 0; k < beat * 8; k += 3) {
    s.tick = t + k;
    for (let d = 1; d < 20; d += 0.5) if (washOver(ctx, ...up(d)) > 0) far = Math.max(far, d);
    const w = washOver(ctx, ...up(2));
    most = Math.max(most, w);
    if (w === 0) dry++;
  }
  s.tick = t;
  return { most, dry: dry / ((beat * 8) / 3), far };
};
weather(2, 0);
const calm = highest();
weather(12, 0);
const storm = highest();
check('a wave runs up the sand and leaves it again', calm.most > 0 && calm.dry > 0.3, JSON.stringify(calm));
check('a gale sends them further up the beach', storm.far > calm.far + 1.5, `${calm.far} -> ${storm.far} m`);

// Sim and picture agree on where the shore is and how the water stands.
{
  const V = 129;
  const [ox, oy] = [Math.floor(best.x) - 64, Math.floor(best.y) - 64];
  const h = new Float32Array(V * V * 4);
  const rgba = new Uint32Array(V * V);
  const sea = (x: number, y: number): boolean => isSea(T, x + 0.5, y + 0.5);
  for (let j = 0, k = 0; j < V; j++) for (let i = 0; i < V; i++, k++) {
    const [x, y] = [ox + i, oy + j];
    const w = sea(x, y);
    h[k * 4] = w || sea(x - 1, y) || sea(x, y - 1) || sea(x - 1, y - 1) ? 0 : T.ground(x, y);
    rgba[k] = w ? 0xff000000 : 0;
  }
  const t0 = performance.now();
  for (let n = 0; n < 60; n++) shoreField(h, rgba, V, 1, true), n < 59 && h.forEach((_, k) => k % 4 === 2 && (h[k] = 0));
  const ms = (performance.now() - t0) / 60;
  let [off, n] = [0, 0];
  for (let j = 30; j < 100; j += 3) for (let i = 30; i < 100; i += 3) {
    const c = h[(j * V + i) * 4 + 2]!;
    if (Math.abs(c) < 64 || !surfSpot(T, R, ox + i, oy + j, at) || Math.abs(at.d) > 15) continue;
    off += Math.abs(at.d - (Math.sign(c) * Math.floor(Math.abs(c) - 64)) / 64);
    n++;
  }
  check('the drawn shore lies where the sim has it', n > 50 && off / n < 0.8, `${(off / n).toFixed(2)} m off over ${n} (${ms.toFixed(2)} ms a fill)`);
  const view = new SeaSurface(new Ripples().swell);
  view.step(s, best.x, best.y, 1, () => 1);
  const [x, y] = up(-6);
  check('the drawn breakers stand as high as the ones that lift swimmers', Math.abs(view.lift(T, x, y) - breakers(ctx, x, y)) < 0.25, `${view.lift(T, x, y).toFixed(2)} / ${breakers(ctx, x, y).toFixed(2)}`);
}

// Prints below the wave's reach are gone when it has passed; those above stay.
{
  const tracks = new Tracks();
  const view = new SeaSurface(new Ripples().swell);
  const walk = (d: number): [number, number] => {
    for (let k = 0; k < 40; k++) {
      const [x, y] = up(d);
      const px = x - best.ny * (k * 0.1 - 2);
      const py = y + best.nx * (k * 0.1 - 2);
      tracks.step([{ id: d, x: px, y: py, z: T.ground(px, py), vx: -best.ny * 2, vy: best.nx * 2, radius: 0.35 } as never], T, s.volume, best.x, best.y, 0.001);
    }
    return up(d);
  };
  const near = walk(2);
  const far = walk(16);
  const left = (p: [number, number]): number => {
    let n = 0;
    for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) if (tracks.at(p[0] + i / 10, p[1] + j / 10)[0] > 0) n++;
    return n;
  };
  const before = [left(near), left(far)];
  const t = s.tick;
  for (let k = 0; k < beat * 2; k += 6) {
    s.tick = t + k;
    view.step(s, best.x, best.y, 1, () => 1);
    tracks.step([], T, s.volume, best.x, best.y, 0.1, () => view.wash(T, best.x, best.y));
  }
  s.tick = t;
  check('the waves wash footprints off the wet sand and leave those above', before[0]! > 5 && before[1]! > 5 && left(near) === 0 && left(far) > 0, `${before} -> ${left(near)},${left(far)}`);
}

// In the wash: soaked, shoved about, slapped by crests.
{
  const [x, y] = up(-4);
  put(x, y, T.ground(x, y));
  me.status = {} as never;
  let moved = 0;
  let slapped = 0;
  for (let k = 0; k < beat * 2; k++) {
    const was = { ...me.pos };
    slapped += run(1).filter((e) => e.type === 'splash' && Math.hypot(e.x - me.pos.x, e.y - me.pos.y) < 1 && e.force > 0.2).length;
    moved = Math.max(moved, (me.pos.x - was.x) * best.nx + (me.pos.y - was.y) * best.ny);
  }
  check('breakers slap whoever stands in them and shove them shoreward', slapped > 0 && moved * TICK_RATE > 0.3, `${slapped}, ${(moved * TICK_RATE).toFixed(2)} m/s`);
  const [sx, sy] = up(1.5);
  put(sx, sy, T.ground(sx, sy));
  me.status = {} as never;
  run(beat * 2, () => ({}));
  check('a wave up the sand wets whoever stands there', 'wet' in (me.status ?? {}), JSON.stringify(me.status));
}

// What it reaches: fire put out, blood taken, sand soaked, things carried up and left.
{
  const [x, y] = up(2);
  const fire = kindled(ctx, ctx.spawn('campfire', x, y, { z: T.ground(x, y), prevZ: T.ground(x, y) }));
  const [hx, hy] = up(18);
  const safe = kindled(ctx, ctx.spawn('campfire', hx, hy, { z: T.ground(hx, hy), prevZ: T.ground(hx, hy) }));
  const lit = (e: typeof fire): boolean => (e.stored?.length ?? 0) > 0;
  const m = sim.matter;
  const [bx, by] = [Math.floor(x), Math.floor(y)];
  m.set('blood', bx, by, GROUND_Z, 200);
  check('sand under the waves is soaked, sand above is not', m.wetness(bx, by, GROUND_Z) > 170 && !washed(ctx, hx, hy), `${m.wetness(bx, by, GROUND_Z)}`);
  const [wx, wy] = up(-5);
  const log = ctx.spawn('crate', wx, wy, { z: 0, prevZ: 0 });
  const was = [lit(fire), lit(safe)];
  put(...up(30), T.ground(...up(30)));
  run(beat * 6);
  check('a fire laid too low on the beach is drowned, one above burns on', was[0]! && was[1]! && !lit(fire) && lit(safe), `${was} -> ${lit(fire)},${lit(safe)}`);
  check('blood on the sand is washed away', m.get('blood', bx, by, GROUND_Z) === 0, `${m.get('blood', bx, by, GROUND_Z)}`);
  const inland = (log.pos.x - best.x) * best.nx + (log.pos.y - best.y) * best.ny;
  check('goods in the surf come ashore', inland > 0, `${inland.toFixed(1)} m in, from -5`);
}

// Noise is lost in the surf; a boat side on to it is in trouble, bow on is not.
{
  const share = overSurf(ctx, ...up(2));
  check('the surf drowns a noise on the beach and not one inland', share < 0.6 && overSurf(ctx, ...up(60)) === 1, share.toFixed(2));
  const [x, y] = up(-5);
  const shore = Math.atan2(best.ny, best.nx);
  const side = broach(ctx, x, y, shore + Math.PI / 2);
  const bow = broach(ctx, x, y, shore);
  check('a boat lies side on to the breakers or bow on', !!side && !!bow && side.beam > 0.9 && bow.beam < 0.4 && side.height > 0.5, JSON.stringify([side, bow]));
  const flood = (yaw: number): number => {
    const b = ctx.spawn('rowboat', x, y, { z: 0, prevZ: 0 });
    b.angle = yaw;
    let most = 0;
    for (let k = 0; k < beat; k++) {
      Object.assign(b.pos, { x, y });
      b.angle = yaw;
      run(1);
      most = Math.max(most, b.craft?.flood ?? 0);
    }
    b.dead = true;
    run(2);
    return most;
  };
  put(...up(30), T.ground(...up(30)));
  weather(12, 1);
  const [a, c] = [flood(shore + Math.PI / 2), flood(shore)];
  check('a small boat side on in a gale ships water, bow on far less', a > 0 && a > c * 1.5, `${a.toFixed(3)} / ${c.toFixed(3)} (${thingDef(CONTENT, 'rowboat').name})`);
}

// A lake shore has none.
{
  const height = swellHeight(CONTENT.rules.sea.swell, s.weather.wind, 0);
  check('the surf follows the swell', surfNow(R, height, 0).lift > surfNow(R, 0.1, 0).lift * 3);
  check('inland there is no surf', breakers(ctx, ...up(200)) === 0 && !washed(ctx, ...up(200)));
}
console.log(failures() ? `${failures()} FAILED` : 'surf ok');
if (failures()) throw new Error('surf checks failed');
