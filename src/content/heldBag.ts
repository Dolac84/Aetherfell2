// The bag held open in the left hand: where it lies in the view, how it moves and weighs, and the hand that goes into it
/** Lengths are in view heights, places from the middle of the view (x right, y down), unless said otherwise. */
export const HELD_BAG = {
  /** The mouth's middle: `in` from the view's left edge (never further right than `right`), `y` down; `narrow`: the view this wide and wider shows it at full size. */
  at: { in: 0.43, right: -0.4, y: 0.265, narrow: 1.6 },
  /** The mouth, how square it is, its rolled lip, and the part of it things lie in. */
  mouth: { w: 0.66, h: 0.37, square: 2.7, lip: 0.02 },
  area: { w: 0.58, h: 0.315 },
  /** A thing's picture, how many of a stack are seen lying there and how far they spread, and how much a touched one rises. */
  thing: { size: 0.082, pile: 4, spread: 0.3, lift: 0.014, grow: 1.12, bright: 1.3 },
  /** The arm's spring bringing it up from `low` (1/s2, 1/s), and the faster one dropping it. */
  arm: { low: 0.62, stiff: 210, damp: 21, away: { stiff: 320, damp: 34 } },
  /** The mouth's spring: it falls open once the bag is `at` of the way up, and is pulled shut (to `shut`) before it goes. */
  open: { at: 0.6, stiff: 330, damp: 19, close: 30, shut: 0.12, gone: 0.3 },
  /** A full load hangs `sag` lower, bulges by `bulge` and slows its swing by `slow`. */
  load: { sag: 0.035, bulge: 0.05, slow: 0.45 },
  /** It swings with the walk and the turn (rad per view height a second), and what is in it slides after it. */
  swing: { by: 0.22, stiff: 90, damp: 9, most: 0.1 },
  slide: { by: 0.05, stiff: 130, damp: 12, most: 0.022 },
  /** A thing landing in it jolts it down by this (view heights a second for each kilo, at most). */
  land: { kilo: 0.07, least: 0.1, most: 0.5 },
  /** Something taken by a click goes in on an arc: seconds, height, turns. */
  toss: { secs: 0.28, up: 0.13, turn: 2.2 },
  /** The holding hand: where on the mouth (-1..1 across and down), m from the eye, and the way the lip runs through it. */
  holder: { u: -1, v: 0.5, z: 0.5, axis: { x: -0.3, y: 0.94, z: 0.16 } },
  /** The other hand: m from the eye, nearer when drawn back to throw and further when reaching into the world; its lean after the pointer. */
  hand: { z: 0.5, back: 0.13, reach: 0.07, scale: 0.9, in: 18, out: 24, close: 34, turn: 22, drag: 0.1, most: 0.4 },
  /** What it carries: its picture, how far under its middle the palm is (of its size), how fast it comes to that from the size it had, and its swing in the fingers. */
  carry: { size: 0.125, low: -0.12, rate: 16, tip: 0.55, drag: 0.35, stiff: 240, damp: 15, most: 0.8 },
  /** Letting fly: seconds, how far out the arm goes (m) and up. */
  throw: { secs: 0.26, out: 0.32, up: 0.05 },
  /** Seconds the hand is gone when what is held in the fight changes, so that is seen. */
  swap: 0.7,
  /** The least light things in it are seen by. */
  dim: 0.62,
  /** Its painted cells, down a view height. */
  cells: 300,
} as const;
