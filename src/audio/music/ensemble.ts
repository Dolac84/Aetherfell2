// Sustained voices (strings, fiddle, cello, flute, ocarina, horns, pads) rendered once per whole tone from ensembleData: band-limited tone through a body, several players drifting and vibrating apart, breath or bow noise, then an onset and a crossfaded loop replayed by pitch.
import type { Synth } from './synth';
import { MODEL_RATE, resonate } from './models';
import { ENSEMBLES, RENDER } from './ensembleData';
import type { Ensemble, EnsembleId } from './ensembleData';

const TABLE = 2048;
/** One period of a sine, shared: the tone and the vibrato read it instead of calling Math.sin per sample. */
const SINE = new Float32Array(TABLE);
for (let i = 0; i < TABLE; i++) SINE[i] = Math.sin((2 * Math.PI * i) / TABLE);
const LN2_1200 = Math.LN2 / 1200;
const MASK = TABLE - 1;
const BLOCK = 32;

function rng(seed: number): () => number {
  // State in a typed array: a 32-bit value kept in a closure would not stay a small integer, and the renderer would slow.
  const st = new Int32Array([seed | 0 || 1]);
  return () => {
    let s = st[0] as number;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    st[0] = s;
    return (s >>> 0) / 4294967296;
  };
}

/** Amplitude of harmonic k of a source, before the body. */
function source(e: Ensemble, k: number): number {
  switch (e.source) {
    case 'odd':
      return (k % 2 === 1 ? 1 : 0.15) / k;
    case 'flute':
      return k === 1 ? 1 : k === 2 ? 0.3 : 0.25 / Math.pow(k, 1.8);
    case 'brass':
      return 1 / Math.pow(k, 0.75);
    default:
      return 1 / k;
  }
}

/** The body's response at f: a floor of 1 plus its resonances, rolling off above `top`. */
function body(e: Ensemble, f: number): number {
  let g = 1;
  for (const [fr, q, lvl] of e.body) g += lvl / (1 + q * q * Math.pow(f / fr - fr / f, 2));
  return f > e.top ? g * Math.pow(e.top / f, 2) : g;
}

/** One period of the tone at `freq`, every harmonic below the safe limit, normalised to a peak of 1. */
export function waveTable(e: Ensemble, freq: number, bright: number, rate: number): Float32Array {
  const t = new Float32Array(TABLE);
  const limit = (rate * 0.45) / (1 + e.vibrato[1] / 1200 + e.spread / 1200 + 0.01);
  const tilt = e.tilt + e.brighter * bright;
  for (let k = 1; k * freq < limit && k <= 96; k++) {
    let a = source(e, k) * body(e, k * freq) * Math.pow(10, (tilt * Math.log2(k)) / 20);
    if (e.pos) a *= Math.abs(Math.sin(Math.PI * k * e.pos)) / Math.max(0.2, Math.abs(Math.sin(Math.PI * e.pos)));
    if (a < 1e-4) continue;
    const off = Math.round((((k * 1.7) % (2 * Math.PI)) / (2 * Math.PI)) * TABLE);
    for (let i = 0, j = off; i < TABLE; i++, j = (j + k) & (TABLE - 1)) t[i] = (t[i] ?? 0) + a * (SINE[j] ?? 0);
  }
  let peak = 0;
  for (let i = 0; i < TABLE; i++) peak = Math.max(peak, Math.abs(t[i] ?? 0));
  if (peak > 0) for (let i = 0; i < TABLE; i++) t[i] = (t[i] ?? 0) / peak;
  return t;
}

/** Work buffers for the noise, kept between renders of the same length so a render allocates only what it returns. */
let white = new Float32Array(0);
let band = new Float32Array(0);

export interface EnsembleRender {
  /** One channel, or two for a section that sits wide. */
  data: Float32Array<ArrayBuffer>[];
  loopStart: number;
  loopEnd: number;
}

