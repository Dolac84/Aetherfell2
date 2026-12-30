// A wonder's parts worked out into plain solids (rounds, lumps, winding paths, walks): pure rolls of its seed, so near and far agree.
import { tileCode } from '../content/tiles';
import type { Copies, MassDef, MassPart, MassPoint, RoundPoint } from '../types';
import { hash2 } from './world/noise';

/** A box in the wonder's own metres: x0, y0, z0, x1, y1, z1. */
type Bounds = [number, number, number, number, number, number];

interface Solid {
  /** Tile code, or -1: cuts a hollow. */
  mat: number;
  live: boolean;
  b: Bounds;
}
/** One stretch of a round limb. */
export interface Cone extends Solid {
  k: 'cone';
  a: RoundPoint;
  c: RoundPoint;
  sides: number;
  flute: readonly [number, number] | undefined;
  square: boolean;
}
export interface Lump extends Solid {
  k: 'lump';
  at: MassPoint;
  size: MassPoint;
  shell: number;
  rough: number;
  salt: number;
}
export interface Ledge extends Solid {
  k: 'ledge';
  round: Round;
  z: readonly [number, number];
  width: number;
  inside: boolean;
  /** Turn (radians, growing) at each half metre from `z[0]`. */
  turns: Float32Array;
}
export interface Walk extends Solid {
  k: 'walk';
  a: MassPoint;
  c: MassPoint;
  width: number;
}
export type Prim = Cone | Lump | Ledge | Walk;

/** A named limb: its middle and radius at every half metre of height from `z0` (mostly upright limbs only). */
export interface Round {
  z0: number;
  x: Float32Array;
  y: Float32Array;
  r: Float32Array;
  /** How thick its shell is (0: solid). */
  wall: number;
}

export interface MassPlan {
  prims: readonly Prim[];
  /** Lowest and highest cell, and the 16 m squares (in squares from the middle) anything stands in. */
  z0: number;
  z1: number;
  tiles: readonly (readonly [number, number])[];
  /** Whether some of it lives by its heart (leaves, flesh), and goes when the heart does. */
  living: boolean;
  /** Things that stand in it: what, where (their floor), and which way they face. */
  things: readonly { thing: string; x: number; y: number; z: number; angle: number }[];
}

export const MASS_TILE = 16;
const TAU = Math.PI * 2;

export function at(r: Round, z: number): [number, number, number] {
  const i = Math.max(0, Math.min(r.x.length - 1, Math.round((z - r.z0) * 2)));
  return [r.x[i] ?? 0, r.y[i] ?? 0, r.r[i] ?? 0];
}

/** The curve through the points (Catmull-Rom), a point every few metres. */
function smooth(path: readonly RoundPoint[]): RoundPoint[] {
  if (path.length < 3) return [...path];
  const out: RoundPoint[] = [];
  const p = (i: number): RoundPoint => path[Math.max(0, Math.min(path.length - 1, i))] as RoundPoint;
  for (let i = 0; i < path.length - 1; i++) {
    const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) / 5));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const at = (j: 0 | 1 | 2 | 3): number => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([at(0), at(1), at(2), Math.max(0.6, at(3))]);
    }
  }
  out.push(p(path.length - 1));
  return out;
}

/** Radii swelling every `every` m along the curve (vertebrae, knots). */
function knuckled(path: RoundPoint[], k: readonly [number, number]): RoundPoint[] {
  const out: RoundPoint[] = [];
  let run = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i] as RoundPoint, path[i + 1] as RoundPoint];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(1, Math.round(d / 1.5));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const m = (q: 0 | 1 | 2 | 3): number => a[q] + (b[q] - a[q]) * t;
      out.push([m(0), m(1), m(2), m(3) * (1 + k[1] * (Math.abs(Math.sin((Math.PI * (run + d * t)) / k[0])) - 0.5))]);
    }
    run += d;
  }
  out.push(path[path.length - 1] as RoundPoint);
  return out;
}

