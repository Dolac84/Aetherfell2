import type { ScatterDef, UnderBiomeDef } from './under';
import type { BodyRegionId, OutfitEntry } from '../gear';
import type { BrainId, FactionId, ItemId, LootId, MaterialId, RealmId, SpriteId, ThingId } from './ids';
import type { Color } from '../math';
import type { DamageKind, Effect } from '../effects';
import type { SwingDir } from '../input';
import type { LivingAct } from '../events';
import type { AirDef } from '../sky';
import type { HandlingDef } from './handling';
import type { CraftDef, StationDef } from '../craft';
import type { SpeechDef } from './speech';
import type { PersonMind } from './brains';
import type { HitchDef, YieldDef } from './recipes';
import type { HeartDef } from './hearts';


/** Which family of sounds a material makes underfoot and when struck. */
export type SoundClass = 'soft' | 'wood' | 'stone' | 'metal' | 'flesh' | 'water' | 'glass' | 'snow' | 'ice' | 'sand';

export interface MaterialDef {
  name: string;
  /** 0..1 chance that heat sets a body of this material alight. */
  flammability: number;
  /** How long a body of this burns once lit (ticks). */
  burnTicks: number;
  /** Damage multipliers by kind; missing kinds are ×1. */
  resist: Partial<Record<DamageKind, number>>;
  sound: SoundClass;
  /** Floats on water instead of sinking. */
  floats: boolean;
  /**
   * 0 (soft) .. 1 (hard as stone and iron): how much striking it hurts a weapon, how hard it rings
   * and kicks back, and whether sparks fly.
   */
  hardness: number;
  /** What flies off when it is struck: a kind of mote the renderer knows, its colour (0xRRGGBB), how many and how big. */
  debris?: { kind: 'dust' | 'leaf' | 'frost' | 'water' | 'crumb'; colour: number; amount: number; size: number };
  /** Loose ground: share of its debris a footfall kicks up (a hard landing more, in a ring). None: firm underfoot. */
  kick?: number;
  /** 0..1 how well it carries harm that runs on (`rules.conduct`): a body of it, or wearing it, passes that on. */
  conducts?: number;
  /** Warm-blooded: a living body of it breathes mist in cold air (content/particles.ts BREATH). */
  breath?: boolean;
  /** What breaking it drops (a tile's own `yield` comes first). */
  yield?: YieldDef;
  /** How hard wheels roll over it (cart drag ×, default 1). */
  roll?: number;
  /** Share of their pace feet keep walking on it (deep snow, soft sand; default 1). */
  step?: number;
}

export interface LightDef {
  r: number;
  g: number;
  b: number;
  radius: number;
  flicker: number;
  /** false = a glow with no fire (a lantern behind glass, an aether tank): no flame motes on top. */
  flame?: boolean;
  /** Height of the light above the thing's base (default 1 m), so a lamp lights from its flame, not from above it. */
  at?: number;
}

/** Light given off by something carried in the hand. `flame` = real fire (it throws flame motes and can be told apart from a glow). */
export interface HeldLightDef extends LightDef {
  flame: boolean;
}

export interface WeaponStats {
  name: string;
  damage: number;
  kind: DamageKind;
  /** Metres. */
  reach: number;
  /** Swing time multiplier — heavy weapons are slow. */
  speed: number;
  /** Knockback multiplier. */
  push: number;
  /** Tint for the first-person view model. */
  tint: Color;
  /** Extra effects on whatever it hits, scaled with the blow (a venomous bite, a freezing blade). */
  effects?: Effect[];
  /** The swings a creature wielding it may choose (default: just a thrust). Players choose with the mouse. */
  swings?: SwingDir[];
  /** 0..1: how often a creature winds a blow up for a heavy one before swinging (a brute with a hammer telegraphs). */
  charge?: number;
  /** How it handles, where it differs from what its damage kind and weight give (content/handling.ts). */
  handling?: HandlingDef;
  /** A launcher (a bow): a drawn blow let go looses ammo from the bag instead of swinging. */
  shoots?: ShootDef;
}

