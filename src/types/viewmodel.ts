// The first-person view: the held item's pose and swings, your hands and arm, eating, and a burning head's fire
import type { SwingDir } from './input';
import type { Surface } from './art';

/**
 * Where the hand is and how the held item points, in metres in front of the eye (x right, y up, z forward).
 * `lean` tips it sideways (+ = to the right), `pitch` turns its tip away from you (0 = straight up,
 * 1.57 = straight ahead, 3.14 = straight down), `roll` twists its flat, `reach` scales it. The item's flat
 * picture is warped to match (render/entities/spriteWarp.ts).
 */
export interface HandPose {
  x: number;
  y: number;
  z: number;
  lean: number;
  pitch: number;
  roll: number;
  reach: number;
}

export type Way3 = readonly [number, number, number];

/** One moment of a swing: where the hand is (m from the eye, x right, y up, z forward) and where the blade points (need not be unit length). */
export interface ArcKey {
  at: Way3;
  d: Way3;
}

/** A swing as a path: hand and blade curve smoothly from `from` (drawn back) through `hit` (the moment it lands) to `to` (end of the follow-through). */
export interface SwingArcDef {
  from: ArcKey;
  hit: ArcKey;
  to: ArcKey;
}

/**
 * One end of a cut: the hand along the cut's line out to the frame `hand` (screen heights from the crosshair to its side, top and foot; the view's own are 0.89, 0.5, 0.5;
 * left out: where it hits), `z` m ahead of the eye. The blade points at the place on the line through the crosshair at the frame `tip` (left out: the crosshair),
 * `far` m ahead; or, with `way`, `[along the cut, up, ahead]` (a fist's knuckles).
 */
export interface CutKey {
  hand?: Way3;
  z: number;
  tip?: Way3;
  far: number;
  way?: Way3;
}

/**
 * Every cut is made from this at any analog angle (render/entities/viewCut.ts): hand and point cross the view on straight lines from `from`, near the edge it comes from, through the `hit` to `to`, past the other edge. At the hit the hand is at `at`
 * (screen heights right and up of the crosshair), raised by `rise` for an upward cut and passed `aside` to the off side on the diagonals that run along the arm; `lean` turns a rising or falling fist's knuckles inward, its elbow out.
 */
export interface CutDef {
  at: readonly [number, number];
  rise: number;
  aside: number;
  lean: number;
  from: CutKey;
  hit: CutKey;
  to: CutKey;
}

/** How a pose is moved to: a spring turning `rate` rad/s, `bounce` 1 = arrives without passing it, less = swings past and settles. */
export interface PoseSpring {
  rate: number;
  bounce: number;
}

/** The first-person held item (content/viewmodel.ts): poses for every swing, and how it moves and reacts. */
/** The other hand bringing a thing up (eating, picking up): from `from` to `to` (m) and back over `time` s, `rise` and `fall` of it moving, `size` m across, tipped `lean` rad and `tip` more at the top. */
/** How a hand is closed: `curl` of each finger (index to little, 0 straight .. 1 a tight fist), `spread` 0..1 fanned apart, `thumb` 0 out to the side .. 1 wrapped over the fingers. */
export interface HandShape {
  curl: readonly number[];
  spread: number;
  thumb: number;
}
export type HandShapeId = 'fist' | 'grip' | 'open' | 'rest' | 'claw' | 'cup' | 'hook' | 'point' | 'flat' | 'press' | 'pinch';
/** A free hand's way of being held: `fingers` the way the knuckles point from the wrist, `back` the way the back of the hand faces (the right hand's, mirrored for the left), and its shape. */
export interface HandGestureDef {
  fingers: { x: number; y: number; z: number };
  back: { x: number; y: number; z: number };
  shape: HandShapeId;
}
export type HandGesture = 'rest' | 'guard' | 'fizzle' | 'work' | 'reach' | 'hold' | 'draw' | 'push' | 'haul' | 'side' | 'lift' | 'pinch' | 'offer';
/** How a hand closes round a thing held: square across the palm, or diagonally (at most `slant` rad) when it points on along the forearm; the wrist bends at most `bend` rad toward the palm or the back of the hand; closed as `shape`. */
export interface HandGripDef {
  slant: number;
  bend: number;
  shape: HandShapeId;
}

