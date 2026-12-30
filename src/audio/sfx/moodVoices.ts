// What a mind lets out in its own voice: a challenge, a war cry and the answers to it, a wary sniff, a foe given up, fright, and the breath drawn before a blow
import type { AudioEngine } from '../engine';
import { consonant, vowel, type PersonVoice } from './speech';
import { clamp, jit, pick, rint, rnd } from './vary';
import { speak, type VoiceProfile } from './voices';

export type MoodCry = 'roused' | 'warcry' | 'answer' | 'wary' | 'lost' | 'afraid' | 'brace';
export const MOOD_CRIES: readonly MoodCry[] = ['roused', 'warcry', 'answer', 'wary', 'lost', 'afraid', 'brace'];

/** A person's: the same throat and mouth they talk with. `secs`: how long a breath before a blow is held. */
export function moodCry(e: AudioEngine, out: AudioNode, t: number, pv: PersonVoice, what: MoodCry, level: number, heat = 0, secs = 0.35): void {
  const p = jit(pv.pitch, 0.05);
  const lv = level * 0.1;
  const k = 1 / pv.throat;
  switch (what) {
    case 'roused': {
      // A hard shout at them, up at the end: "ha-EY!"
      const lead = rnd(0.07, 0.12);
      consonant(e, out, t, 'h', p, 1800 * k, lv * 1.4, pv);
      vowel(e, out, t + 0.03, lead, p * 1.25, p * 1.45, pick(['a', 'o']) ?? 'a', lv * 1.1, pv, '', 0.5 + heat);
      vowel(e, out, t + 0.03 + lead, rnd(0.2, 0.32), p * rnd(1.5, 1.7), p * rnd(1.2, 1.35), pick(['ei', 'ae', 'a']) ?? 'a', lv * 1.7, pv, '', 0.7 + heat);
      return;
    }
    case 'warcry': {
      // From the bottom of the lungs: it climbs, breaks open and is held until the breath is gone.
      const up = rnd(0.22, 0.34);
      const hold = rnd(0.7, 1.05);
      const top = p * rnd(1.7, 1.95);
      vowel(e, out, t, up, p * 1.05, top, 'oa', lv * 1.6, pv, 'r', 1);
      vowel(e, out, t + up, hold, top, top * rnd(0.72, 0.82), 'aa', lv * 2.1, pv, '', 1);
      vowel(e, out, t + up, hold * 0.9, top * 0.502, top * 0.4, 'ao', lv * 0.9, pv, '', 1);
      e.burst(out, t + up * 0.6, hold, lv * 0.8, 'bandpass', 1700 * k, { q: 0.8, to: 1000 * k, attack: 0.08, hold: 0.5 });
      return;
    }
    case 'answer':
      vowel(e, out, t, rnd(0.28, 0.5), p * rnd(1.35, 1.6), p * rnd(1.45, 1.75), pick(['ao', 'aa', 'ua']) ?? 'aa', lv * 1.6, pv, pick(['r', 'h', '']) ?? '', 1);
      e.burst(out, t, 0.3, lv * 0.5, 'bandpass', 1500 * k, { q: 0.9, attack: 0.05 });
      return;
    case 'wary':
      // Lips shut, a question: "hm?"
      e.burst(out, t, 0.12, lv * 0.35, 'bandpass', 1300 * k, { q: 1.3, attack: 0.05, to: 1700 * k });
      e.tone(out, 'sawtooth', p * 1.3, t + 0.14, rnd(0.2, 0.3), lv * 1.1, { from: p * 0.92, glide: 0.2, attack: 0.04, band: { freq: 320 * k, q: 2.5 }, also: { freq: 1100 * k, q: 5, share: 0.25 } });
      return;
    case 'lost':
      // A breath let go through the nose, a grumble after it.
      e.burst(out, t, 0.32, lv * 0.8, 'bandpass', 1500 * k, { q: 1, to: 700 * k, attack: 0.04 });
      vowel(e, out, t + 0.26, rnd(0.25, 0.4), p * 1.02, p * 0.74, pick(['ua', 'o', 'e']) ?? 'o', lv * 0.8, pv, '', 0.4);
      return;
    case 'afraid':
      for (let i = 0; i < 2; i++) e.burst(out, t + i * 0.17, 0.13, lv * 0.7, 'bandpass', 1500 * k, { q: 1.2, to: 2300 * k, attack: 0.06 });
      vowel(e, out, t + 0.36, rnd(0.25, 0.4), p * rnd(1.6, 1.8), p * rnd(1.9, 2.1), pick(['a', 'o']) ?? 'a', lv * 1.1, { ...pv, breath: Math.max(0.3, pv.breath) }, '', 0.2);
      return;
    case 'brace':
      // Air drawn in through the teeth as the arm goes back, the throat closing on it.
      e.burst(out, t, secs, lv * 1.15, 'bandpass', 1050 * k, { q: 1.4, to: 2500 * k, attack: secs * 0.8 });
      vowel(e, out, t + secs * 0.45, secs * 0.6, p * 0.95, p * 1.3, 'u', lv * 0.75, pv, '', 0.6 + heat, secs * 0.45);
      return;
  }
}

