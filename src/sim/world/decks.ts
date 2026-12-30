import type { DeckLook, Volume } from '../../types';
import { shapeByte } from '../../types';
import { CONTENT } from '../../content';
import { SHAPES, shapeId } from '../../content/shapes';
import { tileCode } from '../../content/tiles';
import { hash2 } from './noise';

/**
 * Decks over water: bridges where a way crosses a river or lake, piers where a port meets the water. One shape of thing
 * (`Span`) and one builder serve both; they are ordinary cells of the 3D layer (slabs, panels, posts, ramps), so fire,
 * rain, blows, light, saving and sync treat them like any other timber or stone. A span is a rectangle of 1 m cells
 * running along x or y, turned about a point when it crosses at a slant (`turn`), with its deck top on a whole metre, a ramp onto it from the shore, rails (or low
 * walls) down both sides and piers to the bed under cross beams, or round stone arches; its `DeckLook` says which. It depends on nothing but the water: sim/world/crossings.ts decides where spans go.
 */

export interface Pt {
  x: number;
  y: number;
}

export interface Span {
  kind: 'bridge' | 'pier';
  /** Same on every machine; used to tell spans apart. */
  key: string;
  axis: 'x' | 'y';
  /** Inclusive cell range along the axis, and across it. */
  c0: number;
  c1: number;
  l0: number;
  l1: number;
  /** Top of the deck in metres, always a whole number. */
  top: number;
  look: DeckLook;
  /** Ramp onto the deck from the low (c0 - 1) and high (c1 + 1) end. */
  ramps: readonly [boolean, boolean];
  /** Close the high end with a rail (the open end of a pier). */
  capHigh: boolean;
  capLow: boolean;
  /** A crossing at a slant: the deck is skewed, its sides running `k` metres across per metre along (|k| <= 1) from `at` along. Absent: square. */
  turn?: Turn;
  /** Where boats tie up along a pier: gaps in its rail, two cells wide from `at`, with a post in the first (sim/world/moorings.ts). */
  moors?: readonly Moor[];
  /** Water dug out round a harbour's piers and on to the deep (kept by the pier that reaches furthest). */
  basin?: Basin;
}

/** Boxes in the span's own frame (along from, across from, along to, across to) dug down to `floor` where water already stands at `level`. */
export interface Basin {
  boxes: readonly (readonly [number, number, number, number])[];
  floor: number;
  level: number;
}

/** Metres a dug bed takes to rise back to the bed round it. */
const BANK = 6;

/** The bed at (x, y), `g` before anyone dug there. */
export function dug(s: Span, x: number, y: number, g: number): number {
  const b = s.basin;
  if (!b || g <= b.floor || g >= b.level) return g;
  const { u, v } = spanLocal(s, x, y);
  let off = BANK;
  for (const [u0, v0, u1, v1] of b.boxes) off = Math.min(off, Math.hypot(Math.max(u0 - u, 0, u - u1), Math.max(v0 - v, 0, v - v1)));
  const t = 1 - off / BANK;
  return g + (b.floor - g) * t * t * (3 - 2 * t) * Math.min(1, (b.level - g) / 0.15);
}

/** The box of everything a span shapes: its deck, and the water dug for it. */
export function reachBox(s: Span): { x0: number; y0: number; x1: number; y1: number } {
  const o = spanBox(s);
  for (const [u0, v0, u1, v1] of s.basin?.boxes ?? []) {
    for (const p of [spanAt(s, u0 - BANK, v0 - BANK), spanAt(s, u1 + BANK, v1 + BANK)]) {
      o.x0 = Math.min(o.x0, Math.floor(p.x));
      o.x1 = Math.max(o.x1, Math.ceil(p.x));
      o.y0 = Math.min(o.y0, Math.floor(p.y));
      o.y1 = Math.max(o.y1, Math.ceil(p.y));
    }
  }
  return o;
}

/** A mooring on a pier's edge: off its low side (-1) or high side (1), `at` along it; or across its open end (0), `at` across it. */
export interface Moor {
  side: -1 | 0 | 1;
  at: number;
}

/** A skew: the ends stay square to the world (so ramps and piers are whole rows of cells), the sides slant. */
export interface Turn {
  at: number;
  k: number;
}

/** What places a span in the world: its axis and turn. */
export interface Frame {
  axis: 'x' | 'y';
  turn?: Turn | undefined;
}

/** What the planner needs of the land. */
export interface Wet {
  waterLevelAt(x: number, y: number): number;
  groundAt(x: number, y: number): number;
}

