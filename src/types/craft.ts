// Crafts (airships, boats): a box of 3D cells moved as one body, worked from stations by named control channels
import type { ItemId, ThingId } from './defs/ids';
import type { Vec2 } from './math';
import type { CourseData, DeckWalk } from './crew';

/** One box of hull cells in the craft's own metres: x forward along the keel, y across, z up from the keel; end exclusive. `shape: null` cuts it out. */
export interface HullBox {
  from: readonly [number, number, number];
  to: readonly [number, number, number];
  shape: string | null;
  /** A tile kind (content/tiles.ts): it burns, soaks and freezes like that stuff anywhere. */
  mat?: string;
  /** Quarter turns. */
  rot?: number;
  /** Only every n-th cell along x and y (rail posts). */
  every?: number;
  /** Half-metre fine cells: the box is on a half-metre grid and every half-metre cell in it gets the shape. */
  fine?: boolean;
}

/** A thing fitted aboard (a station, the hold, the plank): where its foot stands in craft metres, and its facing (radians from forward). */
export interface Fitting {
  thing: ThingId;
  at: readonly [number, number, number];
  face?: number;
  /** A station's channel when the craft is made (fuel in a tank). */
  fill?: number;
  /** Not fixed in place: it lies where it is put and can be carried off (an anchor). */
  loose?: boolean;
  /** Tied by its chain (`ThingDef.chain` long) to this point aboard, in craft metres. */
  tie?: readonly [number, number, number];
}

/**
 * How a craft is made and moves. Stations write named channels (`StationDef.channel`); the craft reads them here, so
 * a new vehicle is new data. Speeds are metres (or radians) a second at full.
 */
export interface CraftDef {
  /** Box of cells it occupies, from `low` (x, y; default 0, 0, where something overhangs the keel's corner) to `size` (x, y, z), and the pivot it turns about (x, y). */
  size: readonly [number, number, number];
  low?: readonly [number, number];
  pivot: readonly [number, number];
  hull: readonly HullBox[];
  fittings: readonly Fitting[];
  thrust: { channel: string; speed: number; accel: number };
  turn: { channel: string; rate: number };
  /** It flies (an airship), or it floats (a boat): exactly one of the two. */
  flight?: AloftDef;
  float?: FloatDef;
  /** Canvas the wind drives it by. */
  sail?: SailDef;
  /** Channel that, worked hard over (a winch lever), hauls its chained things (the anchor) back aboard. */
  weigh?: string;
  /** How fast (m/s) its chains wind in once hauled (default 4): the anchor rises on its chain, then is stowed. */
  reel?: number;
  /** Its keel stays this far above the ground; resting this low it is moored (the wind leaves it be). */
  clearance: number;
  /** What holds it up: its cells of `mat` (the envelope). With less than `keep` of them left it cannot rise, and sinks up to `fall` m/s as the rest goes; with less than `whole` of all its cells left its frame is broken. */
  lift?: { mat: string; keep: number; fall: number; whole: number };
  /** Under a storm (by the rain over it) the wind shoves it up to `push` times harder and the downdraught presses it `down` m/s. */
  storm?: { push: number; down: number };
  /** Meeting the ground or a hillside faster than `speed` m/s batters its hull within `reach` m of where it struck, `harm` for each m/s past that. */
  crash?: { speed: number; harm: number; reach: number };
  /** Walkways between its decks, for crews (content/shipWalk.ts). */
  walk?: DeckWalk;
}

/** How a craft flies under power. */
export interface AloftDef {
  climb: { channel: string; rate: number };
  /** Channel holding the fuel (seconds of powered flight). It burns while thrust, turn or climb is used. */
  fuel: string;
  /** Sinks this fast with no fuel. */
  sink: number;
  /** Share of the wind it drifts with while aloft. Within `still` m of where it would rest the wind leaves it be, and it takes its full share at twice that. */
  wind: number;
  still: number;
  /** Thin air: from height `base` over `span` metres; at the top speed is × (1 + speed) and the wind × (1 - calm). Never climbs above `top`. */
  air: { base: number; span: number; speed: number; calm: number; top: number };
  /** Called (a horn): cruises this high over the ground, then settles within `near` m of the caller; a new one's first call brings it from its builder's yard `from` m off. */
  called: { cruise: number; near: number; from: number };
}

