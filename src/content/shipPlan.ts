// Ships' hulls from a few measures: hull, envelope, decks, stairs, cuts and the fittings every ship has, swept from a ShipPlan
import type { CraftDef, Fitting, HullBox } from '../types';
import { sweep, type Sweep } from './hullSweep';
import { deckWalk } from './shipWalk';

const Q = Math.PI / 2;

/**
 * One kind of airship, in its own metres: x runs stern (0) to stem (`length`), y port to starboard about the keel line
 * (`beam` + 1.75 from the box's side), z up from the keel. A round-bellied hull with a bow drawn to a point and a keel
 * that sweeps up into stem and stern; a hold below the main deck, a raised stern deck over a cabin, a sailcloth envelope
 * high overhead on rope stays. A new kind is a new plan (content/crafts.ts), never new code.
 */
export interface ShipPlan {
  length: number;
  /** Half the beam at its widest. */
  beam: number;
  /** Deck heights over the keel: the hold floor, the main deck, and the stern deck, which runs from the stern to `aft`. */
  floor: number;
  main: number;
  quarter: number;
  aft: number;
  /** The deck draws to a point over its last `bow` m; the keel rises `rise[0]` m into the stem (over the last `bow - 2` m) and `rise[1]` into the stern (over its first 4). */
  bow: number;
  rise: readonly [number, number];
  /** The gas envelope of an airship: its middle (x, height over the keel) and half-sizes. Null for a ship of the sea. */
  envelope: { x: number; z: number; rx: number; ry: number; rz: number } | null;
  /** The mast of a ship of the sea: its foot (x), and how high over the keel its yard hangs. A platform just under the yard is reached by the shrouds. */
  mast?: { x: number; yard: number; half: number };
  /** Where (x) each pair of rope stays rises from the bulwarks into the envelope. */
  stays: readonly number[];
  /** Stern end of the 3 m hatch down to the hold; the stairs rise from the hold floor toward the bow. */
  hatch: number;
  /** Where (x) the rope ladder hangs down the port side, and the plank runs out to starboard (null: none). */
  ladder: number;
  plank: number | null;
  /** The cathead (x), a beam out over the starboard bow the anchor's chain is made fast past (null: no anchor). */
  cathead: number | null;
  /** How far the bowsprit runs out past the stem. */
  bowsprit: number;
  /** Tile kinds: the hull's strakes, its dark trim (wale, rail cap, posts) and the envelope's cloth. */
  mats: { hull: string; trim: string; cloth: string };
}

/** A plan's shape, worked out once: where its decks are at each x, and where things stand aboard. */
export interface ShipFrame {
  plan: ShipPlan;
  /** The keel line across (y). */
  yc: number;
  /** Deck height at x (the stern deck abaft `aft`). */
  top: (x: number) => number;
  /** Width of the deck at x seen from above, 0..1 of the beam: a square stern, a long bow drawn to a point. */
  width: (x: number) => number;
  /** Is (x, y) inside the deck seen from above? */
  inPlan: (x: number, y: number) => boolean;
  /** The outermost half-metre column of deck at x on one side (-1 port, 1 starboard). */
  edgeY: (x: number, side: number) => number;
  inEnvelope: (x: number, y: number, z: number) => boolean;
}

export function shipFrame(p: ShipPlan): ShipFrame {
  const yc = p.beam + 1.75;
  const L = p.length;
  const stern = 0.78;
  const width = (x: number): number => (x < 3 ? stern + (1 - stern) * Math.sqrt(x / 3) : x > L - p.bow ? Math.max(0, 1 - ((x - (L - p.bow)) / p.bow) ** 2) : 1);
  const inPlan = (x: number, y: number): boolean => x >= 0 && x < L && Math.abs(y - yc) < p.beam * width(x);
  const top = (x: number): number => (x < p.aft ? p.quarter : p.main);
  const edgeY = (x: number, side: number): number => {
    let y = Math.floor((yc - 0.25) * 2) / 2;
    while (inPlan(x + 0.25, y + 0.25 + side * 0.5)) y += side * 0.5;
    return y;
  };
  const e = p.envelope;
  const inEnvelope = (x: number, y: number, z: number): boolean => !!e && ((x - e.x) / e.rx) ** 2 + ((y - yc) / e.ry) ** 2 + ((z - e.z) / e.rz) ** 2 < 1;
  return { plan: p, yc, top, width, inPlan, edgeY, inEnvelope };
}

