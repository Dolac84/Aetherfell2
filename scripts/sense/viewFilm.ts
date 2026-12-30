// Films a first-person move the way it is played (real input through the real sim, 60 drawn frames a second): where hand, tip and painted cells lie in every frame, and sheets of it to look at
import { CONTENT, dragLook, itemDef } from '../../src/content';
import { addItem } from '../../src/types';
import { throughShare } from '../../src/render/entities/viewCut';
import { ViewModel } from '../../src/render/entities/viewModel';
import { handSeen } from '../../src/render/entities/viewArm';
import { LightMap, computeEnv } from '../../src/render/lighting';
import { emptyInput } from '../../src/types';
import type { Entity } from '../../src/types';
import type { Simulation } from '../../src/sim';
import { dirAngle } from '../../src/content';
import { arena, world } from '../smokeKit';
import { png } from '../shotPng';

export type Phase = 'rest' | 'wind' | 'hold' | 'strike' | 'through' | 'home';
export interface P2 { x: number; y: number }
/** One drawn frame. Places are in screen heights from the crosshair (x right, y down). */
export interface ViewShot {
  phase: Phase;
  t: number;
  hand: P2;
  tip: P2;
  /** The line that should lead the eye: the blade, or a set arrow. */
  line: [P2, P2];
  /** Share of the view painted (and of it left and right of the middle), share of the crosshair's own circle painted, and the painted part's middle. */
  area: number;
  left: number;
  right: number;
  mark: number;
  mid: P2;
  /** Rad the wrist on the weapon is bent, and rad its hand, its forearm and the blade turned since the frame before. */
  bent: number;
  foreTurn: number;
  handTurn: number;
  bladeTurn: number;
  /** Which picture each hand shows. */
  pics: Record<string, string>;
}
/** `way`: the way the weapon really swung (a spear only stabs and chops), or the move asked for. */
export interface ViewMove { weapon: string; move: string; way: string; tap?: boolean; hit?: 'flesh' | 'hard'; shots: ViewShot[]; pictures: Uint32Array[] }

/** The filmed view's size: full for looking at, half for measuring only (places are measured from the pose, not the pixels). */
const FULL = { w: 480, h: 270 };
export const VIEW_MOVES = ['right', 'downRight', 'overhead', 'downLeft', 'left', 'upLeft', 'thrust', 'upRight'] as const;
/** How near the crosshair counts as on it (screen heights). */
const MARK_R = 0.045;

let stage: { sim: Simulation; me: Entity } | null = null;
let seq = 1;

/** The held weapon of `form` for filming. */
export const weaponOf = (form: string): string | null => (form === 'fists' ? null : form.includes(':') || CONTENT.items[form] ? form : `gear:${form}:${form === 'bow' || form === 'staff' ? 'yew' : 'iron'}:common`);