/** How a launcher looses: drawing it is the blow's charge, letting go sends the first fitting ammo in the bag along the look. */
export interface ShootDef {
  /** What it looses: items whose `ammo` is this. */
  ammo: string;
  /** Speed (m/s) at full draw. */
  speed: number;
  /** Share of that speed a quick tap still gives. */
  tap: number;
  /** Ticks to set the next one to the string (times the weapon's `speed`). */
  nock: number;
  /** Ticks from beginning to draw till the shaft is on the string: it is not let go sooner. */
  set: number;
}

/** Flies point-first (an arrow): drawn along its flight, and striking at `stick` m/s or more it lodges there (wall, ground or body) instead of bouncing. */
export interface FlightDef {
  stick: number;
}

/** A burst of effects around a point. */
export interface Burst {
  radius: number;
  effects: Effect[];
}

/**
 * A realm is a space with its own ground, its own light and its own sky (or none). Every system works
 * the same in every realm — fire, rain, blows, creatures, light, saving — because a realm is only the
 * set of tiles, cells, things and places that are loaded right now. Travelling swaps one set for another.
 */
export interface RealmDef {
  name: string;
  /** Open sky overhead: sun, moon, stars, clouds and rain reach the ground. False = rock overhead (nothing falls, nothing is lit but by fire). */
  sky: boolean;
  /** How its ground is made (code in sim/world): 'surface' = the land grown from the seed; 'lattice' = halls and corridors laid on a grid under the land. */
  ground: 'surface' | 'lattice';
  /** Height of its floor (metres), for realms with a flat floor. */
  floor: number;
  /** Underground look: how much light there is without lamps (0..1), the colour of the dark, and how far you see through it (metres). */
  ambient: number;
  fog: readonly [number, number, number];
  fogDist: number;
  /** Motes floating in the air here (dust in the halls); used when the realm has no sky biome of its own. */
  air?: AirDef;
  /** Surface fog lying everywhere here (0..1, `SurfaceFogDef`), before damp and water add theirs. */
  surfaceFog?: number;
  /** What lies in the halls of a lattice realm: for each hall, each entry is placed with this chance (at its middle, in a corner, or along a wall). */
  scatter?: ScatterDef[];
  /** A lamp every traveller carries here, so the dark can be explored (colour, reach in metres, flicker). */
  glow?: { r: number; g: number; b: number; radius: number; flicker: number };
  /**
   * How a lattice realm reads the land above (sim/world/underSpot.ts). `tile`: the unbreakable rock of the roof, `shell` cells thick. Clear heights over
   * corridors and halls. Under ways: an artery the way's half-width plus `widen`, its height by the way's rank (1 trail…3 highroad).
   * Under rivers and lakes: water `sink` m below the floor and up to `depth` deep, an open shore `bank` m wide, clear `height`
   * over the shore and `rise` m more per metre out over the water, up to `max`.
   */
  lattice?: {
    tile: string;
    shell: number;
    corridor: number;
    hall: number;
    /** Under ways: paving by rank, a kerb along both sides, and a lamp on the wall about every `lamp.every` metres. */
    way: { widen: number; height: readonly number[]; floor?: readonly string[]; kerb?: string; lamp?: { thing: ThingId; every: number } };
    /** `boats`: one left tied to nothing along about every `every` m of bank, `flood` of her full. */
    water: { bank: number; height: number; rise: number; max: number; sink: number; depth: number; boats?: { thing: ThingId; every: number; flood: number } };
    /** Regions dug each their own way (content/underBiomes.ts), about `zone` metres across. */
    biomes?: Readonly<Record<string, UnderBiomeDef>>;
    zone?: number;
    /** Rivers of the dark alone, winding where noise of this `scale` crosses its middle, `width` wide, where `share` of the land allows. */
    streams?: { scale: number; width: number; share: number };
    /** Depth 0..1: 0 at a way out, 1 at `far` m or more from the nearest one (sim/world/underDepth.ts). */
    depth?: { far: number };
    /** The air below where a biome names none, and how much warmer it is at full depth (the rock's own heat). */
    air?: { heat: number; damp: number; deep: number };
    /**
     * Openings in the roofs of tall halls up to the land (sim/world/skylights.ts): `share` of halls at least `minCeil` m
     * tall and `minHall` m from middle to wall get one, kept `clear` m from any place, way or water up top. A hole of
     * `radius` m with `cracks` cracks `crackLen` m long; `chimney` m of rock line the shaft above the roof, which widens
     * `flare` m for each metre up (so a slanting sun or moon still finds the floor and its patch creeps). Up top: `hole`
     * and `crack` tiles, the ground sunk `sink` m. `light`: the sun (`sun`, a share of the land's) or moon (`moon`, its
     * colour) falls through; a soft `fill` lamp of the sky's light (`gain`, with `sun` of the sun's own thrown about off the walls, or `moon` of the moon's; `radius` m) hangs under each hole, out to `reach` m.
     */
    skylights?: {
      share: number;
      minCeil: number;
      minHall: number;
      clear: number;
      radius: readonly [number, number];
      cracks: readonly [number, number];
      crackLen: readonly [number, number];
      chimney: number;
      flare: number;
      /** The roof below is broken this much wider than the pit on the land (m), so whoever leaps in falls clear of its edge. */
      wide: number;
      /** Rain gathered under the hole: `depth` m down from the floor (deep enough to take a fall), out to `rim` m past the hole. */
      pool: { depth: number; rim: number };
      hole: string;
      crack: string;
      rim: string;
      sink: number;
      light: { sun: number; moon: readonly [number, number, number]; fill: { gain: number; sun: number; moon: number; radius: number }; reach: number };
    };
  };
  /** The land's places that have a cavern beneath them are places here too, named by this pattern (`{name}` = the place above). */
  places?: { name: string };
  /** Where a travelling party appears when it comes here (relative to the way in), and which thing is placed there so it can go back. */
  arrival?: { thing: ThingId };
  /** Where a party wipe in this realm sends the survivors. */
  wipe?: RealmId;
  /** How close the whole party must be to a way in to take it (metres). */
  gather: number;
  /** Music mood while here. */
  mood?: Readonly<Record<string, number>>;
}

