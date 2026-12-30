import type { TileInfo, TileKind } from './tiles';
import type { LightDef } from './defs/things';

/**
 * MATTER — one way to talk about "the stuff at a place", whatever holds it.
 *
 * The world keeps stuff in two stores: the flat tile map (ground, trees, old walls) and the 3D layer
 * (buildings, floors, roofs, dungeon halls). To everything that happens to stuff — fire, rain, frost,
 * oil, soot, blows, bolts — they are the same thing: a SPOT with a material (a tile kind: flammable?
 * how hard? what does it burn into?) and a little state (wet, fire, fuel, oil, soot, wear).
 *
 * A spot is (x, y, z) whole metres. `z = GROUND_Z` means "the tile on the ground at this column";
 * any other z is a cell of the 3D layer. Systems use `ctx.matter` and never ask which store it is.
 * New kinds of stuff (a ship's deck, a cave wall) join by being a material, not by new rules.
 */
export const GROUND_Z = -2048;

/** Which state a spot carries. */
/** `temp` is degrees above (+) or below (-) the surroundings, for ground and cells alike (rules.temperature). */
export type MatterField = ShownState | 'fuel' | 'wear' | 'temp';

/**
 * The states that show ON stuff as a blend over its own unchanged material, in blending order. Each has a look row in
 * content/matterStates.ts; when the value falls back to 0 the stuff looks exactly as it did. A new state = a field here,
 * its storage (chunk + brick), and a row of data.
 */
export const SHOWN_STATES = ['soot', 'wet', 'blood', 'oil', 'frost', 'bloodIce', 'snow', 'fire', 'bared'] as const;
export type ShownState = (typeof SHOWN_STATES)[number];

/** How a state looks at full strength (255); weaker, it blends in part-way. */
export interface StateLookDef {
  /** The colour beneath is multiplied by this (soot darkens, wet darkens and cools). */
  shade?: readonly [number, number, number];
  /** This share of the colour beneath is covered by a flat colour ('#rrggbb') or by a surface's own texture (content/surfaces.ts). */
  cover?: { amount: number; colour: string } | { amount: number; surface: string };
  /** Bright specks: this share of the texels lightened by `amount` (oil sheen, glittering frost). */
  glint?: { share: number; amount: number };
  /** Light it gives off (flames), flickering. */
  glow?: readonly [number, number, number];
  /** Light it casts on its surroundings at full strength (a burning spot or a burning creature), like any other light. */
  light?: LightDef;
  /** Smoke it puts into the air cells above it each second at full strength (render/airSmoke.ts). */
  smoke?: number;
  /** How much it mirrors its surroundings at full strength, 0..1 (a wet film, oil); reflections read it. */
  shine?: number;
  /** Rain adds this much strength to stuff open to the sky. */
  rain?: number;
  /** How much a deep enough film of it ripples when stepped in, splashed or rained on, 0..1 (puddles). */
  ripple?: number;
  /** Things resting on it keep this much of their speed each second when it is full strength (frost is slick). */
  slide?: number;
  /** Cold enough (rules.temperature), it freezes into this state; warm again, that state thaws back into it. */
  freezes?: ShownState;
  /** Snowfall adds this much strength a second to stuff open to the sky, times how hard it snows. */
  snow?: number;
  /** In air above freezing (and when heated, like any frozen film) it melts into `into`, `rate` strength a second at full warmth. */
  melts?: { into: ShownState; rate: number };
  /** The season lays it over open cold ground by itself (content/yearClock lieAt): what is stored is only what has fallen on top. */
  season?: true;
  /** It is how much of the season's `season` state has been cleared from here (trodden, melted, dug); it closes over again as it `dries`. */
  bares?: true;
  /** Lying at least `from` deep, it is the ground underfoot: steps, footing, prints and kicked-up bits are those of tile `tile`. */
  lies?: { tile: string; from: number };
  /** Strength it loses each second as it dries or soaks away (not while it rains on it, for a state that rain adds to). */
  dries?: number;
  /** It lies on open water too, colouring it by this at full strength, and the current carries it off (rules.films). */
  stain?: readonly [number, number, number];
}

/** A number that names a spot, safe as a Map key. Ground spots and cells never collide. */
export function spotKey(x: number, y: number, z: number): number {
  return ((x + 524288) * 1048576 + (y + 524288)) * 4096 + (z + 2048);
}

