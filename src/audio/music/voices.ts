// Plays a rendered sound as a note: struck and left to ring, plucked and damped, or held and swelling, with the player's touches (articulation.ts) on top.
import { MODEL } from './models';
import type { SoundId } from './soundRender';
import type { Note, Patch, Synth } from './synth';

/** The gain that puts a sound already evened to 0 dB (soundTypes.evenGain) at the common level when played at vel 0.8: held and plucked voices at -24, drums at -22. */
const LEVEL = { voice: 0.0683 / 0.8, drum: 0.086 / 0.8 };
/** No single note may stand taller than this, however short it is for its loudness. */
const TALLEST = 0.42;
/** Seconds into a held sound where its attack is over: a joined note starts there. */
const SETTLED = 0.2;

const ratio = (semis: number): number => Math.pow(2, semis / 12);
const near = (x: number, by: number): number => x * (1 + (Math.random() - 0.5) * 2 * by);

/** Harder playing is brighter as well as louder, on any real string, reed or skin; the line between soft and loud is never quite in one place. */
function force(n: Note, asked: number): 0 | 1 {
  return n.vel * 0.55 + (n.bright ?? asked) * 0.45 + (n.art?.accent ?? 0) * 0.35 + (Math.random() - 0.5) * 0.16 > 0.55 ? 1 : 0;
}

/** Bends the source's pitch as the player's fingers do: a slide in, quick notes on the way, a fall at the end. */
function bend(p: AudioParam, home: number, n: Note, off: number): void {
  const a = n.art;
  p.setValueAtTime(home * (a?.slide ? ratio(a.slide[0]) : 1), n.t);
  if (!a) return;
  if (a.slide) {
    // The finger waits a moment, then moves.
    p.setTargetAtTime(home, n.t + a.slide[1] * 0.25, a.slide[1] / 3);
    p.setValueAtTime(home, n.t + a.slide[1] * 2.6);
  }
  if (a.grace) {
    const secs = a.graceSecs ?? 0.06;
    a.grace.forEach((semis, k) => p.setValueAtTime(home * ratio(semis), n.t + k * secs));
    p.setValueAtTime(home, n.t + a.grace.length * secs);
  }
  if (a.fall) p.setTargetAtTime(home * ratio(-a.fall), Math.max(n.t + 0.05, off - 0.03), 0.09);
}

function inhale(s: Synth, out: AudioNode, n: Note, loud: number): void {
  const got = s.bank.get('breath', 261.63, 0);
  const t = n.t - 0.24;
  if (typeof got === 'string' || t < s.ctx.currentTime) return;
  const g = s.gain(out);
  g.gain.value = LEVEL.voice * got.sound.even * n.vel * loud * 0.12;
  s.buffer(got.sound.buf, t, t + 0.3, g).playbackRate.value = near(got.rate, 0.12);
}

export interface Hit {
  sound: SoundId;
  /** Another sound for bright notes, or for soft ones. */
  bright?: SoundId;
  soft?: SoundId;
  /** Its size is its own, whatever pitch is asked. */
  fixed?: boolean;
  /** dB against the common drum level. */
  db?: number;
}

/** Struck once and left to ring: a drum, a cymbal, a rattle. */
export const hit = (h: Hit): Patch => {
  const level = LEVEL.drum * Math.pow(10, (h.db ?? 0) / 20);
  return (s, out, n) => {
    const id = h.bright && (n.bright ?? 0.3) > 0.5 ? h.bright : h.soft && n.vel <= 0.7 ? h.soft : h.sound;
    const got = s.bank.get(id, h.fixed ? 261.63 : n.freq, n.vel + (Math.random() - 0.5) * 0.12 > 0.55 ? 1 : 0);
    if (typeof got === 'string') return got;
    const g = s.gain(out);
    g.gain.value = Math.min(TALLEST, n.vel * level * got.sound.even);
    s.buffer(got.sound.buf, n.t, n.t + got.sound.buf.duration / got.rate, g).playbackRate.value = got.rate;
  };
};

/** Plucked or hammered: rings until it dies or the hand comes down on it. */
export const pluck = (sound: SoundId, db = 0): Patch => {
  const level = LEVEL.voice * Math.pow(10, db / 20);
  const damp = MODEL[sound]?.damp;
  return (s, out, n) => {
    const got = s.bank.get(sound, n.freq, force(n, 0.5));
    if (typeof got === 'string') return got;
    const g = s.gain(out);
    const peak = Math.min(TALLEST, n.vel * (1 + (n.art?.accent ?? 0) * 0.3) * level * got.sound.even);
    const rings = got.sound.buf.duration / got.rate;
    const off = n.t + Math.max(n.dur, 0.06);
    const end = damp === undefined ? n.t + rings : Math.min(n.t + rings, off + damp * 1.7);
    // A pluck carries its own attack: the gain only meets it.
    g.gain.setValueAtTime(peak, n.t);
    if (damp !== undefined && off < n.t + rings) g.gain.setTargetAtTime(0, off, damp / 4);
    bend(s.buffer(got.sound.buf, n.t, end, g).playbackRate, near(got.rate, 0.0015), n, end);
  };
};

