import type { DamageKind, Effect } from './effects';
import type { HandlingDef } from './defs/handling';
import type { SwingDir } from './input';
import type { MaterialId, StatusId } from './defs';
import type { ItemId } from './defs';
import type { Surface, Vec3 } from './art';
import type { FlightDef, ShootDef } from './defs/things';

/** A part of a body that armour can cover (content/gear.ts: head, torso, arms, legs). */
export type BodyRegionId = string;

/** The slot for what is held in the hands. Gear made for it is swung; anything else put there is swung as it is. */
export const HAND_SLOT = 'hand';

/** Gear made to be loosed from a launcher (arrows): carried in the bag, never worn, and no hand roll picks it. */
export const AMMO_SLOT = 'ammo';

/** Where a piece of gear goes: a part of the body, or the hands. */
export type GearSlot = BodyRegionId;

/** A box on the paperdoll figure, as shares of its width and height. */
export interface DollBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What a body part looks like on the paperdoll and how often blows land on it. */
export interface BodyRegionDef {
  name: string;
  /** How much of the fighting lands here (relative weights). */
  cover: number;
  /** Swing directions that favour it, as multipliers on `cover` (missing = ×1). Keys are swing directions. */
  aim?: Readonly<Partial<Record<SwingDir, number>>>;
  /** Boxes on the paperdoll figure. Arms and legs have two. */
  at: readonly DollBox[];
  /**
   * How armour sits on a creature: a shell over each body part marked with this region (ArtPart.wear),
   * its size times `grow` and moved by `shift` (shares of the part's size), [forward, up, side].
   * `hides` are the features it covers up (a helm hides a hat).
   */
  fit: { grow: Vec3; shift: Vec3; hides?: readonly string[] };
  /** A blow here knocks the wind out: stamina lost per point of harm. */
  winds?: number;
  /** Where on the body blows find it, when the paperdoll box is only a slot beside the figure; `fore` radii ahead of the middle (behind: negative). */
  struck?: { at: readonly { x: number; y: number; w: number; h: number }[]; fore: number };
  /** A limb here (or several: both arms) that takes its own share of blows and can be cut off (sim/effects/limbs.ts). */
  limb?: LimbDef;
}

/** Limbs of one body part: how much each can take, and what losing one does. */
export interface LimbDef {
  /** Share of the body's full health one limb can take; harm past that is overkill, which may sever it. */
  share: number;
  /** How many a body has (a body's own `limbs` overrides: four legs). */
  count: number;
  /** Losing it kills (the head). */
  fatal?: boolean;
  /** These hold things: limb `limb` does (losing it drops what is held), and once it is gone the one beside it, with status `other` on the body for it. */
  holds?: { limb: number; other: StatusId };
  /** What a badly hurt one does to the body: from share `at` of what it can take. With `ticks` it comes with the blow; without, it lasts until the limb has knit. */
  hurt?: { at: number; status: StatusId; ticks?: number };
  /** On the body for as long as one is missing. */
  lost?: StatusId;
  /** Effects on the body each time one comes off (bleeding). */
  effects?: readonly Effect[];
}

/**
 * What a worn piece does. The numbers are worked out from its form, material, quality and
 * enchantment (content/gear.ts) or written straight into a hand-made item. How worn it is lives on
 * the item (every item has durability), not here.
 */
export interface ArmourStats {
  region: BodyRegionId;
  /** Flat harm taken off every physical blow that lands on its part of the body. */
  armor: number;
  /** Multipliers on harm by kind (heat through cloth, cold through steel…); missing = ×1. */
  resist: Partial<Record<DamageKind, number>>;
}

/** The fighting numbers of a held gear form, before material and quality. */
export interface GearWeaponBase {
  damage: number;
  kind: DamageKind;
  reach: number;
  speed?: number;
  push?: number;
  swings?: readonly SwingDir[];
  charge?: number;
  /** How it handles where that differs from its kind and weight (types/defs/handling.ts). */
  handling?: HandlingDef;
  /** A launcher: its speed grows with the material's power and the make's `push` (draw weight). */
  shoots?: ShootDef;
}

/**
 * A kind of gear: a garment for one part of the body, or something made to be held and swung
 * (content/gear.ts, `forms`). Its picture is put together from `parts` (art pieces 'item.<name>', content/itemGearArt.ts).
 */
