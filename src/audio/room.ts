// Room sound: the traced space (acoustics.ts) drives one echo network and early reflections off the real walls
import type { Entity } from '../types';
import { Acoustics, type Space, type SoundWorld } from './acoustics';
import { EchoNet } from './echoNet';
import { kRate } from './kRate';

/** The echo: a diffuser, then eight delay lines fed back through a lossless mix; each line loses per pass what the traced echo time asks. */
const REVERB = {
  /** Delay lines (s): unrelated lengths so their echoes never line up. */
  lines: [0.0107, 0.0133, 0.0169, 0.0197, 0.0233, 0.0271, 0.0317, 0.0361],
  /** Seconds of dense noise that smears each sound before the lines (no grainy flutter on footsteps). */
  diffuse: 0.06,
  /** Lows and highs part here (Hz); highs fade by the traced high echo time. */
  split: 2500,
  /** Wet level when sealed in: `level` x (base + (1 - base) x how long it rings, up to `full` s). */
  level: 0.55,
  base: 0.55,
  full: 4,
  /** Seconds the echo takes to follow a new space; seconds between updates. */
  glide: 0.4,
  every: 0.25,
};

/** Early-reflection taps: highs soaked by the walls (Hz at full brightness), and how quickly they follow. */
const REFLECT = { tone: 9000, dull: 1200, glide: 0.2, jump: 0.004 };

interface Tap {
  delay: DelayNode;
  lp: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode;
  at: number;
}

export class RoomVerb {
  /** Sounds send here; how much comes back depends on the space. */
  readonly input: GainNode;
  private readonly acoustics = new Acoustics();
  private readonly pre: DelayNode;
  private readonly wet: GainNode;
  private readonly net: EchoNet;
  private readonly taps: Tap[] = [];
  private timer = 0;
  private last: Space | null = null;
  /** 0 open air .. 1 sealed in, mean free path (m) and echo time (s), for the console and checks. */
  readonly now = { enclosed: 0, size: 0, t60: 0 };

  constructor(private readonly ctx: AudioContext, out: AudioNode) {
    this.input = ctx.createGain();
    this.pre = ctx.createDelay(0.2);
    this.pre.delayTime.value = 0.01;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    this.input.connect(this.pre);
    this.net = new EchoNet(ctx, REVERB, this.pre, this.wet);
    this.wet.connect(out);
    for (let i = 0; i < 8; i++) {
      const delay = ctx.createDelay(0.5);
      const lp = kRate(ctx.createBiquadFilter());
      lp.type = 'lowpass';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      this.input.connect(delay);
      delay.connect(lp);
      lp.connect(gain);
      gain.connect(pan);
      pan.connect(out);
      this.taps.push({ delay, lp, gain, pan, at: 0 });
    }
  }

  /** Spots on walls the ear can see, for sounds that reach it by a bounce. */
  points(): Space['points'] {
    return this.last?.points ?? [];
  }

  /** Traces a few rays every frame and glides the echo toward the space they find. */
  update(dt: number, me: Entity, matter: SoundWorld, closedWorld: boolean): void {
    this.acoustics.update(dt, me.pos.x, me.pos.y, me.z, matter, closedWorld);
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = REVERB.every;
    const s = this.acoustics.space();
    this.last = s;
    this.now.enclosed = s.enclosed;
    this.now.size = s.size;
    this.now.t60 = s.t60;
    const t = this.ctx.currentTime;
    const g = REVERB.glide;
    this.pre.delayTime.setTargetAtTime(Math.max(0.004, Math.min(0.09, s.size / 343)), t, g);
    this.wet.gain.setTargetAtTime(REVERB.level * s.enclosed * (REVERB.base + (1 - REVERB.base) * Math.min(1, s.t60 / REVERB.full)), t, g);
    this.net.ring(s.t60, s.t60High, t, g);
    this.taps.forEach((tap, i) => {
      const e = s.early[i];
      if (!e) {
        tap.gain.gain.setTargetAtTime(0, t, REFLECT.glide);
        return;
      }
      const amp = e.amp * Math.sqrt(s.enclosed);
      // A big jump in delay would bend the pitch: dip, move, come back instead.
      if (Math.abs(e.delay - tap.at) > REFLECT.jump) {
        tap.gain.gain.setTargetAtTime(0, t, 0.01);
        tap.delay.delayTime.setValueAtTime(Math.min(0.45, e.delay), t + 0.05);
        tap.gain.gain.setTargetAtTime(amp, t + 0.05, REFLECT.glide);
        tap.at = e.delay;
      } else {
        tap.delay.delayTime.setTargetAtTime(Math.min(0.45, e.delay), t, REFLECT.glide);
        tap.gain.gain.setTargetAtTime(amp, t, REFLECT.glide);
      }
      tap.lp.frequency.setTargetAtTime(REFLECT.dull + (REFLECT.tone - REFLECT.dull) * e.bright, t, REFLECT.glide);
      const right = Math.sin(Math.atan2(e.dir.y, e.dir.x) - me.angle) * Math.hypot(e.dir.x, e.dir.y);
      tap.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, right)), t, REFLECT.glide);
    });
  }
}
