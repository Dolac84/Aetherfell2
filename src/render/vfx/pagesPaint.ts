// Paints the spells you cast lately where they float over the open runebook: the list, the little circle being drawn, and the spell at work in its middle
import { CONTENT, PAGES as P, itemDef } from '../../content';
import { RUNE_SHOW as S } from '../../content/runeShow';
import { VIEW_ART, heldSprite } from '../entities/spriteWarp';
import type { PageRow, PagesSeen } from '../entities/viewPages';
import { DARK, type RuneBrush, TAU, css } from './runeBrush';
import type { Rgb } from './runeColour';
import { SpellMini } from './spellMini';

const PALE: Rgb = { r: 226, g: 230, b: 236 };
const DIM: Rgb = { r: 170, g: 178, b: 190 };
const LOW: Rgb = { r: 255, g: 130, b: 100 };
/** The words' sizes against the sheet's (content/runeShow.ts): a spell's name, its cost, its letters; the narrowest a long name is squeezed. */
const TEXT = { name: 1.12, cost: 1, rune: 0.72, least: 0.62 };

type G = CanvasRenderingContext2D;

export class PagesPaint {
  private readonly mini = new SpellMini();
  /** How far each row has risen to the finger, and whether it has landed in its place. */
  private readonly lift: number[] = [];
  private readonly landed: boolean[] = [];
  private card: { id: string; pic: HTMLCanvasElement } | null = null;

  /** The book is down: the next time starts afresh. */
  rest(): void {
    this.landed.length = this.lift.length = 0;
    this.mini.step(null, 0, 0);
  }

  draw(g: G, brush: RuneBrush, p: PagesSeen, H: number, time: number, dt: number): void {
    this.mini.step(p.demo, p.t, dt);
    this.threads(g, p, H, time);
    this.circle(g, brush, p, H);
    if (p.empty) this.nothing(g, brush, p, H);
    p.rows.forEach((r, i) => this.row(g, brush, r, i, H, dt));
  }

  /** Light spun between the spine and what floats: thick as it is drawn out or in, a hair while it hangs there. */
  private threads(g: G, p: PagesSeen, H: number, time: number): void {
    const [bx, by] = [p.book.x * H, p.book.y * H];
    const ends = [...p.rows.map((r) => ({ x: r.x - (P.list.wide / 2) * Math.min(1, r.k), y: r.y, k: r.k, c: r.core })), { x: p.circle.x + P.circle.r * 0.95 * p.circle.k, y: p.circle.y, k: p.circle.k, c: p.circle.seen.core }];
    ends.forEach((q, i) => {
      if (q.k <= 0.02) return;
      const loose = 1 - Math.min(1, q.k);
      const y0 = by + (q.y * H - by) * 0.7;
      const sway = Math.sin(time * 2.3 + i * 1.9) * 3;
      for (const [w, a] of [[5, 0.1 + 0.25 * loose], [1.2, 0.22 + 0.6 * loose]] as const) {
        g.strokeStyle = css(q.c, a);
        g.lineWidth = w * (1 + loose);
        g.beginPath();
        g.moveTo(bx, y0);
        g.quadraticCurveTo((bx + q.x * H) / 2, (y0 + q.y * H) / 2 - 7 + sway, q.x * H, q.y * H);
        g.stroke();
      }
    });
  }

  private circle(g: G, brush: RuneBrush, p: PagesSeen, H: number): void {
    const c = p.circle;
    if (c.scale <= 0.02) return;
    g.save();
    g.translate(c.x * H, c.y * H);
    brush.at = { x: c.x * H, y: c.y * H, k: c.scale };
    g.save();
    g.scale(c.scale, c.scale);
    brush.circle(g, c.seen, H);
    g.restore();
    // The spell stands behind the line, in the clear middle.
    this.spell(g, p, c.seen.ring.r * S.ring.inner * c.scale * H);
    g.scale(c.scale, c.scale);
    g.globalAlpha = c.fade;
    brush.line(g, c.seen, H);
    g.globalAlpha = 1;
    brush.runes(g, c.seen, H, P.circle.rune);
    if (c.seen.pen) {
      brush.dot(g, c.seen.pen.x * H, c.seen.pen.y * H, 24, c.seen.core, 0.9);
      brush.dot(g, c.seen.pen.x * H, c.seen.pen.y * H, 9, { r: 255, g: 255, b: 255 }, 1);
    }
    g.restore();
    brush.at = { x: 0, y: 0, k: 1 };
  }

