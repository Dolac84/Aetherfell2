// First-person view feel, headless: the view moves evenly between world steps, and blows and landings jolt it smoothly and gently.
import { TickClock } from '../src/clock';
import { CameraJolt } from '../src/render/cameraJolt';
import { CameraEye, type EyeBody } from '../src/render/cameraEye';
import { CONTENT } from '../src/content';
import type { HandPose, SimEvent } from '../src/types';
import { ViewInertia } from '../src/render/entities/viewInertia';
import { ViewKick } from '../src/render/entities/viewKick';
import { ViewSwap } from '../src/render/entities/viewSwap';
import { ViewWork } from '../src/render/entities/viewWork';
import { ViewTrail } from '../src/render/entities/viewTrail';
import { ViewBreath } from '../src/render/entities/viewBreath';
import { check, makeRng, spawner, world } from './smokeKit';

const STEP = 50;
const SPEED = 5;

/**
 * Walks a body at a steady speed and draws it at `hz` while a background ticker (every ~15 ms, late by up to `late` ms)
 * and every frame both run due steps. Returns the worst and the spread of each frame's move against the steady one.
 */
function frames(hz: number, late: number, seed: number): { worst: number; spread: number } {
  const rng = makeRng(seed);
  const clock = new TickClock(STEP, 0);
  let prev = 0;
  let pos = 0;
  const step = (now: number): void => {
    for (let n = clock.advance(now, true); n > 0; n--) {
      prev = pos;
      pos += SPEED * (STEP / 1000);
    }
  };
  // The ticker wakes every ~15 ms, each wake up to `late` ms after it was meant to (a busy page).
  let tick = rng.range(0, 15);
  let wake = tick + rng.range(0, late);
  let drawn: number | null = null;
  let worst = 0;
  let sum = 0;
  let sq = 0;
  let count = 0;
  const frameMs = 1000 / hz;
  for (let k = 1; k < hz * 6; k++) {
    const t = k * frameMs;
    while (wake < t) {
      step(wake);
      tick += 15 + rng.range(-1, 2);
      wake = Math.max(wake, tick + rng.range(0, late));
    }
    // A frame runs the steps due by its own time, then draws at that time.
    step(t);
    const x = prev + (pos - prev) * clock.alpha(t);
    if (drawn !== null && k > hz) {
      const err = (x - drawn) / ((SPEED * frameMs) / 1000) - 1;
      worst = Math.max(worst, Math.abs(err));
      sum += err;
      sq += err * err;
      count++;
    }
    drawn = x;
  }
  const mean = sum / count;
  return { worst, spread: Math.sqrt(sq / count - mean * mean) };
}

for (const hz of [60, 75, 120, 144, 240]) {
  const r = frames(hz, 4, hz);
  // Timed from when a step ran (not when it fell due), frames lurched by up to two thirds of their move at 144 Hz.
  check(`walking at ${hz} Hz moves the view evenly each frame`, r.worst < 0.1 && r.spread < 0.05, `worst ${(r.worst * 100).toFixed(0)}% off, spread ${(r.spread * 100).toFixed(0)}%`);
}

const c = new TickClock(STEP, 0);
check('a long stall is dropped, not caught up in a burst', c.advance(2000, true) <= 5 && c.advance(2001, true) === 0);
check('a paused clock runs no steps and draws at the newest step', c.advance(3000, false) === 0 && c.alpha(3000) === 0);

