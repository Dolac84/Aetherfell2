import type { BrainDef, BrainId, FactionDef, FactionId, FightStyle, HabitatDef } from '../types';
import { Tile } from '../types';
import { tileCode as T } from './tiles';
import { withGrass } from './tallGrass';

/** Ways of fighting (sim/ai/tactics.ts): how far off they circle, how readily they strike, guard, let blows miss, fan out. */
export const STYLES: Record<'beast' | 'brawler' | 'soldier' | 'mage' | 'folk' | 'brute', FightStyle> = {
  /** Wolves: circle close, dart in and out, surround with the pack. */
  beast: { space: [0.6, 1.8], press: 0.35, turn: 0.15, guard: 0, wait: 0.5, flank: 1.1, wary: 0.45, read: 0, behind: 0.8 },
  /** Big and sure of itself: comes on through the blows, never circles off to wait for a better moment. */
  brute: { space: [0, 0.4], press: 0.9, turn: 0.1, guard: 0, wait: 0, flank: 1, wary: 0.2, read: 0, behind: 1 },
  /** Raiders: press hard, guard now and then, gang up from the sides. */
  brawler: { space: [0.4, 1.4], press: 0.45, turn: 0.2, guard: 0.35, wait: 0.35, flank: 0.9, wary: 0.4, read: 0.35 },
  /** The watch: patient, guards well, steady. */
  soldier: { space: [0.5, 1.5], press: 0.35, turn: 0.15, guard: 0.6, wait: 0.3, flank: 1, wary: 0.35, read: 0.65 },
  /** Casters cornered: keep well off, dodge, strike seldom. */
  mage: { space: [1.5, 3], press: 0.2, turn: 0.25, guard: 0.3, wait: 0.6, flank: 1.2, wary: 0.5, read: 0.3 },
  /** Townsfolk and hired hands: careful, back off a lot. */
  folk: { space: [0.6, 1.8], press: 0.3, turn: 0.2, guard: 0.3, wait: 0.5, flank: 1, wary: 0.5, read: 0.25 },
};

/**
 * Creature minds. Each brain lists behaviours from the shared library (sim/ai/behaviours.ts) in
 * order of importance; the creature does the first one that applies. People share one brain and
 * weigh it with their own likes instead (see `person`).
 */