const turned = <T extends readonly number[]>(p: T, a: number, lift: number): T => {
  const [x = 0, y = 0, z = 0] = p;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z + lift, ...p.slice(3)] as unknown as T;
};
/** Every copy of a point list: turned round the middle and lifted, then its mirror across x = 0. */
function copiesOf<T extends readonly number[]>(pts: readonly T[], c: Copies | undefined, mirror?: boolean): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < (c?.n ?? 1); i++) out.push(pts.map((p) => turned(p, i * (c?.turn ?? 0) * TAU, i * (c?.lift ?? 0))));
  if (mirror) for (const l of [...out]) out.push(l.map((p) => [-(p[0] ?? 0), ...p.slice(1)] as unknown as T));
  return out;
}

function roundOf(path: readonly RoundPoint[], wall: number): Round {
  const z0 = (path[0] as RoundPoint)[2];
  const top = (path[path.length - 1] as RoundPoint)[2];
  const n = Math.max(1, Math.ceil((top - z0) * 2) + 1);
  const r: Round = { z0, x: new Float32Array(n), y: new Float32Array(n), r: new Float32Array(n), wall };
  let i = 0;
  for (let k = 0; k < n; k++) {
    const z = z0 + k / 2;
    while (i + 2 < path.length && (path[i + 1] as RoundPoint)[2] < z) i++;
    const [a, b] = [path[i] as RoundPoint, path[i + 1] as RoundPoint];
    const t = Math.max(0, Math.min(1, (z - a[2]) / Math.max(1e-3, b[2] - a[2])));
    r.x[k] = a[0] + (b[0] - a[0]) * t;
    r.y[k] = a[1] + (b[1] - a[1]) * t;
    r.r[k] = a[3] + (b[3] - a[3]) * t;
  }
  return r;
}

/** The middle of a winding path at height `z`. */
export function onLedge(l: Ledge, z: number): [number, number, number] {
  const a = l.turns[Math.max(0, Math.min(l.turns.length - 1, Math.round((z - l.z[0]) * 2)))] ?? 0;
  const [x, y, r] = at(l.round, z);
  const d = r + (l.inside ? -l.width / 2 : l.width / 2);
  return [x + Math.cos(a) * d, y + Math.sin(a) * d, a];
}

const plans = new Map<string, MassPlan>();

/** The solids of a wonder raised from `seed` (kept for the few last asked for). */
export function massPlan(id: string, def: MassDef, seed: number): MassPlan {
  const key = `${id}:${seed}`;
  const hit = plans.get(key);
  if (hit) return hit;
  if (plans.size > 8) plans.clear();
  const made = work(def, seed);
  plans.set(key, made);
  return made;
}

