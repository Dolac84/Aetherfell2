// The dialogue window: what is said, and your answers in groups, picked by mouse, number or arrow keys
import type { DialogueOption, DialogueView } from '../../types';
import { talkGroups } from '../../content/talkGroups';
import { esc } from './pieces';

export type TalkKey = 'up' | 'down' | 'left' | 'right' | 'go' | number;

/** With more answers than this they get headings, and the talk above makes room. */
const FEW = 6;
/** Answers with a number key: 1 to 9, then 0. */
const KEYS = 10;

const idOf = (o: DialogueOption | undefined): string => (o ? `${o.action}|${o.arg ?? ''}` : '');

export class TalkWindow {
  private drawn = '';
  private buttons: HTMLButtonElement[] = [];
  private options: readonly DialogueOption[] = [];
  private speaker = -1;
  /** The lit answer (a place in `buttons`), -1 for none; `keyed`: lit by the arrow keys, not the pointer. */
  private lit = -1;
  private keyed = false;
  /** The answer that opened the page now shown: stepping back lights it again. */
  private opened = '';
  private picked = '';
  /** The option Escape picks (step back, else farewell), -1 for none. */
  leaveAt = -1;

  constructor(private readonly box: HTMLElement, private readonly choose: (i: number) => void) {
    // A clicked answer must not keep the focus, or Enter would press it as well as the lit one.
    box.addEventListener('mousedown', (ev) => { if (this.placeOf(ev) >= 0) ev.preventDefault(); });
    box.addEventListener('click', (ev) => {
      const b = this.buttons[this.placeOf(ev)];
      if (!b) return;
      this.picked = idOf(this.options[Number(b.dataset.i)]);
      this.choose(Number(b.dataset.i));
    });
    // Only a pointer that moves lights an answer: a list drawn under a resting one leaves the keys alone.
    box.addEventListener('mousemove', (ev) => {
      if (!ev.movementX && !ev.movementY) return;
      const at = this.placeOf(ev);
      if (at < 0 && this.keyed) return;
      this.keyed = false;
      this.light(at);
    });
    box.addEventListener('scroll', () => this.cue(), true);
    new ResizeObserver(() => this.cue()).observe(box);
    box.addEventListener('mouseleave', () => { if (!this.keyed) this.light(-1); });
  }

  update(d: DialogueView | null): void {
    const key = d ? `${d.speaker}|${d.mood}|${d.text}|${d.log.join('|')}|${!!d.trade}|${d.options.map((o) => o.label).join('|')}` : '';
    if (key === this.drawn) return;
    this.drawn = key;
    this.box.classList.toggle('hidden', !d);
    const was = { id: idOf(this.options[Number(this.buttons[this.lit]?.dataset.i ?? -1)]), first: idOf(this.options[0]), speaker: this.speaker, top: this.box.querySelector('.opts')?.scrollTop ?? 0 };
    this.options = d?.options ?? [];
    this.speaker = d?.speaker ?? -1;
    const back = this.options.findIndex((o) => o.action === 'back');
    this.leaveAt = back >= 0 ? back : this.options.findIndex((o) => o.action === 'farewell');
    if (!d) {
      this.buttons = [];
      this.lit = -1;
      this.keyed = false;
      return;
    }
    this.draw(d);
    // The same list again (something was asked from it) stays where it was; a new page starts at its top.
    const same = was.speaker === this.speaker && was.first === idOf(this.options[0]);
    const opts = this.box.querySelector('.opts');
    if (opts && same) opts.scrollTop = was.top;
    const find = (id: string): number => (id ? this.buttons.findIndex((b) => idOf(this.options[Number(b.dataset.i)]) === id) : -1);
    const kept = find(was.id);
    const again = kept < 0 && this.keyed && !same ? find(this.opened) : kept;
    if (!same) this.opened = this.picked;
    this.lit = -1;
    this.light(again >= 0 ? again : this.keyed && !same && was.speaker === this.speaker ? 0 : -1);
    this.cue();
  }

