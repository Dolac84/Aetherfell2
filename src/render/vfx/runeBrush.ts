// The strokes runes are drawn in the air with: circle, line, letters, words, glints and sparks, shared by the ring you draw on and the pages of spells you cast
import type { RuneLayout } from '../entities/viewRunes';
import { runeCuts } from '../../content/runeArt';
import { RUNE_SHOW as S } from '../../content/runeShow';
import type { Rgb } from './runeColour';

export const TAU = Math.PI * 2;
const SHADE: Rgb = { r: 6, g: 7, b: 16 };
export const DARK = 'rgba(6,7,16,';
export const css = (c: Rgb, a: number): string => `rgba(${c.r | 0},${c.g | 0},${c.b | 0},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
export const FONT = "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif";

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  c: Rgb;
}

export class RuneBrush {
  readonly font = FONT;
  readonly sparks: Spark[] = [];
  /** Where and how large what is being painted lies on the sheet, for the sparks it throws: they fly over the whole of it. */
  at = { x: 0, y: 0, k: 1 };

  /** Words in light with a dark edge, readable over anything. */
  say(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, c: Rgb, a: number): void {
    g.font = `600 ${size}px ${FONT}`;
    g.lineWidth = Math.max(3.5, size * 0.28);
    g.strokeStyle = `${DARK}${(0.92 * a).toFixed(3)})`;
    g.strokeText(text, Math.round(x), Math.round(y));
    g.fillStyle = css(c, a);
    g.fillText(text, Math.round(x), Math.round(y));
  }

  /** The magic circle behind the runes: a dark breath to read against, two rings with letters running between them, and a star that gains a point with every rune linked. */
  circle(g: CanvasRenderingContext2D, l: RuneLayout, H: number): void {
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
  line(g: CanvasRenderingContext2D, l: RuneLayout, H: number): void {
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

  /** `big`: their size against the drawing book's. */
  runes(g: CanvasRenderingContext2D, l: RuneLayout, H: number, big = 1): void {
    const touched = l.pen !== null;
    for (const r of [...l.runes].sort((a, b) => Number(a.over) - Number(b.over))) {
      if (r.k < 0.04) continue;
      const lit = r.linked || r.over;
      const breathe = touched && !lit ? Math.sin(l.time * 2.2 + r.x * 9 + r.y * 7) * 1.2 : 0;
      const size = S.sheet.rune * big * r.k * (r.over ? S.sheet.over : 1) * (1 + 0.35 * r.flash);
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
  cuts(g: CanvasRenderingContext2D, glyph: string, size: number, pens: readonly (readonly [number, string])[]): void {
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

  dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: Rgb, a: number): void {
    const s = g.createRadialGradient(x, y, 0, x, y, r);
    s.addColorStop(0, css(c, a));
    s.addColorStop(0.4, css(c, a * 0.45));
    s.addColorStop(1, css(c, 0));
    g.fillStyle = s;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  burst(x0: number, y0: number, c: Rgb, n: number, speed0: number): void {
    const { x, y, speed } = { x: this.at.x + x0 * this.at.k, y: this.at.y + y0 * this.at.k, speed: speed0 * this.at.k };
    for (let i = 0; i < n && this.sparks.length < 160; i++) {
      const a = Math.random() * TAU;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.25 + Math.random() * 0.35, c });
    }
  }

  fly(g: CanvasRenderingContext2D, dt: number): void {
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
