import type { RGB } from './tiles';
import type { AirDef } from './sky';
import type { GroundLook } from './ground';


/**
 * One layer of a procedural surface. Layers run in order on each texel, starting from the base
 * colour; amounts can be one number (all channels) or [r, g, b].
 */
export type SurfaceLayer = SurfaceLayerKind & {
  /** Quarter turns the layer is painted at, so one component can be reused crosswise (planks, ruts, waves). */
  readonly turn?: 0 | 1 | 2 | 3;
};
/** What one layer paints. */
export type SurfaceLayerKind =
  /** Soft multi-scale noise (the usual "grain" of ground). */
  | { kind: 'grain'; salt: number; amount: number | RGB }
  /** One scale of noise: `cells` blobs across the texture. */
  | { kind: 'noise'; salt: number; cells: number; amount: number | RGB }
  /** Random single texels (blades, pebbles, embers). */
  | { kind: 'speckle'; salt: number; chance: number; add: number | RGB }
  /** Wavy bands (water), or thin wavy lines when `line` is set (cracks in ice). */
  | { kind: 'waves'; freq: number; tilt?: number; warp?: { salt: number; cells: number; amount: number }; amount: number | RGB; line?: number }
  /** Straight lines every `period` texels along an axis; `add` tints, `set` paints over and stops. `stand`: cm they stand out (iron straps, shelves, seams). */
  | { kind: 'lines'; axis: 'x' | 'y'; period: number; at?: readonly number[]; add?: number | RGB; set?: RGB; stand?: number }
  /** Bricks or slabs: mortar lines stop the texel, each brick gets its own shade. `lap`: cm each course stands out over the next one down (roof tiles, slates, shingles). */
  | { kind: 'bricks'; w: number; h: number; mortar: RGB; salt: number; vary: number; lap?: number }
  /** Boards (planks, doors): seams stop the texel; horizontal boards may have staggered end joints. `lap`: cm each stands out over the next one down (weatherboard, a hull). */
  | { kind: 'boards'; dir: 'vertical' | 'horizontal'; size: number; seam: RGB; joint?: { every: number; stagger: number }; lap?: number }
  /** A timber frame standing `stand` cm out in two metre panels, beams `beam` texels wide, `brace` of the panels with a slanting one; the layers after it fill the panels. */
  | { kind: 'frame'; colour: RGB; beam: number; brace: number; stand: number; salt: number }
  /** Wood grain rings running along vertical boards of width `board`. */
  | { kind: 'rings'; board: number; salt: number; freq: number; warp: { salt: number; cells: number; amount: number }; amount: number | RGB }
  /** Patches where noise is above `above` get another colour (moss, pools); `keep` carries over that much of the shading so far; `rise`: cm they stand (relief.fleck when unset).
   *  `cells` (here and in noise) is 4, 8 or 16 per tile: bigger blobs repeat every tile and read as stripes. */
  | { kind: 'patches'; salt: number; cells: number; above: number; colour: RGB; keep?: number | RGB; rise?: number };

/**
 * A procedural surface: a base colour and layers (the components any surface can reuse), laid out over the world: on the ground by
 * render/gpu/gpuGround.ts, on walls, floors and every other 3D cell by render/gpu/gpuSheets.ts (whose courses, boards and beams are 2, 4, 8, 16 or 32
 * texels wide, so any run of them fits beside any other). Broken pieces and far averages come from a small picture painted once. Every stone, board and patch drifts in colour on its own by up to `drift` (hue in degrees,
 * sat and light as fractions; content/surfaces.ts SURFACE_DRIFT when unset), so like walls vary but stay one kind.
 */