/** How a held voice speaks and lets go: the rise in seconds, plus a share of the note, up to a most; then the settle, what it settles to, and the release. */
export interface Hold {
  rise: readonly [number, number, number];
  settle?: number;
  sustain?: number;
  release: number;
  /** The brightness it plays at when none is asked. */
  bright?: number;
  db?: number;
  /** Never held longer than this. */
  most?: number;
  /** Long notes grow on their own by this much (0..1); `breathes`: they come and go instead, for as long as they last. */
  swells?: number;
  breathes?: boolean;
}

/** Bowed, blown or sung: loops for as long as it is held; a long note fades between the soft and the loud way of playing it, so it opens as it grows. */
export const hold = (sound: SoundId, h: Hold): Patch => {
  const level = LEVEL.voice * Math.pow(10, (h.db ?? 0) / 20);
  const sustain = h.sustain ?? 0.85;
  return (s, out, n) => {
    const a = n.art;
    const dur = h.most ? Math.min(n.dur, h.most) : n.dur;
    const grows = a?.swell ?? h.swells ?? 0;
    const two = dur > 1.2 && (grows > 0.1 || h.breathes) ? s.bank.pair(sound, n.freq) : null;
    const asked = force(n, h.bright ?? 0.5);
    const one = two ? two[0] : s.bank.get(sound, n.freq, asked);
    if (typeof one === 'string') return one;
    const accent = a?.accent ?? 0;
    const rise = a?.legato ? 0.03 : near(Math.min(h.rise[2], h.rise[0] + dur * h.rise[1]), 0.15) * (1 - accent * 0.5);
    const g = s.gain(out);
    const peak = Math.min(TALLEST, n.vel * (1 + accent * 0.35) * level);
    const end = s.adsr(g.gain, n.t, dur, peak, rise, h.settle ?? 0.3, sustain, h.release);
    const tune = near(1, 0.0017);
    const start = a?.legato ? SETTLED : 0;
    const off = n.t + dur;
    const play = (d: { sound: { buf: AudioBuffer; loop?: [number, number] }; rate: number }, dst: AudioNode): void => {
      const src = s.buffer(d.sound.buf, n.t, end, dst, start);
      if (d.sound.loop) [src.loop, src.loopStart, src.loopEnd] = [true, ...d.sound.loop];
      bend(src.playbackRate, d.rate * tune, n, off);
    };
    if (!two) {
      const even = s.ctx.createGain();
      even.gain.value = one.sound.even;
      even.connect(g);
      play(one, even);
    } else {
      const soft = s.gain(g);
      const full = s.gain(g);
      const [es, ef] = [two[0].sound.even, two[1].sound.even];
      const at = (t: number, k: number): void => {
        // It grows louder as well as brighter: the two are one thing on a real instrument.
        const lift = 0.86 + k * 0.4;
        soft.gain.linearRampToValueAtTime((1 - k) * es * lift, t);
        full.gain.linearRampToValueAtTime(k * ef * lift, t);
      };
      const from = asked ? 0.45 : 0.12;
      soft.gain.setValueAtTime((1 - from) * es, n.t);
      full.gain.setValueAtTime(from * ef, n.t);
      if (h.breathes) for (let t = n.t + 1.5 + Math.random() * 2; t < off; t += 1.8 + Math.random() * 2.6) at(t, 0.05 + Math.random() * (0.35 + 0.5 * (n.bright ?? 0.4)));
      else {
        at(n.t + dur * (0.5 + Math.random() * 0.25), Math.min(1, from + grows * 0.9));
        at(Math.max(off, n.t + dur * 0.8), from * 0.6);
      }
      play(two[0], soft);
      play(two[1], full);
    }
    if (a?.breath) inhale(s, out, n, a.breath);
  };
};

/** A cymbal rolled up out of nothing, cresting at t + dur. */
export const roll = (db = 0): Patch => {
  const level = LEVEL.drum * Math.pow(10, db / 20);
  return (s, out, n) => {
    const got = s.bank.get('roll', 261.63, 1);
    if (typeof got === 'string') return got;
    const g = s.gain(out);
    const top = n.vel * level * got.sound.even;
    g.gain.setValueAtTime(top * 0.02, n.t);
    g.gain.exponentialRampToValueAtTime(top, n.t + n.dur);
    g.gain.setTargetAtTime(0, n.t + n.dur, 0.45);
    const src = s.buffer(got.sound.buf, n.t, n.t + n.dur + 2.4, g);
    if (got.sound.loop) [src.loop, src.loopStart, src.loopEnd] = [true, ...got.sound.loop];
    // Struck harder as it grows, so it brightens on the way up.
    src.playbackRate.setValueAtTime(0.8, n.t);
    src.playbackRate.linearRampToValueAtTime(1.02, n.t + n.dur);
  };
};
