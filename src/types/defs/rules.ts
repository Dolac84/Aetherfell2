// Shapes of the world-wide rules (content/rules.ts): tuning not tied to one definition
import type { FishingRules } from '../fish';
import type { GroupRules } from '../groups';
import type { FamilyRules } from '../families';
import type { AfterRules, CaptiveRules, GoodDef, LawRules, PlaceRules } from '../places';
import type { DamageKind, Effect } from '../effects';
import type { FactionId, ItemId, MaterialId, RuneId, SpellId, StatusId, ThingId } from './ids';
import type { ItemStack } from '../items';
import type { SkillId, Stats } from '../player';
import type { SwingDir } from '../input';
import type { ItemCategory } from './items';
import type { HandlingDef } from './handling';
import type { GiftDef, Routine } from './social';
import type { LifeRules, TravelRules } from './needs';

import type { ReactionDef, SwingDef, TouchDef } from './swingRules';
import type { CarryRules, CraftRules, GatherRules } from './recipes';
import type { HerdRules, PaceRules, SenseRules } from './senseRules';
import type { TemperRules } from './temper';
import type { RuneRingRules } from './magic';

export type { ReactionDef, SwingDef, TouchDef } from './swingRules';

/** World-wide rules and tuning that are not tied to one definition. */
export interface RulesDef {
  /** The item used as money. */
  currency: ItemId;
  reactions: { heat: ReactionDef; soak: ReactionDef; chill: ReactionDef };
  /** What standing in or on stuff does to a body (sim/effects/touch.ts). */
  touch: TouchDef[];
  /**
   * Temperature of ground and cells, in degrees above (or below) their surroundings. A `heat` effect adds `perHeat` per
   * unit, a `chill` takes `perChill` (and up to `jitter` more). Heat first lifts a cold spot back to 0, then melts frost (`meltPerDegree` of it per degree), then
   * boils off damp (`dryPerDegree`); only what is left warms the spot. At `burns` or more fuel catches fire; at `freezes` or
   * less water turns to ice and damp to frost. Every `every` ticks each spot moves `relax` degrees back toward 0; from
   * `thaws` up, frost fades back into wet and ice melts. Spots at 0 are not kept, so only warm or cold spots cost anything.
   */
  temperature: { perHeat: number; perChill: number; jitter: number; meltPerDegree: number; dryPerDegree: number; burns: number; freezes: number; thaws: number; relax: number; every: number; limit: number };
  /** Only spots at least `wetNeeded` wet (0..255, rain on open ground counts) freeze; frost gives back `fade` as wet per step while thawing. */
  frost: { wetNeeded: number; fade: number };
  combat: {
    /** Guarding just before a blow lands staggers the attacker and shoves them back. */
    /** Within `window` ticks of raising a guard (plus `perLevel` a Blade level), and guarded no further off than `miss`, a blow is parried. */
    parry: { status: StatusId; ticks: number; shove: number; window: number; perLevel: number; miss: number };
    /**
     * A blocked blow does `damage` of itself with the guard held towards the side it comes from, up to `wrong` the farthest way
     * off (0..1 miss = how far round, in half turns); a guard held straight meets every blow but a thrust `still` off. It
     * staggers briefly and costs `stamina`, more the further off it was.
     */
    block: { status: StatusId; ticks: number; damage: number; wrong: number; still: number; stamina: number };
    /** Blade practice: xp per point of harm dealt or a blow `block`ed or `parry`d, only against a foe that fights back (a fleeing one gives `fleeing` of it). */
    practice: { harm: number; block: number; parry: number; fleeing: number };
    /** Each Blade level above the first winds a blow up `windup` quicker, at most `most`. */
    skill: { windup: number; most: number };
    /** Bodies heavier than `mass` kg are stunned for less; a stun left shorter than `least` ticks does nothing to them. */
    poise: { mass: number; least: number };
    /** A hit at least this strong staggers an actor. */
    heavyHit: { damage: number; status: StatusId; ticks: number };
    /**
     * Cutting off limbs: chance = `chance` x (overkill / the blow's most possible harm) ^ `curve` x `kinds[kind]`.
     * Only kinds listed here hurt limbs at all (a burn or fall does not). A blow on a limb passes only `core` of its harm
     * to the body's own health; losing a limb costs `shock` of full health (bleeding, fire and poison hit it in full).
     */
    sever: { chance: number; curve: number; core: number; shock: number; fatalUnder: number; /** Share of what it can take each hurt limb knits by itself in an hour. */ knit: number; kinds: Partial<Record<DamageKind, number>> };
    /** Armour against a physical blow: each point takes off `flat` and also `share` of what is left, at most `most` of it. */
    armour: { flat: number; share: number; most: number; /** Share of the armour's points a blow of this kind slips past (a point between plates, a hammer's jolt). */ pass: Partial<Record<DamageKind, number>> };
    /** What each way of swinging does. */
    swings: Record<SwingDir, SwingDef>;
    /** Holding the button winds a blow up: more stamina, more damage and knockback. Lengths in ticks. */
    charge: {
      /** Held for less than this and it is a quick swing. */
      tap: number;
      /** Held this long and the blow is at full strength. */
      full: number;
      /** Stamina drained every tick while winding up past `tap`. */
      stamina: number;
      /** Stamina needed to begin. */
      begin: number;
      /** Multipliers at full strength. */
      damage: number;
      push: number;
      reach: number;
      /** Stamina regrowth while winding up (fraction of normal) and walking speed (fraction). */
      regen: number;
      slow: number;
      /** Ticks from letting go to the blow landing when wound up. */
      snap: number;
      /** Extra ticks a fully charged blow keeps a guard staggered. */
      guardBreak: number;
      /** How far (radians) the view must turn from where a blow began before it becomes a cut instead of the thrust. */
      aimRadius: number;
      /** A press this many ticks before a blow could begin (late in a swing, or in hitstop) still begins it then. */
      buffer: number;
    };
    /**
     * Chaining blows (players): a press during a swing, kept `buffer` ticks, cuts the rest of its recovery short once `from` of
     * the recovery after the hit has passed, and the next blow begins at once, as long as you have the stamina to begin one.
     * Each blow in a chain winds up `windup` times as long as a fresh one (a running chain flows), and costs `stamina` times its stamina.
     */
    chain: { buffer: number; from: number; windup: number; stamina: number };
    /**
     * How weapons handle unless they say otherwise (content/handling.ts): a profile per damage kind,
     * then weight: every kg above `mid` multiplies wind-up, swing, charge and stamina by `slow`, and
     * hitstop, hitstun and knockback by `heft` (below `mid`, the other way). `thrown` = an item with no weapon of its own.
     */
    handling: { kinds: Partial<Record<DamageKind, HandlingDef>>; mid: number; slow: number; heft: number; thrown: number };
    /** Hitstun: a landed blow makes the one hit flinch. Ticks of `status`. */
    hitstun: { status: StatusId; base: number; perDamage: number; charged: number; max: number };
    /** Hitstop: a solid blow freezes both bodies for a moment (ticks). */
    hitstop: { base: number; perDamage: number; charged: number; max: number; blocked: number; parried: number; kill: number };
    /** The striker's own speed toward the foe (m/s, a drop counts `drop` of its fall) adds `per` of the blow's harm each, up to `most` times it. */
    momentum: { per: number; drop: number; most: number };
    /** A body shoved into a wall faster than `speed` (m/s) thuds: `harm` blunt per m/s over it (times its mass / 70), `strength` m/s makes the loudest thud. */
    slam: { speed: number; harm: number; strength: number };
    /** A blow from behind on one not fighting the striker does `damage` times as much and staggers `stun` times as long. */
    unaware: { damage: number; stun: number };
    /** Striking walls, doors, trees and stone. */
    surface: {
      /** Hits of wear on a weapon per unit of hardness, by damage kind (missing = 1). */
      wear: Partial<Record<DamageKind, number>>;
      /** Material hardness at which blows kick back, how long the one swinging flinches and gets thrown back, and the freeze. */
      recoil: { hardness: number; stun: number; push: number; hold: number };
      /** Hardness from which cutting and piercing weapons throw sparks. */
      spark: number;
      /** Wear on breakable things (doors, fences) mends this much per second. */
      mend: number;
    };
  };
  /** Fire: what it throws on the wind, how fast it spreads, how many may burn, and how it looks and sounds. */
  fire: {
    mote: ThingId;
    /** Chance scale for a flame to catch a neighbour per spread beat (times flammability, wind, heat). */
    spread: number;
    /** Ticks between spread beats. */
    beat: number;
    /** The weakest a dying fire spreads, as a share of full (a fire with little fuel left barely spreads). */
    dying: number;
    /** Fires farther than this (m) from every player burn out but no longer spread (they sleep). */
    sleep: number;
    /** Sparks on the wind: chance per burning spot per tick (+ per m/s of wind), and how many may fly at once. */
    spark: { chance: number; wind: number; max: number };
    /** Drawing: palette from hot to cool, flames per second for the whole view, per-fire rates, reach (m). */
    vfx: { palette: number[]; smoke: number[]; budget: number; flame: number; smokeRate: number; ember: number; range: number; pixel: number };
    /** Sound: fire voices (rate-limited one-shots per second), crackle level cap. */
    audio: { oneShots: number; crackle: number };
  };
  /** A fresh traveller. `prepared` runes are kept only if known. */
  start: { inventory: ItemStack[]; wield: ItemId | null; /** Worn from the start. */ worn: ItemId[]; prepared: RuneId[] };
  /**
   * The quick-use keys 1..4 on a new computer: an item id, '@throwable' (whatever flask you carry)
   * or '' for empty. Players change them in the bag (click an item, press the number).
   */
  quickUse: readonly string[];
  /** What each skill level-up adds. */
  skills: Record<SkillId, { maxHp?: number; maxMana?: number; maxStamina?: number }>;
  /** How far away (metres) you can reach a loose item to pull it into your open bag with the mouse. */
  pickReach: number;
  /** How fast everything falls (m/s²): physics uses it, and so does anyone aiming a throw. */
  gravity: number;
  /**
   * Water stirred by bodies and blows. `fall`: slowest drop (m/s) through the surface that splashes; `wade`: slowest
   * walk or swim (m/s) that leaves a ring each `step` metres it moves; `full`: the energy (joules, ½·mass·speed²) of the
   * biggest splash (force 1). Ripples, spray and sound all read the splash's force, size and velocity.
   */
  splash: { fall: number; wade: number; step: number; full: number };
  /**
   * Films (wet, blood) settle every `every` ticks, the land's chunks in `shares` turns within it. On open water they soak away `thin` times faster; one that lies on
   * water is carried `carry` of the way per metre of current (at most `most` a step) and spreads `spread` to each side.
   */
  films: { every: number; shares: number; thin: number; carry: number; most: number; spread: number };
  /** A body that bleeds spills `perDamage` blood (coat amount) per point of damage, at most `most`, under it. */
  bleed: { perDamage: number; most: number };
  /** Running water (types/water.ts): physics, the water's picture and its spray all read it. */
  current: CurrentRules;
  /** The sea and what sails on it: its swell, and how well a sail draws by the angle (degrees) between the bow and where the wind comes from. */
  sea: { swell: SwellRules; surf: SurfRules; drive: readonly (readonly [number, number])[]; sinking: SinkingRules };
  fishing: FishingRules;
  /** Rules every item follows, whatever it is. */
  items: ItemRules;
  /**
   * Places and the party. A place is filled with its people and creatures when someone comes within
   * `fill` metres. What lives there belongs to the place and stays until everyone is `keep` metres
   * away (it must be more than `fill`, or the place empties before you arrive).
   */
  /** `stage`: from how far out (past a place's edge) its ground starts loading, so it can rise as soon as the party is within `fill`. */
  /** `gather`: metres from home at which a gathering place draws a person a half as strongly (crowds spread over a city's squares). */
  /** `warm`: a city's plan is worked out while the party is within this many metres of its edge. */
  /** `hearts`: a wonder is known of, and its heart followed, once the party is within this many metres. */
  sites: { fill: number; keep: number; stage: number; gather: number; warm: number; hearts: number };
  /** Ground further than `keep` chunks from every traveller is forgotten when nothing lasting changed on it, and the weather's
   * films there are let go. World ground is loaded ahead of need: every chunk within `ahead` chunks of a traveller, nearest first, built `rows`
   * tile rows a step (a chunk is about 65) after the land's costly pieces under it (ways, city plans; one a step),
   * so neither a step nor a frame (drawing reads only loaded ground) ever builds much at once. */
  chunks: { keep: number; ahead: number; rows: number; lead: number };
  /**
   * Hired hands (sim/social/party.ts): a day's wage is `base` + `perLevel` for each skill level past the first; they ask
   * `days` of it to join (less as they warm to you, by `regard`), then a day's at each dawn from whoever hired them.
   * Each traveller leads `most` + one per `perCharisma` charisma levels; after `unpaid` dawns unpaid a hand goes home.
   */
  /**
   * Riding (sim/rpg/riding.ts): the reins share walking keys give and a gallop's; the mount's stamina a gallop spends a second;
   * share of bucking each Athletics level past the first takes off; knockback (m/s) that unseats; how near a mount must be
   * to get on; Athletics xp a second ridden; the share of a standing eye's height in the saddle.
   * `feed`: what a mouthful from the hand does: health, wind, trust, and seconds off its breaking (a wild one; never more than `last` of them).
   */
  riding: { trot: number; gallop: number; tire: number; skill: number; keep: number; reach: number; xp: number; eye: number; feed: { heal: number; wind: number; trust: number; calm: number; last: number }; /** Folk with a beast of their own: farther than `up` m to go they fetch it (from at most `fetch` m), within `down` m of a foe or the spot they get off. `mine`: said to whoever gets on it. */ own: { up: number; down: number; fetch: number; mine: string; grudge: number } };
  hire: { base: number; perLevel: number; days: number; regard: number; most: number; perCharisma: number; unpaid: number; sour: number; /** How near (m) you must stand for one going home unpaid to take back what is theirs. */ reach: number };
  /** Metres from every player beyond which bodies sleep (no physics, so far chunks are not dragged back in). */
  awake: number;
  /** The sim's level of detail. `pace`: rows [within m, every n ticks], how often brains far from every player think
   * (they still walk every tick). `rest`: a still thing lying on its floor (not a creature) is looked at once every
   * `rest` ticks, staggered, so a city's thousands of pots and chairs cost almost nothing until something moves them. */
  lod: { pace: readonly (readonly [number, number])[]; rest: number; paths: number };
  /** Crafts keep their cells at the dock (a quiet corner of the 3D layer nobody walks to), in slots `spacing` apart, `row` to a row.
   * All of these are whole bricks (16 m), so a hull is copied in brick by brick. */
  crafts: { dock: { x: number; y: number; z: number }; spacing: number; row: number };
  /** Co-op (seconds): a friend silent for `timeout` is let go (plus `loadGrace` just after joining, while their
   * world builds); a guest waits `joinWait` for the host's world and, once playing, tries `retries` times to rejoin. */
  coop: {
    timeout: number; loadGrace: number; joinWait: number; retries: number;
    /** Event kinds a guest makes for its own traveller at once (the host's copies of them are dropped). */
    foresee: readonly string[];
    /** Event kinds of our own hands made at once too: the host's copy is dropped only when it matches one already shown. */
    hands: readonly string[];
    /** Ticks others are drawn behind the host's newest word, so an update is always on hand to move towards. */
    behind: number;
    /** Travellers within this many metres of a quest giver share its silver evenly (whoever hands it in gets what is left over). */
    share: number;
  };
  /** The day and its hours (content/day.ts asks these). */
  day: DayRules;
  /** Where townsfolk spend the day when their role says nothing else. */
  routine: Routine;
  /**
   * Who is who. `player`: the travellers' own faction. `folk`: the people of the villages, whose
   * opinion of the party colours greetings and trade. `default`: anything that names none.
   */
  factions: { player: FactionId; folk: FactionId; default: FactionId };
  /** A fresh character sheet, the same for everyone (skills start at level 1). */
  sheet: { stamina: number; mana: number; stats: Stats };
  /**
   * People: `spread` = how far each person's likes stray from their kind's (±share), so no two act quite alike.
   * Personal feelings: `hurt` lost towards whoever hurts them, `saved` gained towards whoever kills a foe of theirs
   * within `witness` metres; at most `remember` people are remembered (the oldest go first).
   */
  people: { spread: number; hurt: number; saved: number; /** A beast that eats what you put down warms to you by this much (its kind looking on, half). */ fed: number; witness: number; remember: number };
  /** Below `hurt` of its health and `clear` m from the party it ran from, a creature has had enough and goes `away` m off. */
  /** Beaten and running: below `hurt` of their health they have had enough once `clear` (m) of the party; `shake`: how far unseen, or `sight` in plain view, they must get before they stop running; no rest within `rest` of who beat them; `away`: how far off they make for. */
  rout: { hurt: number; clear: number; away: number; shake: number; sight: number; rest: number };
  life: LifeRules;
  /** Travellers' hunger, tiredness and cold (off unless the world's switch is on). */
  travel: TravelRules;
  /** Music played for real (sim/social/tunes.ts): ticks a phrase lasts, how far it is listened to (m), the status it `gives` (`each` ticks a phrase up to `most`), company eased, chance a listener tosses a coin (more by `charm` a charisma level, never their last `keep`), folk who stop for a traveller's tune and what it teaches a head, prices of a `round` and a `song`, how the round `warms` the room, and the place row a song leaves. */
  tunes: { phrase: number; reach: number; gives: string; each: number; most: number; company: number; coin: number; charm: number; keep: number; crowd: number; xp: number; round: number; song: number; warms: number; sung: string };
  groups: GroupRules;
  places: PlaceRules;
  family: FamilyRules;
  good: Readonly<Record<string, GoodDef>>;
  law: LawRules;
  after: AfterRules;
  /**
   * Firewood (sim/hearthwood.ts): the `log` a household lays by with the `axe` it cuts it with; how many a `winter` takes, the share of
   * that a household has by the first day of it (`thrift`, least and most), the `least` kept the rest of the year; `fire` logs laid on at a
   * time, each burning `hours` [in winter, else]; how far (m) from home the fire is theirs (`reach`), they see to it (`near`) and fell trees (`fell`).
   */
  firewood: { stack: ThingId; log: ItemId; axe: ItemId; winter: number; thrift: [number, number]; least: number; fire: number; hours: [number, number]; reach: number; near: number; fell: number; /** How much a log given warms them. */ warms: number };
  /**
   * A night out (sim/ai/nightWatch.ts, sim/nightFires.ts): the party's fire is within `reach` m; followers within `near` take turns of `turn` hours sitting up, see trouble `wake` m off
   * (half that dead tired) and drop off past `nods` weariness. Rain eats an open fire `rain` times as fast. Raiders see one `seen` times its light's reach away; each look `draw` of them come, a band for `hunt` s.
   */
  camp: { reach: number; near: number; wake: number; turn: number; nods: number; rain: number; seen: number; draw: number; hunt: number };
  /** Giving (sim/social/giving.ts): choices offered at `most`, how much gifts warm one person in a `day`, and when a friendly soul feeds a hungry traveller. */
  gifts: { most: number; day: number; treat: { hunger: number; liked: number }; rows: readonly GiftDef[] };
  /** Graves (sim/graves.ts): what is laid on them, how many a record keeps, how many a place starts with, how near kin must be to see and how much it `warms` them; kin bring flowers daily for `fresh` days, then every `every`, picked within `pick` m. */
  graves: { flowers: ItemId; most: number; old: number; near: number; warms: number; fresh: number; every: number; pick: number };
  captives: CaptiveRules;
  gather: GatherRules;
  carry: CarryRules;
  crafting: CraftRules;
  /**
   * Feet on the ground (sim/footing.ts), for every walker alike. Ground slicker than `firm` (its slide, frost on it) holds
   * momentum: each 20 Hz tick feet keep (slide - firm) / (1 - firm) x `grip` (at most 0.95) of their old speed (ice slides, frost barely). Loose ground
   * (a material with `kick`) soaked full loses `mud` x kick of its pace; wading keeps 1 / (1 + depth x `wade`) (both via bodyPace `ground`).
   */
  footing: { firm: number; grip: number; mud: number; wade: number };
  /** The season's ice: at full thickness it bears `bears` kg (by the square of its thickness). Past `groans` of that it cracks, losing `wears` (0..255) a look, every `every` ticks; a crouching body spreads its weight (`low`). When it breaks, ice round it that bears less than `takes` of the load goes too. Walkers keep off ice that would not bear `trust` kg. */
  ice: { bears: number; groans: number; wears: number; every: number; low: number; takes: number; trust: number };
  /** Crouching: body and eye at `height` of standing (its pace, sight and steps are in `pace` and `senses`). */
  crouch: { height: number };
  /** Running flat out, everyone's: times walking pace, stamina a second. */
  sprint: { pace: number; cost: number; jog: number };
  /**
   * Lying down (sim/rest.ts, Z or a bed): each game hour gives `rough` (no bed) or the bed's own `sleep.hourly`. A foe within `near` m (asleep, `wake` m)
   * coming for you wakes you (or forbids lying down); you rise as a new part of the day starts with rest need at most `rested`, or after
   * `most` hours. While every traveller in a world lies down it runs up to `speed` steps per real step, at most `budget` ms of a frame.
   */
  rest: { /** Share of health at which hunger, cold or thirst wakes a sleeper. */ ail: number; rough: Effect[]; near: number; /** How near a foe gets before a sleeper with nobody on watch starts up. */ wake: number; rested: number; most: number; speed: number; budget: number; /** How much of a noise's reach still wakes someone asleep, and seconds they then stay up. */ ears: number; roused: number };
  pace: PaceRules;
  /** Out of breath: below share `from` of its stamina any body has `status`, until it has `until` back; a fighter then stands off to breathe (sim/ai/tactics.ts). */
  wind: { status: StatusId; from: number; until: number };
  /**
   * What worn gear costs, by its weight over the body's carry limit (strong bodies bear it better): that share times
   * `pace` off walking speed (times `swim` in deep water), `rest` off stamina regain, `swing` more stamina a blow; each at most `most`.
   */
  burden: { pace: number; swim: number; rest: number; swing: number; most: number };
  /** Harm of these kinds runs on from a body that conducts (wet, metal-clad) to others within `reach` m: `keep` of it, at most `jumps` bodies, drawn as `look` (a spell id). */
  conduct: Partial<Record<DamageKind, { reach: number; keep: number; jumps: number; look: SpellId }>>;
  senses: SenseRules;
  /** What a change of mind lets out, war cries and war horns (sim/ai/temper.ts, sim/rally.ts). */
  temper: TemperRules;
  ring: RuneRingRules;
  /** The runebook's list of spells cast lately: `first` of them at the first level of evocation, `perLevel` more a level, never over `most`. */
  recent: { first: number; perLevel: number; most: number };
  herds: HerdRules;
}

