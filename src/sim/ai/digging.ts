// Digging at a work spot: the nearest face of rock (a ground tile or a 3D cell) or growing thing that yields to the tool carried, the richest first, struck until it gives
import type { Entity, ItemCategory, ItemId, SimContext, Vec2 } from '../../types';
import { GROUND_Z } from '../../types';
import { bearing, dirAngle, handTaken, itemDef, seasonWarmth, spotYield, yearIn } from '../../content';
import { takeInHand } from './chores';
import { type Senses, go, goVia } from './senses';

/** Metres off a face's middle the digger stands: the swing's arc finds the face in front within reach. */
const STAND = 1.1;

interface Face {
  x: number;
  y: number;
  /** GROUND_Z for a tile, else the cell's z. */
  z: number;
}

/**
 * Strikes the best face within `r` of `spot` that yields to `tool`, with one carried taken in hand, first picking up what
 * lies there of the `take` categories (what the blows knocked loose). False: no tool, or nothing there gives to it.
 */
export function dig(s: Senses, spot: Vec2, r: number, tool: string, take: readonly ItemCategory[]): boolean {
  const { me, ctx } = s;
  const own = toolOf(ctx, me, tool);
  if (!own) return false;
  const fell = s.items.find((o) => o.e.item && Math.hypot(o.e.pos.x - spot.x, o.e.pos.y - spot.y) <= r && isOf(itemDef(ctx.content, o.e.item.id)?.category, take));
  if (fell) {
    if (Math.hypot(fell.e.pos.x - me.pos.x, fell.e.pos.y - me.pos.y) > 1) return goVia(s, 'goto', { x: fell.e.pos.x, y: fell.e.pos.y });
    me.actor.wantPick = fell.e.id;
    return go(s, 'idle', null);
  }
  const face = faceNear(ctx, me, spot, r, tool);
  if (!face) return false;
  const to = { x: face.x + 0.5, y: face.y + 0.5 };
  const dx = me.pos.x - to.x;
  const dy = me.pos.y - to.y;
  const d = Math.hypot(dx, dy);
  // (Standing right on it: they step off to any side.)
  if (Math.abs(d - STAND) > 0.35) return goVia(s, 'goto', standBy(ctx, me, to, d ? dx / d : 1, d ? dy / d : 0));
  takeInHand(ctx, me, own);
  me.angle = Math.atan2(to.y - me.pos.y, to.x - me.pos.x);
  const a = me.actor;
  // Never with someone in the way of the blow.
  const clear = !s.seen.some((o) => o.d < 2.4 && Math.cos(Math.atan2(o.e.pos.y - me.pos.y, o.e.pos.x - me.pos.x) - me.angle) > 0.3);
  if (clear && !a.swing && !a.charge && a.wantSwing === null) {
    a.wantSwing = dirAngle('overhead');
    a.wantCharge = 0;
  }
  return go(s, 'idle', null);
}

const isOf = (c: ItemCategory | undefined, take: readonly ItemCategory[]): boolean => c !== undefined && take.includes(c);

function toolOf(ctx: SimContext, e: Entity, tool: string): ItemId | undefined {
  const a = e.actor;
  if (!a) return undefined;
  if (a.weapon && itemDef(ctx.content, a.weapon)?.tool === tool) return a.weapon;
  return a.inventory.find((st) => itemDef(ctx.content, st.id)?.tool === tool)?.id;
}

/** Where to stand off a face, from the side the digger is on, or the first open side round it. */
function standBy(ctx: SimContext, e: Entity, to: Vec2, ux: number, uy: number): Vec2 {
  const a0 = Math.atan2(uy, ux);
  for (const t of [0, 0.8, -0.8, 1.6, -1.6, Math.PI]) {
    const x = to.x + Math.cos(a0 + t) * STAND;
    const y = to.y + Math.sin(a0 + t) * STAND;
    if (!ctx.tiles.blocked(x, y) && !ctx.state.volume.solidBetween(x, y, e.z + 0.6, e.z + 1.6)) return { x, y };
  }
  return { x: to.x + ux * STAND, y: to.y + uy * STAND };
}

/**
 * The face to work: a solid tile, or a cell at chest or knee height, that yields to the tool, with open floor beside it
 * at the digger's level. One with a yield of its own (an ore vein) comes before plain rock that yields by its stuff; then the nearest.
 */
function faceNear(ctx: SimContext, e: Entity, spot: Vec2, r: number, tool: string): Face | undefined {
  const { tiles, content, matter } = ctx;
  if (!tiles.loaded(spot.x, spot.y)) return undefined;
  const z = e.z;
  let best: Face | undefined;
  let bs = Infinity;
  const cx = Math.floor(spot.x);
  const cy = Math.floor(spot.y);
  for (let j = -r; j <= r; j++) {
    for (let i = -r; i <= r; i++) {
      const x = cx + i;
      const y = cy + j;
      let f: Face | undefined;
      let rich = false;
      const cell = matter.cellAt(x + 0.5, y + 0.5, z + 1.1) ?? matter.cellAt(x + 0.5, y + 0.5, z + 0.45);
      if (cell) {
        const inf = matter.info(cell.x, cell.y, cell.z);
        if (inf && inf.durability !== undefined && spotYield(content, inf)?.tool === tool) [f, rich] = [{ x, y, z: cell.z }, !!inf.yield];
      } else if (tiles.blocked(x + 0.5, y + 0.5)) {
        const inf = tiles.info(x + 0.5, y + 0.5);
        if (inf.durability !== undefined && inf.height > 0 && tiles.ground(x + 0.5, y + 0.5) + inf.height > z + 0.5 && spotYield(content, inf)?.tool === tool) [f, rich] = [{ x, y, z: GROUND_Z }, !!inf.yield];
      } else {
        // Growing things are cut where they stand, while there is anything on them.
        const inf = tiles.info(x + 0.5, y + 0.5);
        if (handTaken(inf) && !inf.made && inf.yield?.tool === tool && bearing(inf.yield.turn, ctx.state.weather, tiles.heat(x, y) - seasonWarmth(ctx.state.weather), yearIn(content.realms, ctx.state.realm)) > 0.1) [f, rich] = [{ x, y, z: GROUND_Z }, true];
      }
      if (!f || !open(ctx, x, y, z)) continue;
      const score = Math.hypot(x + 0.5 - e.pos.x, y + 0.5 - e.pos.y) + (rich ? 0 : 1000);
      if (score < bs) [best, bs] = [f, score];
    }
  }
  return best;
}

/** A face with floor to stand on beside it (one of its four sides is open at the digger's level). */
function open(ctx: SimContext, x: number, y: number, z: number): boolean {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const px = x + dx + 0.5;
    const py = y + dy + 0.5;
    const floor = Math.max(ctx.tiles.ground(px, py), ctx.state.volume.floorBelow(px, py, z + 0.6));
    if (!ctx.tiles.blocked(px, py) && Math.abs(floor - z) < 1.5 && !ctx.state.volume.solidBetween(px, py, z + 0.6, z + 1.6)) return true;
  }
  return false;
}
