// The character sheet every actor has (stats, skills, stamina, aether, runes) and what only a player at the keys has
import type { SceneKind, SceneView } from './scenes';
import type { Grave } from './places';
import type { RivalNote } from './scores';
import type { DamageKind } from './effects';
import type { Vec2 } from './math';
import type { InputSnapshot } from './input';
import type { ItemStack } from './items';
import type { DayPart, ItemId, RuneId, SpellHabit, SpellId } from './defs';
import type { PlayerCheats } from './cheats';

export type SkillId = 'blade' | 'evocation' | 'athletics' | 'charisma' | 'craft' | 'labour';

export interface Skill {
  level: number;
  xp: number;
}

export interface Stats {
  might: number;
  grace: number;
  will: number;
}

/** What every actor can do and become, players and creatures alike: the same systems read and grow it. */
export interface Sheet {
  stamina: number;
  maxStamina: number;
  mana: number;
  maxMana: number;
  /** Runes learned. */
  runes: RuneId[];
  /** The runes of the spell readied for casting (empty = none). */
  prepared: RuneId[];
  /** Spells let go lately, the latest first (travellers; the runebook lists them). */
  recent?: RuneId[][];
  /** A spell being channelled: let go when `t` reaches its channel time. */
  channel?: { spell: SpellId; t: number };
  /** Runes being linked in a raised runebook right now (everyone sees the hand glow and hears each rune). */
  drawing?: RuneId[];
  /** Spells a brain picks from to prepare (when and how readily); players prepare theirs in the runebook. */
  spells?: SpellHabit[];
  stats: Stats;
  skills: Record<SkillId, Skill>;
  /** How pressing each need is (0..1, content/needs.ts); travellers have some only while the world's needs switch is on. */
  needs?: Record<string, number>;
  /** Stamina comes back this many times as fast, from what ails you (absent = 1; set by sim/world/travelNeeds.ts). */
  rested?: number;
  /** Healing does this many times as much (absent = 1). */
  mends?: number;
  /** Items and tags picked up so far (travellers): a recipe whose every input is here is learned. */
  touched?: string[];
  /** Recipes known (ids in content/recipes.ts). */
  known?: string[];
  /** Recipes a crafter told you what goes into (shown in the making window, not yet known). */
  hinted?: string[];
  /** Seconds spent watching crafters at work, per recipe. */
  watched?: Record<string, number>;
  /** How the next piece is to be made: gear make dial -> chosen option (gearMakes.ts `dialsOf`), plus `pace` and, binding a rune, `shards`. */
  make?: Record<string, string>;
  /** A crafter's workplace rented: theirs (entity id) until this tick. */
  rent?: { by: number; until: number };
}

export interface DialogueOption {
  label: string;
  /** What the option does — resolved by the social system. */
  action: 'gifts' | 'give' | 'tendOther' | 'captive' | 'handOver' | 'rumour' | 'quest' | 'trade' | 'farewell' | 'turnIn' | 'where' | 'about' | 'place' | 'person' | 'self' | 'back' | 'need' | 'me' | 'opinion' | 'hire' | 'dismiss' | 'gear' | 'reckon' | 'word' | 'wait' | 'come' | 'letThrough' | 'goTo' | 'farther' | 'round' | 'song' | 'mend' | 'tend' | 'teach' | 'hint' | 'order' | 'rent' | 'fund' | 'payFine' | 'leave' | 'filched' | 'payFor' | 'pointOut' | 'accept' | 'decline' | 'join' | 'score' | 'scene' | 'cover' | 'passage' | 'keepsake' | 'thank' | 'wayUp' | 'leadOut';
  /** Which place (a landmark key) or person (an entity id) a 'place'/'person'/'opinion' topic asks about. */
  arg?: string;
}

export interface DialogueView {
  speaker: number;
  speakerName: string;
  /** Their trade and how they take you right now ('guarded', 'friendly'...), for the window's header. */
  role: string;
  mood: string;
  text: string;
  /** The last few lines said, oldest first ("You: ...", "Bram: ..."). */
  log: string[];
  options: DialogueOption[];
  /** Open while bartering: their goods and asks, and what they would give for one of each thing in your bag. */
  trade?: TradeView;
}

export interface TradeView {
  goods: { id: ItemId; count: number; ask: number }[];
  bids: Record<ItemId, number>;
}

/** A discovered place as a traveller remembers it: `edge`, set down outside it (never seen up close, or nobody's square there). */
export interface KnownPlace {
  id: number;
  name: string;
  kind: string;
  x: number;
  y: number;
  edge?: number;
}

