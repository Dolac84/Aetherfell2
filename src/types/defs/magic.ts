import type { Burst, LightDef } from './things';
import type { Color } from '../math';
import type { DamageKind, Effect } from '../effects';
import type { RuneId, SpellId, StatusId } from './ids';
import type { RuneManner } from './casting';


/** How a spell is let go: the form rune decides it (a bare spell flies as a bolt). Times are ticks. */
export type Delivery =
  | { type: 'bolt'; speed: number; gravity: number; life: number }
  /** Strikes at once along a line: the first body in the way, else where it meets a wall or the range ends. */
  | { type: 'beam'; range: number }
  /** Everything in a cone in front of the caster. */
  | { type: 'cone'; range: number; width: number }
  /** A ring bursting outwards from the caster, sparing the caster. */
  | { type: 'nova'; radius: number }
  /** Soaks into a body: its `hit` works on it every `every` ticks for `ticks`. */
  | { type: 'body'; ticks: number; every: number }
  /** Soaks into what the hand holds: its next `charges` blows (within `ticks`) carry the spell. */
  | { type: 'brand'; ticks: number; charges: number }
  /** Thrown like a bolt, it settles where it lands and bursts when a body comes within `trigger` (lasts `life`). */
  | { type: 'glyph'; speed: number; gravity: number; life: number; trigger: number }
  /** A floating wisp of the elements that follows the caster and shoots `shot` at foes within `range` every `every` ticks. */
  | { type: 'sprite'; life: number; every: number; range: number; speed: number; roam: number };

export type DeliveryType = Delivery['type'];

/**
 * A spell ready to cast. Never written by hand: content/spellcraft.ts composes it from runes.
 * Its id is the rune list, so saves, bolts and network messages carry only that string.
 */
export interface SpellDef {
  id: SpellId;
  name: string;
  /** The rune words spoken aloud, e.g. "Ign Vor Mag". */
  words: string;
  runes: readonly RuneId[];
  /** What it is made of once pairs have twisted, one entry a rune. */
  elements: readonly RuneId[];
  cost: number;
  /** Ticks of channelling before it is let go. */
  channel: number;
  /** Multiplies every effect amount (before the caster's own skill). */
  power: number;
  delivery: Delivery;
  /** How many are let go at once: aimed ones fan out, a nova echoes wider, an aura or brand reaches more friends. */
  copies: number;
  /** The area dial (1 = plain): what Wide grew. An aura reaches friends within 2.5 m per step above 1. */
  area: number;
  /** How hard it seeks a target (0 = goes where aimed). */
  seek: number;
  /** Ticks the burst keeps working where it lands (0 = once). */
  zone: number;
  /** What a sprite shoots: the same elements as a bolt. */
  shot?: SpellId;
  /** Applied to the body a bolt strikes (or each body in a cone or nova, or the imbued body). */
  hit: Effect[];
  /** Applied around the point where it bursts (or to tiles in a cone or nova). */
  burst: Burst;
  /** Spells cast by a party member never hurt the party with these. */
  friendly: boolean;
  light: LightDef;
  /** Average colour of its elements (runebook, item art). The full look is in `look`. */
  color: Color;
  /** How it looks, blended from its runes' looks (content/spellLook.ts composeLook). */
  look: SpellLook;
}

/**
 * How one layer of a spell's motes looks and moves. Every field is a plain number or colour so
 * looks can be blended: mix Ember and Frost and you get motes halfway between the two, which is
 * how every rune combination gets its own look without anyone drawing it.
 */
