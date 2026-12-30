// Crafts as data: each kind of airship as a plan (content/shipPlan.ts sweeps its cells), what it fits aboard, and how it flies
import type { CraftDef, Fitting } from '../types';
import { type Flight, type ShipFrame, type ShipPlan, shipCraft, shipFrame, shipSweeps } from './shipPlan';

const Q = Math.PI / 2;
/** A ship's lantern from its foot to the top of its hook (content/shipProps.ts), to hang it right under a beam. */
const LAMP_TALL = 0.62;

/** Thin air from 40 m over 180 m, and the ceiling, the same for every ship. */
const AIR = { base: 40, span: 180, speed: 1.5, calm: 0.75, top: 260 };
/** The sky companies' ships go up into the clouds (rules.groups.ship.clouds) on some legs. */
const CLOUD_AIR = { ...AIR, top: 520 };

/** The helm on the stern deck with the throttle beside it, a windsock at the taffrail, the altitude lever on the main deck and the aether tank in the cabin. */
function stations(f: ShipFrame, fuel: number): Fitting[] {
  const p = f.plan;
  return [
    { thing: 'shipWheel', at: [p.aft - 2, f.yc, p.quarter], face: Math.PI },
    { thing: 'throttleLever', at: [p.aft - 1.7, f.yc - 1.6, p.quarter] },
    { thing: 'windsock', at: [0.9, f.yc + 2, p.quarter] },
    { thing: 'altitudeLever', at: [p.hatch - 2, f.yc - 1.5, p.main] },
    { thing: 'fuelTank', at: [1.8, f.yc, p.main], fill: fuel },
  ];
}

/** Lanterns: hung on the stays, on the stern rail, and by their hooks right under the beams of the hold and the cabin. */
function lamps(f: ShipFrame, stays: readonly number[]): Fitting[] {
  const p = f.plan;
  const onStay = (x: number, side: number): Fitting => ({ thing: 'shipLamp', at: [x + 0.25, f.edgeY(x, side) + 0.25 - side * 0.35, p.main + 1.6], face: side * Q });
  return [
    ...stays.map((x, i) => onStay(x, i % 2 ? 1 : -1)),
    ...([
      [0.25, f.yc - 2.5, p.quarter + 1],
      [0.25, f.yc + 2.5, p.quarter + 1],
      [p.hatch - 4.5, f.yc, p.main - 0.5 - LAMP_TALL],
      [p.hatch + 1, f.yc - 1, p.main - 0.5 - LAMP_TALL],
      [3.5, f.yc + 1.5, p.quarter - 0.5 - LAMP_TALL],
    ] as const).map(([x, y, z]): Fitting => ({ thing: 'shipLamp', at: [x, y, z], face: 0 })),
  ];
}

/** Goods in the hold, loose so they slide, tumble and can be knocked about: [kind, x, y from the keel line] on the hold floor (named twice: stacked). */
function goods(f: ShipFrame, rows: readonly (readonly [string, number, number])[]): Fitting[] {
  const seen = new Set<string>();
  return rows.map(([thing, x, y]) => {
    const key = `${x},${y}`;
    const z = f.plan.floor + (seen.has(key) ? 0.8 : 0);
    seen.add(key);
    return { thing, at: [x, f.yc + y, z], face: x * 1.7, loose: true };
  });
}

/** How a kind is dressed: its pennant and figurehead, and how many hammocks hang in its hold. */
interface Dress {
  pennant: string;
  head: string;
  hammocks: number;
}

/**
 * What makes it look lived in: a pennant at the bowsprit's end and another astern, a figurehead under the stem, the
 * bell forward, a galley stove and chart table in the cabin, hammocks slung along the hold's sides, coiled rope by the
 * stays and ballast bags hung over the rail between them.
 */
