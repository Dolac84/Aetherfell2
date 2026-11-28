import type { PopulationEntry } from './brains';
import type { RoleId } from './ids';
import type { TileKind } from '../tiles';
import type { StructureMaterials } from '../structures';


/**
 * How a site is laid out on the ground. A new kind of place can reuse any of these shapes with its
 * own numbers and tiles; only a genuinely new shape needs code (sim/world/chunkgen.ts).
 */
export type SiteLayoutDef =
  /**
   * Buildings in a ring around a square, doors facing in, paths from the square to each door. Each
   * building is one of `buildings` (structure recipes, content/structures.ts), picked by weight and
   * raised in the 3D layer; recipes with `dwelling: false` (barns, towers) get no villager. `ring` is how far from
   * the middle they stand (default [14, 22]; [0, 0] puts a lone building in the middle). `centre`
   * is a tile id set in the middle of the square (a well). `bend`: paths to the doors curve by up to this share of their length.
   */
  | { shape: 'village'; houses: [number, number]; square: number; buildings: Readonly<Record<string, number>>; path: TileKind; ground: TileKind; ring?: [number, number]; centre?: string; styles?: VillageStyle[]; bend?: number }
  /** Concentric crumbling walls (radii in metres) with gaps you can slip through. */
  | { shape: 'rings'; rings: number[]; wall: TileKind; gap: number; floor: TileKind; scatter: { tile: TileKind; chance: number } }
  /** A circle of standing pieces on cleared ground. */
  | { shape: 'circle'; ring: number; count: number; stone: TileKind; clear: number; floor: TileKind }
  /** A patch of one tile (a fire pit) inside a cleared space. */
  | { shape: 'clearing'; inner: number; innerTile: TileKind; clear: number; floor: TileKind }
  /** A walled city of 3D structures; see CityLayout. */
  | CityLayout;

/**
 * One way a village can be laid out; each village rolls one of its `styles` by weight. `pattern` places the
 * buildings: 'ring' round the square, 'scatter' anywhere within the outer ring radius, 'street' along one lane
 * with houses facing it from both sides, 'cross' along two lanes. Whatever a style leaves out (`houses`,
 * `ring`: inner and outer reach, `buildings`: the mix) comes from the layout itself. `curve` bows the lanes of
 * 'street' and 'cross' (0 straight, 0.4 a strong bend), so the houses follow a winding lane.
 */
export interface VillageStyle {
  weight: number;
  pattern: 'ring' | 'scatter' | 'street' | 'cross';
  houses?: [number, number];
  ring?: [number, number];
  buildings?: Readonly<Record<string, number>>;
  curve?: number;
}

/** Which side of a city: where a district lies, or which way a gate faces. */
export type CompassSide = 'n' | 'e' | 's' | 'w';

/**
 * A part of a city, picked by how far from the middle (0 = the centre, 1 = the wall; measured in
 * the city's own proportions) and, if given, which sides it lies on. Its blocks are filled with the
 * `lots` (small buildings, one per lot, picked by weight; `fill` is the chance a lot is built on)
 * and now and then, by `block`, one big building that takes a whole block. Ids are structures
 * (content/structures.ts).
 */
export interface DistrictDef {
  name: string;
  from: number;
  to: number;
  sides?: CompassSide[];
  lots: Readonly<Record<string, number>>;
  fill: number;
  block?: { chance: number; buildings: Readonly<Record<string, number>> };
  /** Its own look: these replace the recipe's materials for every building raised in it (a slot left out keeps the recipe's). */
  materials?: Partial<StructureMaterials>;
  /** Its own paving: tile ids for its side streets and the ground between buildings (default: the layout's `tiles`). */
  tiles?: { street?: string; ground?: string };
  /** What the signpost where a main street enters it reads (default: its name). */
  sign?: string;
}

/** A building set in the middle of a city, at an offset from its centre, its front towards the middle. */
export interface Landmark {
  structure: string;
  at: [number, number];
  /** Quarter turns to face; default: towards the city centre. */
  rot?: number;
}

/**
 * Streets: every `every` metres, `width` wide (odd); main streets from the gates are `main` wide. Side streets may sit up to
 * `jitter` metres off the even grid (uneven blocks) and wander up to `bend` metres either side as they run (crooked lanes).
 */