export interface MoteLook {
  /** Colour when a mote is born… */
  core: Color;
  /** …and the colour it fades towards. */
  edge: Color;
  /** 0 = solid flecks that cover what is behind (dust, water), 1 = pure light added to the scene (flame, sparkle). */
  glow: number;
  /** 0 = hard-edged flecks, 1 = soft puffs that thin out at the edges (smoke, mist). */
  soft: number;
  /** Size in metres at birth. */
  size: number;
  /** How fast size changes, per second: +0.5 swells like smoke, -1 shrinks like a flame. */
  grow: number;
  /** Seconds a mote lives. */
  life: number;
  /** Up or down pull in m/s²: positive rises like flame, negative falls like water or rubble. */
  lift: number;
  /** How quickly motes lose their speed, per second (0 = keeps flying, 4 = hangs in the air like a cloud). */
  drag: number;
  /** Turns per second motes curl around (wind eddies, motes of life circling). */
  swirl: number;
  /** Random flutter in m/s (crackling fire, buzzing venom). 0 = smooth. */
  jitter: number;
  /** How many motes a typical burst throws. Trails, cones and rings scale from this. */
  density: number;
  /** How fast a burst throws motes outwards, m/s. */
  spread: number;
  /** Where a burst throws them: 1 = a fountain straight up, 0 = a ball in every direction, -1 = a flat ring along the ground. */
  upward: number;
  /** Pixels in a dash drawn along each mote's flight (wind streaks, a nova's rays). 0 or 1 = a single fleck. */
  streak: number;
}

/** The whole look of a spell (or of one essence rune before mixing). */
export interface SpellLook {
  /** The main motes: the bolt's body, the burst, the wave. */
  motes: MoteLook;
  /** The same layer of each element by itself, first the leading one: where the parts show side by side instead of blended. */
  parts?: readonly MoteLook[];
  /** A quieter second layer left behind: smoke after fire, mist after frost, grit after a quake. */
  wake?: MoteLook;
  /** How many strands a bolt's trail twists into around its path (0 = one straight stream). */
  strands: number;
  /** 0..1, a fixed number from the spell's runes so each combination twists and turns its own way. */
  seed: number;
  /** Parts drawn solid to anchor the spell; every other part is see-through (content/particles.ts SPELL_OPACITY). */
  anchors?: readonly SpellPart[];
}

/** The parts a spell's motes are drawn in, each with its own see-through-ness. */
export type SpellPart = 'body' | 'strand' | 'shed' | 'wake' | 'hand' | 'burst' | 'cone' | 'nova' | 'ward' | 'beam' | 'glow' | 'gather';

/** An essence rune's own look, before it is mixed into a spell. */
export type EssenceLook = Omit<SpellLook, 'seed'>;

/**
 * How a shape or power rune bends the look of a spell. Sizes, counts and speeds multiply;
 * strands add. All optional.
 */
export interface LookTweak {
  size?: number;
  density?: number;
  spread?: number;
  life?: number;
  swirl?: number;
  jitter?: number;
  strands?: number;
  streak?: number;
}

/** What an element rune brings: the substance of the spell. */
export interface EssencePart {
  /** On whatever the spell strikes. */
  hit: Effect[];
  /** Around where it lands (or on tiles a wave or nova sweeps). */
  burst: Burst;
  /** On a body it soaks into (the Aura form). */
  ward: Effect[];
  /** Extra fall a bolt of it takes, m/s² (water and earth are heavy). */
  heft: number;
  /** Laid together with rune `with`, this one and that one twist into `into` (a hidden element). */
  twists?: { with: RuneId; into: RuneId }[];
  friendly: boolean;
  light: LightDef;
  color: Color;
  /** How its magic looks. Optional: without one, plain glowing motes in `color` are used. */
  look?: EssenceLook;
}

/** What a form rune brings: how the spell is let go. */
export interface FormPart {
  delivery: Delivery;
  /** Effect strength multiplier. */
  power: number;
  /** Burst radius multiplier. */
  radius: number;
  /** Word used in the spell's name ("Nova"). */
  noun: string;
  look?: LookTweak;
}

/**
 * What an augment rune brings: dials every form reads, so none is ever wasted. Multipliers
 * unless said. Laid twice, it counts twice.
 */
export interface AugmentPart {
  power: number;
  cost: number;
  channel: number;
  /** Areas: bursts, cones, novas, an aura's reach, a glyph's trigger. */
  area: number;
  /** Bolts, glyphs and sprites fly this much faster. */
  speed: number;
  /** Adds copies. */
  copies: number;
  /** Adds seeking. */
  seek: number;
  /** Lasting things (statuses, auras, brands, glyphs, sprites) last this much longer; above 1 the burst lingers. */
  lasting: number;
  /** Carried into a sprite's shots. */
  carried: boolean;
  adjective: string;
  look?: LookTweak;
}

