// Speaking voices: one synth that reads a VoiceDef (pitch, pace, lilt, breath, rasp, throat) and sings words or cries
import type { VoiceDef, VoicedBeat } from '../../types';
import type { AudioEngine } from '../engine';
import { consonantTime, lineBeats, beatMarks, ownValue as at, paceOf, type SpokenMarks } from '../../content/speechPace';
import { clamp, jit, pick, rnd } from './vary';
import type { VoiceProfile } from './voices';

/**
 * People talk through ONE synth. A voice in the data is a set of ranges; each person takes fixed values from them by
 * their entity id, so the same villager always sounds the same and no two sound alike. A line of text is sung as its
 * own syllables: each vowel group is a vowel (two mouth resonances over a buzzing throat), each consonant before it a
 * click, hiss, hum or glide by its letter. The pitch falls over a sentence, lifts on stressed words by the voice's
 * lilt, rises at a question and jumps at a shout. Cries (a blow's effort, hurt, death, a battle cry) use the same
 * throat and mouth, so a person's scream is recognisably theirs.
 */
export interface PersonVoice {
  pitch: number;
  pace: number;
  lilt: number;
  breath: number;
  rasp: number;
  throat: number;
  nasal: number;
}

export type Cry = 'hurt' | 'death' | 'growl' | 'call' | VoicedBeat;

/** This person's own voice: one fixed value from each range, by their id. */
export function personVoice(v: VoiceDef, id: number): PersonVoice {
  return { pitch: at(v.pitch, id, 1), pace: paceOf(v, id), lilt: at(v.lilt, id, 3), breath: at(v.breath, id, 4), rasp: at(v.rasp, id, 5), throat: at(v.throat, id, 6), nasal: at(v.nasal, id, 7) };
}

/** Mouth resonances (F1, F2) of each vowel letter for an average throat. */
const VOWELS: Readonly<Record<string, readonly [number, number]>> = { a: [730, 1150], e: [530, 1840], i: [310, 2250], o: [560, 880], u: [340, 920], y: [420, 1950] };
const PLOSIVE = 'ptkcqbdg';
const VOICED = 'bdgzvjmnlrw';

export type { SpokenMarks };

/** One consonant at time t, shaped by the mouth of the vowel after it. */
function consonant(e: AudioEngine, out: AudioNode, t: number, c: string, f: number, f2: number, level: number, pv: PersonVoice): void {
  if (PLOSIVE.includes(c)) {
    const fq = c === 'p' || c === 'b' ? 900 : c === 't' || c === 'd' ? 4200 : 2100;
    e.burst(out, t, 0.025, level * (VOICED.includes(c) ? 0.35 : 0.6), 'bandpass', fq / pv.throat, { q: 1.2 });
    return;
  }
  if (c === 's' || c === 'z' || c === 'x' || c === 'j') {
    e.burst(out, t, 0.06, level * 0.32, 'highpass', 5200 / pv.throat, { q: 0.8 });
    return;
  }
  if (c === 'f' || c === 'v') {
    e.burst(out, t, 0.05, level * 0.2, 'bandpass', 3200, { q: 0.6 });
    return;
  }
  if (c === 'h') {
    e.burst(out, t, 0.05, level * 0.3, 'bandpass', f2, { q: 1.5 });
    return;
  }
  if (c === 'm' || c === 'n') {
    e.tone(out, 'triangle', f, t, 0.06, level * 0.6, { band: { freq: 280 / pv.throat, q: 3 }, attack: 0.01 });
  }
}

/** One vowel: a buzzing throat through two mouth resonances, gliding from `fromMouth` if a liquid (l, r, w) led in. */
function vowel(e: AudioEngine, out: AudioNode, t: number, dur: number, f: number, fTo: number, v: string, level: number, pv: PersonVoice, lead = '', heat = 0): void {
  const a = VOWELS[v[0] ?? 'a'] ?? [600, 1400];
  const b = VOWELS[v[v.length - 1] ?? 'a'] ?? a;
  const k = 1 / pv.throat;
  const glide = lead === 'r' ? 1300 : lead === 'l' ? 1000 : lead === 'w' ? 700 : 0;
  const rasp = clamp(pv.rasp + heat * 0.3, 0, 1);
  const opt = { to: fTo, vibrato: 0.006, vibratoRate: rnd(4.5, 6.5), tremolo: rasp * 0.7, tremoloRate: rnd(28, 55), attack: 0.018 };
  e.tone(out, 'sawtooth', f, t, dur, level, { ...opt, band: { freq: a[0] * k * (1 - pv.nasal * 0.25), q: 4 + pv.nasal * 6, to: b[0] * k } });
  e.tone(out, 'sawtooth', f, t, dur, level * (0.55 - pv.nasal * 0.2), { ...opt, band: { freq: (glide || a[1]) * k, q: 7, to: b[1] * k } });
  if (pv.breath > 0.08) e.burst(out, t, dur, level * pv.breath * 0.7, 'bandpass', a[1] * k, { q: 1.6, attack: 0.02 });
}

