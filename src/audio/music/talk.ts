// How the second voice talks with the lead: canon, stretto, echo, trading phrases, moving in thirds and sixths, or a slow line against it.
import type { Section } from './composer';
import type { BarPlan } from './beat';
import type { MelodyLine, MelodyNote } from './melodyLine';
import { isChordTone, snapToChord } from './melody';
import type { MusicRng } from './theory';

/** canon: the tune again, late; stretto: hard on its heels; echo: its last words in its silences; trade: turns, two bars each; shadow: along with it; descant: a slow line of its own. */
export type TalkId = 'canon' | 'stretto' | 'echo' | 'trade' | 'shadow' | 'descant';

export interface Talk {
  id: TalkId;
  /** Steps the answer comes behind the tune. */
  behind: number;
  /** Scale steps it stands off the tune. */
  by: number;
}

export const TALK = {
  /** When the vibe has no taste of its own. */
  weights: { descant: 4, echo: 2, canon: 1.6, shadow: 1.2, trade: 1 } as Partial<Record<TalkId, number>>,
  /** Scale steps an answer may stand at (a fourth below, a fifth above, the octaves, the same). */
  canon: [0, 4, -3, 7, -7] as readonly number[],
  shadow: [-2, -2, -5, 2] as readonly number[],
  /** Loudness against the lead (a trade is an equal). */
  vel: { canon: 0.78, stretto: 0.85, echo: 0.6, trade: 1, shadow: 0.62, descant: 0.6 } as Readonly<Record<TalkId, number>>,
};

export function pickTalk(r: MusicRng, weights: Partial<Record<TalkId, number>> | undefined, steps: number, beats: readonly number[]): Talk {
  const w = weights ?? TALK.weights;
  const id = r.weighted(Object.keys(w) as TalkId[], (t) => w[t] ?? 0);
  const beat = (beats[1] ?? 4) - (beats[0] ?? 0);
  const mid = beats[Math.floor(beats.length / 2)] ?? beat;
  if (id === 'stretto') return { id, behind: beat, by: r.pick(TALK.canon) };
  if (id === 'canon') return { id, behind: r.chance(0.5) ? steps : mid, by: r.pick(TALK.canon) };
  return { id, behind: mid, by: id === 'shadow' ? r.pick(TALK.shadow) : id === 'echo' ? r.pick([0, 0, 7, -7, 1]) : 0 };
}

/** Whose turn it is in a trade: the second voice takes every other pair of bars (never the section's last, which is the lead's to close). */
export function secondsTurn(talk: Talk | undefined, sec: Section, bar: number): boolean {
  return talk?.id === 'trade' && bar % 4 >= 2 && bar < sec.bars - 1;
}

/** What the second voice says at a step, or null: the lead's own notes, late, moved, and made to fit the chord they now land on. */
export function reply(talk: Talk, sec: Section, bar: number, step: number, line: MelodyLine, plan: BarPlan): MelodyNote | null {
  const now = line.now;
  switch (talk.id) {
    case 'canon':
    case 'stretto': {
      const at = step - talk.behind;
      return moved(at >= 0 ? find(now, at) : bar > 0 ? find(line.before, at + line.beforeSteps) : null, talk, sec, step, plan);
    }
    case 'echo': {
      // The tune has closed on a long note: the head of what it just said comes back from across the valley.
      const closed = bar % 4 === 3 || bar === sec.bars - 1 || plan.melodyRests;
      if (!closed || step < talk.behind) return null;
      const n = find(line.before, step - talk.behind);
      return n && moved({ ...n, vel: n.vel * (1 - 0.4 * ((step - talk.behind) / sec.meter.steps)) }, talk, sec, step, plan);
    }
    case 'shadow':
      return moved(find(now, step), talk, sec, step, plan);
    case 'trade':
      return secondsTurn(talk, sec, bar) ? find(now, step) : null;
    default:
      return null;
  }
}

function find(ns: readonly MelodyNote[], step: number): MelodyNote | null {
  for (const n of ns) if (n.step === step) return n;
  return null;
}

function moved(n: MelodyNote | null, talk: Talk, sec: Section, step: number, plan: BarPlan): MelodyNote | null {
  if (!n) return null;
  let deg = n.deg + talk.by;
  // Long notes and those on a beat must agree with the harmony; quick ones may pass through.
  if ((n.len >= 4 || sec.meter.beats.includes(step)) && !isChordTone(deg, plan.chord)) deg = snapToChord(deg, plan.chord);
  return { step, len: n.len, deg, vel: n.vel * TALK.vel[talk.id] };
}
