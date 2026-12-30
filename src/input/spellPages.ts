// The runebook held open on the spells you cast lately: the mouse moves a finger over the list, the row under it is shown on the left page
import type { RuneId, SpellPagesView } from '../types';
import { PAGES, pageRowUnder } from '../content';
import type { Mouse } from './mouse';

export class SpellPages {
  private view: SpellPagesView | null = null;
  /** When the spell on the left page was put there (ms). */
  private from = 0;

  get up(): boolean {
    return this.view !== null;
  }

  open(mouse: Mouse, rows: readonly (readonly RuneId[])[], known: readonly RuneId[], now: number): void {
    const P = PAGES.pen;
    this.view = { rows, known, pen: { x: P.x, y: P.y }, over: null, shown: rows.length ? 0 : -1, since: 0, picked: false };
    this.from = now;
    mouse.pen = { x: P.x, y: -P.y, speed: P.speed };
  }

  step(mouse: Mouse, now: number): void {
    const v = this.view;
    const pen = mouse.pen;
    if (!v || !pen) return;
    const P = PAGES.pen;
    pen.x = Math.max(-P.wide, Math.min(P.wide, pen.x));
    pen.y = Math.max(-P.tall, Math.min(P.tall, pen.y));
    const over = pageRowUnder(pen.x, -pen.y, v.rows.length);
    const shown = over ?? v.shown;
    if (shown !== v.shown) this.from = now;
    this.view = { ...v, pen: { x: pen.x, y: -pen.y }, over, shown, since: (now - this.from) / 1000 };
  }

  /** Chooses the spell under the finger, if there is one; the book is seen with it chosen for a frame, then closed. */
  pick(): readonly RuneId[] | null {
    const v = this.view;
    const runes = v && v.over !== null ? v.rows[v.over] : undefined;
    if (!v || !runes) return null;
    this.view = { ...v, picked: true };
    return runes;
  }

  get picked(): boolean {
    return !!this.view?.picked;
  }

  close(mouse: Mouse): void {
    this.view = null;
    mouse.pen = null;
  }

  shown(): SpellPagesView | null {
    return this.view;
  }
}
