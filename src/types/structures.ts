import type { MassDef } from './defs/mass';
/** Which material (a tile id) plays each part of a building; one is picked per building. */
export interface StructureMaterials {
  wall: readonly string[];
  /** Corner posts and bands. Falls back to the wall material. */
  trim?: readonly string[];
  floor: readonly string[];
  roof: readonly string[];
  /** The plinth under the building. Falls back to the wall material. */
  foundation?: readonly string[];
  /** The front door leaf (a door tile kind: it opens, shuts, burns and breaks). Default `door`. */
  door?: readonly string[];
}

export type RoofKind = 'gable' | 'hip' | 'flat';

/**
 * A recipe for a building, read by the structure builder. Everything is in metres (cells) and the
 * builder snaps the pieces to a grid: 3 m storeys, walls one cell thick, stairs where they fit.
 */
export interface StructureDef {
  name: string;
  form: 'house' | 'arch' | 'wall' | 'passage' | 'mass';
  /** Mass form (a wonder: far too big for the rest): its parts. It is planned and raised in 16 m squares, each its own `PlannedStructure`. */
  mass?: MassDef;
  /** Footprint ranges, door side being the front. */
  width: readonly [number, number];
  depth: readonly [number, number];
  materials: StructureMaterials;
  // House
  storeys?: readonly [number, number];
  roof?: RoofKind;
  /** A window every this many metres along a wall (0 = none). */
  windowEvery?: number;
  /** Corner posts and a band along each storey's top in the trim material. */
  frame?: boolean;
  /** Rounded corners (a round tower). */
  round?: boolean;
  /** Open form: two rows of round columns this many metres apart (3 = round arches between them). */
  columns?: number;
  /** Battlements around a flat roof, and stairs up to it. */
  parapet?: boolean;
  /** Somebody lives here (has a home spot, and a villager per house in a settlement). Default true for houses. */
  dwelling?: boolean;
  /** House form: no floors above the ground one, so the storeys only make it taller (a nave, a great hall). */
  open?: boolean;
  /** 0..1: how much has fallen down. */
  decay?: number;
  /** Stands on a mound of earth `height` whole metres high, this likely (a keep on its motte, a manor on its rise). */
  mound?: { height: number; chance: number };
  /** People who work here and live over the shop: `count` of them, each in one of `roles` (content/roles.ts). */
  staff?: { roles: readonly string[]; count: number };
  /** What stands inside (house form): beds, tables, chests, torches… each placed on a kind of spot. */
  furnish?: readonly Furnish[];
  // Wall (a rampart: `width` is its length, `depth` its thickness, plus one more row if it has `stairs`)
  /** Height of the walkway on top, from the ground floor level. */
  height?: readonly [number, number];
  /** A stair up the inner side near the left end. */
  stairs?: boolean;
  /** A tower on the wall: it rises this much over the walkway, which runs through it at walk level (ends and inner side open). */
  rise?: readonly [number, number];
  // Arch
  /** Clear height of the opening. */
  opening?: readonly [number, number];
  /** Thickness of each pier. */
  pier?: number;
  /** A walkway (with a rail) across the top. */
  deck?: boolean;
  /** A gate across the opening, one row in from the front: `materials.door` cells built in this shape (its open state). */
  leaf?: string;
  /** The leaf's top row (under the arch), in its open state: where a drawn-up gate hangs, so the way below stays clear. */
  leafTop?: string;
  // Passage
  passage?: PassageDef;
  /** Folk this building's routine sends here stand outside its front, either side of the door (a gate's watch keeps it from outside). */
  post?: 'front';
  /** Folk gather out in front of it (church steps, a market hall's porch): a spot `r` m across, drawing them as `weight`. */
  gather?: { r: number; weight: number };
  /**
   * Raised with it when it stands as a city landmark (a cathedral's spire, a keep's towers and curtain walls): each at `at`
   * metres from its middle, `at[0]` to its right and `at[1]` ahead of its front, `size` (across, along its front) fixed or
   * rolled from the companion's recipe. One that will not fit is left out.
   */
  companions?: readonly Companion[];
}

/** A building raised beside another as part of one landmark (StructureDef.companions). */
export interface Companion {
  structure: string;
  at: readonly [number, number];
  size?: readonly [number, number];
}

/**
 * A passage (a barrow's): a mouth at the front, a stair down, a square S of hallway and a stair on down to a way out at the
 * back. One end opens and the other is sealed, so the same passage raised in two realms joins them (sim/travel.ts).
 */
export interface PassageDef {
  /** Width and clear height of the hallway (m). */
  width: number;
  height: number;
  /** How far the stair at the mouth and the stair at the far end go down (m). */
  down: readonly [number, number];
  /** What stands mid-way, by which end is open: the way into the realm where the other end opens. */
  way: { top: string; bottom: string };
  /** A mounted light at the foot of each stair. */
  light?: string;
}

/** A passage raised in a realm: where (as planned), and the level of its mouth there. */
export interface PassageRef {
  id: string;
  x: number;
  y: number;
  rot: number;
  w: number;
  d: number;
  seed: number;
  z: number;
  open: 'top' | 'bottom';
}

