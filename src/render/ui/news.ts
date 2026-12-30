// News on the screen: big centred announcements that take turns, and the short message log beside the flasks.
import { makeMovable } from './movable';
import { el, esc } from './pieces';

export class News {
  private readonly toastEl: HTMLElement;
  private readonly log: HTMLElement;
  private toastTimer = 0;
  private toastNext = 0;
  private toastShown = '';
  private readonly toasts: string[] = [];

  constructor(host: HTMLElement) {
    this.toastEl = el('div', 'toast', host);
    this.log = el('div', 'note log', host);
    makeMovable(this.log, 'hud.log');
  }

  /** Big centred news (a place found, a skill up). Several at once take turns instead of overwriting each other. */
  toast(title: string, sub = ''): void {
    const html = `${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
    if (html === this.toastShown && this.toastTimer) return;
    if (this.toasts.includes(html)) return;
    this.toasts.push(html);
    if (this.toasts.length > 4) this.toasts.shift();
  }

  /** One line in the message log; it fades after a while. */
  line(text: string): void {
    const d = el('div', '', this.log, esc(text));
    setTimeout(() => (d.style.opacity = '0'), 6000);
    setTimeout(() => d.remove(), 7000);
    while (this.log.children.length > 6) this.log.firstElementChild?.remove();
  }

  update(now: number): void {
    if (this.toastTimer && now > this.toastTimer) {
      this.toastEl.style.opacity = '0';
      this.toastTimer = 0;
      this.toastNext = now + 900; // let it fade before the next one comes up
    }
    if (this.toastTimer || now < this.toastNext) return;
    const next = this.toasts.shift();
    if (next === undefined) return;
    this.toastEl.innerHTML = this.toastShown = next;
    this.toastEl.style.opacity = '1';
    this.toastTimer = now + (this.toasts.length ? 2600 : 3500);
  }
}
