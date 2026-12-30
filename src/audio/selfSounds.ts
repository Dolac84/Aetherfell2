// What a body goes through, heard: healing wherever it comes from, waking with a start, a limb grown back; and in your own ears hunger, cold, weariness and the wind of a fall
import type { Entity, SimEvent, SimState } from '../types';
import { CONTENT } from '../content';
import { lyingOf } from '../sim/rest';
import type { AudioEngine } from './engine';
import type { GameAudio } from './gameAudio';
import { jit, rint, rnd, runeMotif } from './sfx';

/** The runes that heal: every healing sings their note, whatever brought it. */
const HEALING = Object.entries(CONTENT.runes).filter(([, r]) => r.essence?.hit?.some((x) => x.type === 'heal')).map(([id]) => id);

/** Need statuses and how they sound from inside; the worse of a pair speaks oftener. Seconds between. */
const NEEDS: Readonly<Record<string, { sound: keyof typeof BODY; every: readonly [number, number] }>> = {
  hungry: { sound: 'stomach', every: [70, 150] },
  starving: { sound: 'stomach', every: [25, 60] },
  tired: { sound: 'yawn', every: [80, 170] },
  exhausted: { sound: 'yawn', every: [30, 70] },
  shivering: { sound: 'shiver', every: [22, 50] },
  freezing: { sound: 'shiver', every: [9, 20] },
};

const BODY = {
  stomach(e: AudioEngine, t: number): void {
    let tt = t;
    for (let i = 0, n = 3 + Math.floor(Math.random() * 3); i < n; i++) {
      const f = rnd(70, 130);
      const d = rnd(0.12, 0.35);
      e.tone(e.sfx, 'sawtooth', f, tt, d, 0.035, { to: f * rnd(0.7, 1.7), tremolo: 0.7, tremoloRate: rnd(14, 26), band: { freq: rnd(220, 420), q: 3 }, attack: 0.04 });
      tt += d * rnd(0.7, 1.2);
    }
  },
  /** A long breath drawn in wide open, held, and let all the way out. */
  yawn(e: AudioEngine, t: number): void {
    e.burst(e.sfx, t, 1.1, 0.045, 'bandpass', 500, { q: 1.4, to: 1100, attack: 0.7, hold: 0.8 });
    e.burst(e.sfx, t + 1.25, 1.5, 0.06, 'bandpass', 900, { q: 1.6, to: 320, attack: 0.15 });
  },
  /** Teeth, and breath shaken as it goes out. */
  shiver(e: AudioEngine, t: number): void {
    const gap = rnd(0.055, 0.075);
    for (let i = 0; i < 10; i++) {
      e.burst(e.sfx, t + i * gap, 0.05, 0.035 * (1 - i * 0.06), 'bandpass', jit(1300, 0.1), { q: 1, attack: 0.012 });
      if (i > 2) e.burst(e.sfx, t + i * gap, 0.008, 0.05, 'bandpass', jit(2700, 0.08), { q: 5, attack: 0.001 });
    }
  },
};

/** The wind of falling, diving and gliding: how fast (m/s) it is first heard and where it is loudest. */
const RUSH = { from: 5, full: 32, level: 0.24, tone: [320, 1700] as const, settle: 0.06, rise: 0.25 };
/** A heal is heard at most this often on one body (s), and this far off (m). */
const HEAL = { gap: 1.2, far: 18 };

/** Flesh closing: warmth breathing out under the healing's note, and small wet stitches in it. */
function mend(e: AudioEngine, out: AudioNode, t: number, level: number): void {
  e.burst(out, t, jit(0.8, 0.2), level, 'bandpass', jit(900, 0.2), { q: 0.6, to: jit(480, 0.2), attack: 0.12, hold: 0.3 });
  for (let i = rint(3, 6); i > 0; i--) e.burst(out, t + rnd(0, 0.5), 0.03, level * rnd(0.3, 0.7), 'bandpass', rnd(1100, 2300), { q: 3, attack: 0.004 });
}

export class SelfSounds {
  private due = new Map<string, number>();
  private healed = new Map<number, number>();
  private rush: ReturnType<AudioEngine['layer']> | null = null;

