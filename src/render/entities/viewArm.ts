// Your own arm and hand in first person: its colours (your skin and sleeve, or the piece worn on your arms), where the arm runs, and the hand posed on it
import type { Entity, HandGestureDef, HandGripDef, HandShape, Surface, ViewmodelDef } from '../../types';
import type { HeldCover } from './heldCover';
import { CONTENT, bloodOn, thingDef } from '../../content';
import { artColours } from './artGrow';
import { lookDress } from './artSprites';
import { wornLook, type WornLook } from './gearArt';
import { hex } from '../color';
import { paintHand } from './viewFist';
import { BAR } from './viewFistLook';
import type { ViewGrip } from './viewGrip';
import { WRIST, dot, gestureFrame, gripFrame, poseHand, type HandFrame, type HandPart } from './handRig';

/** How your arms look: packed colours of your own skin and sleeve, and the piece worn on them (if any). */
export interface ArmLook {
  sleeve: number;
  /** The plain glove's colour and texture, when nothing is worn on the arms. */
  glove: number;
  gloveTex: Surface;
  piece: WornLook | null;
  /** Blood on them, 0..1 in steps. */
  blood?: number;
}

type Pt = { x: number; y: number; z: number };

const PLAIN: ArmLook = { sleeve: 0xff32465a, glove: 0xff324a5c, gloveTex: 'skin', piece: null };
let last: { key: string; look: ArmLook } | null = null;

/** `e`'s arms as you see them: its own body colours (as others see it), dressed in what it wears on its arms. */
export function armLook(e: Entity, def: ViewmodelDef['hands']['arm']): ArmLook {
  const look = e.player?.look;
  const worn = e.worn?.[def.region] ?? '';
  const blood = Math.round(bloodOn(e, def.region) * 5) / 5;
  const key = `${blood}|${e.id}|${e.def}|${worn}|${look ? Object.values(look.colors).join('') : ''}`;
  if (last?.key === key) return last.look;
  const id = thingDef(CONTENT, e.def).sprite;
  const art = id ? CONTENT.art[id] : undefined;
  let out: ArmLook = { ...PLAIN, glove: hex(def.glove.rgb), gloveTex: def.glove.surface };
  if (art) {
    const colours = artColours(art, e.id * 31 + 7, lookDress(look, undefined));
    const slots = Object.keys(art.colors);
    const at = (slot: string, or: number): number => colours[slots.indexOf(slot) + 1] ?? or;
    const piece = worn ? wornLook(worn) : null;
    out = { ...out, sleeve: at(def.sleeve, PLAIN.sleeve), piece };
  }
  if (blood > 0) out = { ...out, blood };
  last = { key, look: out };
  return out;
}

/** One stretch of the arm on screen: from (x0, y0) to (x1, y1), `r0`/`r1` px thick at each end; `t0`/`t1` its place along the forearm (0 wrist, 1 elbow, more past it). */
export interface ArmSpan {
  x0: number;
  y0: number;
  r0: number;
  x1: number;
  y1: number;
  r1: number;
  t0: number;
  t1: number;
  /** How far ahead of the eye each end is (m). */
  z0: number;
  z1: number;
}

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (a: Pt): number => Math.hypot(a.x, a.y, a.z);
const along = (a: Pt, d: Pt, k: number): Pt => ({ x: a.x + d.x * k, y: a.y + d.y * k, z: a.z + d.z * k });

/**
 * The elbow of the arm reaching to `hand` (m right, up and ahead of the eye; `side` 1 right, -1 left): from the shoulder and
 * the two bone lengths, bent toward `bend`.
 */
export function elbowOf(hand: Pt, side: number, def: ViewmodelDef['hands']['arm']): Pt {
  const S = { x: def.shoulder.x * side, y: def.shoulder.y, z: def.shoulder.z };
  const D = sub(hand, S);
  const d = Math.max(1e-4, len(D));
  const u = { x: D.x / d, y: D.y / d, z: D.z / d };
  if (d >= def.upper + def.fore - 1e-4) return along(hand, u, -def.fore);
  // Law of cosines: the elbow's distance along the shoulder-hand line and out from it, toward the bend.
  const a = (def.upper * def.upper - def.fore * def.fore + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, def.upper * def.upper - a * a));
  const b0 = { x: def.bend.x * side, y: def.bend.y, z: def.bend.z };
  const k = b0.x * u.x + b0.y * u.y + b0.z * u.z;
  const b = { x: b0.x - u.x * k, y: b0.y - u.y * k, z: b0.z - u.z * k };
  const bl = Math.max(1e-4, len(b));
  return along(along(S, u, a), b, h / bl);
}

