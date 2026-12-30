// What a rendered sound is: the plain data that crosses between the bank (soundBank.ts), the renderers and a worker core.

/** Finished samples: one channel, or two for a section that sits wide; `loop` when the end joins back to a held part. */
export interface Rendered {
  data: Float32Array<ArrayBuffer>[];
  /** Samples a second. */
  rate: number;
  /** Seconds the held part starts and ends at. */
  loop?: [number, number];
  /** Multiply by this and the sound's loudest moment is at the common loudness (1 = 0 dB, as the ear weighs it). */
  even: number;
}

/** One sound to make: which recipe, its pitch (Hz), the soft (0) or loud (1) way of playing it, and which take. */
export interface SoundAsk {
  id: string;
  freq: number;
  loud: 0 | 1;
  take: number;
  /** Shorter held part, for a machine that must make it between frames. */
  brief?: boolean;
}

/** Repeatable randomness in 0..1. State in a typed array: a 32-bit value in a closure would not stay a small integer, and renders would slow. */
export function rng(seed: number): () => number {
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

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h;
}

/** Scales to a peak of 1 and fades the last moment, so a sound never ends on a click. */
export function finish(data: Float32Array[], rate: number, fade = 0.03): void {
  let peak = 0;
  for (const ch of data) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i] as number));
  for (const ch of data) {
    if (peak > 0) for (let i = 0; i < ch.length; i++) ch[i] = (ch[i] as number) / peak;
    const n = Math.min(ch.length, Math.round(rate * fade));
    for (let i = 0; i < n; i++) ch[ch.length - 1 - i] = (ch[ch.length - 1 - i] as number) * (i / n);
  }
}

/** How much shorter `x` may be with nothing audible lost (its tail under -66 dB of the peak). */
export function heardLength(x: Float32Array): number {
  let n = x.length;
  while (n > 64 && Math.abs(x[n - 1] as number) < 0.001) n--;
  return n;
}

/**
 * The gain that brings a sound's loudest 400 ms to 0 dB as the ear weighs it (K-weighting), so every recipe, pitch
 * and take comes out even and none needs trimming by hand. A one-channel sound plays from both speakers.
 */
export function evenGain(data: Float32Array[], rate: number, from: number): number {
  const win = Math.round(rate * 0.4);
  const hop = win >> 2;
  const len = (data[0] as Float32Array).length - from;
  const power = new Float64Array(Math.ceil(len / hop) + 4);
  const shelf = weigh(rate, 1681.97, 0.7071752, Math.pow(10, 3.99984 / 20));
  const low = weigh(rate, 38.135, 0.5003, 0);
  for (const ch of data) {
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const x = ch[from + i] as number;
      const y = shelf[0] * x + a1;
      a1 = shelf[1] * x - shelf[3] * y + a2;
      a2 = shelf[2] * x - shelf[4] * y;
      const z = low[0] * y + b1;
      b1 = low[1] * y - low[3] * z + b2;
      b2 = low[2] * y - low[4] * z;
      const k = (i / hop) | 0;
      power[k] = (power[k] as number) + z * z;
    }
  }
  let most = 0;
  for (let k = 0; k * hop < len; k++) most = Math.max(most, (power[k] as number) + (power[k + 1] as number) + (power[k + 2] as number) + (power[k + 3] as number));
  const heard = Math.min(win, len);
  // A held sound shorter than the window still fills it (it loops); a hit does not.
  const over = from > 0 ? heard : win;
  return most > 0 ? 1 / Math.sqrt((most / over) * (data.length === 1 ? 2 : 1)) : 0;
}

/** A biquad: a high shelf of gain `g`, or with g = 0 a highpass. [b0, b1, b2, a1, a2]. */
function weigh(rate: number, f: number, q: number, g: number): [number, number, number, number, number] {
  const k = Math.tan((Math.PI * f) / rate);
  const a0 = 1 + k / q + k * k;
  const a1 = (2 * (k * k - 1)) / a0;
  const a2 = (1 - k / q + k * k) / a0;
  if (g === 0) return [1, -2, 1, a1, a2];
  const vb = Math.pow(g, 0.4996667741545416);
  return [(g + (vb * k) / q + k * k) / a0, (2 * (k * k - g)) / a0, (g - (vb * k) / q + k * k) / a0, a1, a2];
}