/** One kind of thing to stand inside a building, and where. */
export interface Furnish {
  thing: string;
  count: number | readonly [number, number];
  /** Chance each one is really there (default 1). */
  chance?: number;
  /** Corner of a room, against a wall, against the back wall, or out in the middle. */
  at: 'corner' | 'wall' | 'back' | 'middle';
  /** Which floors: the ground floor, the ones above, the highest, or any (default ground). */
  floors?: 'ground' | 'upper' | 'top' | 'any';
  /** Only where one of these jobs works in the building (its `staff`, by its seed). */
  for?: readonly string[];
}

/** A thing the builder wants placed inside what it built. */
export interface Furnishing {
  thing: string;
  x: number;
  y: number;
  z: number;
  /** Which way it faces (radians), away from its wall. */
  angle: number;
}

/** Where and how to build one. */
export interface StructureSite {
  /** World cell of the structure's own (0,0) corner, before turning — or, when `anchor` is 'door', of the cell in front of its door. */
  x: number;
  y: number;
  anchor?: 'corner' | 'door';
  /** The building's own seed: which of its staff's jobs works here. */
  seed?: number;
  /** Height of the ground-floor surface. Left out, the builder picks the highest ground under the footprint. */
  z?: number;
  /** Quarter turns. */
  rot: number;
  /** Ground height lookup, so the plinth can reach the ground on slopes. */
  ground?: (x: number, y: number) => number;
  /** Width and depth to use instead of drawing them (so a layout can know the footprint beforehand). */
  size?: readonly [number, number];
  /** Mass form: the wonder's middle and seed; this is only one 16 m square of it. */
  of?: MassRef;
  /** A passage: which end opens (default the mouth, 'top'); the other is sealed. */
  open?: 'top' | 'bottom';
}

export interface StructureReport {
  /** World cells the structure covers (inclusive). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  z0: number;
  z1: number;
  cells: number;
  /** Height of the ground-floor surface. */
  floor: number;
  /** A passage's mid-way point, on its floor (where its way stands). */
  way?: { x: number; y: number; z: number; angle: number };
  storeys: number;
  /** The cell just outside the door, where you would stand to enter. */
  doorX: number;
  doorY: number;
  /** Cell and level of the staircase bottom, or null. */
  stairs: { x: number; y: number; z: number } | null;
  width: number;
  depth: number;
  /** The doorway: the cell outside it and the cell just inside (the way in is straight between them). */
  door: { outX: number; outY: number; inX: number; inY: number };
  /** A free spot on the ground floor near the door, where someone can stand at home. */
  home: { x: number; y: number };
  /** Cells of the ground-floor room inside the walls (inclusive). */
  interior: { x0: number; y0: number; x1: number; y1: number };
  furnishings: Furnishing[];
}

/** Local cell of a structure (its own frame, door side at y = 0) → offset from its corner after the quarter turns. */
export function turnCell(lx: number, ly: number, W: number, D: number, rot: number): [number, number] {
  const r = rot & 3;
  return r === 0 ? [lx, ly] : r === 1 ? [D - 1 - ly, lx] : r === 2 ? [W - 1 - lx, D - 1 - ly] : [ly, W - 1 - lx];
}

/** A structure planned for a place: which recipe, where, which way, and how big, before anything is built. */
export interface PlannedStructure {
  id: string;
  /** World cell of its corner (the corner with the lowest x and y, whatever the turn). */
  x: number;
  y: number;
  rot: number;
  w: number;
  d: number;
  /** Seeds its rolls, so it comes out the same on every machine. */
  seed: number;
  /** Cells it covers on the ground (width and depth swap on odd turns). */
  fx: number;
  fy: number;
  /** Materials that replace its recipe's (the district it stands in), so one recipe looks different by quarter. */
  look?: Partial<StructureMaterials>;
  /** One square of a mass (a wonder), whose middle is here: it lays no pad and keeps no way off its ground. */
  mid?: { x: number; y: number };
}

/** Which wonder a square belongs to: its middle cell and its seed. */
export interface MassRef {
  x: number;
  y: number;
  seed: number;
  /** Its heart is gone: it stands without its living parts. */
  spent?: boolean;
}

/** Where the door, the way in and the home spot of a house fall in the world, worked out before it is built. */
export interface HouseGeometry {
  out: { x: number; y: number };
  in: { x: number; y: number };
  home: { x: number; y: number };
  /** Cells of the ground-floor room (inclusive). */
  interior: { x0: number; y0: number; x1: number; y1: number };
}

/** The door is always in the middle of the front wall (see the builder). */
export function houseGeometry(x: number, y: number, W: number, D: number, rot: number): HouseGeometry {
  const dc = Math.floor(W / 2);
  const at = (lx: number, ly: number): { x: number; y: number } => {
    const [rx, ry] = turnCell(lx, ly, W, D, rot);
    return { x: x + rx, y: y + ry };
  };
  const a = at(1, 1);
  const b = at(W - 2, D - 2);
  return { out: at(dc, -1), in: at(dc, 1), home: at(dc, Math.min(2, D - 2)), interior: { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) } };
}

/** Which quarter turn puts a house's front towards (tx, ty) from its middle. */
export function turnToward(cx: number, cy: number, tx: number, ty: number): number {
  const fx = tx - cx;
  const fy = ty - cy;
  // Front normals: rot0 (0,-1), rot1 (1,0), rot2 (0,1), rot3 (-1,0).
  return Math.abs(fx) > Math.abs(fy) ? (fx > 0 ? 1 : 3) : fy > 0 ? 2 : 0;
}
