// Upper levels of underworld halls as cells of the 3D layer: a gallery and its stair, or stacked decks and their flights
import type { Volume } from '../../types';
import { shapeByte } from '../../types';
import { shapeId } from '../../content/shapes';
import type { TierTile } from './underTiers';

const SLAB_HIGH = shapeId('slabHigh');
const STAIR = shapeId('stair');
const CUBE = shapeId('cube');
const STAIR_FINE = shapeId('stairFine');
const RAMP_LOW = shapeId('rampLow');
const RAMP_HIGH = shapeId('rampHigh');

/**
 * Writes what of a hall's upper level stands over tile (x, y) (`upper` from underRooms.ts `roomTile`): 3 = the gallery,
 * a slab whose top is 3 m over the floor (2.5 m clear beneath); 0..2 = the stair's tiles from its foot, each two half-metre
 * steps climbing toward +x on solid stuff, so the top step meets the gallery beside it. Ordinary cells: they burn, break
 * and hold whoever stands on them like any floor of a house.
 */
export function upperLevels(volume: Volume, x: number, y: number, floor: number, upper: number, mat: number): void {
  if (upper === 3) {
    volume.set(x, y, floor + 2, shapeByte(SLAB_HIGH, 0), mat);
    return;
  }
  for (let k = 0; k < 2; k++) {
    const step = upper * 2 + k;
    const fz = floor * 2 + step;
    for (let fy = y * 2; fy < y * 2 + 2; fy++) {
      volume.setFine(x * 2 + k, fy, fz, shapeByte(STAIR, 0), mat);
      for (let z = floor * 2; z < fz; z++) volume.setFine(x * 2 + k, fy, z, shapeByte(CUBE, 0), mat);
    }
  }
}

/**
 * Writes a tiered hall's floors over tile (x, y) (underTiers.ts): each deck a slab whose top is k × height over the floor
 * (half a metre thick, the rest clear beneath); a flight's tile a fine stair a metre up (or a gentle ramp half that),
 * standing on solid stuff down to the floor it climbs from.
 */
export function tierLevels(volume: Volume, x: number, y: number, floor: number, t: TierTile, mat: number): void {
  for (let k = 1; k <= 2; k++) if (t.decks & (1 << (k - 1))) volume.set(x, y, floor + Math.round(k * t.height) - 1, shapeByte(SLAB_HIGH, 0), mat);
  const f = t.flight;
  if (!f) return;
  const base = floor + Math.round((f.level - 1) * t.height);
  const z = base + (f.ramp ? Math.floor(f.step / 2) : f.step);
  const shape = f.ramp ? (f.step % 2 === 0 ? RAMP_LOW : RAMP_HIGH) : STAIR_FINE;
  volume.set(x, y, z, shapeByte(shape, f.dir), mat);
  for (let k = base; k < z; k++) volume.set(x, y, k, shapeByte(CUBE, 0), mat);
}
