// The art and sound judge: anything drawn, by name, as clips of frames painted by the game's own code (bodies and props in their poses, items, surfaces, particles of events and spells)
import { CONTENT, itemDef, spellFor, thingDef } from '../../src/content';
import { ArtBank, artPaintBudget, artVariants, artViews, assemble, poseFrames } from '../../src/render/entities/assembler';
import { artColours } from '../../src/render/entities/artGrow';
import { colourAt } from '../../src/render/vfx/crumble';
import { folkDress } from '../../src/render/entities/artSprites';
import { outfitted } from '../../src/render/entities/gearArt';
import { itemCard } from '../../src/render/entities/itemCard';
import { ITEM_ART, itemMetres, paintItem } from '../../src/render/entities/itemArt';
import { surfaceTexture, TEX } from '../../src/render/materials';
import { computeEnv } from '../../src/render/lighting';
import { Particles } from '../../src/render/vfx/particles';
import { MOTE_STRIDE } from '../../src/render/vfx/motes';
import type { Entity } from '../../src/types';
import { type Ask, eventOf, flatWorld, near, stage } from './stage';

export interface Clip {
  /** What it is a picture of, and what that is doing (`walk side`, ''). */
  name: string;
  doing: string;
  kind: 'body' | 'thing' | 'item' | 'surface' | 'effect';
  w: number;
  h: number;
  /** 0xAABBGGRR; see-through where alpha is 0. */
  frames: Uint32Array[];
  fps: number;
  /** Pixels per metre (0: not to scale). */
  ppm: number;
  /** Every word it may rightly be called. */
  words: string[];
  /** Effects: the empty scene behind the motes. */
  back?: Uint32Array;
}
artPaintBudget(1e9);
/** One world for every picture; whoever was staged leaves before the next. */
let kept: ReturnType<typeof flatWorld> | undefined;
let last: Entity | undefined;
function onStage(o: Record<string, string>): ReturnType<typeof stage> {
  kept ??= flatWorld();
  if (last && last !== kept.me) kept.sim.state.entities.delete(last.id);
  const st = stage(o, kept);
  last = st.who;
  return st;
}

const split = (s: string): string[] => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);

/** Every name `clipsOf` knows, by kind; event names come from the caller (they are only types). */
export const names = (events: readonly string[]): string[] => [...new Set([...Object.keys(CONTENT.things), ...Object.keys(CONTENT.art), ...Object.keys(CONTENT.items), ...Object.keys(CONTENT.surfaces), ...Object.keys(CONTENT.effects), ...CONTENT.runeOrder, ...events])];

interface Cut { w: number; h: number; px: Uint32Array }
/** Frames laid on one canvas, feet on its foot line, middles together. */
function laid(cuts: readonly Cut[]): { w: number; h: number; frames: Uint32Array[] } {
  const w = Math.max(...cuts.map((c) => c.w));
  const h = Math.max(...cuts.map((c) => c.h));
  return { w, h, frames: cuts.map((c) => {
    const px = new Uint32Array(w * h);
    const x0 = Math.floor((w - c.w) / 2);
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) px[(y + h - c.h) * w + x + x0] = c.px[y * c.w + x] ?? 0;
    return px;
  }) };
}

