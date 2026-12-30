import type { RGB, TileInfo, TileKind, TileLater, TileShape, TextureId, YieldDef } from '../types';
import { TILE_LEDGER } from './tileCodes';
import { UNDER_TILES } from './tilesUnder';
import { WONDER_TILES } from './tilesWonders';
import { shapeId } from './shapes';
import { FAR_TILES } from './tilesFar';
import { PLANT_TILES } from './tilesPlants';

/** One tile as written in content: other tiles are named by string id. */
export interface TileEntry {
  name: string;
  /** Surface (content/surfaces.ts) of its top. */
  floor: TextureId;
  material: string;
  shape?: TileShape;
  solid?: boolean;
  flammability?: number;
  fuel?: number;
  /** Tile id it becomes when it burns out (default ash). */
  burnsInto?: string;
  /** Surface of its sides when raised (walls, doors). */
  wall?: TextureId;
  sprite?: string | null;
  liquid?: boolean;
  level?: boolean;
  height?: number;
  freezesInto?: string;
  meltsInto?: string;
  slide?: number;
  /** Water can be drawn from it. */
  draws?: boolean;
  far?: RGB;
  crown?: number;
  leaf?: number;
  roots?: number;
  leafy?: number;
  sway?: number;
  /** Damage it takes from blows before it breaks (none = blows cannot break it). */
  durability?: number;
  /** Locked shut: only the `key` item opens it (used up), and it becomes tile `into`. */
  lock?: { key: string; into: string };
  /** The door shape (shapeTable.ts) that hangs in it on the ground (default `doorPair`). */
  hung?: string;
  linked?: { stuck?: string };
  watch?: string;
  epitaph?: true;
  /** Tile id it becomes when it breaks. */
  breaksInto?: string;
  /** It turns into another tile (by id) by itself after some minutes. */
  later?: TileLater<string>;
  /** Where something bleeds to death on it out of the sun, it becomes this (by id). */
  feeds?: string;
  /** 0..1: how hot it is to stand on (1 burns, rules.touch). */
  hot?: number;
  /** What breaking it drops, over its material's own yield. */
  yield?: YieldDef;
  /** A crop: burnt in a place, its folk sow it back as this (from the store; content/rules after.mend). */
  sown?: string;
  /** Made by hands: in a lived place it is the place's (sim/whose.ts). */
  made?: boolean;
  drops?: boolean;
  moss?: number;
  /** Kind of grass standing on it as single blades (content/tallGrass.ts). */
  blades?: string;
}

/**
 * Ground and structure kinds. A new kind of ground is one entry here (plus a surface in
 * content/surfaces.ts if it needs its own look). Fire numbers live here because a tree and a bush of
 * the same wood burn differently.
 */
