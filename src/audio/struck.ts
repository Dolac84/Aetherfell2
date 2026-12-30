// What a thing, an item, a wall or a floor is to the ear: its stuff, which one it is and the state it is in, read from the world for sfx `strike` and `step`
import type { Entity, ItemId, ReadonlyTiles, SimState, TileInfo } from '../types';
import { CONTENT, itemDef, parseGear, thingDef } from '../content';
import { groundTile } from '../content/matterStates';
import { TILES } from '../content/tiles';
import { GROUND_Z } from '../types/matter';
import type { SoundWorld } from './acoustics';
import { clamp, hashString, type Struck } from './sfx';

/** A box with no slots of its own to count sounds full with this many different goods in it. */
const FULL = 8;
/** Degrees below its surroundings at which stuff is frozen through. */
const FROZEN = 40;

const classOf = (material: string | undefined, or = 'wood'): string => CONTENT.materials[material ?? '']?.sound ?? or;

/** The gear material each bar, plank and cloth is worked into, so a steel bar rings as a steel blade does. */
const RAW = new Map(Object.entries(CONTENT.gear.materials).flatMap(([id, m]) => (m.worked ? [[m.worked.item, id] as const] : [])));

/** Stuff known only by its material: a tool's head, a piece of armour's plate. */
export const asStuff = (material: string | undefined, or?: string): Struck => ({ cls: classOf(material, or), names: material ? [material] : [] });

export function asItem(id: ItemId | null | undefined): Struck {
  const it = id ? itemDef(CONTENT, id) : undefined;
  if (!id || !it) return { cls: 'wood' };
  const plain = id.replace(/[@^].*$/, '');
  const made = parseGear(CONTENT.gear, plain)?.material ?? RAW.get(plain);
  // An ash stave is no heap of ashes: a gear material that shares its name with another stuff has a row of its own.
  const stuff = !made ? plain : CONTENT.materials[made] && made !== it.material ? `${it.material}.${made}` : made;
  const worn = it.wear === undefined ? 0 : clamp(1 - it.wear / Math.max(1, it.durability ?? 1), 0, 1);
  return { cls: classOf(it.material), names: [it.material ?? '', stuff], mass: Math.max(0.3, it.weight * 3), own: hashString(plain), worn };
}

export function asThing(e: Entity | undefined, m: SoundWorld | null): Struck {
  if (!e) return { cls: 'soft' };
  if (e.item) return asItem(e.item.id);
  const def = thingDef(CONTENT, e.def);
  const lives = e.actor !== undefined || def.brain !== undefined;
  const holds = !lives && (def.container !== undefined || def.store !== undefined || (def.onDestroy?.loot !== undefined && classOf(def.material) !== 'stone'));
  return {
    cls: classOf(def.material, 'soft'),
    names: [def.material, e.def],
    mass: def.body.mass,
    own: e.id,
    worn: lives || !e.maxHp ? 0 : clamp(1 - e.hp / e.maxHp, 0, 1),
    ...(holds ? { hollow: { wide: def.body.radius * 2, full: clamp((e.stored?.length ?? 0) / (def.store?.slots ?? FULL), 0, 1) } } : {}),
    ...(m ? stateOf(m, e.pos.x, e.pos.y, e.z - 0.05) : {}),
  };
}

const nameOf = (tile: TileInfo): string => (tile.shape === 'billboard' ? tile.id : tile.solid && tile.wall ? tile.wall : tile.floor);

/** How wet and how frozen what lies at this point is. */
function stateOf(m: SoundWorld, x: number, y: number, z: number): Pick<Struck, 'wet' | 'cold'> {
  const c = m.cellAt(x, y, z) ?? { x: Math.floor(x), y: Math.floor(y), z: GROUND_Z };
  const cold = Math.max(m.get('frost', c.x, c.y, c.z) / 255, -m.get('temp', c.x, c.y, c.z) / FROZEN);
  return { wet: clamp(m.wetness(c.x, c.y, c.z) / 255, 0, 1), cold: clamp(cold, 0, 1) };
}

/** Stuff of the world struck at a point: a wall, a door, a tree. The nearer it is to giving way, the more it says so. */
export function asWall(tile: TileInfo | undefined, m: SoundWorld | null, x: number, y: number, z?: number): Struck {
  if (!tile) return { cls: 'wood' };
  const s: Struck = { cls: classOf(tile.material), names: [tile.material, nameOf(tile)], own: hashString(`${Math.floor(x)},${Math.floor(y)}`) };
  if (!m) return s;
  const c = (z === undefined ? null : m.cellAt(x, y, z)) ?? { x: Math.floor(x), y: Math.floor(y), z: GROUND_Z };
  const lasts = CONTENT.tiles[tile.code]?.durability ?? 0;
  return { ...s, worn: lasts > 0 ? clamp(m.get('wear', c.x, c.y, c.z) / lasts, 0, 1) : 0, ...stateOf(m, x, y, z ?? -1e4) };
}

/** What someone at this height treads on: the floor of the 3D layer under their feet (a storey, a deck), else the ground. */
export function treadOn(state: SimState, tiles: ReadonlyTiles, x: number, y: number, z: number): TileInfo | undefined {
  const [cx, cy, cz] = [Math.floor(x), Math.floor(y), Math.floor(z - 0.05)];
  return TILES[state.volume.shapeAt(cx, cy, cz) > 0 ? state.volume.matAt(cx, cy, cz) : groundTile(tiles, x, y)];
}

/** The ground as feet find it. */
export function asGround(tile: TileInfo | undefined, m: SoundWorld | null, x: number, y: number, z: number): Struck {
  if (!tile) return { cls: 'soft' };
  return { cls: classOf(tile.material, 'soft'), names: [tile.material, tile.floor], ...(m ? { cold: stateOf(m, x, y, z - 0.05).cold } : {}) };
}
