// Layered rhythm: parts that turn in their own cycles against the bar and lock together at phrase ends, figures made fresh each section, drum patterns that vary, fills that travel across the drums, and runs into the next phrase.
import type { Meter, StyleDef } from './styleTypes';
import type { Vibe } from './vibesData';
import type { MusicRng } from './theory';
import { euclid } from './theory';
import { FILLS, RIFFS, WEAVES } from './rhythmData';

/** One part's own cycle: a drum's hits over `cycle` steps, or `n` even notes across every `over` steps. */
export interface Weave {
  cycle: number;
  hits?: readonly number[];
  tuplet?: readonly [n: number, over: number];
}

export interface Fill {
  /** Steps before the bar's end it starts. */
  from: number;
  /** Which sixteenths it strikes, over and over. */
  gait: readonly number[];
  /** The drums it passes across, by layer. */
  order: readonly number[];
  /** Energy the music must have. */
  need: number;
}

export interface Run {
  layer: number;
  /** Its steps, up to the bar line, and which way it goes (1 = climbs). */
  len: number;
  dir: 1 | -1;
}

export interface Rhythm {
  weave: ReadonlyMap<number, Weave>;
  /** Figures of the moving parts: degrees above the chord's root for an ostinato (null rests), places in the chord for an arp. */
  riffs: ReadonlyMap<number, readonly (number | null)[]>;
  /** Drum patterns answering the section's own on every other bar. */
  turns: ReadonlyMap<number, readonly number[]>;
  fills: readonly (Fill | null)[];
  runs: readonly (Run | null)[];
  half: boolean;
  sparse: boolean;
}

export interface RhythmFor {
  def: StyleDef;
  meter: Meter;
  bars: number;
  drums: ReadonlyMap<number, readonly number[]>;
}

/** Everyone comes together on a phrase's last bar. */
export const locks = (bar: number, bars: number): boolean => bar % 4 === 3 || bar === bars - 1;

function drumTurn(r: MusicRng, map: readonly number[]): number[] {
  const out = map.slice();
  const n = out.length;
  const soft = out.flatMap((h, s) => (h > 0 && h < 1 && s > 0 ? [s] : []));
  const s = soft.length ? r.pick(soft) : -1;
  if (s > 0) {
    const h = out[s] ?? 0;
    out[s] = 0;
    // One stroke moves over or drops out; now and then it splits in two.
    const to = (s + r.pick([-2, 2, -1, 1])) % n;
    if (r.chance(0.75) && to > 0 && out[to] === 0) out[to] = h;
    if (r.chance(0.25)) out[s] = h * 0.7;
  }
  const at = 2 * r.int(Math.floor(n / 2));
  if (out[at] === 0 && r.chance(0.5)) out[at] = 0.32;
  return out;
}

function ostinatoRiff(r: MusicRng, len: number): (number | null)[] {
  const cell = (n: number, open: boolean): (number | null)[] => Array.from({ length: n }, (_, k) => {
    const pick = k === 0 && open ? 0 : r.weighted(RIFFS.notes, (x) => x.w).deg;
    return pick === -1 ? null : pick;
  });
  // An idea, the idea again, and a changed ending.
  const half = len >= 6 && len % 2 === 0 ? len / 2 : 0;
  if (!half) return cell(len, true);
  const a = cell(half, true);
  const b = a.slice();
  b[half - 1] = cell(1, false)[0] ?? 4;
  if (half > 3) b[half - 2] = cell(1, false)[0] ?? 0;
  return [...a, ...b];
}

function arpFigure(r: MusicRng, len: number): number[] {
  const out: number[] = [];
  let at = r.int(3);
  let dir = r.chance(0.7) ? 1 : -1;
  for (let k = 0; k < len; k++) {
    out.push(Math.abs(at) % 7);
    if (r.chance(0.3)) dir = -dir;
    at += dir * r.pick(RIFFS.leaps);
    if (at < 0 || at > 6) { dir = -dir; at += dir * 2; }
  }
  return out;
}

function planFills(r: MusicRng, o: RhythmFor, much: number): (Fill | null)[] {
  const drums = o.def.layers.flatMap((l, i) => (l.role === 'perc' && l.enter <= 1 ? [i] : []));
  const beat = (o.meter.beats[1] ?? 4) - (o.meter.beats[0] ?? 0);
  return Array.from({ length: o.bars }, (_, bar) => {
    const last = bar === o.bars - 1;
    const p = (last ? FILLS.last : bar % 4 === 3 ? FILLS.phrase : FILLS.stray) * much;
    if (drums.length === 0 || !r.chance(p)) return null;
    const span = r.weighted(FILLS.spans, (s) => (last ? s.last : s.w)).beats;
    const gait = r.weighted(FILLS.gaits, (g) => g.w).on;
    const order = drums.slice().sort(() => r.next() - 0.5);
    return { from: Math.min(o.meter.steps, span * beat), gait, order: order.slice(0, 1 + r.int(Math.min(3, order.length))), need: gait.filter((g) => g > 0).length / gait.length > 0.6 ? 0.5 : 0.3 };
  });
}