export interface GearFormDef {
  name: string;
  /** Where it goes: a body part, or HAND_SLOT for weapons. */
  slot: GearSlot;
  /** Which material families it can be made of. */
  families: readonly string[];
  /** Worn: flat protection before material and quality. */
  armor?: number;
  /** Held: fighting numbers before material and quality. */
  weapon?: GearWeaponBase;
  weight: number;
  value: number;
  durability: number;
  /** Picture pieces, painted in order (later ones over earlier ones). */
  parts: readonly string[];
  /** What pieces of this form work as when gathering or making (`ItemDef.tool`). */
  tool?: string;
  /** Made this many at a time (arrows by the sheaf), with `needs` besides the worked material. */
  batch?: { count: number; needs?: readonly { item: ItemId; count: number }[] };
  /** Ammo for launchers of this kind (`ItemDef.ammo`). */
  ammo?: string;
  /** Flies point-first and lodges where it strikes (`ItemDef.flies`). */
  flies?: FlightDef;
  /** Pieces stretched for this form, [forward, up, side] (a halberd's haft is far longer than an axe's). Item art is in metres, so this sets its true length. */
  grow?: Readonly<Record<string, Vec3>>;
  /** 0 (cloth) .. 1 (plates): how much of the picture is hard plate. Materials add to it. */
  plate: number;
  /** Hands it takes (`ItemDef.hands`). */
  hands?: 2;
  /** Held this share of the way up from its foot (`ItemLook.grip`). */
  grip?: number;
}

/** What gear can be made of. */
export interface GearMaterialDef {
  /** Word in the name ("iron helm"). */
  name: string;
  family: string;
  /** The physical material (fire, rot…) the piece is made of. */
  material: MaterialId;
  tint: number;
  /** Multiplier on protection when worn and on harm when swung. */
  power: number;
  weight: number;
  durability: number;
  value: number;
  resist: Partial<Record<DamageKind, number>>;
  /** How common it is to find (relative weight). */
  rarity: number;
  /** 0..1 plates in the picture. */
  plate: number;
  /** What it is worked from (one per kg of the piece), at which workplace, the Craft level it needs and what else goes into every piece; none, it cannot be made. */
  worked?: { item: ItemId; at: string; level?: number; needs?: readonly { item: ItemId; count: number }[] };
  /** What it is mended with, and where, when that is not what it is `worked` from (or it cannot be made). */
  mends?: { item: ItemId; at: string };
  /** Cloth in a side's colours: whoever wears it is taken for one of theirs. */
  side?: string;
  /** Its texture, in the item picture and worn on a body: 'cloth', 'skin' (leather), 'metal'. */
  surface: Surface;
}

/** How well a piece was made. */
export interface GearQualityDef {
  /** Word in the name; empty for ordinary work. */
  name: string;
  /** Its step on the ladder of how well a thing is made (ordinary 0): plain goods carry the same ladder as a grade mark. */
  rank: number;
  power: number;
  durability: number;
  value: number;
  /** 0..1 shine in the picture. */
  sheen: number;
  /** How common it is to find (relative weight). */
  rarity: number;
  /** Only ever comes from a maker's hands: never rolled unless a roll names it. */
  made?: true;
}

/**
 * A magic laid into a piece. A new enchantment is one entry: what it adds to every blow struck
 * with it, what it turns aside when worn, and the words and glow it gives.
 */
export interface EnchantDef {
  /** Words after the name ("Iron sword of embers"). */
  name: string;
  /** Which slots it can be laid into (missing = any). */
  slots?: readonly GearSlot[];
  /** Held: extra effects on whatever it hits, scaled with the blow. */
  hit?: Effect[];
  /** Worn: extra multipliers on harm by kind. */
  resist?: Partial<Record<DamageKind, number>>;
  /** Multipliers on power and durability (missing = ×1). */
  power?: number;
  durability?: number;
  /** Held: multiplier on the weapon's knockback (missing = x1); huge shoves belong to gear like this. */
  push?: number;
  value: number;
  /** Colour of the glow in its picture. */
  glow: number;
  rarity: number;
  /** What is bound into a piece at an altar to give it this: a rune stone, or anything that carries the harm itself. */
  binds?: ItemId;
}

/** Numbers a make dial can bend (multipliers): fighting numbers when held, protection when worn, and the piece itself. */
export type GearStatKey = 'damage' | 'reach' | 'speed' | 'push' | 'weight' | 'durability' | 'armor' | 'value';