/** World point at `u` metres along and `v` across the span's own frame. */
export function spanAt(s: Frame, u: number, v: number): Pt {
  const w = v + (s.turn ? (u - s.turn.at) * s.turn.k : 0);
  return s.axis === 'x' ? { x: u, y: w } : { x: w, y: u };
}

/** Along and across of a world point (the inverse of `spanAt`). */
export function spanLocal(s: Frame, x: number, y: number): { u: number; v: number } {
  const u = s.axis === 'x' ? x : y;
  const w = s.axis === 'x' ? y : x;
  return { u, v: w - (s.turn ? (u - s.turn.at) * s.turn.k : 0) };
}

/** Cell (along, across) to the world cell its middle falls in. */
export function spanCell(s: Span, c: number, l: number): [number, number] {
  const p = spanAt(s, c + 0.5, l + 0.5);
  return [Math.floor(p.x), Math.floor(p.y)];
}

/** Corners of the span's ground (ramps included), grown by `m` metres all round. */
export function corners(s: Span, m: number): Pt[] {
  const [u0, u1, v0, v1] = [s.c0 - 1 - m, s.c1 + 2 + m, s.l0 - m, s.l1 + 1 + m];
  return [spanAt(s, u0, v0), spanAt(s, u1, v0), spanAt(s, u1, v1), spanAt(s, u0, v1)];
}

export function spanBox(s: Span): { x0: number; y0: number; x1: number; y1: number } {
  const p = corners(s, 0);
  const xs = p.map((q) => q.x);
  const ys = p.map((q) => q.y);
  return { x0: Math.floor(Math.min(...xs)), y0: Math.floor(Math.min(...ys)), x1: Math.ceil(Math.max(...xs)) - 1, y1: Math.ceil(Math.max(...ys)) - 1 };
}

/** The world cells of a span (deck and ramps) inside a box, each with its (along, across) cell. */
export function spanCells(s: Span, box: { x0: number; y0: number; x1: number; y1: number }): { x: number; y: number; c: number; l: number }[] {
  const b = spanBox(s);
  const out: { x: number; y: number; c: number; l: number }[] = [];
  for (let y = Math.max(b.y0, box.y0); y <= Math.min(b.y1, box.y1); y++) {
    for (let x = Math.max(b.x0, box.x0); x <= Math.min(b.x1, box.x1); x++) {
      const q = spanLocal(s, x + 0.5, y + 0.5);
      const c = Math.floor(q.u);
      const l = Math.floor(q.v);
      if (c >= s.c0 - 1 && c <= s.c1 + 1 && l >= s.l0 && l <= s.l1) out.push({ x, y, c, l });
    }
  }
  return out;
}

function isWet(land: Wet, s: Frame, c: number, l: number): boolean {
  const p = spanAt(s, c + 0.5, l + 0.5);
  return !Number.isNaN(land.waterLevelAt(p.x, p.y));
}

/** Whole-metre deck top that sits just over the highest water along a row of cells. */
export function deckTop(land: Wet, frame: Frame, c0: number, c1: number, l: number): number {
  let level = 0;
  for (let c = c0; c <= c1; c++) {
    const p = spanAt(frame, c + 0.5, l + 0.5);
    const w = land.waterLevelAt(p.x, p.y);
    if (!Number.isNaN(w)) level = Math.max(level, w);
  }
  return Math.ceil(level + CONTENT.world.water.lip);
}

/**
 * Plans a bridge over the run of water a way makes between samples `a` and `b` of its route: straight along the way's
 * heading through the middle of the run (square to the world when that is within `SQUARE` of an axis), two metres onto the land at either end. Null if it would be longer than allowed.
 * The kind of bridge is one of `looks`, picked from where it stands.
 */
/** A way slanting less than this (metres across per metre along) crosses square to the world. */
const SQUARE = 0.18;

