// Wild calls for the voice gestures chirp (songbirds), caw (crows), bark (foxes), squeal (hares), neigh (horses), roar (bears), rasp and click (what lives in the dark), and wingbeats for anything that flies
import type { AudioEngine } from '../engine';
import { chitter, creak } from './deepCalls';
import { clamp, jit, rint, rnd } from './vary';
import type { Utterance, VoiceProfile } from './voices';

type Out = AudioNode;

/** One song note: a quick frequency sweep with a touch of breath, the way small birds sing. */
function note(e: AudioEngine, out: Out, t: number, f: number, dur: number, lv: number, bend: number): void {
  e.tone(out, 'sine', f * bend, t, dur, lv, { from: f, glide: dur * 0.7, attack: Math.min(0.006, dur * 0.2) });
  e.tone(out, 'sine', f * bend * 2.02, t, dur * 0.8, lv * 0.12, { from: f * 2.02, glide: dur * 0.6, attack: 0.004 });
}

/** A songbird: phrases of sweeping notes, now and then rolled into a trill; alarm ticks when frightened. */
function chirp(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number): void {
  const p = jit(v.pitch, 0.06);
  if (what === 'call') {
    let tt = t;
    const notes = rint(3, 8);
    for (let i = 0; i < notes; i++) {
      const f = p * rnd(0.8, 1.3) * (1 + (i / notes) * rnd(-0.2, 0.15));
      const dur = rnd(0.03, 0.08);
      note(e, out, tt, f, dur, lv * 0.05 * rnd(0.6, 1), rnd(0.65, 1.45));
      tt += dur + rnd(0.03, 0.09);
    }
    if (Math.random() < 0.5) {
      const f = p * rnd(0.7, 1.1);
      for (let i = rint(5, 12); i > 0; i--) {
        note(e, out, tt, f * jit(1, 0.02), 0.025, lv * 0.035, rnd(0.7, 0.8));
        tt += rnd(0.04, 0.06);
      }
    }
    return;
  }
  if (what === 'death') {
    note(e, out, t, p * 1.1, 0.12, lv * 0.04, 0.6);
    return;
  }
  // Alarm: hard 'tsik' ticks, quick and repeated.
  // Then the scold: a dry buzz it keeps up as long as its kind does.
  const ticks = v.manner.cries + 1;
  const gap = 0.6 / v.manner.waver;
  const scold = 0.12 + 0.05 * v.manner.cries;
  e.tone(out, 'sine', p * 1.05, t + ticks * gap, scold, lv * 0.012, { to: p * 0.92, tremolo: 0.9, tremoloRate: v.manner.waver * 4, attack: 0.01, hold: 0.7 });
  for (let i = 0; i < ticks; i++) {
    const tt = t + i * jit(gap, 0.06);
    e.tone(out, 'sine', p * 1.3, tt, 0.02, lv * 0.05, { from: p * 1.9, glide: 0.012, attack: 0.002 });
    e.burst(out, tt, 0.012, lv * 0.02, 'highpass', 5000, { q: 1 });
  }
}

/** A crow: harsh nasal caws, rough from fast flutter in the throat, a breathy edge on each. */
function caw(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number, rough: number): void {
  const p = jit(v.pitch, 0.06);
  const count = what === 'call' ? rint(2, 4) : what === 'death' ? 1 : rint(1, 3);
  let tt = t;
  for (let i = 0; i < count; i++) {
    const f = (what === 'hurt' ? p * rnd(1.2, 1.4) : p) * (i === count - 1 ? rnd(0.88, 0.95) : 1);
    const dur = jit(what === 'death' ? v.length * 1.8 : v.length, 0.15);
    const opts = { from: f * 0.92, glide: dur * 0.2, to: f * (what === 'death' ? 0.6 : rnd(0.78, 0.88)), tremolo: 0.45 + rough * 0.4, tremoloRate: rnd(55, 85), band: { freq: v.mouth, q: 3, to: v.mouth * 0.85 }, attack: 0.02 };
    e.tone(out, 'sawtooth', f, tt, dur, lv * 0.06, opts);
    e.tone(out, 'square', f * 1.01, tt, dur * 0.9, lv * 0.02, { ...opts, band: { freq: v.mouth * 1.7, q: 4 } });
    e.burst(out, tt, dur, lv * 0.05 * v.breath, 'bandpass', v.mouth * 1.4, { q: 2, attack: 0.02 });
    tt += dur + rnd(0.15, 0.4);
  }
}

