// The players' memory of their own lines: where each note stands in its phrase, handed to articulation.ts so it is joined, leaned on or breathed before as a person would.
import { articulate } from './articulation';
import type { Articulation } from './articulation';
import type { Section } from './composer';
import type { InstrumentId } from './instruments';
import type { MusicRng } from './theory';

/** Two notes closer than this (seconds) are one line. */
const JOINED = 0.16;

interface Said {
  midi: number;
  end: number;
}

/** The scale's nearest note `by` way (1 up, -1 down) from a pitch. */
function neighbour(sec: Section, midi: number, by: 1 | -1): number {
  for (let k = 1; k <= 3; k++) if (sec.mode.includes((((midi + by * k - sec.key) % 12) + 12) % 12)) return midi + by * k;
  return midi + by * 2;
}

export class Players {
  private said = new Map<number, Said>();

  /** How the player of line `i` (its layer) shapes this note; `dur` is its full written length. */
  shape(inst: InstrumentId, i: number, sec: Section, step: number, t: number, midi: number, dur: number, tension: number, r: MusicRng, last = false): Articulation | undefined {
    const was = this.said.get(i);
    const rest = was ? t - was.end : Infinity;
    if (was) was.end = t + dur;
    else this.said.set(i, { midi, end: t + dur });
    const from = was && rest < JOINED ? was.midi : undefined;
    if (was) was.midi = midi;
    return articulate(inst, {
      midi, dur, from, rest: from === undefined ? Math.min(rest, 9) : undefined, first: from === undefined, last,
      accent: sec.meter.accents.includes(step), above: neighbour(sec, midi, 1), below: neighbour(sec, midi, -1), tension,
    }, () => r.next());
  }
}
