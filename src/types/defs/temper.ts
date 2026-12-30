// Rules for what a creature's state of mind lets out for all to hear, and for the horns bands call by
import type { HornCall, Temper } from '../temper';

export interface TemperRules {
  /** Ticks from noticing a foe to letting it out: struck down, stunned or silenced before that, nobody hears a thing. */
  breath: number;
  /** Ticks a foe is out of sight before it is given up aloud. */
  lost: number;
  /** Seconds before one creature lets out the same mood again. */
  again: number;
  /** Metres each mood carries to other ears. */
  loud: Readonly<Record<Temper, number>>;
  /**
   * The first of several who talk to see a foe cries out: heard `loud` m; mates within `call` m come to it, and those already
   * fighting answer after `answer` ticks ([least, most]).
   */
  cry: { loud: number; call: number; answer: readonly [number, number] };
  /** Ticks a horn is at the lips before it sounds, and seconds it is held there; a band's horn sounds the charge within `near` m of its mark, and calls them off once no more than `broken` of them stand. */
  horn: { breath: number; secs: number; near: number; broken: number };
}

/** A horn that calls people, not ships: those of `side` know its calls. */
export interface BlownDef {
  side: string;
  /** What each call says to whoever blows it. */
  told: Readonly<Record<HornCall, string>>;
}
