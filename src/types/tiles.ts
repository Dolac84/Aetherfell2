export type { SurfaceLayer, SurfaceDef, BiomeWhen, BiomeDef, BiomeWeights, LandLayer, LandMask, CountryId, CountriesDef, WayGradeDef, DeckLook, ShoreRule, SurfaceRelief, WaterGenDef, WorldGenDef } from './worldgen';
import type { Location } from './world';
import type { ShownState } from './matter';
import type { YieldDef } from './defs/recipes';
/**
 * A tile kind is a small number (its `code` in content/tiles.ts) so chunks stay compact typed arrays.
 * Codes are stored in saves: never reuse one. New tiles need only a content entry.
 */
export type TileKind = number;

/**
 * Short names for the original tiles' codes, kept so existing content and tests read nicely.
 * Optional: new tiles do not need a line here (content refers to tiles by their string id).
 */
export const Tile = {
  Grass: 0,
  Brush: 1,
  Tree: 2,
  Water: 3,
  Sand: 4,
  Road: 5,
  StoneWall: 6,
  WoodWall: 7,
  Door: 8,
  WoodFloor: 9,
  Flagstone: 10,
  RuinWall: 11,
  Ash: 12,
  BurntTree: 13,
  Rock: 14,
  Bush: 15,
  StandingStone: 16,
  Snow: 17,
  Pine: 18,
  Ice: 19,
  Peat: 20,
} as const;

/** A procedural surface (texture) id: an entry in content/surfaces.ts. */
export type TextureId = string;

/** How the renderer should treat a tile. */
export type TileShape = 'floor' | 'block' | 'billboard' | 'door';

/** Form id (content/forms.ts) a billboard tile is grown from; render falls back to a prop picture of that name, then a placeholder. */
export type BillboardSprite = string;

export type RGB = readonly [number, number, number];

export interface TileInfo {
  /** Stable string id (content key), e.g. 'peat'. */
  readonly id: string;
  /** Stable number stored in chunks and saves. */
  readonly code: TileKind;
  readonly name: string;
  readonly shape: TileShape;
  /** Blocks movement (doors are handled by openness). */
  readonly solid: boolean;
  /** 0 = never burns, 1 = catches instantly. */
  readonly flammability: number;
  /** Ticks of burning before it is consumed. */
  readonly fuel: number;
  /** What the tile becomes when it burns out. */
  readonly burnsInto: TileKind;
  readonly floor: TextureId;
  readonly wall: TextureId;
  /** Physical material: resistances and footstep sounds. */
  readonly material: string;
  readonly sprite: BillboardSprite | null;
  readonly liquid: boolean;
  /** Surface rests at sea level when the ground is below it (water, ice). */
  readonly level: boolean;
  /** How tall a solid thing stands above the ground (walls, doors, trees, rocks); you can pass over it. 0 for open ground. */
  readonly height: number;
  /** Chill turns it into this (water freezes to ice). */
  readonly freezesInto?: TileKind;
  /** Heat, or time, turns it back into this (ice melts to water). */
  readonly meltsInto?: TileKind;
  /** How much of their speed sliding things keep each second (ice ≈ 0.6; default 0.02). */
  readonly slide?: number;
  /** Colour seen from far away, for a tile with no picture (a picture's own average is used). Default: its floor surface's average. */
  readonly far?: RGB;
  /** 0..1: how much leafy canopy it makes when seen from far away (trees 1). */
  readonly crown?: number;
  /** Colour of the leaves it sheds (0xRRGGBB): drifting down in the wind, showered off when struck (render/vfx/leafFall.ts). None: sheds none. */
  readonly leaf?: number;
  /** Its roots run this far out over the ground round it, m (at most 3; shown as far as that ground lets them, SurfaceDef.relief). */
  readonly roots?: number;
  /** 0..1: how much living green it is (trees, bushes, ferns): wind rustles it and the music hears woodland. */
  readonly leafy?: number;
  /** Share of its height its top bends in a full wind (content/sway.ts); trees a little, ferns and reeds a lot. None: stands still. */
  readonly sway?: number;
  /** Kind of grass standing on it as single blades (content/tallGrass.ts). */
  readonly blades?: string;
  /** Ground that blood feeds where no sun comes: what this becomes where something dies on it (sim/ecology/rot.ts). */
  readonly feeds?: TileKind;
  /** Damage it takes before it breaks when struck (after the material's resistance). None = it cannot be broken by blows. */
  readonly durability?: number;
  /** What it becomes when it breaks (a door becomes a plank floor). */
  readonly breaksInto?: TileKind;
  /** Locked shut: only the `key` item opens it (used up), turning it into tile `into`. */
  readonly lock?: { key: string; into: TileKind };
  /** A door tile's shut shape as it stands on the ground (content/shapeTable.ts). */
  readonly hung?: number;
  /** A door worked by what is linked to it (a lever, a plate: a `signal`), on the ground or in a cell. `stuck`: no hand moves it, and the words a hand meets ('' says nothing: a hidden door feels like the wall). */
  readonly linked?: { stuck?: string };
  /** Kept by folk of this role (a city gate and its guards): shut at night, it opens only for them, or for whoever asks one. */
  readonly watch?: string;
  /** Someone's name is cut on it: E reads it, or lays flowers there (sim/graves.ts). */
  readonly epitaph?: true;
  /** It turns into another tile by itself after a while (ash grows over, a burnt trunk falls). */
  readonly later?: TileLater<TileKind>;
  /** Water can be drawn from it (a well). */
  readonly draws?: boolean;
  /** 0..1: how hot it is to stand on (1 sets whoever stands there alight, as a burning floor does). */
  readonly hot?: number;
  /** What breaking it drops, over its material's yield. */
  readonly yield?: YieldDef;
  /** A crop: burnt in a place, its folk sow it back as this. */
  readonly sown?: TileKind;
  /** Made by hands (fields, walls, doors, floors): in a lived place it is that place's, so breaking or burning it there is a deed (sim/whose.ts). */
  readonly made?: boolean;
  /** No floor to it: whatever comes over it falls through into the realm beneath (sim/fallThrough.ts). `solid` with it only keeps walkers from choosing to go there. */
  readonly drops?: boolean;
  /** 0..1: how much glowing moss and fungus grows on it, floor and wall (content/glowMoss.ts); the rings of light from steps run through it. */
  readonly moss?: number;
}

