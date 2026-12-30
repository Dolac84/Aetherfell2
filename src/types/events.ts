import type { HandDeedId } from './handDeeds';
import type { TileCellData } from './tiles';
import type { SkillId } from './player';
import type { ItemId, MaterialId, RuneId, SpellId, ThingId } from './defs';
import type { SceneKind } from './scenes';
import type { SwingDir } from './input';
import type { HornCall, Temper } from './temper';
import type { DamageKind } from './effects';
import type { VolumeBrickData } from './volume';

/** Turns in a traveller's story that are more than news: a job taken or done, a rank won or lost, a craft learned, someone at your side or gone from it, work you ordered ready, a raid falling, waking to the morning. */
export type Moment = 'taken' | 'done' | 'raised' | 'castOut' | 'learned' | 'joined' | 'left' | 'ready' | 'dread' | 'morning' | 'rival' | 'plea' | 'torn';

/** What moved, on a door's event: the height of its foot, its way of moving, and for a door of the 3D layer each cell with its shape byte before, [x, y, z, shape] flat. */
export interface DoorLeaf {
  z?: number;
  secs?: number;
  how?: 'turn' | 'part' | 'lift';
  cells?: number[];
}

/** What the living below ground are heard at close by (audio/sfx/deepCalls.ts). */
export type LivingAct = 'crop' | 'gnaw' | 'shut' | 'spin' | 'rolled' | 'stack' | 'topple' | 'knock';