/** Works out a section's rhythm on top of its drum patterns. */
export function planRhythm(r: MusicRng, o: RhythmFor, vibe?: Vibe): Rhythm {
  const { def, meter } = o;
  const much = vibe?.weave ?? WEAVES.chance;
  const weave = new Map<number, Weave>();
  const riffs = new Map<number, (number | null)[]>();
  const turns = new Map<number, number[]>();
  const steps = meter.steps;
  let woven = 0;
  def.layers.forEach((l, i) => {
    if (l.enter > 1) return;
    if (l.role === 'ostinato' || l.role === 'arp') {
      const rate = l.rate ?? 2;
      const bar = Math.max(2, Math.round(steps / rate));
      const mine = r.chance(much);
      const tuplets = l.role === 'arp' ? WEAVES.tuplets.filter(([, over]) => steps % over === 0) : [];
      if (mine && tuplets.length > 0 && r.chance(WEAVES.tuplet)) weave.set(i, { cycle: steps, tuplet: r.pick(tuplets) });
      else if (mine) weave.set(i, { cycle: r.pick(WEAVES.notes.filter((n) => bar % n !== 0)) });
      const len = weave.get(i)?.tuplet ? 5 : (weave.get(i)?.cycle ?? bar);
      if (l.role === 'ostinato') riffs.set(i, ostinatoRiff(r, len));
      else if (mine || r.chance(RIFFS.arp)) riffs.set(i, arpFigure(r, mine ? len : r.pick([4, 6, 8])));
      return;
    }
    if (l.role !== 'perc') return;
    const map = o.drums.get(i);
    // The low drum and the downbeats stay put, so the ear always knows where the bar is.
    const anchor = l.on === 'low' || l.on === 'down' || l.on === 'accents';
    if (!anchor && woven < WEAVES.drums && r.chance(much)) {
      const cycle = r.pick(WEAVES.cycles.filter((c) => steps % c !== 0));
      const e = euclid(Math.max(2, Math.round(cycle * r.range(0.25, 0.45))), cycle);
      weave.set(i, { cycle, hits: e.map((on, s) => (on ? (s === 0 ? 0.9 : 0.6) : 0)) });
      woven++;
    }
    if (map) turns.set(i, drumTurn(r, map));
  });
  const fills = planFills(r, o, vibe?.fills ?? 1);
  const runners = def.layers.flatMap((l, i) => (l.enter <= 1 && (l.role === 'arp' || l.role === 'counter' || l.role === 'ostinato') ? [i] : []));
  const runs = fills.map((_, bar): Run | null => (runners.length > 0 && bar % 4 === 3 && r.chance(FILLS.run * (vibe?.fills ?? 1)) ? { layer: r.pick(runners), len: r.pick(FILLS.runs), dir: r.chance(0.7) ? 1 : -1 } : null));
  return { weave, riffs, turns, fills, runs, half: r.chance((vibe?.half ?? WEAVES.half) * (def.urgent ? WEAVES.fight : 1)), sparse: vibe?.sparse === true && !def.urgent };
}

/** The same rhythm in a bar of another meter: patterns cut for the home bar do not fit there. */
export function strayBar(rh: Rhythm): Rhythm {
  return { ...rh, turns: new Map(), half: false };
}

/** How hard a drum strikes at this step (0 = not at all). `at` counts steps since the phrase began. */
export function percHit(rh: Rhythm, own: readonly number[] | undefined, i: number, bar: number, bars: number, step: number, steps: number, at: number, energy: number, active: readonly boolean[]): number {
  const f = rh.fills[bar];
  const k = f ? step - (steps - f.from) : -1;
  if (f && k >= 0 && energy >= f.need) {
    let on = 0;
    for (const d of f.order) if (active[d]) on++;
    if (on > 0) {
      let turn = Math.floor((k / f.from) * on);
      for (const d of f.order) {
        if (!active[d] || turn-- > 0) continue;
        return d === i && (f.gait[k % f.gait.length] ?? 0) > 0 ? 0.5 + (0.5 * k) / f.from : 0;
      }
    }
  }
  const locked = locks(bar, bars);
  const w = rh.weave.get(i);
  if (w?.hits && !locked) return w.hits[at % w.cycle] ?? 0;
  const s = rh.half ? (step + (bar % 2) * steps) / 2 : step;
  const map = (bar % 2 === 1 && !rh.half ? rh.turns.get(i) : undefined) ?? own;
  const hit = map?.[s] ?? 0;
  return rh.sparse && hit < 0.7 ? 0 : hit;
}
