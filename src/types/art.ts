// One recipe type for every picture built from parts: creatures, people, trees, rocks, plants, props (one assembler draws them all)
/**
 * Every procedural sprite in the game is an ArtDef: a handful of solid parts (balls, boxes, cones,
 * drums) in metres, filled from colour regions at draw time. The one assembler
 * (render/entities/assembler.ts) builds, poses and paints them from 8 directions, so a new
 * creature, tree or barrel is one table entry (content/looks.ts, forms.ts, smallForms.ts, props.ts all
 * feed `Content.art`), never new drawing code.
 *
 * Coordinates are the thing's own: [forward, up, side] in metres from the middle of its foot on the
 * ground. Side is positive on its left. A part is placed one of two ways:
 * - fixed: `at` gives its spot (centre of a ball, box or drum; base of a cone). Fixed parts are the
 *   joints of things that move (`id`, `parent`, `pivot`, `stride`…): legs swing, heads lunge.
 * - grown: no `at`; growth rules (count, where on its parent, lean, turn, ranges) place copies, so
 *   one recipe gives a whole wood of different oaks. A grown part's foot is where it attaches and its
 *   top its far end (a cone's tip, the top of a ball or box). Grown parts move with the joint they
 *   grow from.
 */
import type { DamageKind } from './effects';
import type { SwingDir } from './input';
import type { DeliveryType } from './defs/magic';

export type ArtId = string;

export type Vec3 = readonly [number, number, number];

/** A fixed number, or a [low, high] range that each individual picks from. */
export type Span = number | readonly [number, number];

/** 'drum' is an upright cylinder (a barrel, a post, a torch shaft), centred like a ball or box. */
export type PartShape = 'ball' | 'box' | 'cone' | 'drum';

/**
 * Surface texture and shine. 'glow' ignores shading (eyes, embers). 'leaves' has ragged, see-through
 * edges (foliage, needles, reeds); the rest solid. What each looks like close up: content/spriteLooks.ts.
 */
export type Surface = 'smooth' | 'skin' | 'hair' | 'fur' | 'hide' | 'feather' | 'cloth' | 'leather' | 'scales' | 'shell' | 'bone' | 'metal' | 'glass' | 'clay' | 'glow' | 'leaves' | 'bark' | 'stone' | 'thatch' | 'wood';

export interface ArtPart {
  shape: PartShape;
  /**
   * Radii [forward, up, side] in metres. For a cone, `up` is its full length. When a grown part's
   * side radius is 0 it copies the forward one, so round trunks stay round when they vary.
   */
  size: readonly [Span, Span, Span];
  /** The colour region it belongs to ('coat', 'bark'), filled from the def's `colors`, or a fixed '#rrggbb'. */
  color: string;
  /**
   * A drum's radius at its foot, middle and top, as shares of `size`, in one smooth curve (a cylinder without it): a calf, a
   * waist, a bell of a skirt, a beard. Whatever is worn over it takes the same curve.
   */
  curve?: Vec3;
  surface?: Surface;
  /** Wounds: this share (0..1) of its surface is smeared in packed colour `color` (blood on a hurt limb, set when drawn). */
  stain?: { share: number; color: number };
  /** Only on individuals with this feature ('beard'); '!hat' = only on those without. A list: only when all of it holds. */
  feature?: string | readonly string[];
  /** Each copy is lighter or darker by up to this share (0.1 = ±10%). */
  shade?: number;
  /**
   * The gear slot that covers or holds at this fixed part (a body region 'head', 'torso'…, or 'hand').
   * Worn armour is drawn as a shell over every part of its region (fit from the region's data); a
   * held item is drawn at the 'hand' part. Any creature with these marks shows its gear.
   */
  wear?: string;
  /** Covered by what is worn on its region, but without the piece's own bands, plates and trims: those lie on its other parts. */
  plain?: boolean;
  /**
   * Drawn as this item's flat picture (its bag picture, always facing the viewer) instead of a solid:
   * gripped at this spot and pointing along the part's up axis, so it swings with its joint.
   */
  card?: string;
  /** Parts that grow from this one (from the last link of a chain, or a random link for `along`). */
  children?: readonly ArtPart[];

