// The life, stamina and aether flasks: see-through glass on a shelf, the liquid level is the value and sloshes as you move, turn, jump and get hit.
import { CONTENT } from '../../content';
import type { Entity, HudTheme } from '../../types';
import { el } from './pieces';

/** One flask: what it holds and the theme colours of its liquid (top, bottom). */
interface VesselDef {
  name: string;
  top: keyof HudTheme;
  bottom: keyof HudTheme;
}
const VESSELS: readonly VesselDef[] = [
  { name: 'Life', top: 'hpTop', bottom: 'hpBottom' },
  { name: 'Stamina', top: 'stTop', bottom: 'stBottom' },
  { name: 'Aether', top: 'mpTop', bottom: 'mpBottom' },
];

const W = 26;
const H = 52;
const MID = (W - 1) / 2;
/** Liquid fills the straight body only, so the level reads as a plain share of full. */
const BODY_TOP = 20;
const BODY_BOTTOM = 51;
/** Below this share the glass glows a warning. */
const LOW = 0.25;
/** How the liquid moves: pull back to level, pull between neighbours, how fast it calms. */
const STIFF = 34;
const SPREAD = 40;
const CALM = 1.1;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Half-width of the glass at a row (cork, lip, neck, shoulder, body, round foot); -1 = outside. */
function halfWidth(y: number): number {
  if (y < 1) return -1;
  if (y < 5) return 3.5;
  if (y < 7) return 4.5;
  if (y < 13) return 3;
  if (y < BODY_TOP) return 3 + Math.sin(((y - 13) / 7) * Math.PI * 0.5) * 8;
  if (y < 47) return 11 + Math.sin(((y - BODY_TOP) / 27) * Math.PI) * 0.6;
  const t = (y - 47) / 4.6;
  return t < 1 ? 11 * Math.sqrt(1 - t * t) : -1;
}

/** The glass's outline never changes: each row's half-width, and each texel 0 outside, 1 inside, 2 the glass wall. */
const ROW_HW = Float64Array.from({ length: H }, (_, y) => halfWidth(y));
const SHAPE = new Uint8Array(W * H);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = x - MID;
    const hw = halfWidth(y);
    const inside = hw >= 0 && Math.abs(dx) <= hw - 0.7;
    const near = (r: number): boolean => halfWidth(r) >= 0 && Math.abs(dx) <= halfWidth(r) + 0.6;
    SHAPE[y * W + x] = inside ? 1 : near(y) || near(y - 1) || near(y + 1) ? 2 : 0;
  }
}

/** How the bearer moved since last frame, shared by all three flasks. */
interface Motion {
  /** Sideways push on the liquid (texels of surface tilt across the flask). */
  tilt: number;
  /** An up/down jolt (jump, landing, a blow). */
  jolt: number;
}

class Vessel {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D | null;
  private readonly img: ImageData;
  private readonly top: [number, number, number];
  private readonly bottom: [number, number, number];
  private readonly h = new Float32Array(W);
  private readonly v = new Float32Array(W);
  private bubbles: { x: number; y: number; s: number }[] = [];
  private shown = -1;
  private seed = 1;