export function planBridge(land: Wet, key: string, mid: Pt, dir: Pt, width: number, looks: readonly DeckLook[]): Span | null {
  const look = looks[Math.floor(hash2(907, Math.floor(mid.x), Math.floor(mid.y)) * looks.length)] ?? looks[0];
  if (!look) return null;
  const axis: 'x' | 'y' = Math.abs(dir.x) >= Math.abs(dir.y) ? 'x' : 'y';
  // The slant off that axis, at most an eighth of a turn either way.
  const k = axis === 'x' ? dir.y / (dir.x || 1e-9) : dir.x / (dir.y || 1e-9);
  const probe: Frame = Math.abs(k) < SQUARE ? { axis } : { axis, turn: { at: axis === 'x' ? mid.x : mid.y, k } };
  const m = axis === 'x' ? mid.x : mid.y;
  const lat = axis === 'x' ? mid.y : mid.x;
  // Measured square across the way: a skewed deck is that much wider across its rows.
  const W = Math.ceil((Math.max(3, Math.ceil(width)) + (look.wider ?? 0)) * Math.hypot(1, probe.turn?.k ?? 0) - 0.2);
  const l0 = Math.floor(lat) - Math.floor((W - 1) / 2);
  const l1 = l0 + W - 1;
  const lc = Math.floor(lat);
  const c = Math.floor(m);
  const max = CONTENT.world.water.span + 8;
  // Walk out from the middle each way to the first dry cell of the centre row.
  let lo = c;
  while (c - lo < max && isWet(land, probe, lo, lc)) lo--;
  let hi = c;
  while (hi - c < max && isWet(land, probe, hi, lc)) hi++;
  if (isWet(land, probe, lo, lc) || isWet(land, probe, hi, lc)) return null;
  const c0 = lo - 1;
  const c1 = hi + 1;
  if (c1 - c0 + 1 > CONTENT.world.water.span) return null;
  // A crossing, not a stretch along a slope: the water under the deck must be near level.
  let lowest = Infinity;
  let highest = -Infinity;
  for (let q = lo + 1; q < hi; q++) {
    const p = spanAt(probe, q + 0.5, lc + 0.5);
    const w = land.waterLevelAt(p.x, p.y);
    if (Number.isNaN(w)) continue;
    lowest = Math.min(lowest, w);
    highest = Math.max(highest, w);
  }
  if (highest - lowest > 2.5) return null;
  // The deck meets the ground at both ends: along each ramp (and the metre before it) the ground and the ramp surface stay within a step of each other.
  const gAt = (q: number): number => {
    const p = spanAt(probe, q, lc + 0.5);
    return land.groundAt(p.x, p.y);
  };
  // u runs along the ramp cell (-1..0) onto the first deck cell (0..): the ramp starts within a step of the bank, and no bank stands higher than a step over the ramp or deck.
  const surface = (deck: number, u: number): number => (u < 0 ? deck + u : deck);
  // The banks are read once (ground is costly), then each deck height is tried against them.
  const us = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75];
  const ga = us.map((u) => gAt(c0 + u));
  const gb = us.map((u) => gAt(c1 + 1 - u));
  const fits = (deck: number): boolean => {
    for (let i = 0; i < us.length; i++) {
      const u = us[i] as number;
      const lo = surface(deck, u) - (ga[i] as number);
      const hi = surface(deck, u) - (gb[i] as number);
      if (lo < -0.5 || hi < -0.5 || (u === -1 && (lo > 0.35 || hi > 0.35))) return false;
    }
    return true;
  };
  const base = deckTop(land, probe, c0, c1, lc);
  // Tried from the lift the look asks for upward, then lower down to the lowest deck that clears the water.
  const lift = Math.min(look.lift ?? 0, 5);
  let top = -1;
  for (let i = 0; i <= 5 && top < 0; i++) {
    const d = i <= 5 - lift ? base + lift + i : base + 5 - i;
    if (fits(d)) top = d;
  }
  if (top < 0) return null;
  return { kind: 'bridge', key, axis, c0, c1, l0, l1, top, look, ramps: [true, true], capHigh: false, capLow: false, ...(probe.turn ? { turn: probe.turn } : {}) };
}

