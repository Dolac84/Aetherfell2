// A spell shown working, on a loop: when each rune is touched, and its casting, flight and bursts in their true speeds and sizes (the runebook's left page draws it, the sound follows it)
import type { Content, RuneId, SpellDef, SpellId } from '../types';
import { TICK_RATE } from '../types';
import { spellFor } from './spellcraft';

/** Seconds: the first rune touched, one more every `step` (all of them within `most`), the whole line left standing `stand`; the spell's flight, a glyph's wait, how long what clings or follows is shown, a lingering burst, and how long its last motes and the quiet after are given (their own life, within these). */
const T = { first: 0.25, step: 0.34, most: 4, stand: 0.7, fly: 1.1, wait: 1, cling: 2.4, linger: 1.6, after: [0.55, 1.2], shot: 0.16 } as const;
/** Where a spell leaves the hand (m up), the most copies shown, and how far off a beam strikes here. */
const HAND = 1.45;
const COPIES = 4;
const BEAM = 5;

type P3 = readonly [number, number, number];
/** Something of the spell out in the world for a while, as the simulation has it (sim/magic): flying, lying in wait, following, lingering, clinging to a body or a blade. */
export interface DemoBody {
  as: 'fly' | 'rest' | 'sprite' | 'zone' | 'aura' | 'brand';
  spell: SpellDef;
  from: number;
  to: number;
  at: P3;
  vel: P3;
  fall: number;
}
/** What happens at a moment. */
export interface DemoCue {
  at: number;
  what: 'cast' | 'burst' | 'beam';
  spell: SpellDef;
  /** Where; a beam's far end is `end`. */
  p: P3;
  end?: P3;
  /** Let go by a sprite, not a hand. */
  shot?: boolean;
}
export interface SpellDemo {
  spell: SpellDef;
  /** When each rune of `spell.runes` is touched. */
  touches: readonly number[];
  bodies: readonly DemoBody[];
  cues: readonly DemoCue[];
  /** The whole loop (s). */
  loop: number;
}

/** Where a body of the demo is at `t`. */
export function demoAt(b: DemoBody, t: number): { p: P3; v: P3 } {
  const s = Math.max(0, Math.min(b.to, t) - b.from);
  if (b.as === 'sprite') {
    const a = s * 1.6;
    return { p: [b.at[0] + Math.cos(a) * 0.35, b.at[1] + Math.sin(a) * 0.35, b.at[2] + Math.sin(a * 1.7) * 0.15], v: [-Math.sin(a) * 0.56, Math.cos(a) * 0.56, 0] };
  }
  const vz = b.vel[2] - b.fall * s;
  return { p: [b.at[0] + b.vel[0] * s, b.at[1] + b.vel[1] * s, b.at[2] + (b.vel[2] - (b.fall * s) / 2) * s], v: [b.vel[0], b.vel[1], vz] };
}

const made = new Map<SpellId, SpellDemo | null>();
export function spellDemo(c: Content, id: SpellId): SpellDemo | null {
  let d = made.get(id);
  if (d === undefined) {
    const s = spellFor(c, id);
    made.set(id, (d = s ? build(c, s) : null));
  }
  return d;
}

