// A camp a traveller has learned of goes on the map, by the town it lies out from
import type { Location, Vec2 } from '../types';

/** Marks it, or moves the mark of the same camp. */
export function markCamp(home: Location, of: string, at: Vec2): void {
  const name = `camp of ${of}`;
  const heard = (home.heard ??= []);
  const had = heard.find((h) => h.name === name);
  if (had) [had.x, had.y] = [at.x, at.y];
  else heard.push({ x: at.x, y: at.y, name });
}
