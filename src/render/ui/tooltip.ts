// Click notes for the whole page: single-click anything with data-tip (or a title) and a small note shows beside the cursor.
import { toUi, uiView } from './uiScale';
/**
 * One tip box for everything. Windows just put the words on their elements:
 * `el.dataset.tip = 'Name\nmore lines'` (the first line is the heading). A plain `title` is taken
 * over the first time it is clicked, so the browser's own grey box never shows. Nothing shows on
 * hover: a note appears only where you single-click, and goes when the mouse moves on or looks around.
 */
export const TIP_CSS = `
#ui .tip { position: fixed; z-index: 100; pointer-events: none; max-width: 280px; font-size: 12px; line-height: 1.35; }
#ui .tip b { display: block; color: var(--gold); margin-bottom: 2px; }
#ui .tip div { color: var(--text); }
#ui.prestart > .tip:not(.hidden) { display: block !important; }
`;

export class Tooltips {
  private readonly el: HTMLElement;
  private target: Element | null = null;
  private text = '';

  constructor(host: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'tip note hidden';
    host.appendChild(this.el);
    document.addEventListener('click', (ev) => this.show(ev), { passive: true });
    document.addEventListener('pointermove', (ev) => {
      if (this.text && Math.hypot(ev.clientX - this.at.x, ev.clientY - this.at.y) > 40) this.hide();
    }, { passive: true });
    document.addEventListener('pointerdown', () => this.hide(), { passive: true });
    document.addEventListener('pointerlockchange', () => this.hide());
    document.addEventListener('keydown', () => this.hide());
  }

  private at = { x: 0, y: 0 };

  private show(ev: MouseEvent): void {
    if (document.pointerLockElement || ev.detail > 1 || !(ev.target instanceof Element)) return this.hide();
    this.at = { x: ev.clientX, y: ev.clientY };
    const over = ev.target.closest('[data-tip],[title]');
    if (over instanceof HTMLElement || over instanceof SVGElement) {
      const title = over.getAttribute('title');
      if (title !== null) {
        if (title) over.dataset.tip = title;
        over.removeAttribute('title');
      }
    }
    const text = (over as HTMLElement | null)?.dataset?.tip ?? '';
    if (!text) return this.hide();
    this.fill(over, text);
    this.place(ev.clientX, ev.clientY);
  }

  private fill(over: Element | null, text: string): void {
    this.target = over;
    this.text = text;
    const [head = '', ...rest] = text.split('\n');
    this.el.replaceChildren();
    const b = document.createElement('b');
    b.textContent = head;
    this.el.appendChild(b);
    for (const line of rest) {
      const d = document.createElement('div');
      d.textContent = line;
      this.el.appendChild(d);
    }
    this.el.classList.remove('hidden');
  }

  /** `px, py`: the pointer on the page. The note sits in the scaled layer, so it is placed in the layer's pixels. */
  private place(px: number, py: number): void {
    const x = toUi(px);
    const y = toUi(py);
    const view = uiView();
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const left = x + 18 + w > view.w ? x - w - 8 : x + 18;
    const top = y + 20 + h > view.h ? y - h - 8 : y + 20;
    this.el.style.left = `${Math.max(2, left)}px`;
    this.el.style.top = `${Math.max(2, top)}px`;
  }

  private hide(): void {
    if (!this.target && !this.text) return;
    this.target = null;
    this.text = '';
    this.el.classList.add('hidden');
  }
}
