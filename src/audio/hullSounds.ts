// A boat's sounds: water rushing along her sides as she gathers way, lapping when she lies still, oars dipping and working in their tholes, timbers groaning and her bow slamming in a swell, a leak gurgling in, and a fishing line at its work
import type { Entity, SimEvent, SimState } from '../types';
import { TICK_RATE } from '../types';
import { CONTENT, thingDef } from '../content';
import { creak } from './craftSounds';
import type { AudioEngine } from './engine';
import type { GameAudio } from './gameAudio';
import { jit, rnd, strike } from './sfx';
import { shipsAbout } from '../nearby';

/** All numbers live here. Speeds are m/s; `full` is the speed where the rush along the hull is at its loudest. */
const HULL = {
  hear: 70,
  full: 6,
  wash: { freq: 420, perSpeed: 130, level: 0.11, from: 0.4 },
  lap: { every: [0.7, 2.6] as const, level: 0.07 },
  groan: { every: [3, 9] as const, swell: 0.7 },
  slam: { from: 0.7, level: 0.2 },
  oar: { rate: 7 / 8, level: 0.09, hear: 80 },
  leak: { every: 0.35, level: 0.07 },
  line: 26,
  sink: { every: 0.09, level: 0.1, lasts: 16, crack: [0.9, 2.4] as const },
};

export class HullSounds {
  private wash: { filter: BiquadFilterNode; gain: GainNode } | null = null;
  private lapIn = 1;
  private groanIn = 4;
  private leakIn = 0;
  private crackIn = 0;
  private sample = 0;
  private hull: Entity | null = null;
  private near = 0;
  private rowers: Entity[] = [];
  private strokes = new Map<number, number>();
  private fell = 0;
  private flood = new Map<number, number>();

  update(a: GameAudio, state: SimState, me: Entity, dt: number): void {
    const e = a.e;
    if (!e) return;
    this.wash ??= e.layer('lowpass', HULL.wash.freq, 0.7, e.sfx, true);
    this.sample -= dt;
    if (this.sample <= 0) {
      this.sample = 0.2;
      this.look(state, me);
    }
    const c = this.hull?.craft;
    const speed = c ? Math.hypot(c.vel.x, c.vel.y) : 0;
    const go = Math.min(1, Math.max(0, speed - HULL.wash.from) / HULL.full);
    const now = e.ctx.currentTime;
    this.wash.gain.gain.setTargetAtTime(this.near * HULL.wash.level * go, now, 0.35);
    this.wash.filter.frequency.setTargetAtTime(HULL.wash.freq + speed * HULL.wash.perSpeed, now, 0.4);
    this.row(a, dt);
    if (!this.hull || !c) return;
    const out = me.aboard === this.hull.id ? e.sfx : a.at(this.hull.pos.x, this.hull.pos.y, HULL.hear, this.hull.z);
    if (!out) return;
    if ((c.flood ?? 0) >= 1) {
      this.goDown(e, out, (c.sunk ?? Infinity) / TICK_RATE, dt);
      return;
    }
    const heave = Math.min(1, Math.abs(c.vz) / 1.5);
    // Water slapping under her: slow and soft at a berth, quicker and harder as she rides a sea.
    this.lapIn -= dt * (1 + heave * 2 + go);
    if (this.lapIn <= 0) {
      this.lapIn = rnd(HULL.lap.every[0], HULL.lap.every[1]);
      e.burst(out, e.now, rnd(0.12, 0.3), HULL.lap.level * rnd(0.4, 1) * (0.6 + heave), 'bandpass', rnd(500, 900), { q: 1.4, attack: 0.03, to: rnd(220, 380) });
      if (Math.random() < 0.5) e.tone(out, 'sine', rnd(260, 420), e.now + 0.06, 0.09, HULL.lap.level * 0.35, { to: rnd(480, 760) });
    }
    this.groanIn -= dt * (1 + heave * 3);
    if (this.groanIn <= 0) {
      this.groanIn = rnd(HULL.groan.every[0], HULL.groan.every[1]);
      creak(e, out, e.now);
    }
    // Falling off the back of a wave, her bow comes down on the next.
    this.fell = Math.min(this.fell, c.vz);
    if (c.vz >= -0.05) {
      if (this.fell < -HULL.slam.from) {
        const k = Math.min(1, -this.fell / 2.5) * HULL.slam.level;
        e.burst(out, e.now, 0.35, k, 'lowpass', 190, { q: 1.5, to: 70 });
        e.burst(out, e.now + 0.05, rnd(0.5, 0.9), k * 0.5, 'highpass', 1500, { attack: 0.06 });
      }
      this.fell = 0;
    }
    // Water finding its way in.
    const wet = c.flood ?? 0;
    this.leakIn -= dt;
    if (this.leakIn <= 0) {
      this.leakIn = jit(HULL.leak.every, 0.3);
      const was = this.flood.get(this.hull.id) ?? wet;
      this.flood.set(this.hull.id, wet);
      if (wet > was) e.tone(out, 'sine', rnd(150, 260), e.now, rnd(0.08, 0.16), HULL.leak.level, { to: rnd(340, 620) });
    }
  }

