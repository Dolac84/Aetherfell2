// Paints the runes you draw in the air on a sheet of its own pixels over the view, so letters and words stay sharp at any game resolution
import type { RuneLayout, RuneSeen } from '../entities/viewRunes';
import { runeCuts } from '../../content/runeArt';
import { RUNE_SHOW as S } from '../../content/runeShow';
import type { Rgb } from './runeColour';

const TAU = Math.PI * 2;
const SHADE: Rgb = { r: 6, g: 7, b: 16 };
const DARK = 'rgba(6,7,16,';
const css = (c: Rgb, a: number): string => `rgba(${c.r | 0},${c.g | 0},${c.b | 0},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
const FONT = "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif";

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

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  c: Rgb;
}

export class RuneSheet {
  private canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private shown = false;
  private readonly trail: { x: number; y: number; age: number }[] = [];
  private readonly sparks: Spark[] = [];
  private slammed = false;

  /** `under`: the game's own canvas, whose place and size on the page this one takes. */
  constructor(private readonly under: HTMLCanvasElement) {}

  dispose(): void {
    this.canvas?.remove();
    this.canvas = this.g = null;
  }

  draw(l: RuneLayout | null, dt: number): void {
    if (!l && !this.sparks.length) {
      if (this.shown && this.canvas) this.canvas.style.display = 'none';
      this.shown = false;
      this.trail.length = 0;
      return;
    }
    const g = this.open();
    if (!g || !this.canvas) return;
    const { width: W, height: H } = this.canvas;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.translate(W / 2, H / 2);
    if (l) {
      this.circle(g, l, H);
      this.line(g, l, H);
      this.runes(g, l, H);
      this.words(g, l, H, W);
      this.pen(g, l, H, dt);
      this.flash(g, l, H);
    }
    this.fly(g, dt);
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

  /** The magic circle behind the runes: a dark breath to read against, two rings with letters running between them, and a star that gains a point with every rune linked. */
  private circle(g: CanvasRenderingContext2D, l: RuneLayout, H: number): void {
    const { r, k, spin } = l.ring;
    const R = r * H;
    if (R < 2 || k <= 0) return;
    g.save();
    g.translate(l.ring.x * H, l.ring.y * H);
    const shade = g.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 1.75);
    shade.addColorStop(0, `${DARK}${(0.3 * k).toFixed(3)})`);
    shade.addColorStop(0.6, `${DARK}${(0.42 * k).toFixed(3)})`);
    shade.addColorStop(1, `${DARK}0)`);
    g.fillStyle = shade;
    g.beginPath();
    g.arc(0, 0, R * 1.75, 0, TAU);
    g.fill();
    const beat = 0.55 + 0.45 * l.pulse;
    // The rings run through the elements' colours and back to the first, turning as they go.
    const paint = (a: number, dark: number): CanvasGradient | string => {
      const n = l.hues.length;
      if (n < 2) return css(l.hues[0] ?? l.core, a);
      const turn = g.createConicGradient(spin * 0.5, 0, 0);
      for (let i = 0; i <= n; i++) {
        const c = l.hues[i % n] as Rgb;
        turn.addColorStop(i / n, css({ r: c.r * dark, g: c.g * dark, b: c.b * dark }, a));
      }
      return turn;
    };
    const ring = (rr: number, w: number, a: number): void => {
      for (const [wide, c, k2] of [[w + 2.4, SHADE, 0.7], [w + 5, null, 0.22], [w, null, 1]] as const) {
        g.strokeStyle = c ? css(c, a * k2 * k) : paint(a * k2 * k, 1);
        g.lineWidth = wide;
        g.beginPath();
        g.arc(0, 0, rr, 0, TAU);
        g.stroke();
      }
    };
    ring(R * S.ring.inner, 1.2, 0.5 * beat);
    ring(R * S.ring.outer * (1 + 0.02 * l.pulse), 1.4, 0.6 * beat);
    ring(R * S.ring.rim * (1 + 0.03 * l.pulse), 2, 0.8 * beat);
    if (l.pulse > 0) ring(R * (S.ring.rim + (1 - l.pulse) * 0.35), 2.5, l.pulse * 0.8);
    // Between the rings the letters linked so far run round and round; plain ticks before there are any.
    const letters = l.runes.filter((q) => q.linked);
    const slots = 36;
    const mid = (R * (S.ring.outer + S.ring.rim)) / 2;
    for (let i = 0; i < slots; i++) {
      const a = (i / slots) * TAU + spin * 0.5;
      g.save();
      g.rotate(a);
      g.translate(0, -mid);
      const q = letters[i % Math.max(1, letters.length)];
      if (q) this.cuts(g, q.glyph, R * 0.075, [[1.4, css(q.c, 0.75 * beat * k)]]);
      else {
        g.fillStyle = css(l.core, 0.4 * k);
        g.fillRect(-0.75, -R * (i % 3 ? 0.02 : 0.04), 1.5, R * (i % 3 ? 0.04 : 0.08));
      }
      g.restore();
    }
    const points = Math.min(9, 3 + l.line.length);
    const jump = points < 5 ? 1 : points < 7 ? 2 : 3;
    g.rotate(-spin);
    g.strokeStyle = paint((0.34 + 0.4 * l.pulse) * k, 0.8);
    g.lineWidth = 1.2;
    for (let i = 0; i < points; i++) {
      const [a, b] = [(i / points) * TAU, ((i + jump) / points) * TAU];
      g.beginPath();
      g.moveTo(Math.sin(a) * R * S.ring.inner, -Math.cos(a) * R * S.ring.inner);
      g.lineTo(Math.sin(b) * R * S.ring.inner, -Math.cos(b) * R * S.ring.inner);
      g.stroke();
    }
    g.restore();
  }

  /** The drawn line: a wide glow, a bright core, and light running along it toward the newest rune. */
  private line(g: CanvasRenderingContext2D, l: RuneLayout, H: number): void {
    const pts = l.pen && l.line.length ? [...l.line, l.pen] : l.line;
    if (pts.length < 2) return;
    g.lineJoin = g.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1] as { x: number; y: number }, pts[i] as { x: number; y: number }];
      const loose = l.pen !== null && i === pts.length - 1;
      const [dx, dy] = [(b.x - a.x) * H, (b.y - a.y) * H];
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const n = Math.max(2, Math.ceil(len / 9));
      // It quivers like a live thing: hardly at rest, hard as a rune joins, most in its middle.
      const amp = (loose ? 2.6 : 1.1) + l.pulse * 4;
      g.beginPath();
      for (let s = 0; s <= n; s++) {
        const t = s / n;
        const w = Math.sin(t * Math.PI) * amp * Math.sin(t * len * 0.09 - l.time * 17 + i * 2.1) * Math.cos(t * len * 0.05 + l.time * 11);
        const [x, y] = [a.x * H + dx * t - (dy / len) * w, a.y * H + dy * t + (dx / len) * w];
        if (s) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      const k = loose ? 0.75 : 1;
      for (const [w, c, al] of [[8, SHADE, 0.45], [11, l.edge, 0.16], [6, l.edge, 0.4], [3, l.core, 0.95], [1.2, { r: 255, g: 255, b: 255 }, 0.9]] as const) {
        g.lineWidth = w * (1 + l.pulse * 0.4);
        g.strokeStyle = css(c, al * k);
        g.stroke();
      }
      for (let q = 0; q < Math.ceil(len / 60); q++) {
        const t = (l.time * (150 / len) + q / Math.ceil(len / 60)) % 1;
        this.dot(g, a.x * H + dx * t, a.y * H + dy * t, 4.5, l.core, 0.9);
      }
    }
  }

  private runes(g: CanvasRenderingContext2D, l: RuneLayout, H: number): void {
    const touched = l.pen !== null;
    for (const r of [...l.runes].sort((a, b) => Number(a.over) - Number(b.over))) {
      if (r.k < 0.04) continue;
      const lit = r.linked || r.over;
      const breathe = touched && !lit ? Math.sin(l.time * 2.2 + r.x * 9 + r.y * 7) * 1.2 : 0;
      const size = S.sheet.rune * r.k * (r.over ? S.sheet.over : 1) * (1 + 0.35 * r.flash);
      const [x, y] = [r.x * H, r.y * H + breathe];
      const back = size * 0.82;
      g.fillStyle = `${DARK}${(0.72 * Math.min(1, r.k)).toFixed(3)})`;
      g.beginPath();
      g.arc(x, y, back, 0, TAU);
      g.fill();
      if (lit) this.dot(g, x, y, back * (1.7 + r.flash), r.c, 0.35 + 0.4 * r.flash);
      g.strokeStyle = css(r.c, lit ? 0.95 : 0.4);
      g.lineWidth = lit ? 2 : 1;
      g.beginPath();
      g.arc(x, y, back, 0, TAU);
      g.stroke();
      if (r.flash > 0) {
        g.strokeStyle = css(r.c, r.flash);
        g.lineWidth = 1 + 2 * r.flash;
        g.beginPath();
        g.arc(x, y, back * (1 + (1 - r.flash) * 1.6), 0, TAU);
        g.stroke();
      }
      g.save();
      g.translate(x, y);
      this.cuts(g, r.glyph, size, lit ? [[6, `${DARK}.9)`], [3.6, css(r.c, 1)], [1.4, '#fff']] : [[5, `${DARK}.9)`], [2.6, css(r.c, 1)]]);
      g.restore();
      if (r.flash > 0.93) this.burst(x, y, r.c, 9, 130);
    }
  }

  /** A letter's cuts round the middle, `size` tall, stroked with each of `pens` in turn. */
  private cuts(g: CanvasRenderingContext2D, glyph: string, size: number, pens: readonly (readonly [number, string])[]): void {
    g.beginPath();
    for (const [x0, y0, x1, y1] of runeCuts(glyph)) {
      g.moveTo((x0 - 0.5) * size * 0.7, (0.5 - y0) * size);
      g.lineTo((x1 - 0.5) * size * 0.7, (0.5 - y1) * size);
    }
    g.lineCap = 'round';
    for (const [w, c] of pens) {
      g.lineWidth = w;
      g.strokeStyle = c;
      g.stroke();
    }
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
    if (gone > 3 && Math.random() < gone / 24) this.burst(x, y, l.core, 1, 45);
    this.dot(g, x, y, 15, l.core, 0.8);
    this.dot(g, x, y, 5, { r: 255, g: 255, b: 255 }, 1);
  }

  private words(g: CanvasRenderingContext2D, l: RuneLayout, H: number, W: number): void {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const say = (text: string, x: number, y: number, size: number, c: Rgb, a: number): void => {
      g.font = `600 ${size}px ${FONT}`;
      g.lineWidth = Math.max(3.5, size * 0.28);
      g.strokeStyle = `${DARK}${(0.92 * a).toFixed(3)})`;
      g.strokeText(text, Math.round(x), Math.round(y));
      g.fillStyle = css(c, a);
      g.fillText(text, Math.round(x), Math.round(y));
    };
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
    this.dot(g, x, y, H * (0.12 + 0.12 * out), l.core, l.slam);
    g.strokeStyle = css(l.core, l.slam);
    g.lineWidth = 1 + 5 * l.slam;
    g.beginPath();
    g.ellipse(x, y, H * (0.08 + 0.26 * out), H * (0.05 + 0.16 * out), -0.1, 0, TAU);
    g.stroke();
    if (!this.slammed) this.burst(x, y, l.core, 26, 330);
    this.slammed = true;
  }

  private dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: Rgb, a: number): void {
    const s = g.createRadialGradient(x, y, 0, x, y, r);
    s.addColorStop(0, css(c, a));
    s.addColorStop(0.4, css(c, a * 0.45));
    s.addColorStop(1, css(c, 0));
    g.fillStyle = s;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  private burst(x: number, y: number, c: Rgb, n: number, speed: number): void {
    for (let i = 0; i < n && this.sparks.length < 160; i++) {
      const a = Math.random() * TAU;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.25 + Math.random() * 0.35, c });
    }
  }

  private fly(g: CanvasRenderingContext2D, dt: number): void {
    const list = this.sparks;
    const slow = Math.exp(-3.5 * dt);
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i] as Spark;
      s.age += dt;
      if (s.age >= s.life) {
        list.splice(i, 1);
        continue;
      }
      s.vx *= slow;
      s.vy = s.vy * slow + 160 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const k = 1 - s.age / s.life;
      g.fillStyle = css(s.c, k);
      const z = k > 0.5 ? 3 : 2;
      g.fillRect(Math.round(s.x), Math.round(s.y), z, z);
    }
  }
}
