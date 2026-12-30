// Poses a built body for one picture: walking, resting, knocked down, a swing (content/moves.ts) or a body state (content/postures.ts), breathing, cloth and hair in the air
import type { ArtDef, MoveId, PostureDef, Turn } from '../../types';
import { CONTENT } from '../../content';
import { IDENT, type Xform, about, apply, compose, mul, rollM, tiltM, yawM } from './bodyMath';
import type { Solid } from './artGrow';
import type { Assembled } from './assembler';

/**
 * What a thing is doing in a picture: 'idle', 'walk', 'down', a body move, a body state, `legs*move` (a move played on the
 * roles it names over the rest of the body walking, sidestepping or standing guard) or `base+state` (a state laid over a pose).
 */
export type Pose = string;
/** Pictures along a move: half wound, wound up (held while charging), mid-swing, release, follow-through, settling back. */
export const MOVE_FRAMES = 6;
const POSE_FRAMES: Readonly<Record<string, number>> = { idle: 4, walk: 8, down: 1 };
/** Each move frame as [from key, to key, share]: key -1 = at rest, 0 wound up, 1 release, 2 follow-through. */
const MOVE_STEPS: readonly (readonly [number, number, number])[] = [[-1, 0, 0.5], [0, 0, 0], [0, 1, 0.5], [1, 1, 0], [2, 2, 0], [2, -1, 0.5]];
const isMove = (pose: string): pose is MoveId => Object.hasOwn(CONTENT.moves, pose);

/** A pose's own part and the state laid over it. */
export function splitPose(pose: Pose): [string, PostureDef | undefined] {
  const i = pose.indexOf('+');
  return i < 0 ? [pose, undefined] : [pose.slice(0, i), CONTENT.postures[pose.slice(i + 1)]];
}
/** Steps of a leg cycle under a move (a blow is over in moments: its legs need few pictures). */
const LEG_KEYS = 4;
/** A pose's legs and the move played over them (`legs*move`), or the pose alone. */
function layers(base: string): [string, string | undefined] {
  const i = base.indexOf('*');
  return i < 0 ? [base, undefined] : [base.slice(0, i), base.slice(i + 1)];
}
const plainFrames = (base: string): number => POSE_FRAMES[base] ?? (isMove(base) ? MOVE_FRAMES : (CONTENT.postures[base]?.frames ?? 1));
const legKeys = (legs: string): number => Math.min(LEG_KEYS, plainFrames(legs));
function baseFrames(base: string): number {
  const [legs, move] = layers(base);
  return move ? legKeys(legs) * MOVE_FRAMES : plainFrames(base);
}
/** Frames of the legs under a move (its pictures are legs frame × MOVE_FRAMES + move frame). */
export const movingLegFrames = (def: ArtDef, legs: string): number => (def.gait ? legKeys(legs) : 1);
/** Frames in a pose: only things with a gait move. A laid-over state multiplies them (base frame × its frames + its frame). */
/** A body stretched out on its back: looked down on like furniture, not seen level like one on its feet. */
export const liesFlat = (pose: string): boolean => (CONTENT.postures[pose]?.tilt?.[0] ?? 0) < -80;

export function poseFrames(def: ArtDef, pose: Pose): number {
  if (!def.gait) return 1;
  const [base, over] = splitPose(pose);
  return baseFrames(base) * (over?.frames ?? 1);
}

/** Air past a body as a picture key: 0 still, else 1..8 = two strengths from four sides of the body (forward, left, back, right). */
export function airKey(fwd: number, side: number): number {
  const s = Math.hypot(fwd, side);
  if (s < 0.7) return 0;
  const dir = ((Math.round(Math.atan2(side, fwd) / (Math.PI / 2)) % 4) + 4) % 4;
  return 1 + (s < 3 ? 0 : 4) + dir;
}
/** The air a key stands for: [forward, side] m/s, the way it blows. */
function airOf(key: number): [number, number] {
  if (key <= 0) return [0, 0];
  const s = key > 4 ? 4.5 : 1.8;
  const a = ((key - 1) % 4) * (Math.PI / 2);
  return [Math.cos(a) * s, Math.sin(a) * s];
}
/** The air keys that reach furthest (for the room a picture needs). */
export const AIR_EXTREMES: readonly number[] = [0, 5, 6, 7, 8];