function build(c: Content, spell: SpellDef): SpellDemo {
  const bodies: DemoBody[] = [];
  const cues: DemoCue[] = [{ at: 0, what: 'cast', spell, p: [0, 0, 0] }];
  const still: P3 = [0, 0, 0];
  const d = spell.delivery;
  const linger = (at: number, p: P3): number => {
    if (spell.zone <= 0) return at;
    bodies.push({ as: 'zone', spell, from: at, to: at + T.linger, at: p, vel: still, fall: 0 });
    return at + T.linger;
  };
  let end = 0;
  if (d.type === 'bolt' || d.type === 'glyph') {
    const n = Math.min(COPIES, spell.copies);
    for (let k = 0; k < n; k++) {
      const a = (k - (n - 1) / 2) * (d.type === 'glyph' ? 0.35 : 0.14);
      const down = d.type === 'glyph' ? -0.5 : 0;
      const flat = Math.cos(down) * d.speed;
      const up = Math.sin(down) * d.speed + (d.gravity > 5 ? 2 : 0);
      // It flies until it would meet the ground, or as long as there is time to watch.
      const lands = d.gravity > 0 ? (up + Math.sqrt(up * up + 2 * d.gravity * HAND)) / d.gravity : Infinity;
      const secs = Math.min(lands, T.fly);
      const b: DemoBody = { as: 'fly', spell, from: 0, to: secs, at: [Math.cos(a) * 0.6, Math.sin(a) * 0.6, HAND], vel: [Math.cos(a) * flat, Math.sin(a) * flat, up], fall: d.gravity };
      bodies.push(b);
      const p = demoAt(b, secs).p;
      let at = secs;
      if (d.type === 'glyph') {
        bodies.push({ as: 'rest', spell, from: secs, to: secs + T.wait, at: [p[0], p[1], 0.1], vel: still, fall: 0 });
        at += T.wait + k * 0.12;
      }
      cues.push({ at, what: 'burst', spell, p: d.type === 'glyph' ? [p[0], p[1], 0.1] : p });
      end = Math.max(end, linger(at, p));
    }
  } else if (d.type === 'beam') {
    const n = Math.min(COPIES, spell.copies);
    for (let k = 0; k < n; k++) {
      const a = (k - (n - 1) / 2) * 0.12;
      const p: P3 = [Math.cos(a) * BEAM, Math.sin(a) * BEAM, HAND];
      cues.push({ at: 0, what: 'beam', spell, p: [Math.cos(a) * 0.5, Math.sin(a) * 0.5, HAND], end: p }, { at: 0, what: 'burst', spell, p });
      end = Math.max(end, linger(0, p));
    }
  } else if (d.type === 'cone') end = linger(0, [d.range * 0.55, 0, 0.3]);
  else if (d.type === 'nova') end = linger(0, [0, 0, 0.3]);
  else if (d.type === 'sprite') {
    end = T.cling;
    const b: DemoBody = { as: 'sprite', spell, from: 0, to: end, at: [0.8, 0, 2], vel: still, fall: 0 };
    bodies.push(b);
    const shot = spell.shot ? spellFor(c, spell.shot) : null;
    const every = d.every / TICK_RATE;
    if (shot?.delivery.type === 'bolt') for (let at = every / 2; at < end; at += every) {
      const p = demoAt(b, at).p;
      const f: DemoBody = { as: 'fly', spell: shot, from: at, to: at + T.shot, at: p, vel: [shot.delivery.speed, 0, -3], fall: shot.delivery.gravity };
      bodies.push(f);
      cues.push({ at, what: 'cast', spell: shot, p, shot: true }, { at: at + T.shot, what: 'burst', spell: shot, p: demoAt(f, f.to).p });
    }
  } else {
    end = T.cling;
    bodies.push({ as: d.type === 'body' ? 'aura' : 'brand', spell, from: 0, to: end, at: still, vel: still, fall: 0 });
  }
  end += Math.max(T.after[0], Math.min(T.after[1], spell.look.motes.life * 1.1 + 0.2));
  // The spell and its drawing keep one loop: over a long line of runes a quick spell goes off more than once.
  const runes: readonly RuneId[] = spell.runes;
  const step = Math.min(T.step, T.most / Math.max(1, runes.length));
  const touches = runes.map((_, i) => T.first + i * step);
  const drawn = (touches[touches.length - 1] ?? 0) + T.stand;
  const times = Math.max(1, Math.round(drawn / end));
  const loop = Math.max(drawn, end * times);
  const again = <B extends DemoCue | DemoBody>(list: readonly B[], move: (b: B, by: number) => B): B[] => Array.from({ length: times }, (_, k) => list.map((b) => move(b, (k * loop) / times))).flat();
  return {
    spell,
    touches,
    bodies: again(bodies, (b, by) => ({ ...b, from: b.from + by, to: b.to + by })),
    cues: again(cues, (q, by) => ({ ...q, at: q.at + by })).sort((a, b) => a.at - b.at),
    loop,
  };
}
