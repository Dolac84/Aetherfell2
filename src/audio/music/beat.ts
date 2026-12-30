// Where the music is for one step (the section, the bar's plan, how reactions bend it), and placing degrees in a register.
import type { Channel } from './mixer';
import type { LayerDef, MeterId } from './styles';
import { METERS } from './styles';
import type { Section } from './composer';
import type { Chord } from './theory';
import { degreeToSemis, localScale } from './theory';
import type { SwayNow } from './sway';
import { strayBar } from './rhythm';

/** How important each role is when the orchestra is crowded (1 = never dropped). */
export const PRIORITY: Record<LayerDef['role'], number> = {
  melody: 1, bass: 1, pad: 1, drone: 1, perc: 0.8, stab: 0.7, ostinato: 0.7, counter: 0.6, arp: 0.55, texture: 0.3,
};

export interface BarPlan {
  t: number;
  chord: Chord;
  energy: number;
  active: boolean[];
  melodyRests: boolean;
  last: boolean;
  /** Second chord from the middle of the bar. */
  half?: Chord | null;
  /** Degree the bass holds under this bar's chords. */
  pedal?: number | null;
}

const views = new WeakMap<Chord, { sec: Section; view: Section }>();

/** The section as heard under one chord: an applied or borrowed chord brings its own notes for melody, bass and cues. */
export function localSec(sec: Section, chord: Chord): Section {
  if (chord.of === undefined && !chord.borrow) return sec;
  const hit = views.get(chord);
  if (hit && hit.sec === sec) return hit.view;
  const view = { ...sec, mode: localScale(sec.mode, chord) };
  views.set(chord, { sec, view });
  return view;
}

const meterViews = new WeakMap<Section, Map<MeterId, Section>>();

/** The section as heard in one bar: a bar in another meter (`time.ts`) brings its own beats, accents and drums. */
export function barSec(sec: Section, bar: number): Section {
  const id = sec.meterAt[bar];
  if (!id || id === sec.meterId) return sec;
  let views = meterViews.get(sec);
  if (!views) meterViews.set(sec, (views = new Map()));
  let v = views.get(id);
  if (!v) views.set(id, (v = { ...sec, meterId: id, meter: METERS[id], drums: sec.drumsFor[id] ?? sec.drums, rhythm: sec.rhythm && strayBar(sec.rhythm) }));
  return v;
}

/** Where the music is right now: what the band needs to play one step. */
export interface Beat {
  sec: Section;
  plan: BarPlan;
  bar: number;
  step: number;
  channel(i: number, l: LayerDef): Channel;
  /** True while a reaction is playing this role's part (the band leaves it the space). */
  quiet?(role: LayerDef['role'], t: number): boolean;
  /** How reactions are bending the band at `t` (cuePlayer + sway.ts). */
  sway?(t: number): SwayNow | null;
  /** Steps since this four-bar phrase began (parts in their own cycles count from there). */
  at?: number;
  /** The section after this one, once it is written. */
  next?: Section | null;
}

/** MIDI note of a scale degree, placed inside a register. */
export function midiOf(sec: Section, deg: number, lo: number, hi: number): number {
  const centre = (lo + hi) / 2;
  const base = sec.key + Math.round((centre - 5 - sec.key) / 12) * 12;
  let n = base + degreeToSemis(sec.mode, deg);
  while (n < lo) n += 12;
  while (n > hi) n -= 12;
  return n;
}