// --- Jolts of the view (render/cameraJolt.ts, content/viewFeel.ts).
const feel = CONTENT.viewFeel;
const { sim, me } = world();
const foe = spawner(sim).spawn('wolf', me.pos.x, me.pos.y + 2);
me.angle = 0;
type Track = { peak: { yaw: number; pitch: number; roll: number }; end: number; worstStep: number; path: number };
function track(events: SimEvent[], hz: number, seconds = 1.5, scale = 1): Track {
  const j = new CameraJolt();
  for (const e of events) j.onEvent(e, sim.state, me, feel);
  const peak = { yaw: 0, pitch: 0, roll: 0 };
  let last = { yaw: 0, pitch: 0, roll: 0 };
  let worstStep = 0;
  let path = 0;
  let end = 0;
  for (let k = 0; k < seconds * hz; k++) {
    const o = { ...j.step(1 / hz, feel, scale) };
    for (const a of ['yaw', 'pitch', 'roll'] as const) if (Math.abs(o[a]) > Math.abs(peak[a])) peak[a] = o[a];
    const d = Math.hypot(o.yaw - last.yaw, o.pitch - last.pitch, o.roll - last.roll);
    worstStep = Math.max(worstStep, d * hz);
    path += d;
    last = o;
    end = Math.hypot(o.yaw, o.pitch, o.roll);
  }
  return { peak, end, worstStep, path };
}
const deg = (r: number): string => `${((r * 180) / Math.PI).toFixed(2)}°`;
const hit = (damage: number, source = foe.id): SimEvent => ({ type: 'hit', target: me.id, source, damage, blocked: false, parried: false, x: me.pos.x, y: me.pos.y, z: me.z + 1 });
const left = track([hit(10)], 60);
check('a blow from your right turns the view away to the left and leans it, then it settles', left.peak.yaw < -0.01 && left.peak.yaw > -0.05 && left.peak.roll < 0 && left.end < 0.002, `turn ${deg(left.peak.yaw)}, lean ${deg(left.peak.roll)}, after 1.5 s ${deg(left.end)}`);
const big = track([hit(200)], 60);
check('even a huge blow keeps the view within a few degrees', Math.abs(big.peak.yaw) < 0.06 && Math.abs(big.peak.pitch) < 0.06 && Math.abs(big.peak.roll) < 0.06, `${deg(big.peak.yaw)} ${deg(big.peak.pitch)} ${deg(big.peak.roll)}`);
const slow = track([hit(25)], 50);
const fast = track([hit(25)], 240);
check('the same blow moves the view alike at 50 and 240 frames a second (smooth, not a fresh jump each frame)', Math.abs(slow.path - fast.path) / fast.path < 0.25 && fast.worstStep < 1.5, `path ${deg(slow.path)} vs ${deg(fast.path)}, fastest ${deg(fast.worstStep)}/s`);
const land = (speed: number): SimEvent => ({ type: 'land', entity: me.id, speed });
check('a plain jump lands without shaking the view; a long fall does', track([land(7.3)], 60).path < 1e-6 && track([land(14)], 60).path > 0.005);
check('screen shake off stills every jolt', track([hit(40), land(16)], 60, 1.5, 0).path === 0);
const mine: SimEvent = { type: 'hit', target: foe.id, source: me.id, damage: 12, blocked: false, parried: false, x: foe.pos.x, y: foe.pos.y, z: 1, power: 0.5 };
const landed = track([mine], 60);
check('your own blow landing only trembles the view a little', landed.path > 0 && Math.hypot(landed.peak.yaw, landed.peak.pitch, landed.peak.roll) < 0.01, deg(Math.hypot(landed.peak.yaw, landed.peak.pitch, landed.peak.roll)));

