// First-person swing paths at any analog angle: cuts made from one recipe by the way the blade moves, blended into the thrust, and the timing that carries hand and blade along them
import type { ArcKey, PoseSpring, SwingArcDef, ViewmodelDef } from '../../types';
import { blendShape, thrustShare } from '../../content';
import { mix, smooth, type Pose3 } from './viewPose';

type V3 = [number, number, number];

const norm3 = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** The path of a cut whose blade moves along screen angle `a` (radians, 0 = right, PI/2 = down). */
export function cutArc(vm: ViewmodelDef, a: number): SwingArcDef {
  const c = vm.cut;
  const m: V3 = [Math.cos(a), -Math.sin(a), 0];
  // Of a way that leads under the view (an upward cut's start, a downward one's end) only a share is gone.
  const share = (y: number, low: number): number => 1 - Math.max(0, -y) * (1 - low);
  const [k0, k1] = [share(-m[1], c.from.low), share(m[1], c.to.low)];
  const end = (e: ViewmodelDef['cut']['from'], x: number, y: number, rise: number): ArcKey => ({
    at: [c.at[0] + x * e.hand, c.at[1] + y * e.hand + e.lift, c.at[2] - e.near],
    d: norm3([x * e.blade[0] + c.tilt * rise, y * e.blade[0] + rise, e.blade[2]]),
  });
  return {
    from: end(c.from, -m[0], -m[1] * k0, c.from.blade[1] * k0),
    hit: { at: c.at, d: norm3([...c.aim]) },
    // The arm runs out of turn sooner across the body's far side.
    to: end({ ...c.to, blade: [c.to.blade[0] * (1 - Math.max(0, m[0]) * (1 - c.to.far)), c.to.blade[1], c.to.blade[2]] }, m[0], m[1] * k1, c.to.blade[1] * k1),
  };
}

/**
 * The path for analog angle `a`, `wind` (0..1) of the way from the thrust to it: angles near straight up are the
 * thrust, and a blow barely leaning any way (a slow turn of the view) stays mostly a thrust.
 */
export function arcFor(vm: ViewmodelDef, a: number, wind = 1): SwingArcDef {
  const k = 1 - (1 - thrustShare(a)) * Math.max(0, Math.min(1, wind));
  if (k >= 1) return vm.thrust;
  return k <= 0 ? cutArc(vm, a) : blendShape(cutArc(vm, a), vm.thrust, k);
}

/** One smooth curve through the three keys, at `s` (0 = drawn back, 1 = the hit, 2 = the end): no corner at the hit. */
const curve = (a: number, b: number, c: number, s: number): number => (a * (1 - s) * (2 - s)) / 2 + b * s * (2 - s) + (c * s * (s - 1)) / 2;
const slope = (a: number, b: number, c: number, s: number): number => (a * (2 * s - 3)) / 2 + b * (2 - 2 * s) + (c * (2 * s - 1)) / 2;

/** The pose with the hand at `s` along the path and the blade at `sb` (it trails the hand into the hit). */
export function arcAt(p: SwingArcDef, s: number, sb = s): Pose3 {
  const h = (i: 0 | 1 | 2): number => curve(p.from.at[i], p.hit.at[i], p.to.at[i], s);
  const b = (i: 0 | 1 | 2): number => curve(p.from.d[i], p.hit.d[i], p.to.d[i], sb);
  const d = norm3([b(0), b(1), b(2)]);
  return { x: h(0), y: h(1), z: h(2), dx: d[0], dy: d[1], dz: d[2], roll: 0, reach: 1 };
}

/** The way the true edge faces at `sb`: the way the blade is moving there, or the thrust's own edge for a blow that sweeps no way. */
export function edgeAt(vm: ViewmodelDef, p: SwingArcDef, sb: number): V3 {
  const b = (i: 0 | 1 | 2): number => slope(p.from.d[i], p.hit.d[i], p.to.d[i], Math.max(0, Math.min(2, sb)));
  const v: V3 = [b(0), b(1), b(2)];
  const k = smooth(Math.hypot(v[0], v[1], v[2]) / 0.5);
  const u = norm3(v);
  const t = norm3([...vm.edge.thrust]);
  return norm3([t[0] + (u[0] - t[0]) * k, t[1] + (u[1] - t[1]) * k, t[2] + (u[2] - t[2]) * k]);
}

