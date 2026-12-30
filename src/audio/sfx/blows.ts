// A blow landing on a living body, felt in how it sounds: what struck, where, how much it took; blades sliding off each other; a body falling
import type { DamageKind } from '../../types';
import type { AudioEngine } from '../engine';
import { clamp, jit, rint, rnd } from './vary';

export interface BlowOpts {
  kind?: DamageKind;
  /** 0..1 of its whole life the blow took. */
  share: number;
  mass: number;
  head: boolean;
  killed: boolean;
  /** Armour took the edge of it: no slice, no wet. */
  clad: boolean;
  level: number;
}

/** Weight first, then what the edge, the point or the club did to the flesh; a hard one cracks bone, a last one drops away under itself. */
export function bodyBlow(e: AudioEngine, out: AudioNode, t: number, o: BlowOpts): void {
  const hard = clamp(0.35 + o.share * 1.6 + (o.killed ? 0.3 : 0), 0.35, 1);
  const low = clamp(118 * Math.pow(o.mass / 70, -0.2), 70, 210) * jit(1, 0.08);
  const lv = o.level * (0.55 + hard * 0.6);
  e.tone(out, 'sine', low * 0.62, t, 0.1 + hard * 0.09, lv * 0.95, { from: low * 1.7, glide: 0.028, attack: 0.001 });
  e.burst(out, t, 0.05 + hard * 0.05, lv * 0.9, 'lowpass', low * 6, { q: 0.8, to: low * 2, attack: 0.001 });
  if (!o.clad) {
    if (o.kind === 'cut') {
      e.burst(out, t, jit(0.11, 0.2), lv * 0.75, 'bandpass', jit(4200, 0.15), { q: 0.8, to: 1100, attack: 0.004 });
      e.burst(out, t + 0.035, jit(0.13, 0.2), lv * 0.6, 'bandpass', jit(820, 0.15), { q: 1.6, to: 360, attack: 0.012 });
    } else if (o.kind === 'pierce') {
      e.burst(out, t, 0.028, lv * 0.95, 'bandpass', jit(1750, 0.12), { q: 1.8, attack: 0.001 });
      e.burst(out, t + 0.03, jit(0.12, 0.2), lv * 0.55, 'bandpass', jit(420, 0.15), { q: 2.2, to: 980, attack: 0.03 });
    } else {
      e.burst(out, t, 0.045, lv * 0.85, 'bandpass', jit(780, 0.15), { q: 0.9, to: 320, attack: 0.001 });
    }
  }
  if (o.share > 0.22 || o.killed || (o.head && o.kind === 'blunt')) {
    for (let i = rint(2, 4), tt = t + 0.006; i > 0; i--) {
      e.burst(out, tt, 0.014, lv * rnd(0.55, 1), 'bandpass', rnd(1300, 2700), { q: 4, attack: 0.001 });
      tt += rnd(0.006, 0.02);
    }
  }
  if (o.killed) e.tone(out, 'sine', 38, t + 0.02, 0.38, lv * 0.8, { from: 84, glide: 0.2, attack: 0.004 });
}

/** The same blow from inside: struck in your own body, it is a jolt in the chest and a dull rush in the ears. */
export function feltBlow(e: AudioEngine, out: AudioNode, t: number, share: number): void {
  const hard = clamp(share * 3, 0.2, 1);
  e.tone(out, 'sine', 46, t, 0.16 + hard * 0.16, 0.14 + hard * 0.2, { from: 98, glide: 0.05, attack: 0.002 });
  e.burst(out, t, 0.07, 0.07 + hard * 0.1, 'lowpass', 420, { to: 150, attack: 0.001 });
  if (hard > 0.5) e.burst(out, t + 0.03, 0.4, 0.03 + hard * 0.03, 'bandpass', 520, { q: 0.8, to: 180, attack: 0.06 });
}

/** Two edges grinding down each other's length after they meet. */
export function bladesSlide(e: AudioEngine, out: AudioNode, t: number, level: number): void {
  const dur = jit(0.2, 0.25);
  const f = jit(3100, 0.12);
  e.burst(out, t + 0.015, dur, level, 'bandpass', f, { q: 6, to: f * rnd(1.4, 1.8), attack: 0.02 });
  e.burst(out, t + 0.02, dur * 0.8, level * 0.5, 'bandpass', f * 1.9, { q: 9, to: f * 2.5, attack: 0.03 });
}

/** A body going down: the knees or haunches, then all of it at once. */
export function bodyFalls(e: AudioEngine, out: AudioNode, t: number, mass: number): void {
  const size = clamp(Math.cbrt(mass / 70), 0.3, 2.2);
  const lv = 0.2 * clamp(size, 0.35, 1.7);
  const low = 210 / Math.sqrt(size);
  e.burst(out, t, 0.08, lv * 0.45, 'lowpass', jit(low * 1.5, 0.15), { to: low, attack: 0.003 });
  const down = t + jit(0.2, 0.25) * Math.sqrt(size);
  e.burst(out, down, 0.14 + 0.06 * size, lv, 'lowpass', jit(low, 0.12), { q: 0.9, to: low * 0.4, attack: 0.002 });
  e.tone(out, 'sine', low * 0.24 + 12, down, 0.16, lv * 0.7, { from: low * 0.5, glide: 0.04, attack: 0.002 });
  e.burst(out, down + 0.02, 0.18, lv * 0.35, 'bandpass', jit(900, 0.2), { q: 0.7, to: 400, attack: 0.02 });
}