// --- Where the eye rides (render/cameraEye.ts, viewFeel.eye), driven frame by frame at 60 Hz.
const ed = feel.eye;
type Body = EyeBody;
function ride(frames: number, eye: CameraEye, body: Body, move: (b: Body, k: number) => void): { z: number[]; side: number[] } {
  const z: number[] = [];
  const side: number[] = [];
  for (let k = 0; k < frames; k++) {
    move(body, k);
    const o = eye.step(body, 1 / 60, ed);
    z.push(o.z - body.z);
    side.push(o.side);
  }
  return { z, side };
}
const fresh = (): Body => ({ x: 0, y: 0, z: 10, onGround: true, vz: 0, speed: 0, carried: false, downed: false, swim: false, low: 1 });
const walkAt = (v: number) => (b: Body): void => {
  b.x += v / 60;
  b.speed = v;
};
{
  const eye = new CameraEye();
  const b = fresh();
  const w = ride(240, eye, b, walkAt(4));
  const tail = w.z.slice(120);
  const depth = Math.max(...tail) - Math.min(...tail);
  const lows = tail.filter((v, i) => i > 0 && i < tail.length - 1 && v < (tail[i - 1] as number) && v <= (tail[i + 1] as number)).length;
  // 2 s of walking at 4 m/s is 8 m: about 4.7 footfalls.
  check('walking bobs the eye once a footfall, a few centimetres deep', depth > ed.bob * 0.8 && depth < ed.bob * 1.2 && lows >= 4 && lows <= 5, `${(depth * 100).toFixed(1)} cm, ${lows} footfalls in 8 m`);
  const stop = ride(60, eye, b, (x) => (x.speed = 0));
  const settled = Math.abs((stop.z[59] as number) - ed.height);
  let jump = 0;
  for (let i = 1; i < stop.z.length; i++) jump = Math.max(jump, Math.abs((stop.z[i] as number) - (stop.z[i - 1] as number)));
  check('stopping eases the bob away instead of freezing it mid-dip', settled < 0.003 && jump < 0.006, `${(settled * 1000).toFixed(1)} mm off after 1 s, biggest frame ${(jump * 1000).toFixed(1)} mm`);
  const run = ride(240, new CameraEye(), fresh(), walkAt(6.8));
  const rt = run.z.slice(120);
  check('running bobs deeper than walking', Math.max(...rt) - Math.min(...rt) > depth * 1.3, `${((Math.max(...rt) - Math.min(...rt)) * 100).toFixed(1)} cm`);
}
{
  const wall = ride(120, new CameraEye(), fresh(), (b) => (b.speed = 4));
  const deck = ride(120, new CameraEye(), fresh(), (b) => (b.x += 6 / 60));
  const still = (r: { z: number[] }): boolean => Math.max(...r.z) - Math.min(...r.z) < 1e-4;
  check('walking into a wall or standing on a moving deck does not bob', still(wall) && still(deck));
}
{
  // Stairs walked at 4 m/s: a 0.45 m step every 0.2 s, each coming up over one 50 ms world step.
  const eye = new CameraEye();
  const b = fresh();
  ride(30, eye, b, () => {});
  let rise = 0;
  let lastZ = 0;
  const up: number[] = [];
  for (let k = 0; k < 120; k++) {
    if (k < 60 && k % 12 < 3) b.z += 0.45 / 3;
    const o = eye.step(b, 1 / 60, ed, 0);
    if (k > 0) rise = Math.max(rise, (o.z - lastZ) * 60);
    lastZ = o.z;
    up.push(o.z - b.z);
  }
  check('stairs: the eye glides up each step instead of jumping', rise < 3.6 && Math.abs((up[119] as number) - ed.height) < 0.005, `fastest ${rise.toFixed(1)} m/s (the body: 9 m/s), ${(((up[119] as number) - ed.height) * 1000).toFixed(1)} mm off 1 s after`);
  const ramp = ride(120, new CameraEye(), fresh(), (x) => {
    x.x += 4 / 60;
    x.z += 2 / 60;
    x.speed = 4;
  });
  const lag = ramp.z.slice(60).reduce((a, v) => a + v, 0) / 60 - ed.height;
  const deck = fresh();
  deck.carried = true;
  const lift = ride(120, new CameraEye(), deck, (x) => (x.z += 4 / 60));
  check('an airship climbing fast carries the eye with it', Math.abs((lift.z[119] as number) - ed.height) < 0.002);
  check('walking up a slope never lags the eye', Math.abs(lag) < ed.bob, `${(lag * 100).toFixed(1)} cm`);
}
{
  const land = (vz: number): number => {
    const eye = new CameraEye();
    const b = fresh();
    ride(20, eye, b, () => {});
    b.onGround = false;
    b.vz = vz;
    ride(1, eye, b, () => {});
    b.onGround = true;
    b.vz = 0;
    const r = ride(60, eye, b, () => {});
    return { low: Math.min(...r.z) - ed.height, end: (r.z[59] as number) - ed.height } as unknown as number;
  };
  const jump = land(-7.3) as unknown as { low: number; end: number };
  const stair = land(-4.8) as unknown as { low: number; end: number };
  const fall = land(-20) as unknown as { low: number; end: number };
  check('landing a jump dips the eye a little and springs back; stepping down a stair does not', jump.low < -0.03 && jump.low > -0.08 && Math.abs(jump.end) < 0.002 && stair.low > -0.001, `jump ${(jump.low * 100).toFixed(1)} cm, stair ${(stair.low * 100).toFixed(1)} cm`);
  check('a long fall dips deeper, within reason', fall.low < jump.low && fall.low >= -ed.land.cap - 0.005, `${(fall.low * 100).toFixed(1)} cm`);
}
{
  const eye = new CameraEye();
  const b = fresh();
  ride(20, eye, b, () => {});
  b.x += 300;
  b.z += 40;
  const o = eye.step(b, 1 / 60, ed);
  check('waking somewhere else puts the eye there at once', Math.abs(o.z - b.z - ed.height) < 0.01);
  b.downed = true;
  const down = ride(60, eye, b, () => {});
  check('being knocked down lowers the eye over a moment, not in one frame', (down.z[0] as number) > ed.height - 0.3 && Math.abs((down.z[59] as number) - ed.downed) < 0.01, `${(down.z[0] as number).toFixed(2)} m then ${(down.z[59] as number).toFixed(2)} m`);
  const lie = eye.step(b, 1 / 60, ed).roll;
  check('lying knocked down the view rolls onto its side', Math.abs(lie - ed.downedRoll) < 0.01, `${lie.toFixed(2)} rad`);
  b.downed = false;
  const up: number[] = [];
  for (let k = 0; k < 60; k++) up.push(eye.step(b, 1 / 60, ed).roll);
  check('getting up rights the view smoothly', (up[0] as number) > ed.downedRoll * 0.8 && Math.abs(up[59] as number) < 0.01);
}
{
  // Afloat: treading water, then swimming, then wading out onto the bank.
  const eye = new CameraEye();
  const b = fresh();
  b.swim = true;
  const still = ride(300, eye, b, () => {});
  const range = (a: number[]) => Math.max(...a) - Math.min(...a);
  const tread = still.z.slice(120);
  let fast = 0;
  for (let k = 1; k < still.z.length; k++) fast = Math.max(fast, Math.abs((still.z[k] as number) - (still.z[k - 1] as number)) * 60);
  check('treading water, the eye rises and sinks slowly', range(tread) > ed.swim.tread * 1.6 && fast < 0.4, `${(range(tread) * 100).toFixed(1)} cm, at most ${fast.toFixed(2)} m/s`);
  const swim = ride(300, eye, b, walkAt(2));
  let footfall = 0;
  for (let k = 0; k < 20; k++) {
    eye.footstep();
    footfall = Math.max(footfall, Math.abs(eye.step(b, 1 / 60, ed).z - (swim.z.at(-1) as number) - b.z));
  }
  check('swimming quickens it into strokes that roll you side to side, with no footfall bob', range(swim.z.slice(120)) > range(tread) && range(swim.side.slice(120)) > 0.02 && footfall < 0.05, `${(range(swim.side.slice(120)) * 100).toFixed(1)} cm across`);
  b.swim = false;
  const out = ride(120, eye, b, () => {});
  check('stepping out of the water the swim fades out', Math.abs((out.z.at(-1) as number) - ed.height) < 0.003 && Math.abs(out.side.at(-1) as number) < 0.002);
}

