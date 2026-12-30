/**
 * Sound building blocks. Every sound in the game is made from three things: an oscillator,
 * a burst of filtered noise, and an envelope — routed through the room's echo and a limiter
 * so nothing can clip or run away.
 */
import { Emitters } from './emitters';
import type { Placement } from './emitters';
import { RoomVerb } from './room';
import { kRate } from './kRate';
interface Band {
  freq: number;
  q: number;
  to?: number;
}

export interface ToneOpts {
  attack?: number;
  /** Start frequency to glide from. */
  from?: number;
  glide?: number;
  /** End frequency to slide to over the note. */
  to?: number;
  detune?: number;
  /** Vibrato depth as a fraction of the frequency. */
  vibrato?: number;
  vibratoRate?: number;
  /** Fraction of the note held at full level before releasing (pads, flutes). */
  hold?: number;
  /** Loudness wobble depth 0..1: rough throats, croaks, purrs. */
  tremolo?: number;
  tremoloRate?: number;
  /** Shapes the tone through a resonant band (a mouth or a body): centre Hz and Q. */
  band?: Band;
  /** A second band beside it (a mouth's other resonance), at this share of the level. */
  also?: Band & { share: number };
}

export interface NoiseOpts {
  q?: number;
  to?: number;
  attack?: number;
  hold?: number;
}

/**
 * How many one-shot sources may run at once. A sound is let in or left out whole, when it begins, never in pieces (a door
 * without its latch, a word without its vowels): past `soft` only sounds that matter still begin, past `hard` none does,
 * so a huge brawl can never choke the browser.
 */
const VOICES = { soft: 280, hard: 480, matters: 0.2 };
/** When the browser reports it ran out of sound, fewer sources are let in (`cut` of the budget, never under `least`), easing back while it keeps up. */
const STRAIN = { every: 0.5, cut: 0.7, least: 0.3, back: 0.01 };

/** Seconds a source runs on past its envelope, which has reached silence by then. */
const TAIL = 0.02;
/** A slide longer than this (s) is steered per block, not per sample: the steps are too small to hear. */
const SLOW = 0.15;

/**
 * How far ahead the browser renders sound (s). Asked for in seconds: on Windows the named 'balanced' is the same 10 ms as
 * 'interactive', so one late slice of a loaded machine is a crackle. 40 ms keeps it fed; still fine for footsteps and hits.
 */
const OUTPUT: { latency: number; lead: [number, number] } = { latency: 0.04, lead: [0.005, 0.03] };

export class AudioEngine {
  /** Live one-shot sources. */
  private voices = 0;
  /** Share of the source budget this machine can carry now. */
  private capacity = 1;
  private lateSeen = 0;
  private tendAt = 0;
  /** Positioned outputs, shared by importance. */
  readonly emitters: Emitters;
  readonly ctx: AudioContext;
  /** Seconds ahead of the clock that new sounds start (see `now`). */
  private readonly lead: number;
  readonly master: GainNode;
  readonly sfx: GainNode;
  readonly amb: GainNode;
  /** The echo of the space the listener is in (effects and ambience; the music keeps its own hall). */
  readonly room: RoomVerb;
  /** Extra echo of distant effects; follows the effects level (GameAudio sets both). */
  readonly sfxEcho: GainNode;
  readonly noise: AudioBuffer;
  /** Long stereo noise (each side its own) for the beds that surround you: wind, rain, leaves, water. */
  readonly bed: AudioBuffer;
  /** Dulls everything when your head is under water (open at the top of the range otherwise). */
  readonly muffle: BiquadFilterNode;

