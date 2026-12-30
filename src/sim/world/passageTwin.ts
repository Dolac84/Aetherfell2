// A passage's twin in the realm its other end opens into: found where it already stands, or raised to meet the party.
import type { PassageRef, SimContext, StructureDef, TileAccess } from '../../types';
import { turnCell } from '../../types';
import { thingDef } from '../../content';
import { shapeId } from '../../content/shapes';
import { tileCode } from '../../content/tiles';
import { furnish, standWay } from './worldPopulate';

const CUBE = shapeId('cube');

/**
 * The twin of the passage `from` in the realm now loaded: the same hallway at the same spot, open at the other end. Raised
 * once (its way stands in it after), at the level where its open end meets the ground here; in a realm of rock its outside
 * is that rock, and a short tunnel is dug from its foot to the nearest open floor.
 */
export function meetTwin(ctx: SimContext, tiles: TileAccess, from: PassageRef): PassageRef | null {
  const { state, content } = ctx;
  for (const e of state.entities.values()) {
    const p = e.passage;
    if (p && p.id === from.id && p.x === from.x && p.y === from.y) return p;
  }
  const recipe = content.structures[from.id];
  const P = recipe?.passage;
  if (!recipe || !P) return null;
  const open = from.open === 'top' ? 'bottom' : 'top';
  const rock = content.realms[state.realm]?.lattice?.tile;
  const def: StructureDef = rock ? { ...recipe, materials: { ...recipe.materials, roof: [rock], foundation: [rock] } } : recipe;
  const [d1, d2] = P.down;
  const world = (lx: number, ly: number): [number, number] => {
    const [rx, ry] = turnCell(lx, ly, from.w, from.d, from.rot);
    return [from.x + rx, from.y + ry];
  };
  const x3 = from.w - 1 - P.width;
  let z: number | undefined;
  const floor = tileCode(recipe.materials.floor[0] ?? 'flagstone');
  const fx = from.rot & 1 ? from.d : from.w;
  const fy = from.rot & 1 ? from.w : from.d;
  if (open === 'bottom') {
    // Its foot level with the ground out of it, and never under the ground it stands on (no floor of it comes up through).
    const [ex, ey] = world(x3, from.d);
    let g = tiles.ground(ex + 0.5, ey + 0.5);
    for (let y = from.y; y <= from.y + fy; y++) for (let x = from.x; x <= from.x + fx; x++) g = Math.max(g, tiles.ground(x, y));
    z = Math.ceil(g - 0.05) + d1 + d2;
  }
  // Nothing of the ground here stands inside it.
  const kept = new Set<number>();
  const keep = (x: number, y: number): void => void kept.add((y + 32768) * 65536 + x + 32768);
  for (let y = from.y; y < from.y + fy; y++) for (let x = from.x; x < from.x + fx; x++) {
    keep(x, y);
    if (tiles.blocked(x + 0.5, y + 0.5)) tiles.setKind(x, y, floor);
  }
  const report = ctx.build(def, { x: from.x, y: from.y, rot: from.rot, size: [from.w, from.d], ...(z !== undefined ? { z } : {}), open, ground: (x, y) => tiles.ground(x, y) }, from.seed);
  const ref: PassageRef = { ...from, z: report.floor, open };
  if (open === 'bottom') {
    // On from its foot through the rock, roofed, until the floor beyond is open.
    const f2 = report.floor - d1 - d2;
    const roof = tileCode(rock ?? recipe.materials.wall[0] ?? 'stoneWall');
    for (let k = 0; k < 24; k++) {
      let shut = false;
      for (let lx = x3; lx < from.w - 1; lx++) {
        const [x, y] = world(lx, from.d + k);
        if (tiles.blocked(x + 0.5, y + 0.5)) shut = true;
      }
      if (!shut && k > 0) break;
      for (let lx = x3; lx < from.w - 1; lx++) {
        const [x, y] = world(lx, from.d + k);
        tiles.setKind(x, y, floor);
        keep(x, y);
        for (let c = f2; c < f2 + P.height; c++) state.volume.set(x, y, c, 0, 0);
        state.volume.set(x, y, f2 + P.height, CUBE, roof);
      }
    }
  }
  // Nor any rock, pillar or crate of this realm standing where it was raised.
  for (const e of [...state.entities.values()]) {
    const d = thingDef(content, e.def);
    if (e.player || d.actor || !d.body.solid) continue;
    if (kept.has((Math.floor(e.pos.y) + 32768) * 65536 + Math.floor(e.pos.x) + 32768)) state.entities.delete(e.id);
  }
  standWay(ctx, def, ref, report);
  furnish(ctx, null, report);
  return ref;
}
