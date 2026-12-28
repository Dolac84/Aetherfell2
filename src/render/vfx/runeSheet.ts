// Paints the runes you draw in the air on a sheet of its own pixels over the view, so letters and words stay sharp at any game resolution
import type { RuneLayout, RuneSeen } from '../entities/viewRunes';
import { RUNE_SHOW as S } from '../../content/runeShow';
import { CONTENT } from '../../content';
import type { MiniKind } from '../miniMap';
import { FONT, RuneBrush, TAU, css } from './runeBrush';
import { PagesPaint } from './pagesPaint';
import type { Rgb } from './runeColour';

const hex = (s: string): Rgb => ({ r: parseInt(s.slice(1, 3), 16), g: parseInt(s.slice(3, 5), 16), b: parseInt(s.slice(5, 7), 16) });
/** The names on the small map, in the full map's colours (render/miniMap.ts `MiniKind`). */
const NAMES: Record<MiniKind, Rgb> = { 0: hex(CONTENT.hud.mapFound), 1: hex(CONTENT.hud.mapUnknown), 2: hex(CONTENT.hud.mapFriend), 4: hex(CONTENT.hud.mapHeart) };

/** The sheet's size for a window `w` x `h` screen pixels: whole screen pixels to each of its own, near `lines` down. */
export function sheetSize(w: number, h: number): { w: number; h: number; px: number } {
  const px = Math.max(1, Math.round(h / S.sheet.lines));
  return { w: Math.max(1, Math.round(w / px)), h: Math.max(1, Math.round(h / px)), px };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Where each rune's name goes: outside the ring beside its rune. One that would lie over another waits until its rune is touched. */
export function nameBoxes(runes: readonly RuneSeen[], mid: { x: number; y: number }, h: number, wide: (text: string) => number): Map<RuneSeen, Box> {
  const out = new Map<RuneSeen, Box>();
  const taken: Box[] = [];
  const order = [...runes].sort((a, b) => Number(b.over) - Number(a.over) || Number(b.linked) - Number(a.linked));
  const gap = S.sheet.rune * 0.75;
  for (const r of order) {
    const [dx, dy] = [r.x - mid.x, r.y - mid.y];
    const l = Math.hypot(dx, dy) || 1;
    const w = wide(r.name);
    const tall = S.sheet.text * 1.1;
    const x = r.x * h + (dx / l) * (gap + w / 2);
    const y = r.y * h + (dy / l) * (gap + tall / 2);
    const box = { x: x - w / 2, y: y - tall / 2, w, h: tall };
    const hits = taken.some((b) => box.x < b.x + b.w + 3 && b.x < box.x + box.w + 3 && box.y < b.y + b.h && b.y < box.y + box.h);
    if (hits && !r.over) continue;
    taken.push(box);
    out.set(r, box);
  }
  return out;
}

export class RuneSheet {
  private canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private shown = false;
  private readonly trail: { x: number; y: number; age: number }[] = [];
  private readonly brush = new RuneBrush();
  private readonly pages = new PagesPaint();
  private slammed = false;
  private risen = 0;

  /** `under`: the game's own canvas, whose place and size on the page this one takes. */
  constructor(private readonly under: HTMLCanvasElement) {}

  dispose(): void {
    this.canvas?.remove();
    this.canvas = this.g = null;
  }

  draw(l: RuneLayout | null, dt: number): void {
    if (!l && !this.brush.sparks.length) {
      if (this.shown && this.canvas) this.canvas.style.display = 'none';
      this.shown = false;
      this.trail.length = 0;
      this.risen = 0;
      this.pages.rest();
      return;
    }
    const g = this.open();
    if (!g || !this.canvas) return;
    const { width: W, height: H } = this.canvas;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.translate(W / 2, H / 2);
    if (l) {
      this.brush.circle(g, l, H);
      this.brush.line(g, l, H);
      this.brush.runes(g, l, H);
      this.words(g, l, H, W);
      if (l.map) this.map(g, l.map, l.core, H, W, dt);
      if (l.pages) this.pages.draw(g, this.brush, l.pages, H, l.time, dt);
      this.pen(g, l, H, dt);
      this.flash(g, l, H);
    }
    this.brush.fly(g, dt);
  }

  private open(): CanvasRenderingContext2D | null {
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.style.cssText = 'position:absolute;image-rendering:pixelated;pointer-events:none;display:none';
      this.under.parentElement?.appendChild(this.canvas);
      this.g = this.canvas.getContext('2d');
    }
    if (!this.shown) this.canvas.style.display = 'block';
    this.shown = true;
    const { width, height } = this.under.style;
    const [w, h] = [parseFloat(width) || this.under.width, parseFloat(height) || this.under.height];
    const size = sheetSize(w * devicePixelRatio, h * devicePixelRatio);
    if (this.canvas.width !== size.w || this.canvas.height !== size.h) {
      this.canvas.width = size.w;
      this.canvas.height = size.h;
    }
    if (this.canvas.style.width !== width || this.canvas.style.height !== height) {
      this.canvas.style.width = width;
      this.canvas.style.height = height;
    }
    return this.g;
  }

  /** Over the small map: its names, north's letter on the ring, and sparks struck off the ring as the land climbs, seats and turns. */
  private map(g: CanvasRenderingContext2D, m: NonNullable<RuneLayout['map']>, c: Rgb, H: number, W: number, dt: number): void {
    const k = Math.min(1, m.k);
    const squash = Math.sin(m.tilt);
    const rim = (far: number): { x: number; y: number } => {
      const a = Math.random() * TAU;
      return { x: (m.x + Math.cos(a) * m.r * far) * H, y: (m.y + Math.sin(a) * m.r * far * squash) * H };
    };
    const rising = m.k > this.risen && k < 1;
    const seated = this.risen < 1 && m.k >= 1;
    if (seated) for (let i = 0; i < 14; i++) {
      const p = rim(1.12);
      this.brush.burst(p.x, p.y, c, 1, 150);
    }
    const struck = (rising ? 70 : 0) + Math.min(60, Math.abs(m.turn) * 14);
    if (Math.random() < struck * dt) {
      const p = rim(rising ? k : 1.12);
      this.brush.burst(p.x, p.y, c, 1, rising ? 90 : 45);
    }
    this.risen = m.k;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    this.brush.say(g, 'N', m.north.x * H, m.north.y * H, S.sheet.text + 2, c, k);
    for (const l of m.labels) this.brush.say(g, l.text, (l.x - 0.5) * W, (l.y - 0.5) * H, S.sheet.text - 1, NAMES[l.kind], l.alpha * k);
  }

  private pen(g: CanvasRenderingContext2D, l: RuneLayout, H: number, dt: number): void {
    const tr = this.trail;
    for (const p of tr) p.age += dt;
    while (tr.length && (tr[0]?.age ?? 0) > 0.28) tr.shift();
    if (!l.pen) return;
    const [x, y] = [l.pen.x * H, l.pen.y * H];
    const last = tr.at(-1);
    const gone = last ? Math.hypot(x - last.x, y - last.y) : 0;
    if (!last || gone > 1) tr.push({ x, y, age: 0 });
    g.lineCap = 'round';
    for (let i = 1; i < tr.length; i++) {
      const [a, b] = [tr[i - 1] as { x: number; y: number }, tr[i] as { x: number; y: number; age: number }];
      const k = 1 - b.age / 0.28;
      g.strokeStyle = css(l.edge, k * 0.6);
      g.lineWidth = 1 + 7 * k;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    if (gone > 3 && Math.random() < gone / 24) this.brush.burst(x, y, l.core, 1, 45);
    this.brush.dot(g, x, y, 15, l.core, 0.8);
    this.brush.dot(g, x, y, 5, { r: 255, g: 255, b: 255 }, 1);
  }

  private words(g: CanvasRenderingContext2D, l: RuneLayout, H: number, W: number): void {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const say = (text: string, x: number, y: number, size: number, c: Rgb, a: number): void => this.brush.say(g, text, x, y, size, c, a);
    const k = Math.max(0, l.ring.k * 2 - 1);
    if (!l.pen || k <= 0) return;
    g.font = `600 ${S.sheet.text}px ${FONT}`;
    const boxes = nameBoxes(l.runes, l.ring, H, (t) => g.measureText(t).width);
    for (const [r, b] of boxes) {
      const lit = r.linked || r.over;
      say(r.name, b.x + b.w / 2, b.y + b.h / 2, r.over ? S.sheet.text + 3 : S.sheet.text, lit ? r.c : { r: 214, g: 222, b: 232 }, k);
    }
    // What it makes so far, in the clear middle of the ring, kept in view when you are turned.
    const x = Math.max(-W / 2 + 150, Math.min(W / 2 - 150, l.ring.x * H));
    const y = Math.max(-H / 2 + 40, Math.min(H / 2 - 60, l.ring.y * H));
    if (l.title) say(l.title, x, y - S.sheet.title * 0.4, S.sheet.title * (1 + 0.12 * l.pulse), l.core, k);
    if (l.note) say(l.note, x, y + S.sheet.title * 0.65, S.sheet.text + 1, l.low ? l.core : { r: 228, g: 232, b: 238 }, k);
  }

  /** The covers meeting: light bursts from between them. */
  private flash(g: CanvasRenderingContext2D, l: RuneLayout, H: number): void {
    if (l.slam <= 0) {
      this.slammed = false;
      return;
    }
    const [x, y] = [l.book.x * H, l.book.y * H];
    const out = 1 - l.slam;
    this.brush.dot(g, x, y, H * (0.12 + 0.12 * out), l.core, l.slam);
    g.strokeStyle = css(l.core, l.slam);
    g.lineWidth = 1 + 5 * l.slam;
    g.beginPath();
    g.ellipse(x, y, H * (0.08 + 0.26 * out), H * (0.05 + 0.16 * out), -0.1, 0, TAU);
    g.stroke();
    if (!this.slammed) this.brush.burst(x, y, l.core, 26, 330);
    this.slammed = true;
  }


}
