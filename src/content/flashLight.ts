// Lightning's light on the world: how far a strike lights things, its flicker of return strokes, its colour and its share of the sky's light.
export const FLASH_LIGHT = {
  /** Metres: a strike this far off lights nothing; nearer, brighter (straight line). */
  reach: 2500,
  /** Return strokes, [seconds after the first, brightness]: each strike takes 1 to all of them, by where it fell. */
  strokes: [[0, 1], [0.07, 0.45], [0.12, 0.9], [0.26, 0.6]] as const,
  /** How fast each stroke's light dies (per second, exponential). */
  fade: 9,
  /** The bolt's light (times its brightness) and how much of the sun's place it takes (brightness times this, at most 1). */
  colour: [1.45, 1.55, 1.75] as const,
  share: 1.6,
  /** Flat fill added to the sky light at full brightness (the hard light from the bolt does the rest). */
  ambient: 0.35,
  /** The bolt's light comes from this high above the ground at the strike (the storm's cloud base). */
  base: 260,
};
