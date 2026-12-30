// Blows, steps, swings and creaks: performed from the recipe of whatever stuff is struck (timbres.ts), shaped by its size, state and where on it the blow lands
import type { DamageKind, ThingDef } from '../../types';
import type { AudioEngine } from '../engine';
import { voiced } from './timbres';
import { clamp, jit, rint, rnd, stable } from './vary';


/** Heavier things sound lower: 40 kg is ×1, a 300 kg campfire stone ×0.6, a 2 kg torch ×1.9. */
function massPitch(mass: number): number {
  return clamp(Math.pow(Math.max(0.2, mass) / 40, -0.22), 0.55, 2);
}

/** A body as the ear knows it (made by audio/struck.ts): what stuff it is, which one of its kind, and the state it is in. */
export interface Struck {
  /** Sound class. */
  cls: string;
  /** The names its stuff goes by, from the general to the particular ("metal", "steel"). */
  names?: readonly string[];
  mass?: number;
  /** A seed of its own: this blade never sounds quite like the next one. */
  own?: number;
  /** 0 sound .. 1 about to give: its ring dies and cracks buzz. */
  worn?: number;
  /** 0 dry .. 1 soaked: dull, with a slap. */
  wet?: number;
  /** 0 .. 1 frozen through: hard and brittle bright. */
  cold?: number;
  /** An empty space inside it: how wide (m), and how full of goods (0..1). */
  hollow?: { wide: number; full: number };
}

const asStruck = (what: string | Struck): Struck => (typeof what === 'string' ? { cls: what } : what);

/** Where along a body the last blow fell, 0..1: the next always lands somewhere else, so no two running ring alike. */
let spot = 0.3;
const nextSpot = (): number => (spot = (spot + 0.382 + rnd(-0.1, 0.1)) % 1);

export interface StrikeOpts {
  /** 0..1 how hard. */
  strength: number;
  /** Kilos, when not the struck body's own. */
  mass?: number;
  /** What did the striking, if anything: edges ring and swish, points click, clubs thump. */
  weapon?: DamageKind;
  /** 0..1 how much its ring is choked: gripped in a fist, pressed against what it hit. */
  damp?: number;
  /** Breaking apart: lots more debris. */
  breaks?: boolean;
}

