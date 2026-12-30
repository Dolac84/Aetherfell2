import type { BrainDef, Content, ThingDef, ThingId } from '../../types';
import type { AudioEngine } from '../engine';
import { clamp, hashString, jit, rint, rnd, stable } from './vary';
import { isWild, wildCall } from './wildCalls';

/**
 * Creature voices, grown from the creature's own definition instead of picked from a list.
 *
 * - Body size (mass, height, width) sets the pitch: big animals are low, small ones high, squat
 *   bodies croak in pulses.
 * - Material sets the throat: soft-coated hides are breathy, bare flesh is clearer, stone grinds,
 *   metal rings, wood creaks.
 * - Behaviour sets the attitude, read from the brain's behaviour list: things that hunt snarl and
 *   call at night, things that avoid danger or graze tremble and call by day, things with a daily
 *   routine (villagers) murmur and never call out on their own.
 * - The optional `voice` word in the definition picks the gesture (a long howl, a bleat, a grunt);
 *   without it the behaviour chooses one.
 * - The definition id gives each species its own stable accent, the entity id makes each animal a
 *   little different, and every call is performed fresh with small random changes.
 *
 * A new creature therefore has a fitting voice with no audio code at all.
 */
export type Gesture = NonNullable<ThingDef['voice']>;

export type Utterance = 'call' | 'growl' | 'hurt' | 'death' | 'attack';

export interface VoiceProfile {
  gesture: Gesture;
  /** Fundamental in Hz for an ordinary call. */
  pitch: number;
  /** Centre of the mouth resonance in Hz. */
  mouth: number;
  /** 0..1 share of breath noise. */
  breath: number;
  /** 0..1 throat roughness. */
  rough: number;
  /** Pulses per second for croaking bodies (0 = smooth). */
  pulse: number;
  /** Its kind's manner of crying out: how many cries, where the pitch goes over one (× the start), how fast it wavers. */
  manner: { cries: number; bend: number; waver: number };
  /** 0..1 nervous trembling. */
  tremble: number;
  wave: OscillatorType;
  /** Seconds for an ordinary call. */
  length: number;
  /** Overall loudness. */
  loud: number;
  /** Extra loudness of its cries (hurt, death, attack) for its kind of call and its size: big beasts bellow, small ones squeak. */
  cry: number;
  /** Hunters call at night, timid things by day, villagers never call out on their own. */
  calls: 'night' | 'day' | 'never';
  /** How often it calls compared with others (songbirds chatter, wolves howl now and then). */
  chatty: number;
}

/**
 * Per gesture: base pitch, how steeply size lowers it, wave, mouth ratio, seconds per call, when it calls, and `cry`: dB
 * on its hurt, death and attack sounds. Measured, not guessed: each species rendered offline (loudest 400 ms, K-weighted),
 * trimmed so a 40 kg beast's cries sit near -39 dB and each doubling of size adds `CRY.perSize`. Re-measure after changing a gesture.
 */
