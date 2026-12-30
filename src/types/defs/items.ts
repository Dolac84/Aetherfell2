import type { BlownDef } from './temper';
import type { ArmourStats } from '../gear';
import type { Surface, Vec3 } from '../art';
import type { FlightDef, HeldLightDef, WeaponStats } from './things';
import type { Effect } from '../effects';
import type { RodDef } from '../fish';
import type { ItemId, MaterialId, RuneId, ThingId } from './ids';


export type ItemCategory = 'currency' | 'potion' | 'throwable' | 'food' | 'weapon' | 'armour' | 'material' | 'key' | 'tool' | 'rune';

/**
 * Which shared base shape an item picture is built from (art pieces 'item.<form>', content/itemGoodsArt.ts):
 * 'vessel' (bottles, vials, jugs, pots: see ItemLook.body), 'blade', 'axe', 'hammer', 'club',
 * 'spear', 'coin', 'key', 'loaf', 'haunch', 'pelt', 'shard', 'stone', 'bundle', 'lump'.
 * A plain string like SpriteId: an unknown form is painted as a lump; '@<art>' is that thing's own picture, small.
 */
export type ItemForm = string;

/** Body of a vessel: 'round' flask, 'tall' bottle, thin 'vial', clay 'jug' or 'pot', netted 'flung' glass. */
export type VesselBody = 'round' | 'flung' | 'tall' | 'vial' | 'jug' | 'pot';

/**
 * How an item looks. Every field is optional: whatever is left out is worked out from the rest of
 * the definition (a weapon's look comes from its stats, a potion is a flask of its tint, and so
 * on), so most items need no look at all.
 */
export interface ItemLook {
  form?: ItemForm;
  /** For vessels. */
  body?: VesselBody;
  /** Colour of what is inside a vessel (default: the item tint). */
  fill?: number;
  /** 0..1 how full a vessel is (default 0.75). */
  level?: number;
  /** Colour of the thing itself: glass, clay, metal, wood, hide (default depends on the form). */
  shell?: number;
  /** Colour of glowing marks: a rune cut, a pommel gem, a shimmer in the liquid. */
  glow?: number;
  /** Bubbles or motes floating in a liquid. */
  sparkle?: boolean;
  /** 0.6..1.4 how big it is in its picture and in the world (default 1). */
  size?: number;
  /** Colour of the ribbon tied to it (someone's own piece: content/tales.ts). */
  ribbon?: number;
  /** For armour: 0 (cloth) .. 1 (plates). */
  plate?: number;
  /** Texture of the thing itself (the `shell` colour): 'cloth', 'skin' (leather), 'metal'. */
  surface?: Surface;
  /**
   * Picture pieces put together (art pieces 'item.<name>', content/itemGearArt.ts): gear puts
   * itself together this way ('haft', 'axeBit'…). Left out, the item is the one piece `form`.
   */
  parts?: readonly string[];
  /** Features switched on in its picture and where it is worn (a visor, a crest, studs). */
  features?: readonly string[];
  /** Pieces stretched along [forward, up, side] about their foot (a long blade); pieces above move with them. */
  grow?: Readonly<Record<string, Vec3>>;
  /** Share of the way from its foot to its tip it is held at (a bow in its middle; default `GEAR.hand.hold.grip`). */
  grip?: number;
  /** Hangs from the hand by its top (a bucket by its bail) instead of pointing out of it. */
  hangs?: boolean;
}

/** What happens where an item breaks (a flask shatters and splashes, a torch scatters fire). */
export interface BreakDef {
  /** A burst of effects around the spot (missing = nothing happens there). */
  radius?: number;
  effects?: Effect[];
  /** What is left lying there (missing = nothing). */
  into?: ItemId;
}

