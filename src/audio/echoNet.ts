// The one echo every space is made of: a burst of noise that smears the sound, then delay lines feeding each other, at a fraction of a long convolver's work
import { kRate } from './kRate';

export interface EchoShape {
  /** Eight delay lines (s): unrelated lengths so their echoes never line up; a longer echo needs longer lines or it rings like metal. */
  lines: readonly number[];
  /** Seconds of dense noise that smears each sound before the lines (no grainy flutter on footsteps). */
  diffuse: number;
  /** Lows and highs part here (Hz). */
  split: number;
}

export class EchoNet {
  private readonly fb: { sec: number; gain: GainNode; shelf: BiquadFilterNode }[] = [];

  constructor(private readonly ctx: BaseAudioContext, shape: EchoShape, from: AudioNode, out: AudioNode) {
    const diffuser = ctx.createConvolver();
    diffuser.channelCount = 1;
    diffuser.channelCountMode = 'explicit';
    diffuser.normalize = false;
    diffuser.buffer = this.burst(shape.diffuse);
    from.connect(diffuser);
    const lr = ctx.createChannelMerger(2);
    const sum = ctx.createGain();
    const mix = ctx.createGain();
    // Householder feedback: every line gets its own output minus 2/N of all of them (lossless, dense).
    mix.gain.value = -2 / shape.lines.length;
    sum.connect(mix);
    shape.lines.forEach((sec, i) => {
      const delay = ctx.createDelay(sec + 0.05);
      delay.delayTime.value = sec;
      const shelf = kRate(ctx.createBiquadFilter());
      shelf.type = 'highshelf';
      shelf.frequency.value = shape.split;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const inject = ctx.createGain();
      inject.gain.value = i % 2 ? -0.5 : 0.5;
      diffuser.connect(inject);
      inject.connect(delay);
      delay.connect(shelf);
      shelf.connect(gain);
      gain.connect(delay);
      gain.connect(sum);
      mix.connect(delay);
      gain.connect(lr, 0, i % 2);
      this.fb.push({ sec, gain, shelf });
    });
    lr.connect(out);
  }

  /** Seconds the lows and the highs take to die away (60 dB), eased to over `glide` from `t` (0 = at once). */
  ring(t60: number, t60High: number, t: number, glide: number): void {
    const set = (p: AudioParam, v: number): void => {
      if (glide > 0) p.setTargetAtTime(v, t, glide);
      else p.value = v;
    };
    for (const f of this.fb) {
      set(f.gain.gain, Math.pow(10, (-3 * f.sec) / t60));
      set(f.shelf.gain, Math.max(-30, -60 * f.sec * (1 / t60High - 1 / t60)));
    }
  }

  /** A short burst of decaying noise, sparse at first then dense, with unit energy. */
  private burst(secs: number): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const n = Math.floor(rate * secs);
    const buf = this.ctx.createBuffer(1, n, rate);
    const d = buf.getChannelData(0);
    let e = 0;
    for (let i = 0; i < n; i++) {
      const v = (Math.random() * 2 - 1) * Math.exp((-4 * i) / n);
      d[i] = v;
      e += v * v;
    }
    const k = 1 / Math.sqrt(Math.max(1e-9, e));
    for (let i = 0; i < n; i++) d[i] = (d[i] ?? 0) * k;
    return buf;
  }
}