const BASE: Record<string, TileEntry> = {
  grass: { durability: 18, breaksInto: 'grass', yield: { loot: 'yield.earth', tool: 'dig', skill: 'labour', without: 0 }, name: 'grass', floor: 'grass', material: 'grass', flammability: 0.2, fuel: 60 },
  brush: { durability: 18, breaksInto: 'brush', yield: { loot: 'yield.earth', tool: 'dig', skill: 'labour', without: 0 }, name: 'dry brush', floor: 'brush', material: 'grass', flammability: 0.75, fuel: 100 },
  oak: { roots: 3, durability: 160, breaksInto: 'stump', yield: { loot: 'yield.timber', tool: 'chop', skill: 'labour' }, name: 'oak', floor: 'grass', material: 'wood', shape: 'billboard', solid: true, sprite: 'oak', leafy: 1, leaf: 0x5c7c30, sway: 0.025, height: 7.5, flammability: 0.35, fuel: 160, burnsInto: 'burntTree', crown: 1 },
  pine: { roots: 2.2, durability: 160, breaksInto: 'pineStump', yield: { loot: 'yield.timber', tool: 'chop', skill: 'labour' }, name: 'pine', floor: 'snow', material: 'wood', shape: 'billboard', solid: true, sprite: 'pine', leafy: 1, leaf: 0x34502e, sway: 0.02, height: 8.5, flammability: 0.4, fuel: 140, burnsInto: 'burntTree', crown: 1 },
  water: { name: 'water', floor: 'water', material: 'water', liquid: true, level: true, freezesInto: 'ice' },
  ice: { durability: 60, breaksInto: 'water', name: 'ice', floor: 'ice', material: 'ice', level: true, meltsInto: 'water', slide: 0.6 },
  sand: { durability: 12, breaksInto: 'sand', name: 'sand', floor: 'sand', material: 'sand' },
  road: { name: 'road', floor: 'road', material: 'earth' },
  trail: { durability: 18, breaksInto: 'trail', yield: { loot: 'yield.earth', tool: 'dig', skill: 'labour', without: 0 }, name: 'footpath', floor: 'trail', material: 'earth' },
  cobble: { name: 'cobbled road', floor: 'cobble', material: 'stone' },
  stoneWall: { made: true, durability: 700, breaksInto: 'rubble', name: 'stone wall', floor: 'stone', material: 'stone', shape: 'block', solid: true, wall: 'stone', height: 3.2 },
  woodWall: { made: true, durability: 220, breaksInto: 'woodFloor', name: 'timber wall', floor: 'planks', material: 'wood', shape: 'block', solid: true, wall: 'wood', flammability: 0.12, fuel: 255, height: 2.8, far: [112, 72, 46] },
  door: { made: true, durability: 40, breaksInto: 'woodFloor', name: 'door', floor: 'planks', material: 'wood', shape: 'door', solid: true, wall: 'door', flammability: 0.1, fuel: 200, height: 2.2, far: [112, 72, 46] },
  woodFloor: { made: true, durability: 120, breaksInto: 'road', name: 'plank floor', floor: 'planks', material: 'wood', flammability: 0.08, fuel: 120, far: [112, 72, 46] },
  // A city gate's portcullis: kept by the watch (`watch`), who let it down at night.
  portcullis: { made: true, durability: 900, breaksInto: 'flagstone', name: 'portcullis', floor: 'iron', material: 'metal', shape: 'door', solid: true, wall: 'iron', height: 3, hung: 'portcullis', watch: 'guard', far: [58, 56, 54] },
  flagstone: { made: true, durability: 400, breaksInto: 'rubble', name: 'flagstones', floor: 'flagstone', material: 'stone' },
  ruinWall: { durability: 500, breaksInto: 'rubble', name: 'ancient wall', floor: 'flagstone', material: 'stone', shape: 'block', solid: true, wall: 'ruin', height: 4, far: [108, 108, 112] },
  ash: { name: 'ash', floor: 'ash', material: 'ash', later: { into: 'grass', minutes: [12, 24] } },
  burntTree: { roots: 1.8, name: 'charred trunk', floor: 'ash', material: 'wood', shape: 'billboard', solid: true, sprite: 'charredTrunk', height: 5, later: { into: 'ash', minutes: [20, 40] } },
  rock: { durability: 140, breaksInto: 'grass', yield: { loot: 'yield.stone', tool: 'quarry', skill: 'labour' }, name: 'boulder', floor: 'grass', material: 'stone', shape: 'billboard', solid: true, sprite: 'boulder', height: 1.3 },
  standingStone: { name: 'standing stone', floor: 'grass', material: 'stone', shape: 'billboard', solid: true, sprite: 'standingStone', height: 3.2 },
  snow: { name: 'snow', floor: 'snow', material: 'snow' },
  // Wet sedge of the marshes: green, soggy, hard to set alight.
  sedge: { durability: 18, breaksInto: 'sedge', yield: { loot: 'yield.peat', tool: 'dig', skill: 'labour', without: 0 }, name: 'marsh sedge', floor: 'sedge', material: 'grass', flammability: 0.05, fuel: 60 },

  // Trees, plants and stones grown from forms (content/forms.ts): `sprite` names the form.
  deadTree: { roots: 2.6, durability: 110, breaksInto: 'stump', yield: { loot: 'yield.timber', tool: 'chop', skill: 'labour' }, name: 'dead tree', floor: 'grass', material: 'wood', shape: 'billboard', solid: true, sprite: 'deadTree', height: 6, sway: 0.01, flammability: 0.6, fuel: 120 },
  // Worked fields: furrows sprout, sprouts ripen; ripe grain reaps (a sickle) to grain and bare earth, or burns to stubble; a dug furrow gives its clay once; nothing grows in cold air, and what still stands at the hard frost is lost (its ground lies till spring); folk sow all again.
  furrow: { made: true, durability: 14, breaksInto: 'reaped', yield: { loot: 'yield.clay', tool: 'dig', skill: 'labour', without: 0 }, sown: 'furrow', name: 'ploughed furrow', floor: 'mud', material: 'earth', later: { into: 'sprouts', minutes: [10, 20], air: { above: 0.3 } } },
  sprouts: { made: true, durability: 4, breaksInto: 'furrow', name: 'green shoots', floor: 'mud', material: 'grass', shape: 'billboard', sprite: 'sprouts', leafy: 0.3, sway: 0.08, flammability: 0.2, fuel: 30, burnsInto: 'stubble', sown: 'furrow', later: { into: 'wheat', minutes: [50, 90], air: { above: 0.3 } } },
  wheat: { made: true, durability: 6, breaksInto: 'reaped', yield: { loot: 'yield.grain', tool: 'cut', skill: 'labour', without: 0.3 }, name: 'ripe wheat', floor: 'mud', material: 'grass', shape: 'billboard', sprite: 'wheat', leafy: 0.4, sway: 0.2, height: 1.1, flammability: 0.8, fuel: 80, burnsInto: 'stubble', sown: 'furrow', later: { into: 'furrow', minutes: [10, 30], air: { below: 0.12 } } },
  // Reaped ground lies bare until someone sows it again (a crop broken where it will not grow back by itself: sim/places/aftermath.ts).
  reaped: { name: 'reaped earth', floor: 'mud', material: 'earth', sown: 'furrow' },
  stubble: { name: 'burnt stubble', floor: 'ash', material: 'ash', later: { into: 'grass', minutes: [60, 120] } },
  grave: { epitaph: true, durability: 160, breaksInto: 'mud', yield: { loot: 'yield.grave', tool: 'dig', skill: 'labour' }, name: 'grave', floor: 'grass', material: 'stone', shape: 'billboard', solid: true, sprite: 'grave', height: 0.8 },
  oreOutcrop: { durability: 220, breaksInto: 'gravel', yield: { loot: 'yield.ore', tool: 'quarry', skill: 'labour' }, name: 'ore-stained outcrop', floor: 'grass', material: 'stone', shape: 'billboard', solid: true, sprite: 'oreOutcrop', height: 1.4 },
  haystack: { durability: 18, breaksInto: 'grass', name: 'haystack', floor: 'grass', material: 'grass', shape: 'billboard', solid: true, sprite: 'haystack', height: 2, flammability: 0.9, fuel: 140 },
  woodpile: { durability: 45, breaksInto: 'grass', name: 'woodpile', floor: 'grass', material: 'wood', shape: 'billboard', solid: true, sprite: 'woodpile', height: 1, flammability: 0.35, fuel: 255 },
  well: { name: 'well', floor: 'flagstone', material: 'stone', shape: 'billboard', solid: true, sprite: 'well', height: 2.4, draws: true },
  rubble: { durability: 30, breaksInto: 'flagstone', name: 'rubble', floor: 'flagstone', material: 'stone', shape: 'billboard', solid: true, sprite: 'rubble', height: 0.6 },

  // Building parts (houses, walls, windows and posts for tile-based structures).
  fence: { durability: 26, breaksInto: 'grass', name: 'fence', floor: 'grass', material: 'wood', shape: 'block', solid: true, wall: 'fence', height: 1.1, flammability: 0.2, fuel: 160 },
  hedge: { durability: 22, breaksInto: 'grass', name: 'hedge', floor: 'grass', material: 'wood', shape: 'block', solid: true, wall: 'hedge', leafy: 1, height: 1.6, flammability: 0.35, fuel: 140, far: [52, 86, 40] },
  window: { durability: 20, breaksInto: 'woodFloor', name: 'window', floor: 'planks', material: 'wood', shape: 'block', solid: true, wall: 'wood', height: 1.1, flammability: 0.12, fuel: 200, far: [112, 72, 46] },
  post: { durability: 300, breaksInto: 'woodFloor', name: 'corner post', floor: 'planks', material: 'wood', shape: 'block', solid: true, wall: 'logs', height: 3.1, flammability: 0.08, fuel: 255, far: [96, 62, 40] },
  towerWall: { durability: 900, breaksInto: 'rubble', name: 'tower wall', floor: 'flagstone', material: 'stone', shape: 'block', solid: true, wall: 'stone', height: 6.5, far: [118, 114, 108] },
  stoneSill: { durability: 400, breaksInto: 'rubble', name: 'stone window', floor: 'flagstone', material: 'stone', shape: 'block', solid: true, wall: 'stone', height: 1.1, far: [118, 114, 108] },
  // Boggy fen ground: catches only now and then, but holds fire far longer than grass.
  // Building materials for the 3D layer (cells are made of these; as a plain tile they are just floors).
  thatch: { durability: 70, breaksInto: 'grass', name: 'thatch', floor: 'thatch', wall: 'thatch', material: 'grass', flammability: 0.7, fuel: 200, far: [168, 140, 78] },
  roofTile: { durability: 140, breaksInto: 'rubble', name: 'clay tiles', floor: 'roof', wall: 'roof', material: 'stone', far: [140, 70, 50] },
  slate: { durability: 160, breaksInto: 'rubble', name: 'slate', floor: 'slate', wall: 'slate', material: 'stone', far: [78, 86, 98] },
  plaster: { durability: 260, breaksInto: 'rubble', name: 'plaster', floor: 'plaster', wall: 'plaster', material: 'stone', far: [200, 190, 162] },
  // More building materials (walls, roofs, floors) and town paving; looks in content/surfacesBuild.ts.
  brickWall: { durability: 520, breaksInto: 'rubble', name: 'brick', floor: 'brick', wall: 'brick', material: 'stone', far: [150, 72, 54] },
  ashlar: { durability: 800, breaksInto: 'rubble', name: 'dressed stone', floor: 'ashlar', wall: 'ashlar', material: 'stone', far: [196, 188, 168] },
  sandstone: { durability: 560, breaksInto: 'rubble', name: 'sandstone', floor: 'sandstone', wall: 'sandstone', material: 'stone', far: [196, 160, 110] },
  basalt: { durability: 950, breaksInto: 'rubble', name: 'basalt', floor: 'basalt', wall: 'basalt', material: 'stone', far: [66, 66, 72] },
  fieldstone: { durability: 600, breaksInto: 'rubble', name: 'fieldstone', floor: 'fieldstone', wall: 'fieldstone', material: 'stone', far: [122, 116, 104] },
  marble: { durability: 700, breaksInto: 'rubble', name: 'marble', floor: 'marble', wall: 'marble', material: 'stone', far: [226, 222, 214] },
  halfTimber: { durability: 240, breaksInto: 'woodFloor', name: 'timber frame', floor: 'planks', wall: 'halfTimber', material: 'wood', flammability: 0.1, fuel: 200, far: [200, 186, 160] },
  daub: { durability: 120, breaksInto: 'road', name: 'wattle and daub', floor: 'daub', wall: 'daub', material: 'earth', flammability: 0.05, fuel: 80, far: [176, 150, 112] },
  logWall: { durability: 300, breaksInto: 'woodFloor', name: 'log wall', floor: 'planks', wall: 'logs', material: 'wood', flammability: 0.1, fuel: 255, far: [104, 72, 44] },
  ochrePlaster: { durability: 260, breaksInto: 'rubble', name: 'ochre plaster', floor: 'plasterOchre', wall: 'plasterOchre', material: 'stone', far: [208, 170, 102] },
  rosePlaster: { durability: 260, breaksInto: 'rubble', name: 'rose plaster', floor: 'plasterRose', wall: 'plasterRose', material: 'stone', far: [206, 158, 142] },
  shingles: { durability: 90, breaksInto: 'woodFloor', name: 'wooden shingles', floor: 'shingles', wall: 'shingles', material: 'wood', flammability: 0.3, fuel: 160, far: [120, 86, 58] },
  copperRoof: { durability: 400, breaksInto: 'rubble', name: 'copper roofing', floor: 'copper', wall: 'copper', material: 'metal', far: [92, 150, 128] },
  turfRoof: { durability: 80, breaksInto: 'grass', name: 'turf', floor: 'turf', wall: 'turf', material: 'earth', far: [72, 98, 48] },
  tiledFloor: { durability: 300, breaksInto: 'rubble', name: 'quarry tiles', floor: 'tiledFloor', wall: 'tiledFloor', material: 'stone', far: [168, 92, 62] },
  darkPlanks: { durability: 140, breaksInto: 'road', name: 'oak boards', floor: 'darkPlanks', wall: 'darkPlanks', material: 'wood', flammability: 0.06, fuel: 140, far: [88, 60, 40] },
  rushFloor: { durability: 40, breaksInto: 'road', name: 'rush-strewn earth', floor: 'rushes', material: 'grass', flammability: 0.4, fuel: 60, far: [138, 116, 74] },
  setts: { name: 'setts', floor: 'setts', material: 'stone' },
  gravel: { feeds: 'rotBed', durability: 20, breaksInto: 'gravel', yield: { loot: 'yield.gravel', tool: 'dig', skill: 'labour', without: 0 }, name: 'gravel', floor: 'gravel', material: 'stone' },
  mud: { feeds: 'rotBed', durability: 14, breaksInto: 'mud', yield: { loot: 'yield.clay', tool: 'dig', skill: 'labour', without: 0 }, name: 'mud', floor: 'mud', material: 'earth' },
  // A ship's tarred hull strakes (decked over in planks) and the sailcloth of an airship's envelope.
  hullPlank: { durability: 240, breaksInto: 'woodFloor', name: 'hull planking', floor: 'planks', wall: 'hull', material: 'wood', shape: 'block', solid: true, flammability: 0.12, fuel: 255, far: [126, 84, 52] },
  sailcloth: { durability: 30, breaksInto: 'ash', name: 'sailcloth', floor: 'canvas', wall: 'canvas', material: 'cloth', shape: 'block', solid: true, flammability: 0.6, fuel: 90, far: [214, 200, 168] },
  hullTar: { durability: 240, breaksInto: 'woodFloor', name: 'tarred planking', floor: 'planks', wall: 'hullTar', material: 'wood', shape: 'block', solid: true, flammability: 0.16, fuel: 255, far: [62, 48, 40] },
  sailRed: { durability: 30, breaksInto: 'ash', name: 'red sailcloth', floor: 'canvasRed', wall: 'canvasRed', material: 'cloth', shape: 'block', solid: true, flammability: 0.6, fuel: 90, far: [138, 40, 34] },
  sailStripe: { durability: 30, breaksInto: 'ash', name: 'striped sailcloth', floor: 'canvasStripe', wall: 'canvasStripe', material: 'cloth', shape: 'block', solid: true, flammability: 0.6, fuel: 90, far: [214, 180, 120] },
  sailBlue: { durability: 30, breaksInto: 'ash', name: 'blue sailcloth', floor: 'canvasBlue', wall: 'canvasBlue', material: 'cloth', shape: 'block', solid: true, flammability: 0.6, fuel: 90, far: [118, 140, 160] },
  // The living rock of the underworld: you cannot dig through it, nor climb over it.
  caveRock: { name: 'living rock', floor: 'rock', wall: 'rock', material: 'stone', shape: 'block', solid: true, height: 30, far: [38, 34, 40], moss: 0.5 },
  caveFloor: { feeds: 'rotBed', name: 'cave floor', floor: 'rock', material: 'stone', far: [52, 48, 54], moss: 0.6 },
  peat: { durability: 16, breaksInto: 'peat', name: 'peat bog', floor: 'peat', material: 'peat', flammability: 0.2, fuel: 255 },
};

