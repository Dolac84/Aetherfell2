// The one year clock: everything that cares how warm, light, wet or white the season is asks here, by the day and the hour
import type { RealmId, SeasonDef, YearClock } from '../types';
import { TURNS, TURN_IDS, YEAR } from './year';

const TAU = Math.PI * 2;
const frac = (v: number): number => v - Math.floor(v);

/** Where in the year it is, 0 (the first day of spring) .. 1. */
export function yearPhase(w: YearClock): number {
  return frac((w.day - 1 + w.time) / YEAR.days + YEAR.start);
}

/** How much warmer (+) or colder (-) than the land's own warmth the season makes the air. */
export function seasonWarmth(w: YearClock): number {
  const s = Math.sin(TAU * (yearPhase(w) - YEAR.warm.lag));
  return s > 0 ? s * YEAR.warm.up : s * YEAR.warm.down;
}

/** The same swing as -1 (depth of winter) .. 1 (height of summer), for rules that lean on the season itself. */
export function summerness(w: YearClock): number {
  return Math.sin(TAU * (yearPhase(w) - YEAR.warm.lag));
}

/** How far the sun's path is raised (+, long days) or sunk (-, long nights), as a share of its height. */
export function sunLift(w: YearClock): number {
  return YEAR.light * Math.sin(TAU * yearPhase(w));
}

/** Added to how wet the drifting air is. */
export function seasonWet(w: YearClock): number {
  const p = yearPhase(w);
  return -YEAR.wet.swing * Math.cos(TAU * 2 * (p - 0.375)) - YEAR.wet.summer * Math.max(0, Math.sin(TAU * (p - YEAR.warm.lag)));
}

export function seasonOf(w: YearClock): SeasonDef {
  const p = yearPhase(w);
  let at = YEAR.seasons[YEAR.seasons.length - 1] as SeasonDef;
  for (const s of YEAR.seasons) if (p >= s.from) at = s;
  return at;
}

/** "early spring", "midwinter"...: the season and how far on it is. */
export function seasonName(w: YearClock): string {
  const s = seasonOf(w);
  const i = YEAR.seasons.indexOf(s);
  const to = YEAR.seasons[i + 1]?.from ?? 1;
  const k = (yearPhase(w) - s.from) / (to - s.from);
  return k < 1 / 3 ? `early ${s.name}` : k < 2 / 3 ? `mid${s.name === 'spring' || s.name === 'autumn' ? '-' : ''}${s.name}` : `late ${s.name}`;
}

/** Three steady randoms' first, 0..1, for a whole-number spot: the same sum as GLSL surfRand (render/gpu/gpuSurfaces.ts). */
function spotRand(x: number, y: number, z: number): number {
  let a = (Math.imul(x, 1664525) + 1013904223) | 0;
  let b = (Math.imul(y, 1664525) + 1013904223) | 0;
  let c = (Math.imul(z, 1664525) + 1013904223) | 0;
  a = (a + Math.imul(b, c)) | 0;
  b = (b + Math.imul(c, a)) | 0;
  c = (c + Math.imul(a, b)) | 0;
  a ^= a >>> 16;
  b ^= b >>> 16;
  c ^= c >>> 16;
  a = (a + Math.imul(b, c)) | 0;
  return (a >>> 8) / 16777216;
}

