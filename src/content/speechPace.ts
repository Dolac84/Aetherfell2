// How long a spoken line takes: its syllables and beats at a person's own pace, one timing shared by the voice, the bubbles and the turns of a conversation
import type { VoiceDef, VoiceSpan } from '../types';

/** Small seeded generator (mulberry32): the same seed always gives the same sequence. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable value in [-1, 1] for a seed and a slot (different slots are independent). */
export function stable(seed: number, slot: number): number {
  return seeded((seed ^ Math.imul(slot + 1, 0x9e3779b1)) >>> 0)() * 2 - 1;
}

/** This person's own value in one of a voice's ranges, fixed by their id. */
export function ownValue(s: VoiceSpan | undefined, id: number, slot: number): number {
  return s ? s[0] + (s[1] - s[0]) * (stable(id * 7919 + 13, slot) * 0.5 + 0.5) : 0;
}

/** Syllables a second this person talks at. */
export function paceOf(v: VoiceDef, id: number): number {
  return ownValue(v.pace, id, 2);
}

/** When each part of a spoken line is heard: seconds from its start and the characters said by then. */
export type SpokenMarks = { at: number; chars: number }[];

export interface Syllable {
  onset: string;
  vowel: string;
  stress: boolean;
  /** A pause after it (between words, longer at a comma, longest at a sentence's end). */
  gap: number;
  /** Characters of the text said once it is sung (its whole word, punctuation too, on a word's last syllable). */
  end: number;
  /** How far through its sentence it comes, 0..1, and the mark that sentence ends on. */
  along: number;
  close: string;
}

const VOWELS = 'aeiouy';

/** A line of text as syllables: each run of vowels is one, the consonants before it its onset. */
export function syllables(text: string): Syllable[] {
  const out: Syllable[] = [];
  let from = 0;
  const closeSentence = (mark: string): void => {
    const n = out.length - from;
    for (let i = from; i < out.length; i++) Object.assign(out[i]!, { along: n > 1 ? (i - from) / (n - 1) : 1, close: mark });
    from = out.length;
  };
  for (const m of text.toLowerCase().matchAll(/\S+/g)) {
    const raw = m[0];
    const base = m.index ?? 0;
    let onset = '';
    let first = true;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i] ?? '';
      if (ch < 'a' || ch > 'z') continue;
      if (!VOWELS.includes(ch)) {
        onset += ch;
        continue;
      }
      let vowel = ch;
      while (i + 1 < raw.length && VOWELS.includes(raw[i + 1] ?? '')) vowel += raw[++i] ?? '';
      out.push({ onset: onset.slice(-2), vowel, stress: first, gap: 0, end: base + i + 1, along: 0, close: '.' });
      onset = '';
      first = false;
    }
    const last = out[out.length - 1];
    const stop = /([.!?…])["')*]*$/.exec(raw)?.[1];
    if (last && last.end > base) {
      last.gap = stop ? 0.3 : /[,;:]$/.test(raw) ? 0.14 : 0.03;
      last.end = base + raw.length;
    }
    if (stop && out.length > from) closeSentence(stop);
  }
  if (out.length > from) closeSentence('.');
  return out;
}

/** Seconds a consonant takes before its vowel sounds. */
export function consonantTime(c: string): number {
  return 'ptkcqbdg'.includes(c) ? 0.035 : 'szxj'.includes(c) ? 0.06 : 'fvmn'.includes(c) ? 0.05 : c === 'h' ? 0.045 : 0;
}

/** Each syllable of a line in time: when its consonants begin, when its vowel does and for how long; `wobble` varies each vowel a little. */
export function lineBeats(pace: number, text: string, wobble: () => number = () => 1): { s: Syllable; at: number; vowel: number; dur: number; done: number }[] {
  const step = 1 / pace;
  let t = 0;
  return syllables(text).map((s) => {
    const at = t;
    let vowel = at;
    for (const c of s.onset) vowel += consonantTime(c);
    const dur = step * (s.stress ? 0.72 : 0.55) * (s.along === 1 ? 1.5 : 1) * wobble();
    t = vowel + dur + s.gap + step * 0.1;
    return { s, at, vowel, dur, done: t };
  });
}

/** Characters a second of a line with nothing in it to sing (a snore, a shiver) or no voice to sing it. */
const PLAIN_CPS = 16;

/** The marks of these beats, so the words can be shown as they are said. */
export function beatMarks(beats: ReturnType<typeof lineBeats>, text: string): SpokenMarks {
  const marks = beats.map((b) => ({ at: b.done, chars: b.s.end }));
  const last = marks[marks.length - 1];
  if (!last) return [{ at: text.length / PLAIN_CPS, chars: text.length }];
  if (last.chars < text.length) marks.push({ at: last.at + (text.length - last.chars) / PLAIN_CPS, chars: text.length });
  return marks;
}

/** When this speaker (by its voice, if it has one, and id) has said each part of a line. */
export function spokenMarks(v: VoiceDef | undefined, id: number, text: string): SpokenMarks {
  return beatMarks(v ? lineBeats(paceOf(v, id), text) : [], text);
}

/** Seconds this speaker takes to say a line. */
export function lineSeconds(v: VoiceDef | undefined, id: number, text: string): number {
  const m = spokenMarks(v, id, text);
  return m[m.length - 1]?.at ?? 0;
}