  constructor(parent: HTMLElement, private readonly def: VesselDef, readonly index: number) {
    this.canvas = el('canvas', 'vessel', parent);
    this.canvas.width = W;
    this.canvas.height = H;
    this.g = this.canvas.getContext('2d');
    this.img = new ImageData(W, H);
    this.top = rgb(CONTENT.hud[def.top]);
    this.bottom = rgb(CONTENT.hud[def.bottom]);
    this.seed = index * 977 + 13;
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  update(now: number, max: number, m: Motion, dt: number, t: number): void {
    const v = max > 0 ? Math.max(0, Math.min(1, now / max)) : 0;
    if (Math.abs(v - this.shown) > 0.002) {
      if (this.shown >= 0 && v > this.shown) {
        // Filling: bubbles rise from the bottom.
        for (let i = 0; i < 1 + (v - this.shown) * 30 && this.bubbles.length < 14; i++) this.bubbles.push({ x: MID + (this.rand() - 0.5) * 16, y: BODY_BOTTOM - 1, s: 6 + this.rand() * 8 });
      } else if (this.shown >= 0) for (let x = 0; x < W; x++) this.v[x] = (this.v[x] ?? 0) + (this.rand() - 0.5) * (this.shown - v) * 160;
      this.shown = v;
      this.canvas.dataset.tip = `${this.def.name}\n${Math.round(now)} of ${Math.round(max)}`;
    }
    // Surface waves: each column springs toward the tilt the motion asks for and toward its neighbours.
    let energy = 0;
    for (let x = 0; x < W; x++) {
      const h = this.h[x] ?? 0;
      const want = m.tilt * (x - MID) * (0.8 + this.index * 0.1);
      const lap = (this.h[x - 1] ?? h) + (this.h[x + 1] ?? h) - 2 * h;
      let vv = (this.v[x] ?? 0) + ((want - h) * STIFF + lap * SPREAD) * dt + m.jolt * Math.cos(((x - MID) / MID) * Math.PI); // one smooth slosh, never a comb
      vv *= Math.exp(-CALM * dt);
      this.v[x] = vv;
      energy += Math.abs(vv);
    }
    for (let x = 0; x < W; x++) this.h[x] = Math.max(-9, Math.min(9, (this.h[x] ?? 0) + (this.v[x] ?? 0) * dt));
    this.bubbles = this.bubbles.filter((b) => (b.y -= b.s * dt) > BODY_BOTTOM - v * (BODY_BOTTOM - BODY_TOP));
    if (energy < 0.05 && !this.bubbles.length && v >= LOW && this.painted) return;
    this.paint(v, t);
  }

  private painted = false;

  private paint(v: number, t: number): void {
    this.painted = true;
    const d = this.img.data;
    const level = BODY_BOTTOM - v * (BODY_BOTTOM - BODY_TOP);
    const low = v < LOW ? 0.5 + 0.5 * Math.sin(t * 6) : 0;
    d.fill(0);
    for (let y = 0; y < H; y++) {
      const hw = ROW_HW[y] ?? -1;
      for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4;
        const dx = x - MID;
        const shape = SHAPE[y * W + x] ?? 0;
        // Outside the glass stays clear (d was cleared above).
        if (shape === 0) continue;
        const inside = shape === 1;
        const wall = shape === 2;
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        if (y < 5) {
          // Cork, tied with cord at the neck.
          const k = 0.75 + ((x * 7 + y * 3) % 5) * 0.06 - (y === 1 ? 0.2 : 0) - (wall ? 0.25 : 0);
          r = 128 * k;
          g = 92 * k;
          b = 56 * k;
          a = 255;
        } else if (inside) {
          const curve = Math.cos((dx / Math.max(1, hw)) * 1.35);
          const surf = level - (this.h[x] ?? 0);
          if (y >= surf && y >= BODY_TOP - 6) {
            const s = Math.max(0, Math.min(1, (y - BODY_TOP) / (BODY_BOTTOM - BODY_TOP)));
            const k = 0.5 + 0.55 * curve + (y < surf + 1 ? 0.45 : 0);
            r = (this.top[0] + (this.bottom[0] - this.top[0]) * s) * k;
            g = (this.top[1] + (this.bottom[1] - this.top[1]) * s) * k;
            b = (this.top[2] + (this.bottom[2] - this.top[2]) * s) * k;
            a = y < surf + 1 ? 235 : 170 + (1 - curve) * 60;
            for (const bb of this.bubbles) if (Math.abs(bb.x - x) < 0.8 && Math.abs(bb.y - y) < 0.8) (r = r * 0.5 + 120), (g = g * 0.5 + 120), (b = b * 0.5 + 120), (a = 220);
          } else {
            // Empty glass: barely there, a breath of tint.
            r = 170;
            g = 200;
            b = 210;
            a = 22 + (1 - curve) * 40;
          }
          // A highlight down the left of the glass, a glint on the shoulder, etched quarter marks on the right.
          if (Math.round(dx) === -Math.round(hw * 0.55) && y > 7 && y < 48) (r = r * 0.3 + 190), (g = g * 0.3 + 190), (b = b * 0.3 + 190), (a = Math.max(a, 150));
          if (y >= 15 && y <= 17 && Math.round(dx) === -Math.round(hw * 0.3)) (r = 255), (g = 255), (b = 255), (a = 230);
          if (y >= BODY_TOP && y < BODY_BOTTOM && Math.round(dx) === Math.round(hw) - 1 && Math.abs(((BODY_BOTTOM - y) % ((BODY_BOTTOM - BODY_TOP) / 4))) < 1) (r = r * 0.4 + 140), (g = g * 0.4 + 130), (b = b * 0.4 + 110), (a = Math.max(a, 200));
        } else {
          const lit = dx < 0 ? 1.2 : 0.75;
          r = (110 + low * 150) * lit;
          g = (130 - low * 60) * lit;
          b = (135 - low * 70) * lit;
          a = 210;
          if (y === 6) (r = 60), (g = 46), (b = 30);
        }
        d[o] = Math.min(255, r);
        d[o + 1] = Math.min(255, g);
        d[o + 2] = Math.min(255, b);
        d[o + 3] = a;
      }
    }
    this.g?.putImageData(this.img, 0, 0);
  }
}

