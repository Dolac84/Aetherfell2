// What a hand put to the world does (content/handDeeds.ts): its way there, what it does on the thing, and home, with the lean of the body behind it
import type { HandGesture, HandShapeId } from './viewmodel';

export type HandDeedId = 'take' | 'pluck' | 'heft' | 'hurl' | 'door' | 'shut' | 'rattle' | 'unlock' | 'lid' | 'pull' | 'ring' | 'turn' | 'lay' | 'grip' | 'touch' | 'raise' | 'give' | 'toss' | 'given' | 'made' | 'blow';

/** One place on the hand's way, `secs` after the one before: `spot` = off the point it takes hold of (m right, up, ahead), else a place in the view (m from the eye). `turn` = rad it is twisted about the way it points; `stop` = it comes to rest there. */
export interface HandKey {
  secs: number;
  spot?: true;
  x: number;
  y: number;
  z: number;
  way: HandGesture;
  shape: HandShapeId;
  turn?: number;
  stop?: true;
}

export interface HandDeedDef {
  /** The first key is where the hand meets the thing: its `secs` are the reach. What comes of it is seen and heard then (src/handLag.ts). */
  keys: readonly HandKey[];
  both?: true;
  /** What it carries: `takes` from the meeting on, `brings` until then, `keeps` all the way. */
  item?: 'takes' | 'brings' | 'keeps';
  /** Rad the thing in the hand leans when shown. */
  lean?: number;
  /**
   * The body behind the hand: the eye goes `ahead` m toward the thing and `down` m, turns `look` of the way to it and leans `roll` rad until the
   * hand has hold; then a jolt back, `tug` m/s (below 0: carried on forward).
   */
  lurch: { ahead: number; down: number; look: number; roll: number; tug: number };
  /** Heard: `cloth` the sleeve going out, `palm` the hand meeting it, `knock` the thing's own stuff as it is met. */
  sound: { cloth: number; palm: number; knock: number };
  /** Posture others see it as, and for how long (s). */
  stance?: { act: string; secs: number };
}

/** What the view's own body motions share (render/entities/viewDeed.ts, viewMeal.ts). */
export interface HandFeelDef {
  /** m from the eye a hand reaches at most, nearer for things nearer than that; how far off the crosshair its hold may lie (screen heights: aside, down, up). */
  arm: number;
  near: number;
  within: { side: number; down: number; up: number };
  /** Where it takes hold when the thing cannot be placed. */
  front: { x: number; y: number };
  /** How fast fingers close and the hand turns (1/s); how fast a thing taken comes to its size in the hand (1/s). */
  close: number;
  turn: number;
  take: number;
  /** Each kg slows what follows the hold and deepens the lurch by `heavy`, at most `most`. */
  heavy: number;
  most: number;
  /** A thing in the hand: its size (share of its own, within these m), and how it swings behind the hand (`drag` rad per m/s, spring). */
  size: { of: number; least: number; most: number };
  swing: { drag: number; stiff: number; damp: number; most: number };
  /** The other shoulder goes back as one arm goes out: how far the held item draws off, and how fast. */
  brace: { x: number; y: number; z: number; rate: number };
  /** Hands on a big thing carried: how high up its sides (share of its height), how far apart at least and most (m). */
  load: { up: number; apart: readonly [number, number]; rate: number };
  /** The eye's spring under all of it, and the furthest it is moved (m) or turned (rad). */
  lunge: { stiff: number; damp: number; ahead: number; turn: number };
  /** How long what one hand still holds takes to go in the pack when it is already off for the next thing (s). */
  pocket: number;
}

/** Eating, drinking and reading in first person (render/entities/viewMeal.ts); places are m from the eye. */
export interface MealDef {
  low: { x: number; y: number; z: number };
  hold: { x: number; y: number; z: number };
  mouth: { x: number; y: number; z: number };
  read: { x: number; y: number; z: number };
  size: number;
  lean: number;
  follow: number;
  /** Shares of the time from bite to bite: the hand sets off for the mouth at `up`, stays `bite`, is torn away by `off`. */
  beat: { up: number; bite: number; off: number };
  /** Share of a meal eaten when it is gone; crumbs a bite. */
  eaten: number;
  crumbs: number;
  /** A flask is lifted to `at` and tips `tip` rad over to the mouth as it empties, the head going back `back` rad; swallows after, `gulp` s apart; then down. */
  drink: { at: { x: number; y: number; z: number }; tip: number; back: number; gulps: number; gulp: number };
  /** Jolts of the eye (rad/s): a bite, each chew after it (s), a swallow. */
  nod: { bite: number; chew: number; chews: readonly number[]; gulp: number };
}