const GESTURES: Readonly<Record<Gesture, { base: number; drop: number; wave: OscillatorType; mouth: number; length: number; calls?: VoiceProfile['calls']; chatty: number; cry: number }>> = {
  howl: { base: 430, drop: 1, wave: 'sine', mouth: 2.2, length: 1.7, chatty: 1, cry: -4 },
  bleat: { base: 520, drop: 1, wave: 'triangle', mouth: 3, length: 0.38, chatty: 1, cry: 5 },
  grunt: { base: 170, drop: 1, wave: 'sawtooth', mouth: 4, length: 0.26, chatty: 1, cry: 2 },
  chirp: { base: 3400, drop: 0.15, wave: 'sine', mouth: 1, length: 0.05, calls: 'day', chatty: 5, cry: 3 },
  caw: { base: 620, drop: 0.2, wave: 'sawtooth', mouth: 2.2, length: 0.3, calls: 'day', chatty: 2, cry: 3 },
  bark: { base: 420, drop: 1, wave: 'sawtooth', mouth: 2.5, length: 0.16, calls: 'night', chatty: 1, cry: 3 },
  bellow: { base: 210, drop: 1, wave: 'sawtooth', mouth: 3.4, length: 2.4, calls: 'night', chatty: 0.6, cry: 0 },
  neigh: { base: 760, drop: 0.45, wave: 'sawtooth', mouth: 2, length: 1.1, calls: 'day', chatty: 0.8, cry: -6 },
  roar: { base: 150, drop: 0.6, wave: 'sawtooth', mouth: 4.5, length: 1.3, calls: 'night', chatty: 0.4, cry: -7 },
  rasp: { base: 260, drop: 0.5, wave: 'sawtooth', mouth: 3.6, length: 0.9, calls: 'night', chatty: 0.7, cry: 0 },
  click: { base: 1500, drop: 0.15, wave: 'sine', mouth: 1.4, length: 0.5, calls: 'night', chatty: 1, cry: -8 },
  thrash: { base: 420, drop: 0.5, wave: 'sine', mouth: 1.8, length: 0.6, calls: 'never', chatty: 1, cry: 2 },
  creak: { base: 78, drop: 0.3, wave: 'triangle', mouth: 6, length: 0.9, calls: 'day', chatty: 1.6, cry: 0 },
  chitter: { base: 1150, drop: 0.2, wave: 'square', mouth: 2, length: 0.4, calls: 'night', chatty: 1.2, cry: 0 },
  squeal: { base: 700, drop: 1, wave: 'triangle', mouth: 1.5, length: 0.3, calls: 'never', chatty: 1, cry: -4.3 },
};

/** Cries grow by `perSize` dB for each doubling of body size (size = cube root of mass / 40 kg), within `range` (as a gain). */
const CRY = { perSize: 4, range: [0.5, 1.8] as const };

const speciesCache = new Map<ThingId, VoiceProfile | null>();

/** The species voice for a definition, or null for things that have no voice (barrels, bolts). */
export function speciesVoice(c: Content, id: ThingId, def: ThingDef): VoiceProfile | null {
  const hit = speciesCache.get(id);
  if (hit !== undefined) return hit;
  const v = buildVoice(c, id, def);
  speciesCache.set(id, v);
  return v;
}

function buildVoice(c: Content, id: ThingId, def: ThingDef): VoiceProfile | null {
  const brain = def.brain ? c.brains[def.brain] : undefined;
  if (!def.voice && !brain && !def.actor) return null;
  const temperament = attitude(brain, def.mind?.likes);
  const gesture: Gesture = def.voice ?? (def.actor?.swim ? 'thrash' : temperament === 'timid' ? 'bleat' : 'grunt');
  const seed = hashString(id);

  const { mass, height, radius } = def.body;
  const size = Math.cbrt(Math.max(0.5, mass) / 40);
  const squat = (radius * 2) / Math.max(0.1, height);
  const g = GESTURES[gesture];
  let pitch = (g.base / Math.pow(size, g.drop)) / (1 + Math.max(0, squat - 0.8) * 0.6);

  const mat = c.materials[def.material];
  const sound = mat?.sound ?? 'flesh';
  // A material that keeps the cold out is a coat of fur or feathers: breathier.
  const coated = (mat?.resist.cold ?? 1) < 1;
  let breath = coated ? 0.35 : 0.15;
  let rough = 0.1;
  let wave: OscillatorType = g.wave;
  if (sound === 'stone') {
    breath = 0.5;
    rough = 0.7;
    pitch *= 0.6;
    wave = 'sawtooth';
  } else if (sound === 'metal') {
    breath = 0.05;
    rough = 0.5;
    wave = 'square';
  } else if (sound === 'wood') {
    breath = 0.2;
    rough = 0.35;
    wave = 'triangle';
  } else if (sound === 'glass') {
    breath = 0.1;
    pitch *= 1.8;
    wave = 'sine';
  }

  let tremble = 0;
  let loud = 1;
  let calls: VoiceProfile['calls'] = 'never';
  if (temperament === 'hunter') {
    rough += 0.3;
    loud = 1.2;
    calls = 'night';
  } else if (temperament === 'timid') {
    pitch *= 1.15;
    tremble = 0.5;
    loud = 0.85;
    calls = 'day';
  } else if (temperament === 'villager') {
    rough += 0.05;
    loud = 0.8;
  }

  // Each species gets its own accent: a stable nudge from its id.
  pitch *= 1 + stable(seed, 1) * 0.1;
  const mouth = pitch * g.mouth * (1 + stable(seed, 2) * 0.3);
  const length = g.length * Math.sqrt(size) * (1 + stable(seed, 3) * 0.2);
  const pulse = squat > 1 && !isWild(gesture) ? (12 + 8 / size) * (1 + stable(seed, 4) * 0.15) : 0;

  return {
    gesture,
    pitch,
    mouth,
    breath: clamp(breath, 0, 1),
    rough: clamp(rough, 0, 1),
    pulse,
    manner: { cries: 1 + Math.floor((stable(seed, 5) + 1) * 1.5), bend: 0.95 * 1.6 ** stable(seed, 6), waver: 9 * 1.8 ** stable(seed, 7) },
    tremble,
    wave,
    length,
    loud,
    cry: Math.pow(10, g.cry / 20) * clamp(Math.pow(size, CRY.perSize / 6.02), CRY.range[0], CRY.range[1]),
    calls: g.calls ?? calls,
    chatty: g.chatty,
  };
}