/**
 * How a craft rides on water. It sinks into the water by its own weight, by what it carries and by the water it has
 * shipped; the deeper it sits the slower it goes, the sooner it touches bottom and the lower its sides stand over the waves.
 */
export interface FloatDef {
  /** How deep its keel sits empty and dry, and the height of its side over the keel: under water that far, it goes down. */
  draught: number;
  rim: number;
  /** Kilograms that would press it down to its rim. */
  bears: number;
  /** The part of its box that takes the ground (x0, y0, x1, y1): the rest overhangs. */
  keel: readonly [number, number, number, number];
  /** How fast sideways speed dies away (a deep keel grips), and the share of the wind's speed the bare hull is blown along at. */
  grip: number;
  wind: number;
  /** Its rudder bites fully at `way` m/s through the water; lying still it turns at this share of its rate. */
  way: number;
  still: number;
  /** Cells below `line` m keep the sea out: each one gone lets in this share of a hull-full a second. */
  line: number;
  leak: number;
  /** Channel that throws water back out, and how much of a hull-full a second at its hardest. */
  bail: { channel: string; rate: number };
}

/**
 * A square sail: rows of cloth cells let down from a yard as its channel (0..1) opens. The cloth is ordinary matter: it
 * burns, is cut and torn, and only what is still there draws. It draws by the angle of the wind to the bow (content/sails.ts).
 */
export interface SailDef {
  channel: string;
  mat: string;
  /** The yard's row, top to bottom: cells at x, from y0 to y1 (end exclusive), the top row's height, and how many rows it lets down. */
  at: { x: number; y0: number; y1: number; top: number };
  rows: number;
  /** Speed it gives, as a share of the wind's, with all of it out and the wind where it draws best. */
  power: number;
  /** Wind (m/s) all of it stands before it starts to rip; with less out it stands more. */
  holds: number;
}

/** Which keys move a station: forward/back (W/S), left/right (A/D), or up/down (jump/sprint: Space/Shift). */
export type StationAxis = 'forward' | 'strafe' | 'rise';

/** Another channel the one at a station works from there with other keys (the helm reaches throttle and lift). */
export interface StationWork {
  channel: string;
  axis: StationAxis;
  rate: number;
  /** Back toward the middle a second while let be (0: it holds where it was set, as a throttle does). */
  decay?: number;
  /** Lowest it goes (default -1; 0 for what is only let out and taken in, as a sail). */
  low?: number;
}

export interface StationDef {
  channel: string;
  /** Moved by the movement keys of the one working it. Without it the station is fed (`feed`). */
  axis?: StationAxis;
  /** Other stations aboard it reaches: their levers move as if worked by hand, unless someone stands at them. */
  works?: readonly StationWork[];
  /** Change a second while pushed; back toward the middle a second while manned and let be. */
  rate?: number;
  decay?: number;
  /** Where the one working it stands: metres behind it, to its side, and above its foot. */
  seat?: readonly [number, number, number?];
  /** Whoever works it is held in that seat (a rower on the bench, a hand at the tiller) and faces the way it does; else a crew hand stands by it where they can. */
  held?: boolean;
  /** Prompt verb ("Take the wheel"). */
  text: string;
  /** Lowest it goes (default -1). */
  low?: number;
  /** Hard work: stamina a second at full push; out of breath they can hardly move it. */
  toil?: number;
  /** Used once, without standing at it: lets this chained thing of its craft go over the side (the anchor, the net), or starts winding it back in. */
  lets?: ThingId;
  /** Mends the craft it is fitted to: a load of one of these recipes (`makes.hull`) at a time, done at once with the tools to hand. */
  mends?: readonly string[];
  /** Fed with items: each adds `amount` to the channel, up to `max`. */
  feed?: { item: ItemId; amount: number; max: number };
  /** Pictures of its state `<sprite>0..gauge-1`, by how far the channel is from its low end. */
  gauge?: number;
  /** Pictures of its working `<sprite>0..strokes-1`, gone through while its channel is pushed (oars). */
  strokes?: number;
}

