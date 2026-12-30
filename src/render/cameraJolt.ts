// Jolts of your own view: smooth shake from blows taken, landed and caught and from hard landings, and a flinch away from a blow.
import type { Entity, SimEvent, SimState, ViewFeelDef } from '../types';
import { thrustShare } from '../content';

/** What the jolts add to the view this frame (radians; pitch is turned into the view's own look units by the caller). */
export interface ViewJolt {
  yaw: number;
  pitch: number;
  roll: number;
}

/** Smooth noise in -1..1 over `x` (cosine-eased random values at whole numbers), one stream per `seed`. */
function noise(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const at = (n: number): number => {
    let h = Math.imul(n ^ (seed * 0x9e3779b1), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return ((h >>> 0) / 4294967296) * 2 - 1;
  };
  const t = (1 - Math.cos(f * Math.PI)) * 0.5;
  return at(i) + (at(i + 1) - at(i)) * t;
}

/**
 * Trauma (0..1) from what happened to you shakes the view by smooth noise (never a fresh random jump each frame, which
 * read as buzzing and changed with the frame rate); a blow taken also flinches it away from the attacker on a spring.
 * Numbers are content/viewFeel.ts. Render only: what you aim at in the world never moves.
 */
export class CameraJolt {
  private trauma = 0;
  private held = 0;
  /** The shake shown, rising to the trauma over a few hundredths of a second so a blow never starts it with a jump. */
  private level = 0;
  private time = 0;
  private readonly at = { yaw: 0, pitch: 0, roll: 0 };
  private readonly vel = { yaw: 0, pitch: 0, roll: 0 };
  private readonly out: ViewJolt = { yaw: 0, pitch: 0, roll: 0 };
  /** Your own swing last seen (its tick, so a new one is told apart), and whether its letting go has moved the view yet. */
  private swingT = -1;
  private swung = false;

  add(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  /** A shove of the view (rad/s), sprung back to rest. */
  flinch(yaw: number, pitch: number, roll: number): void {
    this.vel.yaw += yaw;
    this.vel.pitch += pitch;
    this.vel.roll += roll;
  }

  onEvent(e: SimEvent, state: SimState, me: Entity | undefined, def: ViewFeelDef): void {
    if (!me) return;
    const j = def.jolt;
    const fl = def.flinch;
    if (e.type === 'hit' && e.target === me.id) {
      if (e.damage > 0) {
        this.add(Math.min(j.hurtCap, e.damage * j.hurt));
        const turn = Math.min(fl.cap, e.damage * fl.perDamage) * fl.stiff ** 0.5;
        const from = e.source !== me.id ? state.entities.get(e.source) : undefined;
        if (from) {
          // Struck from the left turns the view right (and leans it), from ahead tips it back, from behind forward.
          const a = Math.atan2(from.pos.y - me.pos.y, from.pos.x - me.pos.x) - me.angle;
          const side = Math.sin(a);
          this.flinch(-side * turn, Math.cos(a) * turn * 0.6, -side * turn * fl.roll);
        } else this.flinch(0, -turn, 0);
      } else if (e.blocked || e.parried) this.add(j.blocked);
    } else if (e.type === 'hit' && e.source === me.id) {
      this.add(e.parried ? j.parried : j.blow + (e.power ?? 0) * j.blowPower + (e.killed ? j.kill : 0));
    } else if (e.type === 'strike' && e.source === me.id) {
      this.add(j.strike + e.power * j.strikePower + (e.recoil ? j.recoil : 0));
      if (e.recoil) this.flinch(0, fl.recoil * fl.stiff ** 0.5, 0);
    } else if (e.type === 'land' && e.entity === me.id) {
      this.add((e.speed - j.landFrom) * j.land);
    }
  }

  /** Your own swing carries the view a little the way the blade moves, once, as it is let go (render only, like every jolt). */
  follow(me: Entity | undefined, def: ViewFeelDef): void {
    const sw = me?.actor?.swing;
    if (!sw) {
      this.swingT = -1;
      return;
    }
    if (sw.t < this.swingT || this.swingT < 0) this.swung = false;
    this.swingT = sw.t;
    if (this.swung || sw.t < sw.strikeAt) return;
    this.swung = true;
    const k = def.swing.base + sw.power;
    // Screen angle (0 right, down positive); a thrust drives straight ahead and turns nothing.
    const cut = (1 - thrustShare(sw.angle)) * k;
    const mx = Math.cos(sw.angle);
    const my = Math.sin(sw.angle);
    this.flinch(-mx * def.swing.turn * cut, -my * def.swing.turn * cut, -mx * def.swing.roll * cut);
  }

  /** Keeps at least this much shake while it is asked for each frame (a fully wound-up blow). */
  hold(amount: number): void {
    this.held = Math.max(this.held, amount);
  }

  /** Advances by `dt` seconds; `scale` 0 stills it all (the screen shake setting off). */
  step(dt: number, def: ViewFeelDef, scale: number): ViewJolt {
    const sh = def.shake;
    const fl = def.flinch;
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - sh.decay * dt);
    const want = Math.max(this.trauma, this.held) ** sh.curve;
    this.held = 0;
    this.level = want < this.level ? want : this.level + (want - this.level) * (1 - Math.exp(-sh.attack * dt));
    const s = this.level;
    const x = this.time * sh.hz;
    // Small steps so the spring behaves the same at any frame rate.
    for (let left = dt; left > 1e-6; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240);
      for (const k of ['yaw', 'pitch', 'roll'] as const) {
        this.vel[k] += (-fl.stiff * this.at[k] - fl.damp * this.vel[k]) * h;
        this.at[k] += this.vel[k] * h;
      }
    }
    this.out.yaw = (this.at.yaw + noise(x, 1) * sh.yaw * s) * scale;
    this.out.pitch = (this.at.pitch + noise(x, 2) * sh.pitch * s) * scale;
    this.out.roll = (this.at.roll + noise(x * 0.8, 3) * sh.roll * s) * scale;
    return this.out;
  }
}