export interface BringDef {
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
  size: number;
  lean: number;
  tip: number;
}

/** Where a bow is held: its grip (m right, up, ahead of the eye), where the shot points (`toX`/`toY` over 1 ahead), its top leaned right `cant` rad and tipped on ahead `tip` rad. */
export interface BowPose {
  x: number;
  y: number;
  z: number;
  toX: number;
  toY: number;
  cant: number;
  tip: number;
}

export interface ViewmodelDef {
  /** Focal length in screen heights (smaller = the item looks farther off and flatter). */
  focal: number;
  /**
   * How the flat picture is warped: its width in metres, the narrowest its flat gets when twisted edge-on, how much a twist
   * slants it, and how much its far end shrinks. `long`: a picture spanning more than a metre (a halberd) is drawn larger by its metres to this power. One picture width is `side` x metres^`long` m, for its width and its length alike.
   */
  warp: { side: number; flat: number; taper: number; long: number };
  rest: HandPose;
  /** At rest with something that hangs from the hand by its top (ItemLook.hangs). */
  hangs: HandPose;
  guard: HandPose;
  /** A guard held toward a side moves the hand that way (x per unit right, y per unit up) and rolls the blade across it. */
  guardSide: { x: number; y: number; roll: number };
  /** The way the true edge faces (view space) at rest, on guard and in a thrust; in a cut it faces the way the blade moves. */
  edge: { rest: Way3; guard: Way3; thrust: Way3 };
  /** The thrust's path: the neutral blow, and the wind-up held while the view is still. */
  thrust: SwingArcDef;
  /** Every cut's recipe. Angles near up blend into the thrust. */
  cut: CutDef;
  /**
   * Bare hands: a jab (`thrust`), and hooks, uppercuts and overhand blows made like the cuts (`cut`), the blade's way being the knuckles', the forearm straight behind them.
   * A blow going right is thrown by the left fist, `over` this share of right (back to the right below `back`). `rest`/`guard`: the right fist's place; the left waits at `low`, both as a mirror image for the left.
   * The back of the hand faces `up`, turned by `roll` as the knuckles come up.
   */
  punch: { thrust: SwingArcDef; cut: CutDef; rest: ArcKey; guard: ArcKey; low: ArcKey; over: number; back: number; up: Way3; roll: Way3; behind: number };
  /**
   * How it moves: `aim` winds up, `home` comes back after a blow (each heavier thing slower, by its handling), `rest` everything else.
   * Into the hit the hand gathers speed by power `hand` and the blade by `blade`, later, so it whips through; after it both run on at the
   * speed they struck with and slow down, the last `drift` of the way creeping on to the end (nothing ever stops dead).
   * `run` = the quickest it may slow, shares of the way left a tick; `settle` = s the pose held when a blow begins takes to give way at the least; `tap` = where on the path a quick tap draws back to (0 = fully); `tapWind` = share of it spent drawing back; `draw` = share further back a full charge goes;
   * `through` = share of the recovery spent following through (`past` when it met nothing and is out of the view); `windReach` = how far (rad) past the thrust's radius the view must turn to wind fully into a cut;
   * `under` = m the way home dips below the view's edge at its middle, (`bare` of it for a fist, which pulls straight back) over `homeward` of the time a spring turn takes;
   * `turn` = rad/s the hand may roll round the grip; `wrist` = how fast (1/s) the forearm follows; `tremble` = m the hand shakes holding a full charge.
   */
  motion: { aim: PoseSpring; home: PoseSpring; rest: PoseSpring; hand: number; blade: number; drift: number; run: number; settle: number; tap: number; tapWind: number; draw: number; through: number; past: number; windReach: number; under: number; bare: number; homeward: number; turn: number; wrist: number; tremble: number };
  /**
   * Walking, breathing and turning move the weapon: metres of travel, and how fast it catches up with the view. Below
   * `winded.from` of your stamina the breath grows up to `depth` times deeper and `rate` times quicker (on top), easing at `ease`/s.
   */
  sway: { walk: number; breath: number; turn: number; follow: number; winded: { from: number; depth: number; rate: number; ease: number } };
  /**
   * The item's weight (render/entities/viewInertia.ts): a change of your eye's speed swings it the other way, `side`,
   * `up` and `ahead` m per m/s (screen right, up, depth), on a spring (`stiff`, `damp`) back to the pose, never over
   * `most` m; `tilt` rad of roll per m it is left aside; a jump of over `reset` m (a door) is ignored. Walking steadily moves nothing.
   */
  inertia: { side: number; up: number; ahead: number; stiff: number; damp: number; most: number; tilt: number; reset: number };
  /**
   * Bare hands (render/entities/viewHands.ts): fists `size` m from middle to knuckles, in your own skin, on your arm (`arm`). The other (left)
   * hand stays `away` below the view unless it has something to do: at `work` holding the piece you work, working a spell its own way (`cast`);
   * it moves there on a spring of `follow` rad/s. Places are like a HandPose's: m right, up and ahead of the eye. The bare right fist
   * is held and thrown by `punch`.
   * Holding a chain, what is held goes down and both fists grip it at `climb` (each `x` m either side), reaching
   * `reach` m up and down in turn, one hand's pull every `grip` m climbed.
   */
  hands: {
    size: number;
    /**
     * Your arm behind each hand (render/entities/viewArm.ts): from the right `shoulder` (m right, up, ahead of the eye; the
     * left mirrored) the `upper` arm and the `fore`arm (m), the elbow bending toward `bend`, `wrist`/`elbow` m thick at each
     * end of the forearm (whose line starts `inHand` of its length inside the hand), cut where nearer the eye than `near` m; a hand holding something runs its forearm back toward `elbowAt` instead. The wrist tips the hand at most `ulnar` rad toward the little finger and `radial` toward the thumb; the forearm thins away from `fade.from` to `fade.to` of its length, whatever the hand does, so it never bars the view (`held`: with something in it the wrist bends less, so it never looks broken, and the forearm comes from at least `level` below level: never down across the view). Only hand and forearm show:
     * no elbow. The hand is gloved: a plain `glove` (colour 0xRRGGBB, texture) whose cuff covers `cuff` of the forearm
     * below your `sleeve` colour slot, all painted as pictures with pixels `pixel` times the held item's in flat bands of brightness `tones`, one for each way it is seen or its wrist bends (`steps` to a full turn) and each `curls`th its fingers close; what you wear on `region` covers
     * arm and hand instead, its own parts (bands, plates, studs) laid on as on your body.
     */
    arm: { shoulder: { x: number; y: number; z: number }; upper: number; fore: number; elbowAt: { x: number; y: number; z: number }; bend: { x: number; y: number; z: number }; wrist: number; elbow: number; inHand: number; near: number; ulnar: number; radial: number; fade: { from: number; to: number }; held: { ulnar: number; radial: number; level: number }; sleeve: string; glove: { rgb: number; surface: Surface }; cuff: number; steps: number; curls: number; pixel: number; tones: readonly number[]; region: string };
    work: { x: number; y: number; z: number };
    /**
     * A spell in the left hand (render/entities/viewCast.ts; the gesture itself is content/castGestures.ts): the hand keeps up with it at `follow` rad/s and closes at `shape`/s.
     * Its light is `glow` hand sizes across, `swell` more as it readies, `flare` times that as it goes and as each rune is worked in, held `ball` hand sizes in front of the palm
     * (`tip` along a pointing finger); `motes` scales what gathers there, drawn in at `pull`/s. A fizzle judders the hand `judder` m for `fizzle` s.
     */
    cast: { follow: number; shape: number; glow: number; swell: number; flare: number; ball: number; tip: number; motes: number; pull: number; judder: number; fizzle: number };
    away: { x: number; y: number; z: number };
    climb: { x: number; y: number; z: number; reach: number; grip: number };
    /**
     * The hand itself (render/entities/handRig.ts), jointed in 3D: shapes it can close into, eased between at `shapeRate`/s; how it closes round a thing held, by the
     * held thing's form (gear form, else the picture's form, else `default`); a free hand's gestures. A thing held runs through the hand `hold.y` sizes toward the
     * wrist from the knuckles and `hold.z` sizes in front of them (toward the palm side).
     */
    shapes: Readonly<Record<HandShapeId, HandShape>>;
    shapeRate: number;
    grips: Readonly<Record<string, HandGripDef>> & { default: HandGripDef };
    gestures: Readonly<Record<HandGesture, HandGestureDef>>;
    hold: { y: number; z: number };
    /** The runebook raised (render/entities/viewRunes.ts), thrust from `from` to `to`, `size` m a picture width, leaning `lean` rad and `tip` more when up; its timing is content/runeShow.ts. */
    book: BringDef;
    /** Where the book is held to be read, open under your eyes: its place, size, lean, and how much the pages' far edge draws together. */
    read: { x: number; y: number; z: number; size: number; lean: number; taper: number };
    follow: number;
  };
  /** While you swing or wind up, the walk's bob on the hand fades out (and back in after) at this rate (1/s). */
  bobFade: number;
  /**
   * Working a recipe (render/entities/viewWork.ts): the hand moves by `place` toward the work, and each stroke lifts it
   * `lift` m (drawn `back` m and tipped up `tip` rad) over `rise` of the stroke, then brings it down on the beat, ringing
   * it by `ring`; over a fire it stirs `stir` m round instead. Eases in and out at `ease`/s; `pause` s without
   * progress (stepped away) counts as stopped.
   */
  work: {
    place: { x: number; y: number; z: number }; lift: number; back: number; tip: number; rise: number; ring: number; stir: number; ease: number; pause: number;
    /** It hangs at the top until `hang` of the stroke; the blow bounces `bounce` of the lift back up; it tugs the eye down (m/s) and tips it (rad/s). */
    hang: number; bounce: number; nod: { up: number; pitch: number };
    /** The piece in the other hand: a picture `size` m across, leaning, given `give` m by each blow and turned `turn` rad between them; it is the made thing from `shows` of the way on. */
    piece: { size: number; lean: number; give: number; turn: number; shows: number };
  };
  /** Blows ring through the weapon: spring stiffness and damping, how far a blow kicks it back (metres) and twists it (radians). */
  kick: { stiff: number; damp: number; push: number; twist: number };
  /** A piece you place: the hand pushes it `push` m out and `dip` m down onto its spot, then springs back. */
  place: { push: number; dip: number };
  /**
   * A blow caught on your guard throws the item the way that strike travelled: a jolt per way of swinging
   * (m/s on screen x / y / depth, rad/s of roll), times base + charge x `charge` + damage / `damage` (at most `cap`);
   * `shove` adds the blow's own push turned into the view. A parry jolts `parry` times as hard; flashes scale by `flash`/`parryFlash`.
   */
  block: { dirs: Readonly<Partial<Record<SwingDir, { x: number; y: number; z: number; roll: number }>>>; base: number; charge: number; damage: number; cap: number; shove: number; parry: number; flash: number; parryFlash: number };
  /** Sheathing and drawing (R): seconds for the whole move, and the pose at the hip the item dips to between. */
  stow: { time: number; pose: HandPose };
  /**
   * A launcher in hand (render/entities/viewBow.ts): its places, `size` of true drawn (an `arrow` that much again, the limbs `thick` times theirs so they carry in the hand), on a grid `cells` tall.
   * At rest there is no arrow on it: the right hand brings one as the draw begins (`ShootDef.set`), on the string by `beats.seat` of that, the bow rising to the mark from `beats.rise`.
   * The string comes back `pull` m, slowing by `stack` toward full, `follow`/s behind the draw itself.
   * Before it rises the bow gathers (`gather`); held full it sways (`strain` m); let go it is thrown (`jump`, m/s and rad/s), its limbs
   * ring (`ring`: `decay`/s at `hz`) and the string hums `wide` m either side. It moves between places on springs. After the shot the hand is `away` s going back down,
   * the first `beats.back` of them carried on past the cheek.
   * The arrow lies on the `shelf` over the bow hand (m up and to its left). `hand`: the string hand's places (m from the eye), the `hook` of its
   * fingers (hand sizes), the way its `back` faces (bow's right, up, ahead), its forearm's way (straight behind the arrow, `drop` of the way to `fore`), how far it is flung open by the shot (`flick`); `fade` = where the bow arm thins away.
   */
  shoot: {
    size: number;
    arrow: number;
    cells: number;
    thick: number;
    string: number;
    rest: BowPose;
    drawn: BowPose;
    nock: BowPose;
    guard: BowPose;
    lower: { x: number; y: number; cant: number };
    pull: number;
    stack: number;
    follow: number;
    gather: { y: number; z: number; cant: number };
    strain: number;
    jump: BowPose;
    spring: Readonly<Record<'raise' | 'jump' | 'home', { stiff: number; damp: number }>>;
    ring: { decay: number; hz: number; wide: number; hum: number; fade: number };
    beats: { seat: number; rise: number; back: number };
    away: number;
    shelf: { up: number; side: number };
    hand: Readonly<Record<'recoil' | 'over' | 'up' | 'quiver' | 'carry' | 'back' | 'fore', { x: number; y: number; z: number }>> & { hook: { y: number; z: number }; flick: number; drop: number };
  };
  /** Throwing what is held (G): it is shown flung out by (`x`, `y`, `z`) m, tipped `pitch` rad, over `time` s, then gone. */
  fling: { x: number; y: number; z: number; pitch: number; time: number };
  /** Afloat, what is held hangs `low` of the way to the hip (eased at `ease`/s), out of the strokes, coming up at `up`/s when you swing, guard or wind up. */
  swim: { low: number; ease: number; up: number };
  /**
   * A fast sweep leaves a crescent behind the blade: how many seconds it remembers, the tip speed (screen heights per second) it begins at,
   * and its strength. It runs from the tip in to `root` of the way to the hand, narrowing as it ages to `tail` of that width; `fade` = how
   * fast it fades with age (power); `body` = its inner glow, `edge` = a brighter band `width` of the way in along the tip's own path.
   * Each step of the tip is cut into pieces about `bend` screen heights long (at most `pieces`) so the curve stays round at any frame rate.
   * What a blow drags after it (see `bite`) is painted over it at `smear` strength, and a fully smeared trail lasts `linger` times as long.
   */
  trail: { time: number; from: number; strength: number; root: number; tail: number; fade: number; body: number; edge: { width: number; strength: number }; bend: number; pieces: number; smear: number; linger: number };
  /** A gleam that runs from the grip to the tip as a blow lands its swing: over `time` s, `size` screen heights across, at `strength`. */
  glint: { time: number; size: number; strength: number };
  /** The flash, sparks and shock that mark a blow: how long they last (s), how many sparks per unit of power, how far they fly (screen heights). */
  impact: { flash: number; sparks: number; fly: number; gravity: number };
  /**
   * How a blow you land meets what it struck: a body that bleeds (`flesh`), caught on a guard (`hard`), else its material,
   * `soft` to `hard` by its hardness. `colour` = what the trail drags after the blow (packed; null: the material's own dust,
   * none if it has none), `smear` = how much of the trail it takes over, fading over `time` s; `drops`/`sparks` = how many fly
   * off the tip as it cuts on; `sink` = how far (m) the blade presses on into it while the blow is held (hitstop), `shake` =
   * how hard (m) it trembles there; `drag` = how much of its speed it takes (0..1), `keep` = how much of the follow-through is left it (below 0: the weapon is thrown back), a full charge driving `drive` further through; `ring` = how hard the weapon rings
   * back (times the usual). `body`: the struck body trembles `shake` m side to side, `hz` a second, while the blow holds it.
   */
  bite: { drive: number; flesh: BiteLook; soft: BiteLook; hard: BiteLook; body: { shake: number; hz: number } };
  /** A held torch's fire (render/entities/viewFlame.ts). */
  flame: ViewFlameDef;
}

