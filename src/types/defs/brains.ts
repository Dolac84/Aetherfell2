import type { BodyRegionId, GearRoll } from '../gear';
import type { DamageKind, Effect } from '../effects';
import type { ItemId, LootId, RealmId, RuneId, ThingId } from './ids';
import type { TileKind } from '../tiles';
import type { BiomeWeights } from '../worldgen';

/**
 * One reusable behaviour from the shared library in sim/ai/behaviours.ts, with its own settings.
 * Every creature (animal, monster or villager) is just a brain listing which of these it has.
 * A new creature mixes existing behaviours; only a genuinely new kind of behaviour needs code.
 */
export type BehaviourDef =
  /** Runs about blindly while a status with `panic` is on it (burning). */
  | { do: 'panic' }
  /** Runs away from fire it can see. `chance` 0..1 is how strongly fire scares it. */
  | { do: 'fleeFire'; chance: number; distance: number }
  /**
   * Runs from enemies once its health drops below `below` (a fraction of full health). With `nerve` it first judges its
   * chance of getting clear (sim/ai/nerve.ts): it turns its back only when that is over `sure` (`gap` m of room is even odds,
   * `spread` m more is certain; a foe that shoots takes off `shot`) and the fight is not going its way (`winning`), and
   * turns to fight again once it is under `caught`. Past `bind` m it sees to its bleeding.
   */
  | { do: 'retreat'; below: number; distance: number; nerve?: { sure: number; caught: number; winning: number; gap: number; spread: number; shot: number; bind: number } }
  /**
   * Robs by words first: sure enough of its side (`dares`, sim/odds.ts) and unhurt (`fresh`), with chance `chance` a traveller,
   * one walks up and names a price while the rest stand round within `ring` m; struck, or after `ticks` unanswered, they fight.
   */
  | { do: 'demand'; within: number; ring: number; chance: number; dares: number; fresh: number; ticks: number }
  /**
   * Keeps its distance from anything that looks dangerous (players and creatures that hunt) whose
   * side it does not trust. `within` is a fraction of its senses. With `untilProvoked` it stops
   * running once something attacks it (and its other behaviours take over, e.g. `defend`).
   */
  | { do: 'avoid'; within: number; distance: number; trust: number; untilProvoked?: boolean }
  /**
   * Chases and attacks the nearest enemy (see BrainDef.hate), or whoever hurt it. `growl` is a chance per bite to snarl.
   * With a `style` it fights like someone who wants to live (sim/ai/tactics.ts); without one it just runs in and bites.
   */
  | {
      /**
       * Runs down whoever comes near (sim/ai/charging.ts): within `warn` m it faces them and shows it (`stance`) for `patience` s,
       * a mere `brace` s if they come within `near` or have hurt it, then runs at them in a straight line at `speed` times its pace,
       * bending `bend` radians a tick at most, and `over` m past. Under `least` m there is no room to.
       */
      do: 'charge';
      warn: number;
      near: number;
      least: number;
      patience: number;
      brace: number;
      stance: string;
      speed: number;
      bend: number;
      over: number;
      /** What being run into does: this harm (`aim`: always to that part), this shove, and `floor` ticks flat on the ground unless guarded. */
      harm: number;
      kind: DamageKind;
      aim?: BodyRegionId;
      force: number;
      floor: number;
      /** What running into a wall does to it. */
      stunned: readonly Effect[];
      /** Seconds it stands blown afterwards. */
      rest: number;
      /** Having felled someone who has not touched it, it is satisfied for this many seconds. */
      content?: number;
    }
  | {
      do: 'hunt';
      growl: number;
      /** Hunts with its own kind: finding prey it calls all within `call` metres, and they ring it at `ring` before any goes in, waiting at most `wait` seconds. */
      pack?: { call: number; ring: number; wait: number };
      /** Fears flame after dark: where a fire's light ends (`edge` of its reach) it stops and walks round it for `nerve` seconds (`hand`: a flame held in a hand), then draws off for `off` seconds, or comes in if the season is hungry (sim/ai/firelight.ts). */
      shy?: { edge: number; nerve: number; hand: number; off: number };
      style?: FightStyle;
      /** Only goes for prey at most this many times its own weight (a fox takes hares, not deer); whoever hurt it always. */
      upTo?: number;
      /** Only goes for enemies that come within this share of its senses (a boar charges what comes close). */
      within?: number;
      /** Seconds after a kill that it lets other beasts and folk be (it has eaten); players it still goes for, and whoever goes for it, it fights. */
      sated?: number;
      /** Fed, it lets travellers be as well. */
      spares?: true;
      /** Follows blood in the water to whoever sheds it, from this many metres. */
      blood?: number;
    }
  /**
   * Casts at enemies it can see, the way a player does: picks one of the spells on its own sheet (`Sheet.spells`, whose
   * distance band fits), prepares it and channels it for the spell's own channel time, facing the foe and backing off
   * to `keep` metres. A spell other than the one it has ready it first draws, `draw` ticks a rune, in the open: whoever
   * watches can read it, and it wipes it if the foe is out of that spell's band by then. `cooldown` the ticks before it
   * starts another. Needs aether and known spells, nothing else.
   */
  | { do: 'cast'; keep: number; draw: number; cooldown: [number, number] }
  /**
   * Goes with the nearest traveller of its own side (someone who joined the party): fights what threatens the party
   * within `guard` metres of them, keeps within `near`, and hurries once more than `far` behind.
   */
  | { do: 'follow'; near: number; far: number; guard: number; style?: FightStyle }
  /**
   * In the dark (darker than `below` where it stands), with no light of its side within `spread` metres, takes a flame from
   * its bag in hand; lets it fall lit once a foe is within `foe`; put out, it is `fumble` ticks before the next one.
   */
  | { do: 'light'; spread: number; below: number; foe: number; fumble: readonly [number, number] }
  /** Fights back against whoever hurt it, if they are still close. */
  | { do: 'defend'; style?: FightStyle }
  /** Keeps a daily routine: work place by day, home by night, pottering about at work. Needs a home and work place. */
  | { do: 'routine'; potter: number; chance: number }
  /**
   * Lies down to sleep (sim/ai/sleeping.ts), in a free bed within `within` metres if there is one: `with` 'night' at home while
   * the routine has them there by night, 'lead' beside the one they follow once that one lies down. A noise, a blow or fire wakes them.
   */
  | { do: 'sleep'; with: 'night' | 'lead'; within: number; like?: BehaviourKind }
  /** Now and then (`chance` a thought) plays with another small one, or a traveller they like, within `near` metres: runs up to them, hops and laughs, and is off again. */
  | { do: 'play'; near: number; chance: number }
  /** Stops to graze now and then, for a while. */
  | { do: 'graze'; chance: number; ticks: [number, number] }
  /**
   * Eats: loose items of its food (`eats`: ids, tags or categories) within `within` metres, or with chance `chance` a think the
   * nearest of these `tiles`, which it crops down to what they break into. A meal takes `ticks`; fed, it wants nothing for `sated` seconds.
   */
  | { do: 'forage'; within: number; eats: string[]; tiles?: string[]; chance: number; sated: number; ticks: [number, number] }
  /** Ambles after one it has come to trust (`trust` or more) within `within` m, up to `near` of them, a chance a think. */
  | { do: 'amble'; within: number; trust: number; near: number; chance: number }
  /** Shuts itself up (status `curled`, `ticks` at a time) while one it trusts less than `trust` is within `within` m, or hurt it and is still about. */
  | { do: 'curl'; within: number; trust: number; ticks: number }
  /**
   * Strings the narrowest ways within `within` m of its home with `web`s: `keep` of them, there before anyone comes by; each one lost
   * it lays again after `rest` seconds, going there to do it. `larder`: what it has put by already.
   */
  | { do: 'spin'; web: ThingId; keep: number; within: number; rest: number; larder?: { thing: ThingId; count: [number, number]; loot: LootId } }
  /** Sits still in its patch and only now and then shuffles a little way. */
  | { do: 'lurk'; roam: number; chance: number }
  /** Strolls around its home. */
  | { do: 'wander'; roam: number; chance: number }
  /**
   * Walks over to loose items it can see within `within` metres and puts them in its bag, the same
   * pick-up a player makes, until it carries `keep` things. With `throwables` it only wants things
   * made to be thrown, and with `want` only items of that category (food). `chance` is how readily it goes for one when it stops to think.
   */
  | { do: 'grab'; within: number; keep: number; chance: number; throwables?: boolean; want?: string }
  /**
   * Throws something from its bag at an enemy it can see `range` metres away, the same throw a
   * player makes: things made to be thrown first, and with `anything` whatever else it carries.
   * `chance` is how readily it throws when it stops to think.
   */
  | { do: 'throw'; range: [number, number]; chance: number; anything?: boolean }
  /**
   * Holding a launcher (a bow) with ammo for it in the bag, draws on an enemy `range` metres away with a clear line and
   * looses when fully drawn, aimed high enough to carry: the very draw and loose a player makes.
   */
  | { do: 'shoot'; range: [number, number]; chance: number }
  /**
   * Walks over to a big thing it can lift (crate, pot, barrel) within `within` metres and takes it up in
   * both hands, the same lift a player makes. Carrying one, it sets it down again now and then (`setDown`).
   */
  | { do: 'lift'; within: number; chance: number; setDown: number }
  /** Heaves what it carries at an enemy `range` metres away with a clear line, the player's own heave. */
  | { do: 'heave'; range: [number, number]; chance: number }
  /** Goes to a thing within `within` metres that spills loot when broken (crates, urns) and hits it until it breaks. */
  | { do: 'smash'; within: number; chance: number }
  /** On a raid on a place: carries off up to `carry` stacks from the place's stores and chests within `within` m, one at a time. */
  | { do: 'rob'; within: number; carry: number; chance: number; like?: BehaviourKind }
  /** On a raid on a place: kicks in a locked or barred door within `within` m that stands between it and its mark, `kick` harm every `every` s.
   * `like`: a mind takes to it as much as to that behaviour (so a new way needs no new roll of everyone's likes). */
  | { do: 'breach'; within: number; kick: number; every: number; like?: BehaviourKind }
  /** On a raid only: finds something that burns (thatch, timber, a haystack) within `within` metres, goes to it and sets it alight. */
  | { do: 'kindle'; within: number; chance: number }
  /** The watch: goes to the traveller its place is owed by (`ai.arrest`), stands before them within `near` metres and tells them; time up unpaid, it hates them (and hunts them). */
  | { do: 'arrest'; near: number }
  /** Lifts silver off a traveller from behind: how far off one is noticed and from how near it is done, the odds a look settles on it, the least worth it, the share taken and the most, and in seconds: patience, a rest after, how long the same traveller is let be, and how soon it is clean away. */
  | { do: 'filch'; within: number; reach: number; chance: number; least: number; share: number; most: number; patience: number; rest: number; again: number; away: number }
  /** Sees to trouble in its own place (`ai.tend`: a fire, a noise, a body, a burnt spot): sim/ai/tending.ts. */
  | { do: 'tend' }
  /** Work by hand with real things (sim/ai/chores.ts): reap ripe crops near the haunt with the tool for them, carry what the job yields to the store, fetch what the rack lacks from it. */
  | { do: 'chores'; field: number; load: number; reach: number; chance: number; /** Hunger past which they fetch themselves something to eat. */ hungry: number }
  /** On a raid: makes for its mark (the traveller it waylays, or the place it falls on) until within `near` metres; once its time is up, off the way it came. One of a band on a trip (`ai.trek`): walks there. */
  | { do: 'march'; near: number }
  /** Working a hall below ground (`ai.seek` with a spot): from one find to the next, opened, broken or picked up (sim/delving.ts). `like`: as for `breach`. */
  | { do: 'delve'; like?: BehaviourKind }
  /**
   * Below `below` of its health: drinks or eats something from its bag that heals (the player's own use of it), else,
   * with no enemy in sight (fled, or hidden in cover), rests and gets back `rest` health a second. Bleeding with no enemy
   * within `bind.clear` m, it stops and binds the wound (`bind.secs`).
   */
  | { do: 'mend'; below: number; rest: number; bind?: { clear: number; secs: number } }
  /**
   * Below `below` of its health with an enemy near: gives up, once a fight, with chance `chance` (plus `alone` times the
   * share of its own side near it that have fallen or fled): throws down what it holds and `purse` of its silver, kneels
   * and stays down. Foes' brains leave it be; struck again it stays down. Once no foe has been within `clear` m for
   * `ticks`, it gets up, warmer by `grateful` to the one it gave up to, and goes its way.
   */
  | { do: 'yield'; below: number; chance: number; alone: number; purse: number; clear: number; ticks: number; grateful: number }
  /**
   * Gets out of sight of an enemy more than `near` metres off, within `within` metres: behind a wall, a rise, a tree
   * or a big solid thing. It hides when below `below` of its health, and with `recharge` while its spells gather again;
   * then it steps out towards where the foe was.
   */
  | { do: 'cover'; within: number; near: number; below: number; recharge?: boolean }
  /**
   * Knows the traps about (anything that bursts on what steps on it, armed and heavy enough for the foe): with an
   * enemy coming, it goes round one within `within` metres and waits beyond it, so the foe's way runs over it.
   */
  | { do: 'lure'; within: number; chance: number }
  /** Eats or drinks from its bag what eases its most pressing need (`sate` effects) once that need is past `above`. */
  | { do: 'sate'; above: number }
  /** Goes to the routine place where its most pressing need eases (`NeedDef.at`) once past `above`, if it can pay. */
  | { do: 'seek'; above: number }
  /** Goes to see what a noise it could not see the cause of was (rules.senses.loud), for at most `ticks` after hearing it. */
  | { do: 'heed'; ticks: number }
  /** Follows fresh prints (sim/trails.ts) of someone it dislikes, print by print, within its `SenseDef.trail` m; gives up `ticks` after the last one it found. */
  | { do: 'track'; ticks: number }
  /**
   * Bolts from a fright: a loud noise (`BrainDef.startle`), fire, being hurt, or another kind of creature within `within`
   * metres. A flyer takes to the air, a walker runs; `distance` metres away. Its own kind within `spread` m bolt with it.
   */
  | { do: 'spook'; within: number; distance: number; spread: number }
  /**
   * Flies with its flock (needs `actor.fly`): shares a heading round its home within `roam` m, lands at the end of one
   * with chance `land` (beside flockmates already down, by food of `lure` category in sight, else high with chance
   * `high`: a roof or a treetop), sits `stay` ticks a think, then takes off with chance `lift` or when its flock does.
   */
  | { do: 'flock'; roam: number; land: number; stay: [number, number]; lift: number; high: number; lure?: string; /** Makes for shoals and boats hauling a catch within this many metres. */ shoals?: number }
  /** Follows its food through the water: loose food floating within `within` m first (thrown over the side it is a lure), then the nearest shoal, of which it takes `eats`. Fed, it lets be for `sated` seconds. */
  | { do: 'feed'; within: number; eats: number; sated: number }
  /**
   * Stalks boats: runs at a hull from below and batters it, then rests `rest` seconds. It makes one out within `within` m
   * by the share of these that hold: always `sight`, `noise` when under way, `glow` when lamps burn aboard after dark.
   */
  | { do: 'ram'; within: number; sight: number; noise: number; glow: number; rest: number }
  /** Swims about within `roam` m of where it lives, wherever it has the depth. */
  | { do: 'prowl'; roam: number }
  /** Hauls out to lie on a shore within `within` m, with chance `chance` a think, for `stay` ticks. */
  | { do: 'haul'; within: number; chance: number; stay: [number, number] }
  /** Startled, or with something it does not trust within `within` m: into the water and away, `distance` m. */
  | { do: 'dive'; within: number; distance: number }
  /** Walks its errand's way, and at the spot hunts its prey or potters within `potter` m (sim/world/awayLife.ts sets the stages). */
  | { do: 'errand'; potter: number };

