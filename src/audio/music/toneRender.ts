// Renders one note of a held voice (data in tones.ts): band-limited tone through a body, players drifting and vibrating apart, breath or bow, an onset that opens and a held part that loops.
import { RENDER, TONES, type Resonance, type Tone, type ToneId } from './tones';
import { type Rendered, evenGain, finish, hash, rng } from './soundTypes';

const TABLE = 2048;
const MASK = TABLE - 1;
/** One period of a sine, shared: the tone and the vibrato read it instead of calling Math.sin per sample. */
const SINE = new Float32Array(TABLE);
for (let i = 0; i < TABLE; i++) SINE[i] = Math.sin((2 * Math.PI * i) / TABLE);
const LN2_1200 = Math.LN2 / 1200;
/** Pitch, vibrato and pressure move once per block (a millisecond); the sample loop only reads the tables. */
const BLOCK = 32;

/** Amplitude of harmonic k of a source, before the body. */
function source(kind: Tone['source'], k: number): number {
  switch (kind) {
    case 'odd':
      return (k % 2 === 1 ? 1 : Math.min(0.6, 0.06 * k)) / k;
    case 'flute':
      return k === 1 ? 1 : k === 2 ? 0.3 : 0.25 / Math.pow(k, 1.8);
    case 'brass':
      return 1 / Math.pow(k, 0.75);
    case 'reed':
      return (k === 1 ? 0.6 : 1) / Math.pow(k, 0.7);
    case 'throat':
      return 1 / Math.pow(k, 1.35);
    case 'sine':
      return k === 1 ? 1 : 0;
    default:
      return 1 / k;
  }
}

/** The body's response at f: what always passes plus its resonances, rolling off above `top`, uneven in the grain. */
function response(t: Tone, shape: readonly Resonance[], f: number, pitch: number, seed: number): number {
  let g = t.floor ?? 1;
  shape.forEach(([at, q, lvl], i) => {
    // A singer opens the mouth on high notes, so the lowest resonance never falls below the note itself.
    const fr = i === 0 && t.source === 'throat' ? Math.max(at, pitch * 1.05) : at;
    g += lvl / (1 + q * q * Math.pow(f / fr - fr / f, 2));
  });
  if (f > t.top) g *= Math.pow(t.top / f, 2);
  if (t.grain) {
    const x = Math.log2(f);
    g *= Math.pow(10, (t.grain * 0.6 * (Math.sin(x * 125 + seed) + Math.sin(x * 71 + seed * 1.7) + Math.sin(x * 29 + seed * 2.3))) / 20);
  }
  return g;
}

/** One period of the tone at `freq` with its body heard `cents` away: every harmonic below the safe limit. */
function waveTable(t: Tone, freq: number, loud: number, rate: number, cents: number, dull: number, seed: number): Float32Array {
  const out = new Float32Array(TABLE);
  const limit = (rate * 0.45) / (1 + (t.vibrato[1] + t.spread + t.drift) / 1200 + 0.01);
  const tilt = t.tilt + t.brighter * loud - dull;
  const shape = loud > 0.5 && t.open ? t.open : t.body;
  const off = Math.pow(2, cents / 1200);
  for (let k = 1; k * freq < limit && k <= 96; k++) {
    let a = source(t.source, k) * response(t, shape, k * freq * off, freq, seed) * Math.pow(10, (tilt * Math.log2(k)) / 20);
    if (t.pos) a *= Math.abs(Math.sin(Math.PI * k * t.pos)) / Math.max(0.2, Math.abs(Math.sin(Math.PI * t.pos)));
    if (a < 1e-4) continue;
    const phase = Math.round((((k * k * 1.7) % (2 * Math.PI)) / (2 * Math.PI)) * TABLE);
    for (let i = 0, j = phase; i < TABLE; i++, j = (j + k) & MASK) out[i] = (out[i] as number) + a * (SINE[j] as number);
  }
  return out;
}

interface Player {
  ratio: number;
  level: number;
  pan: number;
  detune: number;
  /** Plays the pure tone (what rings along above the note) rather than the voice's own. */
  pure: boolean;
}

