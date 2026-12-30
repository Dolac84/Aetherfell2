// Lute phrases: plucked strings in the music's own key, everyone in a band keeping one tune by the world's clock
import type { AudioEngine } from '../engine';
import { jit, rnd } from './vary';

/** Two seconds of eight steps each (degrees of the minor five-note scale, null a rest): a tune goes round them in ROUND. */
const PHRASES: readonly (readonly (number | null)[])[] = [
  [0, null, 2, 3, 4, null, 3, 2],
  [4, 5, 4, 3, 2, null, 0, null],
  [2, 3, 4, null, 5, 4, 3, 4],
  [3, 2, 0, 1, 0, null, null, null],
];
const ROUND = [0, 1, 0, 3, 2, 1, 2, 3] as const;
const SCALE = [0, 3, 5, 7, 10] as const;

const semitone = (d: number): number => (SCALE[((d % 5) + 5) % 5] ?? 0) + 12 * Math.floor(d / 5);

function pluck(e: AudioEngine, out: AudioNode, f: number, t: number, level: number): void {
  const ring = Math.min(1.4, 420 / f);
  e.tone(out, 'triangle', f, t, ring, level, { attack: 0.004, detune: rnd(-5, 5) });
  e.tone(out, 'sawtooth', f, t, ring * 0.3, level * 0.22, { attack: 0.003 });
  e.tone(out, 'sine', f * 3, t, 0.09, level * 0.3, { attack: 0.002 });
}

/** One phrase by player `who` of the band: some carry the tune, some the bass under it, some strum on the off beats. */
export function lutePhrase(e: AudioEngine, out: AudioNode, t: number, keyRoot: number, n: number, who: number, secs: number, level: number): void {
  const steps = PHRASES[ROUND[n % ROUND.length] ?? 0] ?? [];
  const base = 261.63 * Math.pow(2, keyRoot / 12);
  const dt = secs / steps.length;
  const part = who % 3;
  steps.forEach((d, i) => {
    const at = t + i * dt + rnd(0, 0.012);
    if (part === 0 && d !== null) pluck(e, out, base * Math.pow(2, semitone(d) / 12), at, level * jit(i % 4 === 0 ? 1.1 : 0.85, 0.12));
    if (part === 1 && i % 4 === 0) pluck(e, out, (base / 2) * Math.pow(2, semitone(i === 0 ? 0 : 3) / 12), at, level * 1.1);
    if (part === 2 && i % 2 === 1) for (const [k, c] of [0, 2, 3].entries()) pluck(e, out, base * Math.pow(2, semitone(c) / 12), at + k * 0.018, level * 0.4);
  });
}