/** Where cycle point u falls among n evenly spread keys: [key, next key, share]; looped, or end to end. */
function spot(n: number, u: number, loop: boolean): [number, number, number] {
  if (n <= 1) return [0, 0, 0];
  const x = loop ? (((u % 1) + 1) % 1) * n : Math.min(1, Math.max(0, u)) * (n - 1);
  const i = Math.floor(x);
  return loop ? [i % n, (i + 1) % n, x - i] : [Math.min(i, n - 1), Math.min(i + 1, n - 1), x - i];
}
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
function turnAt(keys: readonly Turn[], u: number, loop: boolean): Turn {
  const [i, j, f] = spot(keys.length, u, loop);
  const a = keys[i] ?? ZERO;
  const b = keys[j] ?? a;
  return [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f)];
}
function numAt(keys: readonly number[] | undefined, u: number, loop: boolean): number {
  if (!keys?.length) return 0;
  const [i, j, f] = spot(keys.length, u, loop);
  return mix(keys[i] ?? 0, keys[j] ?? 0, f);
}

const ZERO: Turn = [0, 0, 0];
/** Roles a big or small gesture shows in. */
const REACHES = new Set(['arm', 'fore', 'off', 'offFore']);
/** Key k of a move for one role (-1 = at rest). */
const keyTurn = (keys: { windup: Turn; strike: Turn; follow: Turn } | undefined, k: number): Turn => (!keys || k < 0 ? ZERO : k === 0 ? keys.windup : k === 1 ? keys.strike : keys.follow);
const standing = new WeakMap<object, number>();

