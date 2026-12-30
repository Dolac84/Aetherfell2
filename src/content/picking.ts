// Taking what grows with bare hands: which tiles give something up without a tool, and which one is in front of you
import type { TileInfo, TileKind, Vec2 } from '../types';

/** Something low that comes away in the hand (a flower, reeds, ripe corn, bones in the sand). */
export const handTaken = (t: TileInfo | undefined): boolean => !!t?.yield && t.yield.without !== 0 && !t.solid && t.shape === 'billboard' && t.durability !== undefined && t.breaksInto !== undefined;

/** The first tile in arm's reach ahead with anything standing on it. */
export function tileAhead(tiles: Readonly<Record<TileKind, TileInfo>>, kindAt: (x: number, y: number) => TileKind, from: Vec2, angle: number): TileInfo | undefined {
  for (let s = 0.4; s <= 2.2; s += 0.3) {
    const t = tiles[kindAt(Math.floor(from.x + Math.cos(angle) * s), Math.floor(from.y + Math.sin(angle) * s))];
    if (t && t.shape !== 'floor') return t;
  }
  return undefined;
}