const ALL: Record<string, TileEntry> = { ...BASE, ...PLANT_TILES, ...UNDER_TILES, ...WONDER_TILES, ...FAR_TILES };

/** What a tile with an unknown code (say, from a retired tile in an old save) behaves like. */
const DEFAULT_BURNT = 'ash';

/**
 * Numbers for every tile: the ledger's number when it has one, otherwise the next number nobody
 * holds (in the order the tiles are written), so a new tile never needs a hand-picked code.
 */
export function assignTileCodes(ids: readonly string[], ledger: readonly string[] = TILE_LEDGER): Record<string, TileKind> {
  const out: Record<string, TileKind> = {};
  const taken = new Set<number>();
  ledger.forEach((id, code) => {
    if (out[id] === undefined) out[id] = code;
    taken.add(code);
  });
  let next = 0;
  for (const id of ids) {
    if (out[id] !== undefined) continue;
    while (taken.has(next)) next++;
    out[id] = next;
    taken.add(next);
  }
  // Retired ledger tiles keep their number reserved but are not tiles any more.
  for (const id of Object.keys(out)) if (!ids.includes(id)) delete out[id];
  return out;
}

function build(): { byCode: Record<TileKind, TileInfo>; ids: Record<string, TileKind> } {
  const ids = assignTileCodes(Object.keys(ALL));
  const ref = (id: string | undefined): TileKind | undefined => (id === undefined ? undefined : (ids[id] ?? 0));
  const byCode: Record<TileKind, TileInfo> = {};
  for (const [id, e] of Object.entries(ALL)) {
    const info: TileInfo = {
      id,
      code: ids[id] ?? 0,
      name: e.name,
      shape: e.shape ?? 'floor',
      solid: e.solid ?? false,
      flammability: e.flammability ?? 0,
      fuel: e.fuel ?? 0,
      burnsInto: ref(e.burnsInto ?? DEFAULT_BURNT) ?? 0,
      floor: e.floor,
      wall: e.wall ?? 'stone',
      material: e.material,
      sprite: e.sprite ?? null,
      liquid: e.liquid ?? false,
      level: e.level ?? false,
      height: e.height ?? 0,
      ...(e.freezesInto !== undefined ? { freezesInto: ref(e.freezesInto) } : {}),
      ...(e.meltsInto !== undefined ? { meltsInto: ref(e.meltsInto) } : {}),
      ...(e.slide !== undefined ? { slide: e.slide } : {}),
      ...(e.draws ? { draws: true } : {}),
      ...(e.far ? { far: e.far } : {}),
      ...(e.crown !== undefined ? { crown: e.crown } : {}),
      ...(e.leaf !== undefined ? { leaf: e.leaf } : {}),
      ...(e.roots !== undefined ? { roots: e.roots } : {}),
      ...(e.leafy !== undefined ? { leafy: e.leafy } : {}),
      ...(e.sway !== undefined ? { sway: e.sway } : {}),
      ...(e.blades ? { blades: e.blades } : {}),
      ...(e.durability !== undefined ? { durability: e.durability } : {}),
      ...(e.breaksInto !== undefined ? { breaksInto: ref(e.breaksInto) } : {}),
      ...(e.feeds !== undefined ? { feeds: ref(e.feeds) } : {}),
      ...(e.lock ? { lock: { key: e.lock.key, into: ref(e.lock.into) ?? 0 } } : {}),
      ...(e.shape === 'door' ? { hung: shapeId(e.hung ?? 'doorPair') } : {}),
      ...(e.linked ? { linked: e.linked } : {}),
      ...(e.watch ? { watch: e.watch } : {}),
      ...(e.epitaph ? { epitaph: true as const } : {}),
      ...(e.later ? { later: { ...e.later, into: ref(e.later.into) ?? 0 } } : {}),
      ...(e.hot ? { hot: e.hot } : {}),
      ...(e.yield ? { yield: e.yield } : {}),
      ...(e.sown !== undefined ? { sown: ref(e.sown) ?? 0 } : {}),
      ...(e.made ? { made: true } : {}),
      ...(e.drops ? { drops: true } : {}),
      ...(e.moss !== undefined ? { moss: e.moss } : {}),
    };
    byCode[info.code] = info;
  }
  return { byCode, ids };
}

