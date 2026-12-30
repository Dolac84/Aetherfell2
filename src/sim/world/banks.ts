// River banks a city district walls in (DistrictDef.river.wall): the bank filled with stone up to the street, a low wall along the water.
import type { Volume } from '../../types';
import { shapeByte } from '../../types';
import { CONTENT } from '../../content';
import { shapeId } from '../../content/shapes';
import { tileCode } from '../../content/tiles';
import { type Span, spanLocal } from './decks';
import type { SiteLayout } from './sites';
import type { Terrain } from './terrain';

/** World sides by rotation: 0 is -y, then +x, +y, -x (how edge shapes turn). */
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;

/**
 * The quay's top at cell (x, y) of a place: on a walled district's dry bank (within the town's `bank` metres of a river)
 * the street's height, which the river settles `sink` under. NaN where no quay stands. Bridges plan their ramps onto this,
 * so a bridge lands on the quay instead of dipping into it.
 */
export function quayTop(land: Terrain, site: SiteLayout, x: number, y: number): number {
  if (Math.hypot(x - site.cx, y - site.cy) >= site.radius || !site.districtAt?.(x, y)?.river?.wall) return NaN;
  const ws = land.waterSpotAt(x + 0.5, y + 0.5);
  if (!ws || !ws.flows || ws.edge < 0 || ws.edge >= CONTENT.world.water.town.bank) return NaN;
  return Math.round(ws.level + CONTENT.world.water.town.sink);
}

/** The deck top of the span whose deck or ramp stands over cell (x, y), lowest if several; Infinity under none. */
function spanOver(spans: readonly Span[], x: number, y: number): number {
  let top = Infinity;
  for (const s of spans) {
    const q = spanLocal(s, x + 0.5, y + 0.5);
    const c = Math.floor(q.u);
    const l = Math.floor(q.v);
    if (c >= s.c0 - 1 && c <= s.c1 + 1 && l >= s.l0 && l <= s.l1) top = Math.min(top, s.top);
  }
  return top;
}

/**
 * Builds, in the 3D layer, the retaining walls standing in the box: every quay cell (`quayTop`) lower than the street is
 * filled with stone up to it, and the cells at the water's edge carry a low wall facing the river. Under a bridge's deck or
 * ramp the fill stops beneath it and no wall stands; beside one the quay and its wall run right up to the bridge's side. Safe to repeat.
 */
export function buildBanks(volume: Volume, land: Terrain, box: { x0: number; y0: number; x1: number; y1: number }, spans: readonly Span[]): void {
  const sites = land.sitesNear((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2).filter((s) => s.districtAt);
  if (sites.length === 0) return;
  for (let y = box.y0; y <= box.y1; y++) {
    for (let x = box.x0; x <= box.x1; x++) {
      let street = NaN;
      const site = sites.find((s) => !Number.isNaN((street = quayTop(land, s, x, y))));
      const wall = site?.districtAt?.(x, y)?.river?.wall;
      if (!wall) continue;
      const over = spanOver(spans, x, y);
      const top = Math.min(street, over - 1);
      const g = land.ground(x + 0.5, y + 0.5);
      const mat = tileCode(wall.block);
      for (let z = Math.floor(g); z < top; z++) volume.set(x, y, z, shapeByte(shapeId('cube'), 0), mat);
      if (over < Infinity || (land.waterSpotAt(x + 0.5, y + 0.5)?.edge ?? 1) >= 1 || g > top + 0.3) continue;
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
