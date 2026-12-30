import type { Entity, ReadonlyVolume, RealmId, RealmWorld, SimState, TileAccess } from '../../types';
import { CONTENT, isFollower } from '../../content';
import { VolumeStore } from './volume';
import { wakeAll } from './placeSleep';

/** Who goes along when the party changes realm: the travellers, whoever they hired who still follows, and what any of them carry. */
function travelling(state: SimState, e: Entity): boolean {
  if (e.player || (isFollower(CONTENT, e) && (!e.bond || CONTENT.stances.rows[e.bond.stage].follows))) return true;
  if (e.heldBy === null) return false;
  const holder = state.entities.get(e.heldBy);
  return holder !== undefined && travelling(state, holder);
}

export function emptyRealm(tick: number): RealmWorld {
  return {
    chunks: new Map(),
    volume: new VolumeStore(),
    entities: [],
    burning: [],
    damp: [],
    temp: [],
    later: [],
    tileWear: [],
    regions: [],
    locations: [],
    leftAt: tick,
  };
}

/**
 * The active realm's world taken out of `state` as it stands (its sleepers woken first): everything in it but what
 * `stays` keeps loaded (the travellers, for a swap). The fields of SimState that describe "the world around you".
 */
export function takeActive(state: SimState, stays: (e: Entity) => boolean = () => false): RealmWorld {
  const left: RealmWorld = {
    chunks: state.chunks,
    volume: state.volume as VolumeStore,
    entities: [],
    burning: [...state.burning],
    damp: [...state.damp],
    temp: [...state.temp],
    later: [...state.later],
    tileWear: [...state.tileWear],
    regions: [...state.regions],
    locations: state.locations,
    ...(state.groups ? { groups: state.groups } : {}),
    leftAt: state.tick,
  };
  wakeAll(state);
  for (const [id, e] of state.entities) {
    if (stays(e)) continue;
    left.entities.push(e);
    state.entities.delete(id);
  }
  return left;
}

/** `world` becomes the active realm (`realm`), its things among whatever is still loaded. */
export function putActive(state: SimState, realm: RealmId, world: RealmWorld): void {
  state.realm = realm;
  state.chunks = world.chunks;
  state.volume = world.volume;
  state.burning = new Set(world.burning);
  state.damp = new Set(world.damp);
  state.temp = new Map(world.temp);
  state.later = new Map(world.later);
  state.tileWear = new Map(world.tileWear);
  state.regions = new Set(world.regions);
  state.locations = world.locations;
  if (world.groups) state.groups = world.groups;
  else delete state.groups;
  for (const e of world.entities) state.entities.set(e.id, e);
  state.tileChanges.clear();
}

/**
 * Sets the world the party stands in aside and brings another in. Exactly the fields of SimState that
 * describe "the world around you" move (RealmWorld); the travellers stay. Every system then simply
 * works on whatever is loaded — there is no realm-specific code in them.
 * `keep` false: the world left is not set aside but let go with everything in it, the travellers too (another
 * game of the party runs it from now on: src/party). Returns how many ticks the realm being entered was left alone
 * (0 for a new one).
 */
export function swapRealm(state: SimState, to: RealmId, keep = true): number {
  if (to === state.realm) return 0;
  const left = takeActive(state, keep ? (e) => travelling(state, e) : () => false);
  if (keep) state.stash[state.realm] = left;
  else state.players = {};
  const next = state.stash[to] ?? emptyRealm(state.tick);
  delete state.stash[to];
  putActive(state, to, next);
  return Math.max(0, state.tick - next.leftAt);
}

/**
 * The nearest clear, dry floor tile to (x, y): where a travelling party can stand. Given the 3D layer, also clear of its
 * walls (a house, a mound) from a step over the ground to head height, so nobody wakes inside one or climbs out on its roof.
 */
export function openFloorNear(tiles: TileAccess, x: number, y: number, maxR = 40, vol?: ReadonlyVolume): { x: number; y: number } {
  const ok = (px: number, py: number): boolean => {
    for (const [dx, dy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) {
      if (tiles.blocked(px + dx, py + dy) || tiles.info(px + dx, py + dy).liquid) return false;
    }
    if (!vol?.bricks.size) return true;
    // Standing on the ground or a low floor on it (not up in a mound's hallway or an upper storey), with head room all round.
    const g = tiles.ground(px, py);
    const s = vol.standAt(px, py, g, 1.8);
    if (s > g + 0.6) return false;
    for (const [dx, dy] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]] as const) if (vol.solidBetween(px + dx, py + dy, s + 0.6, s + 1.9)) return false;
    return true;
  };
  const fx = Math.floor(x) + 0.5;
  const fy = Math.floor(y) + 0.5;
  if (ok(fx, fy)) return { x: fx, y: fy };
  for (let r = 1; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (ok(fx + dx, fy + dy)) return { x: fx + dx, y: fy + dy };
      }
    }
  }
  return { x: fx, y: fy };
}
