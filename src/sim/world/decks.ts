import type { DeckLook, Volume } from '../../types';
import { shapeByte } from '../../types';
import { CONTENT } from '../../content';
import { shapeId } from '../../content/shapes';
import { tileCode } from '../../content/tiles';
import { hash2 } from './noise';

/**
 * Decks over water: bridges where a way crosses a river or lake, piers where a port meets the water. One shape of thing
 * (`Span`) and one builder serve both; they are ordinary cells of the 3D layer (slabs, panels, posts, ramps), so fire,
 * rain, blows, light, saving and sync treat them like any other timber or stone. A span is a plain rectangle of
 * 1 m cells running along x or y, with its deck top on a whole metre, a ramp onto it from the shore, rails (or low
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
}

/** What the planner needs of the land. */
export interface Wet {
  waterLevelAt(x: number, y: number): number;
  groundAt(x: number, y: number): number;
}

/** Cell (along, across) to the world cell it is in. */
export function spanCell(s: Span, c: number, l: number): [number, number] {
  return s.axis === 'x' ? [c, l] : [l, c];
}

export function spanBox(s: Span): { x0: number; y0: number; x1: number; y1: number } {
  const [ax, ay] = spanCell(s, s.c0 - 1, s.l0);
  const [bx, by] = spanCell(s, s.c1 + 1, s.l1);
  return { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) };
}

function isWet(land: Wet, s: { axis: 'x' | 'y' }, c: number, l: number): boolean {
  const x = s.axis === 'x' ? c + 0.5 : l + 0.5;
  const y = s.axis === 'x' ? l + 0.5 : c + 0.5;
  return !Number.isNaN(land.waterLevelAt(x, y));
}

/** Whole-metre deck top that sits just over the highest water along a row of cells. */
export function deckTop(land: Wet, axis: 'x' | 'y', c0: number, c1: number, l: number): number {
  let level = 0;
  for (let c = c0; c <= c1; c++) {
    const x = axis === 'x' ? c + 0.5 : l + 0.5;
    const y = axis === 'x' ? l + 0.5 : c + 0.5;
    const w = land.waterLevelAt(x, y);
    if (!Number.isNaN(w)) level = Math.max(level, w);
  }
  return Math.ceil(level + CONTENT.world.water.lip);
}

/**
 * Plans a bridge over the run of water a way makes between samples `a` and `b` of its route: straight along the nearer
 * axis through the middle of the run, two metres onto the land at either end. Null if it would be longer than allowed.
 * The kind of bridge is one of `looks`, picked from where it stands.
 */
export function planBridge(land: Wet, key: string, mid: Pt, dir: Pt, width: number, looks: readonly DeckLook[]): Span | null {
  const look = looks[Math.floor(hash2(907, Math.floor(mid.x), Math.floor(mid.y)) * looks.length)] ?? looks[0];
  if (!look) return null;
  const axis: 'x' | 'y' = Math.abs(dir.x) >= Math.abs(dir.y) ? 'x' : 'y';
  const m = axis === 'x' ? mid.x : mid.y;
  const lat = axis === 'x' ? mid.y : mid.x;
  const W = Math.max(3, Math.ceil(width)) + (look.wider ?? 0);
  const l0 = Math.floor(lat) - Math.floor((W - 1) / 2);
  const l1 = l0 + W - 1;
  const lc = Math.floor(lat);
  const c = Math.floor(m);
  const probe = { axis };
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
    const w = land.waterLevelAt(axis === 'x' ? q + 0.5 : lc + 0.5, axis === 'x' ? lc + 0.5 : q + 0.5);
    if (Number.isNaN(w)) continue;
    lowest = Math.min(lowest, w);
    highest = Math.max(highest, w);
  }
  if (highest - lowest > 2.5) return null;
  // The deck meets the ground at both ends: along each ramp (and the metre before it) the ground and the ramp surface stay within a step of each other.
  const gAt = (q: number): number => land.groundAt(axis === 'x' ? q : lc + 0.5, axis === 'x' ? lc + 0.5 : q);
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
  const base = deckTop(land, axis, c0, c1, lc);
  // Tried from the lift the look asks for upward, then lower down to the lowest deck that clears the water.
  const lift = Math.min(look.lift ?? 0, 5);
  let top = -1;
  for (let i = 0; i <= 5 && top < 0; i++) {
    const d = i <= 5 - lift ? base + lift + i : base + 5 - i;
    if (fits(d)) top = d;
  }
  if (top < 0) return null;
  return { kind: 'bridge', key, axis, c0, c1, l0, l1, top, look, ramps: [true, true], capHigh: false, capLow: false };
}

