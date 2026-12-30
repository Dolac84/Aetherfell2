// Where a ship comes in at a place: the free berth of its harbour, or the nearest shore she can run up on, and the way between there and the open sea
import type { GroundMaker, Landfall, Location, SimState, Vec2 } from '../../types';
import { CONTENT } from '../../content';
import { portOfSite } from './crossings';
import { type Moor, type Span } from './decks';
import { moorPost } from './moorings';
import { shoreKnown } from './landWarm';
import { REGION_SIZE, greatAround, siteAtHand, siteInRegion, siteName, siteSpot, spotRadius } from './sites';
import { openSeaBy, openWater, seaLane } from './seaLanes';
import { landsBySeed } from './wayParts';

/** Off the pier's end by this much (m) lies the middle of a ship that has just come in. */
const OFF = 4;
/** A place this near the sea (m past its edge) can be landed at from a boat. */
const SHORE = 240;

/** What of a place says where it is come at from the sea. */
type Spot = Pick<Location, 'kind' | 'pos' | 'radius'>;

/** The harbour berth of a place, on the sea; null: it has none. (Laying out a harbour is slow: once a place, see `fallsOf`.) */
function portOf(seed: number, l: Spot): Landfall | null {
  const land = landsBySeed.get(seed);
  if (!land || !CONTENT.world.water.harbour.sites.includes(l.kind) || !openSeaBy(seed, l.pos, l.radius + 420)) return null;
  const site = siteInRegion(seed, ...regionOf(l.pos), (x, y) => land.rawGround(x, y, 3));
  const h = site ? portOfSite(seed, site) : null;
  const s = h?.spans.find((q) => q.basin);
  const m = s?.moors?.find((q) => q.side === 0);
  const b = s?.basin?.boxes[1];
  return s && m && b && s.basin?.level === 0 ? berth(s, m, b) : null;
}

const regionOf = (p: Vec2): [number, number] => [Math.floor(p.x / REGION_SIZE), Math.floor(p.y / REGION_SIZE)];

/** Bearings off the straight way in from the sea that a landing is looked for along, and how much of a climb (m in 8) is still a beach. */
const ROUND = [0, 0.22, -0.22, 0.45, -0.45, 0.7, -0.7, 1, -1];
const GENTLE = 1.6;
const STEEP = 3.6;

/** Where a boat can be run up on the shore by a place, the gentlest there is; null: no sea near it, or cliffs all along. */
function beachOf(seed: number, l: Spot): Landfall | null {
  const land = landsBySeed.get(seed);
  const sea = land ? openSeaBy(seed, l.pos, l.radius + SHORE) : null;
  if (!land || !sea) return null;
  const at = (x: number, y: number): number => land.levelled?.(x, y, land.rawGround(x, y), false) ?? land.rawGround(x, y);
  const d = Math.hypot(l.pos.x - sea.x, l.pos.y - sea.y);
  const a0 = Math.atan2(sea.y - l.pos.y, sea.x - l.pos.x);
  let best: Landfall | null = null;
  let least = STEEP;
  for (const w of ROUND) {
    const [ux, uy] = [-Math.cos(a0 + w), -Math.sin(a0 + w)];
    const from = { x: l.pos.x - ux * d, y: l.pos.y - uy * d };
    if (at(from.x, from.y) > -2 || (w && !openWater(seed, sea, from, -2))) continue;
    for (let k = 0; k < d - l.radius * 0.5; k += 2) {
      const [x, y] = [from.x + ux * k, from.y + uy * k];
      const g = at(x, y);
      if (g < -0.9) continue;
      const climb = Math.max(at(x + ux * 8, y + uy * 8), at(x + ux * 4, y + uy * 4) * 1.6) - g;
      if (climb < least) [best, least] = [{ at: { x, y }, yaw: Math.atan2(uy, ux), out: w ? [from, sea] : [sea] }, climb];
      break;
    }
    if (least < GENTLE) break;
  }
  return best;
}

/**
 * Where a place is come at from the sea, a piece at a time: the plans of the cities by it first, then its shore, then its
 * harbour. `known`: its own plan is at hand. A lesser city whose plan is not is never laid out before its own time: no
 * pier is known there till someone comes near (moorings.ts has it looked for again).
 */
export function* fallsOf(seed: number, l: Spot, known: boolean): Generator<void, NonNullable<Location['falls']>> {
  const land = landsBySeed.get(seed);
  const at = regionOf(l.pos);
  const probe = (x: number, y: number): number => land?.rawGround(x, y, 3) ?? 0;
  while (land && !shoreKnown(land, l.kind, ...at)) yield;
  const beach = beachOf(seed, l);
  yield;
  const plan = known || CONTENT.sites[l.kind]?.layout.shape !== 'city' || greatAround(seed, ...at, 2, probe).some((g) => g.rx === at[0] && g.ry === at[1]);
  return { ...(beach ? { beach } : {}), pier: plan ? portOf(seed, l) : null };
}