export function filmView(form: string, move: string, o: { tap?: boolean; pictures?: boolean; hit?: 'flesh' | 'hard' } = {}): ViewMove {
  if (!stage) {
    stage = world();
    arena(stage.sim, stage.me);
  }
  const { sim, me } = stage;
  const a = me.actor;
  if (!a) throw new Error('nobody to film');
  const id = weaponOf(form);
  const bow = !!id && !!itemDef(CONTENT, id)?.weapon?.shoots;
  a.weapon = id;
  a.swing = a.charge = null;
  a.guard = null;
  a.inventory.length = 0;
  if (id) addItem(a.inventory, id, 1);
  if (bow) addItem(a.inventory, 'gear:arrow:iron:common', 20);
  const [VW, VH] = o.pictures ? [FULL.w, FULL.h] : [FULL.w / 2, FULL.h / 2];
  const vm = new ViewModel();
  const lm = new LightMap();
  const vp = { width: VW, height: VH, pixels: new Uint32Array(VW * VH), clear: true };
  const shots: ViewShot[] = [];
  const pictures: Uint32Array[] = [];
  let look = { yaw: 0, pitch: 0 };
  let was = look;
  let frame = 0;
  let last: { x: [number, number, number]; b: [number, number, number]; f: [number, number, number] } | null = null;
  const drawTick = (keep: boolean, hold: boolean): void => {
    for (let q = 0; q < 3; q++) {
      vp.pixels.fill(0);
      const k = q / 3;
      const f = { yaw: was.yaw + (look.yaw - was.yaw) * k, pitch: was.pitch + (look.pitch - was.pitch) * k, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: k, dt: 1 / 60, time: 1 + frame++ / 60, wind: { x: 0, y: 0 }, swim: false };
      const env = computeEnv(sim.state, 0, me.pos.x, me.pos.y);
      handSeen.drawn = false;
      handSeen.pics = {};
      vm.draw(vp, me, env, lm, f as Parameters<ViewModel['draw']>[4]);
      const sw = a.swing;
      const c = a.charge;
      const at = sw ? sw.t + k : 0;
      const phase: Phase = sw ? (at < sw.strikeAt ? 'strike' : (at - sw.strikeAt) / Math.max(1, sw.recover - sw.strikeAt) < (bow ? CONTENT.viewmodel.motion.through : throughShare(CONTENT.viewmodel, sw, !!o.hit)) ? 'through' : 'home') : c ? (c.full || hold ? 'hold' : 'wind') : shots.some((s) => s.phase === 'strike' || s.phase === 'through') ? 'home' : 'rest';
      const put = (p: P2): P2 => ({ x: (p.x - VW / 2) / VH, y: (p.y - VH / 2) / VH });
      const tr = vm.trace;
      let n = 0;
      let lefts = 0;
      let mark = 0;
      let marks = 0;
      let sx = 0;
      let sy = 0;
      const R = MARK_R * VH;
      for (let y = 0; y < VH; y++) {
        for (let x = 0; x < VW; x++) {
          const near = (x - VW / 2) ** 2 + (y - VH / 2) ** 2 < R * R;
          if (near) marks++;
          if ((vp.pixels[y * VW + x] as number) >>> 24 < 200) continue;
          n++;
          if (x < VW / 2) lefts++;
          sx += x;
          sy += y;
          if (near) mark++;
        }
      }
      const hx = handSeen.back;
      const bl = handSeen.axis;
      const turn = (p: readonly number[], r: readonly number[]): number => Math.acos(Math.max(-1, Math.min(1, (p[0] ?? 0) * (r[0] ?? 0) + (p[1] ?? 0) * (r[1] ?? 0) + (p[2] ?? 0) * (r[2] ?? 0))));
      const now = { x: [hx.x, hx.y, hx.z] as [number, number, number], b: [bl.x, bl.y, bl.z] as [number, number, number], f: [handSeen.fore.x, handSeen.fore.y, handSeen.fore.z] as [number, number, number] };
      if (keep) {
        shots.push({ phase, t: frame / 60, hand: put(tr.hand), tip: put(tr.tip), line: [put(tr.line[0]), put(tr.line[1])], area: n / (VW * VH), left: lefts / (VW * VH), right: (n - lefts) / (VW * VH), mark: mark / Math.max(1, marks), mid: n ? put({ x: sx / n, y: sy / n }) : { x: 0, y: 0 }, bent: handSeen.drawn ? handSeen.bent : 0, foreTurn: last && handSeen.drawn ? turn(last.f, now.f) : 0, handTurn: last && handSeen.drawn ? turn(now.x, last.x) : 0, bladeTurn: last ? turn(now.b, last.b) : 0, pics: handSeen.pics });
        if (o.pictures) pictures.push(vp.pixels.slice());
      }
      last = handSeen.drawn ? now : null;
    }
    was = look;
  };
  let way = move;
  let landed = false;
  const step = (attack: boolean, guard = false): void => {
    const sw = a.swing;
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(seq++, look.yaw), pitch: look.pitch, attack, ...(guard ? { guard: true } : {}) } });
    for (const e of sim.step()) if (e.type !== 'strike' && e.type !== 'hit') vm.onEvent(e, sim.state, me.id);
    a.sheet.stamina = a.sheet.maxStamina;
    // Only the move is filmed: what a long blow strikes on the way (the ground) neither stops nor holds it.
    if (a.swing?.struck && !landed) {
      landed = true;
      if (o.hit) {
        vm.onEvent(o.hit === 'hard' ? { type: 'strike', source: me.id, x: 0, y: 0, z: 0, tile: 0, material: 'stone', weapon: 'cut', power: 1, recoil: true } : { type: 'hit', source: me.id, target: me.id, damage: 12, kind: 'cut', dir: a.swing.dir, power: 1, x: 0, y: 0, z: 0 } as never, sim.state, me.id);
        me.freeze = 4;
      }
    }
    if (!o.hit) me.freeze = 0;
    me.status = {};
    if (sw && !a.swing && sw.t < sw.recover - 1) a.swing = sw;
    if (a.swing) way = a.swing.dir;
  };
  me.angle = 0;
  for (let i = 0; i < 40; i++) {
    step(false);
    drawTick(i >= 34, false);
  }
  if (move === 'craft') {
    // At work on a recipe for a while, then done.
    const recipe = Object.keys(CONTENT.recipes)[0] ?? '';
    for (let i = 0; i < 56; i++) {
      step(false);
      if (i < 32) a.working = { recipe, t: i, x: me.pos.x, y: me.pos.y, hp: 1 };
      else delete a.working;
      drawTick(true, false);
    }
  } else if (move !== 'rest') {
    // The look is dragged across over a few ticks, as a hand on the mouse does it, held till wound full, then let go.
    const to = bow || move === 'thrust' ? look : dragLook(0, 0, dirAngle(move as 'left'), 0.45);
    const drag = o.tap ? 2 : 9;
    for (let i = 0; i < (o.tap ? 4 : 70); i++) {
      const k = Math.min(1, i / drag);
      look = { yaw: to.yaw * k * k * (3 - 2 * k), pitch: to.pitch * k * k * (3 - 2 * k) };
      step(true);
      drawTick(true, false);
      if ((a.charge as { full?: boolean } | null)?.full && i > drag + 6 && shots.filter((s) => s.phase === 'hold').length > 30) break;
    }
    for (let i = 0; i < 60; i++) {
      step(false);
      drawTick(true, false);
      if (!a.swing && shots.filter((s) => s.phase === 'home').length > 60) break;
    }
  }
  look = { yaw: 0, pitch: 0 };
  for (let i = 0; i < 3; i++) step(false);
  return { weapon: form, move, way, ...(o.tap ? { tap: true } : {}), ...(o.hit ? { hit: o.hit } : {}), shots, pictures };
}

