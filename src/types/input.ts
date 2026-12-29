import type { ItemId, RuneId } from './defs';
import type { WearRequest } from './gear';
import type { ItemStack } from './items';

/**
 * Letting go of an item from the bag over the view: where the cursor was decides the throw.
 * `yaw` is the absolute direction through that point, `lift` the angle above (+) or below (-) the
 * horizon through it, and `power` how high up the screen it was (0 bottom = a gentle drop, 1 top = a
 * full-strength throw).
 */
export interface ThrowAim {
  item: ItemId;
  yaw: number;
  lift: number;
  power: number;
  /** Loosed from a launcher at this speed (m/s), straight along the aim, instead of thrown by `power`. */
  speed?: number;
}

/**
 * The eight named ways to swing, around the screen by the way the blade moves. A swing's real direction is an analog
 * angle (radians, screen space: 0 = to the right, PI/2 = down) that blends the two named ways beside it
 * (content/swingAngle.ts). Straight up is the thrust, also the neutral blow when the mouse is still. What each one
 * does is data: content/rules.ts, `combat.swings`. The order is the angle order, one every PI/4.
 */
export type SwingDir = 'right' | 'downRight' | 'overhead' | 'downLeft' | 'left' | 'upLeft' | 'thrust' | 'upRight';

export const SWING_DIRS: readonly SwingDir[] = ['right', 'downRight', 'overhead', 'downLeft', 'left', 'upLeft', 'thrust', 'upRight'];

/** Everything one player asked for during one sim tick. Small and serialisable — sent over the network as-is. */
export interface InputSnapshot {
  seq: number;
  /** -1..1 */
  forward: number;
  /** -1..1, positive = right */
  strafe: number;
  /** Absolute view yaw in radians (mouse look is applied immediately on the client). */
  yaw: number;
  /** View pitch, -1..1 (purely for aiming throws and spells). */
  pitch: number;
  /** How far above level the middle of the view points (radians), whatever the field of view; missing, worked out from `pitch` at the usual one. */
  tilt?: number;
  sprint: boolean;
  /** Held down: crouch. */
  crouch: boolean;
  /** Pressed this tick (edge). */
  jump: boolean;
  /** Held down — keeps a glider open. */
  jumpHeld: boolean;
  /** Attack button held: press to start winding up, keep holding to charge, let go to swing. */
  attack: boolean;
  /** Block button held. */
  block: boolean;
  /** Edge-triggered actions (true for exactly one snapshot). */
  interact: boolean;
  grab: boolean;
  cast: boolean;
  /** Runes picked in the runebook to prepare as the new spell this tick ([] clears it). */
  prepare: RuneId[] | null;
  /** The runebook raised in the other hand: the runes linked so far this draw, in order (none while it is open on the spells cast lately; null = the book is down). Held, not a press. */
  drawing: RuneId[] | null;
  useItem: ItemId | null;
  dropItem: ItemId | null;
  /** An item dragged out of the bag and let go over the view (thrown or dropped there). */
  throwItem: ThrowAim | null;
  /** G: throw what is in the hands where you look, or set it at your feet when looking down. */
  throwHeld: boolean;
  /** R: put what is in the hands away at the hip, or draw what is there. */
  sheathe: boolean;
  /** Pressed: lie down to rest, or get up (Z). */
  rest: boolean;
  /** A loose item (entity id) dragged from the view into the open bag: pick it up if within reach. */
  pickUp: number | null;
  /** Putting armour on or taking it off (the paperdoll and the bag). */
  wear: WearRequest | null;
  /** Picking a dialogue option (index) while talking. */
  choice: number | null;
  /** Moving one stack between the bag and a store (entity id): `put` true puts it in, false takes it out. */
  stow: { entity: number; item: ItemId; put: boolean } | null;
  /** The trade box: what you put in and what you ask for from whoever you are talking to. */
  barter: { give: ItemStack[]; take: ItemStack[] } | null;
  /** The craft window: start working this recipe ('' stops the work). */
  craft: string | null;
  /** The attack button went down since the last snapshot (edge): places a held building piece. */
  click: boolean;
  /** T: turn a held building piece a quarter more. */
  turnPiece: boolean;
  /** Picked on the map: the beam of heart `mapGo >> 1`, home to it (even) or back to where it called you from (odd). */
  mapGo: number | null;
}