/**
 * How a creature fights once it closes with a foe (`hunt`, `defend` and `follow` take one), the same for beasts and people.
 * It sizes the foe up from just out of reach, circles, spreads round the foe with others of its side, steps in to strike
 * and back out again, guards or backs off from a blow being wound up, and fights warily when hurt or maimed.
 */
export interface FightStyle {
  /** Metres beyond striking distance it hangs back at while it circles and looks for an opening. */
  space: [number, number];
  /** 0..1 how readily it steps in to strike each time it thinks (else it circles and waits). */
  press: number;
  /** 0..1 chance, each time it thinks, that it changes which way round it circles. */
  turn: number;
  /** 0..1 chance it raises its guard against a foe winding up or swinging close by (only with a weapon in hand). */
  guard: number;
  /** 0..1 chance it steps back out of the foe's reach while a blow is wound up or thrown, to let it miss. */
  wait: number;
  /** Radians it keeps between itself and others of its side fighting the same foe: they fan out and come from the sides. */
  flank: number;
  /** Below this share of health, or with a limb lost, it fights warily: presses half as often, keeps further off, backs towards friends. */
  wary: number;
  /** 0..1 how readily it goes in while the foe has its back to it, whatever the foe swings at (leave out: it never notices which way a foe looks). */
  behind?: number;
  /** 0..1 chance its guard goes up toward the side a foe's wound-up blow will come from (else held straight). */
  read: number;
}

