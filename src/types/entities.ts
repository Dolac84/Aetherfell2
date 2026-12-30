// Entity and its components
import type { SceneKind } from './scenes';
import type { Score } from './scores';
import type { Bond } from './stances';
import type { HornCall, TemperState } from './temper';
import type { Vec2 } from './math';
import type { ItemStack } from './items';
import type { SwingDir, ThrowAim } from './input';
import type { BehaviourKind, Errand, FactionId, ItemId, MaterialId, SpellId, StatusId, ThingId } from './defs';
import type { Chat, News, NpcData } from './npc';
import type { PlayerData, Sheet } from './player';
import type { BodyRegionId } from './gear';
import type { ControlData, CraftData, RideData, TetherData } from './craft';
import type { CastData } from './fish';
import type { CrewData } from './crew';
import type { PassageRef } from './structures';
import type { DamageKind, EffectTarget } from './effects';

export interface SwingState {
  /** The named way nearest `angle` (which picture the body plays). */
  dir: SwingDir;
  /** The swing's analog angle (radians, screen space, see SwingDir); its numbers blend the two ways beside it. */
  angle: number;
  /** Ticks since the swing started. */
  t: number;
  /** Tick on which the blow lands. */
  strikeAt: number;
  /** Total ticks until another action is possible. */
  recover: number;
  struck: boolean;
  /** How wound-up it was when let go, 0 (a tap) .. 1 (fully charged). */
  power: number;
  /** Creatures: where the blow was aimed as it was let go (`yaw` off the way it faces, `lift` above level); travellers strike where they look. */
  aim?: { yaw: number; lift: number };
  /** How many blows came before this one in an unbroken chain (none: the first). */
  chain?: number;
}

/** A blow being wound up: the button is held (or the creature is gathering itself) before the swing is let go. */
export interface ChargeState {
  /** Direction the swing will take (follows the view until it is let go): the nearest named way and the analog angle. */
  dir: SwingDir;
  angle: number;
  /** Players: where the view looked when the blow began; the swing goes the way the view has been dragged from it. */
  look?: { yaw: number; pitch: number };
  /** Ticks held so far. */
  t: number;
  /** Creatures let go by themselves after this many ticks (players: 0, they let go with the button). */
  hold: number;
  /** Reached full strength (the cue has been given). */
  full: boolean;
  /** Begun by cutting the last swing short: how many blows came before it in the chain. */
  chain?: number;
}