/**
 * The forearm behind a wrist at `hand` toward `E`, running straight on past it (no elbow shown): both stretches projected (cut where they come nearer the eye than
 * `near` m), moved so the wrist lands on the screen point (`hx`, `hy`). Writes into `out`; returns how many.
 */
export function armSpans(hand: Pt, E: Pt, hx: number, hy: number, W: number, H: number, focal: number, def: ViewmodelDef['hands']['arm'], out: ArmSpan[]): number {
  const sc0 = (focal * H) / Math.max(def.near, hand.z);
  const ox = hx - (W / 2 + hand.x * sc0);
  const oy = hy - (H / 2 - hand.y * sc0);
  let n = 0;
  const span = (p: Pt, q: Pt, rp: number, rq: number, tp: number, tq: number): boolean => {
    if (p.z <= def.near) return false;
    let cut = 1;
    if (q.z < def.near) cut = (p.z - def.near) / Math.max(1e-4, p.z - q.z);
    const qq = cut < 1 ? along(p, sub(q, p), cut) : q;
    const sp = (focal * H) / p.z;
    const sq = (focal * H) / qq.z;
    const o = out[n] ?? (out[n] = { x0: 0, y0: 0, r0: 0, x1: 0, y1: 0, r1: 0, t0: 0, t1: 0, z0: 0, z1: 0 });
    o.x0 = W / 2 + p.x * sp + ox;
    o.y0 = H / 2 - p.y * sp + oy;
    o.r0 = rp * sp;
    o.x1 = W / 2 + qq.x * sq + ox;
    o.y1 = H / 2 - qq.y * sq + oy;
    o.r1 = (rp + (rq - rp) * cut) * sq;
    o.t0 = tp;
    o.t1 = tp + (tq - tp) * cut;
    o.z0 = p.z;
    o.z1 = qq.z;
    n++;
    return cut === 1;
  };
  const upper = 1 + def.past / def.fore;
  const L = len(sub(E, hand)) || 1;
  if (span(hand, E, def.wrist, def.elbow, -def.inHand, 1)) span(E, along(E, sub(E, hand), def.past / L), def.elbow, def.elbow * 1.15, 1, upper);
  return n;
}

const spans: ArmSpan[] = [];
const parts: HandPart[] = [];

/** How the hand on the weapon was last drawn (scripts/sense/viewFilm.ts reads it): rad its wrist is bent off straight, the ways its back faces and its forearm and the grip it holds run. */
export const handSeen = { drawn: false, bent: 0, back: { x: 0, y: 0, z: 1 } as Pt, fore: { x: 0, y: -1, z: 0 } as Pt, axis: { x: 0, y: 1, z: 0 } as Pt };

/** One of your hands to draw: held up at `at` (m from the eye), seen at `sx`/`sy` on screen. */
export interface HandHold {
  at: Pt;
  sx: number;
  sy: number;
  /** 1 right, -1 left. */
  side: number;
  look: ArmLook;
  r: number;
  g: number;
  b: number;
  /**
   * Closed round a thing running along `axis` (unit, past the index finger) through `at`, as `def` says; with `held` the
   * knuckles face the way its true edge does, else the way the forearm brings them.
   */
  grip?: { axis: Pt; def: HandGripDef; held?: ViewGrip; dt?: number };
  /** Else a free hand held this way, its middle at `at`. */
  gesture?: HandGestureDef;
  /** A free hand's `at` is this point of it instead (hand sizes from the knuckles, as `hold`): the crook of its fingers on a string. */
  hook?: { y: number; z: number };
  /** Where its forearm thins away, instead of the arm's own (an arm held out straight shows longer). */
  fade?: { from: number; to: number };
  shape: HandShape;
  /** The forearm's way (unit, from the wrist), `k` (0..1) of it over where the shoulder puts the elbow: a blow holding the wrist. */
  fore?: { x: number; y: number; z: number; k: number };
  /** A bar through the fist along the grip (a glider's brake), packed colour. */
  bar?: number;
  /** Size against the usual. */
  scale?: number;
  /** A held item painted just before: the hand closes round it, nearer parts over it, farther ones hidden behind. */
  cover?: HeldCover;
}

const norm = (v: Pt): Pt => {
  const l = len(v) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};

/** `F` turned `w.k` of the way to `w`: a held blow sets the forearm's way outright, so it turns with the blade as one. */
function toward(F: Pt, w: { x: number; y: number; z: number; k: number } | undefined): Pt {
  if (!w || w.k <= 0) return F;
  return norm({ x: F.x + (w.x - F.x) * w.k, y: F.y + (w.y - F.y) * w.k, z: F.z + (w.z - F.z) * w.k });
}