function work(def: MassDef, seed: number): MassPlan {
  const prims: Prim[] = [];
  // Walks are laid over everything solid, and the winding paths over those, so where they cross the way up stays clear.
  const late: Prim[] = [];
  const ways: Prim[] = [];
  const rounds = new Map<string, Round>();
  const ledges = new Map<string, Ledge>();
  const s0 = seed % 1000003;
  const roll = (a: number, b: number): number => hash2(s0, a, b);
  const need = <T>(m: Map<string, T>, k: string): T => {
    const v = m.get(k);
    if (!v) throw new Error(`a wonder's part winds round '${k}', which no part before it is named`);
    return v;
  };
  const chain = (path: readonly RoundPoint[], mat: number, live: boolean, o: { sides?: number; flute?: readonly [number, number]; square?: boolean } = {}): void => {
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, c] = [path[i] as RoundPoint, path[i + 1] as RoundPoint];
      const m = Math.max(a[3], c[3]) * (1 + (o.flute?.[1] ?? 0)) + 0.5;
      // A flat end reaches past its height only as far as it leans.
      const over = o.square ? (m * Math.hypot(c[0] - a[0], c[1] - a[1])) / Math.max(1e-3, Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2])) : m;
      const b: Bounds = [Math.min(a[0], c[0]) - m, Math.min(a[1], c[1]) - m, Math.min(a[2], c[2]) - over, Math.max(a[0], c[0]) + m, Math.max(a[1], c[1]) + m, Math.max(a[2], c[2]) + over];
      prims.push({ k: 'cone', a, c, mat, live, b, sides: o.sides ?? 0, flute: o.flute, square: !!o.square });
    }
  };
  const lump = (p: MassPoint, size: MassPoint, mat: number, live: boolean, shell: number, rough: number, salt: number): void => {
    const g = 1 + rough;
    prims.push({ k: 'lump', at: p, size, mat, live, shell, rough, salt, b: [p[0] - size[0] * g, p[1] - size[1] * g, p[2] - size[2] * g, p[0] + size[0] * g, p[1] + size[1] * g, p[2] + size[2] * g] });
  };
  def.parts.forEach((part: MassPart, n) => {
    const mat = part.tile === undefined ? -1 : tileCode(part.tile);
    const live = !!part.live;
    switch (part.do) {
      case 'limb': {
        const line = part.square ? [...part.path] : smooth(part.path);
        if (part.name) rounds.set(part.name, roundOf(line, part.wall ?? 0));
        const path = part.knuckle ? knuckled(line, part.knuckle) : line;
        const all = copiesOf(path, part.copies, part.mirror);
        for (const p of all) chain(p, mat, live, part);
        const w = part.wall;
        if (w) for (const p of all) chain(p.map((q) => [q[0], q[1], q[2], Math.max(0.5, q[3] - w)] as RoundPoint), -1, false, { ...(part.sides ? { sides: part.sides } : {}), square: true });
        break;
      }
      case 'lump':
        copiesOf([part.at], part.copies, part.mirror).forEach((p, i) => lump(p[0] as MassPoint, part.size, mat, live, part.shell ?? 0, part.rough ?? 0, n * 64 + i));
        break;
      case 'ledge': {
        const outer = need(rounds, part.round);
        // Inside a hollow limb it winds round the hollow.
        const round = part.inside ? { ...outer, r: outer.r.map((r) => r - outer.wall) } : outer;
        const steps = Math.max(1, Math.round((part.z[1] - part.z[0]) * 2) + 1);
        const turns = new Float32Array(steps);
        let a = (part.start ?? 0) * TAU;
        let most = 0;
        let [mx, my] = [0, 0];
        for (let i = 0; i < steps; i++) {
          turns[i] = a;
          const [x, y, r] = at(round, part.z[0] + i / 2);
          a += 0.5 / (part.slope * Math.max(2, r - (part.inside ? part.width / 2 : -part.width / 2)));
          most = Math.max(most, r + part.width + 2);
          mx = Math.max(mx, Math.abs(x));
          my = Math.max(my, Math.abs(y));
        }
        const l: Ledge = { k: 'ledge', round, z: part.z, width: part.width, inside: !!part.inside, turns, mat, live, b: [-mx - most, -my - most, part.z[0] - 2, mx + most, my + most, part.z[1] + 4] };
        if (part.name) ledges.set(part.name, l);
        // Its lead-in first, so it never flattens the ledge's own first steps.
        if (part.foot) {
          const [x, y, turn] = onLedge(l, part.z[0]);
          ways.push(walk([x + Math.cos(turn) * part.foot, y + Math.sin(turn) * part.foot, 0], [x, y, part.z[0]], part.width, mat, live));
        }
        ways.push(l);
        if (part.enters) {
          const p = onLedge(l, part.z[1]);
          const [x, y] = at(round, part.z[1]);
          ways.push(walk([p[0], p[1], part.z[1]], [x, y, part.z[1]], part.enters, mat, live));
        }
        break;
      }
      case 'walk':
        for (const path of copiesOf(part.path, part.copies)) for (let i = 0; i + 1 < path.length; i++) late.push(walk(path[i] as MassPoint, path[i + 1] as MassPoint, part.width, mat, live));
        break;
      case 'boughs': {
        const round = need(rounds, part.round);
        const l = need(ledges, part.ledge);
        for (let i = 0; i < part.count; i++) {
          // Each sets out where the winding path passes: its height is the path's there, its bearing the path's turn.
          const t = part.count > 1 ? i / (part.count - 1) : 0;
          const z = Math.round((part.z[0] + (part.z[1] - part.z[0]) * t + (roll(n * 31 + i, 1) - 0.5) * 5) * 2) / 2;
          const k = Math.max(0, Math.min(l.turns.length - 1, Math.round((z - l.z[0]) * 2)));
          const a = l.turns[k] ?? 0;
          const [cx, cy, r] = at(round, z);
          const len = (part.length[0] + (part.length[1] - part.length[0]) * t) * (0.85 + 0.3 * roll(n * 31 + i, 2));
          const thick = part.thick[0] + (part.thick[1] - part.thick[0]) * t;
          const bend = (roll(n * 31 + i, 3) - 0.5) * 1.1;
          const pts: RoundPoint[] = [];
          const steps = 7;
          for (let j = 0; j <= steps; j++) {
            const u = j / steps;
            const d = r * 0.5 + (len + r * 0.5) * u;
            const b = a + bend * u * u;
            const rad = thick * (1 - 0.72 * u);
            // Its top is the walk; the bough hangs under it.
            pts.push([cx + Math.cos(b) * d, cy + Math.sin(b) * d, z + part.rise * len * u - rad * 0.75, rad]);
          }
          chain(smooth(pts), mat, live, { flute: [5, 0.08] });
          const floor = (p: RoundPoint): MassPoint => [p[0], p[1], p[2] + p[3] * 0.75];
          for (let j = 0; j < steps - 1; j++) late.push(walk(floor(pts[j] as RoundPoint), floor(pts[j + 1] as RoundPoint), Math.max(2, part.walk * (1 - 0.5 * (j / steps))), mat, live));
          const leaf = part.leaf;
          if (leaf) {
            const lm = tileCode(leaf.tile);
            for (let j = 0; j < leaf.each; j++) {
              const u = 0.4 + 0.6 * ((j + 1) / leaf.each);
              const p = pts[Math.round(u * steps)] as RoundPoint;
              const s = (leaf.size[0] + (leaf.size[1] - leaf.size[0]) * roll(n * 31 + i, 10 + j)) * (1 - 0.35 * t);
              const o = (q: number): number => (roll(n * 31 + i, 40 + j * 3 + q) - 0.5) * s * 1.2;
              lump([p[0] + o(0), p[1] + o(1), p[2] + s * 0.35 + o(2) * 0.4], [s, s, s * 0.62], lm, true, leaf.shell, leaf.rough, n * 4096 + i * 64 + j);
            }
          }
        }
        break;
      }
      case 'roots': {
        const round = need(rounds, part.round);
        const [cx, cy, r] = at(round, part.from);
        for (let i = 0; i < part.count; i++) {
          const a = ((i + 0.6 * roll(n * 31 + i, 1)) / part.count) * TAU;
          const len = part.length[0] + (part.length[1] - part.length[0]) * roll(n * 31 + i, 2);
          const w = (roll(n * 31 + i, 3) - 0.5) * 0.9;
          const p = (u: number, z: number, k: number): RoundPoint => [cx + Math.cos(a + w * u * u) * (r * 0.6 + len * u), cy + Math.sin(a + w * u * u) * (r * 0.6 + len * u), z, part.thick * k];
          chain(smooth([p(0, part.from, 1), p(0.22, part.from * 0.62, 0.9), p(0.5, part.from * 0.12, 0.72), p(0.75, 0.5, 0.5), p(1, -4, 0.3)]), mat, live, { flute: [5, 0.1] });
        }
        break;
      }
      case 'ribs': {
        const round = need(rounds, part.round);
        for (let i = 0; i < part.count; i++) {
          const t = part.count > 1 ? i / (part.count - 1) : 0;
          const z = part.z[0] + (part.z[1] - part.z[0]) * t;
          const [cx, cy, r] = at(round, z);
          // Widest in the middle of the cage, closing toward the neck.
          const w = part.wide[0] + (part.wide[1] - part.wide[0]) * Math.sin(Math.PI * (0.25 + 0.6 * t));
          const d = part.deep[0] + (part.deep[1] - part.deep[0]) * Math.sin(Math.PI * (0.2 + 0.6 * t));
          for (const s of [-1, 1]) {
            // Some are broken off short.
            const whole = roll(n * 31 + i, s + 2) > 0.22 ? 1 : 0.45 + 0.3 * roll(n * 31 + i, s + 6);
            const pts: RoundPoint[] = [];
            for (let j = 0; j <= 8; j++) {
              const u = (j / 8) * whole;
              const a = Math.PI * (0.08 + 0.86 * u);
              pts.push([cx + s * (r * 0.3 + Math.sin(a) * w), cy + ((1 - Math.cos(a)) / 2) * d, z + part.drop * (0.25 * Math.sin(Math.PI * u) - u), part.thick * (1 - 0.35 * u)]);
            }
            chain(smooth(pts), mat, live);
          }
        }
        break;
      }
    }
  });
  // Paths go in last, over everything, so nothing ever blocks them.
  prims.push(...late, ...ways);
  let [z0, z1] = [Infinity, -Infinity];
  const tiles = new Map<number, readonly [number, number]>();
  for (const p of prims) {
    if (p.mat < 0) continue;
    z0 = Math.min(z0, p.b[2]);
    z1 = Math.max(z1, p.b[5]);
    for (let ty = Math.floor(p.b[1] / MASS_TILE); ty <= Math.floor(p.b[4] / MASS_TILE); ty++) for (let tx = Math.floor(p.b[0] / MASS_TILE); tx <= Math.floor(p.b[3] / MASS_TILE); tx++) if (reaches(p, tx, ty)) tiles.set((ty + 512) * 1024 + tx + 512, [tx, ty]);
  }
  const things: MassPlan['things'][number][] = [];
  (def.spots ?? []).forEach((s, n) => {
    const there = (i: number): boolean => (s.chance ?? 1) >= 1 || roll(9001 + n, i) < (s.chance ?? 1);
    if (s.at && there(0)) things.push({ thing: s.thing, x: s.at[0], y: s.at[1], z: s.at[2], angle: Math.atan2(-s.at[1], -s.at[0]) });
    const w = s.along;
    if (w) for (let i = 0; i < w.count; i++) {
      if (!there(i + 1)) continue;
      const z = Math.round((w.z[0] + ((w.z[1] - w.z[0]) * (i + 0.2 + 0.6 * roll(9101 + n, i))) / w.count) * 2) / 2;
      const [x, y, a] = onLedge(need(ledges, w.ledge), z);
      const off = (s.aside ?? 0) * (need(ledges, w.ledge).inside ? 1 : -1);
      things.push({ thing: s.thing, x: x + Math.cos(a) * off, y: y + Math.sin(a) * off, z, angle: a + Math.PI / 2 });
    }
  });
  return { prims, z0: Math.floor(z0), z1: Math.ceil(z1) + 1, tiles: [...tiles.values()], living: prims.some((p) => p.live), things };
}

