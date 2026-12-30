// The runebook raised in the hand: hold B and the mouse draws a line between runes floating round where you looked
import type { Content, RuneDrawView, RuneId } from '../types';
import { runeRing } from '../content';
import type { Mouse } from './mouse';

/**
 * Pass the pen over a rune and it joins the line; pass it again (after leaving it) and it joins again. Right click
 * takes the last one back. Let go of B and the line becomes your spell; click or press Q and it is cast at once.
 */
export class RuneDraw {
  private view: RuneDrawView | null = null;
  private began = 0;
  private last = { x: 0, y: 0 };

  get up(): boolean {
    return this.view !== null;
  }

  get links(): readonly RuneId[] {
    return this.view?.links ?? [];
  }

  /** The book comes up with the runes you know ringed round where you are looking. */
  raise(c: Content, mouse: Mouse, known: readonly RuneId[], now: number): void {
    const ring = runeRing(c, known);
    this.view = { yaw: mouse.yaw, pitch: mouse.pitch, spots: ring.spots, radius: ring.radius, pen: { x: 0, y: 0 }, links: [], over: null };
    mouse.pen = { x: 0, y: 0, speed: c.rules.ring.pen };
    this.last = { x: 0, y: 0 };
    this.began = now;
  }

  /** Follows the pen since last frame: every rune it passed over joins, in the order it met them. */
  step(c: Content, mouse: Mouse): void {
    const v = this.view;
    const pen = mouse.pen;
    if (!v || !pen) return;
    const R = c.rules.ring;
    const d = Math.hypot(pen.x, pen.y);
    const most = v.radius * R.reach;
    if (d > most) {
      pen.x *= most / d;
      pen.y *= most / d;
    }
    const ax = this.last.x;
    const ay = this.last.y;
    const bx = pen.x - ax;
    const by = pen.y - ay;
    const len2 = bx * bx + by * by;
    const met: { rune: RuneId; t: number }[] = [];
    let over: RuneId | null = null;
    for (const s of v.spots) {
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((s.x - ax) * bx + (s.y - ay) * by) / len2)) : 1;
      const near = Math.hypot(ax + bx * t - s.x, ay + by * t - s.y) < R.hit;
      if (Math.hypot(pen.x - s.x, pen.y - s.y) < R.hit) over = s.rune;
      // A rune the pen was already resting on does not join again until the pen has left it.
      if (near && !(s.rune === v.over && t === 0)) met.push({ rune: s.rune, t });
    }
    // The pen has to clearly leave a rune before passing over it again counts.
    const held = v.over ? v.spots.find((s) => s.rune === v.over) : undefined;
    if (!over && held && Math.hypot(pen.x - held.x, pen.y - held.y) < R.hit * 1.6) over = held.rune;
    met.sort((p, q) => p.t - q.t);
    const links = [...v.links];
    let rest = v.over;
    for (const m of met) {
      if (m.rune === rest) continue;
      links.push(m.rune);
      rest = m.rune;
    }
    this.view = { ...v, pen: { x: pen.x, y: pen.y }, links: links.slice(0, 24), over };
    this.last = { x: pen.x, y: pen.y };
  }

  /** Right click: the last rune comes off the line. */
  undo(): void {
    if (this.view) this.view = { ...this.view, links: this.view.links.slice(0, -1) };
  }

  /** The book goes down: the runes linked, and whether it was only tapped (a quick press, nothing linked). */
  lower(c: Content, mouse: Mouse, now: number): { links: RuneId[]; tapped: boolean } {
    const links = [...this.links];
    const tapped = !links.length && now - this.began < c.rules.ring.tap * 1000;
    this.view = null;
    mouse.pen = null;
    return { links, tapped };
  }

  shown(): RuneDrawView | null {
    return this.view;
  }
}