/** A fox: short hoarse barks ('wow'), now and then the long eerie scream; a thin yelp when hurt. */
function bark(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number, rough: number): void {
  const p = jit(v.pitch, 0.06);
  if (what === 'call' && Math.random() < 0.35) {
    const dur = jit(0.8, 0.25);
    e.tone(out, 'sawtooth', p * 1.5, t, dur, lv * 0.05, { from: p * 1.1, glide: dur * 0.2, to: p * 1.05, vibrato: 0.03, vibratoRate: rnd(9, 13), tremolo: 0.4 + rough * 0.3, tremoloRate: rnd(45, 70), band: { freq: v.mouth * 1.3, q: 2.5 }, attack: 0.05, hold: 0.5 });
    e.burst(out, t, dur, lv * 0.04 * v.breath, 'bandpass', v.mouth * 1.6, { q: 1.5, attack: 0.05 });
    return;
  }
  const count = what === 'call' ? rint(2, 4) : 1;
  for (let i = 0; i < count; i++) {
    const tt = t + i * rnd(0.45, 0.8);
    const f = what === 'hurt' ? p * rnd(1.5, 1.8) : p;
    const dur = jit(what === 'death' ? 0.6 : what === 'hurt' ? 0.18 : v.length, 0.15);
    e.tone(out, 'sawtooth', f, tt, dur, lv * 0.06, { from: f * 0.75, glide: dur * 0.3, to: f * (what === 'death' ? 0.5 : 0.7), tremolo: 0.3 + rough * 0.5, tremoloRate: rnd(40, 70), band: { freq: v.mouth, q: 2.2, to: v.mouth * 0.7 }, attack: 0.012 });
    e.burst(out, tt, dur * 0.8, lv * 0.05 * v.breath, 'bandpass', v.mouth * 1.2, { q: 1.4, attack: 0.01 });
  }
}

/** A hare: silent but for a sniff, until hurt; then a piercing, wavering scream. */
function squeal(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number): void {
  const p = jit(v.pitch, 0.08);
  if (what === 'call') {
    e.burst(out, t, 0.05, lv * 0.02, 'bandpass', jit(3500, 0.2), { q: 2 });
    return;
  }
  const dur = what === 'death' ? jit(0.9, 0.2) : jit(0.32, 0.2);
  e.tone(out, 'triangle', p, t, dur, lv * 0.06, { from: p * 0.8, glide: 0.04, to: p * (what === 'death' ? 0.55 : 0.9), vibrato: rnd(0.05, 0.08), vibratoRate: rnd(9, 14), band: { freq: v.mouth, q: 2 }, attack: 0.015 });
  e.tone(out, 'sawtooth', p * 2, t, dur * 0.7, lv * 0.012, { to: p * 1.7, band: { freq: v.mouth * 2, q: 3 } });
  e.burst(out, t, dur, lv * 0.03, 'bandpass', v.mouth * 1.5, { q: 1.5 });
}

/** A horse: a shrill whinny shaking apart as it falls, a flutter of the lips after; a squeal when struck, a blown snort for a warning. */
function neigh(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number): void {
  const p = jit(v.pitch, 0.06);
  const snort = (at: number, k: number): void => {
    e.burst(out, at, jit(0.32, 0.2), lv * 0.2 * k, 'bandpass', jit(900, 0.15), { q: 0.8, to: 380, attack: 0.02 });
    for (let i = 0; i < 7; i++) e.burst(out, at + 0.05 + i * jit(0.036, 0.1), 0.02, lv * 0.12 * k * (1 - i * 0.1), 'lowpass', 420, { q: 1.5, attack: 0.003 });
  };
  if (what === 'growl' || (what === 'call' && Math.random() < 0.45)) {
    snort(t, 1);
    return;
  }
  const dur = jit(what === 'call' ? v.length : what === 'death' ? 1.2 : 0.42, 0.15);
  const f = what === 'call' ? p : p * rnd(1.15, 1.35);
  const opts = { from: f * 0.7, glide: dur * 0.18, to: f * (what === 'death' ? 0.35 : 0.5), vibrato: 0.075, vibratoRate: rnd(11, 14), tremolo: 0.55, tremoloRate: rnd(11, 14), attack: 0.04, hold: 0.55 };
  e.tone(out, 'sawtooth', f, t, dur, lv * 0.06, { ...opts, band: { freq: v.mouth, q: 1.6, to: v.mouth * 0.6 } });
  e.tone(out, 'triangle', f * 2, t, dur * 0.8, lv * 0.02, { ...opts, from: f * 1.4, to: f * 1.05 });
  e.burst(out, t, dur, lv * 0.03, 'bandpass', v.mouth * 1.5, { q: 1.2, attack: 0.06, to: v.mouth * 0.7 });
  if (what === 'call') snort(t + dur * 0.95, 0.6);
}

