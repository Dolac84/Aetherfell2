// Writes melody motifs from melodyData: rhythm from the style's cells, pitch steered along a contour with gap fill, and a songbook of themes that come back.
import type { MotifNote, SectionKind } from './composer';
import type { Meter, StyleDef } from './styleTypes';
import type { StyleId } from './styles';
import type { HarmonyMood } from './harmony';
import type { Chord, MusicRng } from './theory';
import { chordDegrees } from './theory';
import { CONTOURS, FORMS, MELODY, MOOD_MELODY } from './melodyData';
import type { ContourId, MelodyForm } from './melodyData';

const wrap7 = (d: number): number => ((d % 7) + 7) % 7;

/** The nearest degree to `deg` that belongs to the chord. */
export function snapToChord(deg: number, chord: Chord): number {
  const set = chordDegrees(chord).map(wrap7);
  let best = deg;
  let bestD = Infinity;
  for (let d = deg - 3; d <= deg + 3; d++) {
    const dist = Math.abs(d - deg);
    if (set.includes(wrap7(d)) && dist < bestD) {
      bestD = dist;
      best = d;
    }
  }
  return best;
}

export function isChordTone(deg: number, chord: Chord): boolean {
  return chordDegrees(chord).map(wrap7).includes(wrap7(deg));
}

function contourAt(c: readonly number[], x: number): number {
  const p = Math.max(0, Math.min(0.999, x)) * (c.length - 1);
  const i = Math.floor(p);
  const a = c[i] ?? 0;
  return a + ((c[i + 1] ?? a) - a) * (p - i);
}

export function pickContour(r: MusicRng, m: HarmonyMood): ContourId {
  const ids = Object.keys(CONTOURS) as ContourId[];
  return r.weighted(ids, (id) => MELODY.contour[id] + (MOOD_MELODY.tension[id] ?? 0) * m.tension + (MOOD_MELODY.wonder[id] ?? 0) * m.wonder);
}

export function pickForm(r: MusicRng): MelodyForm {
  return r.weighted(Object.keys(FORMS) as MelodyForm[], (f) => FORMS[f]);
}

/** A two-bar motif: the world theme fitted to the meter, or rhythm cells whose pitches follow a contour. */
export function writeMotif(r: MusicRng, def: StyleDef, meter: Meter, theme: readonly { deg: number; len: number }[] | null, m: HarmonyMood): MotifNote[] {
  const span = meter.steps * 2;
  const scale = meter.steps / 16;
  const notes: MotifNote[] = [];
  if (theme) {
    let step = 0;
    for (const n of theme) {
      const len = Math.max(1, Math.round(n.len * scale));
      if (step >= span) break;
      notes.push({ step, len: Math.min(len, span - step), deg: n.deg });
      step += len;
    }
    return notes;
  }
  // Rhythm first.
  let step = r.chance(0.3) ? r.pick([2, 4]) : 0;
  while (step < span) {
    for (const raw of r.pick(def.melody.cells)) {
      if (step >= span) break;
      const len = Math.max(1, Math.round(raw * scale));
      notes.push({ step, len: Math.min(len, span - step), deg: 0 });
      step += len;
    }
    if (r.chance(def.melody.space * 0.6)) step += r.pick([2, 4]);
  }
  // Then pitch: steered along the contour, never leaping further than the style allows, and filling any gap it opens.
  const shape = CONTOURS[pickContour(r, m)];
  const floor = r.pick([-2, 0, 0, 2]);
  const width = Math.max(3, Math.min(8, def.melody.leap * 2 + 3));
  const most = Math.max(2, def.melody.leap + 1);
  let deg = Math.round(floor + width * contourAt(shape, 0));
  let last = 0;
  for (const n of notes) {
    const target = floor + width * contourAt(shape, n.step / span) + r.range(-1.5, 1.5) * (1 - MELODY.pull);
    let move = Math.max(-most, Math.min(most, Math.round(target) - deg));
    if (Math.abs(last) >= 3 && r.chance(MELODY.gapFill)) move = -Math.sign(last) * r.pick([1, 1, 2]);
    else if (move === 0 && r.chance(0.4)) move = r.chance(0.5) ? 1 : -1;
    if (n !== notes[0]) deg = Math.max(-3, Math.min(11, deg + move));
    last = n === notes[0] ? 0 : move;
    n.deg = deg;
  }
  const end = notes[notes.length - 1];
  if (end) end.deg = r.pick([0, 2, 4, 7]);
  return notes;
}

/** Themes a style has played, so a later section can bring one back (a recapitulation, in a new key if it moved). */
export class Songbook {
  private book = new Map<StyleId, MotifNote[][]>();

  /** A remembered theme fitted to this meter, or null. */
  recall(r: MusicRng, style: StyleId, kind: SectionKind, meter: Meter): MotifNote[] | null {
    const themes = this.book.get(style);
    if (!themes || themes.length === 0 || !r.chance(MELODY.recall[kind] ?? 0)) return null;
    // A lift brings back the newest theme; otherwise any.
    const t = kind === 'lift' ? themes[themes.length - 1] : r.pick(themes);
    if (!t) return null;
    const from = Math.max(...t.map((n) => n.step + n.len), 1);
    const span = meter.steps * 2;
    const k = span / Math.max(from, span * 0.75);
    return t.map((n) => ({ step: Math.round(n.step * k), len: Math.max(1, Math.round(n.len * k)), deg: n.deg })).filter((n) => n.step < span);
  }

  keep(style: StyleId, motif: readonly MotifNote[]): void {
    const themes = this.book.get(style) ?? [];
    if (themes.some((t) => t.length === motif.length && t.every((n, i) => n.deg === motif[i]?.deg))) return;
    themes.push(motif.map((n) => ({ ...n })));
    if (themes.length > MELODY.songbook) themes.shift();
    this.book.set(style, themes);
  }
}
