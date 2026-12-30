// How your own view moves in first person: shake and flinch from blows and hard landings, and how the eye rides your steps.
import type { ViewFeelDef } from '../types';

/** Read by render/cameraJolt.ts. Kept small: the held item (content/viewmodel.ts) carries most of a blow's feel. */
export const VIEW_FEEL: ViewFeelDef = {
  shake: { hz: 15, attack: 30, decay: 1.5, curve: 1.5, yaw: 0.03, pitch: 0.026, roll: 0.04 },
  jolt: { hurt: 0.03, hurtCap: 0.7, blocked: 0.16, blow: 0.18, blowPower: 0.3, kill: 0.12, parried: 0.3, strike: 0.08, strikePower: 0.2, recoil: 0.3, land: 0.07, landFrom: 9, charged: 0.14 },
  flinch: { perDamage: 0.005, cap: 0.09, roll: 0.5, recoil: 0.03, stiff: 90, damp: 12 },
  swing: { turn: 0.22, roll: 0.12, base: 0.5 },
  // One footfall per stride, as the footstep sounds (sim/player STRIDE).
  eye: {
    height: 1.62,
    downed: 0.4,
    downedRoll: 0.35,
    settle: 7,
    stride: 1.7,
    bob: 0.032,
    side: 0.012,
    ref: 4,
    most: 1.5,
    ease: 8,
    land: { from: 5.2, base: 0.035, per: 0.012, cap: 0.15, stiff: 140, damp: 17 },
    step: { rise: 3, rate: 13, most: 3, deepest: 0.7, reset: 1.2 },
    // Afloat: a slow rise and sink treading water, quicker with strokes that roll you a little side to side.
    swim: { tread: 0.035, still: 0.45, rate: 0.85, stroke: 0.025, side: 0.025 },
  },
};
