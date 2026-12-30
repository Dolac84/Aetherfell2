// What your hand does when it is put to the world, one row a deed: reach, hold, the work and the way home, and the lurch of the body behind it
import type { HandDeedDef, HandDeedId, HandFeelDef, HandKey, MealDef } from '../types';

type At = readonly [number, number, number];
type More = Pick<HandKey, 'turn' | 'stop'>;
/** Off the point taken hold of. */
const on = (secs: number, [x, y, z]: At, way: HandKey['way'], shape: HandKey['shape'], o: More = {}): HandKey => ({ secs, spot: true, x, y, z, way, shape, ...o });
/** In the view. */
const to = (secs: number, [x, y, z]: At, way: HandKey['way'], shape: HandKey['shape'], o: More = {}): HandKey => ({ secs, x, y, z, way, shape, ...o });
const HOME: At = [-0.26, -0.68, 0.4];
const SHOWN: At = [-0.14, -0.15, 0.42];
const O: At = [0, 0, 0];
const STOP: More = { stop: true };
const REACH = { act: 'grasp', secs: 0.55 } as const;

/**
 * The hand is quick out and stops on the thing, fingers wide until it is there; they shut, the weight comes on, and the pull home is slower and
 * bends round through the view, so what was taken is seen before it goes in the pack. The eye goes in with the reach and is tugged back by the hold.
 */
