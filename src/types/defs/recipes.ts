// Shapes for gathering, recipes and hauling: what broken stuff yields, a recipe row, a hitch, and their world-wide numbers
import type { SkillId } from '../player';
import type { ItemId, LootId, MaterialId, ThingId } from './ids';
import type { ItemCategory } from './items';

/** What breaking a kind of stuff drops (a material's or a tile's own): a loot table rolled where it gave way. */
export interface YieldDef {
  loot: LootId;
  /** The tool kind (an item's `tool`) that gathers it well: blows land harder and the whole yield drops. */
  tool: string;
  /** Grows by gathering it. */
  skill: SkillId;
  /** Share of each stack still dropped without the right tool (default `rules.gather.without`; 0 = nothing). */
  without?: number;
  /** It comes out in grades (crude..masterwork marks), rolled from here plus skill and the tool's own quality: richer veins lower down. */
  grade?: number;
  /** It only has this while the year does (a row of content/year.ts TURNS: 'fruit', 'bloom'): as much of it as shows on the plant. */
  turn?: string;
}

/** One input of a recipe: an item, or anything carrying a tag ("any hide"). */
export interface RecipeTake {
  item?: ItemId;
  tag?: string;
  count: number;
}

/** A recipe: stuff in the bag turned into new stuff over real seconds, with a tool and a skill. */
export interface RecipeDef {
  name: string;
  takes: readonly RecipeTake[];
  /** An item into the bag, or a thing set down in front of you. */
  makes: {
    item?: ItemId;
    thing?: ThingId;
    count?: number;
    /** A cell of the 3D layer laid where you look (`shape`, default cube, turned to face you; `tall` cells stacked up), or with `ground` the ground tile paved. */
    tile?: string;
    shape?: string;
    tall?: number;
    ground?: boolean;
    /** A building (a `structures` recipe) raised in front of you, its door toward you: a kit. */
    structure?: string;
    /** Mends the hull of the craft you stand on or by where this stuff is gone from it, load after load while there is more to do. */
    hull?: MaterialId;
  };
  /** A tool kind that must be in the hands or the bag. */
  tool?: string;
  skill: SkillId;
  /** Least level of `skill` it needs (default 1). */
  level?: number;
  seconds: number;
  /** Needs a fire close by (a lit spot or a thing that burns what touches it). */
  heat?: boolean;
  /** A workplace kind (a thing's `workplace`) that must stand close by: 'bench', 'forge', 'anvil'... */
  at?: string;
  /** Comes out crude..masterwork (gear by its quality, other goods by a grade mark): rolled from skill over `level`, what it is made from, the workplace and its neighbours, the tool and the pace (content/craftGrade.ts). */
  grade?: boolean;
  /** Mends the worn piece in your hands with one of its material's `worked` item, at that workplace (no other inputs). */
  mend?: boolean;
  /** Binds a rune stone from the bag into the held piece: each shard (tag 'shard') bound adds strength (as many as chosen, `make.shards`, else all it can take); may misfire. */
  enchant?: boolean;
  /** One craft with every other recipe of this lore (a gear material, by id): learning any of them teaches them all. */
  lore?: string;
  /** Learned by having touched every input (default true); false: only from a teacher, notes, or watching it made. */
  discover?: boolean;
}

/** Pulled behind a body on wheels (a cart): it follows `gap` m back, and drags by its load and the ground. */
export interface HitchDef {
  gap: number;
  /** Slowing per kg of cart and load (times the ground material's `roll`). */
  drag: number;
  /** Farther than this from the puller (stuck at stairs, a wall, deep water) and it comes loose. */
  loose: number;
}

export interface GatherRules {
  /** Blows with the yield's tool hit its stuff this much harder. */
  toolStrike: number;
  /** Wear a tool takes striking its own stuff, as a share of a plain blow's. */
  toolWear: number;
  without: number;
  /** Chance per skill level above 1 of one more of each stack. */
  perLevel: number;
  /** Skill experience per yield. */
  xp: number;
  /** For graded yields: grade steps per skill level above 1. */
  grade: number;
}

export interface CarryRules {
  /** Load (kg) before you slow: base + might and Labour levels. */
  base: number;
  perMight: number;
  perLabour: number;
  /** Labour experience per second walking while loaded past half the limit or pulling. */
  xp: number;
}

export interface CraftRules {
  /** Metres from where you began before the work pauses. */
  reach: number;
  /** Skill experience per second of work. */
  xp: number;
  /** Each level above the recipe's makes it this share quicker (at most half). */
  faster: number;
  /** Metres around you a fire or a workplace counts for `heat` and `at` recipes. */
  heatReach: number;
  /** Seconds spent watching a crafter at their workplace that teach you one of their recipes. */
  watch: number;
  /** Metres your gaze reaches when laying a cell; metres ahead a kit's door stands. */
  placeReach: number;
  kitDistance: number;
  /** Ticks of work between one stroke and the next (the tap, saw or hammer you hear and the dust you see). */
  stroke: number;
  /** Holding the button down lays the held piece again every `lay` ticks where it can go (the first repeat waits twice as long). */
  lay: number;
  /** A kit's frame rises `cells` cells a stroke for each pair of hands standing within `reach` m of its ground. */
  raise: { cells: number; reach: number };
  /** Half-metre cells of a hull one load of a stuff mends (never more than one part in `loads` of all she has of it), and how near its hull you must be. */
  patch: { reach: number; loads: number; cells: Partial<Record<MaterialId, number>> };
  /**
   * Graded work: a grade step for each `perLevel` levels over the recipe's, plus the mean quality of the inputs taken times `inputs`,
   * the tool's quality times `tool` (`worn` when below `below` of its blows), `kin` for each other kind of workplace at hand (at most `kinMost`),
   * `battered` when the workplace is below `below` of its health, and the pace's `grade`; then rolled `spread` either way.
   */
  grade: { perLevel: number; inputs: number; tool: number; worn: { below: number; grade: number }; kin: number; kinMost: number; battered: { below: number; grade: number }; spread: number };
  /** How carefully you work (`make.pace`): time taken and grade steps (none chosen = steady). */
  paces: Readonly<Record<string, { name: string; time: number; grade: number }>>;
  /** Enchanting misfires (the rune bursts) by this chance, plus per strength, less per level of skill above the recipe's; the burst grows `burst` a shard. Only the rune and one shard are lost. */
  misfire: { base: number; perStrength: number; perLevel: number; radius: number; burst: number };
}

/** What a recipe makes, as the making window groups it. */
export type CraftMakes = 'item' | 'thing' | 'tile' | 'ground' | 'structure' | 'hull';

/**
 * A dropdown heading in the making window. A recipe sits under the first group whose every given rule it meets
 * (inside one list, any entry will do); a group with no rules takes whatever is left.
 */
export interface CraftGroupDef {
  name: string;
  makes?: readonly CraftMakes[];
  /** The made item's category. */
  category?: readonly ItemCategory[];
  /** A trait on the made item or thing ('light', 'workplace', 'armour'...). */
  has?: readonly string[];
  /** A recipe flag. */
  work?: readonly ('mend' | 'enchant' | 'grade')[];
}