/** The hull and envelope of a plan as sweeps (exported for the tightness check). */
export function shipSweeps(f: ShipFrame): { hull: Sweep; envelope: Sweep | null } {
  const p = f.plan;
  const { yc, top, inPlan, inEnvelope } = f;
  const L = p.length;
  const keelBow = p.bow - 2;
  const bottom = (x: number): number => 0.5 + (x > L - keelBow ? p.rise[0] * ((x - (L - keelBow)) / keelBow) ** 2 : x < 4 ? p.rise[1] * ((4 - x) / 4) ** 2 : 0);
  // The round of the bilge: half the beam at the keel, the full beam 2.5 m up.
  const section = (h: number): number => (h < 0 ? 0 : 0.5 + 0.5 * Math.sqrt(Math.min(1, h / 2.5)));
  const inHull = (x: number, y: number, z: number): boolean => z >= bottom(x) && z < top(x) && inPlan(x, yc + (y - yc) / Math.max(1e-6, section(z - bottom(x))));
  // A metre-high bulwark round the edge of each deck.
  const bulwark = (x: number, y: number, z: number): boolean =>
    z >= top(x) && z < top(x) + 1 && inPlan(x, y) && [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([dx = 0, dy = 0]) => !inPlan(x + dx, y + dy) || top(x + dx) < top(x));
  const e = p.envelope;
  const half = (v: number, up: boolean): number => (up ? Math.ceil(v * 2) : Math.floor(v * 2)) / 2;
  return {
    // The shell (two cells deep where it curves), the decks and the hold floor show; the hold and the stern cabin are hollow.
    hull: {
      solid: (x, y, z) => inHull(x, y, z) || bulwark(x, y, z),
      keep: (x, _y, z, edge) => edge || z >= top(x) || z < p.floor || z >= top(x) - 0.5 || (x < p.aft && z >= p.main - 0.5 && z < p.main),
      // A dark wale along the side under the deck and a dark cap along the top of the bulwark.
      mat: (x, y, z) => ((z >= p.main - 1 && z < p.main - 0.5 && Math.abs(y - yc) > p.beam * f.width(x) - 1) || z >= top(x) + 0.5 ? p.mats.trim : p.mats.hull),
      from: [0, 0, 0],
      to: [L, yc * 2 + 0.5, p.quarter + 1],
    },
    envelope: e && {
      solid: inEnvelope,
      keep: (_x, _y, _z, edge) => edge,
      mat: p.mats.cloth,
      from: [half(e.x - e.rx - 0.25, false), half(yc - e.ry - 0.25, false), half(e.z - e.rz - 0.25, false)],
      to: [half(e.x + e.rx + 0.25, true), half(yc + e.ry + 0.25, true), half(e.z + e.rz + 0.25, true)],
    },
  };
}

const box = (from: readonly [number, number, number], to: readonly [number, number, number], shape: string | null, mat?: string, rot?: number): HullBox => ({ from, to, shape, mat, rot, fine: true });

/** A flight of half-metre stair cells, `n` long, rising `dir` (+1 toward the bow, -1 toward the stern). */
const flight = (x: number, y0: number, y1: number, z: number, n: number, dir: number, mat: string): HullBox[] =>
  Array.from({ length: n }, (_, k) => box([x + dir * k * 0.5, y0, z + k * 0.5], [x + dir * k * 0.5 + 0.5, y1, z + k * 0.5 + 0.5], 'stair', mat, dir > 0 ? 0 : 2));

