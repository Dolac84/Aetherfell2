// The cover over the way into a world: a page with how far things are, lifted when the place can be seen; and the quiet line of it on the title page
import { el, setText } from './pieces';

/** What each part of the way says. */
const LINES = {
  graphics: 'The world is taking shape',
  world: 'The land rises to meet you',
  asking: 'Seeking your friend',
  press: 'Your journey awaits. Press any key',
  failed: 'The world cannot be shown here. The game needs a graphics card and a browser with WebGL2: try turning on hardware acceleration, or another browser.',
} as const;

export interface CoverView {
  kind: keyof typeof LINES;
  done?: number;
  total?: number;
}

export class CoverPage {
  private readonly page: HTMLElement;
  private readonly line: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly note: HTMLElement;
  private shown = '';
  private up = false;

  constructor(private readonly host: HTMLElement) {
    this.page = el('div', 'cover', host);
    const box = el('div', 'cover-box', this.page);
    el('h1', '', box, document.title);
    this.line = el('div', 'cover-line', box);
    this.bar = el('div', 'cover-bar', box);
    this.fill = el('i', '', this.bar);
    this.note = el('div', 'cover-note', host);
  }

  /** `v` null: no cover (it fades from the view). `menu`: the title page is open, where a line tells how far the graphics are. */
  show(v: CoverView | null, menu: boolean, graphics: { done: number; total: number; failed: boolean }): void {
    const { done, total, failed } = graphics;
    setText(this.note, !menu || v ? '' : failed ? LINES.failed : total > 0 && done < total ? `${LINES.graphics} · ${done} of ${total}` : '');
    this.note.classList.toggle('bad', failed);
    if (this.up !== (v !== null)) {
      this.up = v !== null;
      this.host.classList.toggle('covered', this.up);
    }
    if (!v) return;
    const count = v.kind === 'graphics' && v.total ? ` · ${v.done} of ${v.total}` : '';
    const text = LINES[v.kind] + count;
    if (text === this.shown) return;
    this.shown = text;
    setText(this.line, text);
    this.bar.classList.toggle('hidden', v.kind === 'failed');
    this.fill.style.width = `${v.kind === 'graphics' ? ((v.done ?? 0) / Math.max(1, v.total ?? 1)) * 100 : 100}%`;
  }
}
