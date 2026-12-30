// Boats and ships of the sea as data: each kind's plan, what it fits aboard, and how it rows, sails and rides the water
import type { CraftDef, Fitting } from '../types';
import { boatCells, type BoatPlan, boatWalk, halfAt } from './boatPlan';
import { boxOf, type Flight, shipCraft, type ShipPlan } from './shipPlan';

const Q = Math.PI / 2;

/** A fisher's skiff: two strokes long, shallow enough to go anywhere wet, wide open to a big sea. */
const ROWBOAT_PLAN: BoatPlan = {
  length: 6, beam: 1.5, yc: 2, floor: 0.5, rim: 1.5, stern: 0.75, taper: [3, 1.5], ends: 0, thwarts: [0.5, 2.5],
  mats: { hull: 'hullPlank', trim: 'post', cloth: 'sailcloth' },
};

/** A smack: the boat for going somewhere. One hand can sail her, two can sail and bail; her hold takes a season's catch. */
const SMACK_PLAN: BoatPlan = {
  length: 11, beam: 2, yc: 3, floor: 1, rim: 2, stern: 0.7, taper: [4.5, 2.5], ends: 0, thwarts: [4], foredeck: 9,
  mast: { x: 6, yard: 8, half: 2.5 },
  mats: { hull: 'hullPlank', trim: 'post', cloth: 'sailcloth' },
};

/** A sea raider's longship: oars and a red sail, tarred black, shallow enough to run up any beach. */
const LONGSHIP_PLAN: BoatPlan = {
  length: 17, beam: 2.25, yc: 3.5, floor: 1, rim: 2, stern: 0.1, taper: [6, 6], ends: 2, thwarts: [4, 5.5, 10.5, 12],
  mast: { x: 9, yard: 9, half: 3 },
  mats: { hull: 'hullTar', trim: 'post', cloth: 'sailRed' },
};

export const BOAT_PLANS: Record<string, BoatPlan> = { rowboat: ROWBOAT_PLAN, smack: SMACK_PLAN, longship: LONGSHIP_PLAN };

/** A trading cog: high-sided and slow, a deep hold, castles fore and aft of a single great sail. */
export const SEA_COG_PLAN: ShipPlan = {
  length: 20,
  beam: 3.75,
  floor: 1.5,
  main: 4.5,
  quarter: 7,
  aft: 6,
  bow: 9,
  rise: [3, 1.5],
  envelope: null,
  mast: { x: 14, yard: 15, half: 4 },
  stays: [],
  hatch: 9.5,
  ladder: 8,
  plank: null,
  cathead: 17,
  bowsprit: 3,
  mats: { hull: 'hullPlank', trim: 'post', cloth: 'sailStripe' },
};

/** What every kind shares: she is thrown about by a storm, and staves her planks in on what she runs into. */
const SEA: Pick<CraftDef, 'clearance' | 'storm' | 'crash' | 'reel'> = { clearance: 0.05, storm: { push: 1.2, down: 0 }, crash: { speed: 1.8, harm: 90, reach: 1.6 }, reel: 1.5 };

interface Trim {
  oars: number;
  accel: number;
  turn: number;
  draught: number;
  bears: number;
  grip: number;
  /** Canvas: rows of cloth, speed as a share of the wind's, and the wind all of it stands. */
  sail?: { width: number; rows: number; power: number; holds: number };
}

function handling(p: { mast?: BoatPlan['mast']; mats: { cloth: string } }, t: Trim, f: { yc: number; rim: number; keel: readonly [number, number, number, number]; line: number }): Flight {
  const m = p.mast;
  return {
    thrust: { channel: 'oars', speed: t.oars, accel: t.accel },
    turn: { channel: 'helm', rate: t.turn },
    float: { draught: t.draught, rim: f.rim, bears: t.bears, keel: f.keel, grip: t.grip, wind: 0.05, way: 2, still: t.sail ? 0.18 : 0.7, line: f.line, leak: 45 / t.bears, bail: { channel: 'bail', rate: 75 / t.bears } },
    ...(t.sail && m ? { sail: { channel: 'sail', mat: p.mats.cloth, at: { x: m.x, y0: f.yc - t.sail.width / 2, y1: f.yc + t.sail.width / 2, top: m.yard - 1 }, rows: t.sail.rows, power: t.sail.power, holds: t.sail.holds } } : {}),
    ...SEA,
  };
}

