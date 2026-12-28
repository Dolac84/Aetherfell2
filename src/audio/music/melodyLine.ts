// Plays a section's motif as phrases: each bar's notes from the phrase form, strong beats on chord tones (or leaning in by appoggiatura), cadences prepared by suspension.
import type { MotifNote, Section } from './composer';
import type { BarPlan } from './beat';
import type { Chord, MusicRng } from './theory';
import { chordDegrees } from './theory';
import { midiOf } from './beat';
import { Phrases } from './phrasing';
import { COUNTERPOINT, MELODY } from './melodyData';
import { isChordTone, snapToChord } from './melody';

export interface MelodyNote {
  step: number;
  len: number;
  deg: number;
  vel: number;
}

const shift = (ns: readonly MotifNote[], k: number): MotifNote[] => ns.map((n) => ({ ...n, deg: n.deg + k }));

export class MelodyLine {
  private phrases = new Phrases();
  private sec: Section | null = null;
  private bar = -1;
  private notes: MelodyNote[] = [];
  private last: MelodyNote[] = [];
  /** Length of the bar before this one, in steps. */
  beforeSteps = 16;
  private steps = 16;
  /** Last degree sung, for suspensions across the bar line. */
  private lastDeg = 0;

  /** This bar's notes, and the bar before's (none when a section has just begun): what an answering voice has heard. */
  get now(): readonly MelodyNote[] {
    return this.notes;
  }
  get before(): readonly MelodyNote[] {
    return this.last;
  }

  /** The notes of this bar, worked out once (melody and counter share them). */
  tune(sec: Section, bar: number, plan: BarPlan, r: MusicRng): readonly MelodyNote[] {
    if (sec === this.sec && bar === this.bar) return this.notes;
    if (bar !== this.bar) {
      this.last = bar === this.bar + 1 ? this.notes : [];
      this.beforeSteps = this.steps;
      this.steps = sec.meter.steps;
    }
    this.sec = sec;
    this.bar = bar;
    this.notes = this.write(sec, bar, plan, r);
    const end = this.notes[this.notes.length - 1];
    if (end) this.lastDeg = end.deg;
    return this.notes;
  }

  private source(sec: Section, bar: number, r: MusicRng): MotifNote[] {
    const motif = this.phrases.motif(sec, bar, r);
    const span = sec.span;
    const a = motif.filter((n) => n.step < span);
    const b = motif.filter((n) => n.step >= span).map((n) => ({ ...n, step: n.step - span }));
    const pb = bar % 4;
    const turn = (sec.key % 2 === 0 ? 1 : -1) * (bar % 8 >= 4 ? 2 : 1);
    switch (sec.form) {
      case 'sentence': {
        if (pb === 0) return a;
        if (pb === 1) {
          // The idea again, moved with the harmony so it sits on the new chord the way it sat on the first.
          const k = (sec.chordAt[bar]?.degree ?? 0) - (sec.chordAt[bar - 1]?.degree ?? 0);
          return shift(a, ((k + 10) % 7) - 3);
        }
        // Fragmentation: the idea's head twice, rising, then liquidated into the cadence.
        const half = Math.floor(span / 2);
        const head = a.filter((n) => n.step < half).map((n) => ({ ...n, len: Math.min(n.len, half - n.step) }));
        return [...head, ...head.map((n) => ({ ...n, step: n.step + half, deg: n.deg + 1 }))];
      }
      case 'answer':
        return pb === 0 ? a : pb === 1 ? b : shift(pb === 2 ? a : b, turn);
      case 'rounded': {
        if (pb < 2) return pb === 0 ? a : b;
        const first = b[0]?.deg ?? 0;
        return b.map((n) => ({ ...n, deg: first - (n.deg - first) }));
      }
      default:
        return pb === 1 || pb === 3 ? b : a;
    }
  }