  /** The spell in miniature, `R` pixels from its middle to its edge, on a ring that turns with it. */
  private spell(g: G, p: PagesSeen, R: number): void {
    const m = this.mini;
    if (!p.demo || R < 4) return;
    const dark = g.createRadialGradient(0, 0, 0, 0, 0, R);
    dark.addColorStop(0, `${DARK}0.62)`);
    dark.addColorStop(0.75, `${DARK}0.5)`);
    dark.addColorStop(1, `${DARK}0)`);
    g.fillStyle = dark;
    g.fillRect(-R, -R, R * 2, R * 2);
    // The ring underfoot: what the eye goes round is seen by it.
    const foot = Math.max(0, m.focus.z - m.reach * 0.62);
    const q = { x: 0, y: 0, k: 1 };
    const on = (a: number, r: number): void => m.project(m.focus.x + Math.cos(a) * r * m.reach, m.focus.y + Math.sin(a) * r * m.reach, foot, q);
    g.strokeStyle = css(p.circle.seen.core, 0.4);
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i <= 32; i++) {
      on((i / 32) * TAU, 0.62);
      if (i) g.lineTo(q.x * R, q.y * R);
      else g.moveTo(q.x * R, q.y * R);
    }
    for (let i = 0; i < 12; i++) {
      on((i / 12) * TAU, 0.62);
      g.moveTo(q.x * R, q.y * R);
      on((i / 12) * TAU, i % 3 ? 0.55 : 0.42);
      g.lineTo(q.x * R, q.y * R);
    }
    g.stroke();
    if (p.demo.spell.delivery.type === 'brand' && p.held) this.blade(g, p.held, R);
    for (const shining of [false, true]) {
      g.globalCompositeOperation = shining ? 'lighter' : 'source-over';
      m.each((x, y, size, r, gr, b, a, shines) => {
        if (shines !== shining) return;
        const s = Math.max(1.5, size * R);
        g.fillStyle = `rgba(${r | 0},${gr | 0},${b | 0},${Math.min(1, a * 1.25).toFixed(2)})`;
        g.fillRect(x * R - s / 2, y * R - s / 2, s, s);
      });
    }
    g.globalCompositeOperation = 'source-over';
  }

  /** What you hold, standing in the middle for a brand to cling to; flat as all things here are, it turns with the eye. */
  private blade(g: G, id: string, R: number): void {
    if (this.card?.id !== id) {
      const px = heldSprite(id, itemDef(CONTENT, id)).px;
      const side = Math.round(Math.sqrt(px.length)) || VIEW_ART;
      const pic = document.createElement('canvas');
      pic.width = pic.height = side;
      pic.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(px.slice().buffer), side, side), 0, 0);
      this.card = { id, pic };
    }
    const q = { x: 0, y: 0, k: 1 };
    this.mini.project(0, 0, 1.1, q);
    const tall = (1.15 / this.mini.reach) * R;
    g.save();
    g.translate(q.x * R, q.y * R);
    const flat = Math.cos(this.mini.yaw);
    g.scale(Math.sign(flat || 1) * Math.max(0.12, Math.abs(flat)), 1);
    g.rotate(-Math.PI / 4);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.card.pic, -tall / 2, -tall / 2, tall, tall);
    g.restore();
  }

  private row(g: G, brush: RuneBrush, r: PageRow, i: number, H: number, dt: number): void {
    const lift = (this.lift[i] = (this.lift[i] ?? 0) + ((r.over ? 1 : 0) - (this.lift[i] ?? 0)) * (1 - Math.exp(-dt * P.lift.rate)));
    if (r.k <= 0.03) return;
    if (!this.landed[i] && r.k > 0.96) {
      this.landed[i] = true;
      brush.burst((r.x - P.list.wide / 2) * H, r.y * H, r.core, 7, 120);
    }
    const a = Math.min(1, r.k * 1.2);
    const [W, T] = [P.list.wide * H, P.list.tall * H];
    const flare = r.picked ? 1 : 0;
    g.save();
    g.translate((r.x - P.lift.by * lift) * H, r.y * H);
    const size = r.k * (1 + P.lift.size * lift + 0.12 * flare);
    g.scale(size, size);
    // A ribbon of shade to read against, frayed out at both ends.
    const [x0, x1] = [-W / 2, W / 2];
    const h = T * 0.88;
    const band = (c: Rgb, k: number): CanvasGradient => {
      const s = g.createLinearGradient(x0 - 14, 0, x1 + 10, 0);
      s.addColorStop(0, css(c, 0));
      s.addColorStop(0.07, css(c, k));
      s.addColorStop(0.8, css(c, k * 0.85));
      s.addColorStop(1, css(c, 0));
      return s;
    };
    g.fillStyle = band({ r: 6, g: 7, b: 16 }, (0.66 + 0.14 * lift) * a);
    g.fillRect(x0 - 14, -h / 2, W + 24, h);
    if (lift > 0.02 || flare) {
      g.fillStyle = band(r.core, (0.2 * lift + 0.5 * flare) * a);
      g.fillRect(x0 - 14, -h / 2, W + 24, h);
    }
    // Light along its edges, running through the elements' colours.
    const edge = g.createLinearGradient(x0, 0, x1, 0);
    r.hues.forEach((c, k) => edge.addColorStop(r.hues.length > 1 ? (k / (r.hues.length - 1)) * 0.75 : 0.4, css(c, (0.3 + 0.7 * Math.max(lift, flare)) * a)));
    edge.addColorStop(1, css(r.hues[r.hues.length - 1] ?? r.core, 0));
    g.fillStyle = edge;
    const line = 1 + lift;
    g.fillRect(x0, h / 2 - line, W * (0.35 + 0.65 * Math.max(lift, r.shown ? 0.4 : 0)), line);
    if (lift > 0.02) g.fillRect(x0, -h / 2, W * lift, line);
    // A spark at its head: steady and ringed on the spell you have ready.
    brush.dot(g, x0 + 5, 0, 5 + 5 * lift + (r.ready ? 3 : 0), r.core, (r.ready ? 1 : 0.55) * a);
    if (r.ready) {
      g.strokeStyle = css(r.core, a);
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(x0 + 5, 0, 5.5, 0, TAU);
      g.stroke();
    }
    const T0 = S.sheet.text;
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    brush.say(g, r.cost, x1 - 4, 0, T0 * TEXT.cost, r.low ? LOW : DIM, a);
    const room = W - 18 - g.measureText(r.cost).width - 14;
    g.textAlign = 'left';
    const full = T0 * TEXT.name;
    g.font = `600 ${full}px ${brush.font}`;
    const fit = Math.max(TEXT.least, Math.min(1, room / g.measureText(r.name).width));
    brush.say(g, r.name, x0 + 18, -h * 0.17, full * fit, r.over || r.shown ? r.core : PALE, a);
    const each = Math.min(T0 * TEXT.rune * 1.35, room / Math.max(1, r.runes.length));
    r.runes.forEach((q, k) => {
      const lit = k < r.lit;
      g.save();
      g.translate(x0 + 18 + each * (k + 0.5), h * 0.25);
      brush.cuts(g, q.glyph, T0 * TEXT.rune, [[3.6, `${DARK}.9)`], [1.7, css(q.c, (lit ? 1 : 0.4) * a)]]);
      g.restore();
    });
    g.restore();
  }

  private nothing(g: G, brush: RuneBrush, p: PagesSeen, H: number): void {
    const k = Math.min(1, p.circle.k);
    if (k <= 0.05) return;
    const x = p.book.x * H + (P.list.x + P.list.wide / 2) * H * k;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    brush.say(g, p.empty, x, p.book.y * H - 10, S.sheet.text * 1.15, PALE, k);
    brush.say(g, 'Hold B to draw a spell', x, p.book.y * H + 12, S.sheet.text, DIM, k);
  }
}
