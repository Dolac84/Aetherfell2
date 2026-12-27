// A bow in first person: held out in the left hand, the right hand hooks the string, draws, lets go and brings the next arrow; stave and arrow are their own pictures laid along the bent bow
import type { BowPose, ItemId, ViewmodelDef } from '../../types';
import type { Surface } from '../vfx/glow';
import { bendBow, bentBow } from './bowBend';
import { cross, mixShape, type V3 } from './handRig';
import { heldCover } from './heldCover';
import { stripPic, type StripPic } from './stripPic';
import { drawHand, type ArmLook } from './viewArm';
import { ViewCells } from './viewCells';
import { smooth } from './viewPose';

/** What the bow is told each frame. `drawn` 0..1 while it is being drawn (null = not), `strain` how long past full (0..1); `since` s since it was let go with `span` s to set the next arrow (null = not). */
export interface BowFrame {
  bow: ItemId;
  arrow: ItemId | null;
  drawn: number | null;
  strain: number;
  since: number | null;
  span: number;
  guard: boolean;
  /** The right hand is wanted elsewhere (a spell, a bite to eat). */
  busy: boolean;
  /** What walking, turning, knocks and weight add (m, and rad of roll), and how far it is lowered out of view (0..1). */
  moved: { x: number; y: number; z: number; roll: number };
  dip: number;
  look: ArmLook;
  r: number;
  g: number;
  b: number;
  dt: number;
  time: number;
}

const add = (a: V3, b: V3, k = 1): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const mixV = (a: V3, b: V3, k: number): V3 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
const norm = (v: V3): V3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};
/** From `a` to `b` on a curve bowed out toward `via`, `t` 0..1. */
const arcTo = (a: V3, via: V3, b: V3, t: number): V3 => mixV(mixV(a, via, t), mixV(via, b, t), t);
const part = (u: number, from: number, to: number): number => Math.max(0, Math.min(1, (u - from) / (to - from)));

const KEYS = ['x', 'y', 'z', 'toX', 'toY', 'cant', 'tip'] as const;
const STAVE = 1;
const ARROW = 2;
const FINS = 3;
const STRING = 0x80;

export class ViewBow {
  private readonly cells = new ViewCells();
  private readonly bent = bentBow();
  /** The bow's own place, on a spring toward the pose it is wanted in. */
  private p: BowPose | null = null;
  private readonly v: BowPose = { x: 0, y: 0, z: 0, toX: 0, toY: 0, cant: 0, tip: 0 };
  private pull = 0;
  /** How far the right hand has come to the string (0..1). */
  private hook = 0;
  /** What the string was let go at, and seconds since. */
  private from = 0;
  private loosed = 9;
  private wasDrawn = false;
  /** Setting an arrow: 0..1 through it (1 = done), and how long it takes (s). */
  private set = 1;
  private span = 0.6;
  private had: ItemId | null | undefined = undefined;
  private letAt: V3 = { x: 0.1, y: -0.1, z: 0.3 };
  private readonly shape = { curl: [0, 0, 0, 0], spread: 0, thumb: 0 };
  /** Where things were drawn (m from the eye; `held` = the string hand is on it), for motes and for the checks. */
  readonly seen = { grip: { x: 0, y: 0, z: 0.5 }, top: { x: 0, y: 0, z: 0.5 }, nock: { x: 0, y: 0, z: 0.5 }, point: { x: 0, y: 0, z: 0.5 }, hand: { x: 0, y: 0, z: 0.5 }, held: false, arrow: false, pull: 0 };

  /** Put away: it comes back up fresh. */
  reset(): void {
    this.seen.arrow = false;
    this.p = null;
    this.had = undefined;
    this.pull = this.hook = 0;
    this.loosed = 9;
    this.set = 1;
    this.wasDrawn = false;
  }

  place(p: V3): { x: number; y: number } {
    return this.cells.place(p);
  }

