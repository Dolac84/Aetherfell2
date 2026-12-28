// The hand motion of each form rune, in first person and on a body seen from outside: gathered, then let go
import type { CastGesture, CastKey, DeliveryType, HandShapeId, PostureDef } from '../types';

type V = readonly [number, number, number];
const key = (at: number, p: V, f: V, b: V, shape: HandShapeId): CastKey => ({ at, p, fingers: { x: f[0], y: f[1], z: f[2] }, back: { x: b[0], y: b[1], z: b[2] }, shape });
/** Where every letting go ends: open at the side, on its way out of view. */
const DONE = key(1, [-0.24, -0.24, 0.46], [-0.3, 0.45, 0.85], [0.4, 0.8, -0.3], 'rest');

/** x in a key is left of the middle when below 0; `fingers` and `back` are the right hand's (x below 0 = toward the middle). */
export const CAST_GESTURES: Readonly<Record<DeliveryType, CastGesture>> = {
  // Scooped up in the palm, drawn back to the shoulder, thrown straight at the mark.
  bolt: {
    gather: [
      key(0, [-0.17, -0.14, 0.48], [-0.35, 0.35, 0.87], [0.15, -0.95, 0.1], 'cup'),
      key(0.45, [-0.2, -0.12, 0.42], [-0.35, 0.75, 0.5], [0.3, -0.45, -0.85], 'cup'),
      key(1, [-0.25, -0.07, 0.33], [-0.1, 0.97, -0.1], [0.15, -0.1, -0.98], 'claw'),
    ],
    loose: [key(0.2, [-0.05, -0.04, 0.68], [-0.05, 0.8, 0.58], [0, 0.55, -0.83], 'open'), key(0.5, [-0.07, -0.06, 0.64], [-0.08, 0.72, 0.68], [0, 0.62, -0.78], 'open'), DONE],
    time: 0.45,
    trace: 0,
    motes: { from: 0.55, to: 0.08, ahead: 0.55, side: -0.25, up: 1.3, turns: 2, face: 'aim', long: 1 },
    body: {
      gather: { off: [[-60, 0, -10], [-52, 24, -24], [-34, 40, -34]], offFore: [[-60, 0, 0], [-92, 0, 0], [-118, 0, 0]], torso: [[0, 6, 0], [-2, 14, 0], [-4, 24, 0]] },
      loose: { off: [[-94, -14, 0], [-92, -10, -4], [-50, 0, -10]], offFore: [[-3, 0, 0], [-8, 0, 0], [-40, 0, 0]], torso: [[8, -26, 0], [6, -18, 0], [0, -4, 0]] },
    },
  },
  // Two fingers laid along the line of sight and drawn back like a bowstring, then held out stiff while it burns.
  beam: {
    gather: [
      key(0, [-0.12, -0.11, 0.6], [-0.15, 0.12, 0.98], [0.2, 0.97, -0.1], 'point'),
      key(0.35, [-0.14, -0.1, 0.52], [-0.22, 0.14, 0.96], [0.4, 0.9, -0.1], 'point'),
      key(1, [-0.19, -0.07, 0.36], [-0.32, 0.1, 0.94], [0.9, 0.4, 0.25], 'point'),
    ],
    loose: [key(0.1, [-0.06, -0.055, 0.7], [-0.08, 0.07, 0.99], [0.3, 0.95, -0.05], 'point'), key(0.65, [-0.065, -0.05, 0.69], [-0.09, 0.09, 0.99], [0.3, 0.95, -0.05], 'point'), DONE],
    time: 0.6,
    trace: 0.1,
    motes: { from: 0.3, to: 0.02, ahead: 0.8, side: -0.15, up: 1.4, turns: 1, face: 'aim', long: 3 },
    body: {
      gather: { off: [[-88, -6, 0], [-86, 4, -8], [-82, 22, -20]], offFore: [[-6, 0, 0], [-50, 0, 0], [-104, 0, 0]], torso: [[0, 0, 0], [0, 12, 0], [0, 22, 0]] },
      loose: { off: [[-91, -12, 0], [-91, -12, 0], [-60, 0, -8]], offFore: [[0, 0, 0], [0, 0, 0], [-30, 0, 0]], torso: [[4, -24, 0], [4, -24, 0], [0, -6, 0]] },
    },
  },
  // Wound across the body to the far hip, then swept flat from one side of the view to the other.
  cone: {
    gather: [
      key(0, [-0.14, -0.2, 0.46], [-0.6, 0.35, 0.72], [0.3, 0.9, -0.3], 'rest'),
      key(0.5, [0, -0.19, 0.42], [-0.85, 0.3, 0.42], [0.3, 0.6, -0.75], 'open'),
      key(1, [0.13, -0.17, 0.4], [-0.95, 0.22, 0.2], [0.1, 0.45, -0.9], 'open'),
    ],
    loose: [key(0.18, [-0.03, -0.09, 0.62], [-0.3, 0.45, 0.84], [0.1, 0.85, -0.5], 'open'), key(0.42, [-0.4, -0.08, 0.52], [0.72, 0.35, 0.6], [-0.35, 0.8, -0.45], 'open'), key(1, [-0.55, -0.32, 0.42], [0.7, 0.2, 0.7], [0, 0.95, -0.2], 'rest')],
    time: 0.55,
    trace: 0.18,
    motes: { from: 0.9, to: 0.35, ahead: 0.55, side: 0.2, up: 0.95, turns: 0.6, face: 'up', long: 1 },
    body: {
      gather: { off: [[-50, -20, 4], [-54, -52, 10], [-50, -78, 14]], offFore: [[-40, 0, 0], [-56, 0, 0], [-66, 0, 0]], torso: [[2, -8, 0], [4, -24, 0], [6, -40, 0]] },
      loose: { off: [[-88, -10, 0], [-84, 46, -20], [-46, 40, -30]], offFore: [[-8, 0, 0], [-4, 0, 0], [-20, 0, 0]], torso: [[4, 0, 0], [0, 30, 0], [0, 12, 0]] },
    },
  },
  // Reached high, dragged down shut into a fist at the chest, then burst open and driven at the ground.
  nova: {
    gather: [
      key(0, [-0.19, 0.03, 0.54], [-0.15, 0.98, 0.1], [0.1, 0.1, -0.99], 'open'),
      key(0.5, [-0.14, -0.03, 0.46], [-0.3, 0.9, 0.3], [0.2, -0.1, -0.97], 'claw'),
      key(1, [-0.09, -0.14, 0.36], [-0.6, 0.7, 0.35], [0.3, 0.6, -0.74], 'fist'),
    ],
    loose: [key(0.12, [-0.1, 0, 0.5], [-0.25, 0.85, 0.45], [0.1, 0.4, -0.9], 'fist'), key(0.32, [-0.13, -0.2, 0.6], [-0.2, 0.1, 0.97], [0, 0.99, -0.1], 'open'), DONE],
    time: 0.55,
    trace: 0,
    motes: { from: 2.4, to: 0.35, ahead: 0, side: 0, up: 0.35, turns: 0.8, face: 'up', long: 1 },
    body: {
      gather: { off: [[-168, 0, -14], [-130, 0, -16], [-58, -26, 0]], offFore: [[-8, 0, 0], [-60, 0, 0], [-128, 0, 0]], torso: [[-8, 0, 0], [0, 0, 0], [16, 0, 0]] },
      loose: { off: [[-150, 0, -10], [-46, 0, -34], [-26, 0, -30]], offFore: [[-30, 0, 0], [0, 0, 0], [-10, 0, 0]], torso: [[-8, 0, 0], [24, 0, 0], [8, 0, 0]] },
    },
  },
  // Palm turned home: drawn in a slow round toward the chest and pressed there.
  body: {
    gather: [
      key(0, [-0.27, -0.07, 0.62], [-0.45, 0.85, 0.25], [0.5, 0.1, 0.86], 'open'),
      key(0.5, [-0.19, -0.07, 0.5], [-0.75, 0.62, 0.1], [0.2, 0.2, 0.96], 'open'),
      key(1, [-0.09, -0.15, 0.38], [-0.92, 0.38, 0], [0.05, 0.3, 0.95], 'cup'),
    ],
    loose: [key(0.3, [-0.03, -0.2, 0.3], [-0.95, 0.3, -0.05], [0, 0.35, 0.94], 'open'), key(0.7, [-0.04, -0.21, 0.31], [-0.95, 0.3, -0.05], [0, 0.35, 0.94], 'open'), key(1, [-0.15, -0.34, 0.36], [-0.6, 0.4, 0.4], [0.3, 0.7, 0.4], 'rest')],
    time: 0.6,
    trace: 0,
    motes: { from: 1.1, to: 0.4, ahead: 0, side: 0, up: 0.9, turns: 1.5, face: 'up', long: 1 },
    body: {
      gather: { off: [[-84, 10, -30], [-78, -14, -10], [-58, -44, 4]], offFore: [[-20, 0, 0], [-66, 0, 0], [-104, 0, 0]], torso: [[-2, 0, 0], [0, 0, 0], [4, 0, 0]] },
      loose: { off: [[-50, -58, 8], [-50, -58, 8], [-24, -20, 0]], offFore: [[-118, 0, 0], [-118, 0, 0], [-60, 0, 0]], torso: [[-6, 0, 0], [-8, 0, 0], [0, 0, 0]] },
    },
  },
  // The palm passed up along the weapon from the grip, and flicked off its point.
  brand: {
    gather: [
      key(0, [0.1, -0.21, 0.42], [-0.72, 0.6, 0.35], [-0.1, 0.4, -0.9], 'cup'),
      key(0.5, [0.1, -0.12, 0.47], [-0.72, 0.62, 0.3], [-0.1, 0.35, -0.92], 'cup'),
      key(1, [0.07, 0, 0.56], [-0.6, 0.72, 0.35], [-0.1, 0.3, -0.94], 'hook'),
    ],
    loose: [key(0.2, [0, 0.1, 0.64], [-0.15, 0.95, 0.28], [0.1, 0.25, -0.96], 'open'), key(0.5, [-0.12, 0.04, 0.58], [-0.1, 0.9, 0.42], [0.1, 0.4, -0.9], 'open'), DONE],
    time: 0.45,
    trace: 0.12,
    motes: { from: 0.28, to: 0.06, ahead: 0.55, side: 0.28, up: 1.15, turns: 2.5, face: 'up', long: 3.5 },
    body: {
      gather: { off: [[-44, -58, 8], [-60, -52, 6], [-82, -46, 4]], offFore: [[-92, 0, 0], [-72, 0, 0], [-40, 0, 0]], torso: [[8, -20, 0], [6, -14, 0], [2, -8, 0]] },
      loose: { off: [[-122, -20, 0], [-100, 10, -16], [-50, 0, -10]], offFore: [[-6, 0, 0], [-14, 0, 0], [-40, 0, 0]], torso: [[-4, 4, 0], [-2, 4, 0], [0, 0, 0]] },
    },
  },
  // One finger writes the sign on the air, stroke by stroke; the flat hand slaps it down where it is to lie.
  glyph: {
    gather: [
      key(0, [-0.24, -0.12, 0.52], [-0.15, 0.4, 0.9], [0.1, 0.88, -0.45], 'point'),
      key(0.25, [-0.17, 0.03, 0.54], [-0.12, 0.62, 0.77], [0.1, 0.72, -0.68], 'point'),
      key(0.5, [-0.1, -0.12, 0.52], [-0.18, 0.38, 0.9], [0.1, 0.88, -0.45], 'point'),
      key(0.75, [-0.24, -0.03, 0.53], [-0.1, 0.52, 0.85], [0.1, 0.8, -0.58], 'point'),
      key(1, [-0.1, -0.03, 0.53], [-0.2, 0.52, 0.83], [0.1, 0.8, -0.58], 'point'),
    ],
    loose: [key(0.14, [-0.13, 0.02, 0.44], [-0.1, 0.95, 0.3], [0, 0.25, -0.97], 'open'), key(0.36, [-0.1, -0.17, 0.66], [-0.08, 0.35, 0.93], [0, 0.93, -0.35], 'open'), DONE],
    time: 0.5,
    trace: 1.4,
    motes: { from: 0.32, to: 0.3, ahead: 0.75, side: -0.15, up: 1.4, turns: 1, face: 'aim', long: 1 },
    body: {
      gather: { off: [[-78, 14, -14], [-112, -6, -2], [-82, -24, 4]], offFore: [[-24, 0, 0], [-16, 0, 0], [-26, 0, 0]], torso: [[0, 4, 0], [-2, 0, 0], [0, -8, 0]] },
      loose: { off: [[-118, 0, -4], [-58, -8, 0], [-36, 0, -6]], offFore: [[-40, 0, 0], [0, 0, 0], [-20, 0, 0]], torso: [[-6, 6, 0], [18, -10, 0], [4, 0, 0]] },
    },
  },
  // A cupped palm raised with something waking in it, and opened upward to let it fly.
  sprite: {
    gather: [
      key(0, [-0.17, -0.25, 0.44], [-0.25, 0.1, 0.96], [0, -0.99, 0.1], 'fist'),
      key(0.5, [-0.15, -0.18, 0.45], [-0.25, 0.15, 0.95], [0, -0.99, 0.15], 'cup'),
      key(1, [-0.12, -0.1, 0.46], [-0.25, 0.22, 0.94], [0, -0.97, 0.22], 'cup'),
    ],
    loose: [key(0.3, [-0.1, 0.07, 0.56], [-0.2, 0.45, 0.87], [0, -0.88, 0.45], 'open'), key(0.65, [-0.11, 0.06, 0.55], [-0.2, 0.45, 0.87], [0, -0.88, 0.45], 'open'), DONE],
    time: 0.7,
    trace: 0,
    motes: { from: 0.4, to: 0.14, ahead: 0.55, side: -0.2, up: 1.45, turns: 3, face: 'up', long: 1 },
    body: {
      gather: { off: [[-44, 0, -6], [-58, 0, -6], [-72, 0, -6]], offFore: [[-66, 0, 0], [-62, 0, 0], [-56, 0, 0]], torso: [[8, 0, 0], [4, 0, 0], [0, 0, 0]] },
      loose: { off: [[-138, 0, -8], [-142, 0, -10], [-70, 0, -10]], offFore: [[-14, 0, 0], [-10, 0, 0], [-30, 0, 0]], torso: [[-10, 0, 0], [-10, 0, 0], [0, 0, 0]] },
    },
  },
};

/** Turns of a grand gesture on a body, against a plain one. */
const BIG = 1.22;
/** The gestures as body states: `cast.<form>` and `loose.<form>`, and the same bigger (`…Big`). */
export const CAST_POSTURES: Readonly<Record<string, PostureDef>> = Object.fromEntries(
  Object.entries(CAST_GESTURES).flatMap(([form, g]) =>
    (['gather', 'loose'] as const).flatMap((phase) =>
      [false, true].map((big): [string, PostureDef] => [
        `${phase === 'gather' ? 'cast' : 'loose'}.${form}${big ? 'Big' : ''}`,
        {
          when: ['casting'],
          over: true,
          frames: phase === 'gather' ? 5 : 4,
          drive: 'cast',
          pace: 1,
          cast: { form: form as DeliveryType, phase, big },
          roles: big ? Object.fromEntries(Object.entries(g.body[phase]).map(([r, keys]) => [r, keys.map((t) => (r === 'torso' ? [t[0] * BIG, t[1] * BIG, t[2] * BIG] : [Math.max(-172, t[0] * (r === 'off' ? BIG : 1)), t[1], t[2] * BIG]) as [number, number, number])])) : g.body[phase],
        },
      ]),
    ),
  ),
);
