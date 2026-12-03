// Which worker core a job goes to: one lane per square of land, so each core keeps its own area's land (no imports: render reads it).
/** Jobs in the same square (metres) go to the same core. */
export const LANE_SPAN = 4096;

/** The lane of the square holding (x, y). */
export function laneOf(x: number, y: number): number {
  return (Math.imul(Math.floor(x / LANE_SPAN), 73856093) ^ Math.imul(Math.floor(y / LANE_SPAN), 19349663)) >>> 0;
}