const COLOURS: Record<Phase, number> = { rest: 0xffffffff, wind: 0xff40d0ff, hold: 0xff20ffb0, strike: 0xff3030ff, through: 0xffff50ff, home: 0xffffb040 };

/** How many frames of each phase a sheet shows: the blow itself is over in a few, so all of those. */
const SHOWN: Record<Phase, number> = { rest: 1, wind: 5, hold: 1, strike: 8, through: 5, home: 7 };

/** A sheet of `m`, `cols` wide: chosen frames over thirds and the crosshair, then the tip's path (big dots) and hand's (small) coloured by phase, a dot a frame, so spacing shows. */
export function sheetOf(m: ViewMove, cols: number): Uint8Array {
  const { w: VW, h: VH } = FULL;
  const pick = (Object.keys(SHOWN) as Phase[]).flatMap((ph) => {
    const all = m.shots.map((q, i) => (q.phase === ph ? i : -1)).filter((i) => i >= 0);
    const n = Math.min(all.length, SHOWN[ph]);
    return Array.from({ length: n }, (_, i) => all[ph === 'hold' || ph === 'rest' ? all.length - 1 : Math.round((i / Math.max(1, n - 1)) ** (ph === 'through' ? 2 : 1) * (all.length - 1))] as number);
  });
  const rows = Math.ceil((pick.length + 1) / cols);
  const W = VW * cols;
  const out = new Uint32Array(W * VH * rows);
  const cell = (i: number): number => Math.floor(i / cols) * VH * W + (i % cols) * VW;
  const dot = (o: number, p: P2, r: number, c: number): void => {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const [px, py] = [Math.round(p.x * VH + VW / 2) + x, Math.round(p.y * VH + VH / 2) + y];
      if (px >= 0 && py >= 0 && px < VW && py < VH) out[o + py * W + px] = c;
    }
  };
  for (let i = 0; i <= pick.length; i++) {
    const o = cell(i);
    const pic = m.pictures[pick[i] ?? -1];
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const grid = x % 160 === 0 || y % 90 === 0;
      const c = pic?.[y * VW + x] ?? 0;
      const g = grid ? 0xffa08a78 : y < VH / 2 ? 0xffd0a888 : 0xff4a7a5a;
      const k = (c >>> 24) / 255 || 0;
      out[o + y * W + x] = (0xff000000 | [0, 8, 16].reduce((v, b) => v | (Math.min(255, Math.round(((g >>> b) & 255) * (1 - k) + ((c >>> b) & 255) * (k || 1))) << b), 0)) >>> 0;
    }
    dot(o, { x: 0, y: 0 }, 1, 0xffffffff);
    const s = m.shots[pick[i] ?? -1];
    if (s) dot(o, { x: -0.87, y: -0.48 }, 4, COLOURS[s.phase]);
    else m.shots.forEach((q) => { dot(o, q.hand, 1, COLOURS[q.phase]); dot(o, q.tip, 2, COLOURS[q.phase]); });
  }
  return png(W, VH * rows, out, 1);
}