export interface SurfaceDef {
  readonly base: RGB;
  readonly layers: readonly SurfaceLayer[];
  readonly drift?: { readonly hue?: number; readonly sat?: number; readonly light?: number };
  /** Each placed cell turns and mirrors the whole picture at random (for looks with no direction: grass, rock, sand). */
  readonly spin?: boolean;
  /** Feet leave prints in it (render/vfx/tracks.ts): how deep 0..1, how much darker the print's floor 0..1; `wet`: only where the ground is wet (mud). */
  readonly print?: { readonly dent: number; readonly dark: number; readonly wet?: boolean };
  /** How much it mirrors its surroundings, 0..1 (ice, polished stone, metal); reflections read it. */
  readonly shine?: number;
  /** How much a wet, oily or frosted film soaks into it instead of lying on top, 0..1 (dirt, grass, thatch high; stone,
   * metal, ice low; content/surfaces.ts SURFACE_SOAK when unset). A soaked film darkens it but hardly mirrors anything. */
  readonly soak?: number;
  /** Share of the season's snow that stays on it (default 1): trodden ways, warm paving and ice keep less. */
  readonly holds?: number;
  /** How its colour turns through the year (content/year.ts TURNS). */
  readonly turn?: string;
  /** How it stands up and sinks seen close, in cm (content/surfaces.ts SURFACE_RELIEF for what it leaves out). */
  readonly relief?: Partial<SurfaceRelief>;
  /** How it varies over the land where it is walked on (content/groundLooks.ts; from its own colours when unset). */
  readonly ground?: GroundLook;
  /** 0..1: bands of blades laid over by the wind roll across it (grass, brush, sedge; content/sway.ts). */
  readonly wave?: number;
}

/** A ground's bumps (render/gpu/gpuGround.ts), laid from its own layers: `rough` cm between the grain's lows and highs; `seam` cm its mortar,
 * joints and lines lie under it; `fleck` cm light specks and patches stand over it and dark ones sink; `round` cm a laid stone's middle
 * stands over its edges; `stones` 0..1 how many loose stones lie in it; `roots` 0..1 how much of a tree's roots shows through it. */
export interface SurfaceRelief {
  readonly rough: number;
  readonly seam: number;
  readonly fleck: number;
  readonly round: number;
  readonly stones: number;
  readonly roots: number;
}

/** When a biome applies: first matching biome (in registry order) wins. Bounds are exclusive. */
export interface BiomeWhen {
  /** Ground height above this (m). */
  readonly above?: number;
  /** Ground height below this (m). */
  readonly below?: number;
  /** Moisture (0..1) above this. */
  readonly wetter?: number;
  /** Moisture (0..1) below this. */
  readonly drier?: number;
  /** Warmth (0..1, `world.heat`, height included) above this. */
  readonly warmer?: number;
  /** Warmth (0..1, `world.heat`, height included) below this. */
  readonly colder?: number;
  /** Only well inside this country (content/countries.ts). */
  readonly country?: CountryId;
}

/** A kind of landscape: when it appears, what ground it is made of, what grows there, how it looks from afar. */
/** How much a thing favours each biome: its weight there, or `elsewhere` (default 1) in a biome left out; 0 keeps it out. */
export interface BiomeWeights {
  readonly weights: Readonly<Record<string, number>>;
  readonly elsewhere?: number;
}

export interface BiomeDef {
  readonly name: string;
  /** Motes floating in the air of this landscape (pollen, dust, ash). */
  readonly air?: AirDef;
  readonly when: BiomeWhen;
  /** Tile id of its plain ground. */
  readonly ground: string;
  /** Roads may cross it (default true). */
  readonly roads?: boolean;
  /**
   * Tree tile id and base share of tiles that are trees (scaled up and down by woodland patches).
   * `mix` swaps in other trees for a share of them (birches among the oaks).
   */
  readonly trees?: { readonly tile: string; readonly density: number; readonly mix?: readonly { readonly tile: string; readonly share: number }[] };
  /** Large blobs of another tile, from a noise field (peat in a marsh). Checked before scatter. */
  readonly patches?: readonly { readonly tile: string; readonly salt: number; readonly scale: number; readonly above: number }[];
  /** Single scattered tiles (bushes, boulders): share of tiles for each, checked in order. */
  readonly scatter?: readonly { readonly tile: string; readonly chance: number }[];
  /** Colour of its plain ground from far away (default: the ground tile's far colour). */
  readonly far?: RGB;
  /** Colour on the map (default: far colour). */
  readonly map?: RGB;
  /** Treetop height (decimetres) of fully wooded land seen from afar (default 60). */
  readonly canopy?: number;
  /** Steep slopes show bare rock from afar (default true). */
  readonly bareSlopes?: boolean;
  /** Share of the realm's ground fog that lies here (default 1): thick over fen, thin over dry grass. */
  readonly surfaceFog?: number;
  /** How being out in it feels to the music (mood signal name → 0..1), as a place's `mood`. */
  readonly mood?: Readonly<Record<string, number>>;
}