export interface PlayerData {
  /** The far country they stand in (content/countries.ts; none on plain land), and those they have been to. */
  land?: string;
  lands?: string[];
  /** The district of the city they walk (sim/wards.ts): whether they have no business there, whose signs they have read this visit, and whether they shed blood in a sanctuary. */
  ward?: { place: number; name: string; told: string[]; barred?: true; broke?: true };
  /** Until this tick no hand goes for their purse again (sim/ai/filching.ts). */
  eyed?: number;
  /** A guard's leave to walk private ground, for the day it was given. */
  leave?: { place: number; ward: string; day: number };
  /** The land's discovered places as they were on going below it: what a travel scroll read down there can name. */
  places?: KnownPlace[];
  peerId: string;
  name: string;
  input: InputSnapshot;
  /** Previous attack button state — used to detect presses. */
  prevAttack: boolean;
  /** Quarter turns (0..3) added to a held building piece on top of facing you (T turns it). */
  pieceTurn?: number;
  /** Tick the held piece may next be laid by holding the button down. */
  layAt?: number;
  /** Tick of a press made while a blow could not begin yet (late in a swing, in hitstop): it begins one soon after. */
  attackQueued?: number;
  /** Where the view looked at that press (the blow it begins goes the way the view has been dragged since). */
  attackLook?: { yaw: number; pitch: number };
  /** Where the view looked as the guard went up: it is held toward the way the view has been dragged since. */
  guardLook?: { yaw: number; pitch: number };
  dialogue: DialogueView | null;
  /** A moment that stops the fight for words, theirs or a friend's near by; and the tick each kind last did. */
  scene?: SceneView;
  scenes?: Partial<Record<SceneKind, number>>;
  /** A friend's swap waiting on your answer (sim/social/friendTrade.ts): what they give and what they ask of you. */
  offer?: { from: number; give: ItemStack[]; take: ItemStack[] };
  /** Ticks until the next interact is allowed. */
  cooldown: number;
  respawn: Vec2;
  /** Distance walked — drives footsteps and athletics. */
  stride: number;
  /** >0 while knocked down: ticks until waking at the respawn point. A friend can revive sooner. */
  downed: number;
  /** Lying down (sim/rest.ts): the bed (null: rough), the tick it began, the day part it waits out, health then, the tick of the next hour's rest. */
  rest?: { bed: number | null; since: number; part: DayPart; hp: number; hour: number; off?: { x: number; y: number; z: number }; over?: true; /** Health at the last look. */ top?: number };
  /** Glider open. */
  gliding: boolean;
  /** Rising on a leap a heart gave, for as long as jump is held (HeartDef.leap). */
  leaping?: true;
  /** Holding on to a chain (an anchor's): no falling; forward climbs, back climbs down, jump lets go. */
  climbing?: boolean;
  /** The station (entity id) this player is working: they stand at it and their movement keys work it. */
  station?: number | null;
  /** Debug cheats switched on (see content/cheats.ts). Absent = none. */
  cheats?: PlayerCheats;
  /** How they chose to look (the making screen); absent = rolled like anyone. */
  look?: BodyLook;
  /** Set aside (their traveller not here): the realm their character waits in, so they come back where they left. */
  leftIn?: string;
  /** Set aside while aboard a craft: which, and the spot on its deck (its own directions, height above its keel), so they come back aboard wherever it has gone. */
  leftOn?: { craft: number; x: number; y: number; z: number };
  /** Where their fallen bag lies (realm and spot) until it is emptied: the compass marks it. */
  fell?: { realm: string; x: number; y: number };
  /** The markers where they have fallen (sim/graves.ts), and what last struck them down. */
  falls?: Grave[];
  struck?: string;
  /** Hands told to wait, and where (the compass marks them). */
  waiting?: { id: number; name: string; realm: string; x: number; y: number }[];
  /** Who last got them up (sim/rescue.ts), when (tick) and in which place; no `name`: brought in, and still to be told by whom. `paid`: thanked, or given up on. */
  saved?: { place: number; at: number; id?: number; name?: string; paid?: true };
  /** What each blow that put them down left on them: it shows (render/entities/storyDress.ts). */
  scars?: { part: string; harm: DamageKind; day: number; by?: string }[];
  /** Guilds joined (content/guilds.ts) and the points earned in each: rank comes from them. */
  guilds?: Record<string, number>;
  /** People they have a score with, by entity id (types/scores.ts): the journal's page of them. */
  rivals?: Record<number, RivalNote>;
}

/** A chosen body: which shape of the recipe, stretched taller/wider, exact colours per region, features on. */
export interface BodyLook {
  shape: number;
  tall: number;
  wide: number;
  colors: Record<string, string>;
  features: string[];
}

/** What a new traveller chose before setting out (the choices: content/making.ts). */
export interface Making {
  /** Where they come from: a row of `MakingRules.origins`. */
  origin?: string;
  skills: SkillId[];
  weapon: string;
  armour: string;
  look: BodyLook;
}

/** The choices a new traveller has. */
/** A place a traveller comes from: it shifts their might, grace and will, and what they carry from home. */
export interface OriginDef {
  name: string;
  about: string;
  stats: Readonly<Partial<Stats>>;
  kit: readonly { id: ItemId; count: number }[];
}

export interface MakingRules {
  /** Where a traveller comes from (the first is offered first). */
  origins: Readonly<Record<string, OriginDef>>;
  /** Skills picked, and the levels each one starts ahead. */
  picks: number;
  boost: number;
  weapons: readonly string[];
  /** Armour classes: every piece is poorly made. */
  armours: Readonly<Record<string, { name: string; worn: readonly string[] }>>;
  /** Worn whatever the class (the glider). */
  wornToo: readonly string[];
  tall: readonly number[];
  wide: readonly number[];
  /** Colour regions of the traveller's look and the choices for each. */
  colors: Readonly<Record<string, readonly string[]>>;
  /** Features that can be switched on or off. */
  features: readonly string[];
  /** Styles to choose from, by group (hair, beard): kept in the look's features as `<group>.<style>`. A group the body need not have can also be none. */
  styles: Readonly<Record<string, readonly string[]>>;
}