function dress(f: ShipFrame, d: Dress): Fitting[] {
  const p = f.plan;
  const { yc } = f;
  const L = p.length;
  const inner = (x: number): number => p.beam * f.width(x) - 1.2;
  const cabin = Math.min(2.2, p.beam * f.width(1) - 1.4);
  const sling = p.beam * 0.8 - 0.9;
  const out: Fitting[] = [
    { thing: d.pennant, at: [L - 1.3 + p.bowsprit, yc, p.main + 1] },
    { thing: d.pennant, at: [0.6, yc - 2, p.quarter] },
    { thing: d.head, at: [L + 0.3, yc, p.main - 1.3] },
    { thing: 'shipBell', at: [p.hatch + 4.2, yc + Math.min(1.4, inner(p.hatch + 4.2)), p.main] },
    { thing: 'galleyStove', at: [0.9, yc - cabin, p.main] },
    { thing: 'chartTable', at: [p.aft - 2.3, yc + Math.min(1.9, cabin), p.main], face: Q },
  ];
  for (let i = 0; i < d.hammocks; i++) {
    const x = p.aft - 1 + Math.floor(i / 2) * 2.4;
    out.push({ thing: 'hammock', at: [x, yc + (i % 2 ? sling : -sling), p.floor] });
  }
  p.stays.forEach((x, i) => {
    const side = i % 2 ? -1 : 1;
    out.push({ thing: 'ropeCoil', at: [x + 0.9, yc + side * inner(x + 0.9), p.main], face: x });
    const next = p.stays[i + 1];
    if (next === undefined) return;
    // Ballast bags hooked over the bulwark's cap, hanging outboard, half-way between two stays.
    const m = Math.round((x + next) / 2) + 0.25;
    for (const s of [-1, 1]) out.push({ thing: 'sandbags', at: [m, f.edgeY(m, s) + 0.25 + s * 0.25, p.main + 0.1], face: s * Q });
  });
  return out;
}

/** The party's own airship (a horn calls it): a sturdy all-rounder. */
export const AIRSHIP_PLAN: ShipPlan = {
  length: 22,
  beam: 4.5,
  floor: 1.5,
  main: 4.5,
  quarter: 7,
  aft: 6.5,
  bow: 10,
  rise: [4, 2],
  envelope: { x: 12, z: 18, rx: 14.5, ry: 7, rz: 6 },
  stays: [9, 13, 16],
  hatch: 12,
  ladder: 10.25,
  plank: 12,
  cathead: 19,
  bowsprit: 3.5,
  mats: { hull: 'hullPlank', trim: 'post', cloth: 'sailcloth' },
};

/** A trader's cog: broad and deep-holded, a fat striped envelope, slow and steady. */
export const COG_PLAN: ShipPlan = {
  length: 25,
  beam: 5.5,
  floor: 2,
  main: 5,
  quarter: 7.5,
  aft: 7,
  bow: 9,
  rise: [3.5, 2],
  envelope: { x: 13, z: 19.5, rx: 15.5, ry: 8, rz: 6.5 },
  stays: [9, 12.5, 16, 19],
  hatch: 12.5,
  ladder: 10.5,
  plank: 15,
  cathead: 21,
  bowsprit: 3,
  mats: { hull: 'hullPlank', trim: 'post', cloth: 'sailStripe' },
};

/** A sky raider's sloop: narrow, low and tarred black under a blood-red envelope, quick to turn and climb. */
export const SLOOP_PLAN: ShipPlan = {
  length: 17,
  beam: 3.5,
  floor: 1.5,
  // Headroom for a body coming off the hatch stairs' bottom step (3 m under the deck, as in every hold).
  main: 4.5,
  quarter: 7,
  aft: 5,
  bow: 8,
  rise: [3, 1.5],
  envelope: { x: 9, z: 15.5, rx: 11.5, ry: 5.5, rz: 4.5 },
  stays: [7, 10.5, 13],
  hatch: 9,
  ladder: 7.75,
  plank: 10.5,
  cathead: null,
  bowsprit: 4,
  mats: { hull: 'hullTar', trim: 'post', cloth: 'sailRed' },
};

/** An adventuring company's skiff: light and handy, a weathered blue envelope, room for a band and its gear. */
export const SKIFF_PLAN: ShipPlan = {
  length: 19,
  beam: 4,
  floor: 1.5,
  main: 4.5,
  quarter: 7,
  aft: 5.5,
  bow: 9,
  rise: [3.5, 2],
  envelope: { x: 10, z: 16.5, rx: 12.5, ry: 6, rz: 5 },
  stays: [8, 11, 14],
  hatch: 10,
  ladder: 8.75,
  plank: 11,
  cathead: 16,
  bowsprit: 3,
  mats: { hull: 'hullPlank', trim: 'post', cloth: 'sailBlue' },
};