/** Colours of the screen furniture (content/hud.ts), as CSS colours. */
export type HudTheme = Readonly<Record<
  | 'text' | 'textSoft' | 'dim' | 'bright' | 'gold' | 'brass' | 'brassFaint' | 'brassGlow' | 'brassLit'
  | 'ink' | 'inkGlass' | 'inkSoft' | 'inkKbd' | 'inkDeep' | 'panel' | 'button' | 'buttonOn' | 'edge' | 'leather'
  | 'rune' | 'aether' | 'warn' | 'warnEdge' | 'danger' | 'go' | 'place' | 'friend'
  | 'hpTop' | 'hpBottom' | 'stTop' | 'stBottom' | 'mpTop' | 'mpBottom'
  | 'mapFound' | 'mapUnknown' | 'mapFoe' | 'mapFriend' | 'mapHeart'
  | 'moodHostile' | 'moodGuarded' | 'moodFriendly' | 'moodWarm' | 'stageGlow', string>>;

/** Hours as a share of the day (0 midnight, 0.25 six o'clock, 0.5 noon). */
export interface DayRules {
  /** Real minutes one whole day lasts. */
  minutes: number;
  /** When the sun crosses the horizon in the morning (it sets the same distance after noon). */
  sunrise: number;
  /** Night (creatures of the dark wake, others sleep, auroras may show) runs nightFrom..nightUntil. */
  nightFrom: number;
  nightUntil: number;
  /** After night comes morning until morningUntil, then afternoon until afternoonUntil, then evening. */
  morningUntil: number;
  afternoonUntil: number;
}