function walk(a: MassPoint, c: MassPoint, width: number, mat: number, live: boolean): Walk {
  const w = width / 2 + 0.5;
  return { k: 'walk', a, c, width, mat, live, b: [Math.min(a[0], c[0]) - w, Math.min(a[1], c[1]) - w, Math.min(a[2], c[2]) - 3, Math.max(a[0], c[0]) + w, Math.max(a[1], c[1]) + w, Math.max(a[2], c[2]) + 4] };
}

/** Might a solid have cells in the square (its middle line passes near enough)? */
function reaches(p: Prim, tx: number, ty: number): boolean {
  const mx = (tx + 0.5) * MASS_TILE;
  const my = (ty + 0.5) * MASS_TILE;
  const half = MASS_TILE * Math.SQRT1_2;
  if (p.k === 'lump') return Math.hypot(Math.max(0, Math.abs(mx - p.at[0]) - 8) / p.size[0], Math.max(0, Math.abs(my - p.at[1]) - 8) / p.size[1]) < 1 + p.rough;
  if (p.k === 'ledge') {
    for (let i = 0; i < p.turns.length; i += 8) {
      const [x, y, r] = at(p.round, p.z[0] + i / 2);
      if (Math.hypot(x - mx, y - my) < r + p.width + half) return true;
    }
    return false;
  }
  const [dx, dy] = [p.c[0] - p.a[0], p.c[1] - p.a[1]];
  const t = Math.max(0, Math.min(1, ((mx - p.a[0]) * dx + (my - p.a[1]) * dy) / Math.max(1e-6, dx * dx + dy * dy)));
  const r = p.k === 'cone' ? Math.max(p.a[3], p.c[3]) * (1 + (p.flute?.[1] ?? 0)) : p.width / 2;
  return Math.hypot(p.a[0] + dx * t - mx, p.a[1] + dy * t - my) < r + half + 0.5;
}
