// Renders one stroke of a drum, shaker or cymbal (data in drums.ts): ringing modes, noise of the hand, wires, sheet metal and small collisions.
import { DRUMS, type Drum } from './drums';
import { type Rendered, type SoundAsk, evenGain, finish, hash, heardLength, rng } from './soundTypes';

const RATE = 32000;
const BLOCK = 32;
const TAU = 2 * Math.PI;

type Rnd = () => number;

/** How much of a blow lasting `ms` reaches a mode at f: the spectrum of a half-sine push. */
function reach(f: number, ms: number): number {
  const x = (f * ms) / 1000;
  const d = 1 - 4 * x * x;
  // Past its first gap the spectrum falls as 1/f²; its ripple would only make takes of a drum differ in kind.
  return x < 1 ? (Math.abs(d) < 1e-3 ? Math.PI / 4 : Math.abs(Math.cos(Math.PI * x) / d)) * (1 - x * 0.5) + x * 0.1 : 0.15 / (x * x);
}

/** One ringing mode, its pitch settling from the blow. */
function ring(out: Float32Array, at: number, rate: number, f: number, amp: number, secs: number, sag: number, settle: number): void {
  if (f > rate * 0.45 || amp < 1e-4) return;
  let bend = sag;
  const relax = Math.exp(-BLOCK / (rate * Math.max(0.005, settle) * 0.45));
  const fall = Math.exp(-6.9 / (secs * rate));
  let re = 0, im = amp;
  for (let i0 = at; i0 < out.length; i0 += BLOCK) {
    const w = (TAU * f * (1 + bend)) / rate;
    const c = Math.cos(w) * fall;
    const s = Math.sin(w) * fall;
    bend *= relax;
    const end = Math.min(out.length, i0 + BLOCK);
    for (let i = i0; i < end; i++) {
      out[i] = (out[i] as number) + re;
      const r = re * c + im * s;
      im = im * c - re * s;
      re = r;
    }
    if (re * re + im * im < 1e-9) return;
  }
}

/** Noise through one resonance, under a quick rise and an even fall. */
function burst(out: Float32Array, at: number, rate: number, f: number, q: number, amp: number, secs: number, rise: number, rnd: Rnd, follow?: Float32Array): void {
  const w = (TAU * Math.min(f, rate * 0.42)) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const b0 = alpha / (1 + alpha);
  const a1 = (-2 * Math.cos(w)) / (1 + alpha);
  const a2 = (1 - alpha) / (1 + alpha);
  // A narrow band passes less noise: evened out so `amp` means the same at any width.
  const k = amp * Math.sqrt(2.2 / Math.max(0.02, Math.sin(w) / q)) * 0.5;
  const up = Math.max(1, Math.round(rise * rate));
  const fall = Math.exp(-3 / (secs * rate));
  let e = 1, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const n = Math.min(out.length - at, Math.round(up + secs * rate * 3));
  for (let i = 0; i < n; i++) {
    const x = rnd() * 2 - 1;
    const y = b0 * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    if (i > up) e *= fall;
    const g = (i < up ? i / up : e) * (follow ? (follow[i] as number) : 1);
    out[at + i] = (out[at + i] as number) + y * k * g;
  }
}

/** Sheet metal: many modes strewn over the spectrum, the high ones fed late from the low, as in a real plate. */
function sheet(out: Float32Array, at: number, rate: number, m: NonNullable<Drum['metal']>, contact: number, loud: number, seed: number, rnd: Rnd, rolled: boolean): void {
  // The plate is the same one every time (seed); only where it is hit changes (rnd).
  const plate = rng(seed);
  const span = Math.log(m.hi / m.lo);
  const len = out.length - at;
  const push = rolled ? new Float32Array(len) : null;
  if (push) for (let i = 0; i < len; i++) push[i] = (rnd() * 2 - 1) * (rnd() < 0.02 ? 6 : 1);
  for (let k = 0; k < m.n; k++) {
    const x = (k + plate() * 0.9) / m.n;
    const f = m.lo * Math.exp(span * Math.pow(x, 0.8));
    const strength = (0.35 + plate() * 0.65) * (0.6 + rnd() * 0.8);
    if (f > rate * 0.45) continue;
    const secs = m.secs * Math.pow(m.lo / f, 0.28) * (0.7 + plate() * 0.6);
    const dark = Math.pow(m.lo / f, (m.dark ?? 0) * (1.5 - loud));
    const amp = (m.level * strength * dark * (contact > 0 ? reach(f, contact * 0.2) : 1)) / Math.sqrt(m.n);
    const r = Math.exp(-6.9 / (secs * rate));
    const w = (TAU * f) / rate;
    const a1 = 2 * r * Math.cos(w);
    const a2 = -r * r;
    const slow = (m.bloom ?? 0) * (0.3 + 1.4 * x);
    const climb = slow > 0 ? Math.exp(-BLOCK / (slow * rate)) : 0;
    let shy = 1;
    let y1 = push ? 0 : amp * Math.sin(w), y2 = 0;
    const drive = push ? amp * Math.sin(w) * 0.2 : 0;
    for (let i0 = 0; i0 < len; i0 += BLOCK) {
      const g = 1 - shy;
      shy *= climb;
      const end = Math.min(len, i0 + BLOCK);
      for (let i = i0; i < end; i++) {
        const y = a1 * y1 + a2 * y2 + (push ? (push[i] as number) * drive : 0);
        y2 = y1;
        y1 = y;
        out[at + i] = (out[at + i] as number) + y * g;
      }
      if (!push && y1 * y1 + y2 * y2 < 1e-12) break;
    }
  }
}