export interface ItemDef {
  name: string;
  category: ItemCategory;
  weight: number;
  value: number;
  /** Worn, these are this side's colours. */
  side?: string;
  /** Main colour for the procedural item picture. */
  tint: number;
  /** Optional hints for the procedural picture; see ItemLook. */
  look?: ItemLook;
  /** Drinking or eating it applies these to you. */
  use?: Effect[];
  /** Ticks of reading or working it before `use` lands (hurt, and it is lost). */
  channel?: number;
  /** Using it asks where to first: any place the party has discovered (sim/wayfaring.ts); its travel `use` leads there. */
  picks?: boolean;
  /** Made to be thrown: using it throws it at this speed (it still has to break to burst). */
  thrown?: { speed: number };
  /** Used facing a drop: tied fast at the edge and let down as this thing (a hanging line anyone can climb), at most `length` m. */
  hangs?: { thing: ThingId; length: number };
  /** Loosed by launchers whose `shoots.ammo` is this (an arrow by a bow). */
  ammo?: string;
  /** Flies point-first and lodges where it strikes. */
  flies?: FlightDef;
  /**
   * Blows (or hard landings) it takes before it breaks. Every item has some: left out, the
   * category's number in `rules.items.durability` is used. A resolved item always has it.
   */
  durability?: number;
  /** Hands it takes to hold (one if left out): with an arm gone it cannot be used. */
  hands?: 2;
  /** Blows left, for one worn item (set when an id carries `@wear`, see content/itemDefs.ts). */
  wear?: number;
  /** What it is made of: how it sounds when struck or broken (missing: `rules.items.material` by category). */
  material?: MaterialId;
  /** What it does when it breaks (in the hands, or flying into something). */
  onBreak?: BreakDef;
  /** How it fights when swung. Left out, any item is swung as it is (`rules.items.improvised`). */
  weapon?: WeaponStats;
  /** Lights the way while it is wielded (a torch): the same light as anything else that glows, carried with you. */
  light?: HeldLightDef;
  /** Water or cold puts it out: in the hands, an effect of a kind in `by` as strong as `soak` (a smaller one may) turns it into `into`. */
  quench?: { into: ItemId; soak: number; by: readonly ('soak' | 'chill')[] };
  /** Swung, what is in it goes out over the spot in front (water from a bucket), leaving `into` in the hands. */
  pours?: { into: ItemId; radius: number; /** Metres it flies where you look, looking up (onto a burning roof). */ flung: number; effects: Effect[] };
  /** A flame that eats itself while held: all its wear goes in `secs` seconds of burning, then it is `into` (a torch burnt down to a stub). Lying on the ground it lasts `lying` seconds. */
  burns?: { secs: number; lying: number; into: ItemId };
  /** Heat in the hands (a fire touched, a flame spell) turns it into this (a doused torch lit again). */
  kindle?: ItemId;
  /** Wearing it protects a part of the body (put on by double-clicking it, or dragging it onto the paperdoll). */
  armour?: ArmourStats;
  /** Worn (with `armour` for the back), holding jump in the air opens it as a glider; how it flies (`sim/player/gliding.ts`). */
  glide?: GlideDef;
  /** Carrying it teaches you this rune (the stone is used up the first time). */
  teaches?: RuneId;
  /** A written thing whose words come from the world's record, named by its `#n` mark (sim/reading.ts): used, it is read. */
  writes?: WritesDef;
  /** Notes on a recipe: picking them up teaches it. */
  recipe?: string;
  /** How good this stuff is to make things from, on the quality ladder (a thick pelt over a thin one; default 0). */
  grade?: number;
  /** A war horn: blown, it calls to a side (sim/rally.ts). */
  blown?: BlownDef;
  /** Using it calls the nearest thing of this kind to you (a horn calls the airship); using it again sends it to the new spot. */
  calls?: ThingId;
  /** What it works as when gathering or making (an axe 'chop', a pick 'quarry', a knife 'cut', a shovel 'dig'). */
  tool?: string;
  /** An instrument: held, the attack button strikes up a tune and ends it. */
  plays?: true;
  /** A fishing rod: held, the attack button casts, strikes and hauls. */
  rod?: RodDef;
  /** Families it counts for in recipes ('hide', 'meat'). */
  tags?: readonly string[];
  /** A building piece: held in the hands it is placed where you aim with a click, as this recipe makes it (content/pieces.ts). */
  places?: string;
}

/**
 * Words made from the record when read. `of` 'band': its mark is a travelling group's id; words fill {name} {n}
 * {home} {to} {dir} {dist}. `finds`: what reading puts on the map: the band's camp, its home town, the place it is bound for.
 */
export interface WritesDef {
  of: 'band';
  words: string;
  /** When the band it names is no more. */
  gone: string;
  finds: readonly ('camp' | 'home' | 'to')[];
}

/** How a glider flies. It must be worn to open. */
export interface GlideDef {
  /** Sinking speed (m/s) when drifting level. */
  sink: number;
  /** Cruising speed (m/s). */
  speed: number;
  /** 0 drifts (only slows your fall, whatever you look at) … 1 soars (fly where you look: dive for speed, pull up for height). */
  soar: number;
  /** How fast a soaring glider's speed returns to cruising (per second). */
  drag: number;
  /** Fastest it can dive (m/s). */
  top: number;
  /** How quickly your flight follows the cloth each tick (0..1): low feels floaty, high feels sharp. */
  grip: number;
  /** Motes (content/effects.ts) it leaves hanging in the air behind each wingtip while open. */
  trail?: string;
}
