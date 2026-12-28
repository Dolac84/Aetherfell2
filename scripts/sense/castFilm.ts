// Films a spell worked by hand in first person (real key press, real sim, 60 drawn frames a second) and judges the motion: seen, off the crosshair, gathering slow into a fast letting go, no jumps, shakes or broken wrist
import { CONTENT, gestureOf, spellFor } from '../../src/content';
import { computeEnv, LightMap } from '../../src/render/lighting';
import { handSeen } from '../../src/render/entities/viewArm';
import { ViewModel } from '../../src/render/entities/viewModel';
import type { Simulation } from '../../src/sim';
import { addItem, emptyInput, type Entity, type SpellDef } from '../../src/types';
import { arena, world } from '../smokeKit';
import { png } from '../shotPng';
import type { P2 } from './viewFilm';

/** One drawn frame: the casting hand in screen heights from the crosshair (null = out of view), rad its wrist is bent, its picture, and how much of the crosshair the solid picture covers. */
export interface CastShot { phase: 'rest' | 'gather' | 'loose' | 'home'; hand: P2 | null; bent: number; pic: string; mark: number }
export interface CastFilm { spell: SpellDef; shots: CastShot[]; pictures: Uint32Array[] }

const FULL = { w: 480, h: 270 };
const MARK_R = 0.045;
let stage: { sim: Simulation; me: Entity } | null = null;
let seq = 1;

const elements = (): string[] => CONTENT.runeOrder.filter((r) => CONTENT.runes[r]?.essence);
/** Every form with an element of its own, then one form through every augment, and a few mixes. */
export function castAsks(): string[] {
  const el = elements();
  const forms = CONTENT.runeOrder.filter((r) => CONTENT.runes[r]?.form);
  const augments = CONTENT.runeOrder.filter((r) => CONTENT.runes[r]?.augment);
  return [...forms.flatMap((f, i) => [`${el[i % el.length]}+${f}`, `${el[(i + 3) % el.length]}+${augments[i % augments.length]}+${f}`]), ...el.map((e) => `${e}+${forms[0]}`)];
}

export function filmCast(id: string, pictures = false): CastFilm {
  if (!stage) {
    stage = world();
    arena(stage.sim, stage.me);
  }
  const { sim, me } = stage;
  const a = me.actor;
  const spell = spellFor(CONTENT, id);
  if (!a || !spell) throw new Error(`no such spell: ${id}`);
  a.weapon = 'gear:sword:iron:common';
  a.swing = a.charge = null;
  a.inventory.length = 0;
  addItem(a.inventory, a.weapon, 1);
  a.sheet.prepared = [...spell.runes];
  me.angle = 0;
  const [W, H] = pictures ? [FULL.w, FULL.h] : [FULL.w / 2, FULL.h / 2];
  const vm = new ViewModel();
  const lm = new LightMap();
  const vp = { width: W, height: H, pixels: new Uint32Array(W * H), clear: true };
  const out: CastFilm = { spell, shots: [], pictures: [] };
  let frame = 0;
  let phase: CastShot['phase'] = 'rest';
  const total = 24 + spell.channel + 24;
  for (let i = 0; i < total; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(seq++, 0), cast: i === 24 } });
    a.sheet.mana = a.sheet.maxMana = 999;
    me.status = {};
    for (const e of sim.step()) {
      vm.onEvent(e, sim.state, me.id);
      if (e.type === 'spellCast' && e.entity === me.id) phase = 'loose';
    }
    if (a.sheet.channel) phase = 'gather';
    for (let q = 0; q < 3; q++) {
      vp.pixels.fill(0);
      handSeen.free = null;
      handSeen.pics = {};
      const f = { yaw: 0, pitch: 0, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: q / 3, dt: 1 / 60, time: 1 + frame++ / 60, wind: { x: 0, y: 0 }, swim: false } as unknown as Parameters<ViewModel['draw']>[4];
      vm.draw(vp, me, computeEnv(sim.state, 0, me.pos.x, me.pos.y), lm, f);
      if (i < 20) continue;
      const seen = (handSeen as { free: { x: number; y: number; bent: number } | null }).free;
      let [mark, marks] = [0, 0];
      const R = MARK_R * H;
      for (let y = Math.floor(H / 2 - R); y < H / 2 + R; y++) for (let x = Math.floor(W / 2 - R); x < W / 2 + R; x++) {
        if ((x - W / 2) ** 2 + (y - H / 2) ** 2 > R * R) continue;
        marks++;
        if ((vp.pixels[y * W + x] as number) >>> 24 > 235) mark++;
      }
      const hand = seen && { x: (seen.x - W / 2) / H, y: (seen.y - H / 2) / H };
      out.shots.push({ phase, hand: hand && Math.abs(hand.x) < 0.89 && Math.abs(hand.y) < 0.6 ? hand : null, bent: seen?.bent ?? 0, pic: handSeen.pics['-1f'] ?? '', mark: mark / Math.max(1, marks) });
      if (pictures) out.pictures.push(vp.pixels.slice());
    }
  }
  return out;
}

