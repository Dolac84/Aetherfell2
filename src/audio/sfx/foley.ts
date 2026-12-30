// Small sounds of bodies and what they handle: chewing, swallowing, cloth, worn metal, leather, water flung, stems plucked, a lock that will not give, things whirring past
import type { AudioEngine } from '../engine';
import { strike } from './materials';
import { clamp, jit, rint, rnd } from './vary';

/** One bite worked between the teeth: a crunch, then the wet close of the mouth. */
export function chew(e: AudioEngine, out: AudioNode, t: number, level: number): void {
  for (let i = rint(2, 4); i > 0; i--) e.burst(out, t + rnd(0, 0.09), rnd(0.012, 0.03), level * rnd(0.5, 1), 'bandpass', rnd(900, 2400), { q: 1.6, attack: 0.002 });
  e.burst(out, t + jit(0.16, 0.2), 0.07, level * 0.6, 'bandpass', jit(520, 0.2), { q: 1.8, to: 300, attack: 0.012 });
}

/** One swallow: a low wet knock in the throat, `full` 0..1 of the flask still left. */
export function gulp(e: AudioEngine, out: AudioNode, t: number, level: number, full = 0.5): void {
  const f = jit(190 - full * 50, 0.1);
  e.burst(out, t, jit(0.13, 0.2), level, 'lowpass', f * 2.4, { q: 4, to: f * 3.8, attack: 0.02 });
  e.tone(out, 'sine', f, t, 0.1, level * 0.7, { to: f * 1.9, attack: 0.008 });
}

/** Clothes and gear shifting on a body: a breath or two of cloth, slower and darker the more there is of it. */
export function rustle(e: AudioEngine, out: AudioNode, t: number, level: number, dur = 0.25): void {
  for (const [at, k] of [[0, 1], [dur * rnd(0.45, 0.7), rnd(0.4, 0.7)]] as const) {
    e.burst(out, t + at, jit(dur, 0.2), level * k, 'bandpass', rnd(900, 1500), { q: 0.7, to: rnd(500, 900), attack: dur * 0.3 });
    e.burst(out, t + at + 0.02, jit(dur * 0.6, 0.2), level * k * 0.3, 'highpass', rnd(2600, 3800), { q: 0.6, attack: dur * 0.2 });
  }
}

/** Standing grass cut by an edge: a dry hiss that falls as the blade goes through, a scatter of snapping stems, then the cut lengths landing. `dry` 0 green to 1 straw. */
export function scythe(e: AudioEngine, out: AudioNode, t: number, level: number, dry: number): void {
  const top = 3600 + dry * 1800;
  e.burst(out, t, jit(0.16, 0.2), level, 'bandpass', jit(top, 0.12), { q: 0.8, to: top * 0.45, attack: 0.02 });
  for (let i = rint(4, 7); i > 0; i--) e.burst(out, t + rnd(0.01, 0.12), 0.012, level * rnd(0.4, 0.9), 'bandpass', rnd(1500, 3000) * (1 + dry * 0.5), { q: 2.5, attack: 0.001 });
  e.burst(out, t + 0.18, jit(0.3, 0.25), level * 0.28, 'highpass', jit(3000, 0.2), { q: 0.5, attack: 0.1 });
}

/** Legs going through standing grass: blades dragging over them and springing back behind. */
export function brush(e: AudioEngine, out: AudioNode, t: number, level: number, dry: number): void {
  const f = 2400 + dry * 1400;
  e.burst(out, t, jit(0.22, 0.25), level, 'bandpass', jit(f, 0.15), { q: 0.6, to: jit(f * 1.4, 0.1), attack: 0.08 });
  e.burst(out, t + jit(0.14, 0.3), jit(0.16, 0.25), level * 0.5, 'highpass', jit(f * 1.5, 0.15), { q: 0.6, attack: 0.05 });
}

/** Worn metal shifting: plates and rings tapping one another, more of them the heavier the harness (kg). */
export function jingle(e: AudioEngine, out: AudioNode, t: number, kg: number, level: number): void {
  const big = clamp(kg / 10, 0.15, 1);
  for (let i = rint(1, 2 + Math.round(big * 2)); i > 0; i--) {
    const at = t + rnd(0, 0.09);
    const f = rnd(1500, 3200) * (1.25 - big * 0.4);
    const lv = level * (0.5 + big * 0.5) * rnd(0.5, 1);
    e.burst(out, at, 0.012, lv, 'bandpass', f * 1.4, { q: 2, attack: 0.001 });
    for (const m of [1, 2.76]) e.tone(out, 'sine', f * m, at, rnd(0.04, 0.09) / m, (lv * 0.22) / m, { attack: 0.001 });
  }
}

