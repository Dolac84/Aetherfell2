// Underworld data shapes: biomes (regions that change how the rock is dug), their rooms and what lies in them
import type { SiteId, ThingId } from './ids';

/**
 * Where a thing is put in an underground hall: its middle, a corner, against a wall (things with `mount` hang on it),
 * anywhere on its floor, or out in a corridor leading from it (where traps wait). `under` limits it to halls beneath
 * those places above.
 */
export interface ScatterDef {
  thing: ThingId;
  chance: number;
  /** 'door': out in the corridor beyond the linked door it works, a few steps from it (UnderBiomeDef `doors.linked`). */
  at: 'middle' | 'corner' | 'wall' | 'any' | 'path' | 'door';
  under?: SiteId[];
  /** Only in halls at least this deep (0..1: far from any way out). */
  deep?: number;
  /** Only in halls shallower than this (lamps thin out, deeper down). */
  shallow?: number;
  /** Share of them someone got to long ago: a container that stands open and empty. */
  robbed?: number;
}

/** Doors worked from elsewhere: this share of a biome's doors (at least `deep` down) is `tile`, worked by one of `by` (weighted by chance), placed and linked to it. */
export interface LinkedDoorDef {
  tile: string;
  share: number;
  deep?: number;
  by: readonly ScatterDef[];
}

/** One kind of room a biome digs (a shrine, an ossuary, a reading hall, a flooded pit). Unset fields take the biome's. */
export interface UnderRoomDef {
  weight: number;
  /** Floor tile. */
  floor?: string;
  /** Free-standing pillars of this tile every `every` metres (great halls only). */
  pillars?: { tile: string; every: number };
  /** The walls are lined with this tile (shelves, tomb niches, ore): every tile of the edge row whose roll is under `share`. */
  lining?: { tile: string; share: number };
  /** A raised walkway of this tile along two walls, reached by a stair (halls 7 m tall and 9 m across or more): a second level to fight from. */
  gallery?: string;
  /**
   * Stacked floors (squared halls 9 m across or more; the roof rises to fit): decks of `deck` round an open well you can
   * drop down, `levels` floors in all (2 or 3, the ground counted) each `height` m over the last, joined by a `climb`
   * (a stair, 1 m up a metre; or a ramp, half that, where it fits). `holes`: share of the upper decks' tiles fallen in.
   */
  tiers?: { levels: number; height: number; deck: string; climb?: 'stair' | 'ramp'; holes?: number };
  /** The floor is sunk this many metres, ramped down from the doorways: a pit to fall, push or wade into. */
  sink?: number;
  /** The sunk middle stands flooded. */
  pool?: boolean;
  scatter?: ScatterDef[];
}

/**
 * A region of the underworld with its own way of being dug (sim/world/underBiome.ts). The land above sways which one
 * lies where (`favours`: land biomes it is likelier under); every tile and thing named is ordinary content, so fire,
 * water, blows and light treat it like anything else.
 */
export interface UnderBiomeDef {
  name: string;
  weight: number;
  favours?: string[];
  /** Living rock of its walls and roof. */
  wall: string;
  /** Patches of the walls are this instead (ore, flowstone): its share of wall tiles. */
  /** `deeper`: bands by depth (0..1, far from a way out); the deepest one reached is the vein instead (richer ore lower down). */
  vein?: { tile: string; share: number; deeper?: readonly { depth: number; tile: string }[] };
  floor: string;
  corridorFloor?: string;
  /** 'rooms' = squared halls and straight corridors; 'caves' = rounded hollows and winding passages. */
  shape: 'rooms' | 'caves';
  /** Half-size of its halls (metres, at most 7). */
  hall: readonly [number, number];
  /** Clear height of halls and corridors; corridors are `half` metres either side of the middle. */
  height: number;
  corridor: { half: number; height: number };
  /** Chance a passage between two neighbouring halls is open. */
  link: number;
  rubble?: { tile: string; chance: number };
  /** What grows on its floors in patches (`share` of the ground, thinning to their edges). */
  grows?: { tile: string; share: number };
  /** Doors where corridors meet halls: this share of mouths, and of those this share locked (`lockedDeep` at full depth). */
  doors?: { tile: string; chance: number; locked: number; lockedTile: string; lockedDeep?: number; linked?: readonly LinkedDoorDef[] };
  /** Its air: warmth 0..1 (as the land's: under the breath line it is cold) and dampness 0..1 (a damp cold bites like a soaking). Unset: the realm's `lattice.air`. */
  air?: { heat: number; damp: number };
  rooms: readonly UnderRoomDef[];
  /** In every hall of the biome. */
  scatter?: ScatterDef[];
}