/** The players of one note and what sounds along with them. */
function seats(t: Tone, rnd: () => number): Player[] {
  const out: Player[] = [];
  for (let p = 0; p < t.players; p++) {
    const at = t.players > 1 ? (p / (t.players - 1)) * 2 - 1 : 0;
    // Seats are not in order of tuning, or the sharp players would all sit on one side.
    const seat = t.players > 2 ? (((p * 3) % t.players) / (t.players - 1)) * 2 - 1 : at;
    out.push({ ratio: 1, level: 1 / Math.sqrt(t.players), pan: seat * t.width, detune: at * t.spread + (rnd() - 0.5) * t.spread * 0.3, pure: false });
  }
  for (const [ratio, level] of t.along ?? []) out.push({ ratio, level, pan: (rnd() - 0.5) * t.width, detune: (rnd() - 0.5) * 3, pure: ratio > 1 });
  return out;
}

/** Adds one player to the channels. Its own function, with plain numbers only, so the engine keeps the inner loop fast. */
function perform(t: Tone, p: Player, tables: readonly Float32Array[], freq: number, rate: number, left: Float32Array, right: Float32Array | null, rnd: () => number): void {
  const [vRate, vDepth, vDelay] = t.vibrato;
  const [scoopBy, scoopIn] = t.scoop ?? [0, 0.03];
  const [shakeRate, shakeDepth] = t.tremble ?? [0, 0];
  const len = left.length;
  const [low, high, dull] = p.pure ? [SINE, SINE, SINE] : [tables[0] as Float32Array, tables[1] as Float32Array, tables[2] as Float32Array];
  const gl = right ? Math.cos(((p.pan + 1) * Math.PI) / 4) * p.level : p.level;
  const gr = Math.sin(((p.pan + 1) * Math.PI) / 4) * p.level;
  const wander = p.pure ? t.drift * 0.4 : t.drift;
  const vStep = ((vRate * (0.92 + rnd() * 0.16)) / rate) * TABLE * BLOCK;
  const vd = p.ratio === 1 ? vDepth * (0.8 + rnd() * 0.4) : 0;
  const bloomAt = Math.round(vDelay * (0.85 + rnd() * 0.3) * rate);
  const bloomStep = BLOCK / (0.2 * rate);
  const shakeStep = ((shakeRate * (0.94 + rnd() * 0.12)) / rate) * TABLE * BLOCK;
  const scoopFall = Math.exp(-BLOCK / (scoopIn * rate));
  const openFall = t.opens ? Math.exp(-BLOCK / (t.opens * rate)) : 0;
  const driftPull = 1 - Math.pow(1 - 0.0004, BLOCK);
  const toPhase = ((freq * p.ratio) / rate) * TABLE;
  let vph = rnd() * TABLE, sph = rnd() * TABLE, ph = rnd() * TABLE;
  let drift = 0, driftTo = (rnd() - 0.5) * 2 * wander;
  let hue = 0.5, hueTo = rnd();
  let scoop = -scoopBy * (0.7 + rnd() * 0.6);
  let bloom = 0, shut = t.opens ? 1 : 0;
  for (let i0 = 0; i0 < len; i0 += BLOCK) {
    if ((i0 & 511) === 0 && rnd() < 0.08) {
      driftTo = (rnd() - 0.5) * 2 * wander;
      hueTo = rnd();
    }
    drift += (driftTo - drift) * driftPull;
    hue += (hueTo - hue) * driftPull;
    if (i0 > bloomAt && bloom < 1) bloom = Math.min(1, bloom + bloomStep);
    scoop *= scoopFall;
    shut *= openFall;
    vph += vStep;
    if (vph >= TABLE) vph -= TABLE;
    sph += shakeStep;
    if (sph >= TABLE) sph -= TABLE;
    const vib = (SINE[vph | 0] as number) * bloom;
    // Cents to a ratio: for a few tens of cents, 1 + c + c²/2 (c in nepers) is within a hundredth of a cent of 2^(cents/1200).
    const c = (p.detune + drift + scoop + vd * vib) * LN2_1200;
    const inc = toPhase * (1 + c + c * c * 0.5);
    // The hand presses as it rocks, so loudness breathes with the vibrato; the bow's or lips' own unsteadiness turns the colour.
    const amp = (1 + 0.06 * vib) * (1 - shakeDepth * (0.5 + 0.5 * (SINE[sph | 0] as number)));
    const w1 = Math.max(0, Math.min(1, hue * 0.6 + 0.2 + 0.4 * vib)) * (1 - shut);
    const w2 = shut;
    const w0 = 1 - w1 - w2;
    const al = amp * gl;
    const ar = amp * gr;
    const end = Math.min(len, i0 + BLOCK);
    for (let i = i0; i < end; i++) {
      ph += inc;
      if (ph >= TABLE) ph -= TABLE;
      const k = ph | 0;
      const n = (k + 1) & MASK;
      const u = ph - k;
      const y = ((low[k] as number) * (1 - u) + (low[n] as number) * u) * w0 + ((high[k] as number) * (1 - u) + (high[n] as number) * u) * w1 + (w2 > 0.001 ? (dull[k] as number) * w2 : 0);
      left[i] = (left[i] as number) + y * al;
      if (right) right[i] = (right[i] as number) + y * ar;
    }
  }
}