/** What kind of creature a brain makes, judged by the behaviours it lists (a person's: those their kind likes). */
function attitude(brain: BrainDef | undefined, likes: Partial<Record<string, number>> | undefined): 'hunter' | 'timid' | 'villager' | undefined {
  if (!brain) return undefined;
  const has = (k: string): boolean => brain.behaviours.some((b) => b.do === k) && (!likes || (likes[k] ?? 0) > 0);
  if (has('hunt')) return 'hunter';
  if (has('routine')) return 'villager';
  if (has('avoid') || has('graze')) return 'timid';
  return undefined;
}

/** This particular animal: the species voice nudged by its entity id, the same every time. */
export function individual(v: VoiceProfile, entityId: number): VoiceProfile {
  return {
    ...v,
    pitch: v.pitch * (1 + stable(entityId, 11) * 0.07),
    mouth: v.mouth * (1 + stable(entityId, 12) * 0.1),
    length: v.length * (1 + stable(entityId, 13) * 0.12),
  };
}

/** Struck: one to three short cries in the manner of its kind, so a deer is never taken for a goat; the later ones fainter. */
function yelp(e: AudioEngine, out: AudioNode, t: number, v: VoiceProfile, p: number, lv: number, rough: number): void {
  const { bend, waver } = v.manner;
  // A croaker answers in croaks, drawn out and stuttering.
  const croaks = v.pulse > 0;
  // A barker lets out one long scream that breaks up in its throat, slower in a big one; a bleat holds its note.
  const breaks = v.gesture === 'bark';
  const cries = croaks ? 2 : breaks ? 1 : v.manner.cries;
  let tt = t;
  for (let i = 0; i < cries; i++) {
    const f = jit(p * 1.37, 0.04) * (1 - i * 0.06);
    const dur = (jit(clamp(v.length * 1.1, 0.16, 0.42), 0.05) / Math.sqrt(cries)) * (i ? 0.85 : 1.1) * (croaks ? 1.7 : breaks ? 2.4 : 1);
    const k = lv * (breaks ? 0.025 : 0.075) * 0.75 ** i;
    e.tone(out, v.wave, f, tt, dur, k, { from: f * (bend > 1 ? 0.8 : 1.2), glide: dur * 0.15, to: f * bend, vibrato: 0.02 + v.tremble * 0.08, vibratoRate: waver, tremolo: croaks ? 0.85 : breaks ? 0.7 : 0.15 + rough * 0.6, tremoloRate: croaks ? v.pulse * 1.4 : breaks ? clamp(v.pitch / 45, 7, 16) : waver * 4, band: { freq: v.mouth * 1.15, q: 2, to: v.mouth * (bend > 1 ? 1.4 : 0.75) }, attack: 0.012, ...(breaks ? { hold: 0.7 } : {}) });
    e.burst(out, tt, dur, k * (0.4 + v.breath * 1.4) * (breaks ? 2 : 1), 'bandpass', v.mouth * (breaks ? 2.2 : 1.5), { q: 1.3, to: v.mouth * bend, attack: 0.015, ...(breaks ? { hold: 0.7 } : {}) });
    tt += dur + jit(0.05, 0.12);
  }
}