/** A craft's state (its pose is the entity's pos, z and angle). */
export interface CraftData {
  /** Its horn's mark (`skyHorn#<deed>`): only a horn bearing it calls this ship. */
  deed?: string;
  /** Only just made (placed by a place, a crew, a builder): its hull and fittings are set up on its first tick. */
  bare?: boolean;
  /** Tied up at a mooring post: held lying there (its pivot and heading), on bottom `g` once it has come to rest. */
  moor?: { post: number; x: number; y: number; yaw: number; g?: number; /** Being poled off: once out there she is free. */ off?: true };
  /** Where its cells are kept in the 3D layer (store coordinates of its box corner). */
  anchor: { x: number; y: number; z: number };
  vel: Vec2;
  vz: number;
  spin: number;
  prevYaw: number;
  /** Flying to a caller by itself (a horn) until it settles there. */
  goal: Vec2 | null;
  /** Share left of what holds it up (`CraftDef.lift`, or a boat's cells under its waterline), counted now and then. */
  lift?: number;
  /** Share of all its cells left. */
  whole?: number;
  /** Its cells, and those that hold it up (envelope, or hull under the waterline), as first counted, whole. */
  made?: [number, number];
  /** What is gone of her: cells under her floor and in her sides up to the rim, and where about her middle they are (-1..1 forward and across). */
  holes?: { low: number; high: number; x: number; y: number };
  /** The same count when she was whole. */
  unlaid?: { low: number; high: number; x: number; y: number };
  /** How she leans, radians: bow lifted, and the side her y grows toward lifted (this tick and the last). */
  tilt?: [number, number];
  wasTilt?: [number, number];
  /** Ticks since she went under. */
  sunk?: number;
  /** Water shipped, 0..1 of a hull-full (1: it has gone down), and kilograms aboard, weighed now and then. */
  flood?: number;
  load?: number;
  /** Its sail: rows let down, cells torn out of it (row x width + place in the row), and the share of the whole that draws. */
  sail?: { out: number; torn: number[]; share: number };
  /** The tick its cells were last counted on (several ask on the same one). */
  looked?: number;
  /** Where its crew is taking it: flown only while one of them is at the helm. */
  course?: CourseData | null;
  /** The heading her helmsman has chosen for now, and whether they are backing her off what lies ahead (sim/craft/seaHelm.ts). */
  heading?: number;
  astern?: boolean;
  /** A net of hers is out astern: she drags it. */
  tows?: boolean;
  /** The last tick a hook of hers held another craft. */
  fast?: number;
}

/** Fixed aboard a craft: where in its metres, and facing. */
export interface RideData {
  craft: number;
  x: number;
  y: number;
  z: number;
  face: number;
}

/** A chain from a thing to a point aboard a craft (or, with no `craft`, tied fast at x, y, z in the world: a rope over an edge): at most `len` long. `top` is where that point is in the world now (set each tick). */
export interface TetherData {
  craft?: number;
  x: number;
  y: number;
  z: number;
  len: number;
  /** Being wound in: the chain shortens each tick until the thing is back aboard. */
  reel?: boolean;
  /** A hook (`ThingDef.hooks`) holding fast to another craft, at this spot aboard her. */
  bit?: { craft: number; x: number; y: number; z: number };
  top?: { x: number; y: number; z: number };
}

/** A station's control: the channel's value (-1..1 for levers, fuel seconds for a tank) and who works it. */
export interface ControlData {
  v: number;
  by: number | null;
}

/** The state of a craft only just placed: `craftBuild.ts` lays its hull and fittings on its first tick near anyone. */
export function bareCraft(yaw: number, moor?: CraftData['moor']): CraftData {
  return { bare: true, anchor: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0 }, vz: 0, spin: 0, prevYaw: yaw, goal: null, ...(moor ? { moor } : {}) };
}
