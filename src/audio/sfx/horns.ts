// Horns: a ship's, and the rough ox horn of a war band with the calls it blows
import type { HornCall } from '../../types';
import type { AudioEngine } from '../engine';
import { jit, rnd, stable } from './vary';

/** A horn blast: a reedy tone with its fifth, swelling in and breathing out. */
export function horn(e: AudioEngine, out: AudioNode, t: number, f: number, dur: number, level: number, body: number): void {
  // The breath that drives it, blown past the lips from first to last.
  e.burst(out, t, dur * 1.05, level * 0.7, 'bandpass', body * 1.6, { q: 0.7, to: body, attack: 0.09, hold: 0.7 });
  e.tone(out, 'sawtooth', f, t, dur, level, { from: f * 0.86, glide: 0.15, attack: 0.12, hold: 0.7, vibrato: 0.01, vibratoRate: 5, band: { freq: body, q: 1.2 } });
  e.tone(out, 'square', f * 1.5, t + 0.05, dur * 0.9, level * 0.3, { attack: 0.2, hold: 0.6, band: { freq: body * 1.4, q: 1.5 } });
}

/** Each call by its shape, known without seeing who blows: [at (s), how long, the note against the horn's own]. */
const CALLS: Readonly<Record<HornCall, readonly (readonly [number, number, number])[]>> = {
  charge: [[0, 0.3, 1], [0.36, 1.45, 1.5]],
  away: [[0, 0.42, 1.5], [0.5, 0.42, 1.26], [1, 0.85, 1]],
  gather: [[0, 1.9, 1.12]],
};

/** An ox horn blown hard: lips buzzing against bone, the note scooped up from under and splitting at its loudest. `own`: whose horn it is. */
export function warHorn(e: AudioEngine, out: AudioNode, t: number, says: HornCall, own: number, level: number): void {
  const low = 148 * (1 + 0.09 * stable(own, 21));
  const body = 560 * (1 + 0.12 * stable(own, 22));
  for (const [at, dur, note] of CALLS[says]) {
    const f = low * note * jit(1, 0.012);
    const from = t + at + rnd(0, 0.02);
    e.burst(out, from, 0.05, level * 0.8, 'bandpass', body * 1.3, { q: 1.2, attack: 0.012 });
    e.tone(out, 'sawtooth', f, from, dur, level, { from: f * 0.78, glide: 0.11, attack: 0.05, hold: 0.75, vibrato: 0.012, vibratoRate: rnd(4.5, 6), tremolo: 0.3, tremoloRate: rnd(27, 36), band: { freq: body, q: 0.9, to: body * 1.25 } });
    e.tone(out, 'sawtooth', f * 2.006, from + 0.04, dur * 0.94, level * 0.5, { from: f * 1.6, glide: 0.12, attack: 0.1, hold: 0.7, band: { freq: body * 2.1, q: 1.4 } });
    e.burst(out, from, dur, level * 0.45, 'bandpass', body * 1.7, { q: 0.8, to: body * 1.2, attack: 0.06, hold: 0.7 });
  }
}
