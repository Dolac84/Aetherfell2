// The art and sound judge: judges a recording from its samples alone: loudness, length, clipping, clicks, a bare beep, drowned by the world, sameness, soundalikes. The pass marks are in SOUND_MARKS
export const SOUND_MARKS = {
  /** Loudness of the loudest 400 ms (LUFS) under which it is as good as off. */
  silent: -80,
  /** Its best band must stand this far over the world's own bed (dB). */
  over: 3,
  /** Peaks over this are held down by the limiter (dBFS). */
  peak: -1,
  /** One sample's jump against the usual jumps round it. */
  click: 14,
  /** Share of a sound in one narrow band, for this many seconds: a bare beep. */
  beep: 0.85, beepSecs: 0.35,
  /** Seconds before it starts. */
  late: 0.15,
} as const;
const RATE = 48000;
const HOP = 2400;
const FFT = 2048;
export const BANDS = 24;

export interface Heard {
  lufs: number;
  peak: number;
  secs: number;
  starts: number;
  /** Where its energy sits (Hz). */
  centre: number;
  /** Loudest jump over its neighbours, and when. */
  click: number;
  clickAt: number;
  beep: number;
  /** Loudness (dB) by 50 ms and band, low to high. */
  map: Float32Array[];
}
function biquad(x: Float32Array, b: readonly number[], a: readonly number[]): Float32Array {
  const y = new Float32Array(x.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  const [b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0] = [...b, ...a];
  for (let i = 0; i < x.length; i++) {
    const v = x[i] as number;
    const o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = o;
    y[i] = o;
  }
  return y;
}
/** The ear's weighting (ITU-R BS.1770 at 48 kHz). */
const heardAs = (x: Float32Array): Float32Array => biquad(biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [-1.69065929318241, 0.73248077421585]), [1, -2, 1], [-1.99004745483398, 0.99007225036621]);
const db = (v: number): number => (v > 1e-12 ? 10 * Math.log10(v) : -120);

const cos = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
const sin = Float64Array.from({ length: FFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / FFT));
/** Power by frequency bin of FFT samples from `at`. */
function power(x: Float32Array, at: number): Float64Array {
  const re = new Float64Array(FFT);
  const im = new Float64Array(FFT);
  for (let i = 0, j = 0; i < FFT; i++) {
    re[j] = (x[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT));
    let m = FFT >> 1;
    while (m >= 1 && j & m) { j ^= m; m >>= 1; }
    j |= m;
  }
  for (let n = 2; n <= FFT; n *= 2) for (let i = 0; i < FFT; i += n) for (let k = 0; k < n / 2; k++) {
    const [c, s] = [cos[(k * FFT) / n] as number, sin[(k * FFT) / n] as number];
    const [p, q] = [i + k, i + k + n / 2];
    const tr = (re[q] as number) * c - (im[q] as number) * s;
    const ti = (re[q] as number) * s + (im[q] as number) * c;
    re[q] = (re[p] as number) - tr; im[q] = (im[p] as number) - ti;
    re[p] = (re[p] as number) + tr; im[p] = (im[p] as number) + ti;
  }
  return Float64Array.from({ length: FFT / 2 }, (_, i) => ((re[i] as number) ** 2 + (im[i] as number) ** 2) / (FFT * FFT * 0.375));
}
/** Band edges, 60 Hz to 16 kHz in even musical steps. */
const EDGE = Array.from({ length: BANDS + 1 }, (_, i) => (60 * (16000 / 60) ** (i / BANDS) * FFT) / RATE);