/** The cells the deck stands over are the bed's problem: this puts the span into the 3D layer, only the cells inside the given box. */
export function buildSpan(volume: Volume, land: Wet, s: Span, box: { x0: number; y0: number; x1: number; y1: number }): void {
  const L = s.look;
  const sh = (id: string, rot = 0): number => shapeByte(shapeId(id), rot);
  const deck = tileCode(L.deck);
  const rail = tileCode(L.rail);
  const pole = tileCode(L.post);
  const edge = L.edge ?? 'rail';
  const inBox = (x: number, y: number): boolean => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
  const put = (c: number, l: number, z: number, shape: number, mat: number): void => {
    const [x, y] = spanCell(s, c, l);
    if (inBox(x, y)) volume.set(x, y, z, shape, mat);
  };
  // Piers spread evenly from end to end (the ends stand on the banks).
  const len = s.c1 - s.c0;
  const n = Math.max(1, Math.round(len / Math.max(2, L.every ?? 3)));
  const piers = new Set<number>();
  for (let k = 0; k <= n; k++) piers.add(s.c0 + Math.round((k * len) / n));
  // Edge shapes stand on the outer side of the cell: rotation 0 is the -y side; each quarter turn goes round (+x, +y, -x).
  const edgeRot = s.axis === 'x' ? { low: 0, high: 2, lowEnd: 3, highEnd: 1 } : { low: 3, high: 1, lowEnd: 0, highEnd: 2 };
  // Rising toward +c (ramps, the first half of an arch) and toward -c.
  const up = s.axis === 'x' ? [0, 2] : [1, 3];
  for (let c = s.c0; c <= s.c1; c++) {
    const atPier = piers.has(c);
    const side = atPier && L.newel ? L.newel : edge;
    for (let l = s.l0; l <= s.l1; l++) {
      // Over a pier the deck is a cross beam the full cell deep, so the pier meets it; an arch bridge is solid stone throughout.
      if (L.arches) put(c, l, s.top - 1, sh('cube'), deck);
      else put(c, l, s.top - 1, atPier ? sh('cube') : sh('slabHigh'), atPier ? pole : deck);
      if (l === s.l0) put(c, l, s.top, sh(side, edgeRot.low), rail);
      if (l === s.l1) put(c, l, s.top, sh(side, edgeRot.high), rail);
      if (c === s.c0 && s.capLow) put(c, l, s.top, sh(edge, edgeRot.lowEnd), rail);
      if (c === s.c1 && s.capHigh) put(c, l, s.top, sh(edge, edgeRot.highEnd), rail);
    }
  }
  // Ramps from the shore, rising toward the deck.
  for (let l = s.l0; l <= s.l1; l++) {
    if (s.ramps[0]) put(s.c0 - 1, l, s.top - 1, sh('ramp', up[0]), deck);
    if (s.ramps[1]) put(s.c1 + 1, l, s.top - 1, sh('ramp', up[1]), deck);
  }
  // Arches: between two piers, a half arch springs from each and they meet at the crown under the deck.
  if (L.arches) {
    const list = [...piers].sort((a, b) => a - b);
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i] as number;
      const b = list[i + 1] as number;
      if (b - a < 3) continue;
      for (let l = s.l0; l <= s.l1; l++) {
        put(a + 1, l, s.top - 2, sh('archCurve', up[0]), pole);
        put(b - 1, l, s.top - 2, sh('archCurve', up[1]), pole);
      }
    }
  }
  // Piers down to the bed: under both sides on a timber bridge, the whole width under an arch bridge (solid up to the springing).
  const pier = sh(L.pier ?? 'column');
  for (const c of piers) {
    for (let l = s.l0; l <= s.l1; l++) {
      if (!L.arches && l !== s.l0 && l !== s.l1) continue;
      const [x, y] = spanCell(s, c, l);
      if (!inBox(x, y)) continue;
      const bed = land.groundAt(x + 0.5, y + 0.5);
      for (let z = s.top - 2; z >= s.top - 9 && z + 1 > bed + 0.05; z--) volume.set(x, y, z, L.arches && z === s.top - 2 ? sh('cube') : pier, pole);
    }
  }
}
