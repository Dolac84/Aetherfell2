/** World motes that are not spells: fire, smoke, sparks, splashes, blood, dust, frost glitter. */
import type { SimEvent } from './events';
export type ParticleKind = 'crumb' | 'flame' | 'smoke' | 'spark' | 'water' | 'magic' | 'blood' | 'dust' | 'leaf' | 'frost' | 'mote';

export const PARTICLE_KINDS: readonly ParticleKind[] = ['crumb', 'flame', 'smoke', 'spark', 'water', 'magic', 'blood', 'dust', 'leaf', 'frost', 'mote'];

/**
 * How one kind of particle moves, lands and fades (content/particles.ts). Every particle in the game is a square pixel
 * moved by the one particle system (render/vfx/motes.ts) from these numbers; the crumble's pixels are the `crumb` kind.
 */
export interface ParticleDef {
  /** Share of gravity pulling it down: 1 falls like a stone, 0 floats, below 0 rises like heat. */
  weight: number;
  /** Per second: how fast it takes on the wind's speed (0 = the wind can't move it). */
  wind: number;
  /** Per second: how fast it takes on a passing push's speed (a blade, a spell, a blast, a body going by: render/vfx/moteGusts.ts). */
  gust: number;
  /** Per second: speed lost to the air in every direction (0 = keeps flying). */
  drag: number;
  /** Turns per second it curls around the vertical, and random flutter in m/s. */
  swirl: number;
  jitter: number;
  /** Hits floors, walls and ceilings (ground tiles and 3D cells alike). */
  collide: boolean;
  /** Hitting a floor: share of the fall speed kept upward; a wall or ceiling: share kept going back off it. */
  bounce: number;
  wall: number;
  /** On every hit it skitters sideways by this share of the hit speed. */
  scatter: number;
  /** Slower than this (m/s) it stops bouncing and slides, losing `slide` of its speed a second, then lies still. */
  rest: number;
  slide: number;
  /** Share of the wind it still feels while on a floor: light things skitter on in a strong wind, the rest settle. */
  roll: number;
  /** Its life runs while it flies (false: only once it is down on a floor, like the crumble's pixels). */
  ageInAir: boolean;
  /** Once it touches a floor it has at most this many seconds left (drops soak in, sparks die). None: lives on. */
  landLife?: number;
  /** Share of its life over which it dissolves in a dither at the end. */
  fade: number;
  /** 1 hides what is behind it; less lets it show through (a dither, or fainter light for shining ones). */
  opacity: number;
  /** Largest size an effect may give it, in pixels (all particles are whole pixels of one size). */
  pixels: number;
  /** Drawn as a streak along its flight: the last this many seconds of its path (a spark's or a drop's motion trail). None: one square. */
  streak?: number;
  /** Multiplies its birth colour to get the colour it dies in. */
  dim: readonly [number, number, number];
}

/** A burst of motes (content/effects.ts). */
export interface BurstDef {
  kind: ParticleKind;
  /** Motes in one burst (continuous effects make one at a time). */
  count: number;
  /** How fast they fly out, m/s. */
  speed: number;
  /** 0xRRGGBB. */
  colour: number;
  /** Each mote is a random mix between colour and this. */
  colourTo?: number;
  /** Shines in the dark. */
  glow?: boolean;
  /** Seconds. */
  life: number;
  /** Metres. */
  size: number;
}

/**
 * A small puff of a content/effects.ts burst when something happens: a door swung, a chest opened, a fire gone out. One row per
 * burst; an event may have several rows. The burst sits at the event's x, y (a tile's middle with `tile`), or at its entity.
 */
export interface PropRockDef {
  on: SimEvent['type'];
  /** The event's field that holds the thing's id. */
  who: string;
  lean: number;
  secs: number;
}

export interface EventPuffDef {
  on: SimEvent['type'];
  /** A row of content/effects.ts. */
  burst: string;
  /** The event's x, y name a tile: the puff is at its middle. */
  tile?: boolean;
  /** Metres over the ground (or over a 3D cell's floor, or the entity's feet) where it starts. */
  z: number;
  /** At the entity's hand (in front of it at this height) instead of at x, y. */
  hand?: number;
  /** Starts anywhere in a box this wide (m) and this tall, not at one point: dust along a door's foot, not out of its middle. */
  spread?: number;
  tall?: number;
  /** Scale the burst's count and speed. */
  count?: number;
  speed?: number;
  /** Share of events that puff (many tiles thawing at once need not all drip). */
  chance?: number;
  /** In the light of the thing the event names (a heart's own glow). */
  lit?: boolean;
  /** Only for these acts of an event that has several. */
  acts?: readonly string[];
  /** Only when the event's fields hold these values. */
  where?: Readonly<Record<string, string | boolean>>;
}

