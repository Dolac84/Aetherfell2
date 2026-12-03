// River banks a city district walls in (DistrictDef.river.wall): the bank filled with stone up to the street, a low wall along the water.
import type { Volume } from '../../types';
import { shapeByte } from '../../types';
import { CONTENT } from '../../content';
import { shapeId } from '../../content/shapes';
import { tileCode } from '../../content/tiles';
import { type Span, spanBox } from './decks';
import type { Terrain } from './terrain';

/** World sides by rotation: 0 is -y, then +x, +y, -x (how edge shapes turn). */
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

/**
 * Builds, in the 3D layer, the retaining walls standing in the box: on a walled district's dry bank (within the town's
 * `bank` metres of a river) every cell lower than the street is filled with stone up to it, and the cells at the water's
 * edge carry a low wall facing the river. Bridges keep their ends clear. Safe to repeat: it writes the same cells.
 */
export function buildBanks(volume: Volume, land: Terrain, box: { x0: number; y0: number; x1: number; y1: number }, spans: readonly Span[]): void {
  const T = CONTENT.world.water.town;
  const sites = land.sitesNear((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2).filter((s) => s.districtAt);
  if (sites.length === 0) return;
  const clear = spans.map(spanBox);
  const cube = shapeByte(shapeId('cube'), 0);
  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      const site = sites.find((s) => Math.hypot(x - s.cx, y - s.cy) < s.radius);
      const wall = site?.districtAt?.(x, y)?.river?.wall;
      if (!wall) continue;
      const ws = land.waterSpotAt(x + 0.5, y + 0.5);
      if (!ws || !ws.flows || ws.edge < 0 || ws.edge >= T.bank) continue;
      if (clear.some((b) => x >= b.x0 - 1 && x <= b.x1 + 1 && y >= b.y0 - 1 && y <= b.y1 + 1)) continue;
      // The street's height: the river settles `sink` under the levelled ground of the place.
      const top = Math.round(ws.level + T.sink);
      const g = land.ground(x + 0.5, y + 0.5);
      const mat = tileCode(wall.block);
      for (let z = Math.floor(g); z < top; z++) volume.set(x, y, z, cube, mat);
      if (ws.edge >= 1 || g > top + 0.3) continue;
      // The low wall faces the nearest water.
      let side = 0;
      let low = Infinity;
      SIDES.forEach(([dx, dy], r) => {
        const e = land.waterSpotAt(x + dx + 0.5, y + dy + 0.5)?.edge ?? Infinity;
        if (e < low) (low = e), (side = r);
      });
      volume.set(x, y, top, shapeByte(shapeId(wall.edge ?? 'parapet'), side), mat);
    }
  }
}