/** "Becomes X after N minutes" (content/tiles.ts names the tile by id; the table holds its code). */
export interface TileLater<T> {
  into: T;
  /** Game minutes (real minutes) it takes, picked between the two for each tile. */
  minutes: readonly [number, number];
  /** Only while the ground is dry or wet; otherwise it waits and tries again later. */
  needs?: 'dry' | 'wet';
  /** Only while the air is warmer than `above`, or colder than `below` (warmth 0..1, the season in it); otherwise it waits. */
  air?: { above?: number; below?: number };
}

export const CHUNK_SIZE = 32;
export const CHUNK_AREA = CHUNK_SIZE * CHUNK_SIZE;

/** One 32×32 block of the world. Plain typed arrays so it saves and syncs cheaply. */
export interface Chunk {
  cx: number;
  cy: number;
  kind: Uint8Array;
  /** 0..255 local wetness (puddles, splashes). Global rain wetness is added on top. */
  wet: Uint8Array;
  /** 0 = not burning, otherwise remaining burn ticks (capped 255). */
  fire: Uint8Array;
  /** Remaining fuel (ticks) — refilled from TileInfo when generated. */
  fuel: Uint16Array;
  oil: Uint8Array;
  soot: Uint8Array;
  /** Ice in the ground (frozen wetness); it thaws back into wet. */
  frost: Uint8Array;
  blood: Uint8Array;
  /** Frozen blood; it thaws back into blood. */
  bloodIce: Uint8Array;
  bared: Uint8Array;
  /** Fallen snow lying on it; it melts into wet. */
  snow: Uint8Array;
  /** 0 = closed, 255 = fully open. */
  door: Uint8Array;
  /** Ground height at tile corners, (CHUNK_SIZE+1)² values. Tile (i,j) spans corners i..i+1, j..j+1. */
  height: Float32Array;
  /** Height of the water surface at each tile (0 = sea level). Only meaningful for water and for tiles that rest on it (ice); grown from the seed, never saved. */
  level: Float32Array;
  /** Changed since generation — only dirty chunks are saved. */
  dirty: boolean;
  /** Its only changes so far were films that dry (wet, blood): once they have, it is as the seed made it again. */
  filmOnly?: boolean;
  /** Bumped on every change so render caches know to rebuild. */
  version: number;
}

/** Makes the land's chunks away from the step (on other cores, jobs/groundMaker.ts), exactly as the seed lays them; without one the world makes them itself. */
export interface GroundMaker {
  /** Once a step, before anything is wanted: what is wanted no more is dropped. */
  turn(): void;
  /** Asks for a chunk (`far`: how near it is needed, m). */
  want(cx: number, cy: number, far: number): void;
  /** Hands a finished chunk over (once). */
  take(cx: number, cy: number): Chunk | undefined;
  /** Where a place is come at from the sea (`known`: its harbour may be laid out by now); undefined until that is worked out. */
  falls(place: Location, known: boolean): Location['falls'];
}

/** Plain snapshot of one tile, used in tileChanged events and network sync. */
export interface TileCellData {
  kind: TileKind;
  wet: number;
  fire: number;
  fuel: number;
  oil: number;
  soot: number;
  frost: number;
  blood: number;
  bloodIce: number;
  bared: number;
  snow: number;
  door: number;
}