const built = build();

/** Tile kinds by code: what chunks store. `TILES[chunk.kind[i]]`. */
export const TILES: Readonly<Record<TileKind, TileInfo>> = built.byCode;

/** Tile codes by string id. */
export const TILE_IDS: Readonly<Record<string, TileKind>> = built.ids;

/** Problems in the tile table itself: duplicate codes, codes out of range, references to unknown tiles. */
export function tileTableProblems(): string[] {
  const out: string[] = [];
  const ledger = new Set<string>();
  for (const id of TILE_LEDGER) {
    if (ledger.has(id)) out.push(`tile ledger: '${id}' is listed twice`);
    ledger.add(id);
  }
  const codes = Object.values(built.ids);
  if (codes.some((c) => c > 255)) out.push('tiles: more than 256 kinds of tile (chunks store one byte per tile)');
  for (const [id, e] of Object.entries(ALL)) {
    for (const [field, ref] of [['burnsInto', e.burnsInto], ['freezesInto', e.freezesInto], ['meltsInto', e.meltsInto], ['breaksInto', e.breaksInto], ['later', e.later?.into], ['lock', e.lock?.into]] as const) {
      if (ref !== undefined && !(ref in ALL)) out.push(`tile '${id}': ${field} names unknown tile '${ref}'`);
    }
  }
  return out;
}

/** Tiles that have a number only for now (not yet in content/tileCodes.ts). Not an error. */
export function tilesMissingFromLedger(): string[] {
  return Object.keys(ALL).filter((id) => !TILE_LEDGER.includes(id));
}

/** The code of a tile by its id; unknown ids give code 0 (and validateContent reports them). */
export function tileCode(id: string): TileKind {
  return TILE_IDS[id] ?? 0;
}