/** Paints a hand (jointed, closed and turned as `hold` says) with its forearm behind it, bent at the wrist no more than its grip allows. */
export function drawHand(vp: { width: number; height: number; pixels: Uint32Array }, hold: HandHold): void {
  const vm = CONTENT.viewmodel;
  const hd = vm.hands;
  const def = hd.arm;
  const side = hold.side;
  const h = hd.size * (hold.scale ?? 1);
  const at = hold.at;
  const hf = hold.fore;
  const grip = hold.grip?.held;
  // Holding a thing, the forearm runs back to one place low by your side wherever the hand goes; else the shoulder and bone lengths bend the elbow.
  const back = (p: Pt): Pt => norm(sub(grip ? def.elbowAt : elbowOf(p, side, def), p));
  const fore0 = toward(back(at), hf);
  let f: HandFrame;
  let o: Pt;
  let bend = hd.grips.default.bend;
  if (hold.grip) {
    f = grip ? grip.frame(hold.grip.axis, fore0, hold.grip.def.slant) : gripFrame(hold.grip.axis, fore0, hold.grip.def.slant, side);
    // The thing runs through the hand below the knuckles: the knuckles sit off from it.
    o = { x: -(f.y.x * hd.hold.y + f.z.x * hd.hold.z) * h, y: -(f.y.y * hd.hold.y + f.z.y * hd.hold.z) * h, z: -(f.y.z * hd.hold.y + f.z.z * hd.hold.z) * h };
    bend = hold.grip.def.bend;
  } else {
    const g = hold.gesture ?? hd.gestures.rest;
    f = gestureFrame(g.fingers, g.back, side);
    const k = hold.hook ?? { y: 1, z: 0 };
    o = { x: -(f.y.x * k.y + f.z.x * k.z) * h, y: -(f.y.y * k.y + f.z.y * k.z) * h, z: -(f.y.z * k.y + f.z.z * k.z) * h };
  }
  let n = poseHand(parts, f, o, hold.shape, h);
  if (hold.bar !== undefined) {
    const p = parts[n] ?? (parts[n] = { c: { x: 0, y: 0, z: 0 }, a: [f.x, f.y, f.z], r: [0, 0, 0], id: BAR });
    p.c = { x: 0, y: 0, z: 0 };
    p.a = [f.x, f.y, f.z];
    p.r = [h * 1.6, h * 0.2, h * 0.2];
    p.id = BAR;
    n++;
  }
  // The wrist, and the forearm off it: toward where the shoulder would put the elbow, turned back if the wrist would bend too far.
  const wr = { x: o.x + (f.y.x * WRIST.y + f.z.x * WRIST.z) * h, y: o.y + (f.y.y * WRIST.y + f.z.y * WRIST.z) * h, z: o.z + (f.y.z * WRIST.y + f.z.z * WRIST.z) * h };
  const Wp = { x: at.x + wr.x, y: at.y + wr.y, z: at.z + wr.z };
  let F = toward(back(Wp), hf);
  const F0 = F;
  // Held to what a wrist can do, in the hand's own frame: tipped toward the little finger or thumb, bent toward palm or back.
  const A = f;
  const fy = dot(F, A.y);
  const dv = Math.max(-def.ulnar, Math.min(def.radial, Math.atan2(dot(F, A.x), fy)));
  const fl = Math.max(-bend, Math.min(bend, Math.atan2(dot(F, A.z), fy)));
  const tx = Math.tan(dv);
  const tz = Math.tan(fl);
  F = grip ? grip.wrist(f, F0, bend, vm, hold.grip?.dt ?? 0) : norm({ x: A.y.x + A.x.x * tx + A.z.x * tz, y: A.y.y + A.x.y * tx + A.z.y * tz, z: A.y.z + A.x.z * tx + A.z.z * tz });
  if (hold.grip && hold.cover) {
    handSeen.drawn = true;
    handSeen.bent = Math.acos(Math.max(-1, Math.min(1, dot(F, f.y))));
    handSeen.fore = F;
    handSeen.back = f.z;
    handSeen.axis = hold.grip.axis;
  }
  const E = along(Wp, F, def.fore);
  const H = vp.height;
  const fh = vm.focal * H;
  const z = Math.max(def.near, at.z);
  const s = fh / z;
  const ax = at.x / z;
  const ay = at.y / z;
  const m = armSpans(Wp, E, hold.sx + s * (wr.x - ax * wr.z), hold.sy - s * (wr.y - ay * wr.z), vp.width, H, vm.focal, def, spans);
  paintHand(vp, { x: hold.sx, y: hold.sy, z, s, ax, ay, fh, parts, n, h, ...(hold.bar !== undefined ? { bar: hold.bar } : {}), r: hold.r, g: hold.g, b: hold.b, arm: spans, arms: m }, hold.look, hold.fade ? { ...def, fade: hold.fade } : def, hold.cover);
}