/** Every behaviour name in the library. */
export type BehaviourKind = BehaviourDef['do'];

/** A spell a brain knows how to use: its runes, the distance band to the foe it likes it at, and how readily (0..1). */
export interface SpellHabit {
  runes: RuneId[];
  range: [number, number];
  chance: number;
}

/**
 * What makes one person themselves when they first appear (content/people.ts): how much they like each behaviour of
 * their brain (rolled a little differently for everyone, then kept on them as `ai.likes`), how they fight, and the
 * runes and spells on their sheet. Everything else about people is the same body and the same systems.
 */
export interface PersonMind {
  likes: Partial<Record<BehaviourKind, number>>;
  style?: FightStyle;
  runes?: RuneId[];
  spells?: SpellHabit[];
  /** How much winning over this kind takes, [low, high] (each person fixed within it): their feeling less this, plus the asker's charisma, sets how kindly they answer. */
  reserve?: readonly [number, number];
}

/**
 * How a kind takes in the world, all as numbers so kinds differ by data alone (sim/sight.ts, ai/senses.ts,
 * ecology/startle.ts, sim/trails.ts). Players are seen, heard and tracked by the same rules.
 */
export interface SenseDef {
  /** Metres it makes someone out in full light, straight ahead. */
  sight: number;
  /** Share of `sight` left in the black (1 or more: night eyes, they lose nothing; above 1 they see farther then). */
  dark: number;
  /** How far round it sees well, radians each side of where it faces (pi: all round). */
  arc: number;
  /** Share of sight left outside that arc (behind it). */
  behind: number;
  /** Noises carry to it this many times `rules.senses.loud` (keen ears above 1). */
  ears: number;
  /** Metres round it that it reads fresh prints (0: never follows a trail). */
  trail: number;
  /** Reads prints by eye, so only as far as light lets it (`dark` in the black); else by nose, light or not. */
  trailByEye?: boolean;
  /** How much a drawn weapon or a bleeding body unsettles it (`rules.senses.alarm`); 0 for beasts a blade means nothing to. */
  alarm: number;
  /** Metres it smells someone covered in blood from (less with less of it), whatever the light and whatever stands between. */
  nose?: number;
}