  private step(f: BowFrame, d: ViewmodelDef['shoot']): BowPose {
    const dt = f.dt;
    if (this.had === undefined) this.had = f.arrow;
    // Let go: the limbs throw the string, and the whole bow jumps on toward the shot and tips over its grip.
    if (f.since !== null && this.wasDrawn) {
      this.from = this.pull;
      this.loosed = 0;
      this.set = 0;
      this.span = Math.max(0.3, f.span);
      const k = d.jump;
      for (const a of KEYS) this.v[a] += k[a] * (0.35 + 0.65 * this.pull);
    } else if (f.arrow !== null && this.had === null && this.set >= 1) {
      // Arrows come to hand: one is set as after a shot, its reach for the quiver first.
      this.set = d.beats.reach;
      this.span = d.quick;
    }
    this.had = f.arrow;
    this.wasDrawn = f.drawn !== null;
    this.loosed += dt;
    if (this.set < 1) {
      this.set = Math.min(1, this.set + dt / this.span);
      if (f.drawn !== null) this.set = 1;
    }
    const drawn = f.drawn;
    const goal: BowPose = { ...(f.guard ? d.guard : drawn !== null ? d.drawn : this.set < d.beats.back ? d.drawn : this.set < 1 && f.arrow ? d.nock : d.rest) };
    if (drawn !== null) {
      // First a small sink and lean in (the breath before the pull), then up on to the mark ahead of the string coming back.
      const w = Math.sin(Math.PI * part(drawn, 0, d.lead * 2));
      goal.y -= d.gather.y * w;
      goal.z -= d.gather.z * w;
      goal.cant += d.gather.cant * w;
    }
    const p = this.p ?? (this.p = { ...goal });
    const sp = drawn !== null ? d.spring.raise : this.set < d.beats.back ? d.spring.jump : d.spring.home;
    for (let left = dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      for (const a of KEYS) {
        this.v[a] += ((goal[a] - p[a]) * sp.stiff - this.v[a] * sp.damp) * h;
        p[a] += this.v[a] * h;
      }
    }
    const hook = drawn !== null ? 1 : 0;
    this.hook += (hook - this.hook) * (1 - Math.exp(-(hook ? d.hand.come : d.hand.go) * dt));
    // The string starts back once the fingers are on it; the last of it comes slowest, as the stave stacks up.
    const u = drawn === null ? 0 : part(drawn, d.lead, 1);
    const to = drawn === null ? 0 : 1 - Math.pow(1 - u, d.stack) * (1 - u * 0.25);
    this.pull = f.since !== null && this.loosed < 0.5 ? 0 : this.pull + (to - this.pull) * (1 - Math.exp(-d.follow * dt));
    return p;
  }