/** Rules every item follows (content/rules.ts `items`). */
export interface ItemRules {
  /** Blows an item takes before it breaks, by category, when its definition gives none. */
  durability: Record<ItemCategory, number>;
  /** What an item is made of, by category, when its definition does not say. */
  material: Record<ItemCategory, MaterialId>;
  /** Ticks of eating or drinking one, by category, when its definition gives no `channel`: hurt, and it is broken off. */
  channel: Partial<Record<ItemCategory, number>>;
  /** What you are doing while it channels, by category ('eating'); anything else is 'reading'. */
  doing: Partial<Record<ItemCategory, string>>;
  /** How anything without fighting numbers is swung: harm grows with weight, heavy things are slow. */
  improvised: { damage: number; perKg: number; kind: DamageKind; reach: number; speed: number; slowPerKg: number; push: number; pushPerKg: number };
  /** G: looking further down than this pitch (-1..1) sets the held item at your feet; otherwise it is thrown. */
  dropPitch: number;
  /** A thrown item flying into something at least this fast (m/s) takes a blow. */
  impactSpeed: number;
  /** A thrown or loosed item flying this fast (m/s) strikes as hard as its swung blow (times its handling's `thrown`); harm grows with speed. */
  strikeSpeed: number;
  /** Tangent of the look's rise per unit of pitch (the view is sheared, not turned): where the middle of the view points, for launchers. */
  lookTan: number;
  /** Height above the feet (m) a launcher looses from: the eye, where it is aimed. */
  looseFrom: number;
  /** What a fallen player's bag becomes where they fell (a thing with a `store`): it never wanders off. */
  fallenBag: ThingId;
}