export const BRAINS: Record<BrainId, BrainDef> = {
  /** Hunts in the open, bolder by night; runs when badly hurt or when fire gets close. */
  pack: {
    senses: { sight: 16, dark: 1.5, arc: 2.1, behind: 0.4, ears: 1, trail: 5, alarm: 0, nose: 32 },
    hate: -0.3,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 0.7, distance: 14 },
      { do: 'retreat', below: 0.25, distance: 16 },
      { do: 'mend', below: 0.6, rest: 2 },
      { do: 'hunt', growl: 0.15, style: STYLES.beast, sated: 120, pack: { call: 45, ring: 9, wait: 12 }, shy: { edge: 0.65, nerve: 90, hand: 14, off: 240 } },
      { do: 'track', ticks: 400 },
      { do: 'heed', ticks: 600 },
      { do: 'wander', roam: 20, chance: 0.08 },
    ],
  },
  /** Keeps by the fire it was made in and goes for whoever comes to it; it neither tires nor fears a flame. */
  hearthguard: {
    senses: { sight: 18, dark: 1.8, arc: 2.6, behind: 0.6, ears: 1, trail: 0, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'hunt', growl: 0.2, style: STYLES.beast, sated: 0 },
      { do: 'heed', ticks: 500 },
      { do: 'lurk', roam: 9, chance: 0.1 },
    ],
  },
  /** Skittish: keeps clear of people and hunters, runs from any hurt, grazes in between. */
  grazer: {
    senses: { sight: 14, dark: 0.5, arc: 2.6, behind: 0.6, ears: 1.5, trail: 0, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 1, distance: 14 },
      // Broken to the saddle (the travellers' side now): it keeps by its rider's party and fights for no one, but bolts from what bites it.
      { do: 'retreat', below: 1, distance: 16 },
      { do: 'follow', near: 4, far: 14, guard: 0 },
      { do: 'avoid', within: 0.8, distance: 16, trust: 0.1 },
      { do: 'graze', chance: 0.5, ticks: [40, 100] },
      { do: 'wander', roam: 20, chance: 0.08 },
    ],
  },
  /** Sits still in its patch and lunges at whatever comes close, day or night. */
  lurker: {
    senses: { sight: 7, dark: 1, arc: 3.15, behind: 1, ears: 1, trail: 0, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 1, distance: 14 },
      { do: 'retreat', below: 0.2, distance: 16 },
      { do: 'hunt', growl: 0.15 },
      { do: 'heed', ticks: 600 },
      { do: 'lurk', roam: 3, chance: 0.04 },
    ],
  },
  /** Small flocking birds: settle and peck, burst up and away from any other kind that comes near, a noise or fire. */
  songbird: {
    senses: { sight: 10, dark: 0.6, arc: 2.8, behind: 0.7, ears: 1.3, trail: 0, alarm: 0 },
    hate: -0.3,
    startle: 14,
    behaviours: [
      { do: 'panic' },
      { do: 'spook', within: 6, distance: 25, spread: 6 },
      { do: 'flock', roam: 30, land: 0.35, stay: [40, 120], lift: 0.25, high: 0.5 },
    ],
  },
  /** Crows: bolder (let you closer), wheel wider and higher, and come down by meat lying about. */
  scavenger: {
    senses: { sight: 18, dark: 0.6, arc: 2.6, behind: 0.6, ears: 1, trail: 0, alarm: 0 },
    hate: -0.3,
    startle: 10,
    behaviours: [
      { do: 'panic' },
      { do: 'spook', within: 4, distance: 22, spread: 9 },
      { do: 'flock', roam: 45, land: 0.25, stay: [60, 160], lift: 0.2, high: 0.7, lure: 'food', shoals: 120 },
    ],
  },
  /** A small hunter: takes only prey lighter than itself, keeps clear of anything bigger that hunts. */
  stalker: {
    senses: { sight: 14, dark: 1.4, arc: 1.8, behind: 0.4, ears: 1.4, trail: 4, alarm: 0 },
    hate: -0.3,
    startle: 8,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 1, distance: 14 },
      { do: 'avoid', within: 0.7, distance: 18, trust: 0.1 },
      { do: 'retreat', below: 0.5, distance: 18 },
      { do: 'hunt', growl: 0.05, upTo: 1, style: STYLES.beast, sated: 90 },
      { do: 'mend', below: 0.6, rest: 1 },
      { do: 'heed', ticks: 600 },
      { do: 'track', ticks: 400 },
      { do: 'wander', roam: 25, chance: 0.08 },
    ],
  },
  /** Jumpy grazer: bolts at a noise or anything that comes right up to it, before it even decides it is dangerous. */
  bolter: {
    senses: { sight: 14, dark: 0.6, arc: 3.0, behind: 0.8, ears: 1.8, trail: 0, alarm: 0 },
    hate: -0.3,
    startle: 10,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 1, distance: 14 },
      { do: 'spook', within: 3, distance: 14, spread: 4 },
      { do: 'avoid', within: 0.8, distance: 16, trust: 0.1 },
      { do: 'retreat', below: 1, distance: 16 },
      { do: 'graze', chance: 0.6, ticks: [30, 90] },
      { do: 'wander', roam: 12, chance: 0.1 },
    ],
  },
  /** Roosts high in the dark in a colony; light, fire, noise or anyone close and the whole colony streams off through the halls. */
  roost: {
    senses: { sight: 12, dark: 1.6, arc: 3.15, behind: 1, ears: 2, trail: 0, alarm: 0 },
    hate: -0.3,
    startle: 16,
    behaviours: [
      { do: 'panic' },
      { do: 'spook', within: 7, distance: 30, spread: 8 },
      { do: 'flock', roam: 28, land: 0.3, stay: [80, 200], lift: 0.15, high: 0.9 },
    ],
  },
  /** Creeps along the walls after food: carries off what lies about and gnaws open urns and crates; scatters from fire and anything big. */
  /** Blind: makes out only what it touches, but hears far and goes to every noise; light means nothing to it. */
  listener: {
    // Feels rather than sees: a short reach all round, the same in the black; ears and nose do the hunting.
    senses: { sight: 3.5, dark: 1, arc: Math.PI, behind: 1, ears: 2.2, trail: 10, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 0.4, distance: 10 },
      { do: 'retreat', below: 0.2, distance: 16 },
      // Meat thrown its way buys time: fed, it wants no one.
      { do: 'forage', within: 14, eats: ['meat'], chance: 1, sated: 200, ticks: [100, 160] },
      { do: 'hunt', growl: 0.1, style: STYLES.brute, sated: 200, spares: true },
      { do: 'heed', ticks: 900 },
      { do: 'wander', roam: 14, chance: 0.1 },
    ],
  },
  gnawer: {
    senses: { sight: 12, dark: 1.8, arc: 2.4, behind: 0.6, ears: 1.3, trail: 0, alarm: 0 },
    hate: -0.3,
    startle: 8,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 1, distance: 12 },
      { do: 'spook', within: 2.5, distance: 10, spread: 4 },
      { do: 'avoid', within: 1, distance: 12, trust: 0.1 },
      { do: 'retreat', below: 0.8, distance: 14 },
      { do: 'grab', within: 12, keep: 3, chance: 0.8, want: 'food' },
      { do: 'forage', within: 9, eats: [], tiles: ['wildCaps', 'caveCaps'], chance: 0.25, sated: 60, ticks: [50, 110] },
      { do: 'smash', within: 8, chance: 0.08 },
      { do: 'wander', roam: 10, chance: 0.25 },
    ],
  },
  /** Roots and grazes, gores whatever comes close or hurts it, and stands its ground until badly hurt. */
  rooter: {
    senses: { sight: 12, dark: 0.6, arc: 2.0, behind: 0.5, ears: 1.2, trail: 0, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 0.6, distance: 12 },
      { do: 'retreat', below: 0.2, distance: 16 },
      { do: 'charge', warn: 9, near: 5, least: 2, patience: 4, brace: 1, stance: 'paw', speed: 1.75, bend: 0.03, over: 6, harm: 13, kind: 'pierce', aim: 'legs', force: 9, floor: 28, stunned: [{ type: 'damage', amount: 8, kind: 'blunt' }, { type: 'status', id: 'dazed', ticks: 80 }, { type: 'status', id: 'stagger', ticks: 30 }], rest: 1.6 },
      { do: 'defend', style: STYLES.beast },
      { do: 'hunt', growl: 0.25, within: 0.35 },
      { do: 'heed', ticks: 600 },
      { do: 'graze', chance: 0.5, ticks: [40, 100] },
      { do: 'wander', roam: 15, chance: 0.06 },
    ],
  },
  /** A bear: as a rooter, but it does not give ground. */
  bruin: {
    senses: { sight: 14, dark: 0.6, arc: 2.0, behind: 0.5, ears: 1.2, trail: 0, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 0.6, distance: 12 },
      { do: 'retreat', below: 0.2, distance: 16 },
      { do: 'charge', warn: 10, near: 5.5, least: 2.5, patience: 5, brace: 1.4, stance: 'rear', speed: 1.6, bend: 0.035, over: 5, harm: 20, kind: 'blunt', force: 13, floor: 40, stunned: [{ type: 'damage', amount: 10, kind: 'blunt' }, { type: 'status', id: 'dazed', ticks: 60 }, { type: 'status', id: 'stagger', ticks: 20 }], rest: 1.2, content: 14 },
      { do: 'defend', style: STYLES.brute },
      { do: 'hunt', growl: 0.25, within: 0.35, style: STYLES.brute, shy: { edge: 0.4, nerve: 40, hand: 8, off: 240 } },
      { do: 'heed', ticks: 600 },
      { do: 'graze', chance: 0.5, ticks: [40, 100] },
      { do: 'wander', roam: 15, chance: 0.06 },
    ],
  },
  /**
   * Everyone's mind (content/people.ts): every behaviour a person can do. Each person weighs them with their own likes
   * (`ai.likes`) and tries the ones they like most first; what they never like they never do.
   */
  person: {
    senses: { sight: 15, dark: 0.5, arc: 1.3, behind: 0.3, ears: 1, trail: 3, trailByEye: true, alarm: 1 },
    hate: -0.3,
    doors: true,
    behaviours: [
      { do: 'panic' },
      { do: 'light', spread: 14, below: 0.3, foe: 8, fumble: [300, 600] },
      { do: 'fleeFire', chance: 0.7, distance: 14 },
      { do: 'yield', below: 0.2, chance: 0.3, alone: 0.5, purse: 0.5, clear: 14, ticks: 200, grateful: 0.35 },
      { do: 'retreat', below: 0.45, distance: 24, nerve: { sure: 0.55, caught: 0.12, winning: 0.6, gap: 1, spread: 8, shot: 0.2, bind: 11 } },
      { do: 'mend', below: 0.5, rest: 1, bind: { clear: 10, secs: 2 } },
      { do: 'demand', within: 15, ring: 6, chance: 0.6, dares: 0.4, fresh: 0.9, ticks: 240 },
      { do: 'sleep', with: 'lead', within: 6, like: 'follow' },
      { do: 'follow', near: 2.5, far: 6, guard: 14 },
      { do: 'cover', within: 8, near: 4, below: 0.35, recharge: true },
      { do: 'avoid', within: 0.8, distance: 16, trust: 0.1, untilProvoked: true },
      { do: 'lure', within: 12, chance: 0.3 },
      { do: 'arrest', near: 2.4 },
      { do: 'filch', within: 13, reach: 1.3, chance: 0.3, least: 15, share: 0.4, most: 80, patience: 40, rest: 500, again: 240, away: 60 },
      { do: 'tend' },
      { do: 'defend' },
      { do: 'cast', keep: 6, draw: 7, cooldown: [16, 38] },
      { do: 'heave', range: [1, 9], chance: 0.6 },
      { do: 'shoot', range: [5, 40], chance: 0.5 },
      { do: 'throw', range: [4, 12], chance: 0.35, anything: false },
      { do: 'hunt', growl: 0.15 },
      { do: 'track', ticks: 400 },
      { do: 'heed', ticks: 600 },
      { do: 'grab', within: 8, keep: 8, chance: 0.6 },
      { do: 'rob', within: 8, carry: 4, chance: 0.5, like: 'grab' },
      { do: 'smash', within: 8, chance: 0.4 },
      { do: 'kindle', within: 10, chance: 0.25 },
      { do: 'breach', within: 8, kick: 30, every: 1.5, like: 'smash' },
      { do: 'march', near: 6 },
      { do: 'delve', like: 'march' },
      { do: 'lift', within: 6, chance: 0.15, setDown: 0.05 },
      { do: 'sate', above: 0.45 },
      { do: 'chores', field: 8, load: 6, reach: 160, chance: 0.05, hungry: 0.45 },
      { do: 'errand', potter: 6 },
      { do: 'seek', above: 0.55 },
      { do: 'sleep', with: 'night', within: 9, like: 'routine' },
      { do: 'play', near: 8, chance: 0.05 },
      { do: 'routine', potter: 5, chance: 0.04 },
      { do: 'wander', roam: 8, chance: 0.07 },
    ],
  },
};