  private write(sec: Section, bar: number, plan: BarPlan, r: MusicRng): MelodyNote[] {
    const steps = sec.meter.steps;
    const cadence = bar % 4 === 3 || bar === sec.bars - 1;
    const out: MelodyNote[] = [];
    const cut = cadence ? Math.floor(steps / 2) : steps;
    for (const n of this.source(sec, bar, r)) {
      if (n.step >= cut) continue;
      const len = Math.min(n.len, cut - n.step);
      const strong = sec.meter.beats.includes(n.step);
      const vel = sec.meter.accents.includes(n.step) ? 0.95 : 0.8;
      if (!strong || isChordTone(n.deg, plan.chord)) {
        out.push({ step: n.step, len, deg: n.deg, vel });
        continue;
      }
      const to = snapToChord(n.deg, plan.chord);
      if (len >= 2 && r.chance(MELODY.appoggiatura)) {
        // Lean on the note a step away, louder, then sigh onto the chord tone.
        const lean = to + (r.chance(MELODY.rising) ? -1 : 1);
        if (!isChordTone(lean, plan.chord)) {
          const h = Math.max(1, Math.floor(len / 2));
          out.push({ step: n.step, len: h, deg: lean, vel: Math.min(1, vel + 0.08) }, { step: n.step + h, len: len - h, deg: to, vel: vel * 0.8 });
          continue;
        }
      }
      out.push({ step: n.step, len, deg: to, vel });
    }
    if (cadence) this.close(sec, bar, plan, r, out, cut, steps);
    return out;
  }

  /** The cadence note from mid-bar: home when the phrase closes, the second or fifth when it asks a question. */
  private close(sec: Section, bar: number, plan: BarPlan, r: MusicRng, out: MelodyNote[], from: number, steps: number): void {
    const end = sec.ends[bar] ?? null;
    const before = out[out.length - 1]?.deg ?? this.lastDeg;
    let goal = end === 'closed' || end === 'deceptive' || plan.last ? 0 : end === 'open' ? r.pick(MELODY.open) : before;
    // The same pitch class nearest to where the line already is.
    goal += Math.round((before - goal) / 7) * 7;
    const to = snapToChord(goal, plan.chord);
    const len = steps - from;
    const beat = Math.max(1, Math.min(len - 1, (sec.meter.beats[1] ?? 4) - (sec.meter.beats[0] ?? 0)));
    if (before === to + 1 && r.chance(MELODY.suspension)) {
      // Suspension: the note before is held over and falls a step into the cadence.
      out.push({ step: from, len: beat, deg: before, vel: 0.85 }, { step: from + beat, len: len - beat, deg: to, vel: 0.75 });
    } else if (r.chance(MELODY.cadenceLean) && !isChordTone(to + 1, plan.chord)) {
      out.push({ step: from, len: beat, deg: to + 1, vel: 0.9 }, { step: from + beat, len: len - beat, deg: to, vel: 0.75 });
    } else out.push({ step: from, len, deg: to, vel: 0.85 });
  }
}

/**
 * A chord tone for a descant against the melody: near its own last note, moving the other way from the melody,
 * never in parallel fifths or octaves with it, and not crossing it. `heard` is the melody's last note and direction.
 */
export function descant(sec: Section, chord: Chord, lo: number, hi: number, prev: number | undefined, heard: { midi: number; dir: number }, was: readonly [number, number] | null, r: MusicRng): number {
  let best = midiOf(sec, chord.degree + 2, lo, hi);
  let top = -Infinity;
  const ivWas = was ? (((was[0] - was[1]) % 12) + 12) % 12 : -1;
  const below = (lo + hi) / 2 < heard.midi;
  for (const d of chordDegrees(chord)) {
    for (const o of [-12, 0, 12]) {
      const midi = midiOf(sec, d, lo, hi) + o;
      if (midi < lo || midi > hi) continue;
      const move = prev === undefined ? 0 : midi - prev;
      let score = COUNTERPOINT.leap * Math.abs(move) + r.next();
      if (move !== 0 && Math.sign(move) === -heard.dir) score += COUNTERPOINT.contrary;
      const iv = (((midi - heard.midi) % 12) + 12) % 12;
      if ((iv === 0 || iv === 7) && iv === ivWas && move !== 0 && heard.midi !== was?.[1]) score += COUNTERPOINT.parallel;
      if (heard.midi > 0 && (below ? midi > heard.midi : midi < heard.midi)) score += COUNTERPOINT.cross;
      if (score > top) {
        top = score;
        best = midi;
      }
    }
  }
  return best;
}
