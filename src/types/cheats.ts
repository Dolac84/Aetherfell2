/**
 * Debug cheats: shapes only. The list of cheats is data (src/content/cheats.ts), the menu builds
 * itself from that list, and a cheat reaches the world only as a `cheat` Command, which the host's
 * sim applies (sim/cheats). Guests ask the host; the host decides.
 */
import type { HandlingTune } from './defs/handling';
import type { Effect } from './effects';

/** Ongoing cheats a traveller can have switched on. Optional so old saves load unchanged. */
export interface PlayerCheats {
  /** Takes no harm at all. */
  god?: boolean;
  /** No gravity: look where you want to go, Space rises, Shift goes faster. */
  fly?: boolean;
  /** Aether and stamina never run out. */
  endless?: boolean;
  /** Fly straight through walls, floors and hills. */
  noclip?: boolean;
  /** Every blow you land kills. */
  oneHit?: boolean;
  /** Creatures do not notice you. */
  unseen?: boolean;
  /** Carry any load without slowing down. */
  feather?: boolean;
  /** Walking and flying speed times this (absent = 1). */
  speed?: number;
  /** Recipes finish at once. */
  quickCraft?: boolean;
  /** Recipes need no inputs, tool, skill, knowing, fire or workplace (mending and enchanting still do). */
  freeCraft?: boolean;
  /** What is in the hands never wears. */
  sturdy?: boolean;
}
export type CheatFlag = 'god' | 'fly' | 'endless' | 'noclip' | 'oneHit' | 'unseen' | 'feather' | 'quickCraft' | 'freeCraft' | 'sturdy';

/** Cheats that change the whole world, not one traveller (SimState.cheats). */
export interface WorldCheats {
  /** Creatures stop thinking and stand still. */
  stopAi?: boolean;
  /** Hunger, tiredness and cold stand still for everyone (rules.travel); they run unless this is set. */
  noNeeds?: boolean;
  /** How fast the day clock runs (absent = 1, 0 = the sun stands still). */
  daySpeed?: number;
  /** A travelling group of this kind asked for (sim/groupClock.ts brings one past whoever asked, then clears it). */
  callGroup?: { kind: string; by: number };
}
export type WorldFlag = 'stopAi' | 'noNeeds';
/** A number a cheat can set on yourself (the number argument). */
export type CheatStat = 'skills' | 'stats' | 'maxHp' | 'maxMana' | 'maxStamina' | 'speed';
/** One choice of the "zap what you look at" cheat: what it is called and what it does. */
export interface CheatZap {
  value: string;
  label: string;
  effects: readonly Effect[];
}

/** What the menu needs the player to choose before a cheat can run. */
export type CheatArg =
  | { kind: 'none' }
  | { kind: 'item'; count: number }
  | { kind: 'rune' }
  /** Any thing that has a brain (animals, monsters, villagers). */
  | { kind: 'creature' }
  | { kind: 'recipe' }
  /** Any thing that is not a creature (workplaces, altars, carts, furniture). */
  | { kind: 'thing' }
  /** A building recipe (content/structures.ts). */
  | { kind: 'structure' }
  /** A place the world already knows about (state.locations). */
  | { kind: 'place' }
  /** Free text, e.g. map coordinates "x y". */
  | { kind: 'text'; placeholder: string }
  | { kind: 'number'; min: number; max: number; step: number; value: number; unit: string }
  | { kind: 'choice'; options: readonly { value: string; label: string }[] };

/** The general things a cheat can do. New cheats combine these; new verbs go in sim/cheats. */
export type CheatAction =
  | { type: 'toggle'; flag: CheatFlag }
  | { type: 'worldToggle'; flag: WorldFlag }
  /** Brings a travelling group of the chosen kind past you (the choice argument). */
  | { type: 'callGroup' }
  /** Day clock speed (the number argument). */
  | { type: 'daySpeed' }
  /** Full health for you, or for every traveller (getting the downed up). */
  | { type: 'restore'; everyone?: boolean }
  /** Sets one of your numbers to the number argument. */
  | { type: 'setStat'; stat: CheatStat }
  /** Harms you by the number argument (to try out being hurt or downed). */
  | { type: 'hurtSelf' }
  /** The world's money (rules.currency), the number argument's worth. */
  | { type: 'giveCurrency' }
  | { type: 'giveEverything' }
  | { type: 'emptyBag' }
  /** Map coordinates typed as "x y". */
  | { type: 'teleportCoords' }
  /** To the first thing your view meets, up to this far. */
  | { type: 'teleportLook'; reach: number }
  /** Brings every other traveller to you. */
  | { type: 'gatherParty' }
  /** Tells you where you are: spot, realm, ground, time and weather. */
  | { type: 'whereAmI' }
  /** Tells you about what you look at: health, limbs, what its mind is doing. */
  | { type: 'inspect'; reach: number }
  /** Puts the chosen effects on what you look at (a creature, a tile or a cell of the 3D layer). */
  | { type: 'zap'; reach: number; zaps: readonly CheatZap[] }
  /** Unlocks every locked door, tile and chest within the radius. */
  | { type: 'unlock'; radius: number }
  | { type: 'giveItem' }
  | { type: 'learnRune' }
  | { type: 'learnAllRunes' }
  | { type: 'teleportPlace' }
  /** Jump this many metres ahead along your view (the number argument). */
  | { type: 'teleportAhead' }
  /** Hour of the day (the number argument, 0..24). */
  | { type: 'setTime' }
  /** The next day the year stands at this phase (the choice argument, 0..1). */
  | { type: 'setSeason' }
  /** Weather by name: clear / rain / storm (the choice argument). */
  | { type: 'setWeather' }
  /** What tonight's sky holds: aurora / shower / quiet (the choice argument). */
  | { type: 'setNightSky' }
  /** `count` of them (default 1), spread in a ring. */
  | { type: 'spawn'; distance: number; count?: number }
  /** Builds the chosen building this far ahead, its door facing you. */
  | { type: 'build'; distance: number }
  /** Removes every creature with a brain within the radius (never players or villagers). */
  | { type: 'banish'; radius: number }
  | { type: 'revealPlaces' }
  /** Takes the whole party to the chosen realm (the choice argument), landing at the spot beneath/above where you stand. */
  | { type: 'travelRealm' }
  | { type: 'addSkill'; levels: number }
  /** Sets one handling number of the item in your hand to the number argument (content/handling.ts tuneHeld). */
  | { type: 'tuneHeld'; tune: HandlingTune }
  | { type: 'learnRecipe' }
  | { type: 'learnAllRecipes' }
  /** Everything the chosen recipe takes (times the number), and a tool of its kind. */
  | { type: 'giveRecipe'; times: number }
  | { type: 'giveCategory'; categories: readonly string[]; count: number }
  | { type: 'setSkill'; skill: string }
  | { type: 'placeThing'; distance: number };

export interface CheatDef {
  id: string;
  name: string;
  /** One plain sentence shown under the name. */
  help: string;
  /** Sub-heading in the menu. */
  group: string;
  arg: CheatArg;
  action: CheatAction;
}

/** The value picked for a cheat's argument (item/rune/thing/place id, a number, or a choice). */
export type CheatValue = string | number | null;