/** Things that happened during a tick. Audio, render effects, UI and the network react to these. */
export type SimEvent =
  | { type: 'tileChanged'; x: number; y: number; cell: TileCellData }
  /** A 16 m block of the 3D layer changed (built, broken, burnt); carries the whole block. */
  | { type: 'volumeChanged'; brick: VolumeBrickData }
  /** The party went to another realm: everything in view is a different place now (friends are sent the new world). */
  | { type: 'realmChanged'; realm: string; x: number; y: number }
  | { type: 'ignited'; x: number; y: number; z?: number; by?: number }
  /** `tile` and `shape` are what stood there (a cell's shape; 0 on the ground). */
  | { type: 'burntOut'; x: number; y: number; z?: number; tile?: number; shape?: number }
  | { type: 'doused'; x: number; y: number; z?: number; /** Whose doing it was, where somebody put it out. */ by?: number }
  | { type: 'swing'; entity: number; dir: SwingDir; /** Analog angle (radians, see SwingDir). */ angle: number; x: number; y: number; /** 0..1 how wound up it was. */ power: number }
  /** Winding a blow up: `start` when the button goes down, `full` when it can be wound no further. */
  | { type: 'charge'; entity: number; stage: 'start' | 'full'; x: number; y: number }
  | { type: 'hit'; target: number; source: number; damage: number; blocked: boolean; parried: boolean; x: number; y: number; z: number; dir?: SwingDir; /** The swing's analog angle (radians, see SwingDir). */ angle?: number; power?: number; /** Ticks of hitstop. */ hold?: number; killed?: boolean; /** The blow's shove (m/s, along the ground). */ knock?: { x: number; y: number }; /** Body part struck (x, y, z are on it). */ region?: string; /** Material of the worn piece that turned the blow (it clangs, sparks on hard plate). */ armour?: MaterialId; /** The blow's damage kind. */ kind?: DamageKind }
  /** A weapon struck a wall, door, tree or stone. */
  | { type: 'strike'; /** Who swung. */ source: number; x: number; y: number; z: number; tile: number; material: string; weapon: DamageKind; power: number; recoil: boolean }
  | { type: 'tileBroken'; x: number; y: number; tile: number; z?: number; by?: number; /** In the 3D layer: each cell that went with it (a door's whole leaf) and the shape it had, [x, y, z, shape] flat. */ gone?: number[] }
  /** Flowers put down on a grave. */
  | { type: 'laid'; entity: number; x: number; y: number; z: number }
  | { type: 'returned'; entity: number; place: number; item: ItemId; count: number; x: number; y: number; z: number }
  | { type: 'death'; entity: number; def: ThingId; x: number; y: number }
  /** Someone gave up to `by`, or got clear of them badly hurt and has had enough (`raid`: it was on a raid). */
  | { type: 'beaten'; entity: number; def: ThingId; x: number; y: number; by: number; how: 'yielded' | 'fled'; raid?: true; /** The weapon they threw down. */ threw?: ItemId }
  /** Someone starts on a spell, saying its words aloud; `loud`: how loudly beside a plain voice (its runes' way of being spoken). */
  | { type: 'chant'; entity: number; spell: SpellId; loud: number; x: number; y: number }
  | { type: 'spellCast'; entity: number; spell: SpellId; x: number; y: number }
  | { type: 'spellBurst'; spell: SpellId; x: number; y: number; z: number }
  /** A beam drawn from the caster's hand to where it struck (render only; the burst there is its own event). */
  | { type: 'spellBeam'; spell: SpellId; x: number; y: number; z: number; tx: number; ty: number; tz: number }
  | { type: 'fizzle'; entity: number }
  | { type: 'runeLinked'; entity: number; rune: RuneId; x: number; y: number; z: number }
  /** A runebook thrust open to draw in, and clapped shut on `runes` drawn. */
  | { type: 'bookRaised'; entity: number; x: number; y: number; z: number }
  | { type: 'bookShut'; entity: number; runes: number; x: number; y: number; z: number }
  | { type: 'spellPrepared'; entity: number; spell: SpellId }
  | { type: 'runeLearned'; player: number; rune: RuneId }
  /** A door starts to swing (`secs` long, see ShapeMove; the way is open or shut at once). */
  | ({ type: 'doorToggled'; x: number; y: number; open: boolean } & DoorLeaf)
  /** A body in the way kept a door from shutting. */
  | ({ type: 'doorJammed'; x: number; y: number } & DoorLeaf)
  /** A fishing line at work (sim/ecology/angling.ts): cast, a bite, struck, straining, parted, thrown off, landed. */
  | { type: 'line'; entity: number; what: 'cast' | 'bite' | 'strike' | 'creak' | 'part' | 'loose' | 'land'; x: number; y: number; z: number }
  | { type: 'thrown'; entity: number; x: number; y: number }
  /** A launcher let go (a bowstring's snap): `power` 0..1 how far it was drawn, `ammo` whether anything flew. */
  | { type: 'loose'; entity: number; x: number; y: number; z: number; power: number; ammo: boolean }
  /** A phrase played on an instrument. */
  | { type: 'tune'; entity: number; x: number; y: number; z: number }
  /** Something flying point-first lodged where it struck: `soft` = in a body. */
  | { type: 'lodge'; entity: number; x: number; y: number; z: number; soft: boolean; speed: number }
  | { type: 'impact'; entity: number; x: number; y: number; /** Height of the thing's middle where it struck (m). */ z: number; strength: number }
  | { type: 'propBroken'; def: ThingId; x: number; y: number }
  /** A traveller's hand put to something (sim/handling.ts), said before what comes of it: where it takes hold, what it takes or lays down, the thing worked. */
  | { type: 'handled'; entity: number; how: HandDeedId; x: number; y: number; z: number; item?: ItemId; thing?: number }
  | { type: 'pickup'; player: number; item: ItemId; count: number }
  | { type: 'footstep'; entity: number; x: number; y: number; surface: string }
  | { type: 'jump'; entity: number }
  /** A bell was struck: by whom, and why (nobody's alarm when it only tells the hour). */
  | { type: 'rung'; entity: number; bell: number; alarm: boolean; x: number; y: number; z: number }
  /** Hurts closed, by whatever means: `amount` of life came back at once. */
  | { type: 'healed'; entity: number; amount: number }
  /** Two people struck a bargain; `coin`: silver changed hands. */
  | { type: 'dealt'; a: number; b: number; coin: boolean; x: number; y: number; z: number }
  /** Someone asleep was woken by a noise, a blow or a call. */
  | { type: 'woken'; entity: number; x: number; y: number }
  | { type: 'land'; entity: number; speed: number }
  /**
   * Water stirred: something fell, waded or swung through it. `z` is the surface; `force` 0..1 its energy against
   * `rules.splash.full`; `r` the size of what stirred it (m); `vx, vy, vz` its velocity there (m/s, vz < 0 = into it).
   */
  | { type: 'splash'; x: number; y: number; z: number; force: number; r: number; vx: number; vy: number; vz: number }
  /** Water flung out of what is held (a bucket). */
  | { type: 'poured'; x: number; y: number; z: number }
  /** A drop let go from a roof at `z`, falling to `to` (a floor or water); its landing is a `splash`. */
  | { type: 'drip'; x: number; y: number; z: number; to: number }
  | { type: 'say'; speaker: number; text: string }
  /** Someone stops a traveller for words, and the fight with them (sim/social/sceneTalk.ts). */
  | { type: 'scene'; kind: SceneKind; speaker: number; player: number; x: number; y: number; z: number }
  /** Wood laid on a fire (or a dead one lit); a fire gone out for want of it. */
  | { type: 'stoked' | 'fireOut'; entity: number; x: number; y: number; z: number }
  | { type: 'growl'; entity: number; x: number; y: number; /** Calling its own kind in: the far-carrying voice (a howl). */ call?: true }
  /** A creature's change of mind let out in its own voice (sim/ai/temper.ts), `at` whom; `cry`: raised to its mates, or answering one of theirs. */
  | { type: 'mood'; entity: number; mood: Temper; at?: number; cry?: 'call' | 'answer'; x: number; y: number; z: number }
  /** A war horn sounds (sim/rally.ts). */
  | { type: 'horn'; entity: number; item: ItemId; says: HornCall; x: number; y: number; z: number }
  /** A voice thrown by magic: `source`'s own, calling out where nobody stands (`carry`: how many times as far as a plain one). */
  | { type: 'voiceThrown'; source: number; text: string; carry: number; x: number; y: number; z: number }
  | { type: 'discovered'; locationId: number; name: string; x: number; y: number }
  /** News written in everyone's journal; `moment`: what kind of turn it is, when it is one the score marks. */
  | { type: 'journal'; text: string; moment?: Moment }
  /** A traveller came well into a far country, or back out onto plain land (null). */
  | { type: 'border'; player: number; land: string | null; x: number; y: number }
  /** A traveller came into a district of a city, or is no longer let walk it (`barred`). */
  /** `entity` had silver out of `player`'s purse behind their back. */
  /** Someone lying in wait shifts in their cover; bursts out of it (`seen`: found out first, and only stands up). */
  | { type: 'rustled'; entity: number; x: number; y: number; z: number }
  | { type: 'sprung'; entity: number; player: number; seen: boolean; x: number; y: number; z: number }
  | { type: 'filched'; entity: number; player: number; x: number; y: number; z: number }
  | { type: 'ward'; player: number; name: string; barred: boolean; x: number; y: number }
  | { type: 'containerOpened'; entity: number; x: number; y: number }
  /** A player opened a store (a ship's hold): their screen shows it beside the bag. */
  | { type: 'storeOpened'; player: number; entity: number }
  | { type: 'weatherShift'; wind: number }
  /** A shower has just reached this spot (a player stands there): the rain cloud the wind carried arrived. */
  | { type: 'rain'; x: number; y: number }
  | { type: 'thunder'; x: number; y: number }
  /** A star falls across everyone's sky: where it starts (compass angle and height, radians), which way it flies (0 = up, turning toward growing `az`), how bright (0..1). */
  | { type: 'fallingStar'; az: number; el: number; way: number; bright: number }
  | { type: 'skillUp'; player: number; skill: SkillId; level: number }
  | { type: 'notice'; player: number; text: string; moment?: Moment }
  | { type: 'playerJoined'; playerId: string; name: string }
  | { type: 'playerLeft'; playerId: string }
  /** A creature going about its living: eating (caps, or flesh), shutting its shell, spinning; or a trail mark set and knocked down. */
  | { type: 'living'; act: LivingAct; entity: number; x: number; y: number; z: number }
  | { type: 'trapSprung'; entity: number; x: number; y: number }
  /** A linked thing was switched (a lever thrown, a plate pressed or let up). */
  | { type: 'switched'; entity: number; x: number; y: number; on: boolean }
  | { type: 'froze'; x: number; y: number; z?: number }
  /** Something bears more than it easily can and groans under it, `strain` 0..1 of what breaks it. */
  | { type: 'strain'; x: number; y: number; tile: number; strain: number }
  | { type: 'thawed'; x: number; y: number; z?: number }
  | { type: 'shatter'; entity: number; x: number; y: number; /** Height of its middle where it broke (m). */ z: number }
  /** A traveller stepped into a wonder's heart's reach or out of it, or its gift did its work, on `entity` or just there (sim/hearts.ts). */
  | { type: 'heart'; thing: ThingId; act: 'enter' | 'leave' | 'act'; entity?: number; x: number; y: number; z: number }
  /** A recipe was finished (sim/rpg/crafting.ts). */
  | { type: 'crafted'; entity: number; recipe: string; x: number; y: number }
  /** A building piece was placed (laid, paved, raised or set down) by `entity`: `x`,`y`,`z` the middle of what now stands. */
  | { type: 'placed'; entity: number; recipe: string; x: number; y: number; z: number; course?: boolean }
  /** Taken from a store in a guarded home that is not theirs: `owner` is the home's first owner (a player id). */
  | { type: 'stole'; entity: number; owner: string; x: number; y: number }
  /** A traveller took something belonging to a place (a thing it set out, `site`): theft if its folk see it (sim/social/law.ts). */
  | { type: 'took'; entity: number; place: number; item: ItemId; count: number; x: number; y: number; z: number }
  /** Someone used a place's thing that makes a home (lay in its bed): the law hears it as `use` (rules.law.crimes). */
  | { type: 'used'; entity: number; place: number; x: number; y: number; z: number }
  /** An item broke (in the hands or flying into something). */
  | { type: 'itemBroke'; item: ItemId; x: number; y: number; z: number; /** The loose item that broke, if it was one. */ entity?: number }
  | { type: 'glide'; entity: number; open: boolean }
  /** A horn blown to call a craft. */
  | { type: 'call'; entity: number; x: number; y: number }
  /** A craft turning toward a call: it sounds its own horn back. */
  | { type: 'answer'; entity: number; x: number; y: number }
  /** A station taken, left or fed (fuel into a tank). */
  /** A boat let go from its moorings by hand (`place`: whose it was, and what it is worth). */
  /** A rope put round a captive's wrists, or taken off (`by` whoever did it; `place` where the watch held them). */
  | { type: 'tied'; entity: number; by: number; loose?: true; place?: number; x: number; y: number; z: number }
  /** The stroke a longship's crew row to as they close on a craft. */
  | { type: 'drum'; entity: number; x: number; y: number; z: number }
  | { type: 'castOff'; entity: number; craft: number; place?: number; worth: number; x: number; y: number; z: number }
  | { type: 'station'; entity: number; station: number; act: 'take' | 'leave' | 'feed' | 'mend' | 'drop' | 'weigh' | 'moor' | 'castOff' }
  /** Canvas ripped in more wind than it stands. */
  | { type: 'rip'; craft: number; x: number; y: number; z: number }
  | { type: 'locked'; entity: number; x: number; y: number }
  | { type: 'unlocked'; entity: number; x: number; y: number }
  | { type: 'equip'; entity: number; item: ItemId | null; /** Set when the hands changed by sheathing (R): put away or drawn. */ sheathe?: 'in' | 'out' }
  /** Armour put on (`item`), taken off (`item` null) or broken (`broke`) on one part of the body. */
  | { type: 'armour'; entity: number; region: string; item: ItemId | null; broke?: boolean }
  /** A limb of `region` was cut off; `lost` of them are gone now. */
  /** Blood washing off someone in water, rain or a bucketful; `clean` once none is left. */
  | { type: 'rinsed'; entity: number; clean: boolean; x: number; y: number; z: number }
  | { type: 'severed'; entity: number; region: string; limb: number; x: number; y: number; z: number }
  | { type: 'statusOn'; entity: number; status: string }
  | { type: 'regrown'; entity: number; region: string }
  /** Someone drank or ate one of this item (at their mouth). */
  /** A small thing worked by hand where it stands (a lantern's shutter). */
  | { type: 'latch'; x: number; y: number; z: number }
  | { type: 'consumed'; entity: number; item: ItemId; x: number; y: number; z: number };
