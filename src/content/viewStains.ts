// Blood and grime on the held item in first person: how much a blow leaves, how fast rain or water washes it off, how it looks
export const VIEW_STAINS = {
  /** Cover a landed blow adds (blood on those that bleed, grime on the rest), plus `perDamage` a point of damage; a kill adds `kill`. */
  hit: 0.25,
  perDamage: 0.008,
  kill: 0.25,
  /** Grime from a blow driven into loose ground (earth, sand, snow, peat). */
  dig: 0.08,
  /** Washed off a second: in rain under the open sky, and in water. */
  rain: 0.04,
  water: 0.7,
  /** Steps it shows in (each one a picture made once). */
  levels: 5,
  /** Stained from `from[0]` of the way from the hand to the tip, fully by `from[1]`; `streaks`: runs along it a picture width. */
  from: [0.25, 0.95],
  streaks: 9,
  blood: { colour: 0x7a1410, mix: 0.8 },
  grime: { colour: 0x5a4830, mix: 0.7 },
} as const;
