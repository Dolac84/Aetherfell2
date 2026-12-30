// How a body's parts turn one after another in its pictures: the head leads (and watches its foe), the chest follows, the hips and legs come last and settle; sidesteps and backing off
import type { Entity, MotionDef } from '../../types';
import { TICK_DT } from '../../types';

const DEG = Math.PI / 180;
const wrap = (a: number): number => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const clamp = (v: number, m: number): number => Math.max(-m, Math.min(m, v));
/**
 * The chest and the head each turn in steps of their own (degrees) for their pictures, at most so many steps either
 * way; each changes only once it is this far past halfway to the next step (no flicker).
 */
const CHEST_STEP = 15;
const CHEST_LEVELS = 3;
const HEAD_STEP = 22;
const HEAD_LEVELS = 3;
const TWIST_STICK = 0.7;
const keyOf = (c: number, h: number): string => (c || h ? `c${c}h${h}` : '');
/** Shares of the body's `reach` the waist (chest over hips) and the neck (head over chest) can turn. */
const WAIST = 0.55;
const NECK = 0.85;
/** The chest follows the facing in this share of the hips' lag; the head swings to where it looks in this share. */
const CHEST_LAG = 0.45;
const HEAD_LAG = 0.25;
/** How far to the side of where it faces (degrees) the way it goes must be before it sidesteps, and before it backs off. */
const SIDESTEP = 50;
const BACKING = 125;
/** Springiness of the hips settling (under 1 swings a little past, then back: follow-through). */
const SETTLE = 0.72;
/** Standing, the feet stay put until the body above has turned this share of its twist; then they step round under it. */
const PLANT = 0.85;
/** Once stepping round, how near (radians) the feet come under the body before they stop. */
const SETTLED = 0.08;

/** A body's turning, kept between pictures (render side only). */
export interface BodyTurn {
  /** Where the hips and legs face (world radians), and how fast they turn. */
  hips: number;
  spin: number;
  /** Its facing at the last sim step it was seen at, and how fast that facing turned (radians a second, smoothed). */
  was: number;
  age: number;
  rate: number;
  /** Where the chest and the head face (world radians) and how fast each turns. */
  chest: number;
  chestSpin: number;
  head: number;
  headSpin: number;
  /** Their pictures' twists, in steps of CHEST_STEP over the hips and HEAD_STEP over the chest. */
  chestLevel: number;
  headLevel: number;
  /** Standing, it has begun stepping its feet round under itself and goes on until they are there. */
  stepping: boolean;
}

/** What its picture shows this moment. */
export interface Turned {
  /** World radians the whole picture faces (its hips). */
  facing: number;
  /** Yaw of each joint role over the hips (degrees, a body's own left positive) and the picture key for it. */
  twist: Readonly<Record<string, number>>;
  key: string;
  /** Walking backwards (its walk plays in reverse), stepping sideways, or shuffling round on the spot (radians a second). */
  back: boolean;
  side: boolean;
  shuffle: number;
}

const out: { facing: number; twist: Record<string, number>; key: string; back: boolean; side: boolean; shuffle: number } = { facing: 0, twist: {}, key: '', back: false, side: false, shuffle: 0 };

/**
 * Turns `t` on by `dt` seconds for body `e` with motion row `m`; `foe` is where whatever it fights stands (it looks
 * there while it can). Reads only what every friend's game has (facing, speed, its target), so all see the same.
 */