export interface ThingDef {
  name: string;
  /** Plural for quests and journal lines ("wolves"); defaults to name + 's'. */
  plural?: string;
  body: {
    radius: number;
    height: number;
    mass: number;
    /** Pushes other solid bodies apart. */
    solid: boolean;
    /** Ignores gravity and ground (sparks, magic bolts). */
    ghost?: boolean;
    /** Never moves on its own unless something shoves it (torches, plates). */
    anchored?: boolean;
    /** Goes straight to the bottom in water (an anchor); anything else bobs on the surface. */
    sinks?: boolean;
  };
  /**
   * Hangs on a wall instead of standing on the floor (a wall torch, a sconce). Placed against a wall
   * (a building's inner wall, a hall's edge) it hangs `height` metres above the floor, with its middle
   * `flush` metres from the wall face (0 = touching it), so it shows on the wall and not in the room.
   */
  mount?: { height: number; flush: number };
  /** Hangs from its top and swings there (1 = as freely as a lamp on a hook, content/propRocks.ts). */
  hangs?: number;
  material: MaterialId;
  health?: { hp: number; armor: number };
  faction?: FactionId;
  /** Walks and fights. The weapon is its natural one (fangs, fists) when nothing is wielded. */
  actor?: {
    speed: number;
    weapon: WeaponStats;
    /** Also flies (sim/ai/flocking.ts): holds itself up in the air while its brain flies or lands. */
    fly?: FlyDef;
    /** Lives in the water (sim/ai/swimming.ts): moves under and over it wherever it has the depth. */
    swim?: SwimDef;
    /** How its body turns and gathers speed: a row of content/motion.ts (default 'biped'). */
    motion?: string;
  };
  brain?: BrainId;
  /** A person's own likes, fighting style and magic (content/people.ts); their body is everyone's. */
  mind?: PersonMind;
  /** Can be grabbed and thrown. */
  carry?: boolean;
  /** Hitched behind a body (F) and pulled along on wheels. */
  hitch?: HitchDef;
  /** Carries a rider on its back (sim/rpg/riding.ts). */
  saddle?: MountDef;
  /** A workplace kind recipes ask for (`RecipeDef.at`): 'bench', 'forge', 'anvil', 'loom', 'tannery'. */
  workplace?: string;
  /** Made and set down by a traveller, it claims a home this many metres round for them and their party. */
  claims?: number;
  /** Holds loot. With a lock, the key item is needed (or brute force). */
  container?: { loot: LootId; lock?: ItemId };
  /** Flies: its cells are built into the 3D layer and carried as one moving frame. */
  craft?: CraftDef;
  /** What it is worth to whoever owns it, in coins (a boat taken from its moorings). */
  worth?: number;
  /** Boats tie up at it: used, the nearest within `reach` m is drawn in alongside and held there, or let go again. */
  moors?: { reach: number };
  /** Worked by a player standing at it (a wheel, a lever, a fuel tank). */
  station?: StationDef;
  /** How whoever keeps or works it stands at it: a body state of content/postures.ts with this `stance`. */
  stance?: string;
  /** Their stance while its lever is let be (a rower resting on the oars). */
  rests?: string;
  /** Keeps items put into it (E opens it beside the bag). */
  store?: { slots: number; /** Gone once emptied (a fallen bag). */ spent?: boolean; /** Kept for one kind of thing (firewood). */ holds?: 'wood'; /** The thing it is once it holds at least `from` of it, fewest first. */ shows?: readonly { from: number; as: ThingId }[]; /** A place's common store (its food, wares and silver): its folk fill it and take from it by hand. */ common?: boolean };
  /** Its chain's greatest length when fitted with a `tie` (an anchor): a chain you can climb. */
  chain?: number;
  /** Chained to a craft and landed on another, it bites there and its line hauls the two together until it is picked up (sim/craft/grapnel.ts). */
  hooks?: boolean;
  /** Let out on its chain it is towed astern and fills with the fish it is drawn through (sim/craft/netting.ts, rules.fishing.net). */
  nets?: boolean;
  /** Fitted aboard, it turns to point downwind (a windsock). */
  vane?: boolean;
  /** Effects on whoever jumps while standing on it (a launching plank), pushed away from it. */
  onJump?: Effect[];
  light?: LightDef;
  /** Where it is, the land turns (sim/hearts.ts): herds, raiders, warmth, sleep, for as far as it stands high. */
  heart?: HeartDef;
  /** Set in a house, it raises a stack of `tile` cells from a metre over it straight up through every floor and the roof, `above` m over the roof (a hearth's chimney). */
  chimney?: { tile: string; above: number };
  /** Its fire can be cooked and brewed by, though its stones keep it off whoever passes. */
  hot?: boolean;
  /** A fire that smokes: grey puffs rise from `rise` metres above it (under a roof they leave from the top of what stands over it: a chimney), about `rate` a second, only given off within `seen` m of the eye (default 45; a propeller's trail is seen from far off). `fx` = another burst (content/effects.ts); `pace` = only at full rate once the craft it is fitted to flies this fast (m/s; a propeller's trail); `spread` = from anywhere this many metres around its middle (default 0.15). */
  smoke?: { rise: number; rate: number; fx?: string; pace?: number; spread?: number; seen?: number };
  /** Pictures `<sprite>0..frames-1` turned through in order as the craft it is fitted to flies, `turn` frames a metre (a propeller). */
  spin?: { frames: number; turn: number };
  /** What its chain is drawn with: a picture every `every` metres (default chain links; a rope ladder's rungs). */
  links?: { art: string; every: number };
  /** Can be used when you press interact in front of it (an altar to kneel at): the effects land on the user, then it rests for `cooldown` ticks. */
  use?: { effects: Effect[]; text: string; cooldown: number };
  /** Slept in when you press interact on it (sim/rest.ts): `hourly` lands on the sleeper each game hour, `text` as they lie down. */
  sleep?: { hourly: Effect[]; text: string; /** How many can lie in it. */ holds: number; /** Where a sleeper's middle lies (m): over its foot, and from its middle towards its foot end. */ lie: { up: number; along: number } };
  /** Effects when it hits something hard; shattering destroys it. */
  onImpact?: Burst & { minSpeed: number; shatter: boolean };
  /** Effects and loot when it breaks or dies. */
  onDestroy?: Partial<Burst> & { loot?: LootId };
  /** Effects on whatever steps on it (traps). Fires a burst around itself, then rests. */
  contact?: Burst & {
    minMass: number; cooldown: number; reach: number;
    /** What it throws up as it goes off (an effects burst id; default `trapFire`). */
    fx?: string;
    /**
     * Holds whoever touches it (a web): `status` for `ticks` x (`strong` / its weight - 1), at most `most`; one of `strong` kg or more
     * tears it down. `spares` go through it unhindered. Each catch strains it by the weight.
     */
    holds?: { status: string; ticks: number; strong: number; most: number; spares: ThingId[] };
  };
  /** What it wraps its kills in: their things go into this instead of falling loose. */
  wraps?: ThingId;
  /**
   * Works what it is linked to (`Entity.link`) by `signal`s on the effect queue. `press`: on while something of at least
   * `minMass` kg (a body, a dropped stone, a heaved crate) lies within `reach` m (a plate); `pull`: flipped by a hand (the
   * words the prompt offers), a blow, a shove or a spell's force (a lever).
   */
  linked?: { press?: { minMass: number; reach: number }; pull?: string };
  /** What it is heard doing as it stands there (a row of audio/standingSounds.ts): a pot on the boil, a sign creaking in the wind. */
  sounds?: string;
  /** The watch ties its prisoners to this (sim/places/lockup.ts). */
  holds?: true;
  /** A bell: struck by hand (E) it sounds this note (Hz) and is heard `far` metres off by travellers. */
  rings?: { note: number; far: number };
  /** Turned by hand (E) into this other thing, where it stands: a lantern shuttered or opened again. `text` is what the prompt offers. `aims`: it is left facing the way whoever did it faces, with the sound `sound` (audio LIVING_SOUNDS). */
  turns?: { to: ThingId; text: string; aims?: true; sound?: LivingAct };
  /** A fire that eats what is laid on it, things with this tag: `out` when it has none left, `lit` when it is given some (sim/hearthwood.ts). `as`: what an open fire is by how much is on it, on its last piece `low`; it starts with `start` of them, eats one in `hours`. */
  feeds?: { tag: string; out?: ThingId; lit?: ThingId; as?: { low: ThingId; full: ThingId }; start?: number; hours?: number; text: string };
  /** Its eyes give light back in the dark: metres before, beside and above its middle, and the motes they show as. */
  eyes?: { at: readonly [number, number, number]; fx: string };
  /** Drifts on the wind and does something where it lands (sparks, embers). */
  mote?: { wind: number; life: number; onLand: Effect[] };
  /**
   * Water seeping through the roof above it: a drop falls from the ceiling over it every `every` seconds (least, most),
   * `rain` times oftener while it rains on the land above; landing it soaks what it hits by `soak` (0..1) or rings on
   * water, splashing as a drop of `drop` kg. Under open sky, none.
   */
  drips?: { every: [number, number]; rain: number; soak: number; drop: number };
  /** Nothing a friend could see or touch (a seep in the rock): only whoever runs its realm keeps it; friends get what it does as events. */
  unshared?: true;
  /** A way into another realm (a stair down, a hole in the floor): using it takes the whole party if all are near. The same place in the other realm. */
  /** `walk`: taken by walking across the line through it (across its angle), within this many metres to either side (a passage's way, mid-hallway), never by using it. */
  portal?: { to: RealmId; text: string; walk?: number };
  /** Can hold a conversation. */
  talk?: boolean;
  /** Dear to its whole place (children): harm to it is judged by the `cherished` crimes, and it never loses a limb. */
  cherished?: true;
  /** Parts of the body that can wear armour (the same rules for people, travellers and anything else with arms and legs). */
  wears?: BodyRegionId[];
  /** How many limbs a body part has when not the usual (`limb.count`): four legs. */
  limbs?: Record<BodyRegionId, number>;
  /** Armour it is found wearing: each entry is tried on its own when it first appears. */
  outfit?: OutfitEntry[];
  /** What it carries in its bag (a loot table rolled when it first appears). The whole bag drops when it dies. */
  carries?: LootId;
  /** Wanders off the map when no player is within this distance. */
  despawn?: number;
  /** Procedural sprite; null = drawn only by particles (bolts, sparks). */
  sprite: SpriteId | null;
  /** Drawn out to this many metres (default 160). A craft's picture shows only where its cells fade out, cross-fading. */
  far?: number;
  /** Talks with a voice (people): how it sounds and which bark lines it reacts with (types/defs/speech.ts). */
  speech?: SpeechDef;
  /** Creature voice gesture (calls, growls, cries); `squeal` never calls out, only screams when hurt. Voiceless swimmers are heard by what they do to the water (`thrash`). */
  voice?: 'howl' | 'bleat' | 'grunt' | 'chirp' | 'caw' | 'bark' | 'squeal' | 'bellow' | 'neigh' | 'roar' | 'rasp' | 'click' | 'thrash' | 'creak' | 'chitter';
  /** Goes on four feet, on hooves or paws: how its steps sound (none: two feet or boots). */
  tread?: 'hoof' | 'paw';
  /** Bleeds when hit (blood particles). */
  bleeds?: boolean;
}

