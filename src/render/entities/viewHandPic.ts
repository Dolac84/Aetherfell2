// Your hand in first person as a set of pictures: the posed hand taken to the nearest of a few looks, painted once each, and turned on screen like a held item's picture
import type { HandShape } from '../../types';
import { CONTENT } from '../../content';
import { VIEW_ART } from './spriteWarp';
import { armSpans, handSeen, type ArmLook, type ArmSpan, type HandHold } from './viewArm';
import { paintHand } from './viewFist';
import { BAR } from './viewFistLook';
import { layHand, type HandPic } from './viewFistGrid';
import { WRIST, cross, dot, poseHand, type HandFrame, type HandPart, type V3 } from './handRig';

/** What a hand last showed, so one on the line between two looks doesn't flicker. */
interface Shown {
  ray: V3;
  fore: V3;
  axis: V3;
  light: number;
}

const FAR = 3;
const MOST = 160;
/** Eighths of a turn the light is painted for. */
const LIGHTS = 8;
const LIGHT = { x: -0.45, y: 0.62, z: 0.64 };
const last = new Map<string, Shown>();
const albums = new WeakMap<ArmLook, Map<string, HandPic | null>>();
const parts: HandPart[] = [];
const spans: ArmSpan[] = [];

const unit = (v: V3): V3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};
const mix = (a: V3, i: number, b: V3, j: number, c: V3, k: number): V3 => ({ x: a.x * i + b.x * j + c.x * k, y: a.y * i + b.y * j + c.y * k, z: a.z * i + b.z * j + c.z * k });

/** `v` (unit) taken to the nearest of the ways `steps` to a full turn, staying at `was` until well past half way to the next. */
export function stepWay(v: V3, steps: number, was?: V3): V3 {
  const st = (Math.PI * 2) / steps;
  if (was && dot(v, was) > Math.cos(st * 0.75)) return was;
  const up = Math.round(Math.asin(Math.max(-1, Math.min(1, v.y))) / st) * st;
  const n = Math.max(1, Math.round(Math.cos(up) * steps));
  const an = (Math.round((Math.atan2(v.x, v.z) / (Math.PI * 2)) * n) / n) * Math.PI * 2;
  return { x: Math.cos(up) * Math.sin(an), y: Math.sin(up), z: Math.cos(up) * Math.cos(an) };
}

const key = (v: V3): string => `${Math.round(v.x * 99)},${Math.round(v.y * 99)},${Math.round(v.z * 99)}`;
const turned = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/**
 * Shows `hold`'s hand in frame `f`, its middle `o` off the point held, its forearm running off along `F` (view space, m; `h` m a hand size).
 * Which side of it you see, how its wrist bends and its fingers close go in steps; its place, size and turn on screen are smooth.
 */
