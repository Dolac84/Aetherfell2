// A spell worked by your left hand in first person: its gesture followed, the light held in it, the rune flares and the line a fingertip leaves on the air
import type { MoteLook, SimEvent, SpellDef, SpellId, ViewmodelDef } from '../../types';
import { CONTENT, castBeats, castManner, castPose, gestureOf, looseTime, spellFor } from '../../content';
import { runeColour } from '../vfx/runeColour';
import { glowDisc, glowLine, type Surface } from '../vfx/glow';
import type { PullSpot, ViewMotes } from './viewFx';

type P3 = { x: number; y: number; z: number };
const TICK = 1 / 20;
/** Seconds a rune's flare takes to fade. */
const FLARE = 0.22;

export class ViewCast {
  private spell: SpellDef | null = null;
  private phase: 'gather' | 'loose' = 'gather';
  /** Seconds into it. */
  private t = 0;
  private beat = 0;
  private flare = 0;
  private hue = { r: 255, g: 255, b: 255 };
  private burst = false;
  private spot: PullSpot = { x: 0, y: 0, k: 0 };
  private was: { x: number; y: number } | null = null;
  private readonly line: { x: number; y: number; t: number }[] = [];
  /** Seconds of shudder left of one that fizzled. */
  fizzled = 0;

  /** 0..1 of the way through gathering, or 1 on through letting go. */
  get ready(): number {
    const s = this.spell;
    return !s ? 0 : this.phase === 'loose' ? 1 : Math.min(1, this.t / (s.channel * TICK));
  }
  get loosing(): boolean {
    return !!this.spell && this.phase === 'loose';
  }

  onEvent(e: SimEvent, localId: number, def: ViewmodelDef['hands']['cast']): void {
    if (e.type === 'spellCast' && e.entity === localId) {
      const s = spellFor(CONTENT, e.spell);
      if (!s) return;
      this.spell = s;
      this.phase = 'loose';
      this.t = 0;
      this.burst = true;
      this.flare = FLARE;
      this.hue = s.look.motes.core;
    } else if (e.type === 'fizzle' && e.entity === localId) {
      this.fizzled = def.fizzle;
      this.drop();
    }
  }

  /** The hand this frame, or null when it holds no spell. */
  step(channel: { spell: SpellId; t: number } | null, dt: number, time: number): ReturnType<typeof castPose> | null {
    this.fizzled = Math.max(0, this.fizzled - dt);
    this.flare = Math.max(0, this.flare - dt);
    if (channel) {
      const s = spellFor(CONTENT, channel.spell);
      if (s && (this.phase === 'loose' || this.spell !== s)) {
        this.drop();
        this.spell = s;
        this.phase = 'gather';
        this.t = channel.t * TICK;
        this.beat = 0;
      }
      // Runs on between the sim's ticks, never far from them.
      this.t = Math.max(channel.t * TICK, Math.min((channel.t + 1.5) * TICK, this.t + dt));
    } else if (this.phase === 'gather') this.drop();
    else this.t += dt;
    const s = this.spell;
    if (!s) return null;
    if (this.phase === 'loose') {
      if (this.t < looseTime(CONTENT, s)) return castPose(CONTENT, s, 'loose', this.t / looseTime(CONTENT, s), time);
      this.drop();
      return null;
    }
    const beats = castBeats(CONTENT, s);
    for (let b = beats[this.beat]; b && this.t >= b.at; b = beats[++this.beat]) {
      this.flare = FLARE;
      this.hue = runeColour(b.rune);
    }
    return castPose(CONTENT, s, 'gather', this.ready, time);
  }

  private drop(): void {
    this.spell = null;
    this.phase = 'gather';
    this.spot.k = 0;
    this.spot = { x: 0, y: 0, k: 0 };
    this.was = null;
  }