  draw(vp: Surface, f: BowFrame, vm: ViewmodelDef): void {
    const d = vm.shoot;
    const pic = stripPic(f.bow);
    if (!pic?.string) return;
    const p = this.step(f, d);
    // Held at full draw the arms tire: a slow sway and a finer tremble, growing.
    const tire = f.strain * d.strain;
    const wob = { x: (Math.sin(f.time * 5.1) * 1.6 + Math.sin(f.time * 43) * 0.5) * tire, y: (Math.cos(f.time * 3.7) * 1.6 + Math.cos(f.time * 37) * 0.5) * tire };
    const m = f.moved;
    const G: V3 = { x: p.x + m.x + wob.x - f.dip * d.lower.x, y: p.y + m.y + wob.y - f.dip * d.lower.y, z: p.z + m.z };
    // The bow's own ways: `A` toward the shot, `U` up its stave, `R` to its right.
    let A = norm({ x: p.toX, y: p.toY, z: 1 });
    const c = p.cant + m.roll * 0.4 + f.dip * d.lower.cant;
    const R0 = norm(cross({ x: 0, y: 1, z: 0 }, A));
    const U0 = cross(A, R0);
    let U = add({ x: U0.x * Math.cos(c), y: U0.y * Math.cos(c), z: U0.z * Math.cos(c) }, R0, Math.sin(c));
    const R = cross(U, A);
    const aim = A;
    const ct = Math.cos(p.tip);
    const st = Math.sin(p.tip);
    const U1 = add({ x: U.x * ct, y: U.y * ct, z: U.z * ct }, A, st);
    A = add({ x: A.x * ct, y: A.y * ct, z: A.z * ct }, U, -st);
    U = U1;
    const size = d.size;
    // Sprung: the limbs pass their rest and ring out over a few beats.
    const ring = this.loosed < 0.6 ? this.from * Math.exp(-this.loosed * d.ring.decay) * Math.cos(this.loosed * d.ring.hz * Math.PI * 2) : 0;
    const bent = bendBow(pic, ((this.pull + ring) * d.pull) / size, this.bent);
    const at = (x: number, v: number): V3 => add(add(G, A, x * size), U, v * size);
    const cells = this.cells;
    cells.begin(vp.width, vp.height, d.cells, vm.focal);
    this.stave(pic, at, size * d.thick);
    // The nock sits on the string level with the shelf, so the shaft lies square to the bow at any draw.
    const N = add(at(bent.nock.x, bent.nock.v), U, d.shelf.up);
    const top = at(bent.top.x, bent.top.v);
    const foot = at(bent.foot.x, bent.foot.v);
    this.string(pic, top, foot, N, R, size, d);

    // --- The right hand, and the arrow with it.
    const b = d.beats;
    const s = this.set;
    const h = d.hand;
    const setting = s < 1 && !f.busy;
    let hand: V3 | null = null;
    let line = aim;
    let onString = s >= b.set;
    let open = 0;
    let turn = 0;
    if (setting && s < b.back) {
      // Fingers fly open and the hand carries on back past the cheek, slowing.
      const k = 1 - Math.pow(1 - part(s, 0, b.back), 3);
      hand = add(this.letAt, h.recoil, k * (0.3 + 0.7 * this.from));
      open = Math.min(h.flick, s / (b.back * 0.35));
    } else if (setting && s < b.reach) {
      const k = part(s, b.back, b.reach);
      hand = arcTo(add(this.letAt, h.recoil, 0.3 + 0.7 * this.from), h.over, h.quiver, k * k);
      open = h.flick * (1 - k);
      turn = k;
    } else if (setting && f.arrow) {
      // Up from the quiver on an arc, slowing as the nock finds the string; pressed home; then away.
      const k = smooth(part(s, b.reach, b.set));
      const seat = add(N, A, -0.012 * Math.sin(Math.PI * part(s, b.set, b.press)));
      hand = s < b.set ? arcTo(h.quiver, h.up, N, k) : s < b.press ? seat : arcTo(N, h.over, h.quiver, Math.pow(part(s, b.press, 1), 2));
      turn = 1 - smooth(part(s, b.reach + (b.set - b.reach) * 0.35, b.set));
      line = norm(mixV(aim, norm(h.carry), turn));
      open = 0.35 * part(s, b.press, 1);
    } else if (!f.busy && this.hook > 0.01) {
      const k = smooth(this.hook);
      hand = f.drawn !== null ? arcTo(h.quiver, h.up, N, this.hook) : arcTo(h.quiver, h.over, N, k);
      turn = 1 - k;
      open = f.drawn !== null ? 0.5 * (1 - k) : 0.3;
    }
    if (f.drawn !== null) this.letAt = N;
    if (s >= 1) onString = true;
    const seen = this.seen;
    // On the string it lies past the grip on the side of the bow hand's knuckle; in the hand it points where the hand does.
    const show = f.arrow !== null && (onString || (hand !== null && s >= b.reach));
    // At rest the whole shaft lies along the shot, off the string by the shelf's width; drawn, it runs from the fingers.
    const tail = onString ? add(N, R, -d.shelf.side * (1 - Math.min(1, this.pull * 4))) : (hand ?? N);
    if (show && f.arrow) {
      const rest = add(add(G, U, d.shelf.up), R, -d.shelf.side);
      const way = onString ? norm(add(rest, tail, -1)) : line;
      seen.point = this.arrow(f.arrow, tail, way, U, size * d.arrow);
    }
    seen.arrow = show;
    seen.grip = G;
    seen.top = top;
    seen.nock = N;
    seen.pull = this.pull;
    seen.held = hand !== null && this.pull > 0.02;
    cells.finish(vp, f.r, f.g, f.b);
    heldCover.on = true;
    heldCover.grid = cells.depth;
    const hands = vm.hands;
    const H = vp.height;
    const W = vp.width;
    const k = vm.focal * H;
    const on = (q: V3): { sx: number; sy: number } => ({ sx: W / 2 + (q.x * k) / Math.max(hands.arm.near, q.z), sy: H / 2 - (q.y * k) / Math.max(hands.arm.near, q.z) });
    const common = { look: f.look, r: f.r, g: f.g, b: f.b, cover: heldCover };
    // The bow hand keeps a loose grip and is thrown open a little by the shot.
    const loose = this.loosed < 0.3 ? this.from * Math.sin(Math.PI * Math.min(1, this.loosed / 0.3)) * 0.35 : 0;
    mixShape(this.shape, hands.shapes.grip, hands.shapes.rest, loose);
    drawHand(vp, { ...common, at: G, ...on(G), side: -1, fade: h.fade, grip: { axis: U, def: hands.grips.bow ?? hands.grips.default }, shape: this.shape });
    if (hand) {
      seen.hand = hand;
      const fingers = norm(mixV(aim, norm(h.carry), turn));
      const back = norm(add(add({ x: R.x * h.back.x, y: R.y * h.back.x, z: R.z * h.back.x }, U, h.back.y), aim, h.back.z));
      mixShape(this.shape, hands.shapes.hook, hands.shapes.open, open);
      const F = norm(mixV({ x: -fingers.x, y: -fingers.y, z: -fingers.z }, norm(h.fore), h.drop));
      drawHand(vp, { ...common, at: hand, ...on(hand), side: 1, gesture: { fingers, back, shape: 'hook' }, hook: h.hook, shape: this.shape, fore: { ...F, k: 1 } });
    }
    heldCover.on = false;
    heldCover.grid = null;
  }