/** How your own view moves in first person (content/viewFeel.ts): shake and flinch from blows and landings. */
export interface ViewFeelDef {
  /**
   * Shake: `trauma` 0..1 (blows add to it, it falls `decay`/s; the shake shown eases up to it at `attack`/s) moves the view by smooth noise at `hz`, up to
   * `yaw`/`pitch`/`roll` radians at full trauma, scaled by trauma to the power `curve` (small jolts stay small).
   */
  shake: { hz: number; attack: number; decay: number; curve: number; yaw: number; pitch: number; roll: number };
  /**
   * Trauma added: per point of damage you take (at most `hurtCap` from one blow) and for a blow caught on your guard;
   * your own blow landing (`blow` + `blowPower` x its power, `kill`/`parried` on top); a blow of yours on something hard
   * close by (`strike` + `strikePower` x power, `recoil` when it bounces); a landing per m/s past `landFrom` (a plain jump
   * lands below it); and the least it holds while a blow is fully wound up (`charged`).
   */
  jolt: { hurt: number; hurtCap: number; blocked: number; blow: number; blowPower: number; kill: number; parried: number; strike: number; strikePower: number; recoil: number; land: number; landFrom: number; charged: number };
  /**
   * Flinch: a blow you take turns the view away from where it came (`perDamage` radians a point, at most `cap`, `roll`
   * of it as lean); a recoil off something hard snaps it up `recoil` rad; a spring (`stiff`, `damp`) brings it back.
   */
  flinch: { perDamage: number; cap: number; roll: number; recoil: number; stiff: number; damp: number };
  /**
   * Your own swing carries the view a little with it as it is let go (on the flinch's spring): `turn` rad/s the way the blade
   * moves (sideways and up or down), `roll` rad/s leaning into it, both times (`base` + the blow's charge).
   */
  swing: { turn: number; roll: number; base: number };
  /**
   * Where your eye rides (render/cameraEye.ts): `height` m over your feet (`downed` when knocked out, the view rolled `downedRoll` rad onto its side), eased at `settle`/s.
   * Walking bobs it: lowest at each footfall (one every `stride` m), `bob` m deep and `side` m across at `ref` m/s, more
   * when faster (at most `most` times), easing in and out at `ease`/s. Landing faster than `land.from` m/s dips it
   * `land.base` m plus `land.per` m a m/s over (at most `land.cap`), sprung back. A step up rising faster than `step.rise`
   * m/s is taken in and eased away at `step.rate`/s, never faster than `step.most` m/s nor over `step.deepest` m behind (stairs
   * glide); a jump over `step.reset` m (a door, a wake) never is. Afloat, the eye rises and sinks `swim.tread` m
   * (`swim.still` times a second treading water, up to `swim.rate` swimming at `ref` m/s, `swim.stroke` m more) and
   * rolls `swim.side` m across with the strokes.
   */
  eye: {
    height: number;
    downed: number;
    downedRoll: number;
    settle: number;
    stride: number;
    bob: number;
    side: number;
    ref: number;
    most: number;
    ease: number;
    land: { from: number; base: number; per: number; cap: number; stiff: number; damp: number };
    step: { rise: number; rate: number; most: number; deepest: number; reset: number };
    swim: { tread: number; still: number; rate: number; stroke: number; side: number };
  };
}

/** A ring of bent air thrown out by an event (content/airWarps.ts): drawn by the post pass bending what is behind it. */
export interface AirRingDef {
  /** The event type it comes from (at its x, y, z; else its entity's place). */
  from: string;
  /** Widest the ring grows (m); a spell's blast times its burst radius. */
  size: number;
  /** Seconds it takes to spread and die. */
  last: number;
  /** Pixels it bends the picture at its start, for a ring about 30 px across on screen (smaller far off). */
  bend: number;
  /** Metres over the event's place (or its entity's feet). */
  height?: number;
  /** Only when this field of the event (power, speed, strength) is at least `at`. */
  over?: { field: string; at: number };
}

/** Air bent by heat and blasts, drawn in the post pass (render/vfx/airWarps.ts, gpu/gpuWarp.ts). */
export interface AirWarpDef {
  /** Most warps drawn at once (the shader's list). */
  most: number;
  /** Heat over big fires (burning ground and cells, campfires and hearths): the nearest `most` within `reach` m shimmer `tall` m up, `width` m each side, `bend` px. */
  heat: { most: number; reach: number; tall: number; width: number; bend: number };
  rings: readonly AirRingDef[];
  /** Share of the screen's height a warp may cover: it fades out from the first to the second, so heat or a blast right by the eye never bends the whole view. */
  fill: [number, number];
}

/** How your eyes get used to light and dark (content/eyes.ts). Brightness in stops, times in seconds. */
export interface EyesDef {
  view: number;
  bright: number;
  dark: number;
  ease: number;
  dazzle: { share: number; most: number };
  gloom: { share: number; most: number };
  opened: { from: number; to: number; gain: number };
  spot: readonly [number, number];
  crossing: number;
}

/** How your whole view feels when hurt or freezing (content/screenFeel.ts). */
export interface ScreenFeelDef {
  wound: { from: number; rise: number; fall: number; drain: number; edge: number; reach: number; bpm: readonly [number, number]; pulse: number; colour: readonly [number, number, number] };
  cold: { start: number; full: number; wet: number; indoors: number; statuses: Readonly<Record<string, number>>; reach: number; perFire: number; warmStatus: string; worn: Readonly<Record<string, number>>; creep: number; melt: number; most: number; grain: number; cover: number; colour: readonly [number, number, number]; every: number };
  weary: { statuses: Readonly<Record<string, number>>; rise: number; fall: number; drain: number; edge: number; reach: number; breath: number; droop: { from: number; every: number; length: number; reach: number }; colour: readonly [number, number, number] };
}
