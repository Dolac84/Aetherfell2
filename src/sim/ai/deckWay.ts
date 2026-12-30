// Finding the way over a ship's decks: craft metres to the world and back, clear deck between two spots, the walkway's shortest ways, and one tick of walking there
import type { CraftDef, Creature, DeckWalk, Entity, SimContext } from '../../types';
import { drive } from './gait';

/** Seconds between finding the way again (a walkway point, or straight there). */
const REPLAN = 0.5;

export type P3 = readonly [number, number, number];

/** Craft metres to the world, and back. */
export function toWorld(s: Entity, cd: CraftDef, x: number, y: number): { x: number; y: number } {
  const c = Math.cos(s.angle);
  const n = Math.sin(s.angle);
  const dx = x - cd.pivot[0];
  const dy = y - cd.pivot[1];
  return { x: s.pos.x + dx * c - dy * n, y: s.pos.y + dx * n + dy * c };
}
export function toLocal(s: Entity, cd: CraftDef, x: number, y: number): [number, number] {
  const c = Math.cos(s.angle);
  const n = Math.sin(s.angle);
  const dx = x - s.pos.x;
  const dy = y - s.pos.y;
  return [cd.pivot[0] + dx * c + dy * n, cd.pivot[1] - dx * n + dy * c];
}

/** Each walkway's shortest distances between its points (worked out once per kind of ship). */
const apart = new WeakMap<DeckWalk, number[][]>();
function distances(w: DeckWalk): number[][] {
  let d = apart.get(w);
  if (d) return d;
  const n = w.points.length;
  d = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)));
  for (const [a, b] of w.links) {
    const [pa, pb] = [w.points[a], w.points[b]];
    d[a][b] = d[b][a] = Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
  }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (d[i][k] + d[k][j] < d[i][j]) d[i][j] = d[i][k] + d[k][j];
  apart.set(w, d);
  return d;
}

/** Is there deck all along from a to b (no hatch, no edge, no step) with nothing in the way of a body a little either side? */
function clear(ctx: SimContext, s: Entity, cd: CraftDef, a: P3, b: P3): boolean {
  if (Math.abs(a[2] - b[2]) > 0.4) return false;
  const vol = ctx.state.volume;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(len / 0.25));
  const [sx, sy] = len > 0 ? [(-(b[1] - a[1]) / len) * 0.25, ((b[0] - a[0]) / len) * 0.25] : [0, 0];
  const z = s.z + a[2];
  for (let i = 1; i <= n; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / n;
    const y = a[1] + ((b[1] - a[1]) * i) / n;
    // A post's spot stands close beside its fitting: the last steps there need only room for the body itself.
    const near = (n - i) * (len / n) < 0.6;
    for (const k of near ? [0] : [0, -1, 1]) {
      const p = toWorld(s, cd, x + sx * k, y + sy * k);
      if (Math.abs(vol.floorOn(s.id, p.x, p.y, z + 0.4) - z) > 0.3 || vol.solidBetween(p.x, p.y, z + 0.3, z + 1.7)) return false;
    }
  }
  return true;
}

/** The next place to make for on the way from `me` to `to` (craft metres): straight there if the way is clear, else along the walkway, joining it at a point in plain reach and leaving it at one in plain reach of `to`. */
export function nextStep(ctx: SimContext, s: Entity, cd: CraftDef, me: P3, to: P3): P3 {
  const w = cd.walk;
  if (!w || clear(ctx, s, cd, me, to)) return to;
  const d = distances(w);
  const span = (p: P3, q: P3): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
  // Walkway points in plain reach of a spot (none clear: the nearest on its deck).
  const reach = (p: P3): number[] => {
    const deck = w.points.map((q, i) => (Math.abs(q[2] - p[2]) < 0.6 ? i : -1)).filter((i) => i >= 0);
    const ok = deck.filter((i) => span(p, w.points[i]) < 0.5 || clear(ctx, s, cd, p, w.points[i]));
    return ok.length ? ok : deck.sort((i, j) => span(p, w.points[i]) - span(p, w.points[j])).slice(0, 1);
  };
  const outs = reach(to);
  let best: P3 = to;
  let bd = Infinity;
  for (const i of reach(me)) {
    for (const j of outs) {
      const len = span(me, w.points[i]) + d[i][j] + span(w.points[j], to);
      if (len >= bd) continue;
      bd = len;
      if (span(me, w.points[i]) >= 0.5) best = w.points[i];
      else if (i === j) best = to;
      // Already at the point: on to the next one along the way.
      else best = w.points.find((_, k) => k !== i && Math.abs(d[i][k] + d[k][j] - d[i][j]) < 1e-6 && w.links.some(([a, b]) => (a === i && b === k) || (b === i && a === k))) ?? to;
    }
  }
  return best;
}