export interface StreetStyle {
  every: number;
  width: number;
  main: number;
  jitter?: number;
  bend?: number;
  /** Main streets wander this many metres either side between the plaza and the gates (straight across both). */
  mainBend?: number;
}

export interface CityLayout {
  shape: 'city';
  /** Half-width and half-depth of the walled area, [low, high] metres. */
  half: [number, number];
  /** Wall pieces by structure id: a straight run, a tower (corners and along the wall), a gate (middle of each side). */
  walls: { run: string; tower: string; gate: string; towerEvery: number; margin?: number };
  /** The heart: a paved plaza, the keep, landmarks around it. */
  centre: { plaza: number; keep: string; landmarks: Landmark[] };
  /** The default street pattern. */
  streets: StreetStyle;
  /** Street patterns to pick from by weight for each ward (the grid spacing and widths); left out = `streets` for all. */
  streetStyles?: (StreetStyle & { weight: number })[];
  districts: DistrictDef[];
  /** Tiles: main streets and plaza, side streets, ground between buildings. */
  tiles: { main: TileKind; street: TileKind; ground: TileKind };
  /** Most people who live in it. */
  residents: number;
  /**
   * A megacity: more wards (each a district with its own grid, plaza and landmarks) grown outwards from
   * the first one (the `centre` and `districts` above), joined by avenues. One wall rings them all
   * (`walls.margin` metres out), with a gate in line with each ward's main street; no ward has a wall of its own. Wards are placed one beside another, `gap` metres apart, anywhere within
   * `reach` metres of the middle, so every city comes out a different organic shape. A ward never
   * stands on water (see sim/world/city.ts).
   */
  sprawl?: { wards: [number, number]; half: [number, number]; gap: number; reach: number; kinds: WardDef[] };
}

/** A kind of ward in a megacity: how likely, whether its edges are rounded off, its plaza and landmarks (offsets from its middle), and its districts. */
export interface WardDef {
  name: string;
  weight: number;
  /** Rounded off to an oval instead of a square block. */
  round?: boolean;
  plaza: number;
  landmarks: Landmark[];
  districts: DistrictDef[];
  /** Its own street pattern (left out: one of the layout's `streetStyles`). */
  streets?: StreetStyle;
}

export interface SiteDef {
  /** Share of 256 m regions where this kind rolls a place (each kind rolls on its own, by its id). */
  chance: number;
  /** When two kinds both roll the same region, the higher priority wins (default 0). */
  priority?: number;
  /** Raw ground height the centre must lie between (exclusive). */
  ground: [number, number];
  /** Metres the place covers. */
  radius: number;
  /** Name pattern: {base} is a made-up place name ("Ashford"), {a} its first syllable ("Ash"). */
  name: string;
  layout: SiteLayoutDef;
  /** What villagers say about it in a rumour: {name} and {base} as above. */
  rumour: string;
  /** How being near it feels to the music (mood signal name → strength 0..1). */
  mood?: Record<string, number>;
  /** Population list placed the first time a player comes near. */
  population: PopulationEntry[];
  /** Most buildings with staff (content/structures.ts `staff`) that get people, nearest the middle first (default: all). */
  staffed?: number;
  /** One villager per house, with these roles in turn (villages only). */
  villagers?: RoleId[];
  /** Journal verb on discovery: "found the …". */
  verb: string;
  /** Roads, paths and trails: the best grade of way this place keeps (a key of `world.roads.grades`), and how many neighbours it tries to link to. Left out = nothing leads here. */
  way?: { grade: string; links: number };
  /**
   * What lies beneath, in a lattice realm (the underworld is laid 1:1 under the land): a great hall of half-size `hall`
   * under the place's middle (at most 7), and within `reach` metres of it the tunnels are `density` (0..1) likely to be open.
   * Scatter entries with `under` naming this site appear only in its hall. `cavern`: an open cave round it, its radius a share
   * of the place's own, clear height at the rim and the middle. `ruin`: the place's own buildings stand in it, this far fallen (0..1).
   */
  under?: { hall: number; reach: number; density: number; cavern?: { size: number; height: readonly [number, number] }; ruin?: number };
}
