// Who has stopped you, and why: the view narrowed between two dark bars with their name across it, while they have their say
import type { Entity } from '../../types';
import { CONTENT } from '../../content';
import { el, esc } from './pieces';

export class SceneCard {
  private readonly box: HTMLElement;
  private shown = '';

  constructor(host: HTMLElement) {
    this.box = el('div', 'scene', host);
    this.box.innerHTML = '<i></i><div></div><i></i>';
  }

  update(e: Entity | null | undefined): void {
    const s = e?.player?.scene;
    const key = s ? `${s.kind}|${s.speaker}|${s.since}` : '';
    if (key === this.shown) return;
    this.shown = key;
    this.box.classList.toggle('on', !!s);
    // Words stay while the bars draw back.
    const card = this.box.querySelector('div');
    if (!s || !card) return;
    const head = CONTENT.scenes.rows[s.kind].head;
    card.innerHTML = `<small>${esc(head)}</small><b>${esc(s.title)}</b><em>${esc(s.sub)}</em>`;
  }
}