  /** The light in the hand and all that gathers to it: `hand` its knuckles, `fingers` and `back` its turn (view space), `at` puts a point on the screen (`s` px a hand size there). */
  paint(vp: Surface, hand: P3, fingers: P3, back: P3, pointing: boolean, size: number, at: (p: P3) => { x: number; y: number; s: number }, motes: ViewMotes, def: ViewmodelDef['hands']['cast'], dt: number, time: number): void {
    const H = vp.height;
    const s = this.spell;
    if (s) {
      const [f, b] = pointing ? [def.tip, -0.2] : [0.15, def.ball];
      const o = at({ x: hand.x + (fingers.x * f - back.x * b) * size, y: hand.y + (fingers.y * f - back.y * b) * size, z: hand.z + (fingers.z * f - back.z * b) * size });
      const look = s.look;
      const parts: readonly MoteLook[] = look.parts ?? [look.motes];
      const m = castManner(CONTENT, s).hand;
      const vx = this.was && dt > 0 ? (o.x - this.was.x) / dt : 0;
      const vy = this.was && dt > 0 ? (o.y - this.was.y) / dt : 0;
      this.was = { x: o.x, y: o.y };
      const going = this.phase === 'loose' ? 1 - this.t / looseTime(CONTENT, s) : 1;
      const lit = this.flare / FLARE;
      const beat = 1 + Math.sin(time * (7 + m.hz * 2)) * (0.08 + m.curl * 0.4);
      const r = o.s * (def.glow + this.ready * def.swell) * Math.sqrt(m.size) * beat * (this.phase === 'loose' ? going * (1 + lit * def.flare) : 1 + lit * 0.5) * (pointing ? 0.55 : 1);
      const n = parts.length;
      // Each element keeps its own light, circling the others in the hand.
      parts.slice(0, 3).forEach((p, i) => {
        const a = time * (4 + p.swirl * 3) * (look.seed < 0.5 ? -1 : 1) + (i / Math.min(3, n)) * Math.PI * 2;
        const d = n > 1 ? r * 0.45 : 0;
        glowDisc(vp, o.x + Math.cos(a) * d, o.y + Math.sin(a) * d * 0.7, r * 1.5, p.edge.r, p.edge.g, p.edge.b, (0.16 + this.ready * 0.2) * going);
        glowDisc(vp, o.x + Math.cos(a) * d, o.y + Math.sin(a) * d * 0.7, r * (n > 1 ? 0.5 : 0.7), p.core.r, p.core.g, p.core.b, (0.4 + this.ready * 0.4) * going);
      });
      if (lit > 0) glowDisc(vp, o.x, o.y, r * (1.4 + (1 - lit) * 1.6), this.hue.r, this.hue.g, this.hue.b, 0.45 * lit * lit);
      if (this.phase === 'gather') {
        Object.assign(this.spot, { x: o.x, y: o.y, k: def.pull });
        motes.gather(parts, this.spot, o.s * (3.2 - this.ready * 1.4) * m.size, def.motes * (0.35 + this.ready * 0.65) * Math.min(1.8, look.motes.density / 30), dt, H);
      } else {
        this.spot.k = 0;
        if (this.burst && this.t > 0.05) {
          this.burst = false;
          motes.burst(parts, o.x, o.y, vx, vy, s.delivery.type === 'nova' || s.delivery.type === 'body' ? Math.PI * 2 : s.delivery.type === 'beam' ? 0.4 : 1.5, Math.round(10 + Math.min(26, look.motes.density * 0.45)), H);
        }
      }
      // Not on the way up into view.
      if (gestureOf(s).trace > 0 && (this.phase === 'loose' || this.t > 0.2)) this.line.push({ x: o.x, y: o.y, t: time });
      this.stroke(vp, s, time, o.s);
    } else if (this.line.length) this.line.length = 0;
  }

  /** The line the fingertip has written, fading from its oldest end. */
  private stroke(vp: Surface, s: SpellDef, time: number, px: number): void {
    const keep = gestureOf(s).trace * (this.phase === 'loose' && s.delivery.type === 'glyph' ? Math.max(0.05, 1 - (this.t / looseTime(CONTENT, s)) * 2.5) : 1);
    while (this.line.length && time - (this.line[0]?.t ?? 0) > keep) this.line.shift();
    const parts = s.look.parts ?? [s.look.motes];
    for (let i = 1; i < this.line.length; i++) {
      const [a, b] = [this.line[i - 1], this.line[i]];
      if (!a || !b) continue;
      const k = 1 - (time - b.t) / Math.max(0.01, keep);
      const c = (parts[Math.floor(i / 5) % parts.length] ?? s.look.motes)[k > 0.5 ? 'core' : 'edge'];
      glowLine(vp, a.x, a.y, b.x, b.y, c.r, c.g, c.b, 0.8 * k, 0.8 * k);
      if (i % 2 === 0) glowDisc(vp, b.x, b.y, px * 0.22, c.r, c.g, c.b, 0.3 * k);
    }
  }
}
