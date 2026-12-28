// The runebook heard: thrust open with a crack of leather and a riffle of leaves, clapped shut with the weight of the runes rushing home
import { RUNE_SHOW } from '../content/runeShow';
import type { AudioEngine } from './engine';
import { jit, rnd } from './sfx';

/** Opened: air pushed aside, the clasp, the cover landing, leaves riffling, and light swelling out of the pages. */
export function bookOpens(e: AudioEngine, out: AudioNode, t: number, level: number): void {
  e.burst(out, t, 0.2, level * 0.9, 'bandpass', jit(380, 0.1), { q: 1.1, to: 1100, attack: 0.05 });
  e.burst(out, t + 0.02, 0.016, level * 1.1, 'bandpass', jit(3400, 0.1), { q: 3 });
  const land = t + 0.12;
  e.burst(out, land, 0.1, level * 1.5, 'lowpass', jit(420, 0.12), { attack: 0.003 });
  e.burst(out, land, 0.035, level * 0.9, 'bandpass', jit(1300, 0.15), { q: 1.4 });
  // Leaves fall quicker and quicker, then settle.
  let at = t + 0.09;
  for (let i = 0; i < 9; i++) {
    e.burst(out, at, rnd(0.02, 0.035), level * rnd(0.35, 0.6), 'bandpass', rnd(2400, 5200), { q: 1.8, attack: 0.004 });
    at += 0.028 - i * 0.0014 + rnd(0, 0.006);
  }
  e.burst(out, t + 0.06, 0.5, level * 0.5, 'bandpass', jit(900, 0.08), { q: 2.2, to: 3600, attack: 0.2 });
}

/** Shut on `runes` drawn: they rush in, each landing with a pat, and the covers clap together on the last. */
export function bookShuts(e: AudioEngine, out: AudioNode, t: number, runes: number, level: number): void {
  const S = RUNE_SHOW.shut;
  const clap = t + S.gather + S.slam * 0.5;
  const heavy = 1 + Math.min(0.5, runes * 0.08);
  e.burst(out, t, S.gather + 0.03, level * 0.45, 'bandpass', 400, { q: 1.6, to: jit(1900, 0.1), attack: S.gather * 0.85 });
  const n = Math.min(8, runes);
  for (let i = 0; i < n; i++) e.burst(out, t + S.gather - (n - 1 - i) * Math.min(S.step, (S.gather * 0.5) / n), 0.03, level * 0.6, 'bandpass', 500 + i * 90, { q: 2 });
  e.tone(out, 'sine', 62, clap, 0.2, level * 1.5 * heavy, { from: 130, glide: 0.05, attack: 0.002 });
  e.burst(out, clap, 0.14, level * 2.4 * heavy, 'lowpass', jit(300, 0.1), { attack: 0.002 });
  e.burst(out, clap, 0.04, level * 2, 'bandpass', jit(850, 0.12), { q: 1.1, attack: 0.001 });
  e.burst(out, clap + 0.01, 0.16, level * 0.2, 'highpass', jit(2400, 0.1), { attack: 0.01 });
  e.burst(out, clap + 0.055, 0.014, level * 0.8, 'bandpass', jit(3600, 0.1), { q: 3 });
}