/** Everything built of cells: hull, envelope, keel, bowsprit, stays, the cuts (hatch, cabin door, gaps in the rail) and stairs. */
function cells(f: ShipFrame): HullBox[] {
  const p = f.plan;
  const { yc, top } = f;
  const { hull, trim } = p.mats;
  const s = shipSweeps(f);
  const L = p.length;
  const stay = (x: number): HullBox[] =>
    [-1, 1].map((side) => {
      const y = f.edgeY(x, side);
      let z = top(x) + 1;
      while (p.envelope && z < p.envelope.z + p.envelope.rz && !f.inEnvelope(x + 0.25, y + 0.25, z + 0.25)) z += 0.5;
      return box([x, y, top(x) + 1], [x + 0.5, y + 0.5, z + 0.5], 'postThin', trim);
    });
  const stairs = Math.round((p.quarter - p.main) / 0.5);
  // The stern deck's stairs hug both sides, their top step against its fore edge.
  const sx = p.aft + 0.5 * (stairs - 1);
  const so = p.beam - 0.75;
  const door = Math.min(2, p.quarter - p.main - 0.5);
  const out: HullBox[] = [
    ...sweep(s.hull),
    ...(s.envelope ? sweep(s.envelope) : []),
    box([3, yc - 0.25, 0], [L - 5, yc + 0.25, 0.5], 'vee', hull),
    box([L - 1, yc - 0.25, p.main], [L + 1, yc + 0.25, p.main + 0.5], 'cube', trim),
    box([L + 1, yc - 0.25, p.main + 0.5], [L - 1 + p.bowsprit, yc + 0.25, p.main + 1], 'cube', trim),
    ...p.stays.flatMap(stay),
    // Cut out: the hatch, the cabin door (through both layers of the bulkhead), gaps in the stern deck's rail for its stairs, and in the bulwark for the ladder.
    box([p.hatch, yc + 0.25, p.main - 0.5], [p.hatch + 3, yc + 1.75, p.main], null),
    box([p.aft - 1, yc - 0.75, p.main], [p.aft, yc + 0.75, p.main + door], null),
    box([p.aft - 0.5, yc - so, p.quarter], [p.aft, yc - so + 1, p.quarter + 1], null),
    box([p.aft - 0.5, yc + so - 1, p.quarter], [p.aft, yc + so, p.quarter + 1], null),
    box([p.ladder - 0.75, yc - p.beam - 0.25, p.main], [p.ladder + 0.75, yc - p.beam + 0.75, p.main + 1], null),
    // Stairs: down the hatch to the hold, and up both sides to the stern deck.
    ...flight(p.hatch, yc + 0.25, yc + 1.75, p.floor, Math.round((p.main - p.floor) / 0.5), 1, hull),
    ...flight(sx, yc - so, yc - so + 1, p.main, stairs, -1, hull),
    ...flight(sx, yc + so - 1, yc + so, p.main, stairs, -1, hull),
  ];
  if (p.plank !== null) {
    // The launching plank out to starboard: a gap in the bulwark and a thin board a metre wide.
    out.push(box([p.plank - 0.5, yc + p.beam - 0.75, p.main], [p.plank + 0.5, yc + p.beam + 0.25, p.main + 1], null));
    out.push(box([p.plank - 0.5, yc + p.beam - 0.25, p.main - 0.5], [p.plank + 0.5, yc + p.beam + 3.25, p.main], 'slabHigh', hull));
  }
  if (p.cathead !== null) {
    // The cathead: a gap in the starboard bow's bulwark and a short beam out over it.
    out.push(box([p.cathead - 0.5, yc, p.main], [p.cathead + 1, yc + p.beam + 1.25, p.main + 1], null));
    out.push(box([p.cathead, yc + 1.75, p.main - 0.5], [p.cathead + 0.5, yc + 3.25, p.main], 'cube', trim));
  }
  if (p.mast) out.push(...mastOf(p.mast, yc, p.floor, trim));
  return out;
}