export interface ActorData {
  /**
   * What is in the hands (the paperdoll's hand slot): any item, or null for the natural weapon from
   * the definition. Whatever it is gets swung; how worn it is rides in its id (`id@wear`).
   */
  weapon: ItemId | null;
  /** Put away at the hip (R swaps it with what is in the hands). */
  sheathed?: ItemId | null;
  /** The bag: everything carried but not worn or held. Players and creatures alike; it all drops when a creature dies. */
  inventory: ItemStack[];
  swing: SwingState | null;
  /** Direction currently guarded, or null if not blocking. */
  guard: SwingDir | null;
  /** Tick the guard went up — guarding just before a hit is a parry. */
  guardSince: number;
  /** Side the guard is held toward (radians on screen like a swing: 0 right, PI/2 down); null or missing = held straight. */
  guardAngle?: number | null;
  /** Asks to get on a mount (its id), or off the one under it (-1): sim/rpg/riding.ts. */
  wantRide?: number | null;
  /** In the saddle: the way it steers its mount, as a share (0..1) of the mount's pace. */
  reins?: Vec2;
  /** Crouched low (rules.crouch): shorter, slower, quieter, harder to see. */
  crouch?: boolean;
  /** Things that want this actor dead stay mad for a while. */
  lastAttacker: number | null;
  onGround: boolean;
  /** Holds itself up in the air (a flyer flying or landing): no gravity until it perches, or is stunned and drops. */
  aloft?: boolean;
  /** Set by a controller (AI) to ask for a swing at this analog angle (see SwingDir); melee consumes it. */
  wantSwing: number | null;
  /** The tick until which a controller (AI) holds the rod's pull: winding up a cast, striking, hauling (sim/ecology/angling.ts). */
  pullTill?: number;
  /** The rod in hand: pulled on last tick, ticks a cast has been wound up, the float out on the line. */
  line?: { was: boolean; held: number; float?: number };
  /** Blood on them, 0..1, by the piece it lies on (its id) or the bare part (sim/looks.ts). */
  stains?: Record<string, number>;
  /** Set by a controller to raise or lower a guard. */
  wantGuard: boolean;
  /** Set by a controller with `wantGuard`: the side to hold it toward (null = straight). */
  wantGuardAngle?: number | null;
  /** Set by a controller together with `wantSwing`: ticks to wind the blow up before letting it go (0 = a quick one). */
  wantCharge?: number;
  /** Set by a controller: how far above level (radians) a launcher in hand looses (a player's comes from the look). */
  aimLift?: number;
  /** A blow being wound up. */
  charge?: ChargeState | null;
  /** Stats, skills, stamina, aether and runes: the same sheet for travellers and everyone else (types/player.ts). */
  sheet: Sheet;
  /** Ticks until a creature's brain may start another spell. */
  castCooldown?: number;
  /** A spell soaked into this body, pulsing on it. */
  aura?: Imbue;
  /** A spell soaked into what this body holds: its blows carry it. */
  brand?: Imbue;
  /** Set by a controller (AI) to start channelling the prepared spell, as a player's cast key does. */
  wantCast?: boolean;
  /** Set by a controller (AI) to throw an item from the bag; the same throw a player makes (sim/rpg/throwing.ts). */
  wantThrow?: ThrowAim | null;
  /** Set by a controller (AI) to pick up this loose item into the bag, the same pick-up a player makes. */
  wantPick?: number | null;
  /** Set by a controller (AI) to drink or eat this item from the bag (its `use` effects), the same use a player makes. */
  wantUse?: ItemId | null;
  /** An item with a `channel` being read or worked: used when `t` reaches it, lost if hurt (`hp` at the start). */
  using?: { item: ItemId; t: number; hp: number; /** The place picked for it to lead to (ItemDef `picks`). */ to?: { realm: string; x: number; y: number } };
  /** Playing the instrument in its hand (ItemDef `plays`; sim/social/tunes.ts). */
  playing?: true;
  /** What it is briefly at with its hands and voice (sim/acting.ts): a posture row's `stance`, begun at `since`, held where it stands until `until`; `of` the stuff it works, `item` what it holds for it in place of its weapon; `says`: the call a horn at the lips is about to sound. */
  act?: { stance: string; since: number; until: number; of?: MaterialId; item?: ItemId; says?: HornCall };
  /** The big thing (crate, pot, barrel) carried in both hands, if any. Players and creatures alike. */
  holding: number | null;
  /** The cart (entity id) hitched behind, if any. */
  towing?: number | null;
  /** A recipe being worked: done when `t` reaches its time; paused away from (`x`,`y`), broken off if hurt; `for` whom it was ordered. */
  working?: { recipe: string; t: number; x: number; y: number; hp: number; for?: number; /** Silver taken for the order (`for`). */ paid?: number; inputs?: number };
  /** A kit's frame going up (sim/rpg/raising): cells still to lay (x, y, z, shape, material in fives, lowest first), furniture set in once its floor is laid, its ground `x0`..`x1`, `y0`..`y1` from level `z`. */
  raising?: { name: string; cells: number[]; things: { thing: string; x: number; y: number; z: number; angle: number }[]; x0: number; y0: number; x1: number; y1: number; z: number };
  /** Where the building piece in the hands would go now and whether it can (`ok`): the cell, ground tile or thing spot (`x`,`y`,`z`) and its quarter turn; a kit's cells run `x`..`x1`, `y`..`y1`. Drawn as its ghost. */
  aim?: { recipe: string; ok: boolean; x: number; y: number; z: number; turn?: number; x1?: number; y1?: number };
  /** Set by a controller to lift this thing in both hands (sim/rpg/carrying.ts). */
  wantLift?: number | null;
  /** Set by a controller to heave what it carries (`power` 0 sets it down at its feet). */
  wantHeave?: { yaw: number; lift: number; power: number } | null;
}