export function strike(e: AudioEngine, out: AudioNode, t: number, what: string | Struck, o: StrikeOpts): void {
  const b = asStruck(what);
  const r = voiced(b.cls, b.names);
  const own = (slot: number, by: number): number => (b.own === undefined ? 1 : 1 + by * stable(b.own, slot));
  const s = clamp(o.strength, 0.05, 1);
  const mass = o.mass ?? b.mass ?? 20;
  const worn = b.worn ?? 0;
  const wet = Math.max(b.wet ?? 0, r.wet);
  const cold = b.cold ?? 0;
  const mp = massPitch(mass) * jit(1, 0.05) * own(0, 0.1) * (1 - worn * 0.12);
  // Harder blows are brighter, not only louder; damp dulls, frost sharpens.
  const bright = (0.8 + s * 0.4) * (1 - wet * 0.3) * (1 + cold * 0.35) * own(1, 0.1);
  const L = (0.06 + s * 0.24) * (r.gain ?? 1);
  // A coin or a buckle has little to ring with: its ring is short and thin beside a blade's.
  const small = clamp(Math.pow(mass / 4, 0.35), 0.3, 1);
  // The mass of the thing: a dull noise thump with only a quick drop in pitch (a long glide sounds like a toy).
  if (r.thud > 0) {
    e.burst(out, t, (0.07 + s * 0.1) * jit(1, 0.2), L * 0.8 * jit(1, 0.2), 'lowpass', r.thud * mp * 3, { q: 0.8, to: r.thud * mp * 1.5 });
    e.tone(out, 'sine', r.thud * mp, t, 0.05 + s * 0.08, L * 0.4, { from: r.thud * mp * 1.25, glide: 0.012 });
  }
  e.burst(out, t, (0.04 + s * 0.1) * jit(1, 0.25), L * jit(1, 0.12), r.noise.type, r.noise.freq * mp * bright * jit(1, 0.1), { q: r.noise.q, to: r.noise.to, attack: 0.001 });
  if (r.partials.length) {
    // Inharmonic modes; soft blows barely wake the high ones, and long-ringing stuff beats against a twin.
    const base = r.ring * mp * jit(1, 0.03);
    const at = nextSpot();
    r.partials.forEach((m, i) => {
      const f = base * m * own(3 + i, 0.03) * jit(1, 0.006);
      if (f > 16000) return;
      // A blow on a place where a mode stands still hardly wakes it.
      const woken = 0.25 + 0.95 * Math.abs(Math.sin(Math.PI * (i + 1) * (0.12 + at * 0.76)));
      const decay = (r.ringDecay * small * (0.6 + s * 0.6) * jit(1, 0.15) * own(2, 0.25) * (1 - (o.damp ?? 0)) * (1 - worn * 0.75) * (1 - wet * 0.45) * (1 + cold * 0.3)) / Math.sqrt(m) + 0.03;
      const lv = ((L * 0.35 * small) / m) * (m > 2 ? s * bright : 1) * woken;
      e.tone(out, 'sine', f, t, decay, lv, { attack: 0.001 });
      if (r.ringDecay > 0.5) e.tone(out, 'sine', f * (1 + 0.004 * own(8, 0.6)), t, decay * 0.8, lv * 0.5, { attack: 0.001 });
    });
  }
  if (b.hollow) {
    // The air inside answers: a boom when it is empty, choked to a thud by what fills it.
    const hz = clamp(75 / Math.max(0.15, b.hollow.wide), 70, 420) * own(9, 0.08);
    const empty = 1 - b.hollow.full;
    e.burst(out, t + 0.004, 0.1 + 0.16 * empty, L * (0.5 + empty * 0.9), 'bandpass', hz, { q: 2 + empty * 6, attack: 0.004 });
    if (b.hollow.full > 0.05) for (let i = rint(1, 3); i > 0; i--) e.burst(out, t + rnd(0.03, 0.16), 0.03, L * rnd(0.1, 0.3) * (0.4 + b.hollow.full), 'bandpass', rnd(500, 1500), { q: 2, attack: 0.002 });
  }
  if (worn > 0.4 && r.partials.length) {
    // Cracked or loosened: its halves buzz against each other after the blow.
    const n = rint(2, 4);
    for (let i = 0; i < n; i++) e.burst(out, t + 0.012 + i * rnd(0.011, 0.022), 0.012, (L * (worn - 0.25) * 0.9) / (i + 1), 'bandpass', r.ring * mp * rnd(1.4, 2.6), { q: 3, attack: 0.001 });
  }
  if (wet > 0.3) e.burst(out, t + 0.004, 0.09, L * wet * 0.55, 'bandpass', rnd(550, 950), { q: 1.3, to: 320 });
  if (o.weapon === 'cut') e.burst(out, t, 0.08, L * 0.4, 'highpass', rnd(3500, 5000), { to: 7000 });
  else if (o.weapon === 'pierce') e.burst(out, t, 0.025, L * 0.5, 'bandpass', rnd(2200, 3200), { q: 4 });
  else if (o.weapon === 'blunt') e.burst(out, t, 0.12, L * 0.6, 'lowpass', 180 * mp, { q: 1.2, to: 90 * mp });
  // What is cracked already sheds more.
  const bits = r.debris === 0 ? 0 : o.breaks ? rint(r.debris * 2, r.debris * 3) : s > 0.5 - worn * 0.4 ? rint(0, Math.round(r.debris * (1 + worn))) : 0;
  const tinkles = r.partials.length > 0 && r.ringDecay > 0.1;
  for (let i = 0; i < bits; i++) {
    // Each piece lands, then bounces a time or two, each bounce quicker and quieter.
    let tt = t + rnd(0.01, o.breaks ? 0.35 : 0.15);
    let gap = rnd(0.05, 0.14);
    let lv = L * rnd(0.2, 0.45);
    const f = rnd(r.debrisBand[0], r.debrisBand[1]);
    for (let b = o.breaks ? rint(1, 3) : 1; b > 0; b--) {
      if (tinkles) e.tone(out, 'sine', f * jit(1, 0.03), tt, rnd(0.03, 0.09), lv * 0.3, { attack: 0.001 });
      e.burst(out, tt, rnd(0.01, 0.04), lv, 'bandpass', f * jit(1, 0.1), { q: rnd(2, 5), attack: 0.001 });
      tt += gap;
      gap *= 0.6;
      lv *= 0.5;
    }
  }
  if (o.breaks) e.burst(out, t, 0.3, L * 0.6, 'lowpass', 300 * mp);
}

