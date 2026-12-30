// A spell at work in miniature: the game's own spell motes let go on a bare little stage by the demonstration's clock, seen from an eye that slowly circles it
import type { MoteLook } from '../../types';
import { demoAt } from '../../content';
import type { DemoBody, DemoCue, SpellDemo } from '../../content/spellDemo';
import { type MoteGround, MOTE_STRIDE, type MoteWalls, Motes, addSpellMote } from './motes';
import { type SpellSink, spellBeam, spellBurst, spellGlow, spellOut, spellTrail } from './spellEmitters';

type P3 = { x: number; y: number; z: number };

const MOST = 3000;
/** The eye: how fast it goes round (rad/s), how far it looks down (rad), how far off it stands (in reaches). */
const EYE = { spin: 0.7, down: 0.38, off: 3.4 };
/** Metres from the middle to the edge of the view round a bolt in flight, a body and a blade. */
const REACH = { bolt: 1.3, body: 1.3, blade: 0.85, sprite: 1.9, burst: 1.3 };
/** What clings to the thing in your own hand is thicker than what others see from afar (entities/viewFx.ts). */
const BLADE = 2.5;
const GROUND: MoteGround = { loaded: () => true, ground: () => 0, blocked: () => false };
const WALLS: MoteWalls = { floorBelow: () => 0, solidBetween: () => false };
const CALM = { x: 0, y: 0 };

export class SpellMini implements SpellSink {
  readonly motes = new Motes(MOST);
  opacity = 1;
  clock = 0;
  /** What the eye looks at and how much of it is in view (m), and how far round it has gone. */
  readonly focus: P3 = { x: 0, y: 0, z: 1 };
  reach = 1.3;
  get yaw(): number {
    return this.clock * EYE.spin;
  }
  private demo: SpellDemo | null = null;
  private last = 0;
  private burst: { p: P3; r: number } | null = null;

  mote(m: MoteLook, x: number, y: number, z: number, vx: number, vy: number, vz: number, sizeMul = 1, lifeMul = 1): void {
    addSpellMote(this.motes, m, x, y, z, vx, vy, vz, sizeMul, lifeMul, this.opacity);
  }

  /** On to `t` s into the loop; what lies between the last frame and this one happens. */
  step(d: SpellDemo | null, t: number, dt: number): void {
    this.clock += dt;
    const fresh = d !== this.demo;
    if (fresh) {
      this.demo = d;
      this.motes.count = 0;
      this.last = -1;
    }
    if (d) {
      const round = t < this.last;
      for (const q of d.cues) if (round ? q.at > this.last || q.at <= t : q.at > this.last && q.at <= t) this.cue(q);
      d.bodies.forEach((b, i) => t >= b.from && t < b.to && this.body(b, i, t, dt));
      this.look(d, t, dt, fresh || round);
      this.last = t;
    }
    this.motes.update(dt, CALM, GROUND, WALLS);
  }

  private cue(q: DemoCue): void {
    const [x, y, z] = q.p;
    if (q.what === 'cast') spellOut(this, q.spell, x, y, z, 0, q.shot);
    else if (q.what === 'beam' && q.end) spellBeam(this, q.spell.look, x, y, z, ...q.end);
    else if (q.what === 'burst') {
      spellBurst(this, q.spell.look, x, y, z, q.spell.burst.radius);
      this.burst = { p: { x, y, z }, r: q.spell.burst.radius };
    }
  }

  private body(b: DemoBody, i: number, t: number, dt: number): void {
    const { p, v } = demoAt(b, t);
    if (b.as === 'aura') spellGlow(this, b.spell.look, ...p, 0.45, 1.8, dt);
    else if (b.as === 'brand') spellGlow(this, b.spell.look, p[0], p[1], 0.6, 0.06, 1, dt * BLADE);
    else spellTrail(this, b.spell.look, i, ...p, ...v, dt);
  }

