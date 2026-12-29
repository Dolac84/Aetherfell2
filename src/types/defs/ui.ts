// Interface looks as data: real-world materials (iron, leather, parchment…) and the pieces every window is built from.
import type { HudTheme } from './rules';

/** How a material's surface is laid out, read by one painter (render/ui/materials.ts). */
export type UiGrain = 'brushed' | 'hide' | 'weave' | 'planks' | 'blocks' | 'fibre';

/** One real material the interface is made of. Traits, not ids: the painter reads these only. */
export interface UiMaterialDef {
  /** Base colour, 0..255. */
  base: readonly [number, number, number];
  grain: UiGrain;
  /** How much the light varies across the surface, 0..1. */
  rough: number;
  /** Rust blooms and pitting (metals), 0..1. */
  rust?: number;
  /** Scratches, scuffs and darkened worn edges, 0..1. */
  wear?: number;
  /** Rips, frayed edges and small holes (cloth, parchment), 0..1. */
  tears?: number;
  /** A stitched seam just inside a rim made of it. */
  stitch?: boolean;
  /** Rivets at the corners and along the edges of a rim made of it. */
  rivets?: boolean;
  /** Bevel light on raised edges, 0..1. */
  sheen?: number;
}

/** The modular pieces. Each maps to a CSS class (or a plain element) in render/ui/pieces.ts. */
export type UiPieceId = 'panel' | 'page' | 'note' | 'book' | 'belt' | 'shelf' | 'button' | 'pressed' | 'slot' | 'plate' | 'band' | 'slab' | 'field' | 'tag';

/**
 * The outline of a piece painted whole (render/ui/skins.ts), so it is a shaped object, not a box,
 * and its surface never repeats. Sizes are screen px.
 */
export interface UiShapeDef {
  /** Corners cut off, rounded, square, or square with riveted metal brackets over them. */
  corners: 'cut' | 'round' | 'square' | 'bracket';
  corner: number;
  /** A ragged outline: torn (deckled paper, frayed cloth) or chipped (stone, old wood). */
  edge?: 'torn' | 'chipped';
  /** Rolled scroll ends top and bottom, points at both sides (a band), or an arched top. */
  ends?: 'scroll' | 'points' | 'arch';
  /** How deep the ends are (scroll radius, point depth, arch height). */
  endSize?: number;
  /** Material of the corner brackets (corners 'bracket'). */
  brackets?: string;
  /**
   * A whole real object instead of an outline (render/ui/skinForms.ts): an open book (face = pages, rim = cover),
   * an open bag (face = leather, rim = lining), a belt (rim = buckle), a shelf (face = plank, rim = brackets).
   * `endSize` is its depth: page bow, leather below the bag's mouth, bracket height.
   */
  form?: 'book' | 'belt' | 'shelf';
  /** Grain toned down this much (0..1) under the text, so lettering stays easy to read. */
  calm?: number;
}

/** One piece: a face material, an optional rim around it, and the colours used on it. */
export interface UiPieceDef {
  face: string;
  rim?: string;
  /** Rim thickness on screen, px. */
  rimWidth?: number;
  /** Sunk into the surface (shadow inside) rather than raised. */
  sunk?: boolean;
  /** Painted whole in this shape; without one the piece is a CSS tile with a border-image rim. */
  shape?: UiShapeDef;
  /** Room inside for the content, px [top/bottom, sides]; shapes add their own rim and ends to it. */
  pad?: readonly [number, number];
  /** Colours that change on this piece, e.g. dark ink on parchment. */
  vars?: Partial<HudTheme>;
}

export interface UiLookDef {
  materials: Readonly<Record<string, UiMaterialDef>>;
  pieces: Readonly<Record<UiPieceId, UiPieceDef>>;
  /** Colour of a status's mark on the HUD by its first tag (`''`: untagged or unlisted). */
  marks: Readonly<Record<string, string>>;
}

type Rgb = readonly [number, number, number];