  // --- Fixed placement ---
  /** Fixed spot (see above). A part with `at` ignores the growth rules below. */
  at?: Vec3;
  /** Degrees about the side axis; positive tips the top forward. */
  tilt?: number;
  /** Degrees about the up axis; positive turns the front to the left. */
  yaw?: number;
  /** Degrees about the forward axis; positive leans the top to the left. */
  roll?: number;
  /** Also add a copy on the other side (side, yaw and roll mirrored; half a stride out of step); 'only' that copy, not this one. */
  mirror?: boolean | 'only';
  /** Hangs or stands plumb from its pivot whatever the limb holding it does (a walking stick, a robe's skirt). */
  plumb?: boolean;

  // --- Joints (fixed parts of things that move) ---
  /** Name so other parts can hang from it. */
  id?: string;
  /** Moves with this part (eyes and ears with the head, a hand with the arm). */
  parent?: string;
  /** The joint it swings about (hip, shoulder, neck). Defaults to `at`. */
  pivot?: Vec3;
  /**
   * Swings while walking: degrees each way, and where in the stride (0..1) it is furthest forward.
   * `lift` (metres) raises it while it swings forward, so a step shows from the front and back too.
   * `fold`: it only bends one way, folding back by `swing` when furthest forward (a knee, an elbow).
   * `roll`: it beats about the forward axis instead, from rest out to twice `swing` and back (a wing).
   */
  stride?: { swing: number; phase: number; lift?: number; fold?: boolean; roll?: boolean };
  /**
   * Its role in body moves (content/moves.ts): 'arm' (the limb that strikes or throws), 'fore' (its
   * far half), 'off' and 'offFore' (the other arm), 'torso', 'head', 'neck' (a beast that bites).
   */
  act?: string;
  /** Swing (degrees) while resting: a wagging tail, a breathing chest. */
  idle?: number;
  /** Rises this many metres (with what hangs from it) once each cycle of whatever the body is doing: breathing. */
  breath?: number;
  /**
   * Cloth or hair the air moves (the wind and the body's own motion through it, render/entities/bodyCues.ts): it leans
   * `drag` degrees downwind per m/s of air past it (at most `most`) and flutters `flutter` degrees per m/s round each cycle.
   * `fore`: how far (degrees) it can blow forward, where it hangs behind the body and the body stops it (default `most`).
   */
  flow?: { drag: number; flutter: number; most: number; fore?: number };

  // --- Growth (parts without `at`) ---
  /** How many copies grow (default 1). */
  count?: Span;
  /** Each copy grows with this chance (0..1, default 1). */
  chance?: number;
  /** Where copies sprout on the parent: its foot, its top (default), or somewhere `along` it. Top-level parts grow from the ground in the middle. */
  on?: 'foot' | 'top' | 'along';
  /** For `on: 'along'`: how far up the parent (0 = foot, 1 = top). */
  along?: Span;
  /** Metres out from the parent's axis (or the middle): stones in a ring, leaf clumps round a crown. */
  spread?: Span;
  /** Degrees away from the parent's up direction (0 = straight on, 90 = straight out sideways). */
  lean?: Span;
  /** Extra degrees of turn about the parent's axis. Copies are already spaced evenly around it, with a little jitter. */
  turn?: Span;
  /** Metres along its own up direction before it starts (negative sinks it into the parent or the ground). */
  lift?: Span;
  /** Metres straight up from where it sprouts, before leaning: a well's roof over its posts. */
  raise?: Span;
  /** false: copies all face one way (random per individual, plus `turn`) and are moved by `offset`: logs in a woodpile. */
  around?: boolean;
  /** Extra shift of each copy in the parent's [forward, up, side] metres. */
  offset?: readonly [Span, Span, Span];
  /**
   * Grows end to end this many times, each link smaller and bent a little more: a crooked trunk, a
   * stack of fir tiers. `step` is the share of a link's height before the next starts (default 0.9).
   */
  chain?: { readonly links: Span; readonly shrink: Span; readonly bend: Span; readonly step?: number };
  /** Keeps its parent's facing exactly (no random turn, copies spaced exactly evenly): a lid on its chest. */
  align?: boolean;
}