/** One layer of the land's shape: noise scaled to metres, added to the height. */
export interface LandLayer {
  readonly noise: 'fbm' | 'ridge';
  readonly salt: number;
  /** Size of features in metres. */
  readonly scale: number;
  /** Most octaves used (fewer for far, coarse samples). */
  readonly octaves: number;
  /** Subtracted from the 0..1 noise before scaling (0.5 centres it). */
  readonly centre: number;
  readonly amount: number;
  /** Only in close-up samples (needs at least this many octaves of detail). */
  readonly nearOnly?: number;
  /** Fades the layer in where a field is between `from` and `to` (from > to fades it out instead); several masks multiply. */
  readonly mask?: LandMask | readonly LandMask[];
  /** Quantises the noise into `count` flat levels, each rising to the next over the top `rise` share of its band (tablelands, escarpments). */
  readonly steps?: { readonly count: number; readonly rise: number };
  /** In place of adding: draws the height so far toward `to`, keeping `keep` of how far it was from it (a plain where hills were). */
  readonly level?: { readonly to: number; readonly keep: number };
}

/** A country id: an entry in content/countries.ts. */
export type CountryId = string;

/** How the world is cut into countries: a grid of cells with wandering borders, the one round the start always plain land. */
export interface CountriesDef {
  /** Metres across a cell, and how far (as a share of it) its middle strays from the grid. */
  readonly cell: number;
  readonly stray: number;
  /** The borders' own wander: metres, over this many metres. */
  readonly warp: { readonly by: number; readonly scale: number; readonly salt: number };
  /** Metres from a border over which a country comes in, and the share of it at which its own land begins. */
  readonly fade: number;
  readonly edge: number;
  /** Share of the cells past the first ring that are plain land. */
  readonly plain: number;
  /** How much less the warmth of the land wanders inside a country (0..1): its cold or its heat is met wherever you stand in it. */
  readonly steady: number;
  readonly salt: number;
}

/**
 * What a land layer's mask reads: its own noise field, or a field of the world (`moisture`, `heat` at sea level, or
 * `land`: the height the layers before this one add up to), so a biome's own shape grows only where its biome does.
 */
export type LandMask =
  | { readonly salt: number; readonly scale: number; readonly octaves: number; readonly from: number; readonly to: number }
  | { readonly field: 'moisture' | 'heat' | 'land'; readonly from: number; readonly to: number }
  /** How far inside that country (0 at its border .. 1). */
  | { readonly field: 'country'; readonly of: CountryId; readonly from: number; readonly to: number };

/** A kind of way across the land: how wide, what it is laid with, how much it wanders, and how it ranks against others. */
export interface WayGradeDef {
  /** Higher ranks win where ways overlap; a link takes the lower rank of its two ends. */
  readonly rank: number;
  readonly tile: string;
  /** Width in metres. */
  readonly width: number;
  /** Sideways wander as a share of the link's length (0 = straight). */
  readonly wander: number;
  /** The kinds of bridge that carry the way over water, one picked per crossing from the seed (sim/world/crossings.ts); without them the way cannot cross. */
  readonly bridge?: readonly DeckLook[];
}