/** The map (M): a knee-high miniature of the land round you, how it looks and how it opens and closes (content/miniMap.ts). */
export interface MiniMapDef {
  /** Metres from its middle to its rim as it stands, and its base over the ground it lies on. */
  radius: number;
  height: number;
  /** It forms on the ground before you: its near rim `gap` m from your feet, the whole of it made smaller (down to the share `least`) where walls leave it no room. */
  before: { gap: number; least: number };
  /** World metres from its middle to the rim, and world metres one block of land stands for (a power of two: the far land's cells). */
  reach: number;
  block: number;
  /** How many times taller than true scale the land, its trees and its buildings stand. */
  relief: { land: number; trees: number; houses: number };
  /** Metres the land may rise over / sink under the base: higher peaks flatten softly into it. */
  up: number;
  down: number;
  /** Heights rise in steps of this share of a block (1: whole cubes). */
  tier: number;
  /** Drawn over the picture (true: the small one lying on its page), or standing in the world, hidden behind what is nearer (false). */
  overWorld: boolean;
  /** Most blocks one ray crosses (cost cap on the graphics card). */
  steps: number;
  /** It stays where you opened it: walk further than this (metres) from that spot, or change realm, and it folds away. */
  leave: number;
  look: {
    /** Light of its own (share of its colour), more at night, so it reads in the dark. */
    glow: number;
    nightGlow: number;
    /** How much the sun and its own light shade its faces, and how dark its sides are. */
    sunShade: number;
    sides: number;
    /** Earth showing on the sides under the top blocks, reached `soilDepth` blocks down. */
    soil: Rgb;
    soilDepth: number;
    /** Colour drift from block to block (share), darker leaves on wooded blocks, and how much richer than true the colours are. */
    patch: number;
    leaves: number;
    saturation: number;
    /** Water: how much it glints and how fast. */
    water: { glint: number; speed: number };
    /** The magic's own colour: the runes, the dust, the light in the stone and round the edge. */
    arcane: Rgb;
    /** Glow on the outer sides (strength, width in metres) and from the stone underneath (strength). */
    edgeGlow: number;
    edgeWidth: number;
    underGlow: number;
  };
  /** The land floats as a torn-up clod: rock hangs under it, deepest in the middle (metres), thinnest at the rim, rough by this share. */
  island: { depth: number; rim: number; rough: number; rock: Rgb };
  /** A ring of runes on the ground under it: its radius (share of the land's), ring width (metres), glyphs round it,
   * seconds a turn, strength. */
  runes: { radius: number; width: number; glyphs: number; spin: number; glow: number };
  /** Sparks of magic drifting up round it: how many (at most 32), size and how high they rise (metres), metres a second,
   * seconds a turn round it, strength. */
  motes: { count: number; size: number; height: number; rise: number; spin: number; glow: number };
  /** Marks on it: soft pillars of light over places and friends (width, height in metres, glow, the glowing orb atop them),
   * how fast they pulse, your own arrow, how many places and names. */
  marks: { beam: number; beamHeight: number; beamGlow: number; orb: number; pulse: number; you: number; places: number; names: number };
  /** Opening: seconds, the width of the growing edge (metres), how bright fresh land flares as it is conjured, the rise's
   * overshoot, and how much of the knee height it climbs up from the ground. */
  open: { seconds: number; band: number; glow: number; overshoot: number; lift: number };
  /** Closing: seconds, the same way back; it first waits `wait` s for the book to be out and open. */
  close: { seconds: number; wait: number };
  /** Under the ground (realms dug out of the rock): how much it shows and how finely, halls standing up out of the dark rock
   * (`relief.houses` under 0 sinks what is solid), its sides' colour and its own light. */
  below: Pick<MiniMapDef, 'reach' | 'block' | 'relief'> & { soil: Rgb; glow: number };
  /** Its blocks stream out of the open runebook in clods `clod` blocks wide (a power of two), each a whole piece of the land: the first leaves `delay` s into the opening, each `fly` s on its way. The edge
   * reaches some `spread` m later than others, in a spiral of `arms`. On the way they come down from `over` m above their place,
   * the stream `twist` m thick turning `turns` times, each tumbling up to `tumble` rad. */
  stream: { delay: number; fly: number; spread: number; arms: number; clod: number; over: number; twist: number; turns: number; tumble: number };
  /** The real sky over the land it shows, read from the same cloud maps as the world's: cloud layers whose world heights
   * lie between `from` and `to` (m) float in a slab `gap` m over its highest land and `depth` m deep, each cut in `slices`
   * (at most 4), at most `opacity` thick; `shadow` how much their shadows darken the land; `flash` how bright lightning lights them. */
  sky: { from: number; to: number; gap: number; depth: number; slices: number; opacity: number; shadow: number; flash: number };
  /** Rain falling from its storm cores to the land: veil strength, how fast its streaks fall (m/s of the model), colour,
   * and how much darker rained-on land looks. */
  rain: { veil: number; fall: number; colour: Rgb; wet: number };
  /** Lit windows in its towns by night: colour, strength, the share of house blocks lit. */
  lights: { colour: Rgb; glow: number; share: number };
}