  /** Fades the edge of the list past which there are more answers. */
  private cue(): void {
    const o = this.box.querySelector('.opts');
    if (!o) return;
    o.classList.toggle('above', o.scrollTop > 2);
    o.classList.toggle('below', o.scrollTop + o.clientHeight < o.scrollHeight - 2);
  }

  /** A key meant for the talk; false when it had nothing to do here. */
  press(k: TalkKey): boolean {
    if (typeof k === 'number') {
      const b = this.buttons.find((o) => o.dataset.n === String(k));
      b?.click();
      return !!b;
    }
    if (k === 'go') {
      const b = this.buttons[this.lit];
      b?.click();
      return !!b;
    }
    this.keyed = true;
    this.light(this.next(k));
    return true;
  }

  private placeOf(ev: Event): number {
    const b = ev.target instanceof Element ? ev.target.closest('button') : null;
    return b ? this.buttons.indexOf(b) : -1;
  }

  private light(at: number): void {
    if (at === this.lit) return;
    this.buttons[this.lit]?.classList.remove('lit');
    this.lit = at;
    const b = this.buttons[at];
    b?.classList.add('lit');
    if (this.keyed) b?.scrollIntoView({ block: 'nearest' });
  }

  /** The answer beside the lit one, or in the nearest row above or below it, as they stand on screen. */
  private next(k: 'up' | 'down' | 'left' | 'right'): number {
    const from = this.buttons[this.lit]?.getBoundingClientRect();
    if (!from) return 0;
    if (k === 'left' || k === 'right') return Math.max(0, Math.min(this.buttons.length - 1, this.lit + (k === 'left' ? -1 : 1)));
    const way = k === 'up' ? -1 : 1;
    let best = this.lit;
    let least = Infinity;
    this.buttons.forEach((b, i) => {
      const r = b.getBoundingClientRect();
      const down = (r.top - from.top) * way;
      const far = down * 1000 + Math.abs(r.left - from.left);
      if (down > from.height / 2 && far < least) [best, least] = [i, far];
    });
    return best;
  }

  private draw(d: DialogueView): void {
    const line = (l: string, now: boolean): string => {
      const k = l.indexOf(': ');
      const who = k > 0 && k < 32 ? l.slice(0, k) : '';
      const you = who === 'You';
      return `<div class="line${you ? ' you' : ''}${now ? ' now' : ''}">${who ? `<i>${esc(who)}</i>` : ''}${esc(who ? l.slice(k + 2) : l)}</div>`;
    };
    const past = d.log.slice(0, -1).map((l) => line(l, false)).join('');
    const groups = talkGroups(d.options);
    const answers = groups.filter((g) => g.id !== 'out');
    const many = answers.reduce((n, g) => n + g.at.length, 0) > FEW;
    let n = 0;
    const btn = (i: number): string => {
      const key = i === this.leaveAt ? 'Esc' : n < KEYS ? String(++n % 10) : '';
      return `<button data-i="${i}" data-n="${key}">${key ? `<kbd>${key}</kbd>` : ''}<span>${esc(d.options[i]?.label ?? '')}</span></button>`;
    };
    const opts = many
      ? answers.map((g) => `<div class="row">${answers.length > 1 ? `<div class="head">${esc(g.heading)}</div>` : ''}<div class="group">${g.at.map(btn).join('')}</div></div>`).join('')
      : answers.length ? `<div class="group">${answers.flatMap((g) => g.at).map(btn).join('')}</div>` : '';
    const outs = groups.filter((g) => g.id === 'out').flatMap((g) => g.at).map(btn).join('');
    this.box.classList.toggle('many', many);
    this.box.classList.toggle('dealing', !!d.trade);
    this.box.innerHTML = `<h2>${esc(d.speakerName)}<small>${esc(d.role)}</small>${d.mood ? `<span class="mood ${esc(d.mood)}">${esc(d.mood)}</span>` : ''}</h2>`
      + `<div class="talk">${past}${line(`${d.speakerName}: ${d.text}`, true)}</div><div class="opts">${opts}</div><div class="outs">${outs}</div>`;
    const log = this.box.querySelector('.talk');
    if (log) log.scrollTop = log.scrollHeight;
    this.buttons = [...this.box.querySelectorAll('button')];
  }
}