/**
 * A rune: one syllable of magic. Exactly one of essence, form or augment is set. A spell is any
 * number of runes: at least one element, at most one form.
 */
export interface RuneDef {
  name: string;
  /** Spoken syllable. */
  word: string;
  /** Symbol shown in the runebook. */
  glyph: string;
  /** Aether added to the spell. */
  cost: number;
  /** Seconds of channelling added to the spell. */
  channel: number;
  /** One line for the runebook. */
  text: string;
  /** Never laid by hand: only made when two elements twist together. */
  hidden?: boolean;
  /** How it bends the caster's hand and voice (elements and augments; a form has a whole gesture, content/castGestures.ts). */
  manner?: RuneManner;
  essence?: EssencePart;
  form?: FormPart;
  augment?: AugmentPart;
}

export interface StatusDef {
  name: string;
  tags: string[];
  /** Removes these when applied. */
  cancels: StatusId[];
  /** Refused while any of these are present. */
  blockedBy: StatusId[];
  /** Repeating effects while active. 'ground' applies them to the tile underfoot. */
  every: { ticks: number; effects: Effect[]; at: 'self' | 'ground' }[];
  /** Movement speed multiplier. */
  move: number;
  /** Cannot swing, cast or think. */
  disables: boolean;
  /** Creatures run around in a panic. */
  panic: boolean;
  /** Glows (render draws this as a light). */
  light?: LightDef;
  /** Tints the sprite. */
  tint?: Color;
  /** Bits coming off the body while it lasts (render): an effects burst id, how many a second, and how fast they rise (m/s, minus falls). */
  motes?: { fx: string; rate: number; rise: number; /** Round the head only. */ top?: boolean };
  /** Takes this much more of a kind of harm while it lasts (soaked bodies conduct lightning). */
  weak?: Partial<Record<DamageKind, number>>;
  /** 0..1 how well a body with it carries harm that runs on (`rules.conduct`): soaked bodies pass a shock along. */
  conducts?: number;
  /** Locks the body rigid: its picture stops moving (frozen solid). */
  still?: boolean;
  /** Stamina comes back this many times as fast while it lasts (hungry, tired). */
  rest?: number;
  /** Healing does this many times as much while it lasts. */
  mend?: number;
  /** Its view and its aim wander this far (radians, sim/unsteady.ts): blows, shafts, spells and steps go where the body really points. */
  sway?: number;
  /** Its blows take this many times as long to get under way. */
  slows?: number;
  /** It sees this share as far (a brain's senses; a traveller's view narrows by content/screenFeel.ts). */
  sight?: number;
  /** Shut up tight: what hunts loses interest in it unless it has been hurt by it. */
  shut?: true;
  /** Round: a shove takes it as if it weighed this share, it rolls on far, and knocks down what it meets (sim/ecology/rolling.ts). */
  rolls?: number;
  /** Its feet drag: the limp's look and sound. */
  limps?: true;
  /** Taken again while it lasts, this comes on as well (a second draught on top of the first). */
  again?: { status: StatusId; ticks: number };
  /** Share of the noise it makes that gets out while it lasts. */
  quiet?: number;
  /** Share of its hearing left while it lasts. */
  ears?: number;
  /** Not a word gets out: no spell, no speech, no cry for help. */
  mute?: true;
  /** Stays while its cause does, not for a time: shown without a countdown. */
  lasting?: true;
}

/**
 * The runebook raised (input/runeDraw.ts, render/entities/viewRunes.ts): known runes float on one ring round where you
 * looked, `step` rad apart (the ring at least `least`, at most `most` rad across its radius), a gap of one step between
 * kinds. The pen links a rune it passes within `hit` rad of; it moves `pen` times the mouse's turn and stays within
 * `reach` radii. Let go of the key within `tap` s without linking and the book opens on its pages instead.
 */
export interface RuneRingRules {
  step: number;
  least: number;
  most: number;
  hit: number;
  pen: number;
  reach: number;
  tap: number;
}
