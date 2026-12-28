/**
 * The music mixing desk: one bus per style (with its own tone filter and reverb sends), one
 * channel per layer, a shared hall, a long dark cavern reverb and a tempo-synced echo.
 */
import type { StyleId } from './styles';
import { EchoNet, type EchoShape } from '../echoNet';
import { kRate } from '../kRate';

/**
 * Glides a send or level to `v`; one going to nothing lands on exactly 0 after seven time constants (-61 dB), since a
 * glide alone never gets there and an unused style's whisper would keep every node after it working.
 */
function settle(p: AudioParam, v: number, t: number, tau: number): void {
  p.cancelScheduledValues(t);
  p.setTargetAtTime(v, t, tau);
  if (v === 0) p.setValueAtTime(0, t + tau * 7);
}

export interface Channel {
  input: GainNode;
  /** The level we last asked for (gain params can't be read back mid-ramp). */
  target: number;
  echo: GainNode;
  pan?: StereoPannerNode;
  /** Where it was last asked to sit. */
  seat?: number;
}

interface StyleBus {
  input: GainNode;
  tone: BiquadFilterNode;
  /** A reaction's bend on the whole style: brighter/duller (high shelf) and swelled/hushed (gain). */
  shelf: BiquadFilterNode;
  swell: GainNode;
  hall: GainNode;
  cave: GainNode;
  echo: GainNode;
  channels: Map<number, Channel>;
  target: number;
}

interface Hall extends EchoShape {
  /** Seconds before the echo answers; how dark what it hears is (Hz); its loudness; seconds its lows and highs ring. */
  pre: number;
  tone: number;
  level: number;
  t60: number;
  t60High: number;
}

/** The music's two spaces, set against the long convolved echoes they replaced: within a few dB in every octave as they fade. */
const HALLS: Record<'hall' | 'cave', Hall> = {
  hall: { lines: [0.0311, 0.0397, 0.0473, 0.0541, 0.0613, 0.0709, 0.0797, 0.0887], diffuse: 0.09, split: 2500, pre: 0.02, tone: 12000, level: 0.3 * 0.55, t60: 4.6, t60High: 4.2 },
  cave: { lines: [0.0731, 0.0859, 0.0977, 0.1093, 0.1213, 0.1361, 0.1493, 0.1657], diffuse: 0.16, split: 1500, pre: 0.06, tone: 3500, level: 0.66 * 0.6, t60: 10.5, t60High: 9.5 },
};

export class MusicMixer {
  readonly out: GainNode;
  /** The music volume, after the glue compressor. */
  readonly vol: GainNode;
  /** Stingers and transitions: not tied to any style bus. */
  readonly fx: GainNode;
  private hall: AudioNode;
  private cave: AudioNode;
  private delay: DelayNode;
  private delayIn: GainNode;
  private buses = new Map<StyleId, StyleBus>();

  constructor(
    private ctx: BaseAudioContext,
    destination: AudioNode,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0.9;
    // Gentle glue so stacked layers never spike.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.02;
    comp.release.value = 0.3;
    // The volume comes after the glue: before it, the compressor would undo a turned-down slider.
    this.vol = ctx.createGain();
    this.out.connect(comp);
    comp.connect(this.vol);
    this.vol.connect(destination);

    this.hall = this.space(HALLS.hall);
    this.cave = this.space(HALLS.cave);

    this.delayIn = ctx.createGain();
    this.delay = ctx.createDelay(2);
    this.delay.delayTime.value = 0.45;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 3200;
    const pan = ctx.createStereoPanner();
    pan.pan.value = 0.3;
    this.delayIn.connect(this.delay);
    this.delay.connect(dlp);
    dlp.connect(fb);
    fb.connect(this.delay);
    dlp.connect(pan);
    const dOut = ctx.createGain();
    dOut.gain.value = 0.45;
    pan.connect(dOut);
    dOut.connect(this.out);
    dOut.connect(this.hall);

    this.fx = ctx.createGain();
    this.fx.gain.value = 0.9;
    this.fx.connect(this.out);
    const fxHall = ctx.createGain();
    fxHall.gain.value = 0.5;
    this.fx.connect(fxHall);
    fxHall.connect(this.hall);
  }

