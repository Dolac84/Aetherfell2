// A spell's casting worked out from its runes: how its elements and augments bend the hand and the voice, which rune is spoken when, and where the hand is
import type { CastBeat, CastGesture, CastKey, CastWay, Content, HandManner, HandShapeId, SpellDef, VoiceManner } from '../types';
import { CAST_GESTURES } from './castGestures';

export interface CastManner {
  hand: HandManner;
  voice: VoiceManner;
}

const HAND: HandManner = { size: 1, weight: 0, tremble: 0.002, sway: 0, hz: 0, jerk: 0, curl: 0, quick: 0, again: 0 };
const VOICE: VoiceManner = { pitch: 1, level: 1, slow: 1, throat: 1, breath: 0, rasp: 0, rise: 0, again: 0 };
const TIMES = new Set(['size', 'pitch', 'level', 'slow', 'throat']);
/** No pile of runes takes the hand or voice past these. */
const MOST: Readonly<Record<string, readonly [number, number]>> = { size: [0.7, 1.5], weight: [-0.8, 1.6], jerk: [0, 1], quick: [-0.6, 1.2], again: [0, 3], pitch: [0.72, 1.35], level: [0.35, 1.7], slow: [0.6, 2], throat: [0.8, 1.35], breath: [0, 1], rasp: [0, 1], rise: [-5, 6], curl: [0, 0.4], tremble: [0, 0.01], sway: [0, 0.03], hz: [0, 6] };

/** Adds `share` of a rune's own way to `into`. */
function bend<T extends object>(into: T, by: Partial<T> | undefined, share: number): void {
  const to = into as Record<string, number>;
  for (const [k, v] of Object.entries(by ?? {}) as [string, number][]) to[k] = TIMES.has(k) ? (to[k] ?? 1) * (1 + (v - 1) * share) : (to[k] ?? 0) + v * share;
}

const manners = new WeakMap<SpellDef, CastManner>();
/** The elements share the hand (the first leads, as in the spell's look); every augment works on it in full. */
export function castManner(c: Content, s: SpellDef): CastManner {
  let m = manners.get(s);
  if (m) return m;
  m = { hand: { ...HAND }, voice: { ...VOICE } };
  const lead = s.elements.length > 1 ? 0.6 : 1;
  s.elements.forEach((id, i) => {
    const share = i === 0 ? lead : (1 - lead) / (s.elements.length - 1);
    bend(m!.hand, c.runes[id]?.manner?.hand, share);
    bend(m!.voice, c.runes[id]?.manner?.voice, share);
  });
  for (const id of s.runes) {
    const r = c.runes[id];
    if (!r?.augment) continue;
    bend(m.hand, r.manner?.hand, 1);
    bend(m.voice, r.manner?.voice, 1);
  }
  for (const part of [m.hand, m.voice] as unknown as Record<string, number>[]) {
    for (const k in part) {
      const [lo, hi] = MOST[k] ?? [-Infinity, Infinity];
      part[k] = Math.max(lo, Math.min(hi, part[k] ?? 0));
    }
  }
  manners.set(s, m);
  return m;
}

/** Seconds the last word runs up to the moment the spell goes. */
const LEAD_IN = 0.09;
const TICK = 1 / 20;
const scores = new WeakMap<SpellDef, readonly CastBeat[]>();
/**
 * When each rune is spoken and worked into the spell: the elements and augments in the order laid, over the gathering;
 * the form (a bare spell's first element) is kept for last and shouted as it goes.
 */
export function castBeats(c: Content, s: SpellDef): readonly CastBeat[] {
  const known = scores.get(s);
  if (known) return known;
  const all = s.channel * TICK;
  const form = s.runes.findIndex((id) => c.runes[id]?.form);
  const last = form >= 0 ? form : s.runes.findIndex((id) => c.runes[id]?.essence);
  const said = s.runes.filter((_, i) => i !== last);
  const room = Math.max(0, all - LEAD_IN);
  const each = room / Math.max(1, said.length);
  const slow = castManner(c, s).voice.slow;
  const out: CastBeat[] = said.map((rune, i) => ({ rune, at: i * each, secs: Math.min(each * 0.95, 0.42 * slow), loud: false }));
  out.push({ rune: s.runes[last] ?? '', at: room, secs: Math.min(0.9, 0.34 * slow), loud: true });
  scores.set(s, out);
  return out;
}

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** How far through its gesture the hand is, `u` of the way through the channel: heavy spells start late, jerking ones go in stops. */
export function castProgress(m: HandManner, u: number): number {
  const k = Math.max(0, Math.min(1, u)) ** (m.weight >= 0 ? 1 + m.weight : 1 / (1 - m.weight));
  if (m.jerk <= 0) return k;
  const n = 4;
  const f = k * n;
  const stops = Math.min(1, (Math.floor(f) + smooth((f % 1) * 4 - 3)) / n);
  return k + (stops - k) * m.jerk;
}
/** Seconds letting this spell go takes the hand. */
export const looseTime = (c: Content, s: SpellDef): number => CAST_GESTURES[s.delivery.type].time / (1 + castManner(c, s).hand.quick * 0.5);
export const gestureOf = (s: SpellDef): CastGesture => CAST_GESTURES[s.delivery.type];