export function turnBody(t: BodyTurn | undefined, e: Entity, m: MotionDef, dt: number, foe: { x: number; y: number } | undefined): [BodyTurn, Turned] {
  const look = e.angle;
  if (!t) t = { hips: look, spin: 0, chest: look, chestSpin: 0, head: look, headSpin: 0, was: look, age: e.age, rate: 0, chestLevel: 0, headLevel: 0, stepping: false };
  if (e.age !== t.age) {
    const raw = wrap(look - t.was) / (Math.max(1, e.age - t.age) * TICK_DT);
    t.rate = t.rate * 0.4 + raw * 0.6;
    t.was = look;
    t.age = e.age;
  }
  const reach = m.reach * DEG;
  // The head leads a turn by where the turn is heading, or watches the foe while it is within the neck's reach.
  let head = look + clamp(t.rate * m.lead, reach * 0.6);
  if (foe) {
    const at = Math.atan2(foe.y - e.pos.y, foe.x - e.pos.x);
    if (Math.abs(wrap(at - look)) < reach) head = at;
  }
  // Where the hips want to face: toward the way it goes (a sidestep turns them only so far), or planted while standing.
  const speed = Math.hypot(e.vel.x, e.vel.y);
  let want = t.hips;
  let back = false;
  let side = false;
  const hips = m.hips * DEG;
  if (speed > 0.3) {
    const rel = wrap(Math.atan2(e.vel.y, e.vel.x) - look);
    const off = Math.abs(rel) / DEG;
    back = off > BACKING;
    side = !back && off > SIDESTEP && hips > 0;
    want = back ? look + clamp(wrap(rel + Math.PI), hips) : side ? look + clamp(rel, hips * 0.4) : look + clamp(rel, hips);
  } else {
    const off = Math.abs(wrap(look - t.hips));
    t.stepping = off > (t.stepping ? SETTLED : Math.max(hips, reach * PLANT));
    if (t.stepping) want = look;
  }
  if (speed > 0.3) t.stepping = false;
  // Head, chest and hips each follow on a spring (a little past and back): the head quickest, the hips over `lag` seconds.
  const lag = Math.max(0.02, m.lag);
  const steps = Math.max(1, Math.ceil(dt / 0.01));
  const h = dt / steps;
  const wh = 2 / Math.max(0.02, lag * HEAD_LAG);
  const wc = 2 / Math.max(0.02, lag * CHEST_LAG);
  const w = 2 / lag;
  for (let i = 0; i < steps; i++) {
    t.headSpin += (wh * wh * wrap(head - t.head) - 2 * SETTLE * wh * t.headSpin) * h;
    t.head = wrap(t.head + t.headSpin * h);
    t.chestSpin += (wc * wc * wrap(look - t.chest) - 2 * SETTLE * wc * t.chestSpin) * h;
    t.chest = wrap(t.chest + t.chestSpin * h);
    t.spin += (w * w * wrap(want - t.hips) - 2 * SETTLE * w * t.spin) * h;
    t.hips = wrap(t.hips + t.spin * h);
  }
  // Never twisted further than the body bends: past it, the hips (then the chest) are dragged round.
  const over = wrap(look - t.hips);
  if (Math.abs(over) > reach) t.hips = wrap(look - clamp(over, reach));
  const waist = reach * WAIST;
  const neck = reach * NECK;
  const hasChest = 'torso' in m.twist;
  if (!hasChest) t.chest = t.hips;
  else if (Math.abs(wrap(t.chest - t.hips)) > waist) t.chest = wrap(t.hips + clamp(wrap(t.chest - t.hips), waist));
  if (Math.abs(wrap(t.head - t.chest)) > neck) t.head = wrap(t.chest + clamp(wrap(t.head - t.chest), neck));

  // Pictures: the chest's turn over the hips and the head's over the chest, each in a few steps (a picture is one of
  // a few, not one per angle). The head's turn is shared by every role but the torso by its weight (neck and head).
  const step = (deg: number, size: number, most: number, was: number): number =>
    Math.abs(deg / size - was) > 0.5 + TWIST_STICK * 0.5 ? clamp(Math.round(deg / size), most) : was;
  t.chestLevel = hasChest ? step(wrap(t.chest - t.hips) / DEG, CHEST_STEP, CHEST_LEVELS, t.chestLevel) : 0;
  t.headLevel = step(wrap(t.head - t.chest) / DEG, HEAD_STEP, HEAD_LEVELS, t.headLevel);
  const tw = out.twist;
  for (const r in tw) delete tw[r];
  let upper = 0;
  for (const r in m.twist) if (r !== 'torso') upper += m.twist[r] ?? 0;
  // Our angles grow to the right; a body's own yaw grows to its left.
  if (t.chestLevel) tw.torso = -t.chestLevel * CHEST_STEP;
  if (t.headLevel) for (const r in m.twist) if (r !== 'torso') tw[r] = -((m.twist[r] ?? 0) / (upper || 1)) * t.headLevel * HEAD_STEP;
  const key = keyOf(t.chestLevel, t.headLevel);
  out.facing = t.hips;
  out.key = key;
  out.back = back;
  out.side = side;
  out.shuffle = speed > 0.3 ? 0 : Math.abs(t.spin);
  return [t, out];
}