/** Breath or bow hair: noise in a band around the pitch, with a burst at the start (scratch, chiff). */
function breathe(t: Tone, freq: number, rate: number, out: Float32Array, gain: number, rnd: () => number): void {
  const [lvl, centre, q, start] = t.noise;
  if (lvl <= 0 && start <= 0) return;
  const w = (2 * Math.PI * Math.min(rate * 0.4, freq * centre)) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const b0 = alpha / (1 + alpha);
  const a1 = (-2 * Math.cos(w)) / (1 + alpha);
  const a2 = (1 - alpha) / (1 + alpha);
  // Evened for the band's width, so a level means the same on a low note as on a high one.
  const k = gain * 2.2 * Math.sqrt(0.35 / Math.max(0.02, Math.sin(w) / q));
  const fall = Math.exp(-1 / (rate * 0.04));
  let b = start, gust = 1, gustTo = 1;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < out.length; i++) {
    if ((i & 1023) === 0) gustTo = 0.7 + rnd() * 0.6;
    gust += (gustTo - gust) * 0.001;
    b *= fall;
    const x = (rnd() * 2 - 1) * (lvl * gust + b);
    const y = b0 * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = (out[i] as number) + y * k;
  }
}

/** Renders one note. The soft and the loud way share every wobble, so a player can fade from one to the other as a note swells. Pure. */
export function renderTone(id: ToneId, freq: number, loud: 0 | 1, brief = false): Rendered {
  const t: Tone = TONES[id];
  // A voice with nothing up high is kept at a lower rate: the same sound in less memory.
  const rate = t.top <= 2000 ? 16000 : t.top <= 6500 ? 24000 : 32000;
  const onset = Math.round(rate * RENDER.onset);
  const fade = Math.round(rate * RENDER.fade);
  const len = onset + fade + Math.round(rate * RENDER.loop * (brief ? RENDER.brief : 1));
  const seed = hash(id);
  const rnd = rng((seed ^ Math.round(freq * 100)) | 0);
  const stereo = t.width > 0;
  const data = [new Float32Array(len), ...(stereo ? [new Float32Array(len)] : [])];
  const swing = Math.max(6, t.vibrato[1]);
  const wood = (seed >>> 8) % 100;
  const tables = [waveTable(t, freq, loud, rate, -swing, 0, wood), waveTable(t, freq, loud, rate, swing, 0, wood), waveTable(t, freq, loud, rate, 0, 7, wood)];
  let peak = 0;
  for (const v of tables[0] as Float32Array) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (const w of tables) for (let i = 0; i < TABLE; i++) w[i] = (w[i] as number) / peak;
  for (const p of seats(t, rnd)) perform(t, p, tables, freq, rate, data[0] as Float32Array, data[1] ?? null, rnd);
  for (const ch of data) breathe(t, freq, rate, ch, stereo ? 0.7 : 1, rnd);
  // The end of the held part fades into what came just before its start, so the join is seamless.
  for (const ch of data) {
    for (let i = 0; i < fade; i++) {
      const w = ((i / fade) * Math.PI) / 2;
      const at = len - fade + i;
      ch[at] = (ch[at] as number) * Math.cos(w) + (ch[onset + i] as number) * Math.sin(w);
    }
  }
  finish(data, rate, 0);
  return { data, rate, loop: [(onset + fade) / rate, len / rate], even: evenGain(data, rate, onset) };
}
