// Writes a section's chords from harmonyData: phrases that open and close on cadences, bodies walked or written, then colour (applied, borrowed, mediant, inversion, suspension, half-bar change, pedal).
import type { MoodSignals } from './signals';
import type { StyleDef } from './styleTypes';
import type { Chord, ChordColor } from './theory';
import { MODES, MusicRng, degreeToSemis, localScale } from './theory';
import { BORROWS, CADENCES, FAMILY, FLAVOUR, MEDIANTS, MOOD_BEND, MOVES } from './harmonyData';
import type { CadenceKind, ChordTok, Family, HarmonyFlavour } from './harmonyData';
import type { ModeId } from './theory';

export interface HarmonyMood {
  tension: number;
  wonder: number;
}

/** What the world is doing, as the two things harmony answers to. */
export function harmonyMood(s?: MoodSignals): HarmonyMood {
  if (!s) return { tension: 0, wonder: 0 };
  const clamp = (v: number): number => Math.max(0, Math.min(1, v));
  return { tension: clamp(Math.max(s.danger, s.combat, s.threat * 0.8, s.dread * 0.7)), wonder: clamp(Math.max(s.wonder, s.vista * 0.6, s.aurora * 0.7, s.triumph * 0.6)) };
}

export interface Harmony {
  /** The chord sounding from each bar's start. */
  chordAt: Chord[];
  starts: boolean[];
  /** A second chord from the middle of the bar (an applied dominant, a resolving suspension, a cadential 6/4 moving to V). */
  halfAt: (Chord | null)[];
  /** A degree the bass holds through these bars while the chords move above it. */
  pedalAt: (number | null)[];
  /** The cadence a phrase closes on, on its last bar (time.ts stretches or presses these bars). */
  ends: (CadenceKind | null)[];
}

interface Slot {
  tok: ChordTok;
  bars: number;
  half?: ChordTok;
  first?: boolean;
  cad?: boolean;
  final?: boolean;
}

const wrap = (d: number): number => ((d % 7) + 7) % 7;
const stepDist = (a: number, b: number): number => Math.min(wrap(a - b), wrap(b - a));

function flavour(def: StyleDef, m: HarmonyMood): HarmonyFlavour {
  const f: HarmonyFlavour = { ...FLAVOUR, ...def.harmony };
  for (const k of ['applied', 'borrow', 'pedal', 'mediant', 'sus'] as const) f[k] = Math.min(0.9, f[k] + MOOD_BEND.tension[k] * m.tension + MOOD_BEND.wonder[k] * m.wonder);
  return f;
}

function pickColor(r: MusicRng, colors: Partial<Record<ChordColor, number>>): ChordColor {
  const keys = Object.keys(colors) as ChordColor[];
  return keys.length === 0 ? 'triad' : r.weighted(keys, (k) => colors[k] ?? 0);
}

/** Size of the fifth (in semitones) of the triad on a token, in the scale it sounds in. */
function fifthOf(home: readonly number[], t: ChordTok): number {
  const sc = t.b ? MODES[t.b] : home;
  return ((((degreeToSemis(sc, t.d + 4) - degreeToSemis(sc, t.d)) % 12) + 12) % 12);
}

const bassOf = (t: ChordTok): number => t.d + (t.inv === 1 ? 2 : t.inv === 2 ? 4 : 0);

function walk(r: MusicRng, fam: Family, from: number, avoid: number): number {
  const opts = MOVES[fam][wrap(from)] ?? [[0, 1] as const];
  const pick = (): number => r.weighted(opts, (o) => o[1])[0];
  const d = pick();
  return d === wrap(from) || d === avoid ? pick() : d;
}

/** One phrase: a body of chords then a cadence of `kind`. */
function phrase(r: MusicRng, def: StyleDef, fam: Family, f: HarmonyFlavour, len: number, per: number, kind: CadenceKind, first: number, written: readonly number[] | null, wi: { i: number }): Slot[] {
  const pool = CADENCES[fam].filter((c) => c.kind === kind);
  const cad = r.weighted(pool.length ? pool : CADENCES[fam], (c) => c.w);
  const cl = per >= 4 ? 2 : 1;
  let toks = cad.chords.slice();
  while (toks.length > 1 && toks.length * cl > len - 1) toks = toks.slice(1);
  const tail: Slot[] = toks.map((t) => ({ tok: { ...t }, bars: cl, cad: true }));
  // Harmony speeds up into the cadence: two chords share the bar before the last.
  if (per <= 1 && tail.length >= 3 && r.chance(f.split)) {
    const a = tail.shift();
    const b = tail[0];
    if (a && b) {
      b.half = b.tok;
      b.tok = a.tok;
    }
  }
  const last = tail[tail.length - 1];
  if (last) last.final = true;
  const tailBars = tail.reduce((n, s) => n + s.bars, 0);
  const body: Slot[] = [];
  let filled = 0;
  let prev = first;
  let slide = r.chance(0.5) ? 1 : -1;
  const color = (): ChordColor => pickColor(r, def.colors);
  while (filled < len - tailBars) {
    const bars = Math.min(per, len - tailBars - filled);
    const isFirst = body.length === 0;
    let d: number;
    if (isFirst) d = first;
    else if (written && written.length > 0) d = written[wi.i++ % written.length] ?? 0;
    else if (r.chance(f.plane)) d = wrap(prev + (slide = r.chance(0.8) ? slide : -slide));
    else d = walk(r, fam, prev, filled + bars >= len - tailBars ? (toks[0]?.d ?? -1) : -1);
    body.push({ tok: { d, c: color() }, bars, first: isFirst });
    prev = d;
    filled += bars;
  }
  for (const s of tail) {
    if (s.tok.c) continue;
    s.tok.c = s.final && s.tok.d === 0 ? r.pick<ChordColor>(['triad', 'triad', 'add9', 'sus2']) : wrap(s.tok.d) === 4 && r.chance(0.35) ? 'seventh' : 'triad';
  }
  return [...body, ...tail];
}