  /** Going under: her timbers crack and groan, and the air she gives up comes up in gulps, deeper and rarer the longer she has been going. */
  private goDown(e: AudioEngine, out: AudioNode, since: number, dt: number): void {
    const S = HULL.sink;
    if (since > S.lasts) return;
    const left = 1 - since / S.lasts;
    this.crackIn -= dt;
    if (this.crackIn <= 0) {
      this.crackIn = rnd(S.crack[0], S.crack[1]) / (0.4 + left);
      creak(e, out, e.now);
      if (Math.random() < left) strike(e, out, e.now + rnd(0.1, 0.4), 'wood', { strength: 0.5 * left, mass: 40 });
    }
    this.leakIn -= dt * (0.25 + left);
    if (this.leakIn > 0) return;
    this.leakIn = jit(S.every, 0.7);
    const low = rnd(70, 150) + 90 * left * Math.random();
    e.tone(out, 'sine', low, e.now, rnd(0.09, 0.22), S.level * left, { to: low * rnd(1.8, 2.8) });
    if (Math.random() < 0.3) e.burst(out, e.now, rnd(0.3, 0.7), S.level * left, 'lowpass', jit(420, 0.3), { q: 0.8, attack: 0.08, to: 160 });
  }

  /** What oars there are, and the nearest hull afloat: loud aboard, fading with distance. */
  private look(state: SimState, me: Entity): void {
    this.near = 0;
    this.hull = null;
    this.rowers.length = 0;
    for (const h of shipsAbout(state, me.pos.x, me.pos.y)) {
      if (h.control && thingDef(CONTENT, h.def).station?.strokes) this.rowers.push(h);
      if (!h.craft || h.dead || !thingDef(CONTENT, h.def).craft?.float) continue;
      const n = me.aboard === h.id ? 1 : 0.8 * Math.max(0, 1 - Math.hypot(h.pos.x - me.pos.x, h.pos.y - me.pos.y, h.z - me.z) / HULL.hear);
      if (n > this.near) [this.near, this.hull] = [n, h];
    }
  }

  /** Oars being pulled: each stroke a knock in the thole, a dip, and drops off the blade as it swings back. */
  private row(a: GameAudio, dt: number): void {
    const e = a.e;
    if (!e) return;
    for (const s of this.rowers) {
      if (!s.control || Math.abs(s.control.v) < 0.1) continue;
      const was = this.strokes.get(s.id) ?? 0;
      const is = was + Math.abs(s.control.v) * HULL.oar.rate * dt;
      this.strokes.set(s.id, is % 1000);
      if (Math.floor(is) === Math.floor(was)) continue;
      const out = a.at(s.pos.x, s.pos.y, HULL.oar.hear, s.z);
      if (!out) continue;
      const L = HULL.oar.level;
      strike(e, out, e.now, 'wood', { strength: 0.18, mass: 3 });
      e.burst(out, e.now + 0.08, 0.28, L, 'bandpass', jit(700, 0.15), { q: 1, attack: 0.03, to: 280 });
      e.burst(out, e.now + 0.3, 0.3, L * 0.45, 'lowpass', jit(500, 0.15), { attack: 0.1 });
      for (let i = 0; i < 4; i++) e.tone(out, 'sine', rnd(900, 1600), e.now + 0.62 + i * rnd(0.05, 0.11), 0.04, L * 0.18, { to: rnd(1700, 2400) });
    }
  }

  onEvent(a: GameAudio, ev: SimEvent): void {
    const e = a.e;
    if (!e) return;
    const t = e.now;
    if (ev.type === 'latch') {
      const out = a.at(ev.x, ev.y, 18, ev.z);
      if (!out) return;
      e.tone(out, 'square', jit(620, 0.1), t, 0.03, 0.03, { band: { freq: 1800, q: 2 } });
      e.burst(out, t + 0.05, 0.05, 0.06, 'bandpass', jit(2400, 0.1), { q: 4 });
      return;
    }
    if (ev.type !== 'line') return;
    const out = a.at(ev.x, ev.y, HULL.line, ev.z);
    if (out) line(e, out, t, ev.what);
  }
}

/** A rod and line: the whip of a cast, a plop as the float goes under, the line singing tight, a snap when it parts. */
function line(e: AudioEngine, out: AudioNode, t: number, what: Extract<SimEvent, { type: 'line' }>['what']): void {
  switch (what) {
    case 'cast':
      e.burst(out, t, 0.22, 0.09, 'bandpass', 900, { q: 2.5, attack: 0.08, to: 2600 });
      for (let i = 0; i < 6; i++) e.burst(out, t + 0.18 + i * 0.06, 0.02, 0.03, 'bandpass', jit(3000, 0.1), { q: 6 });
      break;
    case 'bite':
      e.tone(out, 'sine', 300, t, 0.12, 0.14, { to: 900 });
      e.burst(out, t, 0.12, 0.08, 'bandpass', 1100, { q: 1, to: 500 });
      break;
    case 'strike':
      e.burst(out, t, 0.1, 0.12, 'bandpass', 1800, { q: 2, to: 700 });
      e.tone(out, 'triangle', 340, t, 0.35, 0.06, { to: 470, vibrato: 0.02, vibratoRate: 14 });
      break;
    case 'creak':
      e.tone(out, 'sawtooth', rnd(520, 640), t, rnd(0.25, 0.45), 0.035, { to: rnd(700, 860), tremolo: 0.6, tremoloRate: rnd(24, 36), band: { freq: 1500, q: 5 } });
      break;
    case 'part':
      e.burst(out, t, 0.05, 0.28, 'highpass', 1800);
      e.tone(out, 'triangle', 900, t, 0.3, 0.09, { to: 160 });
      break;
    case 'loose':
      e.tone(out, 'triangle', 420, t, 0.25, 0.06, { to: 190 });
      break;
    case 'land':
      e.burst(out, t, 0.35, 0.16, 'bandpass', 900, { q: 0.8, to: 320 });
      for (let i = 0; i < 5; i++) strike(e, out, t + 0.25 + i * rnd(0.09, 0.16), 'flesh', { strength: 0.3 - i * 0.04, mass: 2 });
      break;
  }
}