// --- The held item's weight (render/entities/viewInertia.ts) and its blow spring, at any frame rate.
{
  const def = CONTENT.viewmodel.inertia;
  const swing = (hz: number, path: (t: number) => { x: number; y: number; z: number }, seconds: number): { pose: HandPose; lo: HandPose; hi: HandPose } => {
    const inn = new ViewInertia();
    const lo = { x: 0, y: 0, z: 0, lean: 0, pitch: 0, roll: 0, reach: 1 };
    const hi = { ...lo };
    let pose = { ...lo };
    for (let k = 0; k <= seconds * hz; k++) {
      pose = { ...lo, x: 0, y: 0, z: 0 };
      pose.x = pose.y = pose.z = 0;
      inn.apply(pose, path(k / hz), 0, 1 / hz, def);
      for (const a of ['x', 'y', 'z'] as const) {
        lo[a] = Math.min(lo[a], pose[a]);
        hi[a] = Math.max(hi[a], pose[a]);
      }
    }
    return { pose, lo, hi };
  };
  // Standing, then walking ahead (+x, the view's way) at 4 m/s from 0.5 s.
  const go = (t: number) => ({ x: Math.max(0, t - 0.5) * 4, y: 0, z: 10 });
  const a = swing(60, go, 2.5);
  const b = swing(144, go, 2.5);
  check('setting off swings the item back toward you a little, then it settles while you walk on', a.lo.z < -0.008 && a.lo.z > -def.most && Math.abs(a.pose.z) < 1e-3, `${(a.lo.z * 100).toFixed(1)} cm back, ${(a.pose.z * 1000).toFixed(2)} mm after 2 s`);
  check('the same at 60 and 144 frames a second', Math.abs(a.lo.z - b.lo.z) < 0.004, `${(a.lo.z * 100).toFixed(1)} vs ${(b.lo.z * 100).toFixed(1)} cm`);
  // A jump: up at 7.2 m/s, falling under gravity, landing 0.65 s later.
  const hop = (t: number) => {
    const s = Math.min(Math.max(0, t - 0.5), 0.6545);
    return { x: 0, y: 0, z: 10 + 7.2 * s - 11 * s * s };
  };
  const j = swing(60, hop, 2.5);
  check('a jump and its landing swing the item down, then it settles', j.lo.y < -0.01 && j.lo.y > -def.most && Math.abs(j.pose.y) < 1e-3, `${(j.lo.y * 100).toFixed(1)} cm`);
  const side = swing(60, (t) => ({ x: 0, y: Math.max(0, t - 0.5) * 4, z: 10 }), 2);
  check('a sidestep to the right leaves the item to the left a moment', side.lo.x < -0.008 && side.hi.x < 0.004, `${(side.lo.x * 100).toFixed(1)} cm`);
  const door = swing(60, (t) => ({ x: t < 1 ? 0 : 500, y: 0, z: 10 }), 2);
  check('going through a door to elsewhere does not swing it', Math.max(-door.lo.x, door.hi.x, -door.lo.z, door.hi.z, -door.lo.y, door.hi.y) < 1e-6);
}
{
  const peak = (hz: number): number => {
    const kick = new ViewKick();
    kick.landed(1);
    let lo = 0;
    for (let k = 0; k < hz; k++) {
      const pose = { x: 0, y: 0, z: 0, lean: 0, pitch: 0, roll: 0, reach: 1 };
      kick.apply(pose, 1 / hz);
      lo = Math.min(lo, pose.z);
    }
    return lo;
  };
  check('a blow rings the item alike at 20, 60 and 144 frames a second', Math.abs(peak(20) - peak(144)) < 0.006 && Math.abs(peak(60) - peak(144)) < 0.002, `${peak(20).toFixed(3)} ${peak(60).toFixed(3)} ${peak(144).toFixed(3)} m`);
}
{
  // Changing what is held: what shows and how far down it is, frame by frame at 60 Hz.
  const run = (ev: Extract<SimEvent, { type: 'equip' }>, last: string | null, now: string | null) => {
    const sw = new ViewSwap();
    sw.onEquip(ev, last);
    const seen: { shown: string | null; dip: number }[] = [{ shown: sw.shown(now), dip: sw.dip }];
    for (let k = 0; k < 60; k++) {
      sw.step(1 / 60, CONTENT.viewmodel.stow.time, CONTENT.viewmodel.fling.time);
      seen.push({ shown: sw.shown(now), dip: sw.dip });
    }
    let jump = 0;
    for (let k = 1; k < seen.length; k++) jump = Math.max(jump, Math.abs(seen[k]!.dip - seen[k - 1]!.dip));
    const swapAt = seen.findIndex((s) => s.shown === now);
    return { seen, jump, swapAt };
  };
  const take = run({ type: 'equip', entity: 1, item: 'gear:axe:iron:common' }, 'gear:sword:iron:common', 'gear:axe:iron:common');
  check('taking an axe from the pack lowers the sword first, then raises the axe, without a jump', take.seen[0]!.shown === 'gear:sword:iron:common' && take.seen[0]!.dip < 0.01 && take.swapAt > 10 && (take.seen[take.swapAt]!.dip > 0.95) && take.jump < 0.12 && take.seen.at(-1)!.dip === 0, `swaps at frame ${take.swapAt}, biggest step ${take.jump.toFixed(3)}`);
  const draw = run({ type: 'equip', entity: 1, item: 'gear:sword:iron:common', sheathe: 'out' }, null, 'gear:sword:iron:common');
  check('drawing from bare hands lowers the fists first', draw.seen[0]!.shown === null && draw.seen[0]!.dip < 0.01 && draw.swapAt > 10 && draw.jump < 0.12);
  const away = run({ type: 'equip', entity: 1, item: null, sheathe: 'in' }, 'gear:sword:iron:common', null);
  check('putting away lowers the item, then the fists rise', away.seen[0]!.shown === 'gear:sword:iron:common' && away.swapAt > 10 && away.jump < 0.12 && away.seen.at(-1)!.dip === 0);
  const thrown = run({ type: 'equip', entity: 1, item: null }, 'gear:spear:iron:common', null);
  {
    const vm = CONTENT.viewmodel;
    const sw = new ViewSwap();
    sw.onEquip({ type: 'equip', entity: 1, item: null }, 'gear:spear:iron:common');
    sw.onThrown();
    const seen: (string | null)[] = [];
    for (let k = 0; k < 30; k++) {
      sw.step(1 / 60, vm.stow.time, vm.fling.time);
      seen.push(sw.shown(null));
    }
    const out = seen.lastIndexOf('gear:spear:iron:common') + 1;
    check('a thrown spear is flung out for a moment before it is gone', Math.abs(out / 60 - vm.fling.time) < 0.03 && seen.slice(out).every((x) => x === null), `${out} frames`);
    const drop = new ViewSwap();
    drop.onEquip({ type: 'equip', entity: 1, item: null }, 'gear:spear:iron:common');
    drop.step(1 / 60, vm.stow.time, vm.fling.time);
    drop.onThrown();
    check('a thing dropped at your feet is not flung, even if you throw from the bag after', drop.shown(null) === null);
  }
  check('a thrown thing is gone at once and the empty hand rises from the hip', thrown.swapAt === 0 && thrown.seen[0]!.dip > 0.95 && thrown.jump < 0.12 && thrown.seen.at(-1)!.dip === 0);
  {
    const sw = new ViewSwap();
    sw.raise();
    const first = sw.dip;
    for (let k = 0; k < 60; k++) sw.step(1 / 60, CONTENT.viewmodel.stow.time, CONTENT.viewmodel.fling.time);
    check('getting up or closing the glider raises what is held from the hip', first > 0.95 && sw.dip === 0 && sw.shown('gear:sword:iron:common') === 'gear:sword:iron:common');
  }
}
{
  // Working a recipe: frames at `hz` while the world ticks at 20 Hz, then the work stops.
  const { me } = world();
  const wdef = CONTENT.viewmodel.work;
  const every = CONTENT.rules.crafting.stroke;
  const work = (hz: number, recipe: string) => {
    const vw = new ViewWork();
    const a = me.actor!;
    a.working = { recipe, t: 0, x: me.pos.x, y: me.pos.y, hp: 10 };
    const ys: number[] = [];
    const xs: number[] = [];
    const lands: number[] = [];
    let ms = 0;
    for (let k = 0; k < hz * 5; k++) {
      ms += 1000 / hz;
      const ticks = Math.floor(ms / 50);
      if (k < hz * 3.5 && a.working) a.working.t = ticks;
      else if (k === Math.floor(hz * 3.5)) delete a.working;
      const pose = { x: 0, y: 0, z: 0, lean: 0, pitch: 0, roll: 0, reach: 1 };
      if (vw.apply(pose, me, (ms % 50) / 50, 1 / hz, wdef)) lands.push(ms / 50);
      ys.push(pose.y);
      xs.push(pose.x);
    }
    delete a.working;
    return { ys, xs, lands, vw };
  };
  const h = work(60, 'planks');
  const top = Math.max(...h.ys.slice(60, 180));
  // Each landing falls on a stroke's tick, and right after it the hand is at its lowest.
  const onBeat = h.lands.every((t) => Math.abs(t / every - Math.round(t / every)) < 1.5 / every);
  check('working lifts the hand and brings it down on every stroke, on its beat', h.lands.length >= 4 && onBeat && top > wdef.place.y + wdef.lift * 0.9, `${h.lands.length} strokes, top ${(top * 100).toFixed(1)} cm`);
  let upJump = 0;
  for (let k = 1; k < h.ys.length; k++) upJump = Math.max(upJump, h.ys[k]! - h.ys[k - 1]!);
  check('the hand rises smoothly (only the blow itself is quick)', upJump < 0.01, `${(upJump * 100).toFixed(2)} cm a frame at most`);
  check('it eases away when the work ends', Math.abs(h.ys.at(-1)!) < 0.002 && h.vw.mix < 0.05);
  const hi = work(144, 'planks');
  check('strokes land alike at 60 and 144 frames a second', Math.abs(hi.lands.length - h.lands.length) <= 1 && Math.abs(Math.max(...hi.ys.slice(144, 432)) - top) < 0.004);
  const r = work(60, 'roastVenison');
  const spread = Math.max(...r.xs.slice(60, 180)) - Math.min(...r.xs.slice(60, 180));
  check('roasting over a fire stirs instead of hammering', r.lands.length === 0 && spread > wdef.stir && Math.max(...r.ys.slice(60, 180)) - Math.min(...r.ys.slice(60, 180)) < 0.002, `${(spread * 100).toFixed(1)} cm round`);
}
{
  // A sweep's ribbon covers the same stretch of time at any frame rate.
  const span = (hz: number): number => {
    const tr = new ViewTrail();
    for (let k = 0; k < hz; k++) tr.push(k, k, k, k, k / hz, CONTENT.viewmodel.trail.time);
    const p = tr.points;
    return (p.at(-1)?.t ?? 0) - (p[0]?.t ?? 0);
  };
  const a = span(30);
  const b = span(144);
  check('a swing trail is as long at 144 frames a second as at 30', Math.abs(a - b) < 0.04 && Math.abs(b - CONTENT.viewmodel.trail.time) < 0.02, `${a.toFixed(3)} s and ${b.toFixed(3)} s`);
}
{
  // Breathing: shallow and slow rested, deeper and quicker spent, and never a jump as stamina changes.
  const sway = CONTENT.viewmodel.sway;
  const br = new ViewBreath();
  const run = (left: number, n: number): number[] => Array.from({ length: n }, () => br.step(1 / 60, left, sway));
  const rested = run(1, 240);
  const spent = run(0, 600);
  const depth = (ys: number[]): number => Math.max(...ys.slice(-180)) - Math.min(...ys.slice(-180));
  const all = [...rested, ...spent];
  let jump = 0;
  for (let k = 1; k < all.length; k++) jump = Math.max(jump, Math.abs(all[k]! - all[k - 1]!));
  check('out of breath, the hand heaves deeper than at rest', depth(spent) > depth(rested) * 2.5, `${(depth(rested) * 1000).toFixed(1)} mm then ${(depth(spent) * 1000).toFixed(1)} mm`);
  check('the breath never jumps as you tire', jump < 0.002, `${(jump * 1000).toFixed(2)} mm a frame at most`);
}
