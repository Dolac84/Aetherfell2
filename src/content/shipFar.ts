// Each ship kind seen from afar as one picture, made from the same plan as its cells: hull, decks, bowsprit, stays, envelope, fins
import type { ArtDef, ArtPart } from '../types';
import type { ShipPlan } from './shipPlan';
import type { BoatPlan } from './boatPlan';
import { BOAT_PLANS, SEA_COG_PLAN } from './boats';
import { SHIP_PLANS } from './crafts';
import { TILES, tileCode } from './tiles';

const hex = (rgb: readonly number[] | undefined, k = 1): string => `#${(rgb ?? [128, 128, 128]).map((v) => Math.round(Math.min(255, v * k)).toString(16).padStart(2, '0')).join('')}`;

/**
 * The whole ship as one picture, drawn where its cells dither out (past the structures' range) and out to 1.5 km.
 * Its origin is the craft's pivot at the keel (mid-keel); x runs toward the bow, y up, z across. Colours are its tiles' own far colours.
 */
function shipFar(p: ShipPlan): ArtDef {
  const px = p.length / 2;
  const e = p.envelope;
  const plain = p.mats.hull === 'hullPlank';
  const low = p.main + 1;
  const gas = e ? airParts(p, e, px, low) : [];
  return {
    ppm: 3,
    variants: 1,
    colors: { wood: [plain ? '@plank' : hex(TILES[tileCode(p.mats.hull)]?.far)], dark: ['#3a2a1c'], canvas: [hex(TILES[tileCode(p.mats.cloth)]?.far, 0.94)] },
    parts: [
      { shape: 'ball', at: [0, p.main * 0.78, 0], size: [px, p.main * 0.67, p.beam], color: 'wood', surface: 'wood' },
      { shape: 'box', at: [0, p.main + 1.1, 0], size: [px - 1.5, 0.6, p.beam - 0.2], color: 'dark', surface: 'wood' },
      { shape: 'box', at: [p.aft / 2 - px, p.quarter - 0.2, 0], size: [p.aft / 2 - 0.75, 1.2, p.beam - 0.5], color: 'wood', surface: 'wood' },
      { shape: 'box', at: [px + p.bowsprit / 2 - 0.25, p.main + 0.5, 0], size: [p.bowsprit / 2, 0.2, 0.2], color: 'dark', surface: 'wood' },
      ...gas,
      ...(p.mast ? sailParts(p.mast, px, p.main) : []),
    ],
  };
}

/** An airship's envelope on its stays, with its fins. */
function airParts(p: ShipPlan, e: NonNullable<ShipPlan['envelope']>, px: number, low: number): ArtPart[] {
  const stay = e.z - e.rz * 0.7 - low;
  return [
    ...p.stays.flatMap((x): ArtPart[] => [-1, 1].map((s): ArtPart => ({ shape: 'drum', at: [x - px, low + stay / 2, s * (p.beam - 1)], size: [0.12, stay / 2, 0.12], color: 'dark', surface: 'wood' }))),
    { shape: 'ball', at: [e.x - px, e.z, 0], size: [e.rx, e.rz, e.ry], color: 'canvas', surface: 'cloth' },
    { shape: 'box', at: [e.x - e.rx - px + 1.5, e.z, 0], size: [1.5, e.rz / 2, 0.2], color: 'canvas', surface: 'cloth' },
    { shape: 'box', at: [e.x - e.rx - px + 1.5, e.z, 0], size: [1.5, 0.2, e.ry * 0.43], color: 'canvas', surface: 'cloth' },
  ];
}

/** A mast with its yard and the canvas under it, set. */
function sailParts(m: { x: number; yard: number; half: number }, px: number, deck: number): ArtPart[] {
  const foot = Math.min(m.yard - 2, deck + 2.5);
  return [
    { shape: 'drum', at: [m.x - px, (deck + m.yard + 2) / 2, 0], size: [0.22, (m.yard + 2 - deck) / 2, 0.22], color: 'dark', surface: 'wood' },
    { shape: 'box', at: [m.x - px, m.yard + 0.2, 0], size: [0.2, 0.2, m.half], color: 'dark', surface: 'wood' },
    { shape: 'box', at: [m.x - px + 0.2, (foot + m.yard) / 2, 0], size: [0.18, (m.yard - foot) / 2, m.half - 0.5], color: 'canvas', surface: 'cloth' },
  ];
}

/** An open boat's picture from its plan: a low round hull, and its sail if it has one. */
function boatFar(p: BoatPlan): ArtDef {
  const px = p.length / 2;
  return {
    ppm: 3,
    variants: 1,
    colors: { wood: [p.mats.hull === 'hullPlank' ? '@plank' : hex(TILES[tileCode(p.mats.hull)]?.far)], dark: ['#3a2a1c'], canvas: [hex(TILES[tileCode(p.mats.cloth)]?.far, 0.94)] },
    parts: [
      { shape: 'ball', at: [0, p.rim * 0.8, 0], size: [px, p.rim * 0.7, p.beam], color: 'wood', surface: 'wood' },
      { shape: 'box', at: [0, p.rim - 0.1, 0], size: [px - 1, 0.2, p.beam - 0.2], color: 'dark', surface: 'wood' },
      ...(p.ends > 0 ? [-1, 1].map((s): ArtPart => ({ shape: 'box', at: [s * (px - 0.3), p.rim + p.ends / 2, 0], size: [0.3, p.ends / 2 + 0.2, 0.25], color: 'wood', surface: 'wood' })) : []),
      ...(p.mast ? sailParts(p.mast, px, p.floor) : []),
    ],
  };
}

/** `<thing>Far` for every ship kind. */
export const SHIP_FAR: Record<string, ArtDef> = Object.fromEntries(Object.entries(SHIP_PLANS).map(([id, p]) => [`${id}Far`, shipFar(p)]));
SHIP_FAR.seaCogFar = shipFar(SEA_COG_PLAN);
for (const [id, p] of Object.entries(BOAT_PLANS)) SHIP_FAR[`${id}Far`] = boatFar(p);