/** A creature's, made of its own growl, snap and breath, so each kind warns the way it is built. */
export function moodCall(e: AudioEngine, out: AudioNode, t: number, v: VoiceProfile, what: MoodCry, level: number, heat = 0, secs = 0.35): void {
  const nose = clamp(v.mouth, 450, 2600);
  const lv = level * v.loud * 0.075 * clamp(v.cry, 0.7, 1.4);
  const deep = clamp(v.pitch * 0.27, 34, 320);
  switch (what) {
    case 'roused':
    case 'warcry':
    case 'answer': {
      // The growl gathers, then breaks into a snap at the foe.
      speak(e, out, t, v, 'growl', level * 1.5, heat);
      speak(e, out, t + rnd(0.34, 0.5), v, 'attack', level * 1.25, Math.min(1, heat + 0.3));
      return;
    }
    case 'wary':
      for (let i = 0, n = rint(2, 4), tt = t; i < n; i++) {
        e.burst(out, tt, rnd(0.06, 0.1), lv * rnd(0.7, 1), 'bandpass', nose * rnd(1, 1.3), { q: 1.6, to: nose * 1.8, attack: 0.03 });
        tt += rnd(0.12, 0.2);
      }
      return;
    case 'lost':
      e.burst(out, t, rnd(0.22, 0.34), lv * 1.5, 'bandpass', nose * 1.2, { q: 1, to: nose * 0.55, attack: 0.02 });
      e.tone(out, 'sawtooth', deep, t + 0.2, rnd(0.35, 0.5), lv * 1.1, { to: deep * 0.75, tremolo: 0.7, tremoloRate: rnd(14, 20), attack: 0.08, band: { freq: nose * 0.45, q: 2 } });
      return;
    case 'afraid':
      speak(e, out, t, v, 'hurt', level * 0.6, 0);
      for (let i = 0; i < 3; i++) e.burst(out, t + 0.3 + i * 0.14, 0.09, lv * 0.8, 'bandpass', nose * 1.4, { q: 1.3, attack: 0.035 });
      return;
    case 'brace':
      e.tone(out, 'sawtooth', deep * 1.5, t, secs, lv * 2.2, { from: deep, glide: secs, tremolo: 0.55 + v.rough * 0.35, tremoloRate: rnd(22, 34), attack: secs * 0.8, band: { freq: nose * 0.5, q: 1.8, to: nose * 0.9 } });
      e.burst(out, t, secs, lv * 0.8, 'bandpass', nose * 0.8, { q: 1.3, to: nose * 1.5, attack: secs * 0.8 });
      return;
  }
}