/**
 * Running water. A river's surface leans downhill: from `steep[0]` (m per m) it starts to run, by `steep[1]` it runs at
 * `speed` (m/s). Steeper still, from `rush[0]` to `rush[1]`, it turns to white water running up to `rushSpeed` times as
 * fast: rapids, and falls at the top end (the same rule, only steeper). Everything in it is carried toward the water's
 * speed at `grip` x radius² / √mass per second (bigger and lighter things go sooner); a swimmer steering against it
 * keeps that rate's share (rate / (1 + rate)). `spray`: tries per second to find white water within `reach` m of the eye
 * and throw a splash there (one in `rush` of them do). `bank`: within this many metres of the bank the water runs slower
 * and less white, easing from still at the edge to full at `bank` m out (the middle of a river is its fastest).
 */
export interface CurrentRules {
  steep: readonly [number, number];
  speed: number;
  rush: readonly [number, number];
  rushSpeed: number;
  grip: number;
  spray: { tries: number; reach: number };
  bank: number;
}

/** Waves breaking on a shore open to the sea (types/surf.ts): how high, how far out and how far up the land all follow the swell's height. */
export interface SurfRules {
  /** Seconds between waves, metres between their crests, and how far off the shore (m) they begin to stand up. */
  period: number;
  length: number;
  reach: number;
  /** For each metre of swell: a wave's height; and `[in no swell, more for each metre of it]` how far out (m) it breaks and how high up the shore (m) it runs. */
  lift: number;
  breaks: readonly [number, number];
  run: readonly [number, number];
  /** A wave's face and its back (m), and the share of a beat it takes to run up the shore; the rest it slides back. */
  steep: number;
  tail: number;
  rise: number;
  /** Shelter: the share of sea within `around` m either way from which waves come at all, and in full. */
  around: number;
  open: readonly [number, number];
  /** Its push on whatever is in it: m/s for each metre of its height, and the share of that which draws back out between waves. */
  shove: number;
  undertow: number;
  /** A crest this high (m) slaps whoever stands in it; the most of a noise its roar drowns. */
  slap: number;
  drown: number;
}