/**
 * Finds where the known places are come at from the sea, one place after another: each call asks the other cores for it
 * (`maker`), or without them works its next piece here. True while one is being worked out here.
 */
export function surveyor(): (state: SimState, raw: (x: number, y: number) => number, maker: GroundMaker | null) => boolean {
  let at: Location | undefined;
  let known = false;
  let work: ReturnType<typeof fallsOf> | null = null;
  return (state, raw, maker) => {
    if (!at || at.falls?.pier !== undefined || !state.locations.includes(at)) {
      [at, work] = [state.locations.find((q) => q.falls?.pier === undefined), null];
      if (at) known = siteAtHand(state.seed, ...regionOf(at.pos), raw);
    }
    if (!at) return false;
    if (maker) {
      const falls = maker.falls(at, known);
      if (falls) at.falls = falls;
      return false;
    }
    const n = (work ??= fallsOf(state.seed, at, known)).next();
    if (n.done) at.falls = n.value;
    return !n.done;
  };
}

function berth(s: Span, m: Moor, b: readonly [number, number, number, number]): Landfall {
  const post = moorPost(s, m);
  const yaw = post.angle + Math.PI;
  const [ux, uy] = [Math.cos(yaw), Math.sin(yaw)];
  const off = (d: number): Vec2 => ({ x: post.pos.x + ux * d, y: post.pos.y + uy * d });
  // The dredged way out runs straight on from the pier's end.
  const far = Math.max(40, s.axis === 'x' ? b[2] - b[0] : b[3] - b[1]);
  return { at: off(OFF), yaw: yaw + Math.PI / 2, out: far > 80 ? [off(40), off(far)] : [off(far)] };
}

/** The sea road between two spots, from berth, beach or open water to another (points between them); null: no sea joins them. */
export function seaRoad(state: SimState, a: Vec2, b: Vec2): Vec2[] | null {
  const [oa, ob] = [outOf(state, a), outOf(state, b)];
  const lane = seaLane(state.seed, oa[oa.length - 1] ?? a, ob[ob.length - 1] ?? b);
  if (!lane) return null;
  if (openWater(state.seed, a, b, -2)) return [];
  return [...oa, ...lane, ...[...ob].reverse()];
}

/** The way out to sea from a spot where ships lie (none: it is out there already). */
export function outOf(state: SimState, p: Vec2): Vec2[] {
  for (const l of state.locations) for (const f of [l.falls?.pier, l.falls?.beach]) if (f && Math.hypot(f.at.x - p.x, f.at.y - p.y) < 40) return f.out;
  return [];
}

/** Regions round a spot, nearest first, out to where coasters hear of other ports. */
const REACH = 15;
const RING: [number, number][] = [];
for (let i = -REACH; i <= REACH; i++) for (let j = -REACH; j <= REACH; j++) if (i * i + j * j <= REACH * REACH) RING.push([i, j]);
RING.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);

/**
 * Ports are known of from far off: seafarers talk. A few regions a look round the party, every place of the coast in
 * them joins the places the world knows (its name only; nothing of it is built till someone comes near).
 */
export function portTalk(): (state: SimState, at: Vec2, raw: (x: number, y: number) => number, few: number) => void {
  const swept = new Set<string>();
  let here = '';
  let next = 0;
  return (state, at, raw, few) => {
    const [rx, ry] = [Math.floor(at.x / REGION_SIZE), Math.floor(at.y / REGION_SIZE)];
    const key = `${state.seed}:${rx},${ry}`;
    if (key !== here) [here, next] = [key, 0];
    for (let n = few; n > 0 && next < RING.length; next++) {
      const [i, j] = RING[next] as [number, number];
      const k = `${rx + i},${ry + j}`;
      if (swept.has(k)) continue;
      swept.add(k);
      n--;
      const spot = siteSpot(state.seed, rx + i, ry + j, raw);
      if (!spot || !CONTENT.sites[spot.kind]?.shore) continue;
      if (state.locations.some((l) => Math.floor(l.pos.x / REGION_SIZE) === spot.rx && Math.floor(l.pos.y / REGION_SIZE) === spot.ry)) continue;
      state.locations.push({ id: state.locations.length, kind: spot.kind, name: siteName(state.seed, spot.rx, spot.ry, spot.kind), pos: { x: spot.cx, y: spot.cy }, radius: spotRadius(state.seed, spot), discovered: false, populated: false });
    }
  };
}