const fly = (speed: number, accel: number, turn: number, climb: number, sink: number, wind: number, air = AIR): Flight => ({
  thrust: { channel: 'throttle', speed, accel },
  turn: { channel: 'helm', rate: turn },
  flight: { climb: { channel: 'lift', rate: climb }, fuel: 'fuel', sink, wind, still: 4, air, called: { cruise: 30, near: 16, from: 420 } },
  weigh: 'weigh',
  clearance: 0.3,
  lift: { mat: '', keep: 0.75, fall: 7, whole: 0.85 },
  storm: { push: 2.5, down: 4.5 },
  crash: { speed: 4, harm: 90, reach: 4 },
});

export const AIRSHIP: CraftDef = shipCraft(AIRSHIP_PLAN, fly(9, 0.5, 0.35, 4, 0.8, 0.7), (f) => [
  // It comes with ten minutes of aether, enough to answer the first call and fly a while.
  ...stations(f, 600),
  ...goods(f, [['crate', 8.6, -2.05], ['crate', 8.6, -2.05], ['barrel', 7.5, -1.85], ['crate', 11.4, -2.05], ['barrel', 12.4, -1.85], ['crate', 9.2, 2.05], ['crate', 10.4, 2.05], ['barrel', 8, 1.95]]),
  ...lamps(f, [9, 16]),
  ...dress(f, { pennant: 'pennantWhite', head: 'figurehead', hammocks: 2 }),
]);

export const SKY_COG: CraftDef = shipCraft(COG_PLAN, fly(6, 0.35, 0.22, 3, 0.7, 0.8, CLOUD_AIR), (f) => [
  ...stations(f, 1500),
  ...goods(f, [
    ['crate', 8, -3], ['crate', 8, -3], ['crate', 9.2, -3], ['barrel', 10.4, -2.8], ['crate', 13.2, -3], ['crate', 13.2, -3], ['barrel', 14.4, -2.8],
    ['crate', 8, 3], ['crate', 9.2, 3], ['crate', 9.2, 3], ['barrel', 10.4, 2.8], ['crate', 16.5, 2.4], ['barrel', 17.6, 2], ['crate', 16.5, -2.4],
  ]),
  ...lamps(f, [9, 16, 19]),
  ...dress(f, { pennant: 'pennantGold', head: 'figurehead', hammocks: 4 }),
  // Goods that would not fit below, lashed down on deck under nets.
  { thing: 'cargoNet', at: [17.8, f.yc + 2.4, COG_PLAN.main], face: 0.2 },
  { thing: 'cargoNet', at: [8.2, f.yc - 2.6, COG_PLAN.main], face: -0.1 },
]);

export const SKY_SLOOP: CraftDef = shipCraft(SLOOP_PLAN, fly(13, 0.7, 0.5, 5, 1, 0.6, CLOUD_AIR), (f) => [
  ...stations(f, 1200),
  ...goods(f, [['crate', 6.8, -1.6], ['barrel', 7.8, 1.5], ['barrel', 11.5, -1.4]]),
  ...lamps(f, [7, 13]),
  ...dress(f, { pennant: 'pennantRed', head: 'skullhead', hammocks: 4 }),
]);

export const SKY_SKIFF: CraftDef = shipCraft(SKIFF_PLAN, fly(10, 0.55, 0.4, 4.5, 0.8, 0.65, CLOUD_AIR), (f) => [
  ...stations(f, 1200),
  ...goods(f, [['crate', 6.8, -1.9], ['barrel', 7.8, 1.8], ['crate', 12.4, -1.9], ['crate', 12.4, 1.9]]),
  ...lamps(f, [8, 14]),
  ...dress(f, { pennant: 'pennantBlue', head: 'figurehead', hammocks: 4 }),
]);

/** Each kind's plan, by the thing that flies it (the tightness check and the far pictures read them). */
export const SHIP_PLANS: Record<string, ShipPlan> = { airship: AIRSHIP_PLAN, skyCog: COG_PLAN, skySloop: SLOOP_PLAN, skySkiff: SKIFF_PLAN };

/** The airship's sweeps, for the tightness check. */
export const { hull: HULL_SWEEP, envelope: ENVELOPE_SWEEP } = shipSweeps(shipFrame(AIRSHIP_PLAN));
