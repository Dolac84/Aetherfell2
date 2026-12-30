// Raises one 16 m square of a wonder and says what stands in it (the rest of it is its other squares' work).
import type { CellWriter, Furnishing, MassDef, MassRef, StructureDef, StructureReport, StructureSite } from '../../../types';
import { raiseTile } from '../../massFill';
import { MASS_TILE, massPlan } from '../../massPlan';

export function buildMass(def: StructureDef, mass: MassDef, out: CellWriter, site: StructureSite, of: MassRef): StructureReport {
  const T = MASS_TILE;
  const plan = massPlan(def.name, mass, of.seed);
  const z = site.z ?? 0;
  const tx = Math.floor((site.x - of.x) / T);
  const ty = Math.floor((site.y - of.y) / T);
  const cells = raiseTile(plan, tx, ty, out, site.x, site.y, z, site.ground, of.spent);
  const furnishings: Furnishing[] = [];
  for (const t of plan.things) {
    if (Math.floor(t.x / T) !== tx || Math.floor(t.y / T) !== ty) continue;
    furnishings.push({ thing: t.thing, x: of.x + t.x, y: of.y + t.y, z: z + t.z, angle: t.angle });
  }
  const at = { x: site.x + T / 2, y: site.y + T / 2 };
  return {
    x0: site.x, y0: site.y, x1: site.x + T - 1, y1: site.y + T - 1, z0: z + plan.z0, z1: z + plan.z1, cells, floor: z, storeys: 1, doorX: at.x, doorY: at.y, stairs: null, width: T, depth: T,
    door: { outX: at.x, outY: at.y, inX: at.x, inY: at.y }, home: at, interior: { x0: site.x, y0: site.y, x1: site.x + T - 1, y1: site.y + T - 1 }, furnishings,
  };
}
