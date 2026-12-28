// The few voices made as they sound, not rendered ahead, because they never do the same thing twice: tuned wind, whispers, scrapes, drips and the overtone singer's whistle.
import { type Patch, type Synth, nyq } from './synth';

/** Slow swell in, long fade out, so one chord's drone melts into the next. */
const swell = (s: Synth, p: AudioParam, t: number, dur: number, peak: number): number =>
  s.adsr(p, t, dur, peak, Math.min(3.5, 0.8 + dur * 0.35), 1.2, 0.9, 3);

/** Noise through a narrow band at `f`, boosted so it is about as loud as a plain tone whatever its pitch. */
function band(s: Synth, f: number, q: number, level: number, t: number, end: number, dst: AudioNode): void {
  const mk = s.ctx.createGain();
  const width = f / q;
  mk.gain.value = (level * 0.7) / Math.sqrt((width * 1.6) / (s.ctx.sampleRate / 2));
  mk.connect(dst);
  s.noiseSrc(t, end, s.filter('bandpass', Math.min(nyq(s), f), q, mk));
}

/** Gusts: the loudness slowly rises and falls while the note holds. */
function gusts(s: Synth, p: AudioParam, depth: number, t: number, end: number): void {
  const lfo = s.ctx.createOscillator();
  lfo.frequency.value = 0.08 + Math.random() * 0.15;
  const g = s.ctx.createGain();
  g.gain.value = depth;
  lfo.connect(g);
  g.connect(p);
  lfo.start(t);
  lfo.stop(end + 0.05);
}

/** Wind drone: wind whistling through ruins, tuned to the note and its octave, coming and going in gusts. */
export const windDrone: Patch = (s, out, n) => {
  const g = s.gain(out);
  const end = swell(s, g.gain, n.t, n.dur, n.vel * 0.06);
  const body = s.ctx.createGain();
  body.gain.value = 1;
  body.connect(g);
  gusts(s, body.gain, 0.45, n.t, end);
  band(s, n.freq, 14, 1, n.t, end, body);
  band(s, n.freq * 2, 18, 0.45, n.t, end, body);
  band(s, n.freq * 3, 22, 0.15 + (n.bright ?? 0.2) * 0.3, n.t, end, body);
};

/** Hollow wind: breath over a cave mouth, an open fifth moaning under a faint airy hiss. */
export const hollowWind: Patch = (s, out, n) => {
  const g = s.gain(out);
  const end = swell(s, g.gain, n.t, n.dur, n.vel * 0.07);
  const lp = s.filter('lowpass', n.freq * (2 + (n.bright ?? 0.2) * 3), 0.7, g);
  const o = s.osc('sine', n.freq, n.t, end, lp);
  s.vibrato(o, n.freq, 0.003, 0.3, n.t, 1, end);
  s.osc('triangle', n.freq * 1.5, n.t, end, s.filter('lowpass', n.freq * 2, 0.5, lp), 4, false);
  const air = s.gain(out);
  swell(s, air.gain, n.t, n.dur, n.vel * 0.035);
  gusts(s, air.gain, n.vel * 0.02, n.t, end);
  band(s, n.freq * 4, 3, 1, n.t, end, air);
};

/** Slow metallic scrape: resonant noise sweeping. */
export const scrape: Patch = (s, out, n) => {
  const g = s.gain(out);
  const end = s.adsr(g.gain, n.t, n.dur, n.vel * 0.5, n.dur * 0.4, 0.5, 0.7, 1);
  const bp = s.filter('bandpass', n.freq, 18, g);
  bp.frequency.setValueAtTime(n.freq, n.t);
  bp.frequency.exponentialRampToValueAtTime(n.freq * (Math.random() < 0.5 ? 0.6 : 1.7), n.t + n.dur);
  s.noiseSrc(n.t, end, bp);
};

/** Whispering voices: noise through drifting vocal formants. */
export const whisper: Patch = (s, out, n) => {
  const g = s.gain(out);
  const end = s.adsr(g.gain, n.t, n.dur, n.vel * 0.07, n.dur * 0.3, 0.4, 0.7, 0.8);
  for (const f of [500, 1500, 2500]) {
    const bp = s.filter('bandpass', f, 8, g);
    bp.frequency.setValueAtTime(f * (0.8 + Math.random() * 0.4), n.t);
    bp.frequency.linearRampToValueAtTime(f * (0.8 + Math.random() * 0.4), n.t + n.dur);
    s.noiseSrc(n.t, end, bp);
  }
};

/** Water drip in a cavern. */
export const drip: Patch = (s, out, n) => {
  const g = s.gain(out);
  const end = s.adsr(g.gain, n.t, 0.01, n.vel * 0.08, 0.001, 0.08, 0.0001, 0.05);
  const o = s.osc('sine', n.freq, n.t, end, g);
  o.frequency.exponentialRampToValueAtTime(n.freq * 2.2, n.t + 0.06);
};

/** Reversed-sounding swell on a pitch — a breath before something. */
export const rise: Patch = (s, out, n) => {
  const g = s.gain(out);
  g.gain.setValueAtTime(0, n.t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, n.vel * 0.08), n.t + n.dur);
  g.gain.setTargetAtTime(0, n.t + n.dur, 0.05);
  const lp = s.filter('lowpass', n.freq * 1.5, 1, g);
  lp.frequency.exponentialRampToValueAtTime(Math.min(nyq(s), n.freq * 8), n.t + n.dur);
  s.osc('sawtooth', n.freq, n.t, n.t + n.dur + 0.3, lp, -8);
  s.osc('sawtooth', n.freq, n.t, n.t + n.dur + 0.3, lp, 8, false);
};

/** Overtone singer: one deep throat note with a whistling harmonic that wanders above it. */
export const throatSong: Patch = (s, out, n) => {
  const got = s.bank.get('throats', n.freq, 1);
  if (typeof got === 'string') return got;
  const g = s.gain(out);
  const end = s.adsr(g.gain, n.t, n.dur, n.vel * 0.16, Math.min(1, 0.3 + n.dur * 0.2), 0.4, 0.85, 1);
  const src = s.ctx.createGain();
  src.connect(s.filter('lowpass', Math.min(nyq(s), n.freq * 4), 0.7, g));
  const whistle = s.gain(g);
  whistle.gain.value = 2.2;
  const bp = s.filter('bandpass', n.freq * 8, 30, whistle);
  src.connect(bp);
  src.gain.value = got.sound.even * 0.5;
  const voice = s.buffer(got.sound.buf, n.t, end, src);
  if (got.sound.loop) [voice.loop, voice.loopStart, voice.loopEnd] = [true, ...got.sound.loop];
  voice.playbackRate.value = got.rate;
  // The whistle steps between harmonics 6..12, as the singer's tongue moves.
  let at = n.t + 0.4;
  while (at < end - 0.3) {
    const h = 6 + Math.floor(Math.random() * 7);
    if (n.freq * h < nyq(s)) bp.frequency.setTargetAtTime(n.freq * h, at, 0.12);
    at += 0.5 + Math.random() * 0.9;
  }
};