/** Places every solid for frame `frame` of `pose` in air `air` (airKey), parts turned over the hips by `twist` (degrees per role): joints swing about their pivots, the body bounces, lunges, tips or lies down. */
export function poseSolids(asm: Pick<Assembled, 'solids' | 'joints' | 'def' | 'manner'>, pose: Pose, frame: number, air = 0, twist?: Readonly<Record<string, number>>): Solid[] {
  const def = asm.def;
  const g = def.gait;
  const [whole, over] = splitPose(pose);
  const [base, layered] = layers(whole);
  const no = over?.frames ?? 1;
  const af0 = Math.floor(frame / no);
  const nb = g ? (layered ? legKeys(base) : baseFrames(base)) : 1;
  const bf = layered ? Math.floor(af0 / MOVE_FRAMES) % nb : af0;
  const mf = layered ? af0 % MOVE_FRAMES : af0;
  // A walk runs its cycle backwards: tilts tip the top forward, so a falling wave is the foot swinging forward (lifted, knee bent).
  const t = (base === 'walk' ? -bf : bf) / nb;
  const moveId = layered ?? base;
  const move = isMove(moveId) ? CONTENT.moves[moveId] : undefined;
  const post = move && !layered ? undefined : CONTENT.postures[base];
  const loop = post?.drive !== 'rise';
  const pu = post && !loop ? (nb > 1 ? bf / (nb - 1) : 0) : bf / nb;
  const oneWay = over?.drive === 'cast';
  const ou = over ? (frame % no) / (oneWay ? Math.max(1, no - 1) : no) : 0;
  const step = MOVE_STEPS[mf] ?? MOVE_STEPS[0]!;
  const [af, as] = airOf(air);
  const airSpeed = Math.hypot(af, as);
  const breath = move ? 0 : Math.sin(pu * Math.PI * 2);
  const mn = asm.manner;
  // Awake and on its feet, it carries itself as it always does; a blow is thrown the one way it lands.
  const upright = !!mn && base !== 'down' && !move && asm.joints.some((j) => j.part.act === 'arm');
  const placed: (Xform | undefined)[] = new Array<Xform | undefined>(asm.joints.length);
  const place = (j: number, depth: number): Xform => {
    const hit = placed[j];
    if (hit) return hit;
    const jt = asm.joints[j];
    if (!jt) return { a: IDENT, b: [0, 0, 0] };
    const p = jt.part;
    let swing = 0;
    let flap = 0;
    let turn = ZERO;
    const role = p.act ?? '';
    const wave = Math.sin((t + jt.phase) * Math.PI * 2);
    const laid = over && p.act ? over.roles[p.act] : undefined;
    // A move played over legs turns only the roles it names; the rest walk, step or stand as they were.
    const moved = !!move && !!p.act && (!layered || !!move.roles[p.act]);
    if (laid) turn = turnAt(laid, ou, !oneWay);
    else if (moved) {
      const keys = move.roles[p.act!];
      const a = keyTurn(keys, step[0]);
      const b = keyTurn(keys, step[1]);
      turn = [mix(a[0], b[0], step[2]), mix(a[1], b[1], step[2]), mix(a[2], b[2], step[2])];
    } else {
      if (base === 'walk' && p.stride?.roll) flap = p.stride.swing * (1 + wave) * jt.side;
      else if (base === 'walk' && p.stride) swing += p.stride.swing * (mn?.stride ?? 1) * (p.stride.fold ? Math.max(0, wave) : wave);
      if (base === 'idle' && p.idle) swing += p.idle * wave;
      const own = post && p.act ? post.roles[p.act] : undefined;
      if (own) turn = turnAt(own, pu, loop);
      else if (post?.stride && p.stride && !p.stride.roll) {
        const w = Math.sin((pu + jt.phase) * Math.PI * 2);
        swing += p.stride.swing * post.stride * (p.stride.fold ? Math.max(0, w) : w);
      }
    }
    if (mn && !move) {
      const k = REACHES.has(role) ? mn.reach : role === 'torso' ? mn.bend : 1;
      if (k !== 1 && turn !== ZERO) turn = [turn[0] * k, turn[1] * k, turn[2] * k];
      if (upright && base !== 'asleep') swing += role === 'torso' ? mn.stoop : role === 'head' ? mn.nod - mn.stoop : 0;
    }
    // Cloth and hair: blown downwind (a hanging part's top tipping forward swings its end back), fluttering as it goes.
    if (p.flow && airSpeed > 0) {
      const most = p.flow.most;
      const lean = (k: number): number => Math.max(-most, Math.min(most, k));
      const blown = lean(-af * p.flow.drag) + p.flow.flutter * airSpeed * Math.sin((pu + 0.25 + jt.phase) * Math.PI * 2);
      swing += Math.max(-(p.flow.fore ?? Infinity), blown);
      flap += lean(-as * p.flow.drag);
    }
    const tw = twist && p.act ? (twist[p.act] ?? 0) : 0;
    let own = about(mul(yawM(turn[1] * jt.side + tw), mul(tiltM(swing + turn[0]), rollM(turn[2] * jt.side + flap))), jt.pivot);
    const lift = (base === 'walk' ? (p.stride?.lift ?? 0) * Math.max(0, Math.cos((t + jt.phase) * Math.PI * 2)) : 0) + (p.breath ?? 0) * breath;
    if (lift) own = compose({ a: IDENT, b: [0, lift, 0] }, own);
    const held = jt.parent >= 0 && depth < 16 ? place(jt.parent, depth + 1) : undefined;
    let x = held ? compose(held, own) : own;
    if (held && p.plumb) {
      const at = apply(held.a, jt.pivot[0], jt.pivot[1], jt.pivot[2]);
      x = { a: IDENT, b: [at[0] + held.b[0] - jt.pivot[0], at[1] + held.b[1] - jt.pivot[1], at[2] + held.b[2] - jt.pivot[2]] };
    }
    placed[j] = x;
    return x;
  };
  let body: Xform = { a: IDENT, b: [0, 0, 0] };
  if (base === 'walk' && g) {
    const bounce = g.bounce * (mn?.bounce ?? 1);
    const rise = g.hop ? bounce * Math.max(0, Math.sin(t * Math.PI * 2)) : bounce * (0.5 - 0.5 * Math.cos(t * Math.PI * 4));
    body = { a: IDENT, b: [0, rise, 0] };
    if (g.sway && !g.hop) body = compose(body, about(rollM(g.sway * Math.sin(t * Math.PI * 2)), [0, 0, 0]));
  } else if (base === 'down') {
    body = about(rollM(88), [0, 0, 0]);
  } else if (post?.tilt) {
    let h = standing.get(asm);
    if (h === undefined) standing.set(asm, (h = solidBox(asm.solids).max[1]));
    body = about(tiltM(numAt(post.tilt, pu, loop)), [0, h * (post.at ?? 0.5), 0]);
  }
  if (move && def.attack) {
    // The blow's lean and lunge on top of whatever the legs do (half the lunge while they walk or step: the feet carry it).
    const at = (k: number): number => (k < 0 ? 0 : (move.body[k] ?? 0));
    const k = mix(at(step[0]), at(step[1]), step[2]);
    const lunge = def.attack.lunge * k * (layered && (base === 'walk' || post?.drive === 'ground') ? 0.5 : 1);
    body = compose(body, compose({ a: IDENT, b: [lunge, 0, 0] }, about(tiltM(def.attack.lean * k), [0, 0, 0])));
  }
  if (def.tilt) body = compose(about(tiltM(def.tilt), [0, 0, 0]), body);
  const out: Solid[] = [];
  for (const s of asm.solids) {
    const x = s.joint >= 0 ? compose(body, place(s.joint, 0)) : body;
    const c = apply(x.a, s.c[0], s.c[1], s.c[2]);
    out.push({ ...s, c: [c[0] + x.b[0], c[1] + x.b[1], c[2] + x.b[2]], a: mul(x.a, s.a) });
  }
  const rise = post?.rise ? numAt(post.rise, pu, loop) : 0;
  if (base === 'down' || rise) {
    // Down on the ground: kneeling, sitting or lying, whatever the size of the body, it neither hovers nor sinks in.
    let low = 0;
    if (rise <= 0 && !post?.hangs) {
      low = Infinity;
      for (const s of out) low = Math.min(low, s.c[1] + extentMin(s, 1));
      if (!Number.isFinite(low)) low = 0;
    }
    const by = base === 'down' ? -low : post?.hangs || rise > 0 ? rise : Math.max(rise, Math.min(0, -low));
    for (const s of out) s.c[1] += by;
  }
  return out;
}

