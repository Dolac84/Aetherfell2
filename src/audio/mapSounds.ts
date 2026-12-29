// The maps your runebook makes, heard by you alone. The full one: blocks hissing out through the pages, clacking down round you till the land seats with a thud, and all of it sucked back. The small one: land heaving up off the page, wind over it while it hangs there, the rune ring ticking round as you turn, and all of it poured back
import type { AudioEngine } from './engine';
import type { GameAudio } from './gameAudio';
import { BOOK_MAP_HOLD as H, CONTENT } from '../content';
import type { MapPour } from '../types';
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

/** Clacks of stone for the whole of the land, and leaves flicked by as much streaming past them; no more than `most` of either at once. */
const GRAINS = { land: 46, leaves: 34, most: 3 };

/** The full map streaming out of the book and back into it. */
export class PourSounds {
  private on = false;
  private back = false;
  private built = false;
  private land = 0;
  private leaves = 0;

  follow(a: GameAudio, p: MapPour | null, dt: number): void {
    const e = a.e;
    if (!e) return;
    const t = e.now;
    const D = CONTENT.miniMap;
    if (!p) {
      this.on = this.built = false;
      this.land = this.leaves = 0;
      return;
    }
    let spot: AudioNode | null = null;
    const there = (): AudioNode => (spot ??= a.at(p.x, p.y, 20, p.z) ?? e.sfx);
    if (!this.on && p.on) p.back ? this.sucks(e, there(), t, D.close.wait, D.close.seconds) : this.bursts(e, there(), t + D.stream.delay * 0.7, D.stream.fly + D.open.seconds);
    else if (p.on && p.back !== this.back) p.back ? this.sucks(e, there(), t, D.close.wait, D.close.seconds * 0.7) : this.bursts(e, there(), t, D.stream.fly + D.open.seconds * 0.7);
    this.on = p.on;
    this.back = p.back;
    // Blocks landing, lower as the ring they fall on widens; lifting off they click free, higher and higher.
    const out = Math.min(1, p.front / D.radius);
    this.land = Math.min(GRAINS.most, this.land + Math.abs(p.rate) * dt * GRAINS.land);
    for (; this.land >= 1; this.land--) {
      const at = t + rnd(0, 0.03);
      const pitch = p.back ? 1500 - out * 700 : 1150 - out * 480;
      const to = there();
      e.burst(to, at, rnd(0.025, 0.05), rnd(0.065, 0.13) * (p.back ? 0.6 : 1), 'bandpass', jit(pitch, 0.22), { q: 2.6, attack: 0.0015 });
      if (!p.back) e.burst(to, at, 0.07, 0.085, 'lowpass', jit(260, 0.15), { attack: 0.002 });
    }
    // The pages flicking as it goes through them.
    this.leaves = Math.min(GRAINS.most, this.leaves + p.flow * dt * GRAINS.leaves);
    for (; this.leaves >= 1; this.leaves--) e.burst(e.sfx, t + rnd(0, 0.03), rnd(0.02, 0.045), rnd(0.03, 0.06), 'bandpass', rnd(2100, 4600), { q: 1.6, attack: 0.004 });
    if (p.built && !this.built) this.seats(e, there(), t);
    this.built = p.built;
  }

  /** Air and grit driven out of the pages, over a rumble that swells with the land. */
  private bursts(e: AudioEngine, out: AudioNode, t: number, secs: number): void {
    e.burst(e.sfx, t, 0.3, 0.11, 'bandpass', jit(420, 0.1), { q: 1, to: 1500, attack: 0.03 });
    e.tone(e.sfx, 'sine', 118, t, 0.26, 0.08, { to: 52, attack: 0.004 });
    e.burst(e.sfx, t + 0.05, secs * 0.85, 0.055, 'bandpass', jit(1900, 0.1), { q: 0.8, to: 900, attack: 0.25 });
    e.burst(out, t, secs, 0.16, 'lowpass', jit(120, 0.1), { q: 1.1, to: 240, attack: secs * 0.6 });
    e.tone(out, 'sine', jit(41, 0.04), t, secs, 0.075, { to: 62, attack: secs * 0.7 });
  }

  /** The last blocks stand: the whole of it settles, and the runes under it breathe out. */
  private seats(e: AudioEngine, out: AudioNode, t: number): void {
    e.tone(out, 'sine', 48, t, 0.34, 0.2, { from: 96, glide: 0.05, attack: 0.003 });
    e.burst(out, t, 0.2, 0.22, 'lowpass', jit(230, 0.1), { attack: 0.003 });
    e.burst(out, t + 0.012, 0.06, 0.1, 'bandpass', jit(980, 0.1), { q: 1.5, attack: 0.002 });
    e.burst(out, t + 0.04, 0.9, 0.05, 'bandpass', jit(520, 0.1), { q: 1.6, to: 1300, attack: 0.18 });
  }

  /** Torn loose, then drawn in with a breath that climbs until the covers cut it off. */
  private sucks(e: AudioEngine, out: AudioNode, t: number, wait: number, secs: number): void {
    const at = t + wait;
    e.burst(out, at, 0.12, 0.16, 'lowpass', jit(340, 0.1), { attack: 0.004 });
    e.burst(out, at, secs * 0.8, 0.13, 'lowpass', 260, { q: 1.1, to: 110, attack: 0.08 });
    e.burst(e.sfx, at, secs * 0.95, 0.1, 'bandpass', jit(320, 0.08), { q: 1.4, to: 2300, attack: secs * 0.75 });
    e.tone(e.sfx, 'sine', 46, at, secs * 0.95, 0.065, { to: 120, attack: secs * 0.7 });
  }
}
