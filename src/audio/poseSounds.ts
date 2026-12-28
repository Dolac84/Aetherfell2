// What a body does with itself, heard as it changes, read from state: a guard brought up, crouching, lying down and getting up, into the saddle and out, a load taken up, a cart hitched, a scroll read, and worn metal at every step
import type { Entity, SimState } from '../types';
import { CONTENT, itemDef, thingDef } from '../content';
import { lyingOf } from '../sim/rest';
import type { AudioEngine } from './engine';
import type { GameAudio } from './gameAudio';
import { asItem } from './struck';
import { creak, jingle, jit, leather, rnd, rustle, strike } from './sfx';
import { bodiesNear } from '../nearby';

/** Heard this far off (m), looked over this often (s); your own are close at the ear, others' a little louder at their own spot. */
const POSE = { far: 16, look: 0.1, mine: 0.06, other: 0.1, jingle: 0.09 };
/** Reading a page aloud under the breath: a syllable this often (s), rising to where it lets go. */
const READ = { every: 0.34, level: 0.028 };

interface Was {
  guard: boolean;
  crouch: boolean;
  lying: boolean;
  seat: number | undefined;
  held: number | null;
  tow: number | null;
  knelt: boolean;
}

/** Kilos of hard metal worn: what clinks as they move. */
function plated(o: Entity): number {
  let kg = 0;
  for (const id of Object.values(o.worn ?? {})) {
    const it = itemDef(CONTENT, id);
    if ((it?.look?.plate ?? 0) > 0.5) kg += it?.weight ?? 1;
  }
  return kg;
}

/** The harness of someone in metal, at each step they take. */
export function clink(e: AudioEngine, out: AudioNode, t: number, o: Entity | undefined, pace: number): void {
  const kg = o ? plated(o) : 0;
  if (kg > 0) jingle(e, out, t + rnd(0.01, 0.05), kg, POSE.jingle * Math.min(1.5, 0.5 + pace * 0.5));
}

export class PoseSounds {
  private was = new Map<number, Was>();
  private read = new Map<number, number>();
  private timer = 0;

  update(a: GameAudio, state: SimState, me: Entity, dt: number): void {
    const e = a.e;
    this.timer -= dt;
    if (!e || this.timer > 0) return;
    this.timer = POSE.look;
    const seen = new Map<number, Was>();
    for (const o of bodiesNear(state, me.pos.x, me.pos.y, POSE.far)) {
      const act = o.actor;
      if (!act || o.dead || Math.abs(o.pos.x - me.pos.x) > POSE.far || Math.abs(o.pos.y - me.pos.y) > POSE.far) continue;
      const now: Was = {
        guard: act.guard !== null, crouch: act.crouch === true, lying: lyingOf(o) !== undefined && lyingOf(o) !== null, seat: o.seat, held: act.holding, tow: act.towing ?? null, knelt: o.ai?.yielded !== undefined,
      };
      seen.set(o.id, now);
      const was = this.was.get(o.id);
      if (was) this.change(a, e, state, o, was, now, o === me);
      this.reading(a, e, o, o === me);
    }
    this.was = seen;
    for (const id of this.read.keys()) if (!seen.has(id)) this.read.delete(id);
  }

