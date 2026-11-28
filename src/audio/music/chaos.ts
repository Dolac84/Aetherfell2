// A little chaos in the music, as data: nothing ever plays for sure, and now and then a bar strays.
import type { InstrumentId } from './instruments';
import type { LayerRole } from './styleTypes';
import type { ModeId } from './theory';

export const CHAOS = {
  /** No chance in the music is ever higher than this (every note, layer and reaction can go missing). */
  maxChance: 0.985,
  /** Per bar, per layer: the layer sits that bar out. */
  layerRests: 0.03,
  /** Per bar: a stray instrument from outside the style breaks in for a few notes. */
  rogue: 0.1,
  /** A rogue that breaks in sometimes plays a whole run instead of a few notes. */
  rogueRun: 0.3,
  /** Per bar: the tempo lurches by up to this much, then glides back. */
  tempo: 0.05,
  tempoBy: 0.12,
  /** Per bar: the bar comes up a sixteenth or two short (the time signature stumbles). */
  shortBar: 0.04,
  /** A reaction answers this often (high, never certain). */
  reaction: 0.94,
  /** A reaction waiting for the band to finish the last one gives up after this many bars. */
  reactionWait: 1,
} as const;

/** How a reaction changes each time it sounds, so spaced-out repeats never sound the same. */
export const VARIETY = {
  /** Scale steps the whole answer may shift by (0 = as written). */
  shifts: [0, 0, 2, 4, -3, 5, -2] as readonly number[],
  /** Chance it jumps an octave up or down. */
  octave: 0.2,
  /** Chance its rhythm is stretched or squeezed. */
  rhythm: 0.35,
  stretch: [0.5, 1.5, 2] as readonly number[],
  /** Chance a fixed reaction voice swaps for another of the reaction kit. */
  swap: 0.3,
  /** Loudness wobble, plus or minus. */
  vel: 0.15,
};

/**
 * Tension: every reaction adds some, and from any level it falls in a straight line back to nothing over `fade`
 * seconds. While it is up the reactions rise by that many scale steps, and whenever it has risen by more than `rise`
 * since the last reaction, the new one always sounds above that one (until its average pitch would pass `top`), so a
 * flurry climbs and then settles back to normal.
 */
export const TENSION = { add: 1, max: 7, fade: 3, rise: 0.2, top: 96 };

/** Stray instruments that may break into any style for a moment. */
export const ROGUES: readonly InstrumentId[] = [
  'duduk', 'hurdyGurdy', 'reed', 'dulcimer', 'boneFlute', 'wraith', 'lyre', 'musicBox', 'pizzicato',
  'ocarina', 'panpipe', 'fiddle', 'glass', 'celesta', 'horn', 'harp', 'marimba', 'bowl',
];

/**
 * Arrangement twists (twists.ts): each section may rework its style a little, and now and then a section turns
 * mid-way. The style's core never twists: its first melody layer (or first layer), its drums and any `key` layer.
 */
export const TWISTS = {
  /** Per section: chance of one twist, and of a second on top. */
  chance: 0.55,
  second: 0.25,
  /** Per bar inside a section: the arrangement turns (fresh twists over the style's core), marked by a small fill. */
  turn: 0.05,
  /** How often each twist is picked. */
  weights: { swap: 5, guest: 4, octave: 2, strip: 2, feel: 2, borrow: 2, haze: 2, shine: 1, lurch: 2, shift: 1 },
  /** Instruments a swapped layer may borrow, by role. */
  voices: {
    melody: ['duduk', 'reed', 'fiddle', 'ocarina', 'boneFlute', 'hurdyGurdy', 'horn', 'flute', 'panpipe', 'wraith'],
    counter: ['lyre', 'dulcimer', 'pizzicato', 'harp', 'celesta', 'musicBox', 'glass', 'cello'],
    arp: ['harp', 'lute', 'dulcimer', 'marimba', 'celesta', 'musicBox', 'lyre', 'glass'],
    ostinato: ['spiccato', 'pizzicato', 'lute', 'marimba', 'dulcimer'],
    pad: ['warmPad', 'darkPad', 'strings', 'choir', 'organ', 'monks', 'lowChoir'],
    bass: ['cello', 'pluckBass', 'bowedBass', 'tuba'],
    texture: ['bell', 'glass', 'bowl', 'musicBox', 'wraith', 'celesta'],
  } as Partial<Record<LayerRole, readonly InstrumentId[]>>,
  /** Modes a section may borrow from outside its style. */
  borrow: ['dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'harmonicMinor', 'phrygianDominant', 'melodicMinor'] as readonly ModeId[],
  /** Tempo feel of a lurching section, and key moves of a shifted one (semitones). */
  lurch: [0.78, 0.88, 1.1, 1.18] as readonly number[],
  shift: [1, -1, 2, -2, 3, -3] as readonly number[],
};
export type TwistId = keyof typeof TWISTS.weights;
