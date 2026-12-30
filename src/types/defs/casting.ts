// How a spell is worked by hand and voice: a form's gesture as keys, and how elements and augments bend the hand and the voice
import type { HandGestureDef, HandShapeId } from '../viewmodel';
import type { Turn } from '../art';
import type { RuneId } from './ids';

export type CastWay = HandGestureDef['fingers'];

/** One key of the left hand's path in first person: `at` 0..1 of the way through, m right, up and ahead of the eye, the way it is turned and closed (as HandGestureDef: the right hand's, mirrored). */
export interface CastKey {
  at: number;
  p: readonly [number, number, number];
  fingers: CastWay;
  back: CastWay;
  shape: HandShapeId;
}

/** Where the spell's motes gather from, round the caster (m): a ring shrinking from `from` to `to` about a middle `ahead`, `side` (+ right) and `up`, wound `turns` times. `face`: it lies flat ('up'), or stands facing the way they look ('aim'); `long` stretches it along that. */
export interface CastGather {
  from: number;
  to: number;
  ahead: number;
  side: number;
  up: number;
  turns: number;
  face: 'up' | 'aim';
  long: number;
}

/** One form's way of being cast: gathered over the spell's channel, then let go in `time` s. */
export interface CastGesture {
  gather: readonly CastKey[];
  loose: readonly CastKey[];
  time: number;
  /** How long (s) a moving fingertip leaves its line of light. */
  trace: number;
  motes: CastGather;
  /** The same seen on a body: turns per role (content/postures.ts), three keys each. */
  body: { gather: Readonly<Record<string, readonly Turn[]>>; loose: Readonly<Record<string, readonly Turn[]>> };
}

/** How the hand moves through any gesture. `size` multiplies, everything else adds up from 0. */
export interface HandManner {
  /** How big the motion is. */
  size: number;
  /** Heavier (above 0) hangs back, sags, then drives through late; lighter rises early. */
  weight: number;
  /** m the hand shakes, more as the spell readies. */
  tremble: number;
  /** m it wanders in slow rounds, and how many a second. */
  sway: number;
  hz: number;
  /** 0..1 how far it goes in sudden jerks and stops instead of flowing. */
  jerk: number;
  /** How much the fingers work (share of a full curl). */
  curl: number;
  /** Letting go: quicker (above 0) or drawn out (below), and how many beats it takes beyond one. */
  quick: number;
  again: number;
}

/** How the words are spoken. `pitch`, `level`, `slow` and `throat` multiply the speaker's own voice, the rest add to it. */
export interface VoiceManner {
  pitch: number;
  level: number;
  slow: number;
  throat: number;
  breath: number;
  rasp: number;
  /** Tones the word climbs (above 0) or sinks. */
  rise: number;
  /** Echoes of the word under itself. */
  again: number;
}

/** What one element or augment rune does to the casting. */
export interface RuneManner {
  hand?: Partial<HandManner>;
  voice?: Partial<VoiceManner>;
}

/** One rune spoken and worked in: `at` s from the start of the gathering, `secs` to say it; `loud`: the one shouted as the spell goes. */
export interface CastBeat {
  rune: RuneId;
  at: number;
  secs: number;
  loud: boolean;
}
