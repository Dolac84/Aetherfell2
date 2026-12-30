// Whose is this: the lived place a spot of land belongs to, and whether what is there is its property (law, aftermath)
import type { Entity, Location, SimContext, SimState } from '../types';
import { GROUND_Z, spotKey } from '../types';
import { livedIn } from './homes';

/** Where each 32 m square of land belongs (a lived place, or -1): places don't move. */
const WHERE = new WeakMap<SimState, { realm: string; n: number; lived: Location[]; at: Map<number, number> }>();

/** The lived place (one with folk of its own) a spot is in or close by, or -1. */
export function placeAt(ctx: SimContext, x: number, y: number): number {
  const { state, content } = ctx;
  const reach = content.rules.places.reach;
  let w = WHERE.get(state);
  if (!w || w.realm !== state.realm || w.n !== state.locations.length) {
    w = { realm: state.realm, n: state.locations.length, lived: state.locations.filter((l) => livedIn(state, content, l)), at: new Map() };
    WHERE.set(state, w);
  }
  const [qx, qy] = [Math.floor(x / 32), Math.floor(y / 32)];
  const key = (qx + 65536) * 131072 + (qy + 65536);
  let near = w.at.get(key);
  if (near === undefined) {
    // The lived place that reaches into this square, if any (which one the spot is in is checked below).
    near = -1;
    for (const l of w.lived) {
      const cx = Math.max(qx * 32, Math.min(l.pos.x, qx * 32 + 32));
      const cy = Math.max(qy * 32, Math.min(l.pos.y, qy * 32 + 32));
      if (Math.hypot(cx - l.pos.x, cy - l.pos.y) < l.radius + reach) {
        near = l.id;
        break;
      }
    }
    w.at.set(key, near);
  }
  const l = near >= 0 ? state.locations[near] : undefined;
  return l && Math.hypot(x - l.pos.x, y - l.pos.y) < l.radius + reach ? l.id : -1;
}

/** The lived place whose property a spot is (anything built of the 3D layer, a tile `made` by hands), or -1: below the land only the beds its dwellers sow are anybody's. */
export function ownerOf(ctx: SimContext, x: number, y: number, z: number, tile: number): number {
  if (ctx.content.realms[ctx.state.realm]?.ground !== 'surface' && (z !== GROUND_Z || ctx.content.tiles[tile]?.sown === undefined)) return -1;
  if (z === GROUND_Z && !ctx.content.tiles[tile]?.made) return -1;
  if (ctx.state.laid?.[spotKey(x, y, z)]) return -1;
  return placeAt(ctx, x + 0.5, y + 0.5);
}

/** A traveller built or tilled this spot of the land: it is theirs to break or burn. */
export function noteLaid(ctx: SimContext, e: Entity, x: number, y: number, z: number): void {
  if (e.player && ctx.content.realms[ctx.state.realm]?.ground === 'surface') (ctx.state.laid ??= {})[spotKey(x, y, z)] = 1;
}
