// Moves a door and tells the world: the one way a door is opened, shut or found jammed (hands, keepers, levers and plates alike)
import { GROUND_Z, type DoorLeaf, type SimContext } from '../types';
import { moveOf } from '../content/shapes';

/** The door's own place (one aboard a ship is where the ship is) and what of it moves. */
function leafOf(ctx: SimContext, x: number, y: number, z: number): { x: number; y: number } & DoorLeaf {
  const m = ctx.matter;
  if (z === GROUND_Z) {
    const mv = moveOf(m.info(x, y, z)?.hung ?? 0);
    return { x, y, z: ctx.tiles.ground(x + 0.5, y + 0.5), ...(mv ? { secs: mv.secs, how: mv.how } : {}) };
  }
  const cells: number[] = [];
  let foot = z;
  for (const [cx, cy, cz] of m.leaf(x, y, z)) {
    cells.push(cx, cy, cz, m.shapeAt(cx, cy, cz));
    foot = Math.min(foot, cz);
  }
  const mv = cells.map((_, i) => (i % 4 === 3 ? moveOf(cells[i] ?? 0) : undefined)).find((v) => v);
  const at = m.place(x, y, foot);
  return { x: Math.floor(at.x), y: Math.floor(at.y), z: at.z, cells, ...(mv ? { secs: mv.secs, how: mv.how } : {}) };
}

export function moveDoor(ctx: SimContext, x: number, y: number, z: number, open: boolean): void {
  const leaf = leafOf(ctx, x, y, z);
  ctx.matter.setDoor(x, y, z, open);
  ctx.emit({ type: 'doorToggled', ...leaf, open });
}

export function jamDoor(ctx: SimContext, x: number, y: number, z: number): void {
  ctx.emit({ type: 'doorJammed', ...leafOf(ctx, x, y, z) });
}
