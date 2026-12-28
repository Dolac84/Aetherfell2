// Old-world winds, bowed viol and voice: shawm, low whistle, viola da gamba, overtone singer.
import { type Patch, nyq } from './synth';

/** Shawm: a loud, nasal double reed of fairs and processions. */
export const shawm: Patch = (s, out, n) => {
  const g = s.gain(out);
  const end = s.adsr(g.gain, n.t, n.dur, n.vel * 0.05, 0.04, 0.15, 0.85, 0.12);
  const nose = s.filter('peaking', Math.min(nyq(s), 1300), 2, g);
  nose.gain.value = 9;
  const lp = s.filter('lowpass', Math.min(nyq(s), n.freq * (5 + (n.bright ?? 0.5) * 4)), 0.8, nose);
  const o = s.osc('square', n.freq, n.t, end, lp);
  s.osc('sawtooth', n.freq, n.t, end, lp, 6, false);
  o.frequency.setValueAtTime(n.freq * 0.985, n.t);
  o.frequency.setTargetAtTime(n.freq, n.t, 0.03);
  s.vibrato(o, n.freq, 0.005, 5.8, n.t, 0.25, end);
};

/** Low whistle: a breathy, hollow tube with a chiff at the start of each note. */
export const lowWhistle: Patch = (s, out, n) => {
  const g = s.gain(out);
  const end = s.adsr(g.gain, n.t, n.dur, n.vel * 0.09, 0.05, 0.2, 0.8, 0.2);
  const o = s.osc('sine', n.freq, n.t, end, g);
  s.vibrato(o, n.freq, 0.006, 5, n.t, 0.45, end);
  const h = s.gain(g);
  h.gain.value = 0.12;
  s.osc('triangle', n.freq * 2, n.t, end, h, 0, false);
  const breath = s.gain(out);
  breath.gain.setValueAtTime(n.vel * 0.05, n.t);
  breath.gain.setTargetAtTime(n.vel * 0.012, n.t + 0.03, 0.04);
  breath.gain.setTargetAtTime(0, n.t + Math.max(0.05, n.dur), 0.05);
  s.noiseSrc(n.t, end, s.filter('bandpass', Math.min(nyq(s), n.freq * 2), 4, breath));
};

/** Viola da gamba: a reedy, gentle bowed viol with the bow's hair audible on the string. */
export const gamba: Patch = (s, out, n) => {
  const g = s.gain(out);
  const end = s.adsr(g.gain, n.t, n.dur, n.vel * 0.06, 0.09, 0.25, 0.75, 0.3);
  const body = s.filter('peaking', 520, 1.5, g);
  body.gain.value = 6;
  const lp = s.filter('lowpass', Math.min(nyq(s), n.freq * (3 + (n.bright ?? 0.4) * 3)), 0.9, body);
  const o = s.osc('sawtooth', n.freq, n.t, end, lp);
  s.osc('sawtooth', n.freq, n.t, end, lp, -5, false);
  s.vibrato(o, n.freq, 0.004, 5.2, n.t, 0.3, end);
  const bow = s.gain(out);
  s.adsr(bow.gain, n.t, n.dur, n.vel * 0.012, 0.03, 0.2, 0.4, 0.2);
  s.noiseSrc(n.t, end, s.filter('bandpass', Math.min(nyq(s), n.freq * 6), 2, bow));
};

/** Overtone singer: one deep throat note with a whistling harmonic that wanders above it. */
export const throatSong: Patch = (s, out, n) => {
  const g = s.gain(out);
  const end = s.adsr(g.gain, n.t, n.dur, n.vel * 0.08, Math.min(1, 0.3 + n.dur * 0.2), 0.4, 0.85, 1);
  const src = s.ctx.createGain();
  src.gain.value = 1;
  src.connect(s.filter('lowpass', Math.min(nyq(s), n.freq * 4), 0.7, g));
  const whistle = s.gain(g);
  whistle.gain.value = 2.2;
  const bp = s.filter('bandpass', n.freq * 8, 30, whistle);
  src.connect(bp);
  s.osc('sawtooth', n.freq, n.t, end, src);
  // The whistle steps between harmonics 6..12, as the singer's tongue moves.
  let at = n.t + 0.4;
  while (at < end - 0.3) {
    const h = 6 + Math.floor(Math.random() * 7);
    if (n.freq * h < nyq(s)) bp.frequency.setTargetAtTime(n.freq * h, at, 0.12);
    at += 0.5 + Math.random() * 0.9;
  }
};