/** A line under way: when its words are heard, and `sing`, which voices whatever falls before `until` (so a long line is never all scheduled at once). */
export interface SpokenLine {
  marks: SpokenMarks;
  end: number;
  sing(until: number): void;
}

/** Speaks a line of text in this voice, from `t` on, as far as `sing` is called for. */
export function speech(e: AudioEngine, out: AudioNode, t: number, pv: PersonVoice, text: string, level: number): SpokenLine {
  const beats = lineBeats(pv.pace, text, () => rnd(0.9, 1.1));
  const marks = beatMarks(beats, text);
  let next = 0;
  const sing = (until: number): void => {
    for (let b = beats[next]; b && t + b.at < until; b = beats[++next]) {
      const { s } = b;
      const [ask, shout] = [s.close === '?', s.close === '!'];
      const lv = level * 0.09 * (shout ? 1.35 : 1);
      const base = pv.pitch * (shout ? 1.18 : 1);
      // Each sentence falls as it goes; stressed syllables lift by the voice's lilt; the end rises at a question.
      let f = base * (1.08 - s.along * 0.16) * (s.stress ? 1 + pv.lilt * rnd(0.06, 0.16) : 1 - pv.lilt * rnd(0, 0.06));
      let fTo = f * rnd(0.97, 1.02);
      if (s.along === 1) fTo = f * (ask ? 1.3 : shout ? 0.92 : 0.8);
      f = jit(f, 0.02);
      const a = VOWELS[s.vowel[0] ?? 'a'] ?? [600, 1400];
      let tt = t + b.at;
      for (const c of s.onset) {
        consonant(e, out, tt, c, f, a[1] / pv.throat, lv, pv);
        tt += consonantTime(c);
      }
      vowel(e, out, tt, b.dur, f, fTo, s.vowel, lv, pv, s.onset.slice(-1));
    }
  };
  return { marks, end: t + (marks[marks.length - 1]?.at ?? 0), sing };
}

/** Speaks a whole line at once. */
export function talk(e: AudioEngine, out: AudioNode, t: number, pv: PersonVoice, text: string, level: number): SpokenMarks {
  const l = speech(e, out, t, pv, text, level);
  l.sing(Infinity);
  return l.marks;
}