/** Which deck a height (craft metres) is on: the nearest walkway height (the hold floor, the main deck, the stern deck). */
export function deckOf(cd: CraftDef, z: number): number {
  return (cd.walk?.points ?? []).reduce((b, p) => (Math.abs(p[2] - z) < Math.abs(b - z) ? p[2] : b), Infinity);
}

/** Seconds without getting nearer a kept walkway point before the way is found again (it fell down the hatch, was knocked off course, or the point was left from walking somewhere else). */
const STUCK = 3;
/** Farther than this from every point of the walkway they are off her decks (m). */
const OFF = 3.2;

/** Has a crew member got no nearer its kept walkway point for a while? */
function stuck(ctx: SimContext, e: Creature, s: Entity, cd: CraftDef): boolean {
  const c = e.crew;
  if (!c?.via) return true;
  const p = toWorld(s, cd, c.via[0], c.via[1]);
  const d = Math.hypot(p.x - e.pos.x, p.y - e.pos.y, s.z + c.via[2] - e.z);
  const t = ctx.state.tick;
  if (!c.gain || d < c.gain[0] - 0.2) {
    c.gain = [d, t];
    return false;
  }
  return t - c.gain[1] > STUCK / ctx.dt;
}

/** The walkway point nearest someone who is on none of it (m); null: they are on it. */
function offDeck(cd: CraftDef, me: P3): P3 | null {
  let best: P3 | null = null;
  let bd = Infinity;
  for (const p of cd.walk?.points ?? []) {
    const d = Math.hypot(p[0] - me[0], p[1] - me[1], p[2] - me[2]);
    if (d < bd) [best, bd] = [p, d];
  }
  return bd > OFF ? best : null;
}

/** One tick of walking a crew member over its ship toward `to` (craft metres) by the walkway: true while still on the way, false once within `arrive` of it. */
export function walkDeck(ctx: SimContext, e: Creature, s: Entity, cd: CraftDef, to: P3, speed: number, arrive: number): boolean {
  const c = e.crew;
  if (!c) return false;
  const [mx, my] = toLocal(s, cd, e.pos.x, e.pos.y);
  const me: P3 = [mx, my, deckOf(cd, e.z - s.z)];
  // A walkway point is kept until reached (half way down a stair the nearest point is back up it); the last leg straight there is looked at again now and then.
  const every = Math.round(REPLAN / ctx.dt);
  if (!c.via || (c.via[0] === to[0] && c.via[1] === to[1] ? ctx.state.tick % every === e.id % every : stuck(ctx, e, s, cd))) {
    // Down between hull and planking, off every deck: up and over onto the nearest of her walkway.
    const back = c.via && cd.float ? offDeck(cd, me) : null;
    if (back) {
      c.via = null;
      c.hop = { to: back, on: s.id, over: s.z + Math.max(cd.float?.rim ?? 0, back[2]) + 0.25, since: ctx.state.tick };
      return true;
    }
    c.via = nextStep(ctx, s, cd, me, to);
    delete c.gain;
  }
  const via = c.via;
  const goal = toWorld(s, cd, via[0], via[1]);
  const dx = goal.x - e.pos.x;
  const dy = goal.y - e.pos.y;
  const d = Math.hypot(dx, dy);
  const end = via[0] === to[0] && via[1] === to[1];
  if (d > (end ? arrive : 0.45)) {
    drive(ctx, e, (dx / d) * speed, (dy / d) * speed);
    e.angle = Math.atan2(dy, dx);
    return true;
  }
  if (!end) {
    c.via = null;
    delete c.gain;
    return true;
  }
  return false;
}