/** pose=<pose,..|all> dir=0..7 seed= and the stage's who options (holds=, wears=, role=, hurt=) */
function bodyClips(name: string, o: Record<string, string>): Clip[] {
  const thing = CONTENT.things[name];
  const id = thing?.sprite && CONTENT.art[thing.sprite] ? thing.sprite : name;
  const bare = CONTENT.art[id];
  if (!bare) return [];
  let e: Entity | null = null;
  if (thing) e = onStage({ ...o, who: name }).who;
  const def = (e && outfitted(id, bare, e)?.def) ?? bare;
  const dress = e ? folkDress(e) : undefined;
  const seed = Number(o.seed ?? 3);
  // Unlit by the scene: the painted light stands in for it, as on the paperdoll.
  const bank = new ArtBank(assemble(id, def, seed % artVariants(def), dress), 1, itemCard, false, false);
  const colours = artColours(def, seed * 31 + 7, dress);
  const cut = (pose: string, frame: number, dir: number): Cut => {
    const s = bank.sprite(pose, frame, dir);
    return { w: s.w, h: s.h, px: s.px.map((_, i) => { const c = colourAt(s, i, colours); return c < 0 ? 0 : c; }) };
  };
  const n = artViews(def);
  const words = [...split(name), ...split(id), ...split(thing?.name ?? ''), ...split(o.role ?? '')];
  const clip = (doing: string, cuts: Cut[], fps: number): Clip => ({ name, doing, kind: def.gait ? 'body' : 'thing', ...laid(cuts), fps, ppm: bank.asm.ppm, words });
  const turn = clip('turn', Array.from({ length: n }, (_, d) => cut('idle', 0, d)), 4);
  if (!def.gait) return [turn];
  const side = Math.round(Number(o.dir ?? 0)) % n;
  const poses = o.pose === 'all' ? ['idle', 'walk', ...Object.keys(CONTENT.moves), ...Object.keys(CONTENT.postures)] : (o.pose?.split(',') ?? ['idle', 'walk', ...(e?.actor ? ['overhead', 'thrust'] : [])]);
  for (const p of poses) if (!/^(idle|walk|down)$/.test(p) && !CONTENT.moves[p as never] && !CONTENT.postures[p]) throw new Error(`no pose '${p}': idle, walk, down, ${[...Object.keys(CONTENT.moves), ...Object.keys(CONTENT.postures)].join(', ')}`);
  const run = (p: string, d: number): Clip => clip(p, Array.from({ length: poseFrames(def, p) }, (_, f) => cut(p, f, d)), p === 'idle' ? 3 : 10);
  return [...(o.pose ? [] : [turn]), ...poses.map((p) => run(p, side)), ...(o.pose ? [] : [{ ...run('walk', Math.round(n / 4)), doing: 'walk front' }])];
}

function itemClip(name: string): Clip[] {
  const def = itemDef(CONTENT, name);
  if (!def) return [];
  return [{ name, doing: '', kind: 'item', w: ITEM_ART, h: ITEM_ART, frames: [paintItem(def)], fps: 1, ppm: ITEM_ART / Math.max(1, itemMetres(def)), words: [...split(name), ...split(def.name), def.category] }];
}

function surfaceClip(name: string): Clip[] {
  if (!CONTENT.surfaces[name]) return [];
  const n = TEX * 3;
  const t = surfaceTexture(name as never);
  return [{ name, doing: '', kind: 'surface', w: n, h: n, frames: [Uint32Array.from({ length: n * n }, (_, i) => ((t.px[(Math.floor(i / n) % TEX) * TEX + ((i % n) % TEX)] ?? 0) | 0xff000000) >>> 0)], fps: 1, ppm: TEX, words: split(name) }];
}