/** The cells the deck stands over are the bed's problem: this puts the span into the 3D layer, only the cells inside the given box. */
export function buildSpan(volume: Volume, land: Wet, s: Span, box: { x0: number; y0: number; x1: number; y1: number }): void {
  const L = s.look;
  const sh = (id: string, rot = 0): number => shapeByte(shapeId(id), rot);
  const deck = tileCode(L.deck);
  const rail = tileCode(L.rail);
  const pole = tileCode(L.post);
  const edge = L.edge ?? 'rail';
  // Its corner piece (two sides at once), where a slanted span's edge steps: '<edge>L' if there is one.
  const corner = `${edge}L` in SHAPES ? `${edge}L` : null;
  // Piers spread evenly from end to end (the ends stand on the banks).
  const len = s.c1 - s.c0;
  const n = Math.max(1, Math.round(len / Math.max(2, L.every ?? 3)));
  const piers = new Set<number>();
  for (let k = 0; k <= n; k++) piers.add(s.c0 + Math.round((k * len) / n));
  // Rising toward +c (ramps, the first half of an arch) and toward -c.
  const up = s.axis === 'x' ? [0, 2] : [1, 3];
  // World sides by rotation: 0 is -y, then +x, +y, -x (how edge shapes turn).
  const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
  const list = [...piers].sort((a, b) => a - b);
  for (const { x, y, c } of spanCells(s, box)) {
    if (c < s.c0 || c > s.c1) {
      // Ramps from the shore, rising toward the deck (a whole row of cells, also on a skewed deck). Each cell meets the
      // bank it lands on: where the ground past it stands near the deck a flat slab carries on level instead, and under
      // it an abutment fills down to the ground, so no end floats or dips into the bank (a slanted bank differs across the width).
      const lowEnd = c < s.c0;
      if (!s.ramps[lowEnd ? 0 : 1]) continue;
      const out = spanLocal(s, x + 0.5, y + 0.5);
      const past = spanAt(s, out.u + (lowEnd ? -1 : 1), out.v);
      // (A bridge's own approach is levelled to the ramp's foot, bridgeEnds.ts, so only a pier ends on a level slab.)
      const flat = s.kind === 'pier' && land.groundAt(past.x, past.y) >= s.top - 0.5;
      volume.set(x, y, s.top - 1, flat ? sh('slabHigh') : sh('ramp', up[lowEnd ? 0 : 1]), deck);
      const g = land.groundAt(x + 0.5, y + 0.5);
      for (let z = s.top - 2; z >= s.top - 5 && z + 1 > g + 0.05; z--) volume.set(x, y, z, sh('cube'), pole);
      continue;
    }
    const atPier = piers.has(c);
    // Over a pier the deck is a cross beam the full cell deep, so the pier meets it; an arch bridge is solid stone throughout.
    if (L.arches) volume.set(x, y, s.top - 1, sh('cube'), deck);
    else volume.set(x, y, s.top - 1, atPier ? sh('cube') : sh('slabHigh'), atPier ? pole : deck);
    // Rails (or low walls) on every side that looks off the deck: off its sides, and off a capped end.
    const sides: number[] = [];
    let lateral = false;
    SIDES.forEach(([dx, dy], r) => {
      const q = spanLocal(s, x + dx + 0.5, y + dy + 0.5);
      const nc = Math.floor(q.u);
      const nl = Math.floor(q.v);
      const off = nl < s.l0 || nl > s.l1;
      if (off) lateral = true;
      const end = !off && ((nc < s.c0 && s.capLow) || (nc > s.c1 && s.capHigh));
      const open = s.moors?.some((m) => (m.side === 0 ? end && (nl === m.at || nl === m.at + 1) : off && (m.side < 0 ? nl < s.l0 : nl > s.l1) && (nc === m.at || nc === m.at + 1)));
      if ((off || end) && !open) sides.push(r);
    });
    const a = sides[0];
    const b = sides[1];
    if (a !== undefined) {
      const name = atPier && L.newel ? L.newel : edge;
      // Two neighbouring sides take the corner piece (its sides are -y and -x at rotation 0).
      if (b !== undefined && corner && name === edge && (b === (a + 3) % 4 || a === (b + 3) % 4)) volume.set(x, y, s.top, sh(corner, b === (a + 3) % 4 ? a : b), rail);
      else volume.set(x, y, s.top, sh(name, a), rail);
    }
    // Arches: between two piers, a half arch springs from each and they meet at the crown under the deck.
    if (L.arches) {
      for (let i = 0; i + 1 < list.length; i++) {
        const pa = list[i] as number;
        const pb = list[i + 1] as number;
        if (pb - pa < 3) continue;
        if (c === pa + 1) volume.set(x, y, s.top - 2, sh('archCurve', up[0]), pole);
        if (c === pb - 1) volume.set(x, y, s.top - 2, sh('archCurve', up[1]), pole);
      }
    }
    // Piers down to the bed: under both sides on a timber bridge, the whole width under an arch bridge (solid up to the springing).
    if (atPier && (L.arches || lateral)) {
      const pier = sh(L.pier ?? 'column');
      const bed = dug(s, x + 0.5, y + 0.5, land.groundAt(x + 0.5, y + 0.5));
      for (let z = s.top - 2; z >= s.top - 9 && z + 1 > bed + 0.05; z--) volume.set(x, y, z, L.arches && z === s.top - 2 ? sh('cube') : pier, pole);
    }
  }
}