/** Beads, jingles and links: each collision rings one small body, thinning out as the energy goes. */
function collide(out: Float32Array, at: number, rate: number, g: NonNullable<Drum['grains']>, loud: number, rnd: Rnd): void {
  for (let k = 0; k < g.n; k++) {
    const u = g.run ? k / (g.n - 1) : 0;
    const when = g.run ? u * g.over * (0.94 + rnd() * 0.12) : Math.pow(rnd(), 1.6) * g.over;
    const [first, last] = [g.at[0] as number, g.at[g.at.length - 1] as number];
    const base = g.run ? first * Math.pow(last / first, u) : (g.at[Math.floor(rnd() * g.at.length)] as number);
    const f = base * (0.96 + rnd() * 0.08);
    const swell = g.run ? 0.5 + 0.5 * Math.sin(Math.PI * (0.15 + u * 0.8)) : Math.exp((-2.2 * when) / g.over);
    const amp = g.level * swell * (0.3 + rnd() * 0.7) * (f > 6000 ? 0.6 + 0.4 * loud : 1);
    const start = at + Math.round(when * rate);
    ring(out, start, rate, f, amp, g.secs * (0.6 + rnd() * 0.8), 0, 1);
    if (g.secs > 0.03) ring(out, start, rate, f * (1.47 + rnd() * 0.1), amp * 0.5, g.secs * 0.6, 0, 1);
  }
}

/** One stroke of `ask.id`: soft or loud, one of its takes. Pure, so any core can make it. */
export function renderDrum(ask: SoundAsk): Rendered {
  const d = (DRUMS as Record<string, Drum>)[ask.id] as Drum;
  const rate = d.rate ?? RATE;
  const loud = ask.loud ? 1 : 0.35;
  const seed = hash(ask.id);
  const rnd = rng(seed + ask.take * 7919 + ask.loud * 104729);
  const hz = d.pitched ? ask.freq : d.hz;
  const secs = d.held ? d.secs + 0.5 : d.secs;
  const out = new Float32Array(Math.round(rate * secs));
  // A light stroke rests longer on the skin, so it is duller as well as quieter.
  const contact = (d.contact ?? 0) * (ask.loud ? 1 : 1.7);
  for (const [t, level] of d.blows ?? [[0, 1]]) {
    const again = d.blows !== undefined;
    const at = Math.round(rate * (again && t > 0 ? t * (0.85 + rnd() * 0.3) : t));
    const force = level * (again ? 0.8 + rnd() * 0.4 : 1);
    const tune = again ? 0.93 + rnd() * 0.14 : 1;
    const body = new Float32Array(out.length - at);
    for (const [ratio, lvl, s] of d.modes ?? []) {
      const f = hz * ratio * tune;
      // Where the blow lands decides which modes it wakes.
      const amp = lvl * reach(f, contact) * (ratio === 1 ? 1 : 0.65 + rnd() * 0.7);
      const twin = (d.twin ?? 0) * (0.5 + rnd());
      const sag = (d.sag ?? 0) * loud;
      ring(body, 0, rate, f, amp * (twin ? 0.62 : 1), s * (0.9 + rnd() * 0.2), sag, d.settle ?? 0.05);
      if (twin) ring(body, 0, rate, f * (1 + twin), amp * 0.45, s * (0.8 + rnd() * 0.3), sag, d.settle ?? 0.05);
    }
    if (d.wires) {
      // The wires leap when the skin does, and rattle on after it.
      const [f, lvl, s] = d.wires;
      const follow = new Float32Array(body.length);
      let e = 0;
      for (let i = 0; i < body.length; i++) {
        e = Math.max(Math.abs(body[i] as number), e * 0.9992);
        follow[i] = 0.25 + Math.min(1, e);
      }
      burst(body, Math.round(rate * 0.002), rate, f, 0.5, lvl * (0.5 + 0.5 * loud), s * (0.6 + 0.4 * loud), 0.002, rnd, follow);
      burst(body, Math.round(rate * 0.004), rate, f * 1.8, 0.7, lvl * 0.6 * loud, s * 0.7, 0.001, rnd, follow);
    }
    for (const [f, q, lvl, s, rise] of d.noise ?? []) burst(body, 0, rate, f * (0.9 + rnd() * 0.2), q, lvl * (0.45 + 0.55 * loud), s, rise ?? 0.0006, rnd);
    if (d.metal) sheet(body, 0, rate, d.metal, contact, loud, seed, rnd, d.held === true);
    if (d.grains) collide(body, 0, rate, d.grains, loud, rnd);
    for (let i = 0; i < body.length; i++) out[at + i] = (out[at + i] as number) + (body[i] as number) * force;
  }
  if (!d.held) {
    finish([out], rate, 0.02);
    const data = out.slice(0, heardLength(out));
    return { data: [data], rate, even: evenGain([data], rate, 0) };
  }
  // Drawn out: the end fades into what comes before the held part, so the join is not heard.
  const skip = Math.round(rate * 0.3);
  const fade = Math.round(rate * 0.2);
  for (let i = 0; i < fade; i++) {
    const w = ((i / fade) * Math.PI) / 2;
    const at = out.length - fade + i;
    out[at] = (out[at] as number) * Math.cos(w) + (out[skip + i] as number) * Math.sin(w);
  }
  const held = out.slice(skip + fade);
  finish([held], rate, 0);
  return { data: [held], rate, loop: [0, held.length / rate], even: evenGain([held], rate, 1) };
}
