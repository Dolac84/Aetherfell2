// Rules for what every body shares: how far noises carry, how light at a spot changes who is seen, how load slows, and how wild herds thin and grow back
import type { SimEvent } from '../events';
import type { SoundClass } from './things';

export interface PaceRules {
  /** Too old to work (a role that is `old`). */
  aged: number;
  /** Share of walking speed in deep water, with a guard up, and when the load is past the limit. */
  swim: number;
  guard: number;
  over: number;
  /** Share of a held thing's mass that counts towards the load (it is carried in both arms, not on the back). */
  held: number;
  /** Speed added per Athletics level above the first. */
  athletics: number;
  /** Share of walking speed while crouched. */
  crouch: number;
  /** Share of walking speed while gathering a spell, and while drawing runes in a raised runebook. */
  channel: number;
  draw: number;
}

export interface AlarmCue {
  fear: number;
  say: string;
}

export interface SenseRules {
  /** A thrown voice (the `voice` effect): what it calls, and seconds before one caster's voice speaks up again near the same spot. */
  voice: { calls: readonly string[]; again: number };
  /** Metres each kind of moment is heard at (listeners `BrainDef.startle` bolt within their own reach of it). */
  loud: Partial<Record<SimEvent['type'], number>>;
  /** A footstep is heard `loud.footstep` m at `pace` m/s, scaled by speed, `worn` per kg of armour and the ground's sound (`ground`), at most `most` m. */
  step: { pace: number; worn: number; most: number; ground: Readonly<Record<string, number>>; /** Share as loud crouched (on top of the slower pace). */ crouch: number };
  /** Share of how far eyes make out a crouching body (by day, or `litSight` of its light by night). */
  crouch: number;
  /** How far lights at a spot reach when asking how lit it is (metres; the largest light radius about). */
  lightReach: number;
  /** Seconds it keeps track of someone it has seen, whichever way it faces (sneaking up works only on the unaware). */
  keep: number;
  /** Radians over which sight fades from full to `SenseDef.behind` past the edge of its arc. */
  edge: number;
  /** Share of a noise that gets through each wall, shut door or tile of ground of each kind of stuff; an open door lets it all by. */
  through: Readonly<Partial<Record<SoundClass, number>>>;
  /**
   * Sights that unsettle onlookers of another side within `within` m (times their `SenseDef.alarm`): a weapon out that hits
   * for at least `drawn.hits`, or a status they show (bleeding, burning). Each says how much (`fear`) and the bark moment it draws (`say`).
   */
  alarm: { within: number; drawn: AlarmCue & { hits: number }; status: Readonly<Record<string, AlarmCue>> };
  /** Prints the world can read (sim/trails.ts): how deep (0..1, faded) a print must still be to be read; ticks between sweeps of filled-in ones. */
  trail: { faint: number; sweep: number };
}

export interface HerdRules {
  /** Side of a herd's stretch of land (m): each stretch keeps its own count of each wild kind. */
  size: number;
  /** A stretch holds this many times a habitat's most-at-once of its kind when full. */
  per: number;
  /** Game days an emptied stretch takes to fill again. */
  /** No hunting beast is put within this many metres of where a traveller first set foot. */
  camp: number;
  regrow: number;
  /** Wildlife turns up at `ring` metres from a traveller, or out at `far` where any traveller could see that spot. */
  ring: [number, number];
  far: [number, number];
}