/**
 * Performs one utterance. `heat` (0..1) is how worked up the moment is (a fight nearby): it makes
 * the throat rougher and the call louder.
 */
export function speak(e: AudioEngine, out: AudioNode, t: number, v: VoiceProfile, what: Utterance, level: number, heat = 0): void {
  const p = jit(v.pitch, 0.05);
  const lv = level * v.loud * 1.6 * (what === 'hurt' || what === 'death' || what === 'attack' ? v.cry : 1);
  const rough = clamp(v.rough + heat * 0.25, 0, 1);
  const breathAt = (dur: number, l: number, from: number, to: number): void => {
    if (v.breath > 0.02) e.burst(out, t, dur, l * v.breath * 1.6, 'bandpass', from, { q: 1.4, to, attack: Math.min(0.08, dur * 0.2) });
  };

  if (what === 'hurt' && (v.gesture === 'bleat' || v.gesture === 'grunt' || v.gesture === 'bark')) {
    yelp(e, out, t, v, p, lv, rough);
    return;
  }
  if (isWild(v.gesture)) {
    wildCall(e, out, t, v, what, lv, rough);
    return;
  }
  if (what === 'attack') {
    // A snap or snarl as it strikes: short, sharp, up from deep in the chest.
    const dur = jit(0.16, 0.3) * Math.sqrt(v.length / 0.3 + 0.4);
    e.tone(out, v.wave === 'sine' ? 'sawtooth' : v.wave, p * rnd(0.55, 0.75), t, dur, lv * 0.09, { from: p * rnd(0.9, 1.1), glide: dur * 0.3, tremolo: 0.4 + rough * 0.5, tremoloRate: rnd(20, 35), band: { freq: v.mouth * 0.8, q: 2 }, attack: 0.01 });
    breathAt(dur, lv * 0.07, v.mouth * 1.3, v.mouth * 0.7);
    return;
  }
  if (what === 'growl') {
    // Low and rolling, deep in the chest: every voice can growl.
    const dur = jit(0.55, 0.25) * Math.sqrt(v.length / 0.4 + 0.5);
    const f = p * rnd(0.22, 0.3);
    e.tone(out, 'sawtooth', f, t, dur, lv * 0.09, {
      from: f * rnd(1.15, 1.35),
      glide: dur * 0.4,
      tremolo: 0.5 + rough * 0.5,
      tremoloRate: rnd(18, 32),
      band: { freq: v.mouth * 0.45, q: 2 },
      attack: 0.04,
    });
    breathAt(dur, lv * 0.06, v.mouth * 0.6, v.mouth * 0.4);
    return;
  }

  switch (v.gesture) {
    case 'howl': {
      if (what === 'call') {
        const dur = jit(v.length, 0.2) * rnd(1.4, 2);
        const start = p * rnd(0.62, 0.75);
        const peak = p * rnd(0.95, 1.08);
        const end = p * rnd(0.72, 0.88);
        e.tone(out, v.wave, peak, t, dur, lv * 0.06, { from: start, glide: dur * rnd(0.2, 0.3), to: end, vibrato: rnd(0.008, 0.02), vibratoRate: rnd(4, 6), hold: 0.7, attack: 0.3 });
        e.tone(out, 'sine', peak * 2, t, dur, lv * 0.014, { from: start * 2, glide: dur * 0.25, to: end * 2, hold: 0.7, attack: 0.3 });
        breathAt(dur, lv * 0.02, v.mouth, v.mouth * 0.8);
        // Sometimes a second, shorter voice answers at a different pitch.
        if (Math.random() < 0.35) {
          const d2 = dur * rnd(0.5, 0.8);
          e.tone(out, v.wave, peak * rnd(1.1, 1.25), t + dur * rnd(0.3, 0.6), d2, lv * 0.035, { from: start * 1.15, glide: d2 * 0.3, to: end * 1.1, hold: 0.6, attack: 0.25 });
        }
      } else if (what === 'hurt') {
        const yelps = rint(1, 2);
        for (let i = 0; i < yelps; i++) {
          const tt = t + i * rnd(0.12, 0.18);
          const f = p * rnd(1.3, 1.6);
          e.tone(out, v.wave, f, tt, rnd(0.12, 0.2), lv * 0.08, { from: f * 1.25, glide: 0.02, to: f * 0.65, band: { freq: v.mouth * 1.2, q: 1.5 } });
        }
        breathAt(0.15, lv * 0.05, v.mouth * 1.5, v.mouth);
      } else {
        const dur = jit(0.75, 0.2);
        e.tone(out, 'sawtooth', p * 0.8, t, dur, lv * 0.07, { from: p * 1.2, glide: 0.05, to: p * 0.3, vibrato: 0.04, vibratoRate: rnd(7, 10), band: { freq: v.mouth, q: 1.2, to: v.mouth * 0.5 } });
        breathAt(dur, lv * 0.05, v.mouth, v.mouth * 0.4);
      }
      return;
    }
    case 'bleat': {
      const dur = what === 'call' ? jit(v.length, 0.2) : what === 'hurt' ? jit(v.length * 0.6, 0.2) : jit(v.length * 1.3, 0.2);
      const f = what === 'hurt' ? p * rnd(1.15, 1.35) : what === 'death' ? p * 0.95 : p;
      const to = what === 'death' ? f * 0.5 : f * rnd(0.82, 0.95);
      e.tone(out, v.wave, f, t, dur, lv * 0.07, {
        to,
        vibrato: 0.04 + v.tremble * 0.05,
        vibratoRate: rnd(6.5, 9),
        tremolo: 0.3 + v.tremble * 0.4,
        tremoloRate: rnd(6.5, 9),
        band: { freq: v.mouth, q: 1.6 },
      });
      e.tone(out, 'sine', f * 2.01, t, dur * 0.8, lv * 0.015, { to: to * 2 });
      breathAt(dur, lv * 0.04, v.mouth * 1.3, v.mouth);
      if (what === 'call' && Math.random() < 0.4) speak(e, out, t + dur + rnd(0.08, 0.2), v, 'hurt', level * 0.5);
      return;
    }
    default: {
      const count = what === 'call' && v.pulse > 0 ? rint(1, 3) : 1;
      const dur = what === 'death' ? jit(v.length * 2.6, 0.2) : what === 'hurt' ? jit(v.length * 0.7, 0.2) : jit(v.length, 0.2);
      for (let i = 0; i < count; i++) {
        const tt = t + i * (dur + rnd(0.06, 0.16));
        const f = (what === 'hurt' ? p * rnd(1.2, 1.45) : p) * (i === count - 1 && count > 1 ? 0.9 : 1);
        const to = what === 'death' ? f * 0.45 : f * rnd(0.75, 0.9);
        e.tone(out, v.wave, f, tt, dur, lv * 0.06, {
          from: f * rnd(1.05, 1.2),
          glide: dur * 0.3,
          to,
          tremolo: v.pulse > 0 ? 0.85 : rough * 0.4,
          tremoloRate: v.pulse > 0 ? v.pulse * rnd(0.9, 1.1) : rnd(25, 40),
          band: { freq: v.mouth, q: 2.5, to: v.mouth * 0.75 },
          attack: 0.015,
        });
        breathAt(dur, lv * 0.04, v.mouth * 1.2, v.mouth * 0.7);
      }
      return;
    }
  }
}