/** Read access to the tile world. Generates chunks lazily (deterministic from the seed). */
export interface ReadonlyTiles {
  /** Whether the chunk holding (x, y) is made yet (reading any other way makes it). */
  loaded(x: number, y: number): boolean;
  kind(x: number, y: number): TileKind;
  info(x: number, y: number): TileInfo;
  wet(x: number, y: number): number;
  fire(x: number, y: number): number;
  oil(x: number, y: number): number;
  soot(x: number, y: number): number;
  frost(x: number, y: number): number;
  /** Any shown state of the tile by name (0..255). */
  shown(s: ShownState, x: number, y: number): number;
  /** How thick the season's own snow lies here were none of it cleared (0..255). */
  seasonLies(x: number, y: number): number;
  /** How thick the season's ice lies on this water now (0..255; 0 is open water, or none). */
  ice(x: number, y: number): number;
  /** How much faster water runs now than its lean alone gives it (meltwater in spring). */
  flood(): number;
  /** Is there a roof (cells of the 3D layer) over the ground here? */
  sheltered(x: number, y: number): boolean;
  /** Moves whenever the 3D layer does (roofs may have risen or gone). */
  roofs(): number;
  door(x: number, y: number): number;
  /** Ground height (bilinear over tile corners), ignoring structures. Works at any real position. */
  ground(x: number, y: number): number;
  /** Height you stand on at this point: ground, or structure top for walls. */
  surface(x: number, y: number): number;
  /** Height of the water surface here (0 = sea level; a river or lake higher up stands at its own level). */
  waterLevel(x: number, y: number): number;
  /** The land's biome here (content/biomes.ts), as the seed lays it. */
  biome(x: number, y: number): BiomeId;
  /** Warmth of the air 0..1 at the ground here (climate: latitude noise, colder up high). */
  heat(x: number, y: number): number;
  /** How deep below the land this is, 0..1 (0 at a way out, and everywhere on the surface). */
  depth(x: number, y: number): number;
  /** Blocks movement right now (closed doors are solid, open ones are not). */
  blocked(x: number, y: number): boolean;
  cell(x: number, y: number): TileCellData;
  chunk(cx: number, cy: number): Chunk;
  /** The chunk if it is in memory, without generating it. */
  peekChunk(cx: number, cy: number): Chunk | undefined;
  /** Every chunk in memory (changed chunks always stay in memory). */
  loadedChunks(): Iterable<Chunk>;
}

/** Write access — only handed to sim systems through SimContext. */
export interface TileAccess extends ReadonlyTiles {
  setKind(x: number, y: number, kind: TileKind): void;
  setWet(x: number, y: number, v: number): void;
  setFire(x: number, y: number, v: number): void;
  setFuel(x: number, y: number, v: number): void;
  fuel(x: number, y: number): number;
  setOil(x: number, y: number, v: number): void;
  setSoot(x: number, y: number, v: number): void;
  setFrost(x: number, y: number, v: number): void;
  setShown(s: ShownState, x: number, y: number, v: number): void;
  setDoor(x: number, y: number, v: number): void;
  setCell(x: number, y: number, cell: TileCellData): void;
}

/** A biome id: an entry in content/biomes.ts. */
export type BiomeId = string;

/** Pure, seed-derived description of the land at any point — used for distant terrain. */
export interface WorldSample {
  ground: number;
  biome: BiomeId;
  /** Warmth 0..1 here, height included (Terrain.heat). */
  heat: number;
  /** 0..1 how wooded the area is. */
  trees: number;
  /** 0..1 how close to a road centre. */
  road: number;
  /** Tile code of the building or wall standing here, seen from afar (its far colour and height); null for none. */
  built: TileKind | null;
  /** Ground a town lays here (street paving, a square, village paths) and the 0..1 share of the cell it covers. */
  floor?: TileKind;
  paved?: number;
  /** Height of river or lake water over this point, when there is some (the sea is where `ground` < 0). */
  water?: number;
  /** Metres `ground` was sunk here after the shore rule (a barrow's inside), so a shore levelled after it sinks as much. */
  sunk?: number;
}

/** Deterministic land sampler — what the renderer uses for anything beyond loaded tiles. */
export interface WorldSampler {
  sample(x: number, y: number, detail: number): WorldSample;
  /** Tile kinds of chunk (cx, cy) exactly as generated from the seed, before anything changed them. */
  naturalKinds(cx: number, cy: number): Uint8Array;
  /** Makes at most one costly cached piece of the land in the box that samples of this `detail` (cell metres) read
   * (city plans and routed ways close by, far lines of the ways further out); true when all is ready. Call it until
   * true, within a budget, before reading new ground. */
  prepare(x0: number, y0: number, x1: number, y1: number, detail: number): boolean;
  /** What the far ground is made from, so a background job (src/jobs) can make the same sampler on another core. */
  source?(): SamplerSource | undefined;
}

/** A sampler as plain data: the world's seed and which ground it is (`land` overworld, `lattice` the underworld). */
export interface SamplerSource {
  seed: number;
  ground: 'land' | 'lattice';
}

/** Packs integer tile/chunk coords into one safe number key. */
export function packKey(x: number, y: number): number {
  return (x + 1048576) * 2097152 + (y + 1048576);
}

export function unpackKey(k: number): { x: number; y: number } {
  const x = Math.floor(k / 2097152) - 1048576;
  const y = (k % 2097152) - 1048576;
  return { x, y };
}