  private change(a: GameAudio, e: AudioEngine, state: SimState, o: Entity, was: Was, now: Was, mine: boolean): void {
    if (was.guard === now.guard && was.crouch === now.crouch && was.lying === now.lying && was.seat === now.seat && was.held === now.held && was.tow === now.tow && was.knelt === now.knelt) return;
    const out = mine ? e.sfx : a.at(o.pos.x, o.pos.y, POSE.far, o.z + 0.9, 0.6);
    if (!out) return;
    const t = e.now;
    const L = mine ? POSE.mine : POSE.other;
    const big = Math.min(1.5, Math.sqrt(thingDef(CONTENT, o.def).body.mass / 70));
    const kg = plated(o);
    const shift = (k: number, dur: number): void => {
      rustle(e, out, t, L * k * big, dur);
      if (kg > 0) jingle(e, out, t + 0.04, kg, POSE.jingle * k);
    };
    if (now.guard && !was.guard) {
      // What is held comes up into both hands: cloth, a grip closing, the thing itself taking the knock.
      const it = act(o) ? itemDef(CONTENT, act(o) ?? '') : undefined;
      shift(0.8, 0.12);
      strike(e, out, t + 0.07, it ? asItem(act(o)) : 'flesh', { strength: mine ? 0.1 : 0.14, mass: Math.max(1.5, (it?.weight ?? 1) * 3) });
    } else if (was.guard !== now.guard) shift(0.45, 0.14);
    if (was.crouch !== now.crouch) shift(0.7, 0.2);
    if (was.lying !== now.lying) {
      shift(1.3, 0.5);
      if (now.lying) e.burst(out, t + 0.4, 0.3, L * 1.4, 'lowpass', jit(240, 0.15), { attack: 0.03 });
      const bed = (o.player?.rest ?? o.ai?.asleep)?.bed;
      if (now.lying && bed !== null && bed !== undefined) creak(e, out, t + 0.4, jit(0.4, 0.2), 0.02, jit(75, 0.2));
    }
    if (was.seat !== now.seat && (thingDef(CONTENT, state.entities.get(now.seat ?? was.seat ?? -1)?.def ?? o.def).saddle)) {
      shift(1, 0.25);
      leather(e, out, t + 0.12, L * 0.8);
      if (now.seat !== undefined) e.burst(out, t + 0.1, 0.12, L * 1.8, 'lowpass', 260, { attack: 0.004 });
    }
    if (now.held !== null && was.held === null) {
      const load = state.entities.get(now.held);
      shift(1, 0.3);
      if (load) strike(e, out, t + 0.05, a.thing(load), { strength: 0.16 });
      a.say(o, 'effort', mine ? 0.35 : 0.6, POSE.far);
    }
    if (was.tow !== now.tow) {
      // The pole dropped into its iron, or let go.
      strike(e, out, t, 'wood', { strength: 0.35, mass: 30 });
      strike(e, out, t + 0.09, 'metal', { strength: now.tow !== null ? 0.25 : 0.15, mass: 3 });
    }
    if (now.knelt && !was.knelt) {
      shift(1.2, 0.3);
      for (const at of [0.12, 0.26]) e.burst(out, t + at, 0.12, L * 2, 'lowpass', jit(210, 0.2), { attack: 0.004 });
      a.say(o, 'gasp', 1, POSE.far);
    }
  }

  /** A page that leads somewhere, read out: words muttered under the breath over a tone that climbs until it takes hold. */
  private reading(a: GameAudio, e: AudioEngine, o: Entity, mine: boolean): void {
    const u = o.actor?.using;
    const def = u ? itemDef(CONTENT, u.item) : undefined;
    if (!u || !def?.channel || def.category === 'food' || def.category === 'potion') {
      this.read.delete(o.id);
      return;
    }
    if (e.now < (this.read.get(o.id) ?? 0)) return;
    this.read.set(o.id, e.now + jit(READ.every, 0.25));
    const out = mine ? e.sfx : a.at(o.pos.x, o.pos.y, POSE.far, o.z + 1.4, 0.8);
    if (!out) return;
    const k = Math.min(1, u.t / def.channel);
    const f = 196 * Math.pow(2, k);
    e.tone(out, 'sine', f, e.now, 0.9, READ.level * (0.3 + k), { attack: 0.2, hold: 0.4 });
    e.tone(out, 'sine', f * 1.5, e.now, 0.9, READ.level * k * 0.8, { attack: 0.25, hold: 0.4 });
    e.burst(out, e.now, 0.8, READ.level * (0.4 + k * 1.6), 'bandpass', 500 + 1500 * k, { q: 1.6, attack: 0.25 });
    if (!(k > 0.85)) e.burst(out, e.now + rnd(0, 0.1), rnd(0.06, 0.14), READ.level * 1.4, 'bandpass', rnd(500, 1700), { q: 3, attack: 0.02 });
  }
}

const act = (o: Entity): string | null => o.actor?.weapon ?? null;