/** How far a solid reaches along axis k (0 forward, 1 up, 2 side): [centre offset, half extent]. */
export function extent(s: Solid, k: number): [number, number] {
  const r0 = s.a[k * 3] ?? 0;
  const r1 = s.a[k * 3 + 1] ?? 0;
  const r2 = s.a[k * 3 + 2] ?? 0;
  if (s.shape === 'ball') return [0, Math.hypot(r0 * s.size[0], r1 * s.size[1], r2 * s.size[2])];
  if (s.shape === 'box') return [0, Math.abs(r0 * s.size[0]) + Math.abs(r1 * s.size[1]) + Math.abs(r2 * s.size[2])];
  if (s.shape === 'drum') return [0, Math.abs(r1 * s.size[1]) + Math.hypot(r0 * s.size[0], r2 * s.size[2]) * (s.curve?.most ?? 1)];
  // Cone: a box from its base to its tip.
  return [r1 * s.size[1] * 0.5, Math.abs(r0 * s.size[0]) + Math.abs(r1 * s.size[1] * 0.5) + Math.abs(r2 * s.size[2])];
}
function extentMin(s: Solid, k: number): number {
  const [o, h] = extent(s, k);
  return o - h;
}

/** The box a set of solids fills: [min, max] along forward, up and side. */
export function solidBox(solids: readonly Solid[]): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const s of solids) {
    for (let k = 0; k < 3; k++) {
      const [o, h] = extent(s, k);
      min[k] = Math.min(min[k] ?? 0, (s.c[k] ?? 0) + o - h);
      max[k] = Math.max(max[k] ?? 0, (s.c[k] ?? 0) + o + h);
    }
  }
  return { min, max };
}
