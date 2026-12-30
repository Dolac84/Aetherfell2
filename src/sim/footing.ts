// How feet meet the ground under any walker: the pace they keep (snow, sand, mud, wading) and the momentum they hold (ice, frost)
import { type Entity, GROUND_Z, type SimContext, SHOWN_STATES, type TileInfo } from '../types';
import { groundTile, lyingTile } from '../content/matterStates';

/** The spot a body at (x, y, z) stands on: the 3D cell under its feet, else the ground tile. */
function spotUnder(ctx: SimContext, x: number, y: number, z: number): { x: number; y: number; z: number; cell: boolean } {
  const cell = ctx.matter.cellAt(x, y, z - 0.05);
  return cell ? { ...cell, cell: true } : { x: Math.floor(x), y: Math.floor(y), z: GROUND_Z, cell: false };
}

/** What someone treads on: a floor of the 3D layer under their feet, else the ground with what lies on it. */
export function surfaceUnder(ctx: SimContext, e: Entity): TileInfo | null | undefined {
  const s = spotUnder(ctx, e.pos.x, e.pos.y, e.z);
  return s.cell ? ctx.matter.info(s.x, s.y, s.z) : ctx.content.tiles[groundTile(ctx.tiles, e.pos.x, e.pos.y)];
}

/** How much of its speed a thing resting here keeps each second: its material's slide, made slicker by states on it (frost). */
export function slideAt(ctx: SimContext, x: number, y: number, z: number): number {
  return slideOf(ctx, spotUnder(ctx, x, y, z));
}

function slideOf(ctx: SimContext, s: { x: number; y: number; z: number }): number {
  let slide = ctx.matter.info(s.x, s.y, s.z)?.slide ?? 0.02;
  for (const id of SHOWN_STATES) {
    const to = ctx.content.matterStates[id].slide;
    if (to === undefined) continue;
    const w = ctx.matter.get(id, s.x, s.y, s.z) / 255;
    if (w > 0 && to > slide) slide += (to - slide) * w;
  }
  return slide;
}

/** Feet on the ground here (rules.footing): `step` is the share of its pace a walker keeps, `keep` the share of its old speed it holds this tick. */
export function footing(ctx: SimContext, e: Entity): { step: number; keep: number } {
  const { content, matter, tiles } = ctx;
  const f = content.rules.footing;
  const s = spotUnder(ctx, e.pos.x, e.pos.y, e.z);
  const info = matter.info(s.x, s.y, s.z);
  const lies = lyingTile((st) => matter.get(st, s.x, s.y, s.z));
  const mat = lies ? content.materials[content.tiles[lies]?.material ?? ''] : info ? content.materials[info.material] : undefined;
  let step = mat?.step ?? 1;
  // Soaked loose ground is mud: the looser it is, the more it sucks at the feet.
  if (mat?.kick) step *= 1 - f.mud * mat.kick * (matter.get('wet', s.x, s.y, s.z) / 255);
  if (!s.cell && e.aboard === undefined) {
    const depth = tiles.waterLevel(e.pos.x, e.pos.y) - Math.max(e.z, tiles.ground(e.pos.x, e.pos.y));
    if (depth > 0) step /= 1 + depth * f.wade;
  }
  const slick = (slideOf(ctx, s) - f.firm) / (1 - f.firm);
  // Linear in slickness, not a power: a power keeps half the speed on the faintest frost.
  return { step, keep: slick > 0 ? Math.pow(Math.min(0.95, slick * f.grip), ctx.dt * 20) : 0 };
}