/** Where a swing sets off from: the pose held, and where on the path it is drawn back to (0 = fully, below 0 further) and whether it already is (0..1). */
export interface SwingStart {
  pose: Pose3;
  s0: number;
  drawn: number;
  /** Share of the way to the hit already gone when it was first drawn, and seconds since. */
  u0: number;
  t: number;
}

/** Where on the way to the hit the path starts: a blow not wound up makes up the first moment it was not yet drawn, a wound one is already moving. */
const begun = (st: SwingStart): number => st.u0 * (1 - st.drawn);

/** How far hand and blade are along the path, `u` (0..1) of the way to the hit: a tap draws back first, then both gather speed, the blade later. */
export function strikeAlong(vm: ViewmodelDef, st: SwingStart, u: number): { s: number; sb: number; ws: number } {
  const mo = vm.motion;
  const ws = mo.tapWind * (1 - st.drawn);
  const u1 = begun(st);
  u = Math.max(0, (u - u1) / Math.max(1e-3, 1 - u1));
  const x = Math.max(0, Math.min(1, (u - ws) / Math.max(1e-3, 1 - ws)));
  return { s: st.s0 + (1 - st.s0) * x ** mo.hand, sb: st.s0 + (1 - st.s0) * x ** mo.blade, ws };
}

/** `pose` with what is left of the pose held when the blow began: `k` of it, and always some for the first moment, however soon it lands. */
function setOff(vm: ViewmodelDef, pose: Pose3, st: SwingStart, k: number): Pose3 {
  const j = Math.max(k, 1 - smooth((st.t / vm.motion.settle) ** 0.75));
  return j > 0 ? mix(pose, st.pose, j) : pose;
}

/** The pose on the way to the hit; what was held when it began fades into the path. */
export function strikePose(vm: ViewmodelDef, p: SwingArcDef, st: SwingStart, u: number): { pose: Pose3; sb: number } {
  const { s, sb, ws } = strikeAlong(vm, st, u);
  const k = 1 - smooth((u - st.u0) / Math.max(1e-3, 1 - st.u0) / Math.max(0.3, ws));
  return { pose: setOff(vm, arcAt(p, s, sb), st, k), sb };
}

/** After the hit: `t` ticks on, `f` (0..1) of the follow-through, for a blow that took `strike` ticks to land. Runs on at the speed it struck with, slowing, then creeps to the end. */
export function throughPose(vm: ViewmodelDef, p: SwingArcDef, st: SwingStart, t: number, f: number, strike: number): { pose: Pose3; sb: number } {
  const mo = vm.motion;
  const run = (pow: number): number => {
    const v = Math.min(mo.run, (pow * (1 - st.s0)) / Math.max(1, strike * (1 - begun(st)) * (1 - mo.tapWind * (1 - st.drawn))) / (1 - mo.drift));
    return 1 + (1 - mo.drift) * (1 - Math.exp(-v * t)) + mo.drift * smooth(f);
  };
  const sb = run(mo.blade);
  return { pose: setOff(vm, arcAt(p, run(mo.hand), sb), st, 0), sb };
}

const PARTS = ['x', 'y', 'z', 'dx', 'dy', 'dz', 'roll'] as const;

/** The held pose and its speed: led along a path or drawn to a pose by a spring, always setting off from the speed it had. */
export class PoseMover {
  cur: Pose3 | null = null;
  private readonly v: Record<(typeof PARTS)[number], number> = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, roll: 0 };

  /** Put exactly at `to`, keeping the speed that took. */
  lead(to: Pose3, dt: number): void {
    const c = this.cur;
    if (c) for (const k of PARTS) this.v[k] += ((to[k] - c[k]) / dt - this.v[k]) * 0.6;
    this.cur = { ...to };
  }

  /** Drawn toward `to` by `sp`, `slow` times slower. */
  pull(to: Pose3, sp: PoseSpring, slow: number, dt: number): void {
    const c = this.cur ?? (this.cur = { ...to });
    const w = sp.rate / slow;
    for (let left = dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      for (const k of PARTS) {
        this.v[k] += (w * w * (to[k] - c[k]) - 2 * sp.bounce * w * this.v[k]) * h;
        c[k] += this.v[k] * h;
      }
    }
    c.reach = to.reach;
    const l = Math.hypot(c.dx, c.dy, c.dz);
    if (l > 0.2) {
      c.dx /= l;
      c.dy /= l;
      c.dz /= l;
    }
  }
}