/**
 * A burning head's fire in first person. Sizes are in units of the held picture (about 1/200 of the screen at its usual size).
 * It is `height` tall and `width` across its widest, both trembling by `flicker`; it swings `sway.amount` of its height to the
 * side `sway.hz` times a second. Moving the head drags its tip back by the head's speed x `drag` seconds (speed smoothed at
 * `follow`/s), at most `most` heights; dragged all the way it grows `stretch` longer, `thin` narrower, and its middle stays
 * `bend` of a height nearer upright. Its edges lick (`lick.waves` waves up its height, running at `lick.speed`, `lick.depth`
 * deep); above `fork.from` of its height it parts into tongues `fork.depth` deep, wavering at `fork.wobble`. Heat falls `cool`
 * from head to tip and picks the colour: the first of `bands` whose `heat` it reaches (hottest first), at `alpha`. `halo` is
 * the light round it; `cinders` a second fly up at `rise`, `spread` to the sides, living `life` [shortest, longest] seconds.
 */
export interface ViewFlameDef {
  height: number;
  width: number;
  flicker: number;
  sway: { hz: number; amount: number };
  drag: number;
  follow: number;
  most: number;
  stretch: number;
  thin: number;
  bend: number;
  lick: { waves: number; speed: number; depth: number };
  fork: { from: number; depth: number; wobble: number };
  cool: number;
  bands: readonly { heat: number; colour: number; alpha: number }[];
  halo: { size: number; strength: number };
  cinders: { rate: number; rise: number; spread: number; life: readonly [number, number] };
}

