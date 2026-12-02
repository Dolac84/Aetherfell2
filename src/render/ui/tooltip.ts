// Hover tooltips for the whole page: anything with data-tip (or a title) shows a small box beside the game cursor.
/**
 * One tip box for everything. Windows just put the words on their elements:
 * `el.dataset.tip = 'Name\nmore lines'` (the first line is the heading). A plain `title` is taken
 * over the first time it is hovered, so the browser's own grey box never shows. Hidden while the
 * mouse looks around (pointer lock) or drags something.
 */
export const TIP_CSS = `
#ui .tip { position: fixed; z-index: 100; pointer-events: none; max-width: 280px; padding: 5px 8px; background: var(--ink); border: 1px solid var(--brass); box-shadow: 0 0 0 1px #000, 3px 3px 0 #0008; font-size: 12px; line-height: 1.35; }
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
    this.el.className = 'tip hidden';
    host.appendChild(this.el);
    document.addEventListener('pointermove', (ev) => this.move(ev), { passive: true });
    document.addEventListener('pointerdown', () => this.hide(), { passive: true });
    document.addEventListener('pointerlockchange', () => this.hide());
  }

  private move(ev: PointerEvent): void {
    if (document.pointerLockElement || ev.buttons !== 0 || !(ev.target instanceof Element)) return this.hide();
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
    if (over !== this.target || text !== this.text) this.fill(over, text);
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

  private place(x: number, y: number): void {
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const left = x + 18 + w > innerWidth ? x - w - 8 : x + 18;
    const top = y + 20 + h > innerHeight ? y - h - 8 : y + 20;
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