export interface CastPose {
  x: number;
  y: number;
  z: number;
  fingers: CastWay;
  back: CastWay;
  /** Between these two shapes, `mix` of the way. */
  from: HandShapeId;
  to: HandShapeId;
  mix: number;
  /** Its fingers working: how far (share of a curl), how often a second. */
  play: { curl: number; hz: number };
}

function between(keys: readonly CastKey[], u: number, start?: CastKey): CastPose {
  const list = start ? [{ ...start, at: 0 }, ...keys] : keys;
  let i = 0;
  while (i < list.length - 2 && u > (list[i + 1]?.at ?? 1)) i++;
  const a = list[i] as CastKey;
  const b = list[i + 1] ?? a;
  const t = Math.max(0, Math.min(1, (u - a.at) / Math.max(1e-3, b.at - a.at)));
  // Thrown out at once and slowing; gathered evenly through each key.
  const e = start && i === 0 ? 1 - (1 - t) ** 3 : start ? smooth(t) : t;
  // The way through a gathering key is a curve (Catmull-Rom), so the hand never turns a corner.
  const p = list[Math.max(0, i - 1)] as CastKey;
  const n = list[Math.min(list.length - 1, i + 2)] as CastKey;
  const on = (k: 0 | 1 | 2): number => {
    if (start) return a.p[k] + (b.p[k] - a.p[k]) * e;
    const [p0, p1, p2, p3] = [p.p[k], a.p[k], b.p[k], n.p[k]];
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  };
  const way = (v: CastWay, w: CastWay): CastWay => ({ x: v.x + (w.x - v.x) * e, y: v.y + (w.y - v.y) * e, z: v.z + (w.z - v.z) * e });
  return { x: on(0), y: on(1), z: on(2), fingers: way(a.fingers, b.fingers), back: way(a.back, b.back), from: a.shape, to: b.shape, mix: e, play: { curl: 0, hz: 0 } };
}

/** Where the left hand is `u` (0..1) of the way through gathering (or letting go) this spell, `time` s on the clock. */
export function castPose(c: Content, s: SpellDef, phase: 'gather' | 'loose', u: number, time: number): CastPose {
  const g = CAST_GESTURES[s.delivery.type];
  const m = castManner(c, s).hand;
  const end = g.gather[g.gather.length - 1] as CastKey;
  // Beats beyond one: it jabs the letting go again, each time from nearer.
  const beats = 1 + Math.round(m.again);
  let v = Math.max(0, Math.min(1, u));
  if (phase === 'loose' && beats > 1) {
    const cut = g.loose[g.loose.length - 2]?.at ?? 0.5;
    const f = v < 0.75 ? (v / 0.75) * beats : beats;
    v = f < beats ? (f % 1) * cut : cut + (1 - cut) * ((v - 0.75) / 0.25);
  }
  const k = phase === 'gather' ? castProgress(m, u) : v;
  const o = phase === 'gather' ? between(g.gather, k) : between(g.loose, k, end);
  o.play.curl = m.curl;
  o.play.hz = Math.max(1, m.hz);
  // A bigger way about the gesture's own middle.
  const mid = [0, 1, 2].map((j) => g.gather.reduce((t, q) => t + (q.p[j] ?? 0), 0) / g.gather.length) as [number, number, number];
  const near = phase === 'gather' ? 1 : 1 - v;
  o.x = mid[0] + (o.x - mid[0]) * m.size;
  o.y = mid[1] + (o.y - mid[1]) * m.size;
  o.z = mid[2] + (o.z - mid[2]) * m.size;
  const full = phase === 'gather' ? Math.max(0, Math.min(1, u)) : near * near;
  const w = time * m.hz * Math.PI * 2;
  o.x += Math.cos(w) * m.sway * near + Math.sin(time * 47) * m.tremble * full;
  o.y += Math.sin(w) * m.sway * near + Math.cos(time * 39) * m.tremble * full - Math.max(0, m.weight) * 0.022 * Math.sin(Math.PI * full);
  return o;
}