/** An open boat from its plan: hull, a tiller astern, an anchor with its cleat in the bow, a bucket, and a ladder over the side to climb back aboard by. */
function boatCraft(p: BoatPlan, t: Trim, extra: readonly Fitting[]): CraftDef {
  const { yc, length: L, floor } = p;
  const hull = boatCells(p);
  const bow = L - p.taper[0] * 0.62;
  const wide = L * 0.42;
  const edge = Math.ceil((yc + halfAt(p, wide)) * 2) / 2;
  return {
    ...boxOf(hull),
    pivot: [L / 2, yc],
    hull,
    walk: boatWalk(p),
    fittings: [
      { thing: 'boatAnchor', at: [bow, yc + 0.5, floor], loose: true, tie: [L - 0.8, yc, p.rim] },
      { thing: 'anchorCleat', at: [p.foredeck ?? L - 1.2, yc, p.foredeck ? p.rim : floor] },
      { thing: 'boatLadder', at: [wide, edge + 0.15, -1.6], tie: [wide, edge + 0.05, p.rim], face: Q },
      ...extra,
    ],
    ...handling(p, t, { yc, rim: p.rim, keel: [0, yc - p.beam, L, yc + p.beam], line: floor }),
  };
}

export const ROWBOAT: CraftDef = boatCraft(ROWBOAT_PLAN, { oars: 2.6, accel: 0.7, turn: 0.7, draught: 0.32, bears: 700, grip: 1.6 }, [
  { thing: 'tiller', at: [0.75, 2, 0.5] },
  { thing: 'oars', at: [3.3, 2, 0] },
  { thing: 'bailer', at: [1.3, 2.6, 0.5] },
]);

/** Ropes from the sides up to the masthead, and a pennant over it to read the wind by. */
const rigging = (p: { mast?: BoatPlan['mast']; yc: number }, half: number, rim: number, pennant: string): Fitting[] => {
  const m = p.mast;
  if (!m) return [];
  return [
    ...[-1, 1].map((s): Fitting => ({ thing: 'shroud', at: [m.x - 1.2, p.yc + s * half, rim], tie: [m.x - 0.4, p.yc + s * 0.4, m.yard - 0.2], face: s * Q })),
    { thing: pennant, at: [m.x - 0.25, p.yc, m.yard + 1.4] },
  ];
};

export const SMACK: CraftDef = boatCraft(SMACK_PLAN, { oars: 1.3, accel: 0.35, turn: 0.42, draught: 0.7, bears: 2600, grip: 1.2, sail: { width: 4, rows: 4, power: 0.8, holds: 9 } }, [
  { thing: 'tiller', at: [0.75, 3, 1] },
  { thing: 'oars', at: [4.8, 3, 0.5] },
  { thing: 'sheets', at: [5, 4.3, 1] },
  { thing: 'bailer', at: [2.4, 4.1, 1] },
  { thing: 'netDrum', at: [2.6, 2, 1], face: Math.PI },
  { thing: 'seineNet', at: [3.4, 2.1, 1], loose: true, tie: [0, 3, 2] },
  { thing: 'mendChest', at: [7.4, 1.9, 1], face: Q },
  { thing: 'shipHold', at: [8.2, 3, 1], face: Math.PI },
  { thing: 'shipLamp', at: [0.3, 1.9, 2] },
  ...rigging(SMACK_PLAN, 1.75, 2, 'pennantBlue'),
]);