/** The size effects are drawn at: the game's 60 degree view, this many pixels across. */
export const VIEW = { w: 160, h: 100, secs: 1.2, fps: 10 } as const;
/** Particles only, seen from your own eye: an event, a row of content/effects.ts, or a spell let go (cast) and landing (burst). */
function effectClips(ask: Ask, events: readonly string[]): Clip[] {
  const { name, opts } = ask;
  const row = CONTENT.effects[name];
  const spell = spellFor(CONTENT, name);
  if (!events.includes(name) && !row && !spell) return [];
  const st = onStage({ floor: 'grass', ...opts });
  const { sim, me, who } = st;
  const runs: [string, (p: Particles) => void][] = events.includes(name) ? [['', (p) => p.onEvent(eventOf(name, st, opts), sim.state, me.id)]] : row ? [['', (p) => ((globalThis as { reseed?: () => void }).reseed?.(), p.play(row, me.pos.x + 2.5, me.pos.y, me.z + 1))]]
    : [['cast', (p) => p.onEvent(eventOf('spellCast', st, { ...opts, spell: name }), sim.state, me.id)], ['burst', (p) => p.onEvent(eventOf('spellBurst', st, { ...opts, spell: name }), sim.state, me.id)]];
  return runs.map(([doing, fire]) => {
    const p = new Particles();
    const env = computeEnv(sim.state, 0, me.pos.x, me.pos.y);
    const still = { ...env, open: false, rain: 0, splash: 0 };
    p.emit(sim.state, sim.tiles, me.pos.x, me.pos.y, 1 / 60, still);
    fire(p);
    const back = scene(Number(opts.hour ?? 12));
    const frames: Uint32Array[] = [];
    const steps = 60 / VIEW.fps;
    const live = who !== me;
    for (let f = 0; f < Number(opts.secs ?? VIEW.secs) * VIEW.fps; f++) {
      for (let k = 0; k < (f ? steps : 2); k++) {
        if (live) p.emit(sim.state, sim.tiles, me.pos.x, me.pos.y, 1 / 60, still);
        p.update(1 / 60, { x: 0, y: 0 }, sim.tiles, sim.state.volume);
      }
      frames.push(motesOn(back, p, me));
    }
    return { name, doing, kind: 'effect' as const, w: VIEW.w, h: VIEW.h, frames, fps: VIEW.fps, ppm: 0, back, words: [...split(name), ...split(row?.kind ?? ''), ...split(spell?.name ?? '')] };
  });
}
function scene(hour: number): Uint32Array {
  const lit = Math.max(0.15, Math.min(1, 1.6 - Math.abs(hour - 12) / 5));
  const t = surfaceTexture('grass' as never);
  return Uint32Array.from({ length: VIEW.w * VIEW.h }, (_, i) => {
    const y = Math.floor(i / VIEW.w) - VIEW.h / 2;
    const x = (i % VIEW.w) - VIEW.w / 2;
    const d = 1.6 / Math.max(1, y + 0.5) * F;
    const c = y < 0 ? 0xffd8b89a : t.px[(((Math.floor(d * TEX) % TEX) + TEX) % TEX) * TEX + (((Math.floor((x * d / F) * TEX) % TEX) + TEX) % TEX)] ?? 0;
    const ch = (s: number): number => Math.round(((c >>> s) & 255) * lit) << s;
    return (0xff000000 | ch(16) | ch(8) | ch(0)) >>> 0;
  });
}
/** Pixels per metre at one metre. */
const F = VIEW.h / 2 / Math.tan(Math.PI / 6);
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** The motes as the game's shader draws them (gpu/gpuMotes.ts), less streaks, fog and lighting. */
function motesOn(back: Uint32Array, p: Particles, me: Entity): Uint32Array {
  const px = back.slice();
  const d = p.motes.data;
  const order = Array.from({ length: p.motes.count }, (_, i) => i * MOTE_STRIDE).sort((a, b) => (d[b] ?? 0) - (d[a] ?? 0));
  for (const o of order) {
    const g = (i: number): number => d[o + i] ?? 0;
    const depth = g(0) - me.pos.x;
    if (depth < 0.3) continue;
    const size = Math.max(1, (g(3) * F) / depth);
    const cx = VIEW.w / 2 + ((g(1) - me.pos.y) * F) / depth;
    const cy = VIEW.h / 2 - ((g(2) - me.z - 1.6) * F) / depth;
    const see = Math.min(1, g(8) / Math.max(0.01, g(9))) * g(11) * Math.max(0, Math.min(1, (depth - 0.3) / 1.5));
    for (let y = Math.max(0, Math.round(cy - size / 2)); y < Math.min(VIEW.h, Math.round(cy + size / 2)); y++) for (let x = Math.max(0, Math.round(cx - size / 2)); x < Math.min(VIEW.w, Math.round(cx + size / 2)); x++) {
      if ((BAYER[(y & 3) * 4 + (x & 3)] as number) >= Math.floor(see * 16 + 0.5)) continue;
      const i = y * VIEW.w + x;
      const was = px[i] as number;
      const ch = (k: number, s: number): number => Math.min(255, Math.round(g(4 + k) * 255 + (g(7) >= 0.5 ? (was >>> s) & 255 : 0))) << s;
      px[i] = (0xff000000 | ch(2, 16) | ch(1, 8) | ch(0, 0)) >>> 0;
    }
  }
  return px;
}

/** kind=item|surface|effect|body when one name is several things. */
export function clipsOf(ask: Ask, events: readonly string[]): Clip[] {
  const { name, opts } = ask;
  const by: Record<string, () => Clip[]> = { body: () => bodyClips(name, opts), effect: () => effectClips(ask, events), item: () => itemClip(name), surface: () => surfaceClip(name) };
  for (const k of opts.kind ? [opts.kind] : ['body', 'item', 'effect', 'surface']) {
    const c = by[k]?.() ?? [];
    if (c.length) return c;
  }
  throw new Error(`'${name}': ${near(name, names(events))}`);
}
export const isBody = (id: string): boolean => !!CONTENT.art[thingDef(CONTENT, id).sprite ?? '']?.gait;