export interface StepOpts {
  level: number;
  mass: number;
  /** 0..1 how wet the ground is: soft ground squelches, hard ground slaps. */
  wet: number;
  /** Alternates for left and right feet. */
  foot: 0 | 1;
  /** Speed against the walker's own walking speed: 1 walks, ~1.7 sprints, ~0.5 creeps behind a raised guard. */
  pace?: number;
  /** What it walks on (ThingDef.tread); none = a foot or a boot. */
  tread?: ThingDef['tread'];
  /** The walker's own seed: how heavy on the heel, how it rolls its foot, how even its feet are. */
  own?: number;
  /** Kilos carried over its own weight: the foot stays down longer. */
  load?: number;
  /** 0..1 iron on its feet: nails tick on hard ground. */
  shod?: number;
  /** A bad leg: one foot is set down light and dragged. */
  lame?: boolean;
}

/** What a foot of each kind does to a step: how loud it is, how slowly it is laid down, and the hard clop of horn on hard ground (its dull thump on soft). */
const TREADS: Readonly<Record<NonNullable<ThingDef['tread']> | 'foot', { level: number; ease: number; clop: number }>> = {
  foot: { level: 1, ease: 1, clop: 0 },
  paw: { level: 0.5, ease: 2.5, clop: 0 },
  hoof: { level: 0.9, ease: 0.6, clop: 0.9 },
};

/** How pace changes a step: louder by pace^`loud`, brighter and snappier by `bright` per unit of pace, within `range`. */
const PACE = { loud: 0.7, bright: 0.18, range: [0.4, 1.8] as const };