export const HAND_DEEDS: Readonly<Record<HandDeedId, HandDeedDef>> = {
  take: {
    keys: [on(0.14, O, 'reach', 'open', STOP), on(0.05, [0, -0.012, 0.015], 'reach', 'grip', STOP), to(0.17, SHOWN, 'hold', 'grip'), to(0.09, [-0.16, -0.17, 0.4], 'hold', 'grip'), to(0.2, HOME, 'hold', 'grip')],
    item: 'takes',
    lean: 0.35,
    lurch: { ahead: 0.12, down: 0.07, look: 0.3, roll: 0.014, tug: 0.5 },
    sound: { cloth: 0.07, palm: 0.1, knock: 0 },
    stance: REACH,
  },
  // Taken off its stem: the fingers pinch, it holds, then snaps away.
  pluck: {
    keys: [on(0.14, O, 'reach', 'claw', STOP), on(0.08, [0.005, -0.01, 0.02], 'pinch', 'pinch', STOP), on(0.09, [-0.04, 0.05, -0.15], 'pinch', 'pinch'), to(0.12, SHOWN, 'hold', 'pinch'), to(0.22, HOME, 'hold', 'grip')],
    item: 'takes',
    lean: 0.3,
    lurch: { ahead: 0.09, down: 0.05, look: 0.25, roll: 0.012, tug: 0.7 },
    sound: { cloth: 0.06, palm: 0.05, knock: 0 },
    stance: REACH,
  },
  // Both arms round it: the hands clap to its sides, squeeze, and stay on it as it comes up (sim/rpg/carrying.ts `hoist`).
  heft: {
    keys: [on(0.16, [0.03, 0, 0], 'side', 'open', STOP), on(0.06, [0.012, -0.01, 0.01], 'side', 'press', STOP), on(0.22, [0.012, 0, 0], 'side', 'press')],
    both: true,
    lurch: { ahead: 0.15, down: 0.13, look: 0.35, roll: 0, tug: 0.55 },
    sound: { cloth: 0.11, palm: 0.2, knock: 0.28 },
    stance: REACH,
  },
  hurl: {
    keys: [to(0.07, [0.17, 0.02, 0.68], 'push', 'open'), to(0.08, [0.2, 0.05, 0.74], 'push', 'open'), to(0.26, [0.3, -0.7, 0.45], 'rest', 'rest')],
    both: true,
    lurch: { ahead: 0.14, down: 0.02, look: 0, roll: 0, tug: -0.5 },
    sound: { cloth: 0.13, palm: 0.07, knock: 0 },
    stance: REACH,
  },
  door: {
    keys: [on(0.11, O, 'push', 'flat', STOP), on(0.14, [0.01, 0, 0.17], 'push', 'flat'), on(0.05, [0.02, -0.02, 0.17], 'push', 'flat'), to(0.24, HOME, 'rest', 'rest')],
    lurch: { ahead: 0.14, down: 0.02, look: 0.12, roll: 0.018, tug: -0.35 },
    sound: { cloth: 0.06, palm: 0.16, knock: 0.16 },
    stance: REACH,
  },
  shut: {
    keys: [on(0.12, O, 'haul', 'open', STOP), on(0.04, [0, 0, 0.01], 'haul', 'hook', STOP), on(0.17, [-0.05, -0.03, -0.2], 'haul', 'hook'), to(0.22, HOME, 'rest', 'rest')],
    lurch: { ahead: 0.08, down: 0.02, look: 0.12, roll: -0.014, tug: 0.9 },
    sound: { cloth: 0.06, palm: 0.1, knock: 0.08 },
    stance: REACH,
  },
  // It will not give: shoved and hauled, a little less each time.
  rattle: {
    keys: [
      on(0.12, O, 'haul', 'grip', STOP), on(0.075, [0.004, 0, 0.035], 'haul', 'grip'), on(0.075, [-0.006, -0.012, -0.045], 'haul', 'grip'), on(0.075, [0.004, 0, 0.03], 'haul', 'grip'),
      on(0.075, [-0.004, -0.01, -0.03], 'haul', 'grip'), on(0.09, O, 'haul', 'grip'), to(0.24, HOME, 'rest', 'rest'),
    ],
    lurch: { ahead: 0.09, down: 0.02, look: 0.15, roll: 0.01, tug: 0.45 },
    sound: { cloth: 0.06, palm: 0.12, knock: 0.1 },
    stance: REACH,
  },
  unlock: {
    keys: [on(0.18, O, 'pinch', 'pinch', STOP), on(0.06, [0, 0, 0.025], 'pinch', 'pinch', STOP), on(0.12, [0, 0, 0.025], 'pinch', 'pinch', { turn: 1.3, stop: true }), to(0.22, HOME, 'rest', 'rest')],
    item: 'keeps',
    lean: 0.9,
    lurch: { ahead: 0.07, down: 0.04, look: 0.3, roll: 0.01, tug: 0.15 },
    sound: { cloth: 0.05, palm: 0.04, knock: 0 },
    stance: REACH,
  },
  // Fingers under the rim, and up with it.
  lid: {
    keys: [on(0.14, O, 'lift', 'hook', STOP), on(0.05, [0, -0.012, 0.01], 'lift', 'hook', STOP), on(0.19, [0, 0.2, 0.07], 'lift', 'cup'), on(0.07, [0.01, 0.23, 0.1], 'lift', 'open'), to(0.27, HOME, 'rest', 'rest')],
    lurch: { ahead: 0.12, down: 0.09, look: 0.3, roll: 0.012, tug: 0.4 },
    sound: { cloth: 0.07, palm: 0.1, knock: 0.08 },
  },
  pull: {
    keys: [on(0.14, O, 'haul', 'open', STOP), on(0.05, [0, 0.008, 0], 'haul', 'grip', STOP), on(0.17, [-0.02, -0.19, -0.08], 'haul', 'grip', STOP), to(0.24, HOME, 'rest', 'rest')],
    lurch: { ahead: 0.1, down: 0.06, look: 0.25, roll: 0.02, tug: 0.75 },
    sound: { cloth: 0.07, palm: 0.12, knock: 0.08 },
    stance: REACH,
  },
  ring: {
    keys: [on(0.14, [0, 0.05, 0], 'haul', 'open', STOP), on(0.04, [0, 0.06, 0], 'haul', 'grip', STOP), on(0.16, [-0.01, -0.22, -0.05], 'haul', 'grip'), on(0.16, [0, -0.08, 0], 'haul', 'open'), to(0.24, HOME, 'rest', 'rest')],
    lurch: { ahead: 0.08, down: 0.07, look: 0.2, roll: 0.02, tug: 0.7 },
    sound: { cloth: 0.09, palm: 0.08, knock: 0 },
    stance: REACH,
  },
  turn: {
    keys: [on(0.15, O, 'pinch', 'claw', STOP), on(0.04, [0, 0, 0.01], 'pinch', 'pinch', STOP), on(0.13, [0, 0.005, 0.01], 'pinch', 'pinch', { turn: 1, stop: true }), to(0.23, HOME, 'rest', 'rest')],
    lurch: { ahead: 0.07, down: 0.03, look: 0.3, roll: 0.008, tug: 0.15 },
    sound: { cloth: 0.05, palm: 0.05, knock: 0.05 },
    stance: REACH,
  },
  lay: {
    keys: [on(0.22, O, 'reach', 'grip', STOP), on(0.06, [0, -0.02, 0.03], 'reach', 'open', STOP), to(0.27, HOME, 'rest', 'rest')],
    item: 'brings',
    lean: 0.8,
    lurch: { ahead: 0.09, down: 0.09, look: 0.3, roll: 0.01, tug: 0.25 },
    sound: { cloth: 0.08, palm: 0.03, knock: 0 },
  },
  grip: {
    keys: [on(0.15, O, 'haul', 'open', STOP), on(0.05, [0, -0.008, 0.01], 'haul', 'grip', STOP), on(0.13, [-0.015, -0.06, -0.07], 'haul', 'grip'), to(0.24, HOME, 'rest', 'rest')],
    lurch: { ahead: 0.13, down: 0.03, look: 0.2, roll: 0.014, tug: -0.15 },
    sound: { cloth: 0.08, palm: 0.14, knock: 0.08 },
    stance: REACH,
  },
  touch: {
    keys: [on(0.22, O, 'push', 'flat', STOP), on(0.24, [0, -0.006, 0.015], 'push', 'flat', STOP), to(0.3, HOME, 'rest', 'rest')],
    lurch: { ahead: 0.06, down: 0.05, look: 0.25, roll: 0.006, tug: 0.1 },
    sound: { cloth: 0.05, palm: 0.07, knock: 0 },
    stance: REACH,
  },
  // A friend's hand taken, and all your weight thrown back to bring them up.
  raise: {
    keys: [on(0.16, O, 'reach', 'open', STOP), on(0.08, [0, -0.015, 0.01], 'reach', 'grip', STOP), on(0.3, [0.02, 0.2, -0.17], 'haul', 'grip'), on(0.08, [0.02, 0.21, -0.17], 'haul', 'open'), to(0.27, HOME, 'rest', 'rest')],
    lurch: { ahead: 0.15, down: 0.16, look: 0.4, roll: 0.02, tug: 1 },
    sound: { cloth: 0.13, palm: 0.17, knock: 0 },
  },
  give: {
    keys: [on(0.24, O, 'offer', 'cup', STOP), on(0.14, [0, 0.006, 0.01], 'offer', 'open', STOP), to(0.28, HOME, 'rest', 'rest')],
    item: 'brings',
    lean: 0.2,
    lurch: { ahead: 0.07, down: 0.015, look: 0.12, roll: 0.008, tug: 0.15 },
    sound: { cloth: 0.08, palm: 0.03, knock: 0 },
  },
  // Already gone from the fingers: the arm follows through after it.
  toss: {
    keys: [to(0.06, [-0.12, -0.05, 0.56], 'reach', 'open'), to(0.09, [-0.04, 0.02, 0.7], 'reach', 'open'), to(0.27, HOME, 'rest', 'rest')],
    lurch: { ahead: 0.08, down: 0.01, look: 0, roll: 0.02, tug: -0.25 },
    sound: { cloth: 0.09, palm: 0, knock: 0 },
    stance: REACH,
  },
  given: {
    keys: [to(0.2, SHOWN, 'hold', 'grip'), to(0.14, [-0.15, -0.165, 0.41], 'hold', 'grip'), to(0.22, HOME, 'hold', 'grip')],
    item: 'takes',
    lean: 0.35,
    lurch: { ahead: 0, down: 0.012, look: 0, roll: 0, tug: 0 },
    sound: { cloth: 0, palm: 0, knock: 0 },
  },
  // A horn swung up from the hip to the mouth, held there while it sounds, the head going back under it.
  blow: {
    keys: [to(0.22, [-0.05, -0.09, 0.27], 'hold', 'grip', STOP), to(0.3, [-0.045, -0.075, 0.25], 'hold', 'grip'), to(0.95, [-0.045, -0.055, 0.27], 'hold', 'grip'), to(0.2, [-0.06, -0.1, 0.3], 'hold', 'grip'), to(0.35, HOME, 'hold', 'grip')],
    item: 'keeps',
    lean: 0.25,
    lurch: { ahead: -0.03, down: -0.02, look: 0, roll: 0.006, tug: 0.12 },
    sound: { cloth: 0.09, palm: 0.03, knock: 0 },
  },
  // What was made is held up to the light and turned over before it is put away.
  made: {
    keys: [to(0.24, [-0.09, -0.08, 0.42], 'hold', 'grip'), to(0.36, [-0.08, -0.07, 0.4], 'hold', 'grip', { turn: 0.5 }), to(0.12, [-0.1, -0.085, 0.4], 'hold', 'grip'), to(0.25, HOME, 'hold', 'grip')],
    item: 'takes',
    lean: 0.15,
    lurch: { ahead: 0.03, down: 0, look: 0, roll: 0, tug: 0.1 },
    sound: { cloth: 0, palm: 0, knock: 0 },
  },
};