export interface GaitDef {
  /** Metres covered by one full stride (both legs). Longer strides animate slower at the same speed. */
  stride: number;
  /** How far the body rises during a stride (metres). */
  bounce: number;
  /** Bounds along in one arc per stride (toads, rabbits) instead of a rise per footfall. */
  hop?: boolean;
  /** Rocks side to side (degrees) onto each planted foot: a walk read from the front or back. */
  sway?: number;
}

export interface ArtDef {
  /** Item pieces drawn in their own units: the thing's true longest side in metres (its loose sprite on the ground is drawn that big). */
  metres?: number;
  /** Pixels per metre (default 10). Higher is finer (trees ≈ 8, creatures ≈ 18, small things ≈ 16). */
  ppm?: number;
  /**
   * Colour regions and the colours each may take: '#rrggbb' or '@palette' (content/palettes.ts).
   * Every individual or placed copy picks its own, laid over the shared picture when drawn.
   */
  colors: Readonly<Record<string, readonly string[]>>;
  /** Colour slots that turn with the year, each by a row of content/year.ts TURNS (its colour, and the share of it that is there at all). */
  turns?: Readonly<Record<string, string>>;
  /** Optional features and the chance (0..1) an individual has one. */
  features?: Readonly<Record<string, number>>;
  /**
   * Styles, one of each group per individual, by weight, as the feature `<group>.<style>` (hair.long). A group named as a feature
   * is only picked by those who have it (beard.full by the bearded); any style a dress names is kept instead.
   */
  styles?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  parts: readonly ArtPart[];
  /** How many different shapes are built (default 6). Each placed thing is one of them, in its own colours. */
  variants?: number;
  /** Sides it is drawn from (1..16): default 8, or 16 for a still thing standing in the world; 1 for things that look the same from everywhere. */
  views?: number;
  /** Still things standing in the world: how many of the look-down views (LOW_VIEW.bands, 1..4, default all) it has; 1 keeps it level. */
  above?: number;
  /** Stands still as you walk round it: near the eye it is one solid set of pixels, each at its own place, not a picture (render/entities/bodyPoints.ts, raycaster/stillness.ts). */
  still?: boolean;
  /** Each placed one is this much bigger or smaller at most (0.15 = ±15%). */
  vary?: number;
  /** It walks: animated walk/rest/attack poses, and it faces where it goes. */
  gait?: GaitDef;
  /** The whole body leans forward (degrees) and lunges (metres) as it strikes; each move says how much of it. */
  attack?: { lean: number; lunge: number };
  /** Each shape is stretched by its own pick: `tall` up, `wide` forward and sideways (lanky, stocky, hulking). */
  build?: { tall: Span; wide: Span };
  /** The whole thing tips its top forward by this many degrees: a sword lying corner to corner in its picture. */
  tilt?: number;
  /** How an item's picture shows its wear (blows taken over its durability), so you can see when it is about to break. */
  worn?: WornLook;
}

/**
 * Wear marks on an item picture, each by colour slot and growing from `from` (share of durability used) to fully worn:
 * `rust` blotches (stain colour), `nicks` bitten out of the slot's outline, `cracks` dark jagged lines running `across`
 * the piece from its outline or `along` it, `bend` turns everything in the slots beyond `at` (share of its length) by up to `deg`.
 */
export interface WornLook {
  rust?: { slots: readonly string[]; color: string; share: number; from: number };
  nicks?: { slots: readonly string[]; share: number; from: number };
  cracks?: readonly { slots: readonly string[]; count: number; length: number; way: 'across' | 'along'; from: number }[];
  bend?: { slots: readonly string[]; at: number; deg: number; from: number };
}

/** A joint's turn in degrees: [tilt, yaw, roll] as on ArtPart. */
export type Turn = readonly [number, number, number];

/** Every body move: the four swings and the throw. */
export type MoveId = SwingDir | 'throw';

/** What a body is doing that its picture can show, read from its own state (render/entities/bodyCues.ts): any body, player or not. */
export type BodyCue = 'moving' | 'airborne' | 'swimming' | 'gliding' | 'climbing' | 'casting' | 'working' | 'sidestep' | 'fighting' | 'manning' | 'reeling' | 'crouching' | 'yielding' | 'bound' | 'laden' | 'riding' | 'sleeping' | 'aged' | 'lame' | 'winded' | 'doubting' | 'cowed' | 'shouting';