/** One footstep on this ground by something of this weight: heel, then the roll onto the ball of the foot, in the walker's own manner. */
export function step(e: AudioEngine, out: AudioNode, t: number, ground: string | Struck, o: StepOpts): void {
  const b = asStruck(ground);
  const r = voiced(b.cls, b.names);
  const own = (slot: number, by: number): number => (o.own === undefined ? 1 : 1 + by * stable(o.own, slot));
  const wet = Math.max(o.wet, r.wet);
  const cold = b.cold ?? 0;
  const pace = clamp(o.pace ?? 1, PACE.range[0], PACE.range[1]);
  const lift = 1 + (pace - 1) * PACE.bright;
  const load = Math.min(1, (o.load ?? 0) / Math.max(20, o.mass * 0.6));
  const drags = o.lame === true && o.foot === 1;
  const uneven = 0.03 * own(0, 0.9);
  const mp = massPitch(o.mass) * (o.foot ? 1 + uneven : 1 - uneven) * jit(1, 0.06) * lift * own(1, 0.2) * (1 - load * 0.12);
  const tread = TREADS[o.tread ?? 'foot'];
  const size = Math.sqrt(o.mass / 70);
  const v = o.level * tread.level * r.step.level * clamp(size, 0.15, 1.6) * Math.pow(pace, PACE.loud) * jit(1, 0.12) * (1 + load * 0.25) * (drags ? 0.6 : 1);
  const dur = r.step.dur * jit(1, 0.2) * (1 + load * 0.3) / Math.sqrt(mp) / lift;
  const type = r.noise.type === 'highpass' ? 'bandpass' : r.noise.type;
  // Runners come down on the ball of the foot, heel and ball nearly at once; the heavy-laden roll slowly.
  const roll = (rnd(0.035, 0.07) * clamp(size, 0.4, 1.3) * own(2, 0.5) * (1 + load * 0.5)) / Math.sqrt(pace);
  // No place in the ground is quite like the next: each fall finds its own hardness.
  const patch = jit(1, 0.14) * (1 + cold * 0.3);
  const heel = own(3, 0.45);
  for (const [at, lv] of [[0, heel], [roll, rnd(0.35, 0.65) * (2 - heel)]] as const) {
    e.burst(out, t + at, dur, v * lv, type, r.noise.freq * mp * patch * jit(1, 0.08), { q: r.noise.q, to: r.noise.to, attack: r.step.attack * tread.ease });
    if (r.thud > 0) e.burst(out, t + at, dur * 0.9, v * lv * rnd(0.4, 0.65), 'lowpass', r.thud * mp * 2.2, { q: 0.8 });
  }
  if (drags) e.burst(out, t + roll, jit(0.24, 0.2), v * 0.7, 'bandpass', r.noise.freq * 0.7 * patch, { q: 0.8, to: r.noise.freq * 0.45, attack: 0.05 });
  if (o.shod && r.partials.length > 0 && b.cls !== 'wood') {
    for (let i = rint(1, 2); i > 0; i--) e.burst(out, t + rnd(0, roll), 0.012, v * o.shod * rnd(0.3, 0.6), 'bandpass', rnd(3200, 5200), { q: 4, attack: 0.001 });
  }
  if (tread.clop > 0) {
    const hard = r.partials.length > 0;
    if (hard) e.tone(out, 'sine', jit(760, 0.08) * mp, t, 0.045, v * tread.clop * 0.5, { attack: 0.001, to: 560 * mp });
    e.burst(out, t, hard ? 0.03 : 0.08, v * tread.clop, hard ? 'bandpass' : 'lowpass', (hard ? 1250 : 190) * mp, { q: hard ? 3 : 1, attack: 0.001 });
  }
  // Only stuff that really rings (boards, metal, glass) sounds hollow underfoot.
  if (r.partials.length > 0 && r.ringDecay >= 0.08) e.tone(out, 'sine', r.ring * mp * jit(1, 0.12), t, Math.min(0.09, r.ringDecay), v * rnd(0.02, 0.16), { attack: 0.001 });
  for (let i = r.step.grit + (cold > 0.3 ? 3 : 0); i > 0; i--) {
    if (Math.random() < 0.3) continue;
    e.burst(out, t + rnd(0, dur + roll), rnd(0.006, 0.016), v * rnd(0.2, 0.45), 'bandpass', r.noise.freq * rnd(0.7, 1.7), { q: rnd(2, 4), attack: 0.001 });
  }
  if (b.cls === 'water') {
    for (let i = rint(0, 2); i > 0; i--) {
      const f = rnd(600, 1300);
      e.tone(out, 'sine', f, t + rnd(0.03, 0.15), 0.05, v * 0.2, { to: f * 1.6 });
    }
  } else if (wet > 0.3) {
    // Rain-soaked ground: a wet slap or squelch on top of the dry step.
    e.burst(out, t + 0.01, dur * 1.3, v * wet * 0.9, 'bandpass', rnd(600, 900), { q: 1.4, to: 300 });
  }
}

export interface SwingOpts {
  /** Metres of reach: longer weapons swish longer. */
  reach: number;
  /** Weapon speed multiplier: heavy weapons are slow and deep. */
  speed: number;
  level: number;
  /** The weapon's own seed: the note its edge finds in the air. */
  own?: number;
  /** 0..1 of its edge gone: nicks whistle. */
  worn?: number;
  /** 0 a round haft .. 1 a thin edge that sings. */
  edge?: number;
  /** Seconds until the blow lands: it goes by the ear just then. */
  lands?: number;
}

/** The whoosh of a blow through the air: pitch climbs as it comes at the ear and falls as it passes; heavy weapons push a low rush of air. */
export function swing(e: AudioEngine, out: AudioNode, t: number, o: SwingOpts): void {
  const dur = clamp((0.1 + o.reach * 0.07) / Math.max(0.4, o.speed), 0.1, 0.45) * jit(1, 0.12);
  t += Math.max(0, (o.lands ?? 0) - dur * 0.55);
  const own = (slot: number, by: number): number => (o.own === undefined ? 1 : 1 + by * stable(o.own, slot));
  const f = 400 * clamp(o.speed, 0.5, 1.6) * jit(1, 0.12) * own(0, 0.24);
  const peak = f * rnd(2.5, 3.5) * own(1, 0.25);
  const q = rnd(1.2, 2.2) * (0.8 + (o.edge ?? 0.3) * 0.8);
  const lv = o.level * jit(1, 0.1);
  e.burst(out, t, dur * 0.6, lv, 'bandpass', f, { q, to: peak, attack: dur * 0.5 });
  e.burst(out, t + dur * 0.5, dur * 0.6, lv * 0.75, 'bandpass', peak, { q, to: f * 0.8, attack: 0.01 });
  if (o.worn && o.worn > 0.4) e.burst(out, t + dur * 0.3, dur * 0.7, lv * (o.worn - 0.2) * 0.6, 'bandpass', peak * 2.1 * own(2, 0.2), { q: 12, to: peak * 1.5, attack: dur * 0.2 });
  if (o.speed < 1) e.burst(out, t, dur, lv * 0.6 * (1.2 - o.speed), 'lowpass', jit(280, 0.15), { attack: dur * 0.4 });
}