/** Renders one note: an onset (vibrato yet to bloom, the bow's scratch or the breath's chiff) then a loopable sustain. Pure. */
export function renderEnsemble(id: EnsembleId, freq: number, bright: number, rate = MODEL_RATE, scale = 1): EnsembleRender {
  const e: Ensemble = ENSEMBLES[id];
  const onset = Math.round(rate * RENDER.onset * scale);
  const fade = Math.max(1, Math.round(rate * RENDER.fade * scale));
  const loop = Math.round(rate * RENDER.loop * scale);
  const len = onset + fade + loop;
  const stereo = e.width > 0 && e.players > 1;
  const data = [new Float32Array(len), ...(stereo ? [new Float32Array(len)] : [])];
  const table = waveTable(e, freq, bright, rate);
  const rnd = rng((freq * 100 + bright * 13 + id.length * 7919) | 0);
  const [vRate, vDepth, vDelay] = e.vibrato;
  // Read once: the voices differ in shape, and reading them in the sample loop would be slow.
  const wander = e.drift;
  const lip = e.scoop ?? 0;
  const share = 1 / e.players;
  for (let p = 0; p < e.players; p++) {
    const detune = e.players > 1 ? ((p / (e.players - 1)) * 2 - 1) * e.spread + (rnd() - 0.5) * e.spread * 0.3 : 0;
    const pan = e.players > 1 ? ((p / (e.players - 1)) * 2 - 1) * e.width : 0;
    const gl = Math.cos(((pan + 1) * Math.PI) / 4);
    const gr = Math.sin(((pan + 1) * Math.PI) / 4);
    const vr = vRate * (0.92 + rnd() * 0.16);
    const vd = vDepth * (0.8 + rnd() * 0.4);
    const delay = vDelay * (0.85 + rnd() * 0.3);
    let vph = rnd() * TABLE;
    const vStep = (vr / rate) * TABLE;
    let ph = rnd() * TABLE;
    let drift = 0;
    let driftTo = (rnd() - 0.5) * 2 * wander;
    const left = data[0] as Float32Array;
    const right = data[1];
    const toPhase = (freq / rate) * TABLE;
    const bloomAt = Math.round(delay * rate);
    const bloomStep = 1 / (0.2 * rate);
    const scoopFall = Math.exp(-1 / (0.035 * rate));
    let scoop = 0 - lip;
    let bloom = 0;
    // Pitch, vibrato and pressure move per block of BLOCK samples (a millisecond); the sample loop only reads the table.
    const driftPull = 1 - Math.pow(1 - 0.0004, BLOCK);
    const fallBlock = Math.pow(scoopFall, BLOCK);
    const vBlock = vStep * BLOCK;
    for (let i0 = 0; i0 < len; i0 += BLOCK) {
      if ((i0 & 511) === 0 && rnd() < 0.08) driftTo = (rnd() - 0.5) * 2 * wander;
      drift += (driftTo - drift) * driftPull;
      if (i0 > bloomAt && bloom < 1) bloom = Math.min(1, bloom + bloomStep * BLOCK);
      scoop *= fallBlock;
      vph += vBlock;
      while (vph >= TABLE) vph -= TABLE;
      const vib = SINE[vph | 0] as number;
      // Cents to a ratio: for a few tens of cents, 1 + c + c²/2 (c in nepers) is within a hundredth of a cent of 2^(cents/1200).
      const c = (detune + drift + scoop + vd * bloom * vib) * LN2_1200;
      const inc = toPhase * (1 + c + c * c * 0.5);
      // The bow presses as the hand rocks: loudness breathes a little with the vibrato.
      const amp = (1 + 0.04 * bloom * vib) * share;
      const end = Math.min(len, i0 + BLOCK);
      const al = right ? amp * gl : amp;
      for (let i = i0; i < end; i++) {
        ph += inc;
        if (ph >= TABLE) ph -= TABLE;
        const k = ph | 0;
        const x0 = table[k] as number;
        const y = x0 + ((table[(k + 1) & MASK] as number) - x0) * (ph - k);
        left[i] = (left[i] as number) + y * al;
        if (right) right[i] = (right[i] as number) + y * amp * gr;
      }
    }
  }
  // Breath or bow hair: noise in a band around the pitch, with a burst at the start (scratch, chiff).
  const [lvl, centre, q, burst] = e.noise;
  if (lvl > 0 || burst > 0) {
    if (white.length !== len) {
      white = new Float32Array(len);
      band = new Float32Array(len);
    } else band.fill(0);
    const fall = Math.exp(-1 / (rate * 0.04));
    let b = burst;
    let x = (freq * 7 + 3) | 0 || 1;
    for (let i = 0; i < len; i++, b *= fall) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      white[i] = ((x >>> 0) / 2147483648 - 1) * (lvl + b);
    }
    resonate(white, rate, Math.min(rate * 0.4, freq * centre), q, 1, band);
    for (const ch of data) for (let i = 0; i < len; i++) ch[i] = (ch[i] ?? 0) + (band[i] ?? 0) * 2;
  }
  // Loop: the end of the sustain fades into what came just before the loop's start, so the join is seamless.
  const loopStart = onset + fade;
  const loopEnd = len;
  for (const ch of data) {
    for (let i = 0; i < fade; i++) {
      const w = i / fade;
      const at = loopEnd - fade + i;
      ch[at] = (ch[at] ?? 0) * Math.cos((w * Math.PI) / 2) + (ch[onset + i] ?? 0) * Math.sin((w * Math.PI) / 2);
    }
  }
  let peak = 0;
  for (const ch of data) for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(ch[i] ?? 0));
  if (peak > 0) for (const ch of data) for (let i = 0; i < len; i++) ch[i] = (ch[i] ?? 0) / peak;
  return { data, loopStart: loopStart / rate, loopEnd: loopEnd / rate };
}

interface Rendered {
  buf: AudioBuffer;
  loopStart: number;
  loopEnd: number;
  draft: boolean;
}

/** Rendering time one frame may spend on new tones before notes borrow a neighbour's render (ms). */
const FRAME_MS = 4;
/**
 * Throwaway renders made between the first frames, short then longer, so the renderer is compiled before a real note
 * needs it (a cold first render takes tens of milliseconds; a warm one one to three).
 */