  /** The eye keeps up with what flies, then stays on where it struck; what stands is seen whole. */
  private look(d: SpellDemo, t: number, dt: number, cut: boolean): void {
    const del = d.spell.delivery;
    let to: P3;
    let reach: number;
    let rate = 9;
    if (cut) this.burst = null;
    if (del.type === 'bolt' || del.type === 'glyph') {
      const up = d.bodies.filter((b) => b.as === 'fly' && t >= b.from && t < b.to).map((b) => demoAt(b, t));
      if (up.length) {
        const mean = (k: 0 | 1 | 2): number => up.reduce((s, q) => s + q.p[k], 0) / up.length;
        to = { x: mean(0), y: mean(1), z: mean(2) };
        reach = REACH.bolt + Math.max(...up.map((q) => Math.hypot(q.p[0] - to.x, q.p[1] - to.y)));
        // A little behind the head, so its trail is in view.
        to.x -= reach * 0.35;
        rate = Infinity;
      } else {
        to = this.burst?.p ?? this.focus;
        reach = Math.max(REACH.burst, (this.burst?.r ?? 1) * 1.25);
      }
    } else if (del.type === 'cone') [to, reach] = [{ x: del.range * 0.5, y: 0, z: 1 }, del.range * 0.62];
    else if (del.type === 'nova') [to, reach] = [{ x: 0, y: 0, z: 0.7 }, del.radius * 1.1];
    else if (del.type === 'beam') [to, reach] = [{ x: 2.75, y: 0, z: 1.45 }, 2.9];
    else if (del.type === 'sprite') [to, reach] = [{ x: 1.5, y: 0, z: 1.9 }, REACH.sprite];
    else [to, reach] = [{ x: 0, y: 0, z: del.type === 'body' ? 1 : 1.1 }, del.type === 'body' ? REACH.body : REACH.blade];
    const k = cut ? 1 : 1 - Math.exp(-dt * rate);
    this.focus.x += (to.x - this.focus.x) * k;
    this.focus.y += (to.y - this.focus.y) * k;
    this.focus.z += (to.z - this.focus.z) * k;
    this.reach += (reach - this.reach) * (cut ? 1 : 1 - Math.exp(-dt * 9));
  }

  /** Where a place of the stage is seen: x right and y down in reaches from the middle, and how much nearness enlarges it. */
  project(x: number, y: number, z: number, out: { x: number; y: number; k: number }): void {
    const [dx, dy, dz] = [(x - this.focus.x) / this.reach, (y - this.focus.y) / this.reach, (z - this.focus.z) / this.reach];
    const [c, s] = [Math.cos(this.yaw), Math.sin(this.yaw)];
    const far = dx * s + dy * c;
    const [cd, sd] = [Math.cos(EYE.down), Math.sin(EYE.down)];
    const k = EYE.off / Math.max(0.4, EYE.off + far * cd - dz * sd);
    out.x = (dx * c - dy * s) * k;
    out.y = -(dz * cd + far * sd) * k;
    out.k = k;
  }

  /** Every mote as it is seen: its place and size in reaches, colour 0..255, strength 0..1, and whether it shines. */
  each(f: (x: number, y: number, size: number, r: number, g: number, b: number, a: number, shines: boolean) => void): void {
    const d = this.motes.data;
    const q = { x: 0, y: 0, k: 1 };
    for (let n = 0; n < this.motes.count; n++) {
      const o = n * MOTE_STRIDE;
      this.project(d[o] ?? 0, d[o + 1] ?? 0, d[o + 2] ?? 0, q);
      const off = Math.hypot(q.x, q.y);
      if (off > 1.2) continue;
      const fade = Math.min(1, (d[o + 8] ?? 0) / Math.max(0.01, d[o + 9] ?? 0.3)) * Math.min(1, (1.2 - off) / 0.3);
      f(q.x, q.y, ((d[o + 3] ?? 0) / this.reach) * q.k, (d[o + 4] ?? 0) * 255, (d[o + 5] ?? 0) * 255, (d[o + 6] ?? 0) * 255, (d[o + 11] ?? 1) * fade, (d[o + 7] ?? 0) >= 0.5);
    }
  }
}