/** A bear: a deep roar opening and closing with its jaws, all breath and gravel; huffs when it only wants you gone. */
function roar(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number, rough: number): void {
  const p = jit(v.pitch, 0.08);
  if (what === 'growl' || what === 'call') {
    for (let i = 0, n = what === 'growl' ? rint(2, 3) : rint(1, 2); i < n; i++) {
      const at = t + i * jit(0.42, 0.15);
      e.burst(out, at, 0.26, lv * 0.1, 'bandpass', v.mouth * 0.9, { q: 1, to: v.mouth * 0.45, attack: 0.05 });
      e.tone(out, 'sawtooth', p * 0.55, at, 0.3, lv * 0.06, { to: p * 0.45, tremolo: 0.8, tremoloRate: rnd(24, 34), band: { freq: v.mouth * 0.6, q: 1.5 }, attack: 0.05 });
    }
    return;
  }
  const dur = jit(what === 'death' ? v.length * 1.5 : what === 'hurt' ? v.length * 0.45 : v.length * 0.75, 0.15);
  const opts = { from: p * 0.7, glide: dur * 0.25, to: p * (what === 'death' ? 0.4 : 0.65), tremolo: 0.4 + rough * 0.4, tremoloRate: rnd(28, 42), attack: 0.06, hold: 0.5 };
  e.tone(out, 'sawtooth', p, t, dur, lv * 0.1, { ...opts, band: { freq: v.mouth, q: 1.3, to: v.mouth * 0.5 } });
  e.tone(out, 'square', p * 0.51, t, dur, lv * 0.04, { ...opts, from: p * 0.36, to: p * 0.3, band: { freq: v.mouth * 0.5, q: 1.2 } });
  e.burst(out, t, dur, lv * 0.08, 'bandpass', v.mouth * 1.4, { q: 0.8, to: v.mouth * 0.6, attack: 0.08 });
}

/** Something wet and wrong: breath dragged in through a throat not made for it, a gurgle under it, and a thin whine that slides the wrong way. */
function rasp(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number): void {
  const p = jit(v.pitch, 0.1);
  const quick = what === 'attack' || what === 'hurt';
  const dur = jit(quick ? 0.4 : what === 'death' ? 1.7 : v.length, 0.2);
  // Drawn in, so it swells to its end instead of dying away.
  e.burst(out, t, dur, lv * 0.08, 'bandpass', v.mouth * 0.7, { q: 2.5, to: v.mouth * 1.5, attack: dur * 0.8, hold: 0.85 });
  for (let i = rint(4, 7) * (quick ? 1 : 2); i > 0; i--) e.tone(out, 'sine', rnd(130, 260), t + rnd(0, dur), rnd(0.03, 0.07), lv * 0.05, { to: rnd(320, 560), attack: 0.004 });
  e.tone(out, 'sawtooth', p * (quick ? 3 : 2.2), t + dur * 0.25, dur * 0.75, lv * (quick ? 0.04 : 0.014), { from: p * 1.8, glide: dur * 0.5, to: p * (what === 'death' ? 1.2 : 3.6), vibrato: 0.03, vibratoRate: rnd(17, 23), band: { freq: v.mouth * 2, q: 5 }, attack: dur * 0.3 });
}

/** Hard hollow clicks in the dark, counting faster as it makes something out; struck, they run together into a grate. */
function click(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number): void {
  const n = what === 'call' ? rint(3, 6) : what === 'growl' ? rint(8, 12) : rint(14, 22);
  let gap = what === 'call' ? rnd(0.18, 0.3) : what === 'growl' ? 0.09 : 0.026;
  let tt = t;
  for (let i = 0; i < n; i++) {
    const f = jit(v.pitch, 0.05) * (what === 'death' ? 1 - (i / n) * 0.5 : 1);
    e.tone(out, 'sine', f, tt, 0.022, lv * 0.09, { to: f * 0.55, attack: 0.001 });
    e.burst(out, tt, 0.014, lv * 0.1, 'bandpass', f * 1.9, { q: 4, attack: 0.001 });
    tt += gap;
    gap *= what === 'growl' ? 0.86 : what === 'death' ? 1.12 : 0.97;
  }
}

