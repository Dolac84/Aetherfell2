// Voices of the dark under the land: the shellback's grinding plates and low hum (creak), the web spinner's dry chitter and hiss (chitter), and what their living sounds like: cropping caps, tearing meat, shells slamming shut, silk drawn out
import type { LivingAct } from '../../types';
import type { AudioEngine } from '../engine';
import { jit, rint, rnd } from './vary';
import type { Utterance, VoiceProfile } from './voices';

type Out = AudioNode;

/** Plate dragged over plate: a run of dull ticks that speeds and slows. */
export function grind(e: AudioEngine, out: Out, t: number, f: number, dur: number, lv: number): void {
  let tt = t;
  while (tt < t + dur) {
    const u = (tt - t) / dur;
    e.burst(out, tt, 0.03, lv * rnd(0.5, 1) * (1 - u * 0.4), 'bandpass', f * rnd(0.8, 1.25), { q: 5, attack: 0.002 });
    tt += rnd(0.016, 0.03) * (1 + Math.abs(u - 0.4) * 1.6);
  }
}

/** A shellback: a hum felt more than heard while it grazes, plates grinding over it; hurt, it wheezes like a bellows. */
export function creak(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number): void {
  const p = jit(v.pitch, 0.06);
  if (what === 'call') {
    for (let i = 0, tt = t; i < 2; i++) {
      const dur = v.length * rnd(0.8, 1.2);
      e.tone(out, 'triangle', p, tt, dur, lv * 0.16, { from: p * 0.85, glide: dur * 0.4, to: p * 0.8, tremolo: 0.35, tremoloRate: rnd(9, 13), attack: dur * 0.25 });
      tt += dur * rnd(1.15, 1.5);
    }
    grind(e, out, t + v.length * 0.7, 640, 0.3, lv * 0.05);
    return;
  }
  const dying = what === 'death';
  const dur = v.length * (dying ? 1.9 : 0.55);
  e.tone(out, 'sawtooth', p * (dying ? 1.3 : 2), t, dur, lv * 0.11, { to: p * (dying ? 0.5 : 1.2), band: { freq: v.mouth, q: 2, to: v.mouth * 0.5 }, tremolo: 0.3, tremoloRate: 24, attack: 0.02 });
  e.burst(out, t, dur, lv * 0.07, 'bandpass', 900, { to: 380, q: 1.2, attack: 0.03 });
  grind(e, out, t + dur * 0.3, 720, dying ? 0.6 : 0.2, lv * 0.09);
}

/** A web spinner: hard dry ticks in quick runs, mouthparts on themselves; threatened, a long hiss under them. */
export function chitter(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number): void {
  const p = jit(v.pitch, 0.08);
  const runs = what === 'call' ? rint(2, 4) : what === 'death' ? 3 : 1;
  let tt = t;
  for (let r = 0; r < runs; r++) {
    let gap = what === 'death' ? 0.03 + r * 0.03 : rnd(0.022, 0.034);
    for (let i = rint(5, 11); i > 0; i--) {
      const f = p * rnd(0.85, 1.2);
      e.tone(out, 'square', f, tt, 0.012, lv * 0.035, { to: f * 0.6, attack: 0.001 });
      e.burst(out, tt, 0.014, lv * 0.06, 'bandpass', f * 2.1, { q: 4, attack: 0.001 });
      tt += gap;
      gap *= rnd(0.95, 1.1);
    }
    tt += rnd(0.08, 0.2);
  }
  if (what === 'call') return;
  const long = what === 'growl' || what === 'death' ? 0.9 : 0.32;
  e.burst(out, t, long, lv * 0.09, 'bandpass', 3100, { to: what === 'death' ? 900 : 4200, q: 1.1, attack: 0.05 });
  if (what === 'hurt' || what === 'death') e.tone(out, 'sawtooth', p * 1.5, t, long * 0.7, lv * 0.03, { to: p * 0.7, band: { freq: v.mouth, q: 5 }, tremolo: 0.6, tremoloRate: 60, attack: 0.01 });
}

