// Dust hanging in the air of halls, houses and caves around the eye, seen only where light falls on it: how much, where, how it looks
export const AIR_DUST = {
  /** Motes kept around the eye while it is sheltered (under a roof or rock), each living about `life` s, `reach` m around and up to `high` m above the floor. */
  count: 110,
  life: [8, 14] as const,
  reach: 7,
  high: 3.2,
  /** More in each sky shaft near the eye (a second), within its light's radius times `wide`. */
  shaft: 7,
  shaftReach: 24,
  wide: 0.6,
  /** Tries to find air for one mote before giving up this frame. */
  tries: 4,
  colour: 0xe0d4b8,
  size: 0.012,
  drift: 0.04,
} as const;