/** Marks: share of the gathering the hand is in view, and the frames it may always take to rise into it; least way it travels (screen heights); how much faster it lets go than it gathers; a jump against the frames either side; crosshair covered; pictures. */
export const CAST_MARKS = { seen: 0.8, rise: 8, travel: 0.2, throw: 1.6, pop: 3.2, popFrom: 0.07, mark: 0.35, bent: 1.25, back: 0.3, flips: 0.06 } as const;
const d = (a: P2, b: P2): number => Math.hypot(a.x - b.x, a.y - b.y);

export function judgeCast(m: CastFilm): { bad: string[]; numbers: string } {
  const M = CAST_MARKS;
  const bad: string[] = [];
  const steps = m.shots.map((q, i) => { const p = m.shots[i - 1]?.hand; return q.hand && p ? d(q.hand, p) : 0; });
  const of = (ph: string): number[] => steps.filter((_, i) => m.shots[i]?.phase === ph);
  const g = m.shots.filter((q) => q.phase === 'gather');
  const seen = g.filter((q) => q.hand).length / Math.max(1, g.length);
  // Up from out of view is not yet the gesture.
  const gs = of('gather').slice(8);
  const travel = [...gs, ...of('loose')].reduce((a, b) => a + b, 0);
  const mean = gs.reduce((a, b) => a + b, 0) / Math.max(1, gs.length);
  const thrown = Math.max(0, ...of('loose')) / Math.max(1e-4, mean);
  let pop = 0;
  steps.forEach((s, i) => { if (s > M.popFrom && steps[i - 1] && steps[i + 1]) pop = Math.max(pop, s / Math.max(steps[i - 1] ?? 0, steps[i + 1] ?? 0, 0.012)); });
  const mark = Math.max(0, ...g.map((q) => q.mark));
  const bent = Math.max(0, ...m.shots.filter((q) => q.hand).map((q) => q.bent));
  let [back, flips] = [0, 0];
  for (let i = 2; i < g.length; i++) {
    const [a, b, c] = [g[i - 2]?.hand, g[i - 1]?.hand, g[i]?.hand];
    if (a && b && c && d(a, b) > 0.003 && d(b, c) > 0.003 && (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0) back++;
    if (g[i]?.pic !== g[i - 1]?.pic && g.slice(Math.max(0, i - 6), i - 1).some((q) => q.pic === g[i]?.pic)) flips++;
  }
  back /= Math.max(1, g.length);
  flips /= Math.max(1, g.length);
  // It needs a moment to come up from your side, however quick the spell.
  if (seen < M.seen && g.filter((q) => !q.hand).length > M.rise) bad.push('gathers out of view');
  if (travel < M.travel) bad.push('the hand hardly moves');
  if (thrown < M.throw) bad.push('lets go no faster than it gathers');
  if (pop > M.pop) bad.push('jumps');
  if (mark > M.mark) bad.push('covers the crosshair');
  if (bent > M.bent) bad.push('breaks the wrist');
  if (back > M.back) bad.push('shakes about');
  if (flips > M.flips) bad.push('flickers between two pictures');
  return { bad, numbers: Object.entries({ seen, travel, throw: thrown, pop, mark, bent, back, flips }).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ') };
}

/** How far two gestures lie apart: the mean way between their hands at the same share of each part (screen heights), hidden counting as the edge of the view. */
export function castApart(a: CastFilm, b: CastFilm): number {
  let [sum, n] = [0, 0];
  for (const ph of ['gather', 'loose'] as const) {
    const [p, q] = [a, b].map((m) => m.shots.filter((s) => s.phase === ph)) as [CastShot[], CastShot[]];
    for (let i = 0; i < 20; i++) {
      const at = (l: CastShot[]): P2 => l[Math.floor((i / 20) * Math.min(l.length, ph === 'loose' ? 36 : 999))]?.hand ?? { x: -0.5, y: 0.6 };
      sum += d(at(p), at(q));
      n++;
    }
  }
  return sum / n;
}
/** The gesture's kind, for a report. */
export const formOf = (m: CastFilm): string => `${m.spell.delivery.type}${gestureOf(m.spell).trace ? ' (traced)' : ''}`;

/** Chosen frames of a film side by side, over a plain sky and ground. */
export function castSheet(m: CastFilm, cols: number): Uint8Array {
  const { w: W, h: H } = FULL;
  const from = m.shots.findIndex((q) => q.phase === 'gather');
  const go = m.shots.findIndex((q) => q.phase === 'loose');
  const pick = [...Array.from({ length: 8 }, (_, i) => from + Math.round(((go - from) * (i + 0.5)) / 8)), ...[1, 4, 7, 11, 16, 22, 30].map((k) => go + k)];
  const out = new Uint32Array(W * cols * H * Math.ceil(pick.length / cols));
  pick.forEach((k, i) => {
    const pic = m.pictures[k];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = pic?.[y * W + x] ?? 0;
      const g = y < H / 2 ? 0xffd0a888 : 0xff4a7a5a;
      const o = (c >>> 24) / 255;
      out[(Math.floor(i / cols) * H + y) * W * cols + (i % cols) * W + x] = (0xff000000 | [0, 8, 16].reduce((v, b) => v | (Math.min(255, Math.round(((g >>> b) & 255) * (1 - o) + ((c >>> b) & 255))) << b), 0)) >>> 0;
    }
  });
  return png(W * cols, H * Math.ceil(pick.length / cols), out, 1);
}