  /** The stave: each row of its picture a short stroke along the bent line, in the picture's own colours across. */
  private stave(pic: StripPic, at: (x: number, v: number) => V3, size: number): void {
    const { x, v } = this.bent;
    let last: V3 | null = null;
    let half = 0;
    pic.rows.forEach((r, i) => {
      const q = at(x[i] ?? r.x, v[i] ?? r.v);
      const n = r.px.length;
      // Seen from behind, the belly toward you: the picture's front edge is the stave's far side, so its colours are taken across from the middle out.
      if (last) this.cells.stroke(last, q, half * size, r.half * size, (c) => r.px[Math.min(n - 1, Math.floor(((c + 1) / 2) * n))] ?? 0xff304050, STAVE);
      last = q;
      half = r.half;
    });
  }

  private string(pic: StripPic, top: V3, foot: V3, N: V3, R: V3, size: number, d: ViewmodelDef['shoot']): void {
    const w = d.string * size;
    const colour = pic.string?.colour ?? 0xffc0d0d8;
    const hum = this.loosed < 0.6 ? this.from * d.ring.wide * Math.exp(-this.loosed * d.ring.fade) : 0;
    const swing = hum * Math.cos(this.loosed * d.ring.hum * Math.PI * 2);
    // Humming, it bows out in a curve; held, it runs straight to the fingers.
    const bits = hum > 0.002 ? 5 : 1;
    for (const end of [top, foot]) {
      let a = end;
      for (let i = 1; i <= bits; i++) {
        const t = i / bits;
        const q = add(mixV(end, N, t), R, swing * Math.sin((Math.PI / 2) * t));
        this.cells.stroke(a, q, w, w, () => colour, STRING);
        a = q;
      }
    }
    // The served middle, thicker, where the fingers take it.
    if (hum <= 0.002) for (const end of [top, foot]) this.cells.stroke(mixV(N, end, 0.12), N, w * 1.7, w * 1.7, () => ((colour >>> 1) & 0x7f7f7f) | 0xff000000, STRING);
  }

  /** The arrow from its nock at `tail` along `way`: a round shaft, its feathers three thin cards about it, a broad head two. Returns its point. */
  private arrow(id: ItemId, tail: V3, way: V3, U: V3, size: number): V3 {
    const pic = stripPic(id);
    if (!pic) return tail;
    const n = pic.rows.length;
    const lo = pic.rows[0]?.v ?? 0;
    const sorted = pic.rows.map((r) => r.half).sort((a, b) => a - b);
    const core = sorted[n >> 2] ?? 0.01;
    const side = norm(cross(U, way));
    const up = cross(way, side);
    const ray = (a: number): V3 => add({ x: side.x * Math.cos(a), y: side.y * Math.cos(a), z: side.z * Math.cos(a) }, up, Math.sin(a));
    let prev: { q: V3; half: number } | null = null;
    for (let i = 0; i < n; i++) {
      const r = pic.rows[i];
      if (!r) continue;
      const q = add(tail, way, (r.v - lo) * size);
      const w = Math.min(r.half, core * 1.25);
      const mid = r.px[r.px.length >> 1] ?? 0;
      const c0 = r.half > core * 1.6 ? Math.floor(((r.half - core) / r.half) * 0.5 * r.px.length) : 0;
      const span = Math.max(1, r.px.length - 2 * c0);
      if (prev) {
        const from = prev;
        this.cells.stroke(from.q, q, Math.min(from.half, core * 1.25) * size, w * size, (c) => r.px[c0 + Math.min(span - 1, Math.floor(((c + 1) / 2) * span))] ?? mid, ARROW);
        if (r.half > core * 1.6 || from.half > core * 1.6) {
          const low = i < n / 2;
          const colour = r.px[0] ?? mid;
          (low ? VANES : EDGES).forEach((a, k) => {
            const o = ray(a);
            const c = k === 0 ? colour : shade(colour, k === 1 ? 0.72 : 0.86);
            const p0 = add(from.q, o, from.half * size);
            const p1 = add(q, o, r.half * size);
            this.cells.fin(from.q, q, p1, c, FINS);
            this.cells.fin(from.q, p1, p0, c, FINS);
          });
        }
      }
      prev = { q, half: r.half };
    }
    return prev?.q ?? tail;
  }
}

/** The cock feather stands off the string to the left; the other two clear the stave. */
const VANES = [Math.PI, Math.PI / 3, -Math.PI / 3];
const EDGES = [Math.PI, 0];

const shade = (c: number, k: number): number => (0xff000000 | (Math.round(((c >>> 16) & 255) * k) << 16) | (Math.round(((c >>> 8) & 255) * k) << 8) | Math.round((c & 255) * k)) >>> 0;