/** Who likes whom at the start of the world. The ecology system shifts these as the party acts. */
export const FACTIONS: Record<FactionId, FactionDef> = {
  party: { name: 'the party', feels: { party: 1, village: 0.2, pack: -1, cabal: -0.6, brine: -1, web: -1 } },
  village: { name: 'villagers', feels: { party: 0.2, village: 1, pack: -1, cabal: -0.6, brine: -1, web: -1 } },
  wild: { name: 'wild animals', friendlyFire: true, feels: {} },
  pack: { name: 'wolf packs', feels: { party: -1, village: -1, wild: -0.6, pack: 1, den: -0.6, sounder: -0.6 } },
  den: { name: 'foxes', feels: { party: -0.2, village: -0.2, wild: -0.6, pack: -0.6, sounder: -0.2, den: 1 } },
  sounder: { name: 'boars', feels: { party: -0.4, village: -0.4, pack: -0.6, den: -0.4, sounder: 1 } },
  cabal: { name: 'hedge-mages and raiders', feels: { party: -1, village: -0.8, pack: -0.2, cabal: 1, brine: -1, web: -1 } },
  sleuth: { name: 'bears', feels: { party: -0.4, village: -0.4, wild: -0.4, pack: -0.5, sounder: -0.3, sleuth: 1 } },
  kiln: { name: 'the fired ones', feels: { party: -1, village: -1, wild: -0.4, pack: -1, cabal: -0.8, sounder: -0.4, sleuth: -0.4, kiln: 1 } },
  mire: { name: 'fen creatures', feels: { party: -1, village: -0.5, pack: -0.3 } },
  brine: { name: 'the hunters of the sea', feels: { party: -1, village: -1, wild: -0.6, pack: -0.6, cabal: -1, brine: 1 } },
  deep: { name: 'the things of the deep', feels: { party: -1, village: -1, wild: -0.4, pack: -0.6, cabal: -0.8, deep: 1 } },
  web: { name: 'web spinners', feels: { party: -1, village: -1, wild: -0.6, pack: -0.6, cabal: -0.8, deep: -0.6, web: 1 } },
  scorch: { name: 'jackals', feels: { party: -1, village: -0.8, wild: -0.6, pack: -0.6, cabal: -0.8, scorch: 1 } },
};

