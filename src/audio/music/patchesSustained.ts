import type { Patch } from './synth';
import { playEnsemble } from './ensemble';
import type { EnsembleId } from './ensembleData';

/** Gain per rendered voice so each sits where its old oscillator patch did (measured offline, loudest 400 ms). */
const LEVEL: Record<Exclude<EnsembleId, 'throats' | 'saws'>, number> = { flute: 0.195, ocarina: 0.176, fiddle: 0.186, horn: 0.18, strings: 0.138, cello: 0.31, warmPad: 0.175 };

/** A rendered voice with the swell the old patch had: attack, decay, sustain, release. */
const voice = (id: keyof typeof LEVEL, a: (dur: number) => number, d: number, sus: number, r: number, bright = 0.5): Patch => (s, out, n) =>
  playEnsemble(s, out, id, n.t, n.freq, n.dur, n.vel * LEVEL[id], n.bright ?? bright, { a: a(n.dur), d, s: sus, r });

/** Wooden flute: breath around a round tone, a chiff, vibrato that blooms. */
export const flute = voice('flute', () => 0.07, 0.2, 0.8, 0.18);

/** Low wooden whistle with a breathy, hollow tone, for nights and lonely places. */
export const ocarina = voice('ocarina', () => 0.12, 0.3, 0.75, 0.35, 0.3);

/** Fiddle: one bowed string through a bright body, rosin on the attack, for village dances. */
export const fiddle = voice('fiddle', () => 0.04, 0.15, 0.85, 0.12);

/** A pair of horns that lip up into the note. Heroic melodies and stabs. */
export const horn = voice('horn', (dur) => Math.min(0.12, dur * 0.3), 0.3, 0.8, 0.25);

/** A string section: four players, wide, slow bloom. */
export const strings = voice('strings', (dur) => Math.min(1.2, 0.25 + dur * 0.25), 0.6, 0.85, 1.1);

/** Short bowed strings for ostinatos: the section's bite with no sustain. */
export const spiccato: Patch = (s, out, n) =>
  playEnsemble(s, out, 'strings', n.t, n.freq, Math.min(n.dur, 0.12), n.vel * LEVEL.strings * 2, n.bright ?? 0.6, { a: 0.008, d: 0.08, s: 0.4, r: 0.08 });

/** Bowed low strings: cellos and basses together. */
export const cello = voice('cello', (dur) => Math.min(0.25, dur * 0.2), 0.3, 0.85, 0.4);

/** A dark drone: detuned saws through a slowly breathing lowpass, plus a sub. */
export const drone: Patch = (s, out, n) => {
  const g = s.gain(out);
  const end = s.adsr(g.gain, n.t, n.dur, n.vel * 0.07, Math.min(2.5, n.dur * 0.3), 1, 0.9, 2);
  const lp = s.filter('lowpass', n.freq * 3, 2, g);
  const lfo = s.ctx.createOscillator();
  lfo.frequency.value = 0.07 + Math.random() * 0.08;
  const lg = s.ctx.createGain();
  lg.gain.value = n.freq * (1 + (n.bright ?? 0.3) * 3);
  lfo.connect(lg);
  lg.connect(lp.frequency);
  lfo.start(n.t);
  lfo.stop(end + 0.05);
  s.osc('sawtooth', n.freq, n.t, end, lp, -12);
  s.osc('sawtooth', n.freq * 1.5, n.t, end, lp, 10, false);
  s.sub('sine', n.freq * 0.5, n.t, end, g, 0.8);
};

/** Warm pad for calm moments: soft hollow tones, many players drifting apart. */
export const warmPad = voice('warmPad', (dur) => Math.min(1.5, 0.4 + dur * 0.3), 0.8, 0.8, 1.6, 0.4);
