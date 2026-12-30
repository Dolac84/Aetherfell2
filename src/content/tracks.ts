// Footprints in soft ground: how big, how far apart, how long they last; which grounds take them is each surface's `print`
export const TRACKS = {
  /** Texels a metre, and the side of the wrapping print map around the eye (texels: a power of two). */
  res: 12,
  size: 512,
  /** The map moves with the eye in steps of this many texels. */
  snap: 32,
  /** Seconds a full print takes to fill back in, faded every `fadeEvery` seconds. */
  life: 255,
  fadeEvery: 1, rinseEvery: 0.25,
  /** A print every this many body radii walked (a person: about 0.75 m), at least this fast (m/s), feet at most `lift` m off the ground. */
  stride: 2.4,
  slowest: 0.4,
  lift: 0.15,
  /** A print's length and width, and how far it sits off the walking line, in body radii. */
  foot: [1.1, 0.5] as const,
  side: 0.42,
  /** Ground counts as wet (a `wet` print takes) above this wetness (0..255), as footfalls kick up mud. */
  wet: 90,
  /** How deep the deepest print looks (m), how dark its floor can turn, and how pale the rim of ground it pushed up is. */
  depth: 0.1,
  dark: 0.75,
  rim: 0.5,
} as const;