export function measure(L: Float32Array, R: Float32Array): Heard {
  const [l, r] = [heardAs(L), heardAs(R)];
  const mid = L.map((v, i) => (v + (R[i] as number)) / 2);
  const steps = Math.floor((L.length - FFT) / HOP);
  const e = Array.from({ length: Math.floor(L.length / HOP) }, (_, k) => { let s = 0; for (let i = k * HOP; i < (k + 1) * HOP; i++) s += (l[i] as number) ** 2 + (r[i] as number) ** 2; return s / HOP; });
  let best = 0;
  for (let k = 0; k < e.length; k++) best = Math.max(best, e.slice(k, k + 8).reduce((a, b) => a + b, 0) / 8);
  const loud = e.map((v) => v > Math.max(1e-9, Math.max(...e) * 1e-3));
  const peak = L.reduce((m, v, i) => Math.max(m, Math.abs(v), Math.abs(R[i] as number)), 0);
  let [centre, all, beeps, run, beep, was] = [0, 0, 0, 0, 0, -9];
  const map: Float32Array[] = [];
  for (let k = 0; k < steps; k++) {
    const p = power(mid, k * HOP);
    const bands = new Float32Array(BANDS);
    let [sum, top, at] = [0, 0, 0];
    p.forEach((v, i) => { sum += v; centre += v * i; if (v > top) [top, at] = [v, i]; });
    all += sum;
    for (let b = 0; b < BANDS; b++) { let s = 0; for (let i = Math.floor(EDGE[b] as number); i <= Math.floor(EDGE[b + 1] as number); i++) s += p[i] ?? 0; bands[b] = db(s); }
    map.push(bands);
    let near = 0;
    for (let i = Math.max(0, at - 3); i <= at + 3; i++) near += p[i] ?? 0;
    if (loud[k] && near > sum * SOUND_MARKS.beep && at > 8 && Math.abs(at - was) <= 1) run++;
    else run = 0;
    was = at;
    beeps = Math.max(beeps, run);
  }
  beep = beeps * (HOP / RATE);
  // A click: one jump far over the jumps in the 5 ms before it and after it (an onset stays busy after).
  let [click, clickAt] = [0, 0];
  const W = 240;
  const jump = (i: number): number => Math.abs((mid[i] as number) - 2 * (mid[i - 1] as number) + (mid[i - 2] as number));
  const sums = new Float64Array(mid.length + 1);
  for (let i = 2; i < mid.length; i++) sums[i + 1] = (sums[i] as number) + jump(i);
  for (let i = W + 6; i < mid.length - W - 6; i++) {
    const j = jump(i);
    if (j < peak * 0.05 || j < 2e-4) continue;
    const round = Math.max((sums[i - 4] as number) - (sums[i - 4 - W] as number), (sums[i + 5 + W] as number) - (sums[i + 5] as number)) / W;
    const c = j / Math.max(round, 2e-5);
    if (c > click) [click, clickAt] = [c, i / RATE];
  }
  const first = loud.indexOf(true);
  return { lufs: db(best) - 0.691, peak: 20 * Math.log10(peak || 1e-6), secs: first < 0 ? 0 : (loud.lastIndexOf(true) - first + 1) * (HOP / RATE), starts: Math.max(0, first) * (HOP / RATE), centre: all ? (centre / all) * (RATE / FFT) : 0, click, clickAt, beep, map };
}

/** How unlike two sounds are (dB, by time and band, loudness set aside, only where either is heard). */
export function unlikeSound(a: Heard, b: Heard): number {
  const top = (h: Heard): number => Math.max(...h.map.map((m) => Math.max(...m)));
  const [ta, tb] = [top(a), top(b)];
  let [s, n] = [0, 0];
  const cell = (h: Heard, t: number, k: number, band: number): number => Math.max(-40, (h.map[k]?.[band] ?? -120) - t);
  for (let k = 0; k < 40; k++) for (let i = 0; i < BANDS; i++) {
    const [x, y] = [cell(a, ta, k + Math.round(a.starts / 0.05), i), cell(b, tb, k + Math.round(b.starts / 0.05), i)];
    if (x <= -40 && y <= -40) continue;
    s += Math.abs(x - y);
    n++;
  }
  return n ? s / n : 0;
}
/** How far its best band stands over the bed (dB). */
export function overBed(h: Heard, bed: Heard): number {
  let best = -120;
  for (let i = 0; i < BANDS; i++) {
    const under = bed.map.reduce((x, m) => x + 10 ** ((m[i] as number) / 10), 0) / Math.max(1, bed.map.length);
    for (const m of h.map) best = Math.max(best, (m[i] as number) - db(under));
  }
  return best;
}
export function judgeSound(h: Heard, bed: Heard | null, slack = 1): { numbers: string; bad: string[] } {
  // `slack` over 1 also names what only just passes, so a browser's rounding never turns a known one into a new one.
  const M = SOUND_MARKS;
  const bad: string[] = [];
  const over = bed ? overBed(h, bed) : 99;
  if (h.lufs < M.silent + (slack - 1) * 10) return { numbers: `${h.lufs.toFixed(0)} LUFS`, bad: ['makes no sound'] };
  if (over < M.over + (slack - 1) * 10) bad.push('drowned by the world');
  if (h.peak > M.peak - (slack - 1) * 5) bad.push('hits the limiter');
  if (h.click > M.click / slack) bad.push('clicks');
  if (h.beep >= M.beepSecs / slack) bad.push('a bare beep');
  if (h.starts > M.late / slack) bad.push('starts late');
  return { numbers: `${h.lufs.toFixed(0)} LUFS, peak ${h.peak.toFixed(0)}, ${h.secs.toFixed(2)}s, centre ${h.centre.toFixed(0)} Hz, tone held ${h.beep.toFixed(2)}s, sharpest jump x${h.click.toFixed(0)} at ${h.clickAt.toFixed(2)}s${bed ? `, ${over.toFixed(0)} dB over the world` : ''}`, bad };
}
