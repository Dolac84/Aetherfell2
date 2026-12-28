// Steps of every body but a walking traveller's (those are events): paws, boots and hooves counted off the same stride that swings the drawn legs, the drum of a whole herd, tails stirring water, wheels over the ground, hands on a rope
import type { Entity, SimState } from '../types';
import { CONTENT, soundShare, rainAt, swims, thingDef, wornWeight } from '../content';
import { TILES } from '../content/tiles';
import { groundTile } from '../content/matterStates';
import { clamp, creak, jit, rnd, stable, step, strike } from './sfx';
import { asGround, treadOn } from './struck';
import { gaitOf } from './gait';
import type { GameAudio } from './gameAudio';
import { clink } from './poseSounds';
import { thingsNear } from '../nearby';

/** All numbers live here. `voices`: bodies whose own steps are heard (the nearest); `look`: seconds between looks round. */
const STRIDE = {
  voices: 8,
  look: 0.25,
  level: 0.055,
  /** Metres a step carries: this, and more for the square root of its weight. */
  far: [16, 2.1] as const,
  /** Lighter than this (kg) makes no step anyone hears. */
  least: 1.5,
  herd: { freq: 110, level: 0.13, full: 6, hear: 90 },
  swim: { level: 0.05, top: 1.2, turn: 1.6 },
  wheel: { every: 0.38, turn: 2.6, level: 0.05, hear: 45, carts: 3 },
  rope: { every: 0.45, level: 0.03, hear: 18 },
};

/** Where in one stride (0..1) feet come down: on two legs, four at a walk, four at a run (three beats and a gap), or bounding. */
export const FALLS = { two: [0, 0.5], four: [0, 0.25, 0.5, 0.75], run: [0, 0.13, 0.36], hop: [0, 0.12] } as const;
/** Share of its own speed from which a four-legged body runs instead of walking. */
const RUN = 0.55;

/** How many of these falls come down as a stride goes from `was` to `now`. */
export const fallsIn = (falls: readonly number[], was: number, now: number): number => falls.reduce((n, f) => n + Math.max(0, Math.floor(now - f) - Math.floor(was - f)), 0);

/** The falls of this body's gait at this speed. */
export function fallsOf(o: Entity, speed: number): readonly number[] {
  const def = thingDef(CONTENT, o.def);
  if (CONTENT.art[def.sprite ?? '']?.gait?.hop) return FALLS.hop;
  if (!def.tread) return FALLS.two;
  return speed > (def.actor?.speed ?? 4) * RUN ? FALLS.run : FALLS.four;
}

/** Whether its steps are heard from here (a traveller on their own feet has the `footstep` event instead). */
function steps(o: Entity): boolean {
  const a = o.actor;
  if (!a || o.dead || o.seat !== undefined || o.ai?.asleep || a.aloft) return false;
  return !o.player && thingDef(CONTENT, o.def).body.mass >= STRIDE.least;
}

export class StrideSounds {
  private phase = new Map<number, number>();
  private near: Entity[] = [];
  private crowd: Entity[] = [];
  private carts: Entity[] = [];
  private climbers: Entity[] = [];
  private heading = new Map<number, number>();
  private rolled = new Map<number, { x: number; y: number; m: number; turn: number }>();
  private climbed = new Map<number, { z: number; m: number }>();
  private lookIn = 0;
  private herd: { filter: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode } | null = null;