  /** One of the music's spaces, playing into the mix; returns where to send to it. */
  private space(h: Hall): AudioNode {
    const ctx = this.ctx;
    const input = ctx.createGain();
    input.gain.value = h.level;
    const pre = ctx.createDelay(0.2);
    pre.delayTime.value = h.pre;
    const lp = ctx.createBiquadFilter();
    lp.frequency.value = h.tone;
    lp.Q.value = 0.5;
    input.connect(pre);
    pre.connect(lp);
    new EchoNet(ctx, h, lp, this.out).ring(h.t60, h.t60High, 0, 0);
    return input;
  }

  /** Echo time follows the tempo (a dotted eighth). */
  setTempo(bpm: number, t: number): void {
    this.delay.delayTime.setTargetAtTime(Math.min(1.5, (60 / bpm) * 0.75), t, 0.2);
  }

  private bus(style: StyleId): StyleBus {
    let b = this.buses.get(style);
    if (b) return b;
    const ctx = this.ctx;
    const input = ctx.createGain();
    input.gain.value = 0;
    const tone = kRate(ctx.createBiquadFilter());
    tone.type = 'lowpass';
    tone.frequency.value = 9000;
    tone.Q.value = 0.5;
    const shelf = kRate(ctx.createBiquadFilter());
    shelf.type = 'highshelf';
    shelf.frequency.value = 2200;
    const swell = ctx.createGain();
    input.connect(tone);
    tone.connect(shelf);
    shelf.connect(swell);
    swell.connect(this.out);
    const hall = ctx.createGain();
    const cave = ctx.createGain();
    const echo = ctx.createGain();
    swell.connect(hall);
    hall.connect(this.hall);
    swell.connect(cave);
    cave.connect(this.cave);
    echo.connect(this.delayIn);
    b = { input, tone, shelf, swell, hall, cave, echo, channels: new Map(), target: 0 };
    this.buses.set(style, b);
    return b;
  }

  /** Steer a style's bus: level, tone and reverb character. */
  setStyle(style: StyleId, level: number, mix: { hall: number; cave: number; echo: number; tone: number }, t: number, fade: number): void {
    const b = this.bus(style);
    b.target = level;
    settle(b.input.gain, level, t, Math.max(0.02, fade / 3));
    b.tone.frequency.setTargetAtTime(mix.tone, t, 0.8);
    settle(b.hall.gain, mix.hall, t, 0.8);
    settle(b.cave.gain, mix.cave, t, 0.8);
    settle(b.echo.gain, mix.echo, t, 0.8);
  }

  /** Tone filter on one bus moved by the moment (e.g. muffled when hurt). */
  shade(style: StyleId, hz: number, t: number): void {
    this.bus(style).tone.frequency.setTargetAtTime(hz, t, 0.6);
  }

  /** A reaction bends the whole style: `tone` -1 muffled .. 1 bright, `level` its loudness, easing back after `secs`. */
  sway(style: StyleId, tone: number, level: number, t: number, secs: number): void {
    const b = this.bus(style);
    const sh = b.shelf.gain;
    const sw = b.swell.gain;
    sh.cancelScheduledValues(t);
    sw.cancelScheduledValues(t);
    sh.setTargetAtTime(Math.max(-1, Math.min(1, tone)) * 9, t, 0.05);
    sw.setTargetAtTime(level, t, 0.08);
    sh.setTargetAtTime(0, t + secs * 0.66, secs * 0.15);
    sw.setTargetAtTime(1, t + secs * 0.66, secs * 0.15);
  }

  styleLevel(style: StyleId): number {
    return this.buses.get(style)?.target ?? 0;
  }

  /** A layer's channel on a style bus, created on first use. */
  channel(style: StyleId, layer: number, pan: number, echo: number): Channel {
    const b = this.bus(style);
    let c = b.channels.get(layer);
    if (c) {
      // Someone else has the part: the sound moves over to their chair.
      if (c.pan && c.seat !== pan) c.pan.pan.setTargetAtTime((c.seat = pan), this.ctx.currentTime, 0.3);
      return c;
    }
    const ctx = this.ctx;
    const input = ctx.createGain();
    input.gain.value = 0;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    input.connect(p);
    p.connect(b.input);
    const e = ctx.createGain();
    e.gain.value = echo;
    p.connect(e);
    e.connect(b.echo);
    c = { input, target: 0, echo: e, pan: p, seat: pan };
    b.channels.set(layer, c);
    return c;
  }

  setChannel(c: Channel, level: number, t: number, fade = 1.2): void {
    if (Math.abs(c.target - level) < 0.001) return;
    c.target = level;
    c.input.gain.setTargetAtTime(level, t, fade / 3);
  }
}
