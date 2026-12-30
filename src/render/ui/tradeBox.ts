// The trade box over the talk: their goods and your bag, what you ask for and what you put in, and the offer
import type { Entity, ItemId, ItemStack } from '../../types';
import { addItem, bagOf, countItem, removeItem } from '../../types';
import { CONTENT, itemDef } from '../../content';
import { esc, iconUrl } from './bagParts';
import { makeMovable } from './movable';

/** Click a thing to put one in (shift: ten, ctrl: all); click it in the box, or right-click, to take one back. */
export class TradeBox {
  private readonly el: HTMLElement;
  private give: ItemStack[] = [];
  private take: ItemStack[] = [];
  private who = -1;
  private key = '';
  private last: { goods: readonly ItemStack[]; bag: readonly ItemStack[] } = { goods: [], bag: [] };

  constructor(host: HTMLElement, private readonly offer: (give: ItemStack[], take: ItemStack[]) => void, private readonly laid: (id: string) => void) {
    this.el = document.createElement('div');
    this.el.className = 'panel page trade hidden';
    host.appendChild(this.el);
    makeMovable(this.el, 'trade', true);
    this.el.addEventListener('click', (ev) => this.press(ev, false));
    this.el.addEventListener('contextmenu', (ev) => this.press(ev, true));
  }

  private press(ev: MouseEvent, back: boolean): void {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('[data-k]');
    if (!t) return;
    ev.preventDefault();
    const k = t.dataset.k ?? '';
    if (k === 'deal') {
      if (this.give.length || this.take.length) this.offer(this.give, this.take);
      this.give = [];
      this.take = [];
      this.key = '';
      return;
    }
    const id = t.dataset.id ?? '';
    const list = k === 'take' || k === 'untake' ? this.take : this.give;
    const from = list === this.take ? this.last.goods : this.last.bag;
    const n = ev.ctrlKey ? Infinity : ev.shiftKey ? 10 : 1;
    if (back || k.startsWith('un')) removeItem(list, id, Math.min(n, countItem(list, id)));
    else addItem(list, id, Math.min(n, countItem(from, id) - countItem(list, id)));
    this.laid(id);
    for (let i = list.length - 1; i >= 0; i--) if ((list[i]?.count ?? 0) <= 0) list.splice(i, 1);
    this.key = '';
  }

  update(e: Entity): void {
    const d = e.player?.dialogue;
    const t = d?.trade;
    this.el.classList.toggle('hidden', !t);
    if (!d || !t) {
      this.who = -1;
      return;
    }
    if (d.speaker !== this.who) {
      this.who = d.speaker;
      this.give = [];
      this.take = [];
    }
    const bag = bagOf(e);
    this.last = { goods: t.goods, bag };
    const key = JSON.stringify([t, bag, this.give, this.take]);
    if (key === this.key) return;
    this.key = key;
    const ask = new Map<ItemId, number>(t.goods.map((g) => [g.id, g.ask]));
    const coin = `<img class="c" alt="" src="${iconUrl(CONTENT.rules.currency)}">`;
    const name = (id: ItemId): string => itemDef(CONTENT, id)?.name ?? id;
    // Clicking a ware also shows its note, so you see what you just put in the box.
    const ware = (k: string, id: ItemId, n: number, price: number | undefined): string =>
      n <= 0 ? '' : `<button class="ware" data-k="${k}" data-id="${esc(id)}" data-tip="${esc(`${name(id)}${n > 1 ? ` ×${n}` : ''}\n${price === undefined ? (k === 'give' ? 'They will not buy this' : '') : `${price} each`}`)}"><img alt="" draggable="false" src="${iconUrl(id)}"><span class="n">${n > 1 ? n : ''}</span><span class="p">${price ?? '?'}</span></button>`;
    const row = (k: string, s: ItemStack, price: number): string =>
      `<div class="row" data-k="${k}" data-id="${esc(s.id)}"><img alt="" src="${iconUrl(s.id)}">${s.count} × ${esc(name(s.id))}<b>${price * s.count}</b></div>`;
    const sum = (l: ItemStack[], p: (id: ItemId) => number): number => l.reduce((a, s) => a + p(s.id) * s.count, 0);
    const askOf = (id: ItemId): number => ask.get(id) ?? 0;
    const bidOf = (id: ItemId): number => t.bids[id] ?? 0;
    const none = '<span class="dim">Nothing</span>';
    const theirs = t.goods.map((g) => ware('take', g.id, g.count - countItem(this.take, g.id), g.ask)).join('');
    const yours = bag.map((s) => ware('give', s.id, s.count - countItem(this.give, s.id), t.bids[s.id])).join('');
    this.el.innerHTML =
      `<div class="cols"><div class="col"><h3>${esc(d.speakerName)} <small>${coin}${countItem(t.goods, CONTENT.rules.currency)}</small></h3><div class="goods">${theirs || none}</div></div>` +
      `<div class="col"><h3>You</h3><div class="goods">${yours || none}</div></div></div>` +
      `<div class="cols box"><div class="col">${this.take.map((s) => row('untake', s, askOf(s.id))).join('')}<div class="sum">${coin}${sum(this.take, askOf)}</div></div>` +
      `<div class="col">${this.give.map((s) => row('ungive', s, bidOf(s.id))).join('')}<div class="sum">${coin}${sum(this.give, bidOf)}</div></div></div>` +
      `<button class="deal" data-k="deal"${this.give.length || this.take.length ? '' : ' disabled'}>Offer</button>`;
  }
}
