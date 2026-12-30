// SWING BITE: a swing keeps the edge in line with the hand (no wrist roll), a blow bites by what it met (blood, dust, sparks), and the trail drags its smear
import { CONTENT, dirAngle, thingDef } from '../src/content';
import { arcAt, arcFor, edgeAt } from '../src/render/entities/viewCut';
import { ViewGrip } from '../src/render/entities/viewGrip';
import { ViewBite } from '../src/render/entities/viewBite';
import { ViewSwingFx } from '../src/render/entities/viewSwingFx';
import type { Surface } from '../src/render/vfx/glow';
import { check, failures, spawner, world } from './smokeKit';

const vm = CONTENT.viewmodel;
const deg = (a: readonly number[], b: readonly number[]): number => {
  const d = (a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) / (Math.hypot(a[0]!, a[1]!, a[2]!) * Math.hypot(b[0]!, b[1]!, b[2]!));
  return (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
};

// Through every cut the true edge leads the way the blade is moving, the hand never rolls round the grip, and the tip crosses the middle the way it was asked.
const ways = ['right', 'downRight', 'overhead', 'downLeft', 'left', 'upLeft', 'upRight'] as const;
let lag = 0;
let rolled = 0;
let off = 0;
for (const w of ways) {
  const arc = arcFor(vm, dirAngle(w));
  const grip = new ViewGrip();
  let last: { x: number; y: number; z: number } | null = null;
  for (let s = 0; s <= 1.6; s += 0.02) {
    const p = arcAt(arc, s);
    const q = arcAt(arc, s + 0.01);
    const d = { x: p.dx, y: p.dy, z: p.dz };
    const e = edgeAt(vm, arc, s);
    grip.turn(d, e, vm, 1 / 60);
    const g = grip.facing(d);
    lag = Math.max(lag, deg([g.x, g.y, g.z], [q.dx - p.dx, q.dy - p.dy, q.dz - p.dz]));
    // Its own roll: what the edge turned beyond being carried round with the blade.
    if (last) {
      const k = last.x * d.x + last.y * d.y + last.z * d.z;
      rolled = Math.max(rolled, deg([g.x, g.y, g.z], [last.x - d.x * k, last.y - d.y * k, last.z - d.z * k]));
    }
    last = g;
    grip.wrist(grip.frame(d, { x: 0.3, y: -0.6, z: -0.7 }, 1), { x: 0.3, y: -0.6, z: -0.7 }, 0.35, vm, 1 / 60);
  }
  const seen = (s: number): [number, number] => { const p = arcAt(arc, s); const L = 0.48; return [(p.x + p.dx * L) / (p.z + p.dz * L), -(p.y + p.dy * L) / (p.z + p.dz * L)]; };
  const [a, b] = [seen(0.7), seen(1.3)];
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]) - dirAngle(w);
  off = Math.max(off, Math.abs(Math.atan2(Math.sin(t), Math.cos(t))));
}
check('through every cut the true edge leads the way the blade moves', lag < 12, `${lag.toFixed(1)} deg`);
check('the hand never rolls round the grip in a cut', rolled < 3, `${rolled.toFixed(1)} deg a step`);
check('the tip crosses the middle of the view the way the cut was asked for', off < 0.6, `${off.toFixed(2)} rad`);

// What a blow meets decides how it bites: blood off what bleeds, dust off soft things, sparks and a harder ring off stone.
const { sim, me } = world();
const { spawn } = spawner(sim);
const deer = spawn('deer', me.pos.x + 1, me.pos.y, {});
const st = sim.state;
const b = new ViewBite();
const flesh = b.onEvent({ type: 'hit', target: deer.id, source: me.id, damage: 10, blocked: false, parried: false, x: 0, y: 0, z: 0, dir: 'left', killed: false }, st, me.id);
check('a blow on something that bleeds drags blood', !!thingDef(CONTENT, deer.def).bleeds && !!flesh && flesh.smear > 0 && flesh.colour === vm.bite.flesh.colour && flesh.drops > 0);
const strike = (material: string) => b.onEvent({ type: 'strike', source: me.id, x: 0, y: 0, z: 0, tile: 0, material, weapon: 'cut', power: 1, recoil: false }, st, me.id);
const wood = strike('wood');
const stone = strike('stone');
check('a blow on wood drags its own dust', !!wood && wood.smear > 0 && wood.colour === CONTENT.materials.wood?.debris?.colour);
check('a blow on stone throws sparks, rings harder and bites in less', !!stone && !!wood && stone.sparks > 0 && stone.ring > wood.ring && stone.sink < wood.sink && stone.smear < wood.smear);
const caught = b.onEvent({ type: 'hit', target: deer.id, source: me.id, damage: 0, blocked: true, parried: false, x: 0, y: 0, z: 0, dir: 'left', killed: false }, st, me.id);
check('a blow caught on a guard rings off it, dragging nothing', !!caught && caught.smear === 0 && caught.sparks > 0);

// The trail laid down after a bloody blow is painted in blood, and fades back to the usual sweep.
b.onEvent({ type: 'hit', target: deer.id, source: me.id, damage: 10, blocked: false, parried: false, x: 0, y: 0, z: 0, dir: 'left', killed: false }, st, me.id);
const vp: Surface = { width: 160, height: 120, pixels: new Uint32Array(160 * 120), clear: true };
const fx = new ViewSwingFx();
fx.release(vm);
for (let i = 0; i < 8; i++) {
  b.step(0.016, false);
  fx.push({ x: 20 + i * 15, y: 60 }, { x: 20 + i * 15, y: 100 }, i * 0.016, vm, b.smear());
}
fx.under(vp, 1, { tint: undefined, brand: undefined, flame: null }, vm, b.colour());
let red = 0;
for (const px of vp.pixels) if (px >>> 24 > 0 && (px & 255) > ((px >> 8) & 255) * 1.6 && (px & 255) > 30) red++;
check('the trail after a bloody blow is smeared with blood', red > 20, `${red} red pixels`);
for (let i = 0; i < 60; i++) b.step(0.016, false);
check('the smear fades out after its time', b.smear() === 0);

if (failures()) throw new Error(`${failures()} swing bite check(s) failed`);
console.log("all swing bite checks passed");