const WARM = [0.3, 0.2, 0.1, 0.05, 0.02];
const BORROW = [2, -2, 4, -4];
/** A busy frame makes a short draft of a missing tone (about a third of the work), a frame before warming a tiny one; the full one follows between frames. */
const DRAFT = 0.35;
const COLD_DRAFT = 0.12;

/**
 * Cached renders, one per voice, whole tone and two brightnesses; a note in between is a nudge of playback rate.
 * A busy frame borrows a render a tone or two away and leaves the right one for `idle()` to make between frames.
 */
export class EnsembleBank {
  private cache = new Map<string, Rendered>();
  private queue: [EnsembleId, number, number][] = [];
  private spent = 0;
  private warm = WARM.length * Object.keys(ENSEMBLES).length;
  constructor(
    private ctx: BaseAudioContext,
    private cap = 56,
  ) {}

  get(id: EnsembleId, freq: number, bright: number): Rendered & { rate: number } {
    const midi = 69 + 12 * Math.log2(freq / 440);
    const root = Math.round(midi / 2) * 2;
    const b = bright > 0.55 ? 1 : 0;
    let hit = this.take(id, root, b);
    let at = root;
    if (!hit && this.spent >= FRAME_MS) {
      for (const d of BORROW) {
        hit = this.take(id, root + d, b);
        if (hit) {
          at = root + d;
          this.later(id, root, b);
          break;
        }
      }
    }
    if (!hit) {
      const busy = this.warm > 0 || this.spent >= FRAME_MS;
      hit = this.make(id, root, b, this.warm > 0 ? COLD_DRAFT : busy ? DRAFT : 1);
      if (busy) this.later(id, root, b);
    }
    return { ...hit, rate: Math.pow(2, (midi - at) / 12) };
  }

  /** Between frames: make queued tones within `ms`, and open the next frame's budget. */
  idle(ms = 2): void {
    this.spent = 0;
    if (!this.queue.length && !this.warm) return;
    const until = performance.now() + ms;
    const ids = Object.keys(ENSEMBLES) as EnsembleId[];
    while (this.warm > 0 && performance.now() < until) {
      this.warm--;
      renderEnsemble(ids[this.warm % ids.length] as EnsembleId, this.warm % 3 ? 207.65 : 220, this.warm % 2 ? 0.85 : 0.3, MODEL_RATE, WARM[Math.floor(this.warm / ids.length)]);
    }
    if (this.warm > 0) return;
    while (this.queue.length && performance.now() < until) {
      const [id, root, b] = this.queue.shift() as [EnsembleId, number, number];
      if (this.cache.get(`${id}|${root}|${b}`)?.draft !== false) this.make(id, root, b, 1);
    }
    this.spent = 0;
  }

  private take(id: EnsembleId, root: number, b: number): Rendered | undefined {
    const key = `${id}|${root}|${b}`;
    const hit = this.cache.get(key);
    if (hit) {
      this.cache.delete(key);
      this.cache.set(key, hit);
    }
    return hit;
  }

  private later(id: EnsembleId, root: number, b: number): void {
    if (this.queue.length < 16 && this.cache.get(`${id}|${root}|${b}`)?.draft !== false && !this.queue.some((q) => q[0] === id && q[1] === root && q[2] === b)) this.queue.push([id, root, b]);
  }

  private make(id: EnsembleId, root: number, b: number, scale: number): Rendered {
    const t = performance.now();
    const r = renderEnsemble(id, 440 * Math.pow(2, (root - 69) / 12), b ? 0.85 : 0.3, MODEL_RATE, scale);
    const buf = this.ctx.createBuffer(r.data.length, r.data[0]?.length ?? 1, MODEL_RATE);
    r.data.forEach((d, c) => buf.copyToChannel(d, c));
    const hit = { buf, loopStart: r.loopStart, loopEnd: r.loopEnd, draft: scale < 1 };
    this.cache.delete(`${id}|${root}|${b}`);
    if (this.cache.size >= this.cap) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(`${id}|${root}|${b}`, hit);
    this.spent += performance.now() - t;
    return hit;
  }
}

/** Envelope at playback: attack, decay, sustain level and release (seconds), as the old oscillator patches had. */
export interface Swell {
  a: number;
  d: number;
  s: number;
  r: number;
}

/** A rendered voice sounding into `dst` from `t` to `end`: one looping buffer source, a fraction of the cost of an oscillator stack. */
export function sustain(s: Synth, dst: AudioNode, id: EnsembleId, t: number, end: number, freq: number, bright: number): void {
  const { buf, loopStart, loopEnd, rate } = s.ensembles.get(id, freq, bright);
  const src = s.buffer(buf, t, end, dst);
  src.loop = true;
  src.loopStart = loopStart;
  src.loopEnd = loopEnd;
  src.playbackRate.value = rate;
}

/** Plays a rendered voice through one swell. */
export function playEnsemble(s: Synth, out: AudioNode, id: EnsembleId, t: number, freq: number, dur: number, peak: number, bright: number, env: Swell): void {
  const g = s.ctx.createGain();
  g.connect(out);
  const end = s.adsr(g.gain, t, dur, peak, env.a, env.d, env.s, env.r);
  sustain(s, g, id, t, end, freq, bright);
}
