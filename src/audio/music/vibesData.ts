// Vibes as data: the shapes one moment's music can take (a drone, a lone voice, a dance, a climb and its arrival…) over any place's own band.
import type { SignalName } from './signals';
import type { LayerRole } from './styleTypes';
import type { ChordColor } from './theory';
import type { HarmonyFlavour } from './harmonyData';
import type { TimeFlavour } from './timeData';
import type { TextureId } from './orchestraData';
import type { TalkId } from './talk';
import type { Call } from './casting';

export interface Vibe {
  /** How often it is chosen, before the mood and the place have their say. */
  w: number;
  /** Weight each feeling adds (or takes away) at full strength. */
  mood?: Partial<Record<SignalName, number>>;
  /** Least and most sections it lasts. */
  parts: readonly [number, number];
  /** How full the band plays from its first bar to its last (0..1), and how hard that pulls on the place's own energy (0 = not at all). */
  curve?: readonly number[];
  pull?: number;
  /** Roles that sit out. */
  mute?: readonly LayerRole[];
  /** Roles that join this much earlier (negative) or later than the place would let them in. */
  early?: Partial<Record<LayerRole, number>>;
  /** Share of four-bar phrases the lead sings (1 when absent), and breaths added inside them. */
  voice?: number;
  space?: number;
  /** Chords: bars each lasts, colours leaned on, how they move, how wide the pads spread, extra pad voices, how often an inner voice moves in a held chord. */
  chordBars?: readonly number[];
  colors?: Partial<Record<ChordColor, number>>;
  harmony?: Partial<HarmonyFlavour>;
  spread?: number;
  voices?: number;
  inner?: number;
  time?: Partial<TimeFlavour>;
  /** Speed against the place's own. */
  tempo?: number;
  /** Added to the hall and echo, and brightness times this. */
  mix?: { hall?: number; echo?: number; tone?: number };
  textures?: readonly TextureId[];
  /** How the second voice talks with the lead (`talk.ts`; the default weights when absent). */
  talk?: Partial<Record<TalkId, number>>;
  /** Chance per moving part and drum of running in its own cycle against the bar (`rhythm.ts`). */
  weave?: number;
  /** Fills more (or less) often, only the main strokes of each drum pattern, drums at half speed (chance). */
  fills?: number;
  sparse?: boolean;
  half?: number;
  /** Every section is a high one (`lift`). */
  lift?: boolean;
  /** Holds back: sections close open or astray, and the last leans on the dominant until the next vibe lands. */
  suspense?: boolean;
  /** Lands: comes home in the same key, marked by a crash. */
  arrive?: boolean;
  /** What it likes to turn into (weights added). */
  next?: Partial<Record<VibeId, number>>;
  /** Players it sends for beyond the place's own band. */
  calls?: readonly Call[];
  /** Fits a fight (others never play in an urgent style). */
  urgent?: boolean;
  /** Only ever follows another vibe that names it. */
  led?: boolean;
}

export type VibeId = 'own' | 'drone' | 'alone' | 'hymn' | 'pulse' | 'talk' | 'gather' | 'peak' | 'after' | 'surge' | 'dance' | 'uneasy' | 'wide' | 'march' | 'bare' | 'lull';

