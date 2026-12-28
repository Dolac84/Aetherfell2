// What bodies get from what they stand in or on: one data-driven pass over ground tiles and 3D cells alike
import { type Entity, GROUND_Z, type SimContext, type TouchDef, spotKey } from '../../types';
import { YEAR, airChill, isNight, rainAt, snowShare, thingDef } from '../../content';
import { heldMeets } from '../heldReact';
import { washOver } from '../surf';

/**
 * Every body takes its turn: the spot under its feet is the 3D cell it stands on, or the ground tile when
 * it is down on the ground. Each row of content.rules.touch reads one thing about that spot (its fire,
 * wetness, how deep the water is, rain from open sky) and, past the row's minimum, queues the row's
 * effects on the body. So a burning floor upstairs, a flooded cave and a burning field all work the same.
 */
export function touchBodies(ctx: SimContext): void {
  const { state, content } = ctx;
  const rows = content.rules.touch;
  const rest = Math.max(1, content.rules.lod.rest);
  for (const list of [ctx.query.lively(), ctx.query.resting()]) for (const e of list) {
    if (e.dead || e.heldBy !== null || !ctx.awake(e.pos.x, e.pos.y)) continue;
    let spot: { x: number; y: number; z: number } | null | undefined;
    // Further off a body is looked at less often (rules.lod pace) and takes that many turns' worth at once;
    // so is a thing lying still (a city's thousands of props), like physics looks at it (rules.lod.rest).
    const still = !e.actor && e.vel.x === 0 && e.vel.y === 0 && e.vz === 0;
    const pace = ctx.every(e.pos.x, e.pos.y) * (still ? rest : 1);
    for (const row of rows) {
      const every = row.every * pace;
      // Same turns as physics (tick + id), so resting things are only met on query.resting()'s ticks.
      if ((state.tick + e.id) % every !== 0) continue;
      const def = thingDef(content, e.def);
      if (def.body.ghost || def.mote) break;
      if (spot === undefined) spot = underfoot(ctx, e);
      const v = amount(ctx, e, spot, row);
      if (v < row.min) continue;
      const scale = (row.scaled ? v : 1) * pace;
      if (row.held) {
        heldMeets(ctx, e, row.effects, scale);
        continue;
      }
      const r = { target: { kind: 'entity' as const, id: e.id }, effects: row.effects, source: null, from: null };
      const lit = row.from === 'fire' && spot ? state.lit?.get(spotKey(spot.x, spot.y, spot.z)) : undefined;
      state.queues.effects.push({ ...r, ...(scale !== 1 ? { scale } : {}), ...(lit !== undefined ? { lit } : {}) });
    }
  }
}

/** The cell it stands on, the ground tile if it is down on the ground, or nothing (in the air). */
function underfoot(ctx: SimContext, e: Entity): { x: number; y: number; z: number } | null {
  const cell = ctx.matter.cellAt(e.pos.x, e.pos.y, e.z - 0.05);
  if (cell) return cell;
  if (e.z < ctx.tiles.ground(e.pos.x, e.pos.y) + 1.2) return { x: Math.floor(e.pos.x), y: Math.floor(e.pos.y), z: GROUND_Z };
  return null;
}

function amount(ctx: SimContext, e: Entity, spot: { x: number; y: number; z: number } | null, row: TouchDef): number {
  const { tiles, matter, state } = ctx;
  if (row.from === 'rain') {
    if (!state.volume.openSky(e.pos.x, e.pos.y, e.z + 1)) return 0;
    // Snow wets a body far slower than rain: it lies on the cloak before it melts in.
    const snow = snowShare(airChill(tiles.heat(e.pos.x, e.pos.y), isNight(ctx.content.rules.day, state.weather) ? 1 : 0));
    return rainAt(ctx.content.sky, state.weather, e.pos.x, e.pos.y, e.z) * (1 - 0.75 * snow);
  }
  if (row.from === 'icy' && tiles.heat(e.pos.x, e.pos.y) > YEAR.ice.from) return 0;
  if (row.from === 'water' || row.from === 'icy') {
    // Wading: water standing above the ground here (not ice), or a cell of liquid.
    if (spot && spot.z !== GROUND_Z) return matter.info(spot.x, spot.y, spot.z)?.liquid ? 1 : 0;
    const surf = tiles.waterLevel(e.pos.x, e.pos.y);
    const info = tiles.info(e.pos.x, e.pos.y);
    if ((info.level && !info.liquid) || e.aboard !== undefined) return 0;
    const deep = surf - tiles.ground(e.pos.x, e.pos.y);
    if (deep > 0) return e.z < surf + 0.2 ? deep : 0;
    const wash = washOver(ctx, e.pos.x, e.pos.y);
    return e.z < surf - deep + wash + 0.2 ? wash : 0;
  }
  if (!spot) return 0;
  const has = matter.get(row.from, spot.x, spot.y, spot.z);
  return row.from === 'fire' ? Math.max(has, matter.info(spot.x, spot.y, spot.z)?.hot ?? 0) : has;
}