/** Soft noise 0..1, the same as GLSL surfNoise. */
function softNoise(x: number, y: number, salt: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  let u = x - i;
  let v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = spotRand(i, j, salt);
  const b = spotRand(i + 1, j, salt);
  const c = spotRand(i, j + 1, salt);
  const d = spotRand(i + 1, j + 1, salt);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

/** Salt of the ragged edge of lying snow, shared with the shader. */
export const LIE_SALT = 41;

/** How thick the season's snow lies on open ground at (x, y) where the air is `heat` warm (the season counted in), 0..1. gpuYear.ts does the same in GLSL. */
export function lieAt(heat: number, x: number, y: number): number {
  const L = YEAR.lie;
  if (heat > L.from + L.ragged) return 0;
  const n = softNoise(x / L.patch, y / L.patch, LIE_SALT) * 0.65 + softNoise((x / L.patch) * 3.1, (y / L.patch) * 3.1, LIE_SALT + 1) * 0.35;
  const k = Math.max(0, Math.min(1, (L.from - heat - (n - 0.5) * 2 * L.ragged) / (L.from - L.full)));
  return k * k * (3 - 2 * k);
}

/** Salt of the ragged edge of the season's ice, shared with the shader. */
export const ICE_SALT = 57;

/** The air's warmth below which still-standing water at (x, y) freezes, `bank` m from its bank and running at `flow` (0..1) of full pace. */
export function iceFrom(x: number, y: number, bank: number, flow: number): number {
  const I = YEAR.ice;
  return I.from - I.out * Math.min(1, bank / I.reach) - I.flow * Math.min(1, flow) - (softNoise(x / I.patch, y / I.patch, ICE_SALT) - 0.5) * 2 * I.ragged;
}

/** How much faster water runs with the snow melting off the hills (1: as ever). gpuYear.ts does the same in GLSL. */
export function floodAt(phase: number): number {
  const F = YEAR.flood;
  const away = Math.abs(frac(phase - F.at + 0.5) - 0.5);
  const k = Math.max(0, 1 - away / F.width);
  return 1 + F.more * k * k * (3 - 2 * k);
}

/** Phase at which land of this own warmth (no season) turns: cold land is ahead in autumn and behind in spring. */
export function turnPhase(phase: number, land: number): number {
  return phase - YEAR.early.by * (YEAR.early.mid - land) * Math.cos(TAU * phase);
}

/** How a thing that turns as `id` looks at a phase: colour multipliers and the share of itself it keeps. */
export function turnAt(id: string, phase: number): [number, number, number, number] {
  const keys = TURNS[id];
  if (!keys?.length) return [1, 1, 1, 1];
  const p = frac(phase);
  let a = keys[0] as (typeof keys)[number];
  let b = a;
  let gap = 1;
  let into = 0;
  let best = 2;
  for (const k of keys) {
    const back = frac(p - k.at);
    if (back < best) (best = back), (a = k);
  }
  let next = 2;
  for (const k of keys) {
    const on = frac(k.at - a.at);
    if (on > 0 && on < next) (next = on), (b = k);
  }
  if (b !== a) (gap = next), (into = best);
  const t = Math.min(1, into / gap);
  const m = (i: 0 | 1 | 2): number => a.tint[i] + (b.tint[i] - a.tint[i]) * t;
  const ka = a.keep ?? 1;
  return [m(0), m(1), m(2), ka + ((b.keep ?? 1) - ka) * t];
}

/** How much of what a plant gives in its season (`turn`) is on it now, where the land's own warmth is `land`; all of it where nothing turns or no year reaches. */
export function bearing(turn: string | undefined, w: YearClock, land: number, sky: boolean): number {
  return turn === undefined || !sky ? 1 : turnAt(turn, turnPhase(yearPhase(w), land))[3];
}

/** How readily living growth catches fire: parched late in summer, sappy or sodden the rest of the year (times its own). */
export function growthDry(w: YearClock): number {
  return 1 + YEAR.dry * summerness(w);
}

const CROP_MEAN = Array.from({ length: 96 }, (_, i) => turnAt('crop', i / 96)[3]).reduce((n, v) => n + v, 0) / 96;
/** How much of the crop stands ripe now, 0..1. */
export const cropRipe = (w: YearClock): number => turnAt('crop', yearPhase(w))[3];
/** What a day in the fields brings in now, against an even day of the year (0 in winter, most at harvest). */
export const harvest = (w: YearClock): number => cropRipe(w) / CROP_MEAN;

/** Row (1-based, 0 = never turns) of a kind of growth in every table made of TURNS. */
export function turnRow(id: string | undefined): number {
  return id === undefined ? 0 : TURN_IDS.indexOf(id) + 1;
}

/** Does the year reach this realm? Only where there is a sky. */
export function yearIn(realms: Readonly<Record<string, { sky?: boolean }>>, realm: RealmId): boolean {
  return realms[realm]?.sky !== false;
}