/** Held or carried on from tick to tick; every other field is a press. A new field of `InputSnapshot` must be put in one of the two. */
type HeldInput = 'seq' | 'forward' | 'strafe' | 'yaw' | 'pitch' | 'tilt' | 'sprint' | 'crouch' | 'jumpHeld' | 'attack' | 'block' | 'drawing';

/** The one-off presses, each with its value when nothing is pressed: played once, never repeated or lost. */
export const PRESSES: { readonly [K in Exclude<keyof InputSnapshot, HeldInput>]: InputSnapshot[K] extends boolean ? false : null } = {
  jump: false, interact: false, grab: false, cast: false, prepare: null, useItem: null, dropItem: null, throwItem: null, throwHeld: false,
  sheathe: false, rest: false, pickUp: null, wear: null, choice: null, stow: null, barter: null, craft: null, click: false, turnPiece: false, mapGo: null,
};
export const PRESS_KEYS = Object.keys(PRESSES) as (keyof typeof PRESSES)[];

/** True when an input presses something. */
export const hasPress = (i: InputSnapshot): boolean => PRESS_KEYS.some((k) => i[k] !== PRESSES[k]);

export function emptyInput(seq = 0, yaw = 0): InputSnapshot {
  return {
    seq,
    forward: 0,
    strafe: 0,
    yaw,
    pitch: 0,
    sprint: false,
    crouch: false,
    jump: false,
    jumpHeld: false,
    attack: false,
    block: false,
    interact: false,
    grab: false,
    cast: false,
    prepare: null,
    drawing: null,
    useItem: null,
    dropItem: null,
    throwItem: null,
    throwHeld: false,
    sheathe: false,
    rest: false,
    pickUp: null,
    wear: null,
    choice: null,
    stow: null,
    barter: null,
    craft: null,
    click: false,
    turnPiece: false,
    mapGo: null,
  };
}

/** One rune floating round a raised runebook: radians right of and up from where you looked as it came up. */
export interface RingSpot {
  rune: RuneId;
  x: number;
  y: number;
}

/** The full map on its way out of the book or back (render/miniMap.ts `pour`), to be heard and seen. */
export interface MapPour {
  /** The land's middle where it stands, and how far out its growing edge is (m). */
  x: number;
  y: number;
  z: number;
  front: number;
  /** How far out its rim and the ring of runes under it are (m). */
  radius: number;
  ring: number;
  /** Going back into the book; and whether the book is wanted out. */
  back: boolean;
  on: boolean;
  clock: number;
  /** Shares of the land landing (+) or lifting off (-) a second, how thick it streams past the pages (0..1), and all of it standing. */
  rate: number;
  flow: number;
  built: boolean;
}

/** What the view shows of the runebook held open on the spells you cast lately (input/spellPages.ts turns it, render/entities/viewPages.ts shows it). Places are screen heights from the middle of the view, y down. */
export interface SpellPagesView {
  /** The latest first. */
  rows: readonly (readonly RuneId[])[];
  /** Runes known, whose ring the demonstration is drawn on. */
  known: readonly RuneId[];
  pen: { x: number; y: number };
  /** The row under the finger, and the one shown on the left page (-1 with nothing cast yet). */
  over: number | null;
  shown: number;
  /** Seconds the one shown has been shown. */
  since: number;
  /** The row under the finger was just chosen: the book shuts on it. */
  picked: boolean;
}

/** What the view shows of the runebook while it is up (input/runeDraw.ts draws it, render/entities/viewRunes.ts shows it). */
export interface RuneDrawView {
  /** Where you looked as the book came up: the ring floats round it. */
  yaw: number;
  pitch: number;
  spots: readonly RingSpot[];
  radius: number;
  /** The pen (radians from the ring's middle), the runes linked in order, and the one the pen rests on. */
  pen: { x: number; y: number };
  links: readonly RuneId[];
  over: RuneId | null;
}
