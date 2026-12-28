/**
 * The composer writes sections: a key, a tempo, a meter, a chord progression, a melody motif
 * and drum patterns, all drawn from a style's data with fresh randomness each time. Pure logic.
 */
import type { MeterId, StyleDef, StyleId } from './styles';
import { METERS } from './styles';
import type { Meter } from './styles';
import type { Chord, ModeId } from './theory';
import { MODES, MusicRng, chordDegrees, euclid } from './theory';
import type { MoodSignals } from './signals';
import { harmonyMood, progression } from './harmony';
import { FAMILY, KEY_MOVES, LIFT_MOVES } from './harmonyData';
import { callIn, momentMoods } from './casting';
import { twist } from './twists';
import { Songbook, pickForm, writeMotif } from './melody';
import type { MelodyForm } from './melodyData';
import type { CadenceKind } from './harmonyData';
import { orchestrate } from './orchestra';
import type { TextureId } from './orchestraData';
import type { InstrumentId } from './instruments';
import { nextMeter, sectionTempo, timeFlavour, timePlan } from './time';
import { GROOVES, grooveOn } from './grooves';
import type { VibeNow } from './vibes';
import { VIBE } from './vibesData';
import { planRhythm } from './rhythm';
import type { Rhythm } from './rhythm';
import { pickTalk } from './talk';
import type { Talk } from './talk';

export type SectionKind = 'intro' | 'main' | 'lift' | 'break' | 'rest';

export interface MotifNote {
  /** Step within the two-bar phrase. */
  step: number;
  len: number;
  /** Scale degree relative to the tonic. */
  deg: number;
}

export interface Section {
  style: StyleId;
  def: StyleDef;
  /** The band before any twist: a mid-section turn starts over from it. */
  core: StyleDef;
  kind: SectionKind;
  /** Tonic as a pitch class 0..11. */
  key: number;
  modeId: ModeId;
  mode: readonly number[];
  tempo: number;
  meterId: MeterId;
  meter: Meter;
  /** The section's own bar length in steps: the motif's half (bars in another meter keep its grid). */
  span: number;
  /** Bars in another meter (`time.ts`): stretched or pressed cadences, hemiolas, mixed meters. */
  meterAt: (MeterId | null)[];
  /** Tempo share at each bar's start, one past the end: rubato, ritardando, accelerando. */
  tempoAt: number[];
  /** The tempo jumped here by metric modulation: snap to it, don't glide. */
  pivot: boolean;
  /** Drum patterns for the bars in another meter. */
  drumsFor: Partial<Record<MeterId, Map<number, number[]>>>;
  bars: number;
  /** Chord for each bar. */
  chordAt: Chord[];
  /** True on bars where a new chord starts. */
  chordStarts: boolean[];
  /** A chord that takes over halfway through the bar (`harmony.ts`). */
  halfAt: (Chord | null)[];
  /** A degree the bass holds under the chords in these bars. */
  pedalAt: (number | null)[];
  /** Two-bar melody phrase. */
  motif: MotifNote[];
  /** How the melody builds each four bars from it (`melodyData.ts` FORMS). */
  form: MelodyForm;
  /** Who plays and who leads this section (`orchestraData.ts` TEXTURES). */
  texture: TextureId;
  /** A second instrument doubling the melody an octave up. */
  double: InstrumentId | null;
  /** The cadence each harmonic phrase closes on, on its last bar. */
  ends: (CadenceKind | null)[];
  /** Drum hits per layer index: a loudness per step, 0 = none (ghost notes are soft). */
  drums: Map<number, number[]>;
  /** A rest with no music at all, only the world's own sounds. */
  silent: boolean;
  /** Arrangement twists on this section (`twists.ts`), for status. */
  twists?: readonly string[];
  /** The vibe it belongs to (`vibes.ts`), how its voices talk (`talk.ts`), and its fills, figures and cross-rhythms (`rhythm.ts`). */
  vibe?: VibeNow;
  talk?: Talk;
  rhythm?: Rhythm;
}

/** A place's own tune in this world: made from its own rhythms and shapes and the world's seed, so friends hear the same one there and no two places share it. */
export function placeTheme(seed: number, style: StyleId, def: StyleDef): { deg: number; len: number }[] {
  let h = (seed ^ 0x5eed) >>> 0;
  for (let i = 0; i < style.length; i++) h = Math.imul(h ^ style.charCodeAt(i), 16777619) >>> 0;
  return writeMotif(new MusicRng(h), def, METERS.four, null, { tension: 0, wonder: 0.3 }).map((n) => ({ deg: n.deg, len: n.len }));
}

