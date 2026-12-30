// A split party asleep: the realms' clocks run fast only while every traveller in every realm lies down, and none runs far ahead of the slowest
import type { SimState } from '../types';

/** How many fast steps a game may be ahead of the slowest one it knows of. */
export const LEAD = 100;
/** Counts further apart than this are not one night's: a game that came back, or never heard ours. */
const ASTRAY = LEAD * 4;
/** A clock this few steps behind ours is the same night's: ours is kept, so it never goes back. */
export const NEAR_CLOCK = LEAD * 2;

/** What a realm's game says of its sleep: who there is still up, and how many fast steps it has run. */
export interface RealmRest {
  awake: string[];
  ran: number;
}

/** Travellers of this realm on their feet, by name. */
export function awakeIn(state: SimState): string[] {
  const out: string[] = [];
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id)?.player;
    if (p && !p.rest) out.push(p.name);
  }
  return out;
}

/** One game's side of it: its own fast steps, what the other realms last said, and what it last told them. */
export class RestPace {
  ran = 0;
  private told = '';
  private toldRan = 0;

  /** May the world run a fast step more, going by what the other realms said? */
  may(others: readonly RealmRest[]): boolean {
    return others.every((o) => o.awake.length === 0 && (this.ran < o.ran + LEAD || this.ran - o.ran > ASTRAY));
  }

  /** The save host's count is the party's: taken over when ours is from another night. */
  follow(ran: number): void {
    if (Math.abs(ran - this.ran) > ASTRAY) this.ran = ran;
  }

  /** Whether `r` is news enough to send (somebody lay down or rose, or a good stretch of fast steps went by). */
  news(r: RealmRest): boolean {
    const awake = r.awake.join('\n');
    if (awake === this.told && Math.abs(r.ran - this.toldRan) < LEAD / 4) return false;
    this.told = awake;
    this.toldRan = r.ran;
    return true;
  }

  /** The next word goes out whatever it is (a new road). */
  again(): void {
    this.told = '?';
  }
}