/** One way a pick dial can come out. */
export interface GearMakeOption {
  /** Word in the name ("bearded iron axe"). */
  word?: string;
  /** Swaps the dial's art piece 'item.<piece>' for 'item.<piece>.<this option's key>'. */
  swap?: boolean;
  /** Features switched on in its picture and where it is worn (content/itemWornArt.ts). */
  features?: readonly string[];
  stats?: Partial<Record<GearStatKey, number>>;
  /** Strikes with this kind of harm instead of its form's (a broad arrowhead cuts, a blunt one bruises). */
  kind?: DamageKind;
  /** Effects on whatever it strikes (barbs make wounds bleed). */
  hit?: readonly Effect[];
  /** How common it is (default 1). */
  rarity?: number;
}

/**
 * A way a piece can be made, rolled per piece and carried in its id (`~<make>`), whatever its
 * material, quality or wear. Either a number from -1 to 1 (0 when plain) that multiplies each stat
 * by 1 + v·k and stretches art pieces by 1 + v·k along [forward, up, side], or a pick among options
 * (the first is the plain one).
 */
export interface GearMakeDef {
  forms: readonly string[];
  scale?: { stats?: Partial<Record<GearStatKey, number>>; grow?: Readonly<Record<string, Vec3>>; words?: readonly [string, string] };
  pick?: { piece?: string; options: Readonly<Record<string, GearMakeOption>> };
}

export interface GearTables {
  regions: Readonly<Record<BodyRegionId, BodyRegionDef>>;
  /**
   * The hands on the paperdoll, and how a creature holds an item at its 'hand' part: `tilt` degrees
   * forward, `length` metres per metre the item is long in the world (drawn size only, never reach), gripped `grip` of the way up.
   */
  hand: { name: string; at: readonly DollBox[]; hold: { tilt: number; length: number; grip: number } };
  forms: Readonly<Record<string, GearFormDef>>;
  materials: Readonly<Record<string, GearMaterialDef>>;
  qualities: Readonly<Record<string, GearQualityDef>>;
  enchants: Readonly<Record<string, EnchantDef>>;
  /** Ways a piece can be made (blade length, guard shape, helm cut…), independent of tier and wear. */
  makes: Readonly<Record<string, GearMakeDef>>;
  /** Tuning shared by every system that touches gear. */
  rules: {
    /** Armour that is worn down to nothing still gives this share of its protection (the rest depends on wear left). */
    worn: number;
    /** A blow of this much harm wears a piece by one more hit. */
    heavyBlow: number;
    /** A traveller's piece worn down past this share of its durability is noticed: `warnText` ({item}). */
    warn: number;
    warnText: string;
    /** Chance a piece worn by a creature is dropped when it dies. */
    dropChance: number;
    /** Wear a dropped piece has left, as a share of its durability. */
    droppedWear: readonly [number, number];
    /** Worn below this share a piece is `Battered` and counts as scrap of its material (tag `scrap <material>`), to be melted or cut up (gearRecipes.ts). */
    scrap: number;
    /** Chance a rolled piece carries an enchantment. */
    enchantChance: number;
    /** Each strength above the first adds this share to an enchantment's numbers; `strongest` is the most a piece holds. */
    enchantStep: number;
    strongest: number;
  };
}

/** Asks for a piece of gear to be made at random: anything left out is picked by rarity. */
export interface GearRoll {
  /** A body part, or HAND_SLOT for something to swing. */
  region?: GearSlot;
  form?: string;
  /** Material families or material ids to choose from. */
  materials?: readonly string[];
  /** Quality ids to choose from. */
  qualities?: readonly string[];
  /** Chance of an enchantment (default: rules.enchantChance). */
  enchant?: number;
  /** Share of its durability left when found, from..to (default: as good as new). */
  wear?: readonly [number, number];
}

/** Garments a creature puts on when it first appears: each entry is tried on its own. */
export interface OutfitEntry {
  chance: number;
  roll: GearRoll;
  /** Comes with this in the bag when rolled (a loot table: a bow's arrows). */
  with?: string;
}

/** A request to change what a traveller wears or holds (an input, like using an item). */
/** `on`: a party member's body (entity id) instead of your own; pieces come from their bag, else from yours. */
export type WearRequest =
  /** Put a piece from the bag on (or, with `slot` HAND_SLOT, take anything from the bag into the hands). */
  | { do: 'wear'; item: ItemId; slot?: GearSlot; on?: number }
  /** Put on a piece lying in the world (it is picked up first, if within reach). */
  | { do: 'wearFrom'; entity: number }
  /** Take what is on this part of the body (or in the hands) into the bag. */
  | { do: 'remove'; region: GearSlot; on?: number };