export const LONGSHIP: CraftDef = boatCraft(LONGSHIP_PLAN, { oars: 2.4, accel: 0.4, turn: 0.4, draught: 0.65, bears: 5200, grip: 1.2, sail: { width: 5, rows: 5, power: 0.85, holds: 9 } }, [
  { thing: 'tiller', at: [1.9, 3.5, 1] },
  { thing: 'oars', at: [6.3, 3.5, 0.5] },
  { thing: 'oars', at: [12.8, 3.5, 0.5] },
  { thing: 'sheets', at: [8, 5, 1] },
  { thing: 'bailer', at: [7.2, 4.8, 1] },
  { thing: 'mendChest', at: [7.6, 2.2, 1], face: Q },
  { thing: 'shipHold', at: [10, 4.6, 1], face: -Q },
  { thing: 'skullhead', at: [17.2, 3.5, 3] },
  { thing: 'grapnel', at: [14, 3, 1], loose: true, tie: [15.2, 3.5, 2] },
  ...rigging(LONGSHIP_PLAN, 2, 2, 'pennantRed'),
]);

/** The cog's hull is a keeled ship's (content/shipPlan.ts), so her crew walks her decks as an airship's does. */
const cogYc = SEA_COG_PLAN.beam + 1.75;
export const SEA_COG: CraftDef = shipCraft(
  SEA_COG_PLAN,
  {
    ...handling(SEA_COG_PLAN, { oars: 0.9, accel: 0.22, turn: 0.2, draught: 1.4, bears: 42000, grip: 1, sail: { width: 7, rows: 6, power: 0.72, holds: 11 } }, { yc: cogYc, rim: 5.4, keel: [2, cogYc - 3, 18, cogYc + 3], line: 1.5 }),
    weigh: 'weigh',
  },
  (f) => [
    { thing: 'tiller', at: [0.9, f.yc, 7] },
    { thing: 'sheets', at: [12.6, f.yc - 1.6, 4.5] },
    { thing: 'sweepPort', at: [11.5, f.yc - 2.5, 4.5], face: -Q },
    { thing: 'sweepStar', at: [11.5, f.yc + 2.5, 4.5], face: Q },
    { thing: 'bailer', at: [8, f.yc + 1.6, 1.5] },
    { thing: 'mendChest', at: [7, f.yc - 1.8, 4.5], face: Q },
    { thing: 'shipBell', at: [SEA_COG_PLAN.hatch + 4, f.yc + 2.6, 4.5] },
    { thing: 'chartTable', at: [2.2, f.yc + 1.7, 4.5], face: Q },
    { thing: 'galleyStove', at: [0.9, f.yc - 1.6, 4.5] },
    { thing: 'hammock', at: [4, f.yc - 2, 1.5] },
    { thing: 'hammock', at: [4, f.yc + 2, 1.5] },
    { thing: 'crate', at: [7.6, f.yc - 2.4, 1.5], loose: true },
    { thing: 'crate', at: [8.8, f.yc - 2.4, 1.5], loose: true },
    { thing: 'barrel', at: [13.6, f.yc - 1.9, 1.5], loose: true },
    { thing: 'barrel', at: [13.4, f.yc + 1.9, 1.5], loose: true },
    { thing: 'cargoNet', at: [10.5, f.yc - 2.6, 4.5], face: 0.2 },
    { thing: 'shipLamp', at: [0.25, f.yc - 2.3, 8] },
    { thing: 'shipLamp', at: [5, f.yc - 1, 3.4] },
    ...rigging({ mast: SEA_COG_PLAN.mast, yc: f.yc }, 3.3, 5.4, 'pennantGold'),
    { thing: 'shroud', at: [12.5, f.edgeY(12.5, 1) + 0.25, 5.5], tie: [12.8, f.yc + 0.7, 13.4], face: Q },
  ],
);