/** A mast from the floor `z` it is stepped on up past its yard, the yard across it, and a platform under the yard to stand and look out from. */
export function mastOf(m: { x: number; yard: number; half: number }, yc: number, z: number, mat: string, top = true): HullBox[] {
  const y = Math.floor(yc * 2) / 2 - (yc % 1 === 0 ? 0 : 0.5);
  const out = [
    box([m.x - 0.5, y, z], [m.x, y + 0.5, m.yard + 2], 'column', mat),
    box([m.x - 0.5, yc - m.half, m.yard], [m.x, yc + m.half, m.yard + 0.5], 'beam', mat, 1),
  ];
  if (top) {
    // Open to starboard, where the shrouds come up, and railed on its other sides.
    out.push(box([m.x - 2.5, y - 0.5, m.yard - 2], [m.x - 0.5, y + 1, m.yard - 1.5], 'slabHigh', mat));
    out.push(box([m.x - 2.5, y - 0.5, m.yard - 1.5], [m.x - 2, y + 1, m.yard - 1], 'cube', mat));
  }
  return out;
}

/** The fittings every ship of a plan has: hold, ladder, propeller, plank, and the anchor with its winch where there is a cathead. */
function fittings(f: ShipFrame): Fitting[] {
  const p = f.plan;
  const { yc } = f;
  const ladderY = yc - p.beam - 0.45;
  const out: Fitting[] = [
    { thing: 'shipHold', at: [p.hatch - 2, yc - 2.05, p.floor], face: Q },
    // A rope ladder down the port side, long enough to reach the ground on a slope; the propeller astern on a shaft from the stern post.
    { thing: 'ropeLadder', at: [p.ladder, ladderY, -1.5], tie: [p.ladder, ladderY + 0.15, p.main + 0.3] },
    { thing: 'shipPropeller', at: [-0.7, yc, 1.4] },
  ];
  if (p.plank !== null) out.push({ thing: 'launchPlank', at: [p.plank, yc + p.beam + 1.75, p.main], face: Q });
  if (p.cathead !== null) {
    // The anchor lies loose on the foredeck, its chain made fast just past the end of the cathead (clear of it, so a climber's
    // head does not hit it); beside it the winch lever, worked hard forward, hauls the anchor back aboard from wherever it lies.
    out.push({ thing: 'shipAnchor', at: [p.cathead - 0.6, yc + 1.2, p.main], loose: true, tie: [p.cathead + 0.25, yc + 3.7, p.main + 0.3] });
    out.push({ thing: 'anchorWinch', at: [p.cathead - 2, yc - 1.2, p.main] });
  }
  return out;
}

/** The box a craft's cells fill, from its keel's corner. */
export function boxOf(hull: readonly HullBox[]): Pick<CraftDef, 'size' | 'low'> {
  const ends = (k: number): number => Math.ceil(Math.max(...hull.map((b) => b.to[k] ?? 0)));
  const low = (k: number): number => Math.floor(Math.min(0, ...hull.map((b) => b.from[k] ?? 0)));
  return { size: [ends(0), ends(1) + 1, ends(2) + 1], low: [low(0), low(1)] };
}

/** How a kind flies or sails (CraftDef without its cells and fittings). */
export type Flight = Omit<CraftDef, 'size' | 'low' | 'pivot' | 'hull' | 'fittings'>;

/** A whole craft from its plan, how it flies and what its kind fits aboard besides what every ship has. */
export function shipCraft(p: ShipPlan, fly: Flight, extra: (f: ShipFrame) => Fitting[]): CraftDef {
  const f = shipFrame(p);
  const hull = cells(f);
  return {
    ...boxOf(hull),
    pivot: [p.length / 2, f.yc],
    hull,
    fittings: [...fittings(f), ...extra(f)],
    walk: deckWalk(f),
    ...fly,
    ...(fly.lift ? { lift: { ...fly.lift, mat: p.mats.cloth } } : {}),
  };
}