  onEvent(a: GameAudio, ev: SimEvent, state: SimState, localId: number | null): void {
    const e = a.e;
    if (!e) return;
    if (ev.type === 'healed') {
      const o = state.entities.get(ev.entity);
      // A sleeper mends hour by hour without a sound.
      if (!o || lyingOf(o) || e.now - (this.healed.get(o.id) ?? -HEAL.gap) < HEAL.gap) return;
      const out = o.id === localId ? e.sfx : a.at(o.pos.x, o.pos.y, HEAL.far, o.z, 0.5);
      if (!out) return;
      this.healed.set(o.id, e.now);
      mend(e, out, e.now, 0.05 + 0.05 * Math.min(1, ev.amount / 20));
      runeMotif(e, out, e.now, CONTENT, HEALING, a.keyRoot, 0.012 + 0.018 * Math.min(1, ev.amount / 20));
    } else if (ev.type === 'regrown') {
      const o = state.entities.get(ev.entity);
      const out = o ? a.at(o.pos.x, o.pos.y, 25, o.z) : null;
      if (!out) return;
      // Bone knitting under wet flesh, then the healing's own note.
      for (let i = 0; i < 7; i++) e.burst(out, e.now + i * jit(0.11, 0.3), 0.03, 0.05, 'bandpass', rnd(700, 1600), { q: 4, attack: 0.002 });
      e.burst(out, e.now, 0.9, 0.05, 'lowpass', 500, { q: 1, attack: 0.3, to: 900 });
      mend(e, out, e.now + 0.6, 0.09);
      runeMotif(e, out, e.now + 0.7, CONTENT, HEALING, a.keyRoot, 0.03);
    } else if (ev.type === 'woken') {
      const o = state.entities.get(ev.entity);
      const out = o?.id === localId ? e.sfx : a.at(ev.x, ev.y, 25);
      // Breath caught sharp, bedding thrown off.
      if (!out) return;
      e.burst(out, e.now, 0.22, 0.07, 'bandpass', jit(900, 0.1), { q: 1.6, to: 1900, attack: 0.13, hold: 0.7 });
      e.burst(out, e.now + 0.2, 0.35, 0.05, 'bandpass', jit(1200, 0.2), { q: 0.7, to: 600, attack: 0.05 });
    }
  }

  update(a: GameAudio, me: Entity): void {
    const e = a.e;
    if (!e) return;
    this.fall(e, a, me);
    if (me.dead || me.player?.rest) return;
    for (const [id, need] of Object.entries(NEEDS)) {
      const on = (me.status[id] ?? 0) > 0;
      const due = this.due.get(id);
      if (!on) this.due.delete(id);
      else if (due === undefined) this.due.set(id, e.now + rnd(0.3, 1.5));
      else if (e.now >= due) {
        this.due.set(id, e.now + rnd(need.every[0], need.every[1]));
        BODY[need.sound](e, e.now);
      }
    }
  }

  private fall(e: AudioEngine, a: GameAudio, me: Entity): void {
    this.rush ??= e.layer('bandpass', RUSH.tone[0], 0.6, e.amb, true);
    const wet = me.z < (a.tiles?.waterLevel(me.pos.x, me.pos.y) ?? -Infinity);
    const aloft = !me.dead && !wet && !me.actor?.onGround && !me.player?.climbing && (me.player?.station ?? null) === null && (me.player?.gliding || me.vz < 0);
    // The ship underfoot or a horse carries its rider: only your own way through the air counts.
    const v = aloft ? Math.hypot(me.vel.x, me.vel.y, me.vz) : 0;
    const k = Math.max(0, Math.min(1, (v - RUSH.from) / (RUSH.full - RUSH.from)));
    const ease = k > 0 ? RUSH.rise : RUSH.settle;
    this.rush.gain.gain.setTargetAtTime(k ** 1.4 * RUSH.level, e.now, ease);
    this.rush.filter.frequency.setTargetAtTime(RUSH.tone[0] + (RUSH.tone[1] - RUSH.tone[0]) * k, e.now, ease);
  }
}