function buildDrums(r: MusicRng, def: StyleDef, meter: Meter, meterId: MeterId): Map<number, number[]> {
  const out = new Map<number, number[]>();
  def.layers.forEach((l, i) => {
    if (l.role !== 'perc') return;
    const n = meter.steps;
    let map = new Array<number>(n).fill(0);
    const strong = (s: number): number => (meter.accents.includes(s) ? 1 : 0.75);
    const on = l.on ?? 'euclid';
    switch (on) {
      case 'beats':
        for (const b of meter.beats) map[b] = strong(b);
        break;
      case 'down':
        map[0] = 1;
        break;
      case 'accents':
        for (const b of meter.accents) map[b] = 1;
        break;
      case 'offbeats':
        for (const b of meter.beats) map[(b + 2) % n] = 0.75;
        break;
      case 'low':
      case 'hands':
        map = grooveOn(r.pick(GROOVES[meterId][on]), n);
        break;
      default: {
        const k = Math.max(1, Math.round((l.hits ?? 4) * (n / 16)));
        const rot = r.chance(0.5) ? 0 : r.int(n / 2) * 2;
        const e = euclid(k, n, rot);
        for (let s = 0; s < n; s++) map[s] = e[s] === true ? strong(s) : 0;
      }
    }
    // Ghost notes: soft touches on empty eighths, as a hand drummer fills the space between the hits.
    if (l.ghost) for (let s = 0; s < n; s += 2) if (map[s] === 0 && r.chance(l.ghost)) map[s] = 0.3;
    out.set(i, map);
  });
  return out;
}

const FIFTHS = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];

function fifthsDistance(a: number, b: number): number {
  const ia = FIFTHS.indexOf(((a % 12) + 12) % 12);
  const ib = FIFTHS.indexOf(((b % 12) + 12) % 12);
  const d = Math.abs(ia - ib);
  return Math.min(d, 12 - d);
}

export interface ComposeOpts {
  style: StyleId;
  def: StyleDef;
  kind: SectionKind;
  /** Previous section, for key and tempo continuity. */
  prev: Section | null;
  theme: { deg: number; len: number }[];
  /** Force the meter (previews). */
  meter?: MeterId;
  /** The mood when it is written: tension and wonder colour its harmony and key moves. */
  mood?: MoodSignals;
  /** Themes this style has played, any of which may come back. */
  songbook?: Songbook;
  /** How high the long arc stands (-1..1): high points may double the melody. */
  arc?: number;
  /** The vibe it is written for (`def` already bent to it). */
  vibe?: VibeNow;
}