/**
 * How a creature is moving right now. Behaviours (sim/ai/behaviours.ts) choose one; the steering
 * in sim/ai carries it out. Audio and music read it to tell when something is chasing you.
 */
export type AiMode = 'idle' | 'wander' | 'graze' | 'chase' | 'flee' | 'goto' | 'run' | 'attack' | 'cast' | 'spar' | 'fly' | 'land' | 'ram' | 'rush';

/** Lying down to sleep, anybody: which bed (null: the ground), since when, where they stood before, and when the next hour of it counts. */
export interface Lying {
  bed: number | null;
  since: number;
  hour: number;
  /** Where they stood before, from the bed as it is turned (a bunk aboard moves with its ship): along it, across it, up from it. */
  off?: { x: number; y: number; z: number };
  /** On the far side, with someone in it already. */
  over?: true;
}

export interface AiData {
  mode: AiMode;
  /** The behaviour from the creature's brain that chose the current mode (handy for debugging). */
  doing?: BehaviourKind;
  target: number | null;
  goal: Vec2 | null;
  /** Ticks until the next decision. */
  think: number;
  home: Vec2;
  /** It strings webs: when it last laid one, and where the next goes. */
  spun?: { at: number; next?: { x: number; y: number; angle: number } };
  /** Waypoints still to walk after `goal`, from the path finder (sim/ai/paths.ts); dropped when another plan takes over. */
  path?: Vec2[];
  /** Where that found way is meant to lead in the end (it may stop short when the way is long). */
  aim?: Vec2;
  /** Ticks spent pressing on towards a goal without getting anywhere (caught on a wall corner, a low beam): past a second and a half it plans again from here. */
  stuck?: number;
  /** Where it stood when `stuck` started counting (how far it really moved since, not how hard it pushed). */
  held?: Vec2;
  /** A spot close by that it was held fast trying to reach (inside a wall, past a shut door): it waits near it instead of pushing at it again until tick `until`. */
  balk?: { x: number; y: number; until: number };
  /** On a raid (content/raids.ts): until tick `until` it makes for its mark (`prey`, the traveller it waylays, else its home), then off to `off`; `fire` is what it means to set alight; with `take` it is here for the goods and leaves the street to the others; `horn`: it bears the band's, `of` how many they set out, `blew` the last call. */
  raid?: { horn?: { of: number; blew?: HornCall }; until: number; off: Vec2; prey?: number; fire?: { x: number; y: number; z: number }; robbed?: number; kick?: number; take?: boolean };
  /** Stolen goods on its back (also in its bag), seen as a sack: let fall when it gives up, or is run down badly hurt (sim/captives.ts). */
  swag?: ItemStack[];
  /** Hands tied, on a rope: held by `by` (whoever leads it, or the post it is tied to: `held`, till tick `until`). `loose`: since when the rope's end trailed. `band`: whose it was. */
  bound?: { by: number; band?: number; held?: true; until?: number; loose?: number; told?: true };
  /** Boarding on terms: leaves everyone aboard this craft be who does not strike it (sim/craft/seaChase.ts). */
  terms?: number;
  /** The beast it came on (rides far, gets down to fight), and, a beast's own note, whose it is (sim/steeds.ts). */
  mount?: number;
  keeper?: number;
  /** One of a band on the ground (sim/places/bands.ts, by id); `trek` is where its trip takes it (march walks it there). */
  band?: number;
  trek?: Vec2;
  /** The trip is a chase: they run it. */
  haste?: true;
  /** Come to trade: the person of the place it deals with, what it sells and what it buys (sim/social/visits.ts). */
  deal?: { with: number; sells: readonly ItemId[]; buys: readonly ItemId[] };
  /** Ashore after what lies at `place`, or within `reach` m of the spot `at` (sim/delving.ts): the find it is at, how long it gives it, those it gave up on; and what it has found (item ids). */
  seek?: { place: number; at?: Vec2; reach?: number; id?: number; until?: number; skip?: number[] };
  finds?: ItemId[];
  /** What travellers have warmed them by with gifts and good prices on day `day`, by who. */
  given?: { day: number; by: Record<number, number> };
  /** The day they last shared their own food with a hungry traveller. */
  treated?: number;
  /** The need they are out to ease (ai/needsWays.ts): kept to until it is half gone. */
  easing?: string;
  /** Work done by hand (sim/ai/chores.ts): reaping a crop at `x`,`y`, hauling `item` to the store `store`, fetching `n` of it from there back to the rack, or a portion of it to eat (feed). */
  chore?: { job: 'reap' | 'haul' | 'fetch' | 'feed' | 'angle' | 'make' | 'bank' | 'nurse' | 'arm' | 'stoke' | 'chop'; /** Stoke: the fire. */ to?: number; /** Chop: the tree is down, back with the wood. */ home?: true; x: number; y: number; item?: ItemId; n?: number; store?: number; got?: true; until: number };
  /** Whose purse it is after (sim/ai/filching.ts), since when, since when they have had it in sight, what it got; or done with that until `rest` (running from a blow till `off`). */
  filch?: { who: number; at: number; met?: number; got?: number; rest?: number; off?: number };
  /** Something to say that should stop a traveller (sim/scenes.ts), begun or only said the same tick. */
  speaks?: { kind: SceneKind; to: number };
  /** Standing over traveller `who` for a toll until tick `until`; the `lead` does the talking (sim/ai/demanding.ts). Those it has weighed doing so to. */
  demand?: { who: number; until: number; lead?: true; said?: true };
  asked?: number[];
  /** Lying in wait at (x, y) for traveller `who` till tick `until` (sim/ambush.ts): since when, the nearest they have come, ticks they have been looked straight at, and whether one of the traveller's own has called it out. */
  lurk?: { who: number; x: number; y: number; since: number; until: number; least: number; eyed: number; told?: true };
  /** The watch: come to traveller `who`, who owes their place (how much is only ever on its record, `PlaceBook.wanted`), until tick `until` (then fight them); `said` once it has told them. */
  arrest?: { who: number; until: number; said?: true; /** Told to take off what they wear, or to be gone from where they stand (talk.law.orders), not for a deed; defied, it costs `fine`. */ order?: 'colours' | 'grounds'; fine?: number; /** Taken for this one, whom they look like. */ as?: string };
  /** Faces they would know whatever they wear (entity ids, sim/looks.ts). */
  faces?: number[];
  /**
   * Seeing to trouble in its own place (sim/places/aftermath.ts sets it, sim/ai/tending.ts does it): a fire to put out,
   * something to go and look at, a body to bury (`name`; its grave at `gx, gy`) or a burnt spot to mend (`shape`, `tile`).
   * `at` is when it got there (work timed from it); dropped at tick `until` whatever came of it.
   */
  tend?: { job: 'douse' | 'look' | 'shelter' | 'seize' | 'bury' | 'mend' | 'sow' | 'gather' | 'ring' | 'perform' | 'watch' | 'mourn' | 'flowers' | 'meet' | 'rescue'; /** Whom it is to meet (meet) or get up off the ground (rescue, sim/rescue.ts), an entity's id. */ who?: number; /** How it stands at the job once there (a posture row's `stance`), and what it says there (a key of talk.after), if not the job's own. */ stance?: string; words?: 'wedding' | 'mourn'; place: number; x: number; y: number; z: number; until: number; at?: number; dug?: number; name?: string; gx?: number; gy?: number; shape?: number; tile?: number; said?: true; /** Mend/sow: what it takes, fetched by hand from the store `from` first (`got` once in hand). Gather: `n` of it lying about at `from`, for the store at `x, y`. Ring: `n` strokes left on the bell `from`; `hour`: it only tells the hour. */ item?: ItemId; n?: number; from?: number; got?: true; hour?: true };
  /** A pack hunter's prey and the tick it found it (`hunt.pack`): until the ring is closed, or the wait is over. */
  ringing?: { on: number; at: number };
  /** Kept off its prey by a flame's light (`hunt.shy`) since `at`, last at tick `last`: drawn off till `gone`, or `bold` enough to come in. */
  shied?: { at: number; last: number; gone?: number; bold?: true };
  /** Sitting up while their lead sleeps (sim/ai/nightWatch.ts): since when, whom they have woken the camp for, and what they have remarked on. */
  vigil?: { since: number; told: number[]; eyes?: true; bare?: true; fed?: number };
  /** The day it last went to see whose fire that was (sim/nightFires.ts). */
  lit?: number;
  /** Tick until which a hunter that made a kill goes for no new prey (`hunt.sated`). */
  fed?: number;
  /** It gave up the fight (behaviour `yield`) at tick `at` to `to`: down on its knees, its weapon thrown down. `last`: when a foe was last near. */
  yielded?: { at: number; to: number; last: number };
  /** Asleep (sim/rest.ts, behaviour `sleep`): in the bed `bed` or on the floor since tick `since`, got in from `off`; `hour` is when the next hour's rest lands. */
  asleep?: Lying;
  /** Woken by something: wide awake until this tick. */
  roused?: number;
  /** Told by the one they follow to wait (sim/social/party.ts): where, on which ship's deck, and whether lying low till the fight starts. */
  post?: { x: number; y: number; z: number; craft?: number; low?: true };
  /** Carries a light because it is dark (behaviour `light`), and until when it is fumbling for another. */
  bears?: ItemId;
  unlit?: number;
  /** Running badly hurt from this one's side (sim/routed.ts); `beaten` once it gave up to someone or got clear: it has had enough. */
  routed?: number;
  /** Nobody of that side is on its tail any more. */
  shaken?: true;
  beaten?: true;
  /** The weapon last struck from its hand or thrown down. */
  lost?: ItemId;
  /** How each traveller (by name) has hurt it: blows of each kind of harm, felt or watched for. */
  saw?: Record<string, Partial<Record<DamageKind, number>>>;
  /** It weighed giving up in this fight and would not (asked once a fight; cleared when healed past it). */
  defiant?: true;
  /** A door it opened, to shut behind it once it has gone `through` (brains with `doors`). */
  shut?: { x: number; y: number; z: number; through: boolean };
  /** The way its body faced at the end of the last step (sim/ai/gait.ts turns it toward `angle` no faster than it can). */
  yaw?: number;
  /** Flockmates it steers by in the air (ids, refreshed every few ticks). */
  flock?: number[];
  /** The hull it runs at (mode 'ram'), and whether it has drawn off far enough to come on. */
  ram?: { craft: number; on?: true };
  /** The spell it is drawing rune by rune (sim/ai/spellDrawing.ts; those done are on `sheet.drawing`), and the ticks so far. */
  draw?: { runes: string[]; t: number };
  /**
   * Its charge at `on` (sim/ai/charging.ts): warning them off, running (`dir`, straight on; `hit`: whom it has run into),
   * blown after it, or content to let them be; the stage lasts until tick `until`.
   */
  rush?: { stage: 'warn' | 'run' | 'blown' | 'content'; on: number; at: number; until: number; dir: number; hit?: number[]; /** Where it was a step ago. */ last?: Vec2 };
  /** Tick until which it leaves hulls be (a hunter of them), or lies where it is (one that basks). */
  rest?: number;
  /** Height of the perch it is coming down on (mode 'land'). */
  perch?: number;
  /** Where a loud noise or a fleeing flockmate made it jump (read by `spook`). */
  startled?: Vec2;
  /** A noise it heard but could not see the cause of, and the tick it heard it (read by `heed`); `hurt` when it, or one of its band, was hurt from there, `called` when its own side cried out or blew for it. */
  heard?: { x: number; y: number; at: number; hurt?: boolean; called?: boolean };
  /** What it last let out of its state of mind (sim/ai/temper.ts), and the tick it began its last cry at a foe. */
  temper?: TemperState;
  cry?: number;
  /** Who it has seen lately, by id: the tick it last saw them. Someone it knows is there it keeps track of all round (`rules.senses.keep`), not only ahead. */
  aware?: Record<number, number>;
  /** The print it walks to on a trail it follows (behaviour `track`): whose (`by`), left when (`print`), since when it has walked it (`at`). */
  trail?: { x: number; y: number; at: number; by: number; print: number };
  /** Which way round it circles a foe in a fight (mode 'spar': moving to a spot near the foe while facing it). */
  side?: 1 | -1;
  /** This person's own wish for each behaviour of their brain (rolled from their `mind.likes`): higher is tried first, 0 or missing never. Absent = the brain's own order. */
  likes?: Partial<Record<BehaviourKind, number>>;
  /** How this person feels about particular others (entity id -> -1..1), over what their side feels; changes with what those others do. */
  feels?: Record<number, number>;
  /** What a talker last barked about (sim/social/barks.ts): the tick, the behaviour and place it was on, if it followed the party, the loot it remarked on, when it last greeted. */
  bark?: { at: number; doing: string; place: string; follower: boolean; loot: number; greet: number; alarm?: number; /** How each traveller looked when last met. */ looks?: Record<number, { at: number; shows: string[] }> };
  /** Deeds this person saw or was told about, oldest first (sim/social/news.ts). */
  news?: News[];
  /** A conversation with another person (sim/social/chat.ts): who, whether this one leads it, what is said next and when, the topics; and whom they last talked with, when. */
  chat?: Chat;
  chatted?: { with: number; at: number };
}