export function unpackSpot(key: number): { x: number; y: number; z: number } {
  const z = (key % 4096) - 2048;
  const rest = Math.floor(key / 4096);
  const y = (rest % 1048576) - 524288;
  const x = Math.floor(rest / 1048576) - 524288;
  return { x, y, z };
}

/** Everything that acts on matter goes through this (handed to systems as `ctx.matter`). */
export interface MatterAccess {
  /** The material at the spot, or null for an empty cell. */
  info(x: number, y: number, z: number): TileInfo | null;
  /** Is the door here open? null when it is no door (a door is a ground door tile, or a cell of door stuff in a door shape). */
  doorOpen(x: number, y: number, z: number): boolean | null;
  /** Opens or shuts the door here; a door of the 3D layer swings every door cell touching this one (one leaf: a tall door, a wide gate). */
  setDoor(x: number, y: number, z: number, open: boolean): void;
  /** The door cells of one leaf (touching door cells of the same stuff, at most 64), this one first; just this spot on the ground. */
  leaf(x: number, y: number, z: number): (readonly [number, number, number])[];
  kind(x: number, y: number, z: number): TileKind | -1;
  /** True where a cell of the 3D layer (not ground) holds something. */
  solid(x: number, y: number, z: number): boolean;
  get(field: MatterField, x: number, y: number, z: number): number;
  set(field: MatterField, x: number, y: number, z: number, v: number): void;
  /** Swaps the material (burnt away, broken, water to ice). A cell whose new material is not a solid block disappears, leaving that stuff on the ground below if it stood there. */
  /** A cell's shape byte (0: empty, or a ground spot). */
  shapeAt(x: number, y: number, z: number): number;
  /** Puts back what stood at a spot (a burnt wall mended): its tile, and a cell's shape; fresh fuel, no soot or wear. */
  restore(x: number, y: number, z: number, shape: number, kind: TileKind): void;
  setKind(x: number, y: number, z: number, kind: TileKind): void;
  /** Open to the sky above it, so rain and sun reach it. */
  exposed(x: number, y: number, z: number): boolean;
  /** How thick the season's own snow lies here were none of it cleared, 0..255 (get('snow') counts it in; content/yearClock.ts). */
  seasonLies(x: number, y: number, z: number): number;
  /** How wet it is: its own wetness, frost and snow plus the weather's where it is exposed. */
  wetness(x: number, y: number, z: number): number;
  /** Spots that touch this one: fire, heat and damp creep along them. `weight` is how strongly (fire climbs). */
  forNeighbours(x: number, y: number, z: number, fn: (x: number, y: number, z: number, weight: number) => void): void;
  /** Can you see from A to B? False if ground, a wall, a closed door or a cell of the 3D layer is in the way (sampled every half metre). */
  clearLine(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean;
  /** How far along the line from A to B is clear before something blocks it, 0..1 (1 = all the way), by the same test. */
  reach(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number;
  /**
   * Share of a sound at A that gets to B along the straight line: each wall, shut door or tile of ground in the way
   * lets `through(stuff)` of it by (an open door is no wall). Stops counting once below `least`.
   */
  muffle(ax: number, ay: number, az: number, bx: number, by: number, bz: number, through: (stuff: TileInfo | null) => number, least: number): number;
  /** Where the middle of a spot stands in the world (a ship's cell is wherever the ship is now). */
  place(x: number, y: number, z: number): { x: number; y: number; z: number };
  /** The cell of the 3D layer at a point in space, if it holds something there (shapes count where they really fill). */
  cellAt(x: number, y: number, z: number): { x: number; y: number; z: number } | null;
  /** Every spot with fire in it. */
  burning(): number[];
  /** Every spot with local dampness that is drying (only those whose x, y passes `of`, when given). */
  damp(of?: (x: number, y: number) => boolean): number[];
  /** Every spot warmer or colder than its surroundings (it settles back over time). */
  warm(): number[];
  /** Every spot carrying wear from blows (it mends over time). */
  worn(): number[];
  /** Registers a spot as burning / damp / not (state changes do this by themselves; used when fire is set directly). */
  count(): { burning: number; damp: number };
}