/** The open sea's long waves: fixed directions the wind only weights (one that turned with it would slip by metres far from the world's middle). */
export interface SwellRules {
  /** Height (m) of a crest over the still water: in no wind, for each m/s of it, and this many times more again under a full storm. */
  base: number;
  wind: number;
  storm: number;
  /** Grows from nothing at the bank to full this many metres out. */
  shore: number;
  /** Each wave's length (m); their directions are spread evenly round the compass. */
  waves: readonly number[];
}

/** A hull that fills and goes down. */
export interface SinkingRules {
  /** The most of a hull-full a second that comes in through holes, however many. */
  fill: number;
  /** How much a hole in her side lets in with the water up to her rim, next to one under her floor. */
  sides: number;
  /** Radians she leans (bow, side) when full, how steeply she goes down, how she lies on the bottom, and the most she turns a second. */
  lean: readonly [number, number];
  plunge: number;
  lies: number;
  turn: number;
  /** m/s she goes down at first and at most, and how much faster each second. */
  speed: readonly [number, number];
  gain: number;
  /** What of her comes up: one every `every` ticks, one for each `cells` of her there were, at most `most`. */
  flotsam: { item: ItemId; every: number; cells: number; most: number };
  /** The pull on whoever floats over her (m/s at her middle), how far past her ends it reaches and how long (s) it lasts. */
  pull: { speed: number; past: number; last: number };
}