/** How a kind of body turns and gathers speed, and how its parts turn one after another in pictures (content/motion.ts). */
export interface MotionDef {
  /** Degrees a second it turns standing, and at full speed (a running body turns wide). */
  turn: number;
  turnRun: number;
  /** Metres a second, each second, it speeds up and slows down by. */
  accel: number;
  brake: number;
  /** Share of its speed kept going sideways and backwards (facing one way, going another). */
  side: number;
  back: number;
  /** Mass (kg) the numbers are for: heavier turns and starts slower, lighter quicker. */
  mass: number;
  /** Pictures: the share of a turn above the hips each joint role takes (torso, neck, head), at most `reach` degrees in all. */
  twist: Readonly<Record<string, number>>;
  reach: number;
  /** Pictures: degrees the hips turn toward a sidestep, seconds they lag a turn, seconds the head looks ahead into one. */
  hips: number;
  lag: number;
  lead: number;
  /** Landing faster than `safe` m/s costs `share` of full health for each m/s past it (gravity 22: biped safe ~3 m, dead ~30 m). */
  fall: { safe: number; share: number };
}

/** How a creature flies: flocks of its own kind steer together (boids) and come down to perch. */
export interface FlyDef {
  /** Metres a second in the air. */
  speed: number;
  /** Metres a second it climbs at most (it comes down a little faster). */
  climb: number;
  /** Metres above what is under it (ground, treetops, roofs) it cruises at; each bird keeps its own height in this span. */
  height: [number, number];
  /** Metres it keeps from flockmates. */
  space: number;
  /** Metres it watches flockmates over (fewest neighbours it steers by: 7). */
  near: number;
}

/** How a creature of the water moves: along its own heading (it cannot turn on the spot), deep or with its back out of the water. */
export interface SwimDef {
  /** Metres a second it cruises at. */
  speed: number;
  /** Metres a second it reaches charging a hull or fleeing. */
  dash: number;
  /** Radians a second it comes round at. */
  turn: number;
  /** Metres it rises or dives a second. */
  climb: number;
  /** Least water (m) it goes into. */
  room: number;
  /** Metres of water over its back as it roams, rising and sinking between them every `breath` seconds (below 0: its back shows). */
  depth: [number, number];
  breath: number;
  /** Metres it rears out of the water at whoever it bites (a swimmer, someone in a low boat). */
  rear: number;
  /** Comes ashore too, on its own feet or flippers. */
  shore?: true;
}

/**
 * A body that carries a rider: the rider sits `seat` m over its feet and it bears `carry` kg (rider, pack and plate)
 * before it slows. A wild one bucks (`buck` throws a second against an unskilled rider) until ridden out for `breaks` seconds.
 */
export interface MountDef {
  seat: number;
  carry: number;
  breaks: number;
  buck: number;
  /** Foods it takes from the hand (rules.riding.feed). */
  eats: readonly ItemId[];
}