/** The flasks standing on their shelf: life, stamina, aether, left to right. */
export class Vessels {
  private readonly all: Vessel[];
  private last = 0;
  private prev: { vx: number; vy: number; angle: number; z: number; zv: number; hp: number } | null = null;

  constructor(parent: HTMLElement) {
    this.all = VESSELS.map((d, i) => new Vessel(parent, d, i));
  }

  /** `values` in the order of VESSELS: [now, max] each; `e` is who carries them (their motion stirs the liquid). */
  update(values: readonly (readonly [number, number])[], e: Entity): void {
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, Math.max(0.001, now - (this.last || now - 0.016)));
    this.last = now;
    const m: Motion = { tilt: 0, jolt: 0 };
    const p = this.prev;
    if (p) {
      const ax = (e.vel.x - p.vx) / dt;
      const ay = (e.vel.y - p.vy) / dt;
      // Sideways acceleration on screen (right = -sin, cos) and turning both throw the liquid the other way.
      const side = -Math.sin(e.angle) * ax + Math.cos(e.angle) * ay;
      const turn = Math.atan2(Math.sin(e.angle - p.angle), Math.cos(e.angle - p.angle)) / dt;
      m.tilt = Math.max(-1.4, Math.min(1.4, -side * 0.07 - turn * 0.3));
      const zv = (e.z - p.z) / dt;
      // Jumps and landings, blows taken, and a little bounce in every step.
      const speed = Math.hypot(e.vel.x, e.vel.y);
      m.jolt = Math.max(-60, Math.min(60, (zv - p.zv) * 1.5)) + (e.hp < p.hp ? Math.min(60, (p.hp - e.hp) * 4) : 0) + Math.sin(now * 11) * Math.min(6, speed) * 20 * dt; // per second, not per frame
      this.prev = { vx: e.vel.x, vy: e.vel.y, angle: e.angle, z: e.z, zv, hp: e.hp };
    } else this.prev = { vx: e.vel.x, vy: e.vel.y, angle: e.angle, z: e.z, zv: 0, hp: e.hp };
    this.all.forEach((v, i) => v.update(values[i]?.[0] ?? 0, values[i]?.[1] ?? 0, m, dt, now));
  }
}