  constructor() {
    const ctx = new AudioContext({ latencyHint: OUTPUT.latency });
    this.ctx = ctx;
    this.lead = Math.min(OUTPUT.lead[1], Math.max(OUTPUT.lead[0], ctx.baseLatency || 0));
    this.master = ctx.createGain();
    this.master.gain.value = 0.6;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 32;
    const lim = ctx.createDynamicsCompressor();
    // A safety limiter only: set high so a steady score never holds it down and squashes the effects with it.
    lim.threshold.value = -8;
    lim.knee.value = 6;
    lim.ratio.value = 12;
    lim.attack.value = 0.003;
    lim.release.value = 0.2;
    this.muffle = kRate(ctx.createBiquadFilter());
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = ctx.sampleRate / 2;
    this.master.connect(this.muffle);
    this.muffle.connect(hp);
    hp.connect(lim);
    lim.connect(ctx.destination);

    this.noise = this.makePinkNoise(3);
    // Long enough that a steady bed is never heard to loop, and two beds never share a stretch.
    this.bed = this.makePinkNoise(9, 2);
    this.room = new RoomVerb(ctx, this.master);
    this.sfx = this.bus(1, 0.5, this.room.input);
    this.sfxEcho = ctx.createGain();
    this.sfxEcho.connect(this.room.input);
    this.amb = this.bus(0.9, 0.6, this.room.input);
    this.emitters = new Emitters(ctx, this.sfx, this.sfxEcho, this.lead, () => this.floor());
  }

  /** Call every frame: placed sounds keep their place, and the budget follows how well the machine keeps up (Chrome's `playbackStats`; elsewhere it stays full). */
  tend(): void {
    this.emitters.follow();
    const now = this.ctx.currentTime;
    if (now < this.tendAt) return;
    this.tendAt = now + STRAIN.every;
    const late = (this.ctx as { playbackStats?: { underrunEvents?: number } }).playbackStats?.underrunEvents ?? 0;
    this.capacity = late > this.lateSeen ? Math.max(STRAIN.least, this.capacity * STRAIN.cut) : Math.min(1, this.capacity + STRAIN.back);
    this.lateSeen = late;
  }

  /** Times the output ran dry since it began, and the share of the budget now, for the console. */
  get strain(): { late: number; budget: number } {
    return { late: this.lateSeen, budget: this.capacity };
  }

  /** How much a new sound must matter to begin now: nothing while there is room, more in a crowd of sounds. */
  private floor(): number {
    const n = this.live / this.capacity;
    return n >= VOICES.hard ? Infinity : n >= VOICES.soft ? VOICES.matters : 0;
  }

  /** May a source start into `dst` ending at `end`? Keeps its positioned channel taken till then; a sound let in plays all its parts. */
  private admit(dst: AudioNode, end: number): boolean {
    if (!this.emitters.has(dst) && this.live >= VOICES.hard * this.capacity) return false;
    this.emitters.hold(dst, end);
    return true;
  }

  /** Live one-shot sources, for the console. */
  get live(): number {
    return this.voices;
  }

  private bus(level: number, send: number, verb: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = level;
    g.connect(this.master);
    const s = this.ctx.createGain();
    s.gain.value = send;
    g.connect(s);
    s.connect(verb);
    return g;
  }