/**
 * Anything that walks, fights and thinks for itself. Wolves, deer, toads and villagers are all
 * creatures: there are no separate enemy, animal or villager types, only different brains, sides
 * (factions) and optional extras such as `npc` for someone you can talk to.
 */
export type Creature = Entity & { actor: ActorData; ai: AiData };

export interface ProjectileData {
  owner: number;
  spell: SpellId;
  life: number;
  /** Strength it was cast with (spell power × the caster's skill). */
  power?: number;
  /** 'fly' until it lands; a glyph then 'rest's; a lingering burst is a 'zone'; a summoned wisp is a 'sprite'. */
  mode?: 'fly' | 'rest' | 'zone' | 'sprite';
  /** Ticks until it acts next (a zone's pulse, a sprite's shot, a glyph arming). */
  wait?: number;
}

/** A spell soaked into a body (Aura) or into what its hand holds (Brand). */
export interface Imbue {
  spell: SpellId;
  owner: number;
  ticks: number;
  power: number;
  /** Brand: blows left. Aura: ticks to the next pulse. */
  left: number;
}

export interface ContainerData {
  opened: boolean;
  /** Still locked (only for containers whose definition has a lock). */
  locked: boolean;
}

/**
 * Everything in the world that is not a tile. Fixed facts (size, material, sprite, behaviour) come
 * from the definition `def`; the entity only keeps what changes.
 */
