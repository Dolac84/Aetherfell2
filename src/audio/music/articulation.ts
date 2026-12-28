// How a player shapes a single note: slides, grace notes, joined notes, breaths, bite and swells, as data per family of instrument and chosen by the note's place in its phrase (no tunes in here).
import type { Family, InstrumentId } from './instruments';
import { INSTRUMENTS } from './instruments';

/** What a note asks its instrument to do (played by voices.ts). Pitches are semitones from the note itself. */
export interface Articulation {
  /** Starts this far off and glides home: [semitones, seconds]. */
  slide?: readonly [number, number];
  /** Quick notes touched on the way in, each `graceSecs` long (0 = the note itself, so [0, 2] is a mordent). */
  grace?: readonly number[];
  graceSecs?: number;
  /** Joined to the note before: no fresh attack. */
  legato?: boolean;
  /** 0..1: bite at the start, louder and brighter. */
  accent?: number;
  /** 0..1: how loudly the player is heard breathing in before it. */
  breath?: number;
  /** 0..1: how far a long note grows and opens before it settles. */
  swell?: number;
  /** Semitones it drops away by as it ends. */
  fall?: number;
}

/** Where a note stands in its line. */
export interface Place {
  midi: number;
  /** Seconds. */
  dur: number;
  /** The line's previous note, when this one follows it without a rest. */
  from?: number;
  /** Seconds of silence before it in this line. */
  rest?: number;
  first?: boolean;
  last?: boolean;
  /** On a strong beat, or the phrase's peak. */
  accent?: boolean;
  /** The scale's notes either side, so graces stay in key. */
  above?: number;
  below?: number;
  /** 0..1: more of it brings more slides, swells and bite. */
  tension?: number;
}

/** A family's habits: chances 0..1 at middling tension, and how each is done. */
interface Touch {
  /** Glides from the last note when it is within `reach` semitones, taking `secs`. */
  slide?: number;
  reach?: number;
  secs?: number;
  /** Lips or slides up into a note that starts afresh, from this many semitones below. */
  scoop?: readonly [number, number];
  /** A neighbour touched before a note; `turn`: out and back (a mordent) on notes long enough to show it off. */
  grace?: number;
  turn?: number;
  /** The same note twice in a row is told apart by a flick of the finger, as pipers and fiddlers do. */
  flick?: number;
  graceSecs?: number;
  /** Joins notes under one bow or breath. */
  legato?: number;
  breath?: number;
  accent?: number;
  swell?: number;
  fall?: readonly [number, number];
}

const TOUCH: Readonly<Record<Family, Touch>> = {
  bowed: { slide: 0.22, reach: 5, secs: 0.09, scoop: [0.06, 1], grace: 0.1, turn: 0.08, flick: 0.35, graceSecs: 0.055, legato: 0.6, accent: 0.6, swell: 0.7 },
  wind: { slide: 0.06, reach: 2, secs: 0.05, grace: 0.16, turn: 0.1, flick: 0.6, graceSecs: 0.05, legato: 0.6, breath: 0.5, accent: 0.4, swell: 0.45 },
  reed: { slide: 0.14, reach: 3, secs: 0.08, scoop: [0.12, 1], grace: 0.16, turn: 0.12, flick: 0.5, graceSecs: 0.055, legato: 0.6, breath: 0.35, accent: 0.5, swell: 0.55 },
  brass: { scoop: [0.05, 1], legato: 0.4, breath: 0.3, accent: 0.9, swell: 0.9, fall: [0.05, 3] },
  voice: { slide: 0.3, reach: 5, secs: 0.13, scoop: [0.15, 1], grace: 0.08, turn: 0.05, graceSecs: 0.09, legato: 0.75, breath: 0.45, accent: 0.3, swell: 0.8 },
  plucked: { slide: 0.05, reach: 3, secs: 0.06, grace: 0.14, turn: 0.07, graceSecs: 0.06, accent: 0.5 },
  hammered: { grace: 0.12, turn: 0.06, graceSecs: 0.07, accent: 0.6 },
  keys: { grace: 0.08, turn: 0.1, graceSecs: 0.07, accent: 0.3 },
  bell: { accent: 0.4 },
  wood: { grace: 0.08, graceSecs: 0.06, accent: 0.5 },
  pad: {}, air: {}, skin: {}, metal: {}, fx: {},
};