  private makePinkNoise(seconds: number, channels = 1): AudioBuffer {
    const n = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(channels, n, this.ctx.sampleRate);
    for (let c = 0; c < channels; c++) {
      const d = buf.getChannelData(c);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099;
        b1 = 0.963 * b1 + w * 0.2965;
        b2 = 0.57 * b2 + w * 1.0526;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
      }
      // Crossfade the loop seam.
      const f = 2048;
      for (let i = 0; i < f; i++) {
        const a = i / f;
        const end = n - f + i;
        d[end] = (d[end] ?? 0) * (1 - a) + (d[i] ?? 0) * a;
      }
    }
    return buf;
  }

  /**
   * When a sound asked for now can start. The browser renders several blocks at a time, and while it does the clock the
   * game reads is a few blocks behind: a sound started "now" would begin part-way through its attack, at full level, and
   * click. Starting one output buffer ahead (`OUTPUT.lead` bounds it) lets every attack play from silence.
   */
  get now(): number {
    return this.ctx.currentTime + this.lead;
  }

  private envelope(g: GainNode, t: number, attack: number, level: number, dur: number, hold?: number): void {
    const p = g.gain;
    // A new gain starts at 1, and the browser can start a source a fraction of a sample before t: start it silent.
    p.value = 0;
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(level, t + attack);
    if (hold !== undefined) {
      p.setValueAtTime(level, t + Math.max(attack, dur * hold));
      p.linearRampToValueAtTime(0, t + dur);
    } else {
      p.exponentialRampToValueAtTime(0.0004, t + Math.max(dur, attack + 0.01));
    }
  }

  /** Counts a source while it runs, then takes its nodes out of the graph: left in, they keep being worked through until the browser happens to clean up. */
  private track(src: AudioScheduledSourceNode, last: AudioNode): void {
    this.voices++;
    src.onended = () => {
      this.voices--;
      last.disconnect();
    };
  }

  tone(dst: AudioNode, type: OscillatorType, freq: number, t: number, dur: number, level: number, o: ToneOpts = {}): void {
    if (!(level > 0) || !(freq > 10) || !this.admit(dst, t + dur + TAIL)) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(o.from ?? freq, t);
    if (o.from) osc.frequency.exponentialRampToValueAtTime(freq, t + (o.glide ?? 0.05));
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    if (o.detune) osc.detune.value = o.detune;
    if (o.vibrato || (o.to && dur > SLOW)) kRate(osc);
    if (o.vibrato) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = o.vibratoRate ?? 5.5;
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(freq * o.vibrato, t + 0.25);
      lfo.connect(lg);
      lg.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + TAIL);
    }
    this.envelope(g, t, o.attack ?? 0.005, Math.min(0.25, level), dur, o.hold);
    let head: AudioNode = osc;
    if (o.band) {
      const mouth = ctx.createGain();
      for (const b of o.also ? [o.band, o.also] : [o.band]) {
        const bf = kRate(ctx.createBiquadFilter());
        bf.type = 'bandpass';
        bf.frequency.setValueAtTime(b.freq, t);
        if (b.to) bf.frequency.exponentialRampToValueAtTime(b.to, t + dur);
        bf.Q.value = b.q;
        // A band filter eats level; give some back so shaped voices stay audible.
        const makeup = ctx.createGain();
        makeup.gain.value = (1 + Math.min(4, b.q * 0.5)) * (b === o.also ? o.also.share : 1);
        osc.connect(bf);
        bf.connect(makeup);
        makeup.connect(mouth);
      }
      head = mouth;
    }
    if (o.tremolo) {
      const am = ctx.createGain();
      am.gain.value = 1 - o.tremolo * 0.5;
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = o.tremoloRate ?? 20;
      depth.gain.value = o.tremolo * 0.5;
      lfo.connect(depth);
      depth.connect(am.gain);
      lfo.start(t);
      lfo.stop(t + dur + TAIL);
      head.connect(am);
      head = am;
    }
    head.connect(g);
    g.connect(dst);
    osc.start(t);
    osc.stop(t + dur + TAIL);
    this.track(osc, g);
  }

  burst(dst: AudioNode, t: number, dur: number, level: number, type: BiquadFilterType, freq: number, o: NoiseOpts = {}): void {
    if (!(level > 0) || !this.admit(dst, t + dur + TAIL)) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    // Looped (the seam is crossfaded) so a long burst from a late offset never runs off the end of the noise.
    src.loop = true;
    const f = kRate(ctx.createBiquadFilter());
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = o.q ?? 0.7;
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    const g = ctx.createGain();
    this.envelope(g, t, o.attack ?? 0.004, Math.min(0.35, level), dur, o.hold);
    src.connect(f);
    f.connect(g);
    g.connect(dst);
    this.track(src, g);
    src.start(t, Math.random() * 2, dur + TAIL);
  }

  /** A looping filtered-noise bed whose level and colour can be steered smoothly; `wide` surrounds you instead of sitting in the middle. */
  layer(type: BiquadFilterType, freq: number, q: number, dst: AudioNode, wide = false): { filter: BiquadFilterNode; gain: GainNode } {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    const buf = wide ? this.bed : this.noise;
    src.buffer = buf;
    src.loop = true;
    const filter = kRate(ctx.createBiquadFilter());
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dst);
    src.start(0, Math.random() * buf.duration);
    return { filter, gain };
  }

  /**
   * A positioned output for one sound, placed around the head in 3D (HRTF): `right`, `up`, `ahead` are metres from the
   * listener in its own frame, `open` how clear the way is (0 behind walls: muffled, quieter, more echo), `prio` how much
   * it matters when channels run short. Null when everything playing matters more.
   */
  spatial(right: number, up: number, ahead: number, open = 1, prio = 1, follow?: Placement['follow']): AudioNode | null {
    return this.emitters.take({ right, up, ahead, open, prio, follow });
  }
}