  update(a: GameAudio, state: SimState, me: Entity, dt: number): void {
    const e = a.e;
    if (!e) return;
    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = STRIDE.look;
      this.look(a, state, me);
    }
    for (const o of this.near) {
      a.dim = soundShare(CONTENT, o.status, 'quiet');
      this.walk(a, state, o, dt);
    }
    a.dim = 1;
    for (const c of this.carts) this.roll(a, c);
    for (const o of this.climbers) this.haul(a, o);
  }

  private look(a: GameAudio, state: SimState, me: Entity): void {
    const all: { o: Entity; d: number }[] = [];
    const carts: { o: Entity; d: number }[] = [];
    this.climbers.length = 0;
    for (const o of thingsNear(state, me.pos.x, me.pos.y, STRIDE.herd.hear)) {
      const cart = o.towedBy !== undefined && !o.dead;
      if (!cart && !o.actor) continue;
      const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y, o.z - me.z);
      if (d > STRIDE.herd.hear) continue;
      if (cart) {
        if (d < STRIDE.wheel.hear) carts.push({ o, d });
        continue;
      }
      if (o.player?.climbing || o.clings !== undefined) {
        if (d < STRIDE.rope.hear) this.climbers.push(o);
      } else if (steps(o) && Math.hypot(o.vel.x, o.vel.y) > 0.3) all.push({ o, d });
    }
    const byD = (x: { d: number }, y: { d: number }): number => x.d - y.d;
    all.sort(byD);
    this.near = all.filter((x) => x.d < STRIDE.far[0] + STRIDE.far[1] * Math.sqrt(thingDef(CONTENT, x.o.def).body.mass)).slice(0, STRIDE.voices).map((x) => x.o);
    this.crowd = all.filter((x) => !this.near.includes(x.o) && thingDef(CONTENT, x.o.def).tread === 'hoof').map((x) => x.o);
    this.carts = carts.sort(byD).slice(0, STRIDE.wheel.carts).map((x) => x.o);
    this.drum(a, me);
    if (this.phase.size > 256) this.phase.clear();
    if (this.heading.size > 256) this.heading.clear();
    if (this.rolled.size > 64) this.rolled.clear();
    if (this.climbed.size > 64) this.climbed.clear();
  }

  /** The hooves too many to tell apart: one low drumming from where the herd is, by how many run and how fast. */
  private drum(a: GameAudio, me: Entity): void {
    const e = a.e;
    if (!e) return;
    const H = STRIDE.herd;
    let sum = 0;
    let x = 0;
    let y = 0;
    for (const o of this.crowd) {
      const dx = o.pos.x - me.pos.x;
      const dy = o.pos.y - me.pos.y;
      const w = (Math.sqrt(thingDef(CONTENT, o.def).body.mass / 100) * Math.hypot(o.vel.x, o.vel.y)) / 6 / (1 + Math.hypot(dx, dy) / 20);
      sum += w;
      x += w * dx;
      y += w * dy;
    }
    if (!this.herd) {
      if (sum === 0) return;
      const pan = e.ctx.createStereoPanner();
      pan.connect(e.sfx);
      this.herd = { ...e.layer('lowpass', H.freq, 0.9, pan), pan };
    }
    const now = e.ctx.currentTime;
    // Uneven, as many feet falling at once are.
    this.herd.gain.gain.setTargetAtTime(Math.min(1, sum / H.full) * H.level * rnd(0.7, 1.15), now, 0.12);
    if (sum > 0) this.herd.pan.pan.setTargetAtTime(0.7 * Math.sin(Math.atan2(y, x) - me.angle), now, 0.2);
  }

  private walk(a: GameAudio, state: SimState, o: Entity, dt: number): void {
    const e = a.e;
    const act = o.actor;
    if (!e || !act || !a.tiles || o.dead) return;
    const def = thingDef(CONTENT, o.def);
    const speed = Math.hypot(o.vel.x, o.vel.y);
    const swim = swims(a.tiles, o);
    if (speed <= 0.3 || (!swim && !act.onGround)) return;
    const falls = swim ? FALLS.two : fallsOf(o, speed);
    const was = this.phase.get(o.id) ?? Math.abs(o.id * 0.37) % 1;
    const now = was + (speed * Math.min(dt, 0.1)) / (CONTENT.art[def.sprite ?? '']?.gait?.stride ?? 1.4);
    this.phase.set(o.id, now);
    const n = fallsIn(falls, was, now);
    const swirl = swim && this.turned(o, dt);
    if (n === 0 && !swirl) return;
    const carried = def.body.mass + wornWeight(CONTENT, o.worn) + (o.rider !== undefined ? 75 : 0);
    const out = a.at(o.pos.x, o.pos.y, STRIDE.far[0] + STRIDE.far[1] * Math.sqrt(carried), o.z, 0.5);
    if (!out) return;
    if (swim) {
      // A tail or limbs stirring the water, heard while it is near the top of it.
      if (a.tiles.waterLevel(o.pos.x, o.pos.y) - o.z - def.body.height > STRIDE.swim.top) return;
      const k = (swirl ? 2 : 1) * Math.min(1.6, Math.sqrt(def.body.mass / 100)) * Math.min(1.5, speed / 3);
      e.burst(out, e.now, jit(0.4, 0.2), STRIDE.swim.level * k, 'bandpass', jit(620, 0.2) / (0.7 + k * 0.3), { q: 0.9, to: jit(260, 0.2), attack: 0.09 });
      return;
    }
    const under = treadOn(state, a.tiles, o.pos.x, o.pos.y, o.z);
    const ground = asGround(under, a.matter, o.pos.x, o.pos.y, o.z);
    const wet = Math.max(a.tiles.wet(o.pos.x, o.pos.y), rainAt(CONTENT.sky, state.weather, o.pos.x, o.pos.y, o.z) * 0.6);
    for (let i = 0; i < Math.min(2, n); i++) {
      const foot: 0 | 1 = a.foot.get(o.id) === 1 ? 0 : 1;
      a.foot.set(o.id, foot);
      step(e, out, e.now + i * 0.04 + rnd(0, 0.012), ground, {
        level: STRIDE.level * (act.crouch ? CONTENT.rules.senses.step.crouch : 1),
        mass: carried, wet, foot, pace: speed / (def.actor?.speed ?? 4), tread: def.tread, ...gaitOf(o),
      });
      clink(e, out, e.now + i * 0.04, o, speed / (def.actor?.speed ?? 4));
    }
  }

  /** A swimmer swinging hard about: the water closes behind it in one big swirl. */
  private turned(o: Entity, dt: number): boolean {
    const a = Math.atan2(o.vel.y, o.vel.x);
    const was = this.heading.get(o.id);
    this.heading.set(o.id, a);
    if (was === undefined || dt <= 0) return false;
    const turn = Math.abs(Math.atan2(Math.sin(a - was), Math.cos(a - was)));
    return turn > 0.5 || (turn / dt > STRIDE.swim.turn && Math.random() < dt * 4);
  }

  /** A cart rolling: the rims biting the ground, jolts on hard paving, goods knocking, and the axle's creak once a turn. */
  private roll(a: GameAudio, c: Entity): void {
    const e = a.e;
    const was = this.rolled.get(c.id);
    if (!e || !a.tiles) return;
    if (!was) {
      this.rolled.set(c.id, { x: c.pos.x, y: c.pos.y, m: 0, turn: rnd(0, 2) });
      return;
    }
    const d = Math.hypot(c.pos.x - was.x, c.pos.y - was.y);
    was.x = c.pos.x;
    was.y = c.pos.y;
    if (d > 3) return;
    was.m += d;
    was.turn += d;
    const W = STRIDE.wheel;
    if (was.m < W.every) return;
    was.m %= W.every;
    const out = a.at(c.pos.x, c.pos.y, W.hear, c.z, 0.7);
    if (!out) return;
    const t = e.now;
    const cls = CONTENT.materials[TILES[groundTile(a.tiles, c.pos.x, c.pos.y)]?.material ?? '']?.sound ?? 'soft';
    const hard = cls === 'stone' || cls === 'wood' || cls === 'ice' || cls === 'metal';
    const load = Math.min(1, (c.stored?.length ?? 0) / 12);
    const L = W.level * (hard ? 1.2 : 0.75);
    e.burst(out, t, jit(0.26, 0.2), L, 'lowpass', jit(hard ? 420 : 230, 0.2) * (1 - load * 0.3), { q: 0.8, attack: 0.05 });
    if (!hard) e.burst(out, t, jit(0.22, 0.2), L * 0.4, 'bandpass', jit(cls === 'snow' ? 1500 : 1100, 0.2), { q: 0.7, attack: 0.06 });
    if (Math.random() < (hard ? 0.7 : 0.25)) strike(e, out, t + rnd(0, 0.12), { cls: 'wood', names: ['wood', c.def], own: c.id, hollow: { wide: 1.2, full: load } }, { strength: hard ? 0.16 : 0.08, mass: 20 + load * 40 });
    if (was.turn >= W.turn) {
      was.turn %= W.turn;
      creak(e, out, t, jit(0.3, 0.2), 0.018 + load * 0.014, jit(80 * (1 + 0.35 * stable(c.id, 1)), 0.1), jit(1 + 0.3 * stable(c.id, 2), 0.1), 1100 * (1 + 0.35 * stable(c.id, 3)));
    }
  }

  /** Hand over hand on a rope or chain: a palm closing on it and the strands creaking under the weight. */
  private haul(a: GameAudio, o: Entity): void {
    const e = a.e;
    if (!e) return;
    const was = this.climbed.get(o.id);
    if (!was) {
      this.climbed.set(o.id, { z: o.z, m: 0 });
      return;
    }
    const d = Math.abs(o.z - was.z);
    was.z = o.z;
    if (d > 2) return;
    was.m += d;
    const R = STRIDE.rope;
    if (was.m < R.every) return;
    was.m %= R.every;
    const out = a.at(o.pos.x, o.pos.y, R.hear, o.z + 1.4, 0.7);
    if (!out) return;
    e.burst(out, e.now, 0.05, R.level, 'bandpass', jit(850, 0.2), { q: 1.2, attack: 0.006 });
    creak(e, out, e.now + 0.05, jit(0.22, 0.25), R.level * 0.7, clamp(jit(95, 0.25), 60, 130), rnd(0.8, 1.2));
  }
}