export const HAND_FEEL: HandFeelDef = {
  arm: 0.6,
  near: 0.36,
  within: { side: 0.62, down: 0.39, up: 0.24 },
  front: { x: -0.06, y: -0.24 },
  close: 42,
  turn: 24,
  take: 17,
  heavy: 0.05,
  most: 0.6,
  size: { of: 0.42, least: 0.1, most: 0.2 },
  swing: { drag: 0.3, stiff: 240, damp: 15, most: 0.8 },
  brace: { x: 0.025, y: -0.035, z: -0.06, rate: 16 },
  load: { up: 0.42, apart: [0.13, 0.24], rate: 22 },
  lunge: { stiff: 330, damp: 25, ahead: 0.2, turn: 0.13 },
  pocket: 0.2,
};

export const MEAL: MealDef = {
  low: { x: -0.24, y: -0.66, z: 0.42 },
  hold: { x: -0.13, y: -0.165, z: 0.4 },
  mouth: { x: -0.04, y: -0.125, z: 0.3 },
  read: { x: -0.1, y: -0.12, z: 0.38 },
  size: 0.15,
  lean: 0.2,
  follow: 24,
  beat: { up: 0.66, bite: 0.09, off: 0.3 },
  eaten: 0.75,
  crumbs: 5,
  drink: { at: { x: -0.115, y: -0.075, z: 0.36 }, tip: 1.95, back: 0.085, gulps: 2, gulp: 0.3 },
  nod: { bite: 0.42, chew: 0.12, chews: [0.17, 0.59], gulp: 0.22 },
};