/** A cry in this voice: the grunt of a blow, a cry of pain, a death scream, a battle cry, a shout to get attention. */
export function cry(e: AudioEngine, out: AudioNode, t: number, pv: PersonVoice, what: Cry, level: number, heat = 0): void {
  const p = jit(pv.pitch, 0.05);
  const lv = level * 0.1;
  switch (what) {
    case 'effort':
      e.burst(out, t, 0.05, lv * 0.5, 'bandpass', 1200 / pv.throat, { q: 1 });
      vowel(e, out, t + 0.03, rnd(0.1, 0.18), p * rnd(1.15, 1.35), p * 0.9, pick(['a', 'u', 'e']) ?? 'a', lv * 0.9, pv, '', heat);
      return;
    case 'hurt':
      vowel(e, out, t, rnd(0.18, 0.32), p * rnd(1.5, 1.9), p * rnd(0.95, 1.1), pick(['a', 'o', 'u', 'ai']) ?? 'a', lv * 1.2, pv, '', 0.6 + heat);
      e.burst(out, t, 0.12, lv * 0.4, 'bandpass', 1400 / pv.throat, { q: 1.2 });
      return;
    case 'death': {
      const dur = rnd(0.8, 1.3);
      vowel(e, out, t, dur, p * rnd(1.4, 1.7), p * 0.5, pick(['ao', 'aa', 'ou']) ?? 'aa', lv * 1.3, pv, '', 0.8);
      e.burst(out, t + dur * 0.6, dur * 0.6, lv * 0.5, 'bandpass', 900 / pv.throat, { q: 1, to: 400 });
      return;
    }
    case 'growl':
      vowel(e, out, t, rnd(0.45, 0.7), p * rnd(1.1, 1.3), p * rnd(1, 1.15), pick(['aa', 'ae', 'o']) ?? 'aa', lv * 1.4, pv, 'r', 1 + heat);
      return;
    case 'laugh': {
      // A run of short 'ha's, high and falling.
      const n = 3 + Math.floor(rnd(0, 3));
      const step = rnd(0.12, 0.16);
      for (let i = 0; i < n; i++) {
        consonant(e, out, t + i * step, 'h', p, 1800 / pv.throat, lv * 0.7, pv);
        const f = p * (1.45 - i * 0.08) * rnd(0.96, 1.05);
        vowel(e, out, t + i * step + 0.03, step * 0.55, f, f * 0.93, 'a', lv * (0.8 - i * 0.08), pv);
      }
      return;
    }
    case 'sob': {
      // A breath caught in two or three, then a low shaking moan.
      for (let i = 0; i < 3; i++) e.burst(out, t + i * 0.14, 0.09, lv * 0.45, 'bandpass', 1500 / pv.throat, { q: 1.2, attack: 0.03 });
      vowel(e, out, t + 0.46, rnd(0.5, 0.8), p * rnd(1.25, 1.4), p * 0.9, 'uo', lv * 0.55, pv, '', 0.2);
      return;
    }
    case 'snore':
      // In through a slack throat, rattling; out as a long soft puff.
      e.burst(out, t, 1.1, lv * 0.55, 'bandpass', 420 / pv.throat, { q: 2.2, attack: 0.35, to: 300 / pv.throat });
      e.tone(out, 'sawtooth', p * 0.36, t + 0.1, 0.95, lv * 0.7, { to: p * 0.44, tremolo: 0.9, tremoloRate: rnd(20, 27), attack: 0.3, band: { freq: 380 / pv.throat, q: 2.5 } });
      e.burst(out, t + 1.7, 1.3, lv * 0.22, 'bandpass', 900 / pv.throat, { q: 0.9, attack: 0.25, to: 500 / pv.throat });
      return;
    case 'yawn':
      e.burst(out, t, 0.7, lv * 0.35, 'bandpass', 1100 / pv.throat, { q: 1.1, attack: 0.4 });
      vowel(e, out, t + 0.55, rnd(0.8, 1.1), p * 1.3, p * 0.72, 'ao', lv * 0.6, { ...pv, breath: Math.max(0.4, pv.breath) });
      return;
    case 'wail': {
      // A long cry that rises, breaks and starts over with a gasp.
      const dur = rnd(0.7, 0.95);
      vowel(e, out, t, dur * 0.3, p * 1.15, p * 1.6, 'ea', lv, pv, '', 0.2);
      vowel(e, out, t + dur * 0.28, dur * 0.72, p * rnd(1.55, 1.7), p * 1.2, 'a', lv * 1.1, pv, '', 0.35);
      e.burst(out, t + dur + 0.08, 0.16, lv * 0.4, 'bandpass', 2200, { q: 1, attack: 0.1 });
      return;
    }
    case 'gasp':
      e.burst(out, t, 0.28, lv * 0.7, 'bandpass', 1500 / pv.throat, { q: 1.3, attack: 0.16, to: 2300 / pv.throat });
      return;
    case 'call':
      consonant(e, out, t, 'h', p, 1800 / pv.throat, lv, pv);
      vowel(e, out, t + 0.04, rnd(0.25, 0.4), p * 1.3, p * 1.1, 'ei', lv * 1.2, pv);
      return;
  }
}

/** Vowel mouths (two resonances each) used for murmured speech. */
const MURMUR_VOWELS: readonly [number, number][] = [
  [300, 2300],
  [700, 1200],
  [500, 900],
  [450, 1900],
  [350, 800],
];

/**
 * A murmur of syllables in this voice instead of speech: each speaker keeps their own pitch and
 * accent, the syllables change vowel, and the sentence rises at a question and falls at the end.
 */
export function murmur(e: AudioEngine, out: AudioNode, t: number, v: VoiceProfile, text: string, level: number): void {
  const syll = clamp(Math.ceil(text.length / 6), 1, 10);
  const question = text.trimEnd().endsWith('?');
  const scale = clamp(v.mouth / 700, 0.7, 1.4);
  let tt = t;
  for (let i = 0; i < syll; i++) {
    const last = i === syll - 1;
    const contour = last ? (question ? 1.18 : 0.86) : 1 + Math.sin((i / syll) * Math.PI) * 0.08;
    const f = v.pitch * contour * rnd(0.96, 1.06);
    const dur = rnd(0.06, 0.11) * (last ? 1.5 : 1);
    const vowel = MURMUR_VOWELS[Math.floor(Math.random() * MURMUR_VOWELS.length)] ?? [500, 1500];
    e.tone(out, 'sawtooth', f, tt, dur, level * 0.03, { band: { freq: vowel[0] * scale, q: 4 }, attack: 0.012, to: last ? f * (question ? 1.1 : 0.9) : undefined });
    e.tone(out, 'sawtooth', f, tt, dur, level * 0.015, { band: { freq: vowel[1] * scale, q: 6 }, attack: 0.012 });
    if (Math.random() < 0.3) e.burst(out, tt, 0.03, level * 0.02, 'highpass', rnd(3000, 5000), { q: 1 });
    tt += dur + rnd(0.02, 0.05) + (Math.random() < 0.12 ? 0.08 : 0);
  }
}
