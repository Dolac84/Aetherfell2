// Stacked floors in underworld halls: which upper decks stand over a tile, and which flight of a stair or ramp climbs it
import type { UnderRoomDef } from '../../types';
import { CONTENT, latticeRealmDef } from '../../content';
import { hash2 } from './noise';
import { landOf } from './terrain';
import { nodeKey, PITCH, planFor } from './underPlan';
import type { InHall } from './underRooms';

/**
 * A hall whose room has `tiers` (types/defs/under.ts) is built as floors stacked round an open well: the first deck runs
 * round all four walls (a band two or three tiles wide), the second (in three-floor halls) over two of them. A flight
 * climbs from the ground along the well's edge to the first deck, and another along the first deck to the second; the
 * well's edges and a few fallen-in deck tiles are drops straight down. Flips rolled per hall turn the plan four ways,
 * chosen so the ground flight stays out of the line of the doorways where it can. A pure function of the seed, read by
 * underSpot.ts; underLevels.ts writes it as ordinary cells.
 */

export type Tiers = NonNullable<UnderRoomDef['tiers']>;

export interface TierTile {
  /** Bit k − 1 set: a deck whose top is k × `height` m over the floor stands over this tile. */
  decks: number;
  /** Metres from one floor to the next. */
  height: number;
  /** A flight over this tile: from floor `level` − 1 to `level`, its `step`-th tile from the foot, climbing toward `dir` (quarter turns from +x). */
  flight: { level: number; step: number; dir: number; ramp: boolean } | null;
}

interface Plan {
  W: number;
  D: number;
  band: number;
  fx: boolean;
  fy: boolean;
  /** Tiles in each flight (stair 1 m a tile, ramp half that). */
  n1: number;
  n2: number;
  ramp1: boolean;
  ramp2: boolean;
}

const len = (t: Tiers, ramp: boolean): number => Math.ceil(t.height / (ramp ? 0.5 : 1));

type Full = Plan & { tiers: Tiers };
const plans = new Map<number, Full | null>();
let planSeed = Number.NaN;

/** The plan of a tiered hall, or null when its room has none, or it is too small, not squared, or cut by a river or a cave. */
export function tierPlan(seed: number, g: InHall): Full | null {
  if (!g.room.tiers) return null;
  if (seed !== planSeed || plans.size > 4096) {
    plans.clear();
    planSeed = seed;
  }
  const k = (g.i + 4096) * 8192 + (g.j + 4096);
  let p = plans.get(k);
  if (p === undefined) {
    p = clear(seed, g) ? makePlan(seed, g) : null;
    plans.set(k, p);
  }
  return p;
}

/** True when no river of the land nor a place's cave reaches into the hall (either would take tiles out of its floors). */
function clear(seed: number, g: InHall): boolean {
  const land = landOf(seed);
  const bank = latticeRealmDef(CONTENT)?.lattice?.water.bank ?? 3;
  const caverns = planFor(seed, g.i, g.j).caverns;
  for (let y = g.h.cy - g.h.hy; y <= g.h.cy + g.h.hy; y += 2) {
    for (let x = g.h.cx - g.h.hx; x <= g.h.cx + g.h.hx; x += 2) {
      const ws = land.waterSpotAt(x + 0.5, y + 0.5);
      if (ws && ws.edge < bank + 2) return false;
      if (caverns.some((c) => Math.hypot(x + 0.5 - c.cx, y + 0.5 - c.cy) < c.r * 1.2 + 2)) return false;
    }
  }
  return true;
}

function makePlan(seed: number, g: InHall): Full | null {
  const t = g.room.tiers;
  if (!t) return null;
  const great = planFor(seed, g.i, g.j).boost.has(nodeKey(g.i, g.j));
  if (g.biome.shape !== 'rooms' && !great) return null;
  const W = g.h.hx * 2 + 1;
  const D = g.h.hy * 2 + 1;
  const fit = (n: number, room: number): boolean => n <= room;
  // The ground flight runs along the well (W − 2·band long); the upper one up the first deck's band, clear of the landing.
  // A ramp, being twice as long, narrows the decks to two tiles to make room; where it still will not go, a stair.
  const three = t.levels >= 3;
  const slim = 2;
  const ramp = t.climb === 'ramp' && fit(len(t, true), W - 2 * slim) && (!three || fit(len(t, true), D - 2 * slim - 1));
  const band = ramp ? slim : Math.max(2, Math.min(3, Math.floor((Math.min(W, D) - 4) / 2)));
  const n1 = len(t, ramp);
  const n2 = n1;
  if (!fit(n1, W - 2 * band) || (three && !fit(n2, D - 2 * band - 1))) return null;
  const ramp1 = ramp;
  const ramp2 = ramp;
  // Of the four flips, the first (from a rolled start) whose ground flight is clear of the east-west doorway line.
  const my = g.j * PITCH + 8;
  const r0 = Math.floor(hash2(seed + 4501, g.i, g.j) * 4);
  let fx = false;
  let fy = false;
  for (let k = 0; k < 4; k++) {
    const r = (r0 + k) % 4;
    fx = (r & 1) === 1;
    fy = (r & 2) === 2;
    const row = fy ? g.h.cy + g.h.hy - band : g.h.cy - g.h.hy + band;
    if (Math.abs(row - my) > 1) break;
  }
  return { tiers: t, W, D, band, fx, fy, n1, n2, ramp1, ramp2 };
}

/** What of the stacked floors stands over hall tile (x, y) (nothing, in the well: still marked, so no dark river cuts the hall). */
export function tierTile(seed: number, x: number, y: number, g: InHall, p: Full): TierTile {
  const { W, D, band: b, tiers: t } = p;
  const u = p.fx ? g.h.hx - g.dx : g.dx + g.h.hx;
  const v = p.fy ? g.h.hy - g.dy : g.dy + g.h.hy;
  const out: TierTile = { decks: 0, height: t.height, flight: null };
  // The ground flight: along the well's first row, its top at the west band (in plan), its foot further in.
  if (v === b && u >= b && u < b + p.n1) out.flight = { level: 1, step: b + p.n1 - 1 - u, dir: p.fx ? 0 : 2, ramp: p.ramp1 };
  const inset = Math.min(u, W - 1 - u, v, D - 1 - v);
  if (inset < b) out.decks |= 1;
  const three = t.levels >= 3;
  // The upper flight: up the first deck's inner column toward the north band (in plan), which carries the second deck.
  if (three && u === b - 1 && v >= D - b - p.n2 && v < D - b) out.flight = { level: 2, step: v - (D - b - p.n2), dir: p.fy ? 3 : 1, ramp: p.ramp2 };
  const north = v >= D - b;
  const east = u >= W - b;
  if (three && (north || east)) out.decks |= 2;
  // Fallen-in tiles: never on the way up (the first deck's south and west bands, in plan) nor beside a landing.
  if (t.holes && hash2(seed + 4502, x, y) < t.holes) {
    const way = u < b || v < b;
    const landing = Math.abs(u - (b - 1)) <= 1 && Math.abs(v - (D - b)) <= 1;
    if (!way && !landing) out.decks &= three && (north || east) ? ~2 : ~1;
    // A tile under a fallen upper deck keeps its own floor (only one level falls in at a time).
  }
  return out;
}

/** Clear height a tiered hall needs: its top deck, then room to stand and swing on it. */
export function tierCeil(t: Tiers): number {
  return Math.ceil((Math.min(3, t.levels) - 1) * t.height + 3.5);
}
