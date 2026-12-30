// Leaves shed by trees and bushes (a tile's `leaf` colour): showered off by a blow, drifting down near the eye in the wind
export const LEAVES = {
  /** Leaves a blow knocks loose (times 0.5 + its power), from the crown: `crown` of the tile's height up to its top, `wide` of its height around. */
  struck: 14,
  crown: 0.45,
  wide: 0.22,
  /** Random spots looked at a second within `reach` m; a leafy one sheds a leaf with chance `still` in calm air, up to `windy` in a full wind (`full` m/s). */
  looks: 240,
  reach: 22,
  still: 0.04,
  windy: 0.6,
  full: 12,
  /** In autumn: chance added per share of all its leaves a tree loses within `shedOver` of the year. */
  shed: 1.2,
  shedOver: 0.04,
  /** How long a leaf lasts (s), its size (m), and the spread of its colour (light share either way). */
  life: [5, 9] as const,
  size: 0.05,
  shade: 0.18,
} as const;