/** What a deck over water (a bridge or a pier) is made of: tile ids for the planking, the rail along its sides and the posts under it. */
export interface DeckLook {
  readonly deck: string;
  readonly rail: string;
  readonly post: string;
  /** Shape along each side (default 'rail'; 'parapet' is a low wall). */
  readonly edge?: string;
  /** Shape standing on the side line over each pier (default: the edge shape). */
  readonly newel?: string;
  /** Shape of the piers down to the bed (default 'column'). */
  readonly pier?: string;
  /** Metres between piers, spread evenly over the span (default 3). */
  readonly every?: number;
  /** Piers the whole width, round arches between them, the deck one solid course of stone. */
  readonly arches?: boolean;
  /** Metres to raise the deck over the lowest that clears the water, when the banks allow (arches want room). */
  readonly lift?: number;
  /** Metres wider than the way. */
  readonly wider?: number;
}

/** A rule for the tile at the water's edge: within `within` metres of the waterline, `chance` of the time, the ground is `tile`. */
export interface ShoreRule {
  readonly within: number;
  readonly tile: string;
  readonly chance: number;
}

/**
 * Rivers and lakes (sim/world/water.ts). A river runs along a contour of a smooth noise field, so it is one long unbroken
 * line; its surface is the smoothed land at its middle, so it flows across slopes without a step. A lake sits in a basin
 * (its surface just under the lowest rim). Water carves its bed and lifts a small bank, and shores are tiles by rule.
 */
export interface WaterGenDef {
  /** The coarsest far ground cell (m) that still shows rivers and lakes (widened to show); coarser ground is dry. */
  readonly farthest: number;
  /** River courses (sim/world/rivers.ts): one spring at most per `cell`, traced downhill. */
  readonly rivers: {
    readonly salt: number;
    /** Octaves of the land a course finds its way by (finer ridges it cuts through; the surface stays under the real land). */
    readonly octaves: number;
    /** Source cell size (m); its spring is the highest of `tries` seeded spots, needing at least `source` m of height. */
    readonly cell: number;
    readonly tries: number;
    readonly source: number;
    /** Share of cells with a spring (in damp land; dry land has about a third as many). */
    readonly chance: number;
    /** Longest course (m); also how far round a spot courses are traced. */
    readonly reach: number;
    /** Metres between network nodes; `jitter` = share of seeded wander in which neighbour is steepest. */
    readonly step: number;
    readonly jitter: number;
    /** Drawn surfaces are the mean over the `ease` m below, so drops become even slopes; never under `mouth` m (sea level). */
    readonly ease: number;
    readonly mouth: number;
    /** From a hollow a river spills over the lowest saddle `escape` m away (nearest, farthest); one over `climb` m fills a pool first. */
    readonly climb: number;
    readonly escape: readonly [number, number];
    /** Deepest a river fills a hollow (m over its surface) to run on over the lowest saddle. */
    readonly fill: number;
    /** The surface lies this far under the land it runs over. */
    readonly below: number;
    /** Where a river cuts below the land, its banks widen by `gorge` m per metre cut (from `lip` up), at most 4x `bank`. */
    readonly lip: number;
    readonly gorge: number;
    /** Narrowest and widest river (m). Half width = size x (spring + grow x sqrt(km run)) x a slow wobble (`wobble` m). */
    readonly width: readonly [number, number];
    readonly size: readonly [number, number];
    readonly spring: number;
    readonly grow: number;
    readonly wobble: number;
    readonly depth: number;
    readonly bank: number;
    /** Radius range (m) of the pool a river fills where it can run no further. */
    readonly pool: readonly [number, number];
    /** Moisture band over which springs grow common. */
    readonly wet: { readonly from: number; readonly to: number };
    /** Forks: after `after` m, `chance` a node (`deltaChance` on land under `delta` m) to its second-best way, arm `share` of the size, at most `most`. */
    readonly branch: {
      readonly after: number; readonly chance: number; readonly delta: number; readonly deltaChance: number;
      readonly share: number; readonly most: number;
    };
  };
  readonly lakes: {
    readonly salt: number;
    readonly cell: number;
    readonly chance: number;
    readonly radius: readonly [number, number];
    readonly depth: readonly [number, number];
    readonly bank: number;
    readonly lowest: number;
    readonly highest: number;
    /** Largest drop between the lowest and highest rim for the basin to hold a lake. */
    readonly rimDrop: number;
    readonly wetter: number;
  };
  /** A river through a place: its surface `sink` m under the levelled ground, banks `bank` m wide, streets crossing on `bridge` decks. */
  readonly town: { readonly sink: number; readonly bank: number; readonly bridge: readonly DeckLook[] };
  /** First rule that fits a tile beside water wins. */
  readonly shore: readonly ShoreRule[];
  /** Where a bank sits above the waterline (metres) and the longest bridge. */
  readonly lip: number;
  readonly span: number;
  /** Ground at a bridge's ends lies level with its ramp's foot under the ramp, `flat` m out and a metre past each side, easing back over `blend` m. */
  readonly approach: { readonly flat: number; readonly blend: number };
  /** Ports: places of these kinds with water within `reach` metres of their edge get a quay and piers. */
  readonly harbour: {
    readonly sites: readonly string[];
    readonly reach: number;
    readonly pier: DeckLook & { readonly length: readonly [number, number]; readonly width: number };
    readonly quay: string;
    readonly piers: readonly [number, number];
    /** Water dug out round its piers and on along a channel until the bed itself lies this far below the water: `depth` m, `width` m wide, at most `far` m out. */
    readonly channel: { readonly depth: number; readonly width: number; readonly far: number };
    /** Its own people's boats, tied up along the outer piers: by kind of place, each berth taken this often and by these kinds (shares), as far as the water there is deep enough. */
    readonly boats: { readonly taken: number; readonly kinds: Readonly<Record<string, readonly (readonly [thing: string, share: number])[]>> };
  };
}

