import type { PopulationEntry } from './brains';
import type { RoleId, ThingId } from './ids';
import type { TileKind } from '../tiles';
import type { StructureMaterials } from '../structures';
import type { BiomeWeights, DeckLook } from '../worldgen';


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
   * `raises`: buildings it has whatever its style, over and above its `houses`, wherever they still fit.
   */
  | { shape: 'village'; houses: [number, number]; square: number; buildings: Readonly<Record<string, number>>; path: TileKind; ground: TileKind; ring?: [number, number]; centre?: string; styles?: VillageStyle[]; raises?: readonly string[]; bend?: number; fields?: VillageFields }
  /** Concentric crumbling walls (radii in metres) with gaps you can slip through. */
  | { shape: 'rings'; rings: number[]; wall: TileKind; gap: number; floor: TileKind; scatter: { tile: TileKind; chance: number } }
  /** A circle of standing pieces on cleared ground. */
  | { shape: 'circle'; ring: number; count: number; stone: TileKind; clear: number; floor: TileKind }
  /** A patch of one tile (a fire pit) inside a cleared space. */
  | { shape: 'clearing'; inner: number; innerTile: TileKind; clear: number; floor: TileKind; strew?: { tile: TileKind; chance: number } }
  /**
   * One vast thing (a structure of form 'mass', content/wonders.ts) at the middle, raised in 16 m squares: `floor` lies under
   * it out to `clear` m (left out of the rest: the land's own ground), and ways end at its `feet` (metres from the middle).
   */
  | { shape: 'mass'; structure: string; clear: number; floor: TileKind; strew?: { tile: TileKind; chance: number }; feet: readonly (readonly [number, number])[] }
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
 * the city's own line) and, if given, which sides it lies on. Along its streets stand `lots` (small
 * buildings picked by weight; `fill` is the chance a spot is built on, the rest are gardens and yards)
 * and now and then, by `block` (a chance per spot), one big building. Ids are structures (content/structures.ts).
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
  /** How it meets a river running through it (default: the town's bridges, plain banks). */
  river?: DistrictRiver;
  /** How well off it is, 0 the poorest .. 1 the richest (default 0.5): which grounds (parks, closes, commons) suit it. */
  wealth?: number;
}

/** A district's river: its bridges, its banks. Tile ids. */
export interface DistrictRiver {
  /** Bridge kinds its streets cross on (default: content/world.ts `water.town.bridge`); empty: none, streets end at the water. */
  bridges?: readonly DeckLook[];
  /** Share of its crossings left without a bridge. */
  ford?: number;
  /** Ground on its banks within `within` m of the water (mud, gravel). */
  bank?: { tile: string; within: number };
  /** A retaining wall: the bank filled with `block` up to the street, a low wall (`edge` shape, default 'parapet') along the water. */
  wall?: { block: string; edge?: string };
}

/**
 * Open ground a city lays out among its houses, suited to how well off the district round it is: a park, a common, an
 * orchard, a cathedral's close, a castle's grounds (sim/world/cityGrounds.ts). A new kind is a new row of data.
 */
export interface GroundDef {
  name: string;
  weight: number;
  /** The district wealth (0 poor .. 1 rich) it suits. */
  wealth: readonly [number, number];
  /** Metres across, [low, high]. */
  size: readonly [number, number];
  /** At most this many in one city (default: any number). */
  most?: number;
  /** A building raised in its middle, its front toward the city's heart (left out: open ground); its companions come with it. */
  structure?: string;
  /** Laid before the other kinds (a city's great landmarks), so they get room before parks and yards fill it. */
  first?: boolean;
  /** Tile ids: its ground; a rim round it, open where paths and streets cross; paths crossing its middle; a tile at the very middle. */
  tiles: { ground: string; rim?: string; path?: string; middle?: string };
  /** Tiles strewn over its open ground, each on that share of the cells (trees, flowers, woodpiles). */
  strew?: readonly { tile: string; share: number }[];
  /** How many folk it draws to gather there, like a plaza of that width (left out: none). */
  gather?: number;
  /** What the sign where its north path meets its edge reads. */
  sign?: string;
}

/** A building set in the middle of a city, at an offset from its centre, its front towards the middle. */
export interface Landmark {
  structure: string;
  at: [number, number];
  /** Quarter turns to face; default: towards the city centre. */
  rot?: number;
  /** The city always has it: with no room at its spot it stands elsewhere round the plaza, or by a quarter's. */
  must?: true;
}

/**
 * The streets of a city (or of one of its quarters): side streets run outwards between two ring streets about every
 * `every` metres along the ring, `width` wide (odd), set off their even spacing by up to `jitter` metres and bowing up to
 * `bend` metres either side as they run. Main streets (`main` wide, odd) run from the plaza out to the gates, bowing up to
 * `mainBend` metres.
 */
export interface StreetStyle {
  every: number;
  width: number;
  main: number;
  jitter?: number;
  bend?: number;
  mainBend?: number;
}

/**
 * A walled city, grown like a real one: a wall on a winding line round it (towers along it, gates where the main streets
 * leave), main streets bowing from the plaza to the gates, ring streets every `rings` metres that follow the wall's line,
 * and side streets between them. Buildings stand along every street, fronts to it, gardens and yards behind
 * (sim/world/city.ts). Districts are measured from the plaza (0) to the wall (1), or to the heart's edge when there are quarters.
 */
