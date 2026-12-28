// What a body gets from what it stands in (touch), reactions between states, and the swing ways a blow can take (rules shapes)
import type { Effect } from '../effects';
import type { MatterField } from '../matter';
import type { StatusId } from './ids';

/**
 * What a body gets from what it stands in or on: the ground tile or the 3D cell under its feet, read the
 * same way (a burning floor upstairs scorches like burning grass), plus deep water and falling rain.
 */
export interface TouchDef {
  /** A matter state of the spot underfoot; 'water' = how deep it wades (metres, ground water or a liquid cell); 'icy' = the same where the air is cold enough for ice; 'rain' = rain on it under open sky (0..1). */
  from: MatterField | 'water' | 'icy' | 'rain';
  /** Least amount that counts. */
  min: number;
  /** Checked every this many ticks (bodies take turns). */
  every: number;
  effects: Effect[];
  /** Effects grow with the amount (harder rain soaks faster). */
  scaled?: boolean;
  /** The effects reach what is in the hands instead of the body (rain on a torch, water over the hand). */
  held?: boolean;
}

/** How a body reacts to heat, water and cold: which status it gets and for how long. */
export interface ReactionDef {
  status: StatusId;
  /** Ticks per 1.0 of effect amount. */
  ticks: number;
  /** Chance = amount × material flammability, lasting the material's burn time. */
  byFlammability?: boolean;
  /** Lasts `factor` times longer while the body already has this status (wet things freeze stiff). */
  longerWhile?: { status: StatusId; factor: number };
  /** A body that already has `while` is turned to `status` for `ticks` as well (wet things freeze solid; dry ones are only chilled). */
  freezes?: { while: StatusId; status: StatusId; ticks: number };
}

/** What one way of swinging does (rules.combat.swings). Lengths are in sim ticks (20 per second). */
export interface SwingDef {
  /** Ticks from a tap to the blow landing (time already spent holding the button counts). */
  windup: number;
  /** Ticks after the blow before the next action. */
  recover: number;
  /** Half-width of the sweep, radians. */
  arc: number;
  /** The blade's path through the look: radians it comes from before the middle of the view and goes on after it (a thrust: none, it goes where you look). */
  path: [number, number];
  /** Multiplies the weapon's reach and damage. */
  reach: number;
  damage: number;
  /** Stamina the swing itself costs (charging costs more, see `charge`). */
  stamina: number;
  /** Most bodies it can catch at once. */
  targets: number;
  /**
   * Where it throws what it hits, as multiples of the weapon's push: `along` is straight away from
   * you, `side` along the sweep (a left sweep throws foes to your left; thrusts and chops have none),
   * `lift` up in the air.
   */
  knock: { along: number; side: number; lift: number };
  /**
   * The weapon tip's path, which water (and anything else on the way) feels: `low` is the lowest it passes (metres
   * above the feet; a chop reaches below them), `dive` the share of its speed going down into what it passes, `speed`
   * metres per second per metre of reach at a normal weapon's pace (slow weapons scale it down).
   */
  tip: { low: number; dive: number; speed: number };
  /** Extra ticks of hitstun on top of the usual. */
  stun: number;
  /** 0..1: share of armour a blow ignores. */
  pierce: number;
  /** Multiplies the damage dealt to walls, doors and other things that can be broken. */
  breaking: number;
  /** Words for the controls help. */
  help: string;
}