/** What lives where, by ground and time of day. */
const GROUNDS: HabitatDef[] = [
  // Woodland grazers, thinning out on open steppe and snow.
  { thing: 'deer', tiles: [Tile.Grass, Tile.Brush, Tile.Snow], seasons: { spring: 1.4, winter: 0.6 }, day: 4, night: 2, group: [1, 2], nightGroup: [1, 2], clear: 20, biomes: { weights: { forest: 1.6, meadow: 1, highland: 0.8, marsh: 0.5, steppe: 0.4, snow: 0.35, peaks: 0, pineWoods: 1 } } },
  // Packs keep to wild country: the snows, the high hills and deep woods, seldom the farmland.
  { thing: 'wolf', tiles: [Tile.Grass, Tile.Snow, Tile.Brush], seasons: { summer: 0.7, winter: 1.7 }, day: 1, night: 4, group: [1, 1], nightGroup: [1, 3], clear: 60, biomes: { weights: { snow: 1.6, highland: 1.4, forest: 1.2, steppe: 0.8, marsh: 0.4, meadow: 0.35, peaks: 1.5, pineWoods: 1.7 } } },
  { thing: 'finch', tiles: [Tile.Grass, Tile.Brush, Tile.Sand, Tile.Road], seasons: { spring: 1.3, winter: 0.3 }, day: 8, night: 0, group: [4, 8], nightGroup: [0, 0], biomes: { weights: { meadow: 1.4, forest: 1.1, marsh: 0.7, steppe: 0.6, highland: 0.3, snow: 0, peaks: 0, pineWoods: 0.1 } } },
  { thing: 'crow', tiles: [Tile.Grass, Tile.Brush, Tile.Snow, Tile.Ash, Tile.Sand], seasons: { winter: 1.4 }, day: 4, night: 0, group: [3, 5], nightGroup: [0, 0], biomes: { weights: { steppe: 1.4, highland: 1.2, meadow: 1, snow: 0.6, peaks: 0.5, dunes: 0.4, drylands: 1.2 } } },
  { thing: 'fox', tiles: [Tile.Grass, Tile.Brush, Tile.Snow], day: 1, night: 2, group: [1, 1], nightGroup: [1, 1], clear: 30 },
  // Hares like open ground where they can see far.
  { thing: 'hare', tiles: [Tile.Grass, Tile.Brush, Tile.Snow], seasons: { spring: 1.7, winter: 0.7 }, day: 4, night: 3, group: [1, 2], nightGroup: [1, 2], clear: 20, biomes: { weights: { steppe: 1.6, meadow: 1.3, snow: 1, highland: 0.9, forest: 0.4, marsh: 0.4 } } },
  // Boar root in woods and wet ground; they cannot dig through snow.
  { thing: 'boar', tiles: [Tile.Brush, Tile.Grass], seasons: { autumn: 1.6, winter: 0.7 }, day: 2, night: 2, group: [1, 3], nightGroup: [1, 3], clear: 40, biomes: { weights: { forest: 2, marsh: 1.2, meadow: 0.4, steppe: 0.3, highland: 0.3, snow: 0 } } },
  // Bears keep to wild cold country and woods; ibex to the heights; wild horses to the open steppe; gulls to the shore.
  { thing: 'bear', tiles: [Tile.Grass, Tile.Brush, Tile.Snow], seasons: { spring: 1.3, autumn: 1.6, winter: 0 }, day: 1, night: 1, group: [1, 1], nightGroup: [1, 1], clear: 90, biomes: { weights: { snow: 1.2, highland: 1, forest: 0.8, marsh: 0.2, pineWoods: 1.6, peaks: 0.4 }, elsewhere: 0 } },
  { thing: 'ibex', tiles: [Tile.Grass, Tile.Snow, Tile.Brush], seasons: { spring: 1.3, winter: 0.8 }, day: 3, night: 2, group: [2, 4], nightGroup: [1, 3], clear: 40, biomes: { weights: { highland: 1.6, snow: 1, peaks: 1.2 }, elsewhere: 0 } },
  // The far countries' own: herds in the snow, and packs that hunt the sand by night.
  { thing: 'woollyback', tiles: [Tile.Snow], day: 4, night: 3, group: [3, 6], nightGroup: [2, 5], clear: 40, biomes: { weights: { pineWoods: 1.2, peaks: 0.9 }, elsewhere: 0 } },
  { thing: 'jackal', tiles: [Tile.Sand], day: 0.3, night: 3, group: [1, 1], nightGroup: [3, 5], clear: 60, biomes: { weights: { drylands: 1.3, dunes: 1 }, elsewhere: 0 } },
  { thing: 'horse', tiles: [Tile.Grass, Tile.Brush], seasons: { spring: 1.4, winter: 0.6 }, day: 2, night: 1, group: [3, 6], nightGroup: [2, 5], clear: 60, biomes: { weights: { steppe: 1.8 }, elsewhere: 0 } },
  { thing: 'gull', tiles: [Tile.Sand], seasons: { winter: 0.5 }, day: 5, night: 0, group: [3, 6], nightGroup: [0, 0], biomes: { weights: { beach: 1.6 }, elsewhere: 0 } },
  { thing: 'bogToad', tiles: [Tile.Peat], seasons: { spring: 1.6, winter: 0 }, day: 2, night: 3, group: [1, 2], nightGroup: [1, 3] },
  // Under the land (realm 'underworld'), always night: each biome's own floor says who lives there.
  // Wolves den only in the caves near a way out; deeper, bands grow and the blind hunters of the dark take over.
  { realm: 'underworld', thing: 'wolf', tiles: [T('caveFloor'), T('mud')], day: 1, night: 1, group: [1, 2], nightGroup: [1, 2], clear: 30, shallow: 0.12 },
  { realm: 'underworld', thing: 'hexer', tiles: [T('flagstone'), T('cryptFloor'), T('tiledFloor')], day: 1, night: 1, group: [1, 1], nightGroup: [1, 1], clear: 30, deep: 0.3 },
  { realm: 'underworld', thing: 'raider', tiles: [T('flagstone'), T('gravel')], day: 0.5, night: 0.5, group: [1, 2], nightGroup: [1, 2], clear: 45, shallow: 0.6 },
  { realm: 'underworld', thing: 'raider', tiles: [T('flagstone'), T('gravel')], day: 0.5, night: 0.5, group: [2, 3], nightGroup: [2, 3], clear: 45, deep: 0.6 },
  { realm: 'underworld', thing: 'paleHunter', tiles: [T('caveFloor'), T('mud'), T('cryptFloor'), T('flagstone'), T('gravel')], day: 1, night: 1, group: [1, 2], nightGroup: [1, 2], clear: 40, deep: 0.6 },
  { realm: 'underworld', thing: 'bat', tiles: [T('caveFloor'), T('mud'), T('gravel'), T('flagstone')], day: 6, night: 6, group: [3, 6], nightGroup: [3, 6] },
  { realm: 'underworld', thing: 'caveRat', tiles: [T('flagstone'), T('cryptFloor'), T('gravel'), T('tiledFloor'), T('caveFloor')], day: 3, night: 3, group: [1, 3], nightGroup: [1, 3] },
];

/** Where each kind lives: its grounds, and the tall grass on them. */
export const HABITATS: HabitatDef[] = GROUNDS.map((h) => ({ ...h, tiles: withGrass(h.tiles) }));
