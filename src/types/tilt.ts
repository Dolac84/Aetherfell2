// How a craft lies: turned to its heading, its bow lifted and its side raised, one rule for its cells, its fittings and its picture
/** Three axes of a craft (forward, across, up) in the world, one after the other. */
export type Lie = readonly [number, number, number, number, number, number, number, number, number];

/** `bow`: radians its bow is lifted; `side`: radians the side its y grows toward is lifted. */
export function turnOf(yaw: number, bow = 0, side = 0): Lie {
  const [c, s, cb, sb, cs, ss] = [Math.cos(yaw), Math.sin(yaw), Math.cos(bow), Math.sin(bow), Math.cos(side), Math.sin(side)];
  const at = (x: number, y: number, z: number): [number, number, number] => [x * c - y * s, x * s + y * c, z];
  return [...at(cb, 0, sb), ...at(-sb * ss, cs, cb * ss), ...at(-sb * cs, -ss, cb * cs)] as unknown as Lie;
}

/** A spot (forward, across, up from the pivot) turned into the world. */
export function turned(m: Lie, x: number, y: number, z: number): { x: number; y: number; z: number } {
  return { x: m[0] * x + m[3] * y + m[6] * z, y: m[1] * x + m[4] * y + m[7] * z, z: m[2] * x + m[5] * y + m[8] * z };
}

/** How much a tilted deck rises over its pivot for each metre forward and across. */
export function slopeOf(bow = 0, side = 0): [number, number] {
  return [Math.tan(bow), Math.tan(side) / Math.cos(bow)];
}