export function showHand(vp: { width: number; height: number; pixels: Uint32Array }, hold: HandHold, f: HandFrame, o: V3, F: V3, h: number): void {
  const vm = CONTENT.viewmodel;
  const def = vm.hands.arm;
  const z = Math.max(def.near, hold.at.z);
  const ray = unit({ x: hold.at.x, y: hold.at.y, z });
  const inHand = (v: V3): V3 => ({ x: dot(v, f.x), y: dot(v, f.y), z: dot(v, f.z) });
  const right = unit(cross({ x: 0, y: 1, z: 0 }, ray));
  const up = cross(ray, right);
  const grip = hold.grip;
  const who = `${hold.side}${grip ? 'g' : 'f'}`;
  const was = last.get(who);
  const R = stepWay(inHand(ray), def.steps, was?.ray);
  const E = stepWay(inHand(F), def.steps, was?.fore);
  const A = grip ? stepWay(inHand(grip.axis), def.steps, was?.axis) : { x: -E.x, y: -E.y, z: -E.z };
  // The picture's own up: along the thing held, or away from the forearm.
  let U = mix(A, 1, R, -dot(A, R), R, 0);
  if (Math.hypot(U.x, U.y, U.z) < 0.2) {
    const s = Math.abs(R.y) < 0.8 ? { x: 0, y: -1, z: 0 } : { x: 0, y: 0, z: 1 };
    U = mix(s, 1, R, -dot(s, R), R, 0);
  }
  U = unit(U);
  const flip = dot(cross(f.x, f.y), f.z) < 0 ? -1 : 1;
  const X = mix(cross(U, R), flip, R, 0, R, 0);
  // The turn that brings the picture nearest to the hand as it is; the thing held (else the forearm) on its own line, wherever it shows one.
  const tx = inHand(right);
  const ty = inHand(up);
  let turn = -Math.atan2(dot(X, ty) - dot(U, tx), dot(X, tx) + dot(U, ty));
  const line = grip ? grip.axis : { x: -F.x, y: -F.y, z: -F.z };
  const sx = line.x - (hold.at.x / z) * line.z;
  const sy = line.y - (hold.at.y / z) * line.z;
  const ax = dot(A, X);
  const ay = dot(A, U);
  const sure = Math.max(0, Math.min(1, (Math.min(Math.hypot(sx, sy), Math.hypot(ax, ay)) - 0.15) / 0.25));
  turn += turned(turn, Math.atan2(sx, sy) - Math.atan2(ax, ay)) * sure;
  const lt = (turn / (Math.PI * 2)) * LIGHTS;
  const light = was && Math.abs(turned((was.light / LIGHTS) * Math.PI * 2, turn)) < (Math.PI / LIGHTS) * 1.4 ? was.light : ((Math.round(lt) % LIGHTS) + LIGHTS) % LIGHTS;
  last.set(who, { ray: R, fore: E, axis: A, light });
  const q = (v: number): number => Math.round(v * def.curls) / def.curls;
  const shape: HandShape = { curl: [q(hold.shape.curl[0] ?? 0), q(hold.shape.curl[1] ?? 0), q(hold.shape.curl[2] ?? 0), q(hold.shape.curl[3] ?? 0)], spread: q(hold.shape.spread), thumb: q(hold.shape.thumb) };
  const fade = hold.fade ?? def.fade;
  // Where the hand's middle is off the point held, in its own axes (the same for every frame of one way of holding).
  const off = inHand(o);
  const cell = (vm.warp.side / VIEW_ART) * def.pixel * (hold.scale ?? 1);
  const id = `${who}|${key(R)}|${key(E)}|${key(A)}|${light}|${shape.curl.join()},${shape.spread},${shape.thumb}|${fade.to}|${hold.bar ?? ''}|${[off.x, off.y, off.z].map((v) => Math.round((v * 100) / h)).join()}|${h.toFixed(4)}`;
  let album = albums.get(hold.look);
  if (!album) albums.set(hold.look, (album = new Map()));
  let pic = album.get(id);
  if (pic === undefined) {
    const inPic = (v: V3): V3 => ({ x: dot(v, X), y: dot(v, U), z: dot(v, R) });
    const g: HandFrame = { x: inPic({ x: 1, y: 0, z: 0 }), y: inPic({ x: 0, y: 1, z: 0 }), z: inPic({ x: 0, y: 0, z: 1 }) };
    const c = inPic(off);
    let n = poseHand(parts, g, c, shape, h);
    if (hold.bar !== undefined) parts[n++] = { c: { x: 0, y: 0, z: 0 }, a: [g.x, g.y, g.z], r: [h * 1.6, h * 0.2, h * 0.2], id: BAR };
    const s = 1 / cell;
    const wr = mix(c, 1, g.y, WRIST.y * h, g.z, WRIST.z * h);
    const e = inPic(E);
    const W = { x: wr.x, y: wr.y, z: FAR + wr.z };
    const m = armSpans(W, mix(W, 1, e, def.fore, e, 0), s * wr.x, -s * wr.y, 0, 1, s * FAR, def, spans);
    const an = (light / LIGHTS) * Math.PI * 2;
    const lx = LIGHT.x * Math.cos(an) - LIGHT.y * Math.sin(an);
    const ly = LIGHT.x * Math.sin(an) + LIGHT.y * Math.cos(an);
    pic = paintHand({ z: FAR, s, parts, n, h, ...(hold.bar !== undefined ? { bar: hold.bar } : {}), light: [lx, -ly, LIGHT.z], arm: spans, arms: m }, hold.look, { ...def, fade });
    if (album.size >= MOST) for (const k of [...album.keys()].slice(0, MOST / 4)) album.delete(k);
    album.set(id, pic);
  }
  handSeen.pics[who] = id;
  if (!pic) return;
  const flat = Math.max(0.05, ax * ax + ay * ay);
  const deep = (dot(A, R) * cell) / flat;
  layHand(vp, pic, { x: hold.sx, y: hold.sy, cell: (cell * vm.focal * vp.height) / z, turn, r: hold.r, g: hold.g, b: hold.b, z, zx: ax * deep, zy: -ay * deep }, hold.cover);
}