/**
 * A body state seen from outside (content/postures.ts). It shows on a body carrying every role it lists, when every cue in
 * `when` holds; the first such row wins (a swing, a throw or being knocked down win over all). Each role's joint passes
 * through `roles` turns spread evenly round one cycle, blended between; joints with no role listed keep their walking
 * swing times `stride`. `over`: it turns only its own roles, laid over whatever the rest of the body is doing.
 */
export interface PostureDef {
  when: readonly BodyCue[];
  /** Not while any of these hold. */
  unless?: readonly BodyCue[];
  over?: boolean;
  /** Shown only by a body manning a fitting whose `stance` (or its post's) is this (cue 'manning'). */
  stance?: string;
  /** Shown only while gathering or letting go a spell of this form; `big`: of a spell with a big way about it. */
  cast?: { form: DeliveryType; phase: 'gather' | 'loose'; big: boolean };
  /** Pictures round one cycle. */
  frames: number;
  /**
   * What moves it round its cycle, `pace` of it per cycle: seconds ('time'), metres walked ('ground') or climbed
   * ('height'); 'cast': how far the spell in hand is gathered or let go (no loop); 'rise': vertical speed, `pace` m/s rising at the first picture to `pace` falling at the last (no loop).
   */
  drive: 'time' | 'ground' | 'height' | 'rise' | 'cast';
  pace: number;
  roles: Readonly<Record<string, readonly Turn[]>>;
  stride?: number;
  /** The whole body tipped forward (degrees) about `at` of its height, and raised (metres), per key like the roles. Lowered, it comes down no further than onto the ground, unless its feet hang (`hangs`: on a mount). */
  tilt?: readonly number[];
  at?: number;
  rise?: readonly number[];
  hangs?: boolean;
  /** The stroke of its cycle, heard and seen. A row with one keeps time from when the act (or sleep) began, so all three agree. */
  beat?: BeatDef;
}

/** Falls once a cycle (or every `every`), `at` of the way through it; only `share` of bodies are heard (a snorer). */
export interface BeatDef {
  at: number;
  every?: number;
  share?: number;
  /** A knock of this stuff (the act's own `of` wins), as a blow of `weapon` would. */
  sound?: { hit: string; strength: number; mass: number; weapon?: DamageKind };
  /** A cry in its own voice. */
  voice?: VoicedBeat;
  /** A burst (content/effects.ts) `ahead` and `up` metres from its feet; tinted to `of`. */
  motes?: { burst: string; ahead: number; up: number };
}
export type VoicedBeat = 'effort' | 'sob' | 'laugh' | 'snore' | 'yawn' | 'wail' | 'gasp';

/**
 * A body move. Each joint with an `act` role passes through three key turns: wound up (and held
 * while charging), the release (the blow lands, the item leaves the hand) and the follow-through.
 * The sim's own timing picks the moment (charge, swing.strikeAt, swing.recover), so the picture
 * lands with the blow at any weapon speed. Roles a body does not have are skipped.
 */
export interface MoveDef {
  roles: Readonly<Record<string, { windup: Turn; strike: Turn; follow: Turn }>>;
  /** Share of the body's `attack` lean and lunge at wind-up, release and follow-through. */
  body: readonly [number, number, number];
  /** Seconds it plays when the sim has no timing for it (a throw leaves the hand at once). */
  time?: number;
}

/**
 * What one individual's own circumstances lay over its recipe: a job's clothes (a smith's apron, an
 * elder's beard), or an item's material, quality and numbers (steel colour, a gem, a longer blade).
 */
export interface DressDef {
  /** Replaces the def's choices for these colour slots. */
  colors?: Readonly<Record<string, readonly string[]>>;
  /** Always has these features. */
  features?: readonly string[];
  /** Never has these features. */
  without?: readonly string[];
  /** Stretched along [forward, up, side] (a long spear, a heavy axe head). Default [1, 1, 1]. */
  stretch?: Vec3;
  /** The texture of every part in these colour slots: an armour shell is cloth, leather or metal by its material. */
  surfaces?: Readonly<Record<string, Surface>>;
}