/** Living, heard: what each act (events.ts `living`) sounds like close by. */
export const LIVING_SOUNDS: Readonly<Record<LivingAct, (e: AudioEngine, out: Out, t: number) => void>> = {
  crop: (e, out, t) => {
    for (let i = 0, tt = t; i < 4; i++) {
      e.burst(out, tt, 0.05, 0.1 * rnd(0.6, 1), 'bandpass', rnd(900, 1500), { q: 1.4, attack: 0.003 });
      e.burst(out, tt + 0.04, 0.03, 0.05, 'highpass', 2600, { attack: 0.002 });
      tt += rnd(0.24, 0.38);
    }
  },
  gnaw: (e, out, t) => {
    for (let i = 0, tt = t; i < 3; i++) {
      e.burst(out, tt, 0.16, 0.13, 'bandpass', rnd(420, 640), { to: 1500, q: 1.6, attack: 0.05 });
      e.tone(out, 'sine', 95, tt + 0.13, 0.07, 0.12, { to: 60, attack: 0.004 });
      tt += rnd(0.34, 0.55);
    }
  },
  shut: (e, out, t) => {
    grind(e, out, t, 820, 0.16, 0.16);
    e.burst(out, t + 0.16, 0.05, 0.3, 'bandpass', 520, { q: 1.6, attack: 0.001 });
    e.tone(out, 'triangle', 150, t + 0.16, 0.14, 0.28, { to: 80, attack: 0.002 });
  },
  spin: (e, out, t) => {
    e.burst(out, t, 0.7, 0.05, 'bandpass', 2400, { to: 4600, q: 7, attack: 0.2 });
    for (let i = 0; i < 3; i++) e.tone(out, 'triangle', jit(620 + i * 190, 0.04), t + 0.2 + i * 0.19, 0.22, 0.05, { attack: 0.002 });
  },
  rolled: (e, out, t) => {
    e.tone(out, 'triangle', 118, t, 0.2, 0.4, { to: 52, attack: 0.002 });
    e.burst(out, t, 0.09, 0.3, 'bandpass', 700, { q: 1.2, attack: 0.001 });
    grind(e, out, t + 0.05, 600, 0.22, 0.14);
  },
  // Flat stones set one on another: a scrape and a knock each, higher as the pile goes up.
  stack: (e, out, t) => {
    for (let i = 0; i < 3; i++) {
      const at = t + i * 0.21 + rnd(0, 0.03);
      grind(e, out, at, 900 + i * 260, 0.1, 0.09);
      e.tone(out, 'triangle', 310 + i * 95, at + 0.1, 0.07, 0.22, { to: 200 + i * 70, attack: 0.001 });
      e.burst(out, at + 0.1, 0.03, 0.2, 'bandpass', 1500 + i * 350, { q: 2, attack: 0.001 });
    }
  },
  // Those who are lost, telling anyone who can hear: iron on stone, three and three, carried by the rock.
  knock: (e, out, t) => {
    for (let i = 0; i < 6; i++) {
      const at = t + i * 0.42 + (i > 2 ? 0.75 : 0);
      e.tone(out, 'sine', jit(188, 0.02), at, 0.5, 0.5, { to: 148, attack: 0.002 });
      e.tone(out, 'triangle', jit(1240, 0.02), at, 0.05, 0.2, { to: 900, attack: 0.001 });
      e.burst(out, at, 0.05, 0.3, 'bandpass', 2100, { q: 3, attack: 0.001 });
      e.burst(out, at + 0.24, 0.3, 0.05, 'bandpass', 500, { q: 2, attack: 0.02 });
    }
  },
  // The pile going over: knocks tumbling closer together, then one rolling off.
  topple: (e, out, t) => {
    for (let i = 0, at = t; i < 5; i++) {
      e.tone(out, 'triangle', jit(300 - i * 24, 0.12), at, 0.08, 0.24, { to: 150, attack: 0.001 });
      e.burst(out, at, 0.04, 0.22, 'bandpass', rnd(900, 1900), { q: 1.8, attack: 0.001 });
      at += 0.15 - i * 0.022;
    }
    grind(e, out, t + 0.5, 1100, 0.3, 0.06);
  },
};

/** Walked into: a slack thrum of many strands at once, then the cling and rustle of them. */
export function webCaught(e: AudioEngine, out: Out, t: number): void {
  for (const f of [92, 124, 171, 233]) e.tone(out, 'triangle', jit(f, 0.04), t + rnd(0, 0.03), rnd(0.4, 0.7), 0.13, { to: f * 0.94, tremolo: 0.5, tremoloRate: rnd(11, 19), attack: 0.004 });
  e.burst(out, t, 0.35, 0.12, 'bandpass', 2800, { to: 1300, q: 0.9, attack: 0.02 });
}