export interface Entity {
  id: number;
  def: ThingId;
  pos: Vec2;
  /** Position at the start of the tick — render interpolates from here. */
  prev: Vec2;
  vel: Vec2;
  /** Height of the feet above sea level. */
  z: number;
  prevZ: number;
  vz: number;
  angle: number;
  hp: number;
  maxHp: number;
  faction: FactionId;
  /** Active statuses: id → ticks left. */
  status: Record<StatusId, number>;
  /** Ticks of invulnerability after a hit. */
  invuln: number;
  dead: boolean;
  /** Who is carrying this entity. */
  heldBy: number | null;
  /** Just lifted: ticks until the arms are round it, then until it is up in them (sim/physics); absent once it is. */
  hoist?: { wait: number; up: number };
  /** Pulled behind this body (a hitched cart). */
  towedBy?: number;
  /** Who last threw it (credited for what it breaks). */
  thrownBy: number | null;
  /** Something loose: whose hand it last left (a beast that eats it warms to them, sim/ai/foraging.ts). */
  gift?: number;
  /** Who lit the fire that last heated it (credited if it burns to death, and for what it sets alight). */
  litBy?: number;
  /** A loose item still burning where it fell (sim/heldReact.ts). */
  alight?: true;
  /** The launcher (a bow) that loosed it: that piece's own magic rides the shot alongside the shaft's. */
  sentBy?: ItemId;
  /** Lodged where it struck (an arrow in a wall, the ground or a body), pointing along `d` (unit, the way it flew). */
  stuck?: StuckState;
  /** A wanderer that picked something up: it never wanders off with it (it stays until someone gets it back). */
  took?: true;
  /** Ticks this entity has existed. */
  age: number;
  /** The place (location id) this belongs to: it stays while anyone is near (content rules.sites.keep). */
  site?: number;
  /** The passage a way stands in (and its level here), so its twin in the other realm can be met. */
  passage?: PassageRef;
  /** General countdown for things that rest between actions (traps). */
  cooldown: number;
  /** Ticks left of hitstop: a solid blow freezes both bodies for a moment. */
  freeze?: number;
  /** Knockback in flight (m/s): added to the body's own velocity and fading fast, so a shove is felt even by someone steering. */
  kb?: Vec2;
  /** Armour on each part of the body (region → item id; wear left is part of the id). Anything whose definition `wears` regions can have it. */
  worn?: Record<BodyRegionId, ItemId>;
  /** A stack's last look (tick): how long its place has slept since. */
  seen?: number;
  /** Limbs cut off, per body part: which of them, by number (content/hands.ts). Pictures leave them out. */
  severed?: Record<BodyRegionId, number[]>;
  /** The side whose colours they wear: its own take them for one of theirs (sim/looks.ts). */
  guise?: FactionId;
  /** Harm each limb of a body part has taken, in the same order (each up to its share of full health). */
  limbHarm?: Record<BodyRegionId, number[]>;
  actor?: ActorData;
  player?: PlayerData;
  ai?: AiData;
  npc?: NpcData;
  /** A name of their own for someone travellers have reason to know, and what lies between them and each (types/scores.ts). */
  called?: string;
  scores?: Score[];
  /** Walks with a traveller: whose they are, and how they take them (types/stances.ts). */
  bond?: Bond;
  /** A person's errand far from home (a journey, a hunt, a way down), walked live or followed while away. */
  errand?: Errand;
  /** Tick it last fell asleep (left the live world): on waking it catches up on the time since. */
  sleptAt?: number;
  /** What it reads when used (a signpost or shop sign); replaces its definition's `use.text`. */
  label?: string;
  item?: ItemStack;
  container?: ContainerData;
  /** What its signals work (ThingDef `linked`): door spots, other things. */
  link?: EffectTarget[];
  /** A linked thing's state: a lever thrown, a plate weighed down. */
  on?: boolean;
  /** How deep it was found (0..1): its loot rolls the entries that need depth. */
  deep?: number;
  projectile?: ProjectileData;
  /** A flying craft (its cells are a moving frame of the 3D layer). */
  craft?: CraftData;
  /** Astride a mount (its id): carried on its back, steering it by `actor.reins`. */
  seat?: number;
  /** Who rides it. */
  rider?: number;
  /** Seconds a wild mount has been ridden out toward being broken to the saddle. */
  broken?: number;
  /** Fixed aboard a craft. */
  ride?: RideData;
  /** Inside a craft's box (on its decks, or jumping or falling in its air): moves with it, its speed taken relative to it. */
  aboard?: number;
  /** Holding on to a chained thing (a ship's rope ladder, its anchor chain): carried with the craft the chain is tied to. */
  clings?: number;
  /** The craft whose chain it was carried on last tick: letting go, it keeps that craft's speed. */
  hangs?: number;
  /** A station's control. */
  control?: ControlData;
  /** One of a ship's crew (sim/ai/crewing.ts): while all is calm, kept at their post aboard. */
  crew?: CrewData;
  /** Chained to a craft (its anchor): it can never be further than the chain from its tie, and resting it holds the craft. */
  tether?: TetherData;
  /** A float at the end of someone's line. */
  cast?: CastData;
  /** What is kept in it (a hold, a chest you can fill). */
  stored?: ItemStack[];
  /** A common store: tick its place last caught up the work done there unseen (sim/places/placeGoods.ts), and the silver it was founded with (the measure of its place's wealth). */
  fed?: number;
  founded?: number;
  /** How many of each job that draws on the land (role `yields`) it had room for round a common store when it was set up: more hands bring in no more. */
  land?: Record<string, number>;
}

/**
 * Where a lodged thing sits. In a body (`in`), `at` is its place from the body's feet turned into the body's own frame
 * (x ahead, y left) and `d` likewise, so it rides with the body; elsewhere `d` is in the world.
 */
export interface StuckState {
  d: { x: number; y: number; z: number };
  in?: number;
  at?: { x: number; y: number; z: number };
}
