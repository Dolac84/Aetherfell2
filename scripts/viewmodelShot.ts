// Draws the first-person weapon in a row of poses into PNG pictures (SHOT=/some/dir) and checks it
// paints something sensible. Pictures are scaled up 3× so the pixels can be judged by eye.
import { Simulation, createState } from '../src/sim';
import { ViewModel } from '../src/render/entities/viewModel';
import { computeEnv, LightMap } from '../src/render/lighting';
import type { Surface } from '../src/render/vfx/glow';
import type { Entity, SpellId, SwingDir } from '../src/types';
import { CONTENT, dirAngle, runeRing } from '../src/content';
import { png } from './shotPng';

declare const process: { env: Record<string, string | undefined> };
const fsName = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsName)) as { writeFileSync(path: string, data: Uint8Array): void; mkdirSync(path: string, o: { recursive: boolean }): void };

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}


const W = 320;
const H = 200;
function backdrop(s: Surface, night: boolean): void {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sky = y < H * 0.5;
      const t = sky ? y / (H * 0.5) : (y - H * 0.5) / (H * 0.5);
      const n = ((x * 7 + y * 13) % 5) / 90;
      const r = night ? (sky ? 8 + t * 10 : 14 + t * 6) : sky ? 110 + t * 60 : 70 + t * 20;
      const g = night ? (sky ? 10 + t * 14 : 20 + t * 8) : sky ? 150 + t * 50 : 100 + t * 25;
      const b = night ? (sky ? 24 + t * 22 : 16 + t * 6) : sky ? 210 : 60 + t * 10;
      s.pixels[y * W + x] = (0xff000000 | (Math.min(255, b * (1 + n)) << 16) | (Math.min(255, g * (1 + n)) << 8) | Math.min(255, r * (1 + n))) >>> 0;
    }
  }
  // A dummy to hit: a post.
  for (let y = 60; y < 140; y++) for (let x = 150; x < 170; x++) s.pixels[y * W + x] = 0xff2a4a6a;
}

const sim = new Simulation(createState(4242));
sim.enqueue({ type: 'join', playerId: 'local', name: 'Tester' });
sim.step();
const me = sim.state.entities.get(sim.state.players['local'] as number) as Entity;
const lm = new LightMap();
const surface: Surface = { width: W, height: H, pixels: new Uint32Array(W * H) };
const dir = process.env.SHOT;
if (dir) fs.mkdirSync(dir, { recursive: true });

function pose(weapon: string | null, kind: 'rest' | 'guard' | SwingDir, t: number, power = 0.6): Entity {
  const a = me.actor;
  if (!a) throw new Error('no actor');
  a.weapon = weapon;
  a.swing = null;
  a.charge = null;
  a.guard = null;
  if (kind === 'guard') a.guard = 'left';
  else if (kind !== 'rest') a.swing = { dir: kind, angle: dirAngle(kind), t: Math.floor(t * 20), strikeAt: 10, recover: 28, struck: false, power };
  return me;
}

let frame = 0;
let swim = false;
function shot(name: string, night: boolean, warm = true, vm = new ViewModel()): number {
  for (let w = 0; w < 24 && warm; w++) {
    backdrop(surface, night);
    vm.draw(surface, me, computeEnv(sim.state, 0, me.pos.x, me.pos.y), lm, { yaw: 0.3, pitch: 0, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: 0, dt: 1 / 60, time: 0.5 + w / 60, wind: { x: 0, y: 0 }, swim });
  }
  backdrop(surface, night);
  const env = computeEnv(sim.state, 0, me.pos.x, me.pos.y);
  const f = { yaw: 0.3, pitch: 0, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: 0, dt: 1 / 60, time: 1 + frame++ / 60, wind: { x: 0, y: 0 }, swim };
  vm.draw(surface, me, env, lm, f);
  if (dir) fs.writeFileSync(`${dir}/${name}.png`, png(W, H, surface.pixels, 3));
  let lit = 0;
  for (let i = 0; i < surface.pixels.length; i++) if (((surface.pixels[i] as number) & 0xffffff) !== ((surface.pixels[i - 1] ?? 0) & 0xffffff)) lit++;
  return lit;
}