/** Its resonances let little of the buzz through: this brings a creak up beside the knock that goes with it. */
const CREAK = 2.2;

/** A stick-slip creak (hinge, lid, strained wood or rope): a buzz of slips whose rate wanders, through the wood's own ring. */
export function creak(e: AudioEngine, out: AudioNode, t: number, dur: number, level: number, rate = jit(60, 0.3), rise = rnd(0.7, 1.5), wood = 1100): void {
  const body = jit(wood, 0.12);
  level *= CREAK;
  const opts = { to: rate * rise, vibrato: rnd(0.08, 0.15), vibratoRate: rnd(2.5, 6), tremolo: rnd(0.4, 0.7), tremoloRate: rnd(6, 13), attack: dur * 0.15 };
  e.tone(out, 'sawtooth', rate, t, dur, level, { ...opts, band: { freq: body, q: 7, to: body * jit(1, 0.15) } });
  e.tone(out, 'sawtooth', rate * 1.01, t, dur, level * 0.5, { ...opts, band: { freq: body * 2.3, q: 9 } });
}

/** A bowstring let go: its slap on the stave and short low thrum, and with a shaft away its hiss (`power` 0..1 how far it was drawn). */
export function twang(e: AudioEngine, out: AudioNode, t: number, power: number, flew: boolean, level: number): void {
  const f = jit(92, 0.12) * (1 + power * 0.35);
  e.tone(out, 'triangle', f * 1.7, t, 0.2 + power * 0.08, level * (0.5 + power * 0.5), { to: f, tremolo: 0.55, tremoloRate: rnd(26, 38), attack: 0.003 });
  e.burst(out, t, 0.05, level * (0.6 + power * 0.6), 'bandpass', jit(1400, 0.2), { q: 1.4, to: 600, attack: 0.002 });
  e.burst(out, t, 0.08, level * 0.45, 'lowpass', jit(260, 0.15), { attack: 0.003 });
  if (flew) e.burst(out, t + 0.02, 0.16, level * (0.25 + power * 0.35), 'bandpass', jit(2600, 0.15), { q: 3, to: 1300, attack: 0.03 });
}

/** The next arrow set to the string: feathers whispering out of the quiver at `reach`, the nock's small dry click home at `set` (s from now). */
export function nockArrow(e: AudioEngine, out: AudioNode, t: number, reach: number, set: number, level: number): void {
  for (let i = 0; i < 3; i++) e.burst(out, t + reach + i * jit(0.045, 0.3), jit(0.05, 0.3), level * rnd(0.35, 0.7), 'bandpass', rnd(2400, 3800), { q: 1.1, to: rnd(1600, 2200), attack: 0.015 });
  e.burst(out, t + set, 0.018, level, 'bandpass', jit(2100, 0.1), { q: 3.5, to: 1300, attack: 0.001 });
  e.tone(out, 'triangle', jit(430, 0.1), t + set, 0.045, level * 0.5, { to: 260, attack: 0.001 });
}

/** A shaft gone in and left standing: the bite of its point (as `strike` gives it), then the shaft quivering. */
export function quiver(e: AudioEngine, out: AudioNode, t: number, level: number): void {
  e.tone(out, 'triangle', jit(68, 0.2), t + 0.01, jit(0.32, 0.2), level, { tremolo: 0.85, tremoloRate: rnd(17, 26), attack: 0.004 });
}