/** One kind of meeting between a blade and what it struck (ViewmodelDef['bite']). */
export interface BiteLook {
  colour: number | null;
  smear: number;
  time: number;
  drops: number;
  sparks: number;
  sink: number;
  shake: number;
  drag: number;
  keep: number;
  ring: number;
}

/** Your open bag as the interface has it, for the view to show in your hands. Places on screen: view heights from the middle, x right, y down. */
export interface BagView {
  /** What you carry against what you can (0..1 and over). */
  load: number;
  /** What lies in it, undermost first: `x`, `y` its middle (0..1 across and down the part things lie in). */
  things: readonly { id: string; x: number; y: number; count: number; lit: boolean }[];
  /** The pointer; `away`: over a window, where the hand does not go. */
  pen: { x: number; y: number };
  away: boolean;
  /** In the fingers: `from` the size it was seen at before they took it (0: as it lay in the bag). */
  carry: { id: string; from: number } | null;
  /** A loose thing in the world the hand is closing on, or over one (`touch`) in reach. */
  taking: string | null;
  touch: boolean;
  /** How hard letting go would throw it (0..1). */
  power: number;
  /** Counts the throws. */
  threw: number;
}

/** Where the part of the held bag things lie in is drawn, and whether a hand is there to point. */
export interface BagPlace {
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  hand: boolean;
}