const weapons = ['gear:sword:iron:common', 'gear:axe:iron:common', 'gear:hammer:iron:common', 'gear:spear:iron:common', 'torch', null];
for (const w of weapons) {
  pose(w, 'rest', 0);
  const n = shot(`rest_${w ?? 'fist'}`, false);
  check(`${w ?? 'fist'} draws at rest`, n > 400, `${n} edges`);
}
for (const w of ['gear:sword:iron:common', 'torch']) {
  for (const dirn of ['left', 'right', 'thrust', 'overhead', 'downRight', 'upLeft'] as const) {
    // A run of frames through one swing so the ribbon builds up.
    const vm = new ViewModel();
    pose(w, dirn, 0);
    for (let k = 0; k <= 14; k++) {
      me.actor!.swing!.t = 0;
      pose(w, dirn, 0);
      (me.actor!.swing as { t: number }).t = Math.floor((k / 14) * 12);
      const last = k === 14;
      const n = shot(`${w}_${dirn}_${k}`, w === 'torch', k === 0 && false, vm);
      if (last) check(`${w} ${dirn} swing draws`, n > 400, `${n}`);
    }
  }
}
pose('gear:sword:iron:common', 'guard', 0);
shot('guard_sword', false);
// Bare hands: a raised guard, a punch, and the off hand lifted to gather a spell (armed and bare).
pose(null, 'guard', 0);
check('fists draw in a guard', shot('guard_fist', false) > 400);
pose(null, 'thrust', 0.4);
check('a punch draws', shot('punch_fist', false) > 400);
for (const w of [null, 'gear:sword:iron:common']) {
  pose(w, 'rest', 0);
  shot(`still_${w ?? 'fist'}`, true);
  const before = surface.pixels.slice();
  me.actor!.sheet.channel = { spell: 'fire' as SpellId, t: 30 };
  shot(`cast_${w ?? 'fist'}`, true);
  delete me.actor!.sheet.channel;
  let changed = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W / 2; x++) if (surface.pixels[y * W + x] !== before[y * W + x]) changed++;
  check(`casting lifts a glowing hand on the left (${w ?? 'fist'})`, changed > 300, `${changed} pixels`);
}
// Working a recipe: the hand at the top of a stroke, bare and with an axe (a run of frames so the motion eases in).
for (const w of [null, 'gear:axe:iron:common']) {
  pose(w, 'rest', 0);
  const vm = new ViewModel();
  shot(`still_work_${w ?? 'fist'}`, false, true, vm);
  const before = surface.pixels.slice();
  me.actor!.working = { recipe: 'planks', t: 0, x: me.pos.x, y: me.pos.y, hp: 99 };
  for (let k = 0; k < 40; k++) {
    me.actor!.working.t = k;
    shot(`work_${w ?? 'fist'}_${k}`, false, false, vm);
  }
  let changed = 0;
  for (let i = 0; i < before.length; i++) if (surface.pixels[i] !== before[i]) changed++;
  delete me.actor!.working;
  check(`working moves the hand (${w ?? 'fist'})`, changed > 300, `${changed} pixels`);
}
// Letting a spell go: the raised hand shoves out with a flare, then settles.
{
  pose(null, 'rest', 0);
  const vm = new ViewModel();
  me.actor!.sheet.channel = { spell: 'fire' as SpellId, t: 30 };
  shot('release_before', true, true, vm);
  const held = surface.pixels.slice();
  delete me.actor!.sheet.channel;
  vm.onEvent({ type: 'spellCast', entity: me.id, spell: 'fire' as SpellId, x: me.pos.x, y: me.pos.y }, sim.state, me.id);
  let most = 0;
  for (let k = 0; k < 30; k++) {
    shot(`release_${k}`, true, false, vm);
    let changed = 0;
    for (let i = 0; i < held.length; i++) if (surface.pixels[i] !== held[i]) changed++;
    most = Math.max(most, changed);
  }
  check('letting a spell go shoves the hand out with a flare', most > 2000, `${most} pixels`);
}
// Throwing the spear: flung out ahead for a moment, then gone and the empty hand rises.
{
  pose('gear:spear:iron:common', 'rest', 0);
  const vm = new ViewModel();
  shot('throw_before', false, true, vm);
  me.actor!.weapon = null;
  vm.onEvent({ type: 'equip', entity: me.id, item: null }, sim.state, me.id);
  // Stands in for the spear in flight: only who threw it is read.
  sim.state.entities.set(999999, { ...me, id: 999999, thrownBy: me.id } as Entity);
  vm.onEvent({ type: 'thrown', entity: 999999, x: 0, y: 0 }, sim.state, me.id);
  sim.state.entities.delete(999999);
  for (let k = 0; k < 24; k++) shot(`throw_${k}`, false, false, vm);
}
// Drinking a draught with a sword in hand: it comes up in the other hand to the mouth, tips, and goes.
{
  pose('gear:sword:iron:common', 'rest', 0);
  const vm = new ViewModel();
  shot('drink_before', false, true, vm);
  const before = surface.pixels.slice();
  vm.onEvent({ type: 'consumed', entity: me.id, item: 'healingDraught', x: 0, y: 0, z: 0 }, sim.state, me.id);
  let most = 0;
  for (let k = 0; k < 60; k++) {
    shot(`drink_${k}`, false, false, vm);
    let changed = 0;
    for (let i = 0; i < before.length; i++) if (surface.pixels[i] !== before[i]) changed++;
    most = Math.max(most, changed);
  }
  check('drinking brings the draught up to your mouth', most > 1500, `${most} pixels`);
}
// Picking up flint with a sword in hand: it is shown in the other hand a moment on its way to the pack.
{
  pose('gear:sword:iron:common', 'rest', 0);
  const vm = new ViewModel();
  shot('take_before', false, true, vm);
  const before = surface.pixels.slice();
  vm.onEvent({ type: 'pickup', player: me.id, item: 'flint', count: 1 }, sim.state, me.id);
  let most = 0;
  let last = 0;
  for (let k = 0; k < 45; k++) {
    shot(`take_${k}`, false, false, vm);
    let changed = 0;
    for (let i = 0; i < before.length; i++) if (surface.pixels[i] !== before[i]) changed++;
    most = Math.max(most, changed);
    last = changed;
  }
  check('picking a thing up shows it in the other hand, then it is gone', most - last > 600, `${most} pixels at most, ${last} at the end`);
}
// Afloat: the sword hangs low out of the strokes, and comes up to swing.
{
  backdrop(surface, false);
  const bare = surface.pixels.slice();
  const top = (): number => {
    for (let i = 0; i < bare.length; i++) if (surface.pixels[i] !== bare[i]) return Math.floor(i / W);
    return H;
  };
  pose('gear:sword:iron:common', 'rest', 0);
  const vm = new ViewModel();
  shot('swim_dry', false, true, vm);
  const dry = top();
  swim = true;
  for (let k = 0; k < 60; k++) shot(`swim_${k}`, false, false, vm);
  const wet = top();
  swim = false;
  check('swimming lets the held sword hang lower', wet - dry > H * 0.06, `top ${dry} px dry, ${wet} px afloat`);
}
// Climbing a chain: the sword goes down and both fists climb hand over hand.
{
  pose('gear:sword:iron:common', 'rest', 0);
  const vm = new ViewModel();
  me.player!.climbing = true;
  const env = computeEnv(sim.state, 0, me.pos.x, me.pos.y);
  const ys: number[] = [];
  for (let k = 0; k < 90; k++) {
    backdrop(surface, false);
    for (let y = 0; y < H; y++) for (let x = W / 2 - 2; x < W / 2 + 2; x++) surface.pixels[y * W + x] = 0xff606060;
    vm.draw(surface, me, env, lm, { yaw: 0.3, pitch: 0, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: k * 0.03 }, alpha: 0, dt: 1 / 60, time: k / 60, wind: { x: 0, y: 0 } });
    if (dir && k % 6 === 0) fs.writeFileSync(`${dir}/climb_${k}.png`, png(W, H, surface.pixels, 3));
    // Where the hands are: the mean height of what is drawn over the chain's middle band.
    let sum = 0;
    let n = 0;
    for (let y = 0; y < H; y++) for (let x = W / 2 - 30; x < W / 2 + 30; x++) {
      const c = surface.pixels[y * W + x] as number;
      if ((c & 0xff) > (c >>> 16 & 0xff) + 20 && (c & 0xff) < 200) {
        sum += y;
        n++;
      }
    }
    ys.push(n > 50 ? sum / n : -1);
  }
  delete me.player!.climbing;
  const seen = ys.slice(30);
  check('climbing a chain shows both fists on it, moving hand over hand', seen.every((y) => y > 0) && Math.max(...seen) - Math.min(...seen) > 4, `${Math.min(...seen).toFixed(0)}..${Math.max(...seen).toFixed(0)} px`);
}
// What is worn on the arms covers your forearm (its own bands and plates) and cloth wraps reach over the hand.
{
  const bare = (pose(null, 'rest', 0), shot('arms_bare', false), surface.pixels.slice());
  for (const piece of ['gear:bracers:iron:common', 'gear:wraps:linen:common']) {
    me.worn = { arms: piece };
    shot(`arms_${piece.split(':')[1]}`, false);
    let changed = 0;
    for (let i = 0; i < bare.length; i++) if (bare[i] !== surface.pixels[i]) changed++;
    check(`${piece.split(':')[1]} on the arms change how your arm looks`, changed > 300, `${changed} pixels`);
  }
  delete me.worn;
}
// A bow: held low at rest, raised and drawn with an arrow on the string while the blow is wound up.
{
  const bow = 'gear:bow:yew:common~4242';
  pose(bow, 'rest', 0);
  me.actor!.inventory.push({ id: 'gear:arrow:iron:common~77', count: 3 });
  const vm = new ViewModel();
  check('a bow draws at rest', shot('bow_rest', false, true, vm) > 400);
  const rest = surface.pixels.slice();
  me.actor!.charge = { dir: 'thrust', angle: dirAngle('thrust'), look: { yaw: 0.3, pitch: 0 }, t: 40, hold: 0, full: true };
  for (let k = 0; k < 30; k++) shot('bow_drawn', false, false, vm);
  let changed = 0;
  for (let i = 0; i < rest.length; i++) if (rest[i] !== surface.pixels[i]) changed++;
  check('drawing a bow raises it with an arrow on the string', changed > 800, `${changed} pixels`);
  me.actor!.charge = null;
  me.actor!.inventory.length = 0;
}
// The runebook raised: the book comes up in the other hand, the runes float round where you looked, the line glows.
{
  pose('gear:sword:iron:common', 'rest', 0);
  const bare = (shot('book_down', true), surface.pixels.slice());
  const ring = runeRing(CONTENT, CONTENT.runeOrder);
  const vm = new ViewModel();
  const view = { yaw: 0.3, pitch: 0, spots: ring.spots, radius: ring.radius, pen: { x: 0.1, y: 0.05 }, links: ['fire', 'nova'], over: null };
  for (let k = 0; k < 40; k++) {
    backdrop(surface, true);
    vm.draw(surface, me, computeEnv(sim.state, 0, me.pos.x, me.pos.y), lm, { yaw: 0.3, pitch: 0, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: 0, dt: 1 / 60, time: k / 60, wind: { x: 0, y: 0 }, runes: { view, fov: 60, aspect: W / H } });
  }
  if (dir) fs.writeFileSync(`${dir}/book_up.png`, png(W, H, surface.pixels, 3));
  let book = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (bare[i] === surface.pixels[i]) continue;
    if (x < W * 0.45 && y > H * 0.55) book++;
  }
  check('the raised runebook shows in the other hand, low on the left', book > 300, `${book} pixels`);
  const l = vm.runeLayout;
  check('and the runes float round the middle of the view, linked by a glowing line', !!l && l.runes.length === ring.spots.length && l.runes.every((r) => r.k > 0.95) && l.line.length === 2);
}
console.log(failed === 0 ? 'viewmodelShot: all passed' : `viewmodelShot: ${failed} failed`);
if (failed) throw new Error('viewmodel checks failed');