/** Leather taking a weight (a saddle, a harness, a grip): short dry squeaks. */
export function leather(e: AudioEngine, out: AudioNode, t: number, level: number): void {
  for (let i = 0, n = rint(1, 3), tt = t; i < n; i++) {
    const f = rnd(140, 230);
    e.tone(out, 'sawtooth', f, tt, rnd(0.06, 0.14), level, { to: f * rnd(0.8, 1.35), tremolo: 0.6, tremoloRate: rnd(28, 45), attack: 0.02, band: { freq: rnd(700, 1100), q: 3 } });
    tt += rnd(0.08, 0.18);
  }
}

/** A bucketful flung: the slosh against its side, the sheet of water leaving, then its drops pattering down. */
export function gush(e: AudioEngine, out: AudioNode, t: number, level: number): void {
  e.burst(out, t, 0.2, level * 0.7, 'lowpass', 480, { q: 1.2, to: 900, attack: 0.05 });
  e.burst(out, t + 0.08, 0.45, level, 'bandpass', jit(1300, 0.15), { q: 0.7, to: 600, attack: 0.06 });
  e.burst(out, t + 0.45, 0.35, level * 0.9, 'bandpass', jit(1700, 0.15), { q: 0.6, to: 700, attack: 0.02 });
  for (let i = rint(8, 13); i > 0; i--) {
    const at = t + 0.45 + rnd(0, 0.55);
    e.burst(out, at, 0.02, level * rnd(0.2, 0.5), 'bandpass', rnd(1400, 3600), { q: 2, attack: 0.001 });
    if (i % 3 === 0) e.tone(out, 'sine', rnd(700, 1300), at, 0.05, level * 0.18, { to: rnd(1500, 2300) });
  }
}

/** A plant gives: leaves brushed aside, the stem (or, on a woody one, a twig) snapping, leaves springing back. */
export function pluck(e: AudioEngine, out: AudioNode, t: number, level: number, woody: boolean): void {
  e.burst(out, t, 0.16, level * 0.7, 'highpass', jit(2400, 0.2), { q: 0.6, attack: 0.05 });
  const at = t + jit(0.14, 0.2);
  e.burst(out, at, woody ? 0.03 : 0.05, level * 1.5, 'bandpass', jit(woody ? 1500 : 800, 0.2), { q: 2.5, attack: 0.001 });
  if (woody) e.burst(out, at + 0.02, 0.02, level, 'bandpass', jit(2600, 0.2), { q: 3, attack: 0.001 });
  e.burst(out, at + 0.04, 0.22, level * 0.6, 'bandpass', jit(3000, 0.2), { q: 0.7, to: 1800, attack: 0.04 });
}

/** A latch tried and holding: the handle down, the bolt knocking in its keep, the wood behind it answering. */
export function heldFast(e: AudioEngine, out: AudioNode, t: number): void {
  let tt = t;
  for (let i = 0, n = rint(2, 3); i < n; i++) {
    strike(e, out, tt, 'metal', { strength: 0.12, mass: 0.8, weapon: 'pierce' });
    strike(e, out, tt + 0.03, 'wood', { strength: 0.3, mass: 35 });
    tt += jit(0.15, 0.25);
  }
}

/** Air parted by something going by at `speed` m/s: a shaft hisses, a stone hums, a barrel tumbles; short enough to be strung along its way. */
export function whir(e: AudioEngine, out: AudioNode, t: number, mass: number, speed: number, level: number): void {
  const f = clamp(1500 / Math.pow(Math.max(0.05, mass), 0.3), 220, 3600) * clamp(Math.sqrt(speed / 20), 0.6, 1.6);
  const lv = level * clamp(speed / 25, 0.25, 1.4);
  e.burst(out, t, 0.24, lv, 'bandpass', jit(f, 0.06), { q: mass < 1 ? 3 : 1.4, attack: 0.09 });
  if (mass > 4) e.burst(out, t, 0.12, lv * 0.8, 'lowpass', jit(260, 0.15), { attack: 0.04 });
}