/**
 * A creature's mind as data: how far it notices things, and the behaviours it has, in order of
 * importance. Every few moments it goes down the list and does the first one that applies.
 */
export interface BrainDef {
  senses: SenseDef;
  /** Its side's feeling (-1..1) towards another side below which that side counts as an enemy. */
  hate: number;
  /** Loud things heard within this many metres (rules.senses.loud: blows, crashes, footsteps) make it think at once (`spook` bolts from them). */
  startle?: number;
  /** Uses doors as a player does: opens a shut one in its way and shuts it again behind. */
  doors?: boolean;
  behaviours: BehaviourDef[];
}

export interface LootEntry {
  /** What drops: this item, or (with `gear`) a piece of armour made at random. */
  item: ItemId;
  gear?: GearRoll;
  min: number;
  max: number;
  /** 0..1 chance this entry drops at all. */
  chance: number;
  /** Only where it was found at least this deep (0..1, `RealmDef.lattice.depth`). */
  deep?: number;
}

export interface LootDef {
  entries: LootEntry[];
}

export interface HabitatDef {
  /** Which realm it lives in (default: the surface). */
  realm?: RealmId;
  /** Lives in (or over) the sea, where it is this deep, not on `tiles`; `shoal`: only where a shoal runs; `fresh`: in rivers and lakes, not the sea. */
  water?: { depth: [number, number]; shoal?: true; fresh?: true };
  /** Rare: only this share of the stretches `size` m across hold any, `stock` of them, grown back over `regrow` days (else as `rules.herds`). */
  haunts?: { share: number; size: number; stock: number; regrow: number };
  /** Where one lives, ships far from anyone are this many times likelier not to come home. */
  wrecks?: number;
  thing: ThingId;
  tiles: TileKind[];
  /** How many hang around a traveller by day and night. */
  day: number;
  night: number;
  /** Group size range, by day and by night. */
  group: [number, number];
  nightGroup: [number, number];
  /** Keeps this many metres outside lived-in places (sites with villagers): never turns up in a town. */
  clear?: number;
  /** Scales how many hang around by the biome where they would turn up (deer thick in woods, boar rare on the steppe). */
  biomes?: BiomeWeights;
  /** Scales how many are about by season (content/year.ts ids; 1 where left out, 0 = none: asleep in its den, flown south). */
  seasons?: Readonly<Record<string, number>>;
  /** Kinds it lives on: the fewer of them a stretch holds, the fewer it feeds of these. */
  needs?: ThingId[];
  /** Kinds that keep it down: with them gone from a stretch, it holds half as many again. */
  hunted?: ThingId[];
  /** Below ground: only at least this deep, or only shallower than `shallow` (0..1: far from any way out). */
  deep?: number;
  shallow?: number;
}

/** Where a population entry is placed in a site. */
export type Placement =
  | { at: 'centre'; offset?: [number, number] }
  | { at: 'ring'; min: number; max: number }
  /** Inside each house (villages). `every` picks every n-th house starting at `first`. */
  | { at: 'house'; every: number; first: number; corner: 'near' | 'far' }
  /** One at each spot the layout keeps for a common store (a village's square, each city quarter's plaza). */
  | { at: 'store'; offset?: [number, number] };

export interface PopulationEntry {
  thing: ThingId;
  count: number;
  chance: number;
  place: Placement;
  /** For loose items: which item lies there. */
  item?: { id: ItemId; count: number };
  /** Raised in a structure (a passage recipe) whose mouth is at the spot; it stands bare when the structure has no room. */
  build?: string;
}
