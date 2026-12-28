// A rune's word spoken into a spell: one syllable cut to the time it has, in the caster's own voice bent by what the spell is made of
import type { VoiceManner } from '../../types';
import type { AudioEngine } from '../engine';
import { clamp, jit, rnd } from './vary';
import { consonant, vowel, type PersonVoice } from './speech';

const HISS: Readonly<Record<string, readonly [number, number]>> = { t: [0.03, 0], h: [0.045, 0], g: [0.03, 0], n: [0.06, 1], m: [0.06, 1], r: [0.05, 1], l: [0.045, 1], v: [0.05, 0], f: [0.05, 0], s: [0.07, 0], k: [0.03, 0], w: [0.03, 1], b: [0.03, 0], d: [0.03, 0], p: [0.03, 0] };
const VOWEL = /[aeiouy]+/;

/** This voice as the spell bends it: a whisper for silence, gravel for earth, breath for air. */
export function bentVoice(pv: PersonVoice, m: VoiceManner): PersonVoice {
  return { ...pv, pitch: pv.pitch * m.pitch, throat: pv.throat * m.throat, breath: clamp(pv.breath + m.breath, 0, 1), rasp: clamp(pv.rasp + m.rasp, 0, 1) };
}

/** One rune's word from `t`, `secs` long, `step` tones up from the voice's own pitch; the `loud` one is thrown out on the spell. */
export function chant(e: AudioEngine, out: AudioNode, t: number, own: PersonVoice, m: VoiceManner, word: string, secs: number, level: number, step: number, loud: boolean): void {
  const pv = bentVoice(own, m);
  const w = word.toLowerCase();
  const hit = VOWEL.exec(w);
  if (!hit) return;
  const [on, v, off] = [w.slice(0, hit.index), hit[0], w.slice(hit.index + hit[0].length).replace(/[aeiouy]/g, '')];
  const f = jit(pv.pitch, 0.015) * Math.pow(2, step / 12) * (loud ? 1.22 : 1);
  const to = f * Math.pow(2, (m.rise + (loud ? -1.5 : 0)) / 12);
  // A whisper has hardly any throat in it: what is taken off the tone goes to the breath.
  const voiced = 1 - Math.max(0, pv.breath - 0.6) * 2.2;
  const lv = level * m.level * 0.1 * (loud ? 1.5 : 1);
  // Consonants keep their own time until the word is too short for them.
  const need = [...on, ...off].reduce((s, c) => s + (HISS[c]?.[0] ?? 0.03), 0);
  const squeeze = Math.min(1, (secs * 0.55) / Math.max(0.01, need));
  let tt = t;
  const say = (c: string, next: string): void => {
    const d = (HISS[c]?.[0] ?? 0.03) * squeeze;
    if (c === 'r' || c === 'l') e.tone(out, 'sawtooth', f, tt, d * 1.5, lv * 0.55 * voiced, { attack: 0.02, tremolo: c === 'r' ? 0.9 : 0, tremoloRate: 26, band: { freq: (c === 'r' ? 1250 : 900) / pv.throat, q: 3 } });
    else consonant(e, out, tt, c === 't' && next === 'h' ? 'f' : c, f, 1600 / pv.throat, lv * (HISS[c]?.[1] ? voiced : 1) * 1.3, pv);
    tt += d;
  };
  [...on].forEach((c, i) => say(c, on[i + 1] ?? ''));
  const dur = Math.max(0.05, secs - need * squeeze);
  const sung = (at: number, k: number, pitch: number, long: number): void => {
    if (voiced > 0.12) vowel(e, out, at, long, f * pitch, to * pitch, v, lv * k * voiced, { ...pv, breath: 0 }, on.slice(-1), loud ? 0.35 : 0, Math.min(0.045, long * 0.3));
    if (pv.breath > 0.08) e.burst(out, at, long, lv * k * pv.breath * 1.4, 'bandpass', 1500 / pv.throat, { q: 1.3, attack: 0.02, to: 1100 / pv.throat });
  };
  sung(tt, 1, 1, dur);
  // Said again under itself, a little behind, a fourth down each time.
  for (let i = 1; i <= Math.min(2, Math.round(m.again)); i++) sung(tt + 0.07 * i + rnd(0, 0.01), 0.5 / i, Math.pow(2, (-5 * i) / 12), dur * 1.15);
  tt += dur;
  [...off].forEach((c, i) => say(c, off[i + 1] ?? ''));
}