/** The chord a dominant (or leading-tone seventh) of `target` makes. */
function appliedTo(r: MusicRng, target: number, m: HarmonyMood): ChordTok {
  const t = wrap(target);
  return r.chance(MOOD_BEND.diminished + m.tension * 0.3) ? { d: t + 6, of: t, c: 'seventh' } : { d: t + 4, of: t, c: r.chance(0.55) ? 'seventh' : 'triad' };
}

function colour(r: MusicRng, slots: Slot[], fam: Family, home: readonly number[], f: HarmonyFlavour, m: HarmonyMood, sectionEnd: boolean): void {
  // Borrowed twins and chromatic mediants.
  slots.forEach((s, k) => {
    if (k === 0 || s.tok.b || s.tok.of !== undefined) return;
    if (!s.cad && !s.first && r.chance(f.mediant)) {
      s.tok = { ...r.pick(MEDIANTS[fam]), c: s.tok.c ?? 'triad' };
      return;
    }
    const opts = BORROWS[fam].filter((b) => b.d === wrap(s.tok.d));
    if (opts.length && r.chance(f.borrow)) s.tok = { ...s.tok, b: r.weighted(opts, (b) => b.w * (1 + b.dark * m.tension * 2 + b.bright * m.wonder * 2)).from };
  });
  const lastSlot = slots[slots.length - 1];
  if (sectionEnd && lastSlot && wrap(lastSlot.tok.d) === 0 && !lastSlot.tok.b && (fam === 'minor' || fam === 'dorian' || fam === 'phrygian') && r.chance(MOOD_BEND.picardy + m.wonder * 0.3)) {
    lastSlot.tok = { ...lastSlot.tok, b: 'ionian', c: 'triad' };
  }
  // Applied dominants lean into the chord after them.
  for (let k = 1; k < slots.length; k++) {
    const s = slots[k];
    const p = slots[k - 1];
    if (!s || !p || wrap(s.tok.d) === 0 || s.tok.of !== undefined || p.tok.of !== undefined || fifthOf(home, s.tok) !== 7 || !r.chance(f.applied)) continue;
    const app = appliedTo(r, s.tok.d, m);
    if (p.bars >= 2) {
      p.bars -= 1;
      slots.splice(k, 0, { tok: app, bars: 1, cad: s.cad === true });
      k++;
    } else if (!p.half && r.chance(f.split + 0.3)) p.half = app;
    else if (!p.first && !p.final) p.tok = app;
  }
  // Inversions so the bass walks by step.
  slots.forEach((s, k) => {
    const p = slots[k - 1];
    if (!p || s.final || s.tok.inv !== undefined || !r.chance(f.inversion)) return;
    const pb = bassOf(p.half ?? p.tok);
    if (stepDist(s.tok.d + 2, pb) <= 1 && stepDist(s.tok.d, pb) > 1) s.tok = { ...s.tok, inv: 1 };
  });
  // A cadential 6/4 before the dominant (major and minor), and suspensions on cadence chords.
  for (const s of slots) {
    if (!s.cad || s.half || s.bars !== 1) continue;
    const tonal = fam === 'major' || fam === 'minor';
    if (tonal && !s.final && wrap(s.tok.d) === 4 && r.chance(0.25)) {
      s.half = s.tok;
      s.tok = { d: 0, inv: 2, c: 'triad' };
    } else if (s.final && s.tok.c !== 'sus4' && s.tok.c !== 'sus2' && r.chance(f.sus)) {
      s.half = { ...s.tok, c: s.tok.c === 'seventh' ? 'seventh' : 'triad' };
      s.tok = { ...s.tok, c: 'sus4' };
    }
  }
}

