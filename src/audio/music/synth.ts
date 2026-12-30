// The orchestra's hands: starts notes, keeps count of what is sounding, holds back notes whose sound is still being made, and the small pieces live patches are built from.
import { kRate } from '../kRate';
import type { Articulation } from './articulation';
import { SoundBank } from './soundBank';

export interface Note {
  /** Start time on the audio clock. */
  t: number;
  freq: number;
  /** Held length in seconds (release comes after). */
  dur: number;
  /** 0..1 loudness. */
  vel: number;
  /** 0..1 brightness, for instruments that care. */
  bright?: number;
  /** How the player shapes it; plain when absent. */
  art?: Articulation;
}

/** A note whose sound is still being made. */
interface Late {
  key: string;
  patch: Patch;
  dst: AudioNode;
  n: Note;
}

/** How late (seconds) a note may come in: a struck one hardly at all, a held one by a share of its length. */
const LATE = { struck: 0.06, share: 0.3, most: 0.6 };

export class Synth {
  /** Notes currently sounding. */
  active = 0;
  budget = 120;
  readonly bank: SoundBank;
  private waiting: Late[] = [];

  constructor(
    readonly ctx: BaseAudioContext,
    readonly noise: AudioBuffer,
  ) {
    this.bank = new SoundBank(ctx);
    this.bank.arrived = (key) => this.catchUp(key);
  }

  /** Between frames: with no other core to make sounds, one is made here. */
  idle(): void {
    this.bank.idle();
  }

  /** A sound came in: the notes that waited for it play, if the music has not moved on. */
  private catchUp(key: string): void {
    const due = this.waiting.filter((w) => w.key === key);
    if (due.length === 0) return;
    this.waiting = this.waiting.filter((w) => w.key !== key);
    const now = this.ctx.currentTime + 0.005;
    for (const { patch, dst, n } of due) {
      const late = Math.max(0, now - n.t);
      if (late <= Math.max(LATE.struck, Math.min(LATE.most, n.dur * LATE.share))) this.note(patch, dst, late > 0 ? { ...n, t: now, dur: n.dur - late } : n);
    }
  }

  /** May a new note start? Low-priority notes give way first when the orchestra is busy. */
  allow(priority: number): boolean {
    if (this.active < this.budget * 0.7) return true;
    if (this.active < this.budget) return priority >= 0.5;
    return priority >= 1;
  }

  /** The note being built, and how many of its sources still run. */
  private sounding: { out: GainNode; left: number } | null = null;

  /** Plays one note of `patch` into `dst`; once its last source ends the whole note leaves the graph, instead of being worked through until the browser cleans up. */
  note(patch: Patch, dst: AudioNode, n: Note): void {
    const out = this.ctx.createGain();
    out.connect(dst);
    this.sounding = { out, left: 0 };
    let missing: string | void;
    try {
      missing = patch(this, out, n);
    } finally {
      this.sounding = null;
    }
    if (!missing) return;
    out.disconnect();
    // Only so many wait: past that the music has moved on without them.
    if (this.waiting.length >= 48) this.waiting.shift();
    this.waiting.push({ key: missing, patch, dst, n });
  }

  private track(src: AudioScheduledSourceNode): void {
    this.active++;
    const n = this.sounding;
    if (n) n.left++;
    src.onended = () => {
      this.active = Math.max(0, this.active - 1);
      if (n && --n.left === 0) n.out.disconnect();
    };
  }

  /** Attack/decay/sustain/release on a gain param. Returns the time the sound is silent. */
  adsr(p: AudioParam, t: number, dur: number, peak: number, a: number, d: number, s: number, r: number): number {
    const pk = Math.max(0.00001, Math.min(0.5, peak));
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(pk, t + a);
    if (s <= 0.001) {
      // Struck or plucked: no sustain, it simply rings away.
      p.setTargetAtTime(0, t + a, Math.max(0.005, d / 4));
      return t + a + d * 1.3 + 0.05;
    }
    p.setTargetAtTime(pk * s, t + a, Math.max(0.005, d / 3));
    const off = t + Math.max(dur, a + 0.01);
    p.setTargetAtTime(0, off, Math.max(0.005, r / 4));
    return off + r * 1.2;
  }

  gain(dst: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.connect(dst);
    return g;
  }

  filter(type: BiquadFilterType, freq: number, q: number, dst: AudioNode): BiquadFilterNode {
    const f = kRate(this.ctx.createBiquadFilter());
    f.type = type;
    f.frequency.value = Math.min(freq, this.ctx.sampleRate * 0.45);
    f.Q.value = q;
    f.connect(dst);
    return f;
  }

  osc(type: OscillatorType, freq: number, t: number, end: number, dst: AudioNode, detune = 0, counted = true): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.min(freq, this.ctx.sampleRate * 0.45), t);
    if (detune) o.detune.value = detune;
    o.connect(dst);
    o.start(t);
    o.stop(end + 0.05);
    if (counted) this.track(o);
    return o;
  }

  /** Vibrato that fades in after `delay`. */
  vibrato(o: OscillatorNode, freq: number, depth: number, rate: number, t: number, delay: number, end: number): void {
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = rate;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(freq * depth, t + delay + 0.3);
    lfo.connect(g);
    g.connect(kRate(o).frequency);
    lfo.start(t);
    lfo.stop(end + 0.05);
  }

  noiseSrc(t: number, end: number, dst: AudioNode, rate = 1): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = rate;
    src.connect(dst);
    src.start(t, Math.random() * 2);
    src.stop(end + 0.05);
    this.track(src);
    return src;
  }

  buffer(buf: AudioBuffer, t: number, end: number, dst: AudioNode, from = 0): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(dst);
    src.start(t, from);
    src.stop(end + 0.05);
    this.track(src);
    return src;
  }
}

/** Builds one note into `out`; answers with the key of the sound it lacks, if it is still being made, and the note then waits for it. */
export type Patch = (s: Synth, out: AudioNode, n: Note) => string | void;

/** A loop of white noise for breath, hiss and drums (outside the sim, so Math.random is fine). */
export function noiseBuffer(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export const nyq = (s: Synth): number => s.ctx.sampleRate * 0.45;