/** Where one instrument's habits differ from its family's. */
const OWN: Partial<Record<InstrumentId, Touch>> = {
  duduk: { slide: 0.4, reach: 5, secs: 0.14, scoop: [0.35, 1], turn: 0.16 },
  // Its bag never empties: it cannot rest or lean on a note, so all its shape is in the fingers.
  pipes: { slide: 0, scoop: [0, 0], grace: 0.4, turn: 0.2, flick: 1, legato: 1, breath: 0, accent: 0, swell: 0 },
  hurdyGurdy: { slide: 0, scoop: [0, 0], flick: 0.8, legato: 0.8, swell: 0.3 },
  lowWhistle: { slide: 0.2, reach: 4, secs: 0.09, scoop: [0.12, 1], grace: 0.22 },
  boneFlute: { slide: 0.2, reach: 4, secs: 0.12, scoop: [0.2, 2], breath: 0.8 },
  oud: { slide: 0.2, reach: 4, scoop: [0.14, 1], grace: 0.2, turn: 0.14 },
  warHorn: { scoop: [0.4, 2], fall: [0.4, 5] },
  organ: { legato: 0, accent: 0 },
  spiccato: { slide: 0, scoop: [0, 0], grace: 0, turn: 0, flick: 0, legato: 0, swell: 0 },
  pizzicato: { slide: 0.08 },
  psaltery: { turn: 0.14 },
  musicBox: { grace: 0, turn: 0 },
};

const habits = new Map<InstrumentId, Touch>();

/** What this player does with this note, or undefined to play it plainly. `rnd` gives 0..1. */
export function articulate(inst: InstrumentId, p: Place, rnd: () => number): Articulation | undefined {
  if (INSTRUMENTS[inst].kind !== 'tone') return undefined;
  let h = habits.get(inst);
  if (!h) habits.set(inst, (h = { ...TOUCH[INSTRUMENTS[inst].family], ...OWN[inst] }));
  const heat = 0.6 + (p.tension ?? 0.5) * 0.8;
  const says = (chance = 0): boolean => chance > 0 && rnd() < chance;
  const a: { -readonly [K in keyof Articulation]: Articulation[K] } = {};
  const step = p.from === undefined ? undefined : p.midi - p.from;
  if (step !== undefined && step !== 0) {
    if (Math.abs(step) <= (h.reach ?? 0) && p.dur > 0.2 && says((h.slide ?? 0) * heat)) {
      a.slide = [-step, Math.min(h.secs ?? 0.08, p.dur * 0.3)];
      a.legato = (h.legato ?? 0) > 0;
    } else if (says(h.legato)) a.legato = true;
  } else if (step === undefined && h.scoop && p.dur > 0.3 && says(h.scoop[0] * heat)) a.slide = [-h.scoop[1], Math.min(h.secs ?? 0.07, p.dur * 0.3)];
  const secs = h.graceSecs ?? 0.06;
  const near = p.above !== undefined && (p.below === undefined || rnd() < 0.65) ? p.above : p.below;
  if (!a.slide && near !== undefined && p.dur > secs * 3) {
    const show = p.accent || p.last ? 1.6 : 1;
    if (step === 0 && says(h.flick)) a.grace = [near - p.midi];
    else if (p.dur > 0.5 && says((h.turn ?? 0) * show)) a.grace = [0, near - p.midi];
    else if (says((h.grace ?? 0) * show * (p.first ? 0.5 : 1))) a.grace = [near - p.midi];
    if (a.grace) a.graceSecs = secs * (0.85 + rnd() * 0.3);
  }
  if (h.breath && step === undefined && (p.first || (p.rest ?? 0) > 0.35)) a.breath = h.breath * (0.6 + rnd() * 0.4);
  if (h.accent && p.accent && !a.legato) a.accent = h.accent * (0.5 + (p.tension ?? 0.5) * 0.5);
  if (h.swell && p.dur > 1) a.swell = Math.min(1, h.swell * heat * (0.6 + rnd() * 0.5));
  if (h.fall && p.last && says(h.fall[0] * heat)) a.fall = h.fall[1] * (0.7 + rnd() * 0.6);
  for (const _ in a) return a;
  return undefined;
}