const OPEN_COLOURS: readonly ChordColor[] = ['power', 'sus2', 'sus4', 'add9', 'ninth'];

/** A chord from a token. Open colours (power, sus, add9) only stand on a true fifth, and only plain chords are inverted. */
function toChord(t: ChordTok, bars: number, home: readonly number[]): Chord {
  const c: Chord = { degree: wrap(t.d), color: t.c ?? 'triad', bars };
  if (t.of !== undefined) c.of = t.of;
  if (t.b) c.borrow = t.b;
  const sc = localScale(home, c);
  const above = (k: number): number => (((degreeToSemis(sc, c.degree + k) - degreeToSemis(sc, c.degree)) % 12) + 12) % 12;
  const pure = above(4) === 7 && (c.color !== 'sus4' || above(3) === 5) && (c.color === 'sus4' || c.color === 'power' || above(1) === 2);
  if (!pure && OPEN_COLOURS.includes(c.color)) c.color = 'triad';
  // Stacked fourths and an added sixth need theirs true as well.
  if (c.color === 'quartal' && (above(3) !== 5 || above(6) !== 10)) c.color = 'sus2';
  if (c.color === 'sixth' && (above(4) !== 7 || above(5) !== 9)) c.color = 'triad';
  if ((c.of !== undefined || c.borrow) && c.color !== 'seventh') c.color = 'triad';
  if (t.inv && (t.inv === 2 || c.color === 'triad' || c.color === 'seventh')) c.inv = t.inv;
  return c;
}

export type SectionShape = 'intro' | 'main' | 'lift' | 'break' | 'rest';

/** What a longer story over several sections asks of this one (`vibes.ts`): how it ends, and leaning on the dominant to the last. */
export interface HarmonyPlan {
  end?: CadenceKind;
  hold?: boolean;
}

/** All of a section's harmony. */
export function progression(r: MusicRng, def: StyleDef, modeId: ModeId, bars: number, kind: SectionShape, mood: HarmonyMood, story?: HarmonyPlan): Harmony {
  const fam = FAMILY[modeId];
  const home = MODES[modeId];
  const f = flavour(def, mood);
  const per = r.pick(def.chordBars);
  const phraseBars = Math.min(bars, per <= 1 ? 4 : per === 2 ? 8 : 16);
  const written = r.chance(f.written) ? r.pick(def.progressions) : null;
  const wi = { i: 1 };
  const slots: Slot[] = [];
  const ends = new Array<CadenceKind | null>(bars).fill(null);
  for (let p = 0, start = 0; start < bars; p++, start += phraseBars) {
    const len = Math.min(phraseBars, bars - start);
    const lastPhrase = start + len >= bars;
    const endsOpen = kind === 'intro' || kind === 'break' ? r.chance(0.6) : false;
    const cadKind: CadenceKind = lastPhrase ? (story?.end ?? (endsOpen ? 'open' : 'closed')) : p % 2 === 0 ? (r.chance(f.open) ? 'open' : 'closed') : r.chance(0.18) ? 'deceptive' : 'closed';
    const lastD = slots[slots.length - 1]?.tok.d ?? 0;
    const first = p === 0 ? (written?.[0] ?? 0) : r.chance(0.5) ? 0 : walk(r, fam, lastD, -1);
    slots.push(...phrase(r, def, fam, f, len, per, cadKind, first, written, wi));
    ends[start + len - 1] = cadKind;
  }
  colour(r, slots, fam, home, f, mood, kind !== 'intro' && kind !== 'break');
  const out: Harmony = { chordAt: [], starts: [], halfAt: [], pedalAt: [], ends };
  for (const s of slots) {
    const chord = toChord(s.tok, s.bars - (s.half ? 0.5 : 0), home);
    const half = s.half ? toChord(s.half, 0.5, home) : null;
    for (let b = 0; b < s.bars && out.chordAt.length < bars; b++) {
      out.chordAt.push(chord);
      out.starts.push(b === 0);
      out.halfAt.push(b === s.bars - 1 ? half : null);
      out.pedalAt.push(null);
    }
  }
  // Pedals: the tonic under an opening phrase, or the dominant held under the last phrase's build when tense.
  if (bars >= 4 && (kind === 'intro' || r.chance(f.pedal))) {
    const dominant = bars > phraseBars && mood.tension > 0.4 && r.chance(0.5);
    const from = dominant ? bars - phraseBars : 0;
    const to = dominant ? bars - 2 : Math.min(bars, phraseBars) - 2;
    for (let b = from; b <= to; b++) out.pedalAt[b] = dominant ? 4 : 0;
  }
  if (story?.hold && bars >= 4) {
    // The promise: the bass digs in on the note that wants to go home, and does not.
    for (let b = Math.floor(bars / 2); b < bars; b++) out.pedalAt[b] = fam === 'phrygian' ? 6 : 4;
  }
  return out;
}