export const VIBES: Readonly<Record<VibeId, Vibe>> = {
  /** The place just as it is written. */
  own: { w: 3, parts: [1, 2], urgent: true, next: { gather: 0.4 } },
  /** Hardly music: slow colours breathing over a held note. */
  drone: {
    w: 1.1, parts: [1, 2], curve: [0.05, 0.3, 0.15, 0.35, 0.05], pull: 0.9, mute: ['perc', 'bass', 'arp', 'ostinato', 'stab', 'counter'], early: { pad: -1, drone: -1, texture: -0.4 },
    voice: 0.3, space: 0.4, chordBars: [4, 2, 4], colors: { sus2: 3, add9: 3, power: 2, quartal: 2, ninth: 1.5 }, harmony: { pedal: 0.9, applied: 0.02, plane: 0.5, mediant: 0.12, sus: 0.1 }, spread: 0.7, inner: 0.6,
    time: { rubato: 0.05, mixed: 0, truncate: 0, accel: 1 }, tempo: 0.88, mix: { hall: 0.15, tone: 0.75 }, textures: ['full'], fills: 0,
    mood: { still: 1.6, night: 0.8, depth: 0.6, murk: 0.7, snow: 0.5, altitude: 0.4, repose: 2, weary: 0.6, speed: -1, revelry: -1, settlement: -0.6 }, next: { alone: 1, wide: 1, gather: 1 },
    calls: [
      { role: 'texture', family: ['bell', 'keys'], mood: ['holy', 'eerie'], lo: 60, hi: 84, level: 0.25, enter: 0, chance: 0.015, echo: 0.7, comes: 0.5 },
    ],
  },
  /** One voice in the open, in its own time. */
  alone: {
    w: 0.9, parts: [1, 1], curve: [0.15, 0.4, 0.35, 0.1], pull: 0.8, mute: ['perc', 'bass', 'arp', 'ostinato', 'stab', 'counter', 'texture'], early: { melody: -1, drone: -0.5 }, space: 0.25,
    chordBars: [2, 4], harmony: { pedal: 0.5, applied: 0.05 }, time: { rubato: 0.06, rit: 0.8, mixed: 0 }, tempo: 0.92, mix: { hall: 0.1, echo: 0.1 }, textures: ['full'], fills: 0,
    mood: { grief: 2, away: 0.8, still: 0.5, dusk: 0.5, hurt: 0.4, company: -0.8, revelry: -1 }, next: { talk: 1.5, hymn: 0.8, drone: 0.6 },
  },
  /** Full slow chords moving as one, every part its own line. */
  hymn: {
    w: 0.9, parts: [1, 1], curve: [0.35, 0.5, 0.65, 0.5], pull: 0.7, mute: ['perc', 'arp', 'ostinato', 'stab'], early: { pad: -0.6, bass: -0.4, counter: -0.4 }, chordBars: [1], colors: { triad: 4, seventh: 2, sixth: 1 },
    harmony: { applied: 0.4, inversion: 0.85, split: 0.7, sus: 0.6, written: 0.2 }, voices: 1, inner: 0.5, time: { rubato: 0.04, rit: 0.8, mixed: 0 }, tempo: 0.94, mix: { hall: 0.08 }, textures: ['full', 'chorale'], fills: 0, talk: { descant: 3, shadow: 3 },
    mood: { wonder: 1.2, repose: 1, home: 0.7, warmth: 0.5, grief: 0.8, ruin: 0.4, heart: 0.8, danger: -1 }, next: { gather: 0.6, after: 0.4 },
    calls: [
      { role: 'counter', family: ['voice', 'bowed', 'reed'], mood: ['holy', 'tender'], lo: 55, hi: 76, level: 0.35, enter: 0.35, echo: 0.3, comes: 0.5 },
    ],
  },
  /** Small patterns turning over each other, never quite together until they lock. */
  pulse: {
    w: 1, parts: [1, 2], curve: [0.35, 0.5, 0.55, 0.65, 0.6], pull: 0.7, mute: ['pad', 'stab'], early: { arp: -0.6, ostinato: -0.6, bass: -0.2, perc: -0.15 }, voice: 0.5, chordBars: [2, 4], colors: { add9: 2, sus2: 2, seventh: 1 },
    harmony: { applied: 0.05, mediant: 0.12, inversion: 0.6 }, weave: 0.85, sparse: true, tempo: 1.05, textures: ['full', 'build'], talk: { canon: 3, echo: 1 },
    mood: { speed: 1, voyage: 0.8, sneaking: 0.8, rain: 0.8, threat: 0.5, depth: 0.3 }, next: { gather: 0.8, march: 0.8 }, urgent: true,
    calls: [
      { role: 'arp', family: ['keys', 'plucked', 'hammered', 'wood'], mood: ['bright'], lo: 57, hi: 79, level: 0.32, enter: 0.3, rate: 2, shape: 'updown', echo: 0.4, comes: 0.6 },
    ],
  },
  /** Two voices passing one tune between them. */
  talk: {
    w: 1.1, parts: [1, 1], curve: [0.4, 0.5, 0.6, 0.5], pull: 0.6, mute: ['stab', 'ostinato'], early: { melody: -1, counter: -1, drone: -0.1, pad: -0.2 }, space: -0.2, talk: { trade: 4, canon: 3, echo: 2, stretto: 0.5 }, sparse: true, textures: ['full'],
    mood: { company: 1.4, settlement: 0.6, home: 0.5, warmth: 0.4, welcome: 0.6 }, next: { dance: 0.6, gather: 0.5 },
  },
  /** The long climb: voices pile in, chords refuse to come home. */
  gather: {
    w: 0.65, parts: [1, 3], curve: [0.1, 0.3, 0.5, 0.68, 0.88], pull: 0.9, early: { pad: -0.3, bass: -0.2 }, chordBars: [2, 1], colors: { seventh: 2, sus4: 1.5 }, harmony: { applied: 0.45, borrow: 0.2, pedal: 0.4, open: 0.9 }, suspense: true, inner: 0.3,
    weave: 0.4, fills: 1.3, talk: { canon: 2, stretto: 3, echo: 1 }, time: { rit: 0, accel: 1.08, mixed: 0.04 }, textures: ['build', 'full'],
    mood: { storm: 1, vista: 0.7, threat: 0.6, soaring: 0.8, wonder: 0.8, speed: 0.5, triumph: 0.5, foe: 0.8, repose: -1, still: -0.4 }, next: { peak: 14, wide: 0.6, drone: 0.4 },
    calls: [
      { role: 'pad', family: ['bowed', 'voice'], mood: ['eerie', 'epic'], lo: 55, hi: 76, level: 0.28, enter: 0.45, voices: 3, bright: 0.35, comes: 0.55 },
      { role: 'perc', family: ['skin'], mood: ['epic'], lo: 0, hi: 0, level: 0.3, enter: 0.55, on: 'down', chance: 0.85, comes: 0.5, big: 0.8 },
    ],
  },
  /** The arrival: everyone, wide open. */
  peak: {
    w: 0, led: true, parts: [1, 2], curve: [1, 0.95, 1, 0.85], pull: 0.95, early: { pad: -1, bass: -1, counter: -1, stab: -0.4, perc: -0.4, arp: -0.4 }, voices: 1, spread: 0.6, space: -0.3, chordBars: [1, 2], colors: { triad: 3, add9: 1.5, ninth: 1 },
    harmony: { mediant: 0.18, borrow: 0.2, inversion: 0.4 }, lift: true, arrive: true, fills: 1.5, half: 0.4, talk: { shadow: 3, descant: 2, canon: 1 }, mix: { tone: 1.25, hall: 0.05 }, textures: ['tutti', 'full'], time: { mixed: 0.03 }, next: { after: 6, own: 1, dance: 0.5 }, urgent: true,
    calls: [
      { role: 'pad', family: ['brass', 'voice'], mood: ['epic'], lo: 41, hi: 60, level: 0.36, enter: 0.6, voices: 3, bright: 0.5, comes: 0.55, big: 0.9 },
      { role: 'counter', family: ['brass', 'bowed', 'reed', 'wind', 'voice'], mood: ['epic', 'bright'], lo: 57, hi: 79, level: 0.36, enter: 0.5, echo: 0.3, comes: 0.55 },
      { role: 'perc', family: ['metal'], mood: ['epic', 'bright'], lo: 0, hi: 0, level: 0.24, enter: 0.6, on: 'down', chance: 0.6, comes: 0.5, big: 0.9 },
    ],
  },
  /** What is left ringing. */
  after: {
    w: 0, led: true, parts: [1, 1], curve: [0.45, 0.3, 0.2, 0.05], pull: 0.9, mute: ['perc', 'ostinato', 'stab'], early: { pad: -1, texture: -0.5 }, space: 0.3, chordBars: [2, 4], colors: { add9: 2, sixth: 2, sus2: 1 }, harmony: { pedal: 0.5, sus: 0.6, applied: 0.05 },
    spread: 0.6, inner: 0.4, time: { rubato: 0.04, rit: 0.9 }, tempo: 0.9, mix: { hall: 0.12, tone: 0.85 }, textures: ['full', 'thin'], fills: 0, talk: { echo: 4, descant: 1 }, next: { drone: 1.5, alone: 1, own: 1 },
  },
  /** One wave: up out of nothing and back inside a single section. */
  surge: {
    w: 0.9, parts: [1, 1], curve: [0.05, 0.35, 0.7, 1, 0.5, 0.1], pull: 0.9, early: { pad: -0.5, bass: -0.2 }, chordBars: [1, 2], harmony: { applied: 0.3, mediant: 0.12 }, fills: 1.2, inner: 0.3, textures: ['full'], time: { accel: 1.05, rit: 0.9 },
    mood: { wind: 0.7, storm: 0.8, soaring: 1, water: 0.6, vista: 0.6, wonder: 0.6, dusk: 0.3 }, next: { after: 1.5 },
  },
  /** Feet start moving. */
  dance: {
    w: 0.5, parts: [1, 2], curve: [0.5, 0.65, 0.75, 0.7], pull: 0.7, early: { perc: -0.35, arp: -0.3, bass: -0.3, counter: -0.2 }, mute: ['drone'], chordBars: [1, 2], colors: { triad: 4, seventh: 1 }, harmony: { applied: 0.3, pedal: 0.05, borrow: 0.05 }, weave: 0.3, fills: 1.3,
    time: { hemiola: 0.6, mixed: 0.15, metric: 0.5, rubato: 0 }, tempo: 1.08, mix: { hall: -0.1, tone: 1.15 }, textures: ['full', 'rhythmic'], talk: { trade: 2, shadow: 2, canon: 1 },
    mood: { revelry: 3, settlement: 1.2, company: 1, triumph: 1.2, welcome: 1, bloom: 0.6, warmth: 0.4, grief: -2, dread: -1, danger: -0.6, night: -0.2 }, next: { talk: 0.5, gather: 0.5 },
    calls: [
      { role: 'perc', family: ['wood', 'metal'], mood: ['festive', 'folk'], lo: 0, hi: 0, level: 0.28, enter: 0.4, on: 'hands', comes: 0.7 },
      { role: 'perc', family: ['wood', 'skin'], mood: ['festive', 'warm'], lo: 0, hi: 0, level: 0.32, enter: 0.55, on: 'beats', chance: 0.9, comes: 0.4 },
    ],
  },
  /** Something is wrong: chords slide where they should not and stop short. */
  uneasy: {
    w: 0.35, parts: [1, 2], curve: [0.3, 0.45, 0.35, 0.55], pull: 0.7, mute: ['arp', 'stab'], early: { drone: -1, pad: -0.4, texture: -0.5, perc: -0.1 }, voice: 0.5, space: 0.3, chordBars: [2, 1], colors: { seventh: 2, sus4: 1, quartal: 2 }, harmony: { borrow: 0.4, plane: 0.45, mediant: 0.2, applied: 0.1 }, sparse: true,
    weave: 0.4, inner: 0.5, time: { truncate: 0.3, mixed: 0.25, rit: 0.2 }, tempo: 0.95, mix: { tone: 0.6, echo: 0.15 }, textures: ['full', 'thin'], fills: 0.5, talk: { echo: 2, canon: 1, stretto: 1 },
    mood: { threat: 2, dread: 1.6, unwelcome: 1.6, hurt: 1.2, sneaking: 1, murk: 0.5, grief: 0.4, home: -1, triumph: -1, revelry: -1 }, next: { bare: 0.4, gather: 0.7 },
    calls: [
      { role: 'texture', mood: ['eerie', 'cold'], lo: 60, hi: 79, level: 0.28, enter: 0.1, chance: 0.02, echo: 0.6, comes: 0.6 },
    ],
  },
  /** Far horizons: high slow lines over chords that open outward. */
  wide: {
    w: 0.8, parts: [1, 2], curve: [0.35, 0.55, 0.5, 0.65], pull: 0.7, mute: ['perc', 'ostinato', 'stab'], early: { pad: -0.7, melody: -0.4, bass: -0.2 }, chordBars: [2, 4], colors: { add9: 3, ninth: 2, sus2: 1.5, quartal: 1 }, harmony: { mediant: 0.3, plane: 0.2, pedal: 0.35, applied: 0.08 },
    spread: 0.95, voices: 1, inner: 0.4, time: { rubato: 0.03, extend: 0.3 }, tempo: 0.95, mix: { hall: 0.12, tone: 1.2 }, textures: ['full', 'chorale'], fills: 0.3, talk: { canon: 2, descant: 2 },
    mood: { vista: 1.5, wonder: 1.2, soaring: 1, plains: 0.8, aurora: 0.7, altitude: 0.6, bloom: 0.5, heart: 0.8, depth: -0.8, danger: -1 }, next: { gather: 0.8, hymn: 0.5 },
    calls: [
      { role: 'counter', family: ['brass', 'voice', 'wind'], mood: ['epic', 'tender'], lo: 55, hi: 76, level: 0.33, enter: 0.4, echo: 0.5, comes: 0.45 },
    ],
  },
  /** On your way: a steady tread that will not be hurried. */
  march: {
    w: 0.7, parts: [1, 2], curve: [0.5, 0.6, 0.7, 0.75], pull: 0.7, early: { perc: -0.3, bass: -0.4, ostinato: -0.2 }, chordBars: [1, 2], harmony: { pedal: 0.3, applied: 0.2 }, fills: 1, half: 0.25, weave: 0.2, time: { rubato: 0, mixed: 0.12 }, tempo: 1.03, textures: ['full', 'build'],
    mood: { speed: 1.4, voyage: 0.6, storm: 0.6, winter: 0.5, threat: 0.3, away: 0.4, still: -1, repose: -2 }, next: { gather: 1 }, urgent: true,
    calls: [
      { role: 'perc', family: ['skin'], mood: ['epic'], lo: 0, hi: 0, level: 0.3, enter: 0.5, on: 'beats', chance: 0.9, comes: 0.5 },
    ],
  },
  /** Drums and one low voice, nothing else. */
  bare: {
    w: 0.35, parts: [1, 1], curve: [0.55, 0.7, 0.8, 0.9], pull: 0.6, mute: ['pad', 'arp', 'counter', 'stab', 'texture', 'melody'], early: { perc: -0.5, bass: -0.5, ostinato: -0.2 }, chordBars: [2, 1], harmony: { pedal: 0.6 }, weave: 0.6, fills: 1.6, textures: ['full'],
    mood: { combat: 0.6, threat: 0.6, hurt: 0.7, foe: 0.4, repose: -1, home: -0.6 }, next: { gather: 0.8, peak: 1.5 }, urgent: true,
  },
  /** Close and gentle, rocking. */
  lull: {
    w: 0.5, parts: [1, 2], curve: [0.3, 0.4, 0.35, 0.25], pull: 0.8, mute: ['perc', 'stab', 'ostinato'], early: { arp: -0.6, melody: -0.4, pad: -0.4 }, voice: 0.7, chordBars: [2, 1], colors: { sixth: 2, triad: 2, add9: 1.5 }, harmony: { applied: 0.2, inversion: 0.7, pedal: 0.3 }, inner: 0.3, time: { rubato: 0.03, mixed: 0 }, tempo: 0.86,
    mix: { hall: -0.05, tone: 0.8 }, textures: ['full', 'thin'], fills: 0, talk: { shadow: 3, echo: 2 },
    mood: { home: 1.8, repose: 2, warmth: 1.2, night: 0.4, weary: 0.6, welcome: 0.4, danger: -1, speed: -0.6, revelry: -0.6 }, next: { drone: 0.8, hymn: 0.4 },
    calls: [
      { role: 'arp', family: ['keys', 'plucked'], mood: ['tender', 'warm'], lo: 60, hi: 84, level: 0.3, enter: 0.15, rate: 4, shape: 'random', chance: 0.6, echo: 0.4, comes: 0.55 },
    ],
  },
};

export const VIBE = {
  /** A vibe heard lately is this much less likely, for this many vibes. */
  again: 0.12,
  recall: 4,
  /** Share of the silences and rests a place is written with that still fall. */
  rest: 0.6,
  /** At a phrase end the vibe gives way early once it suits the moment this much less than the best one would. */
  outgrown: 0.22,
  /** Seconds one section of a vibe may last. */
  longest: 42,
  /** Seconds a rest or a silence may last. */
  silence: 26,
  /** Seconds a held sound lasts before it swells again, a little changed. */
  breath: 7,
  /** Loudness of the whole band with its fullness: quiet at 0, about a fight at 1 (as strongly as the vibe pulls). */
  hush: 0.52,
  /** A fight never sinks below this. */
  fight: 0.96,
  swell: 1.02,
  /** Brightness the same way. */
  dim: 0.65,
  shine: 1.2,
  /** Where a climb that ends in an arrival sends a cymbal up before it. */
  crash: 0.3,
};
