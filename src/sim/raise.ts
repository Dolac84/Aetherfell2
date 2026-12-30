// Raises a building in front of someone with its door toward them, clears the plants in its way and sets its furniture (cheats and kits)
import type { Entity, Furnishing, SimContext, StructureDef, StructureReport } from '../types';
import { facingRot } from '../content';
import { bladesOn } from '../content/tallGrass';

/** Raised `distance` m ahead of `e` (`size` fixed, or rolled); furniture spawned is handed to `placed` (a kit claims a home by its bed), or kept in `hold` to be set in later. */
export function raiseFacing(ctx: SimContext, def: StructureDef, e: Entity, distance: number, placed?: (o: Entity) => void, size?: readonly [number, number], hold?: Furnishing[]): StructureReport {
  const { tiles, content } = ctx;
  const lookX = Math.cos(e.angle);
  const lookY = Math.sin(e.angle);
  const rot = facingRot(e);
  const ax = Math.floor(e.pos.x + lookX * distance);
  const ay = Math.floor(e.pos.y + lookY * distance);
  const r = ctx.build(def, { x: ax, y: ay, rot, anchor: 'door', ground: (x, y) => tiles.ground(x, y), ...(size ? { size } : {}) });
  for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
    for (let y = r.y0 - 1; y <= r.y1 + 1; y++) if (tiles.blocked(x + 0.5, y + 0.5) || tiles.info(x, y).shape === 'billboard' || bladesOn(tiles.kind(x, y))) tiles.setKind(x, y, content.tileIds.grass ?? 0);
  }
  if (hold) hold.push(...r.furnishings);
  else for (const f of r.furnishings) {
    const o = ctx.spawn(f.thing, f.x, f.y, { z: f.z, prevZ: f.z, angle: f.angle });
    placed?.(o);
  }
  return r;
}