export function compose(r: MusicRng, o: ComposeOpts): Section {
  const { prev, vibe } = o;
  const def = callIn(r, o.def, vibe?.def.calls, o.mood);
  const moment = momentMoods(o.mood);
  const sameStyle = prev !== null && prev.style === o.style;
  const hm = harmonyMood(o.mood);
  // Key: within a style drift gently (stay, a fifth, or a lift); across styles land close by.
  let key: number;
  let modeId: ModeId;
  if (sameStyle && prev && (vibe?.landing || (vibe?.def.suspense && vibe.part > 0))) {
    // A long climb keeps its key, and lands in it: that is what makes it an arrival.
    ({ key, modeId } = prev);
  } else if (sameStyle && prev) {
    const moves = o.kind === 'lift' ? LIFT_MOVES : KEY_MOVES;
    const move = r.weighted(moves, (m) => m.w + (m.tension ?? 0) * hm.tension + (m.wonder ?? 0) * hm.wonder).by;
    key = (((prev.key + move) % 12) + 12) % 12;
    modeId = r.chance(0.7) && def.modes.includes(prev.modeId) ? prev.modeId : r.pick(def.modes);
    // Up a minor third into a major mode (or down one into minor) keeps the very same notes: the relative key.
    const flip = (fam: string): boolean => fam === 'major' || fam === 'lydian' || fam === 'mixolydian';
    const rel = def.modes.find((m) => flip(FAMILY[m]) !== flip(FAMILY[prev.modeId]));
    if (move === 0 && rel && r.chance(0.12)) {
      key = (((prev.key + (flip(FAMILY[rel]) ? 3 : -3)) % 12) + 12) % 12;
      modeId = rel;
    }
  } else {
    const roots = def.roots.map((m) => ((m % 12) + 12) % 12);
    key = prev ? r.weighted(roots, (k) => 4 - fifthsDistance(k, prev.key) + 0.5) : r.pick(roots);
    modeId = r.pick(def.modes);
  }
  const mode = MODES[modeId];
  const tf = timeFlavour(def, hm);
  const was = sameStyle ? prev : null;
  const meterId = o.meter ?? nextMeter(r, def, was, tf);
  const meter = METERS[meterId];
  const { tempo, pivot } = sectionTempo(r, def, was, o.kind, meterId, hm, tf);
  const silent = o.kind === 'rest' && r.chance(def.silence);
  const written = o.kind === 'intro' ? (tempo < 72 || meter.steps > 16 ? 2 : 4) : o.kind === 'rest' ? r.pick(silent ? [8, 12, 16] : [4, 6, 8]) : vibe?.def.suspense || vibe?.def.arrive ? Math.min(...def.sectionBars) : r.pick(def.sectionBars);
  // Slow music in long bars would sit in one place for minutes: a vibe has its say in a fair time and moves on.
  let bars = written;
  const longest = vibe ? VIBE.longest : o.kind === 'rest' ? VIBE.silence : Infinity;
  while (bars > 4 && (bars * meter.steps * 15) / tempo > longest) bars = Math.max(4, bars - 4);
  // Mid-story, sections stop short of home: a question, or a turn aside at the door.
  const waits = vibe !== undefined && (vibe.def.suspense === true || vibe.part < vibe.parts - 1);
  const h = progression(r, def, modeId, bars, o.kind, hm, waits ? { end: vibe.def.suspense || r.chance(0.6) ? (r.chance(0.25) && vibe.part < vibe.parts - 1 ? 'deceptive' : 'open') : 'closed', hold: vibe.def.suspense === true && vibe.part === vibe.parts - 1 } : undefined);
  const time = o.meter ? { meterAt: new Array<MeterId | null>(bars).fill(null), tempoAt: new Array<number>(bars + 1).fill(1) } : timePlan(r, meterId, bars, o.kind, h.ends, hm, tf);
  const drumsFor: Partial<Record<MeterId, Map<number, number[]>>> = {};
  for (const id of time.meterAt) if (id && !drumsFor[id]) drumsFor[id] = buildDrums(r, def, METERS[id], id);
  const useTheme = def.melody.theme && r.chance(o.kind === 'lift' ? 0.7 : 0.35);
  const recalled = o.songbook?.recall(r, o.style, o.kind, meter) ?? null;
  const motif = recalled ?? writeMotif(r, def, meter, useTheme ? o.theme : null, hm);
  if (!recalled && !useTheme) o.songbook?.keep(o.style, motif);
  const drums = buildDrums(r, def, meter, meterId);
  return twist(r, { style: o.style, def, core: def, kind: o.kind, key, modeId, mode, tempo, pivot, meterId, meter, span: meter.steps, meterAt: time.meterAt, tempoAt: time.tempoAt, drumsFor, bars, chordAt: h.chordAt, chordStarts: h.starts, halfAt: h.halfAt, pedalAt: h.pedalAt, motif, form: pickForm(r), ends: h.ends, ...orchestrate(r, def, o.kind, hm, o.arc ?? 0, vibe?.def.textures, moment), drums, silent, vibe, talk: pickTalk(r, vibe?.def.talk, meter.steps, meter.beats), rhythm: planRhythm(r, { def, meter, bars, drums }, vibe?.def) }, false, moment);
}

/** Next section kind inside the same style. */
export function nextKind(r: MusicRng, def: StyleDef, prev: SectionKind, count: number): SectionKind {
  if (prev === 'rest') return r.chance(0.5) ? 'intro' : 'main';
  if (count >= 2 && r.chance(def.rest)) return 'rest';
  if (prev === 'break') return 'lift';
  return r.weighted<SectionKind>(['main', 'lift', 'break'], (k) => (k === 'main' ? 3 : k === 'lift' ? 1.2 : 1));
}

/** Scale degrees of a chord, wrapped to 0..6. */
export function chordDegreeSet(c: Chord): number[] {
  return chordDegrees(c).map((d) => ((d % 7) + 7) % 7);
}
