// The map in your open runebook, heard by you alone: land heaving up off the page, wind over it while it hangs there, the rune ring ticking round as you turn, and all of it poured back
import type { AudioEngine } from './engine';
import type { GameAudio } from './gameAudio';
import { BOOK_MAP_HOLD as H } from '../content';
import { jit, rnd } from './sfx';

/** A tick every this much turned (rad), no closer together than `gap` s; the wind's breath and how long each lasts (s). */
const RING = { every: 0.13, gap: 0.045 };
const WIND = { every: 1.1, lasts: 2 };

function heaves(e: AudioEngine, out: AudioNode, t: number): void {
  const at = t + H.open.after;
  e.burst(out, at, 0.62, 0.21, 'lowpass', jit(150, 0.1), { q: 1.2, to: 330, attack: 0.2 });
  e.tone(out, 'sine', jit(48, 0.05), at, 0.6, 0.075, { to: 84, attack: 0.18 });
  e.burst(out, at, 0.55, 0.07, 'bandpass', jit(520, 0.1), { q: 1.4, to: 2100, attack: 0.3 });
  // Blocks grinding up past each other, quicker and higher toward the rim.
  let x = at + 0.03;
  for (let i = 0; i < 16; i++) {
    e.burst(out, x, rnd(0.02, 0.05), rnd(0.06, 0.12), 'bandpass', rnd(500, 900) + i * 90, { q: 2.4, attack: 0.002 });
    x += 0.05 - i * 0.0017 + rnd(0, 0.008);
  }
  const seat = at + H.open.rise * 0.86;
  e.burst(out, seat, 0.13, 0.2, 'lowpass', jit(260, 0.1), { attack: 0.003 });
  e.burst(out, seat + 0.015, 0.05, 0.1, 'bandpass', jit(1250, 0.1), { q: 1.6, attack: 0.002 });
}

function pours(e: AudioEngine, out: AudioNode, t: number): void {
  e.burst(out, t, H.open.fold + 0.05, 0.2, 'bandpass', jit(1500, 0.1), { q: 1.2, to: 260, attack: 0.05 });
  e.tone(out, 'sine', 96, t, H.open.fold + 0.05, 0.09, { to: 44, attack: 0.02 });
  for (let i = 0; i < 9; i++) e.burst(out, t + i * 0.014, rnd(0.015, 0.035), rnd(0.05, 0.1), 'bandpass', 1900 - i * 150 + rnd(-90, 90), { q: 2, attack: 0.002 });
}

export class MapSounds {
  private up = false;
  private look = { yaw: 0, pitch: 0 };
  private turned = 0;
  private free = 0;
  private wind = 0;

  follow(a: GameAudio, up: boolean, yaw: number, pitch: number): void {
    const e = a.e;
    if (!e) return;
    const t = e.now;
    const by = Math.abs(yaw - this.look.yaw) + Math.abs(pitch - this.look.pitch) * 0.6;
    this.look = { yaw, pitch };
    if (up !== this.up) {
      this.up = up;
      if (up) heaves(e, e.sfx, t);
      else pours(e, e.sfx, t);
      this.turned = 0;
      this.wind = t + H.open.rise;
    }
    if (!up) return;
    this.turned += by;
    if (this.turned >= RING.every && t >= this.free) {
      const hard = Math.min(1, by * 9);
      e.burst(e.sfx, t, 0.022, 0.07 + 0.05 * hard, 'bandpass', jit(1650, 0.08), { q: 3.2, attack: 0.001 });
      e.burst(e.sfx, t, 0.05, 0.06, 'lowpass', jit(420, 0.1), { attack: 0.002 });
      this.turned %= RING.every;
      this.free = t + RING.gap;
    }
    if (t >= this.wind) {
      e.burst(e.sfx, t, WIND.lasts, 0.032, 'bandpass', jit(430, 0.25), { q: 1.1, to: jit(620, 0.25), attack: WIND.lasts * 0.45 });
      this.wind = t + WIND.every;
    }
  }
}