/** World-wide generation choices: the land's shape, moisture, woodland patches, roads, far-away colours. */
export interface WorldGenDef {
  readonly countries: CountriesDef;
  readonly land: readonly LandLayer[];
  readonly moisture: { readonly salt: number; readonly scale: number; readonly octaves: number };
  /** Warmth 0..1: a slow noise field stretched by `contrast` round `mid`, colder by `lapse` per metre of height (biomes' `warmer`/`colder`). */
  readonly heat: { readonly salt: number; readonly scale: number; readonly octaves: number; readonly contrast: number; readonly mid: number; readonly lapse: number };
  readonly woods: { readonly salt: number; readonly scale: number; readonly from: number; readonly to: number; readonly min: number; readonly gain: number };
  /**
   * Roads, paths and trails join the places of the world (see sim/world/roads.ts). Each place says which grade it keeps
   * (`SiteDef.way`); a link between two places is as good as the lesser of their grades.
   * `above` is how strong the road signal must be to show from afar; `reach` the longest link (metres);
   * `lowest`/`highest` the ground a way may climb to; `wet` the share of a way that may lie under water before it is dropped.
   * `farthest`: the coarsest far ground cell (m) that reads ways from the fine near index; coarser cells up to `sight`
   * read the same routed ways gathered per region (sim/world/farWays.ts), so far and near roads always match.
   */
  readonly roads: { readonly above: number; readonly reach: number; readonly farthest: number; readonly sight: number; readonly lowest: number; readonly highest: number; readonly wet: number; readonly grades: Readonly<Record<string, WayGradeDef>> };
  /** Towns and cities seen from afar (sim/world/farPlaces.ts): far cells coarser than 16 m and up to `sight` m read each
   * place's plan baked into `cell` m squares; the ground it lays (streets, squares, paths) is read `paint` times along
   * each side of a square, so far streets show as lines of paving, not grass. Far buildings are drawn as their own
   * shapes (render/gpu/gpuFarBuildings.ts) out to `reach` m. */
  readonly places: { readonly sight: number; readonly cell: number; readonly paint: number; readonly reach: number; readonly wonders: number };
  /** Distant land: steep slopes turn to rock, high ground to snow, roads show as a track. */
  readonly far: { readonly rock: RGB; readonly steep: number; readonly snow: RGB; readonly road: RGB };
  /** Rivers, lakes, shores, bridges and harbours. */
  readonly water: WaterGenDef;
}