/** Nothing in its throat to cry with (sharks and fish): its jaws clapping shut, and its whole length beating the water; dying, slower and slower. */
function thrash(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number): void {
  const f = jit(v.pitch, 0.12);
  if (what === 'attack') {
    e.burst(out, t, 0.22, lv * 0.12, 'bandpass', f * 1.3, { q: 0.8, to: f * 2.4, attack: 0.12 });
    for (const at of [0.17, 0.17 + rnd(0.02, 0.04)]) {
      e.burst(out, t + at, 0.03, lv * 0.2, 'bandpass', v.mouth * rnd(1.6, 2.2), { q: 2, attack: 0.001 });
      e.burst(out, t + at, 0.09, lv * 0.2, 'lowpass', f * 0.7, { attack: 0.002 });
    }
    return;
  }
  const beats = what === 'death' ? rint(5, 7) : what === 'hurt' ? rint(2, 4) : 1;
  let tt = t;
  let gap = what === 'death' ? 0.12 : 0.1;
  for (let i = 0; i < beats; i++) {
    const k = lv * rnd(0.12, 0.2) * (what === 'death' ? 1 - i / (beats + 2) : 1);
    e.burst(out, tt, jit(0.12, 0.2), k, 'bandpass', f * rnd(1.1, 1.8), { q: 0.7, to: f * 0.6, attack: 0.008 });
    e.burst(out, tt, 0.08, k * 0.8, 'lowpass', f * 0.55, { attack: 0.004 });
    for (let d = rint(2, 5); d > 0; d--) e.burst(out, tt + rnd(0.05, 0.3), 0.015, k * rnd(0.2, 0.5), 'bandpass', rnd(1500, 3800), { q: 2.5, attack: 0.001 });
    tt += gap * rnd(0.8, 1.3);
    if (what === 'death') gap *= 1.35;
  }
  // Air let go under it, bubbling up.
  for (let i = rint(3, 6); i > 0; i--) e.tone(out, 'sine', rnd(220, 480), tt + rnd(0, 0.35), rnd(0.04, 0.08), lv * 0.045, { to: rnd(600, 1000), attack: 0.004 });
}

const OWN = { neigh, roar, rasp, click, thrash, creak, chitter } as const;

/** True when this gesture is one of the wild calls played here. */
export function isWild(g: VoiceProfile['gesture']): boolean {
  return g === 'chirp' || g === 'caw' || g === 'bark' || g === 'squeal' || g in OWN;
}

export function wildCall(e: AudioEngine, out: Out, t: number, v: VoiceProfile, what: Utterance, lv: number, rough: number): void {
  if (v.gesture in OWN) {
    OWN[v.gesture as keyof typeof OWN](e, out, t, v, what, lv, rough);
    return;
  }
  // Birds and hares do not snarl: a growl or a strike is an alarm instead.
  const w: Utterance = (what === 'growl' || what === 'attack') && v.gesture !== 'bark' ? 'hurt' : what;
  if (v.gesture === 'chirp') chirp(e, out, t, v, w, lv);
  else if (v.gesture === 'caw') caw(e, out, t, v, w, lv, rough);
  else if (v.gesture === 'bark') bark(e, out, t, v, w, lv, rough);
  else squeal(e, out, t, v, w, lv);
}

/**
 * Wingbeats of something that flies, by its weight: small birds whirr fast and light, big ones beat slow
 * and deep. `rise` > 0 swells the flurry (lifting off), < 0 fades it (settling).
 */
export function wings(e: AudioEngine, out: Out, t: number, mass: number, seconds: number, level: number, rise = 0): void {
  const m = Math.max(0.02, mass);
  const rate = clamp(5 * Math.pow(0.5 / m, 0.45), 2.5, 22) * jit(1, 0.08);
  const f = clamp(700 * Math.pow(0.5 / m, 0.12), 250, 1400);
  const beats = Math.max(1, Math.round(seconds * rate));
  const len = Math.min(0.12, 0.75 / rate);
  for (let i = 0; i < beats; i++) {
    const k = beats > 1 ? i / (beats - 1) : 0;
    const shape = rise > 0 ? 1 - k * 0.6 : rise < 0 ? 0.4 + k * 0.6 : 1;
    const tt = t + i / rate + rnd(-0.008, 0.008);
    const lv = level * shape * jit(1, 0.2);
    e.burst(out, tt, len, lv, 'bandpass', f * jit(1, 0.15), { q: 0.9, to: f * 0.6, attack: len * 0.35 });
    if (m > 0.2) e.burst(out, tt, len * 1.2, lv * 0.6, 'lowpass', 220 * jit(1, 0.1), { attack: len * 0.3 });
  }
}