export interface CityLayout {
  shape: 'city';
  /** Mean radius of the walled ground, [low, high] metres. */
  size: [number, number];
  /** How far the wall's line swings in and out, as a share of the radius (0 = a circle). */
  wobble: number;
  /** How many gates (and main streets), [low, high]. */
  gates: [number, number];
  /** Wall pieces by structure id: a straight run, a tower (at every bend, about every `towerEvery` m, and beside each gate), a gate. */
  walls: { run: string; stair: string; tower: string; gate: string; towerEvery: number };
  /** The heart: a paved plaza, its centrepiece (one recipe picked by weight per city: keep, cathedral, palace…), landmarks around it. */
  centre: { plaza: number; heart: Readonly<Record<string, number>>; landmarks: Landmark[] };
  /**
   * Ground climbing in terraces toward the middle: `levels` (rolled per city; 0 = flat) of `step` m each, out to `reach` (a
   * share of the radius, kept clear of the wall), each edge a `ramp` m slope you can walk, the rings bent by `wobble`.
   */
  terrace?: { levels: readonly [number, number]; step: number; reach: number; ramp: number; wobble: number };
  /** The default street pattern. */
  streets: StreetStyle;
  /** Metres between ring streets. */
  rings: number;
  /** Street patterns to pick from by weight for each quarter (or the whole city); left out = `streets`. */
  streetStyles?: (StreetStyle & { weight: number })[];
  districts: DistrictDef[];
  /** Tiles: main streets and plazas, side streets, ground between buildings. */
  tiles: { main: TileKind; street: TileKind; ground: TileKind };
  /** Most people who live in it. */
  residents: number;
  /** Open grounds laid among its houses: `count` of them ([low, high], rolled per city), each a kind from `kinds` that suits the district where it falls. */
  grounds?: { count: readonly [number, number]; kinds: readonly GroundDef[] };
  /**
   * A megacity: the old city is only its `heart` (that many metres round the plaza, where `districts` lie); the rest is split
   * into quarters about `spacing` metres apart, each of a kind picked by weight, with its own plaza, landmarks, districts and
   * streets. Quarters meet on winding lines (whichever middle is nearest); no wall stands between them.
   */
  quarters?: { heart: number; spacing: number; kinds: WardDef[] };
}

/** A kind of quarter in a megacity: how likely, its plaza and landmarks (offsets from its middle), and its districts (0 its middle .. 1 its edge). */
export interface WardDef {
  name: string;
  weight: number;
  plaza: number;
  landmarks: Landmark[];
  districts: DistrictDef[];
  /** Its own street pattern (left out: one of the layout's `streetStyles`). */
  streets?: StreetStyle;
}

/**
 * A way of making up names from parts: each `{part}` in a pattern is filled with one word of that part's list.
 * New name styles (another tongue, a guild's bynames) are only data: add a style and point a site at it.
 */
export interface NameStyle {
  parts: Readonly<Record<string, readonly string[]>>;
  patterns: readonly string[];
}

export interface SiteDef {
  /** Share of 256 m regions where this kind rolls a place (each kind rolls on its own, by its id). */
  chance: number;
  /**
   * A place so rare that `chance` is no use (leave that 0): one to every square of `every` × `every` regions, never within
   * `clear` m of where the world begins. Sites with the same `of` share the squares, turn about; everything else gives way.
   */
  rare?: { of: string; every: number; clear: number };
  /** When two kinds both roll the same region, the higher priority wins (default 0). */
  priority?: number;
  /** Raw ground height the centre must lie between (exclusive). */
  ground: [number, number];
  /** A place of the coast: it takes a region nothing else holds, on a shore, the sea lying between these many metres from its middle. */
  shore?: readonly [number, number];
  /**
   * How much likelier (or rarer) this kind is in each biome at its centre: `chance` is scaled by the biome's weight,
   * or by `elsewhere` (default 1) in a biome left out, so 0 keeps it out of a biome.
   */
  biomes?: BiomeWeights;
  /** Metres the place covers. */
  radius: number;
  /** Name patterns, one picked per place: {base} is a made-up place name ("Ashford") of name style 'place', {a} etc. its parts. */
  name: readonly string[];
  /** The name style its villagers are named by (default 'folk'). */
  folk?: string;
  layout: SiteLayoutDef;
  /**
   * How much of the land's own rise and fall the place keeps instead of lying dead flat: a share rolled from `keep`, at most
   * `most` m up or down, in full out to `reach[0]` of its radius and gone by `reach[1]` (a city's wall stays level).
   */
  relief?: { keep: readonly [number, number]; most: number; reach: readonly [number, number] };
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
   * `folk`: those who live in the fallen houses, `share` of them lived in, by `roles` in turn, each with a `hearth` at the door.
   */
  under?: { hall: number; reach: number; density: number; cavern?: { size: number; height: readonly [number, number] }; ruin?: number; folk?: { roles: RoleId[]; /** Floor (m²) of a fallen house each household takes: a big hall is shared by several. */ room: number; /** The common store they share: one by the first door of each stretch `apart` metres wide. */ store?: { thing: ThingId; apart: number }; share: number; hearth?: ThingId; beds?: { crop: string; reach: number; count: number } } };
}

/** A village's worked fields: `count` plots ([low, high]) of `size` metres ([short, long] side), `ring` metres out from the middle, rows of `crop` with `between` (a furrow to walk) between them. */
export interface VillageFields {
  count: readonly [number, number];
  ring: readonly [number, number];
  size: readonly [number, number];
  crop: string;
  between: string;
}
