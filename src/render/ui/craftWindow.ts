// The making window (K): recipes you know in dropdown groups, what each needs against what you carry, and the work under way
import type { SimState } from '../../types';
import type { CraftGroupDef, CraftMakes, Entity, ItemStack, RecipeDef } from '../../types';
import { bagOf } from '../../types';
import { takeCount } from '../../content/crafting';
import { giftAt, thriftOf } from '../../sim/hearts';
import { CONTENT, aName, craftName, craftProblem, dialsOf, halfKnown, haveFor, itemDef, parseGear, recipeAt, takeName, workProgress, workTicks } from '../../content';
import { makeMovable } from './movable';
import { el, esc } from './pieces';
import { forecastHtml, halfHtml, shardsHtml } from './craftForecast';

export interface CraftCallbacks {
  /** Start working this recipe ('' stops). */
  craft(recipe: string): void;
  close(): void;
}

/** Where what a recipe makes ends up, for what is built or set down rather than packed: each is made as a piece to hold and place (sim/rpg/pieces). */
function where(r: RecipeDef): string {
  const m = r.makes;
  const hold = 'Made as a piece for your pack. Hold it and a ghost shows where it goes as you look; click to place it, T to turn it.';
  if (m.structure) return `${hold} It stands a few steps ahead with its door toward you, where nothing stands yet.`;
  if (m.ground) return `${hold} It paves the bare ground you look at.`;
  if (m.tile) return `${hold} It needs the ground or a piece beside it to hold it up.`;
  if (m.thing) return CONTENT.things[m.thing]?.claims ? `${hold} Where it stands becomes your home.` : hold;
  return '';
}

function makesKind(r: RecipeDef): CraftMakes {
  const m = r.makes;
  return m.hull ? 'hull' : m.structure ? 'structure' : m.ground ? 'ground' : m.tile ? 'tile' : m.thing ? 'thing' : 'item';
}

function fits(g: CraftGroupDef, r: RecipeDef): boolean {
  if (g.makes && !g.makes.includes(makesKind(r))) return false;
  const item = r.makes.item ? itemDef(CONTENT, r.makes.item) : undefined;
  if (g.category && !(item && g.category.includes(item.category))) return false;
  if (g.has) {
    const made: object | undefined = item ?? (r.makes.thing ? CONTENT.things[r.makes.thing] : undefined);
    if (!made || !g.has.some((t) => t in made)) return false;
  }
  return !g.work || g.work.some((w) => r[w]);
}

/** Recipes never change, so each one's group is worked out once. */
const groupCache = new Map<string, number>();
function groupOf(id: string): number {
  let g = groupCache.get(id);
  if (g === undefined) {
    const r = CONTENT.recipes[id];
    g = r ? CONTENT.craftGroups.findIndex((d) => fits(d, r)) : -1;
    if (g < 0) g = CONTENT.craftGroups.length;
    groupCache.set(id, g);
  }
  return g;
}

const OPEN_KEY = 'no-grave-but-the-road.craftGroups';

function readOpen(): Set<string> | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(OPEN_KEY) ?? 'null');
    return Array.isArray(raw) ? new Set(raw.filter((v): v is string => typeof v === 'string')) : null;
  } catch {
    return null;
  }
}

export class CraftWindow {
  readonly el: HTMLElement;
  open = false;
  private key = '';
  private pick = '';
  private pct: HTMLElement | null = null;
  /** The make chosen for forged pieces: dial -> option (left out = as it comes). */
  private want: Record<string, string> = {};
  private cart: readonly ItemStack[] = [];
  private near: readonly Entity[] = [];
  private state: SimState | undefined;
  private cartName = '';
  /** Dropdowns left open, remembered on this computer; null until first shown (then the picked recipe's group opens). */
  private opened = readOpen();

  constructor(host: HTMLElement, private readonly cb: CraftCallbacks) {
    this.el = el('div', 'panel book runebook craftbook hidden', host);
    makeMovable(this.el, 'craftbook', true);
  }

  /** The share of its materials a recipe takes where they stand. */
  private share(e: Entity, id: string): number {
    return this.state ? thriftOf(this.state, CONTENT, e, id) : 1;
  }

  private groupName(i: number): string {
    return CONTENT.craftGroups[i]?.name ?? 'Other';
  }

  toggle(force?: boolean): void {
    this.open = force ?? !this.open;
    this.key = '';
    this.el.classList.toggle('hidden', !this.open);
  }

  /** `cart` is what is stored in the cart you pull (called `cartName`): recipes take from it too. `near`: things round you (workplaces count). */
  update(e: Entity, cart: readonly ItemStack[] = this.cart, cartName = this.cartName, near: readonly Entity[] = this.near, state = this.state): void {
    this.state = state;
    this.cart = cart;
    this.cartName = cartName;
    this.near = near;
    const sh = e.actor?.sheet;
    if (!sh || !e.actor) return;
    const known = sh.known ?? [];
    // Recipes on the way to being learned: shown dim after the known ones.
    const half = halfKnown(CONTENT, e);
    if (!known.includes(this.pick) && !half.includes(this.pick)) this.pick = known[0] ?? '';
    const w = e.actor.working;
    const wp = workProgress(CONTENT, e);
    const wr = wp?.recipe;
    const pct = wp ? Math.min(99, Math.floor(100 * wp.share)) : -1;
    // The share done is left out: rebuilding the window at every percent swallowed clicks and hover. It is written in place below.
    const key = `${this.state && giftAt(this.state, CONTENT, e.pos.x, e.pos.y, 'thrift') ? 'thrift' : ''}|${known.join(',')}|${this.pick}|${JSON.stringify(bagOf(e))}|${JSON.stringify(cart)}|${e.actor.weapon ?? ''}|${w?.recipe ?? ''}|${wp?.away ?? ''}|${JSON.stringify(this.want)}|${half.join(',')}|${Math.floor(((sh.watched ?? {})[CONTENT.recipes[this.pick]?.lore ?? this.pick] ?? 0) / 2)}|${this.near.map((o) => `${o.id}:${Math.round(o.hp)}`).join(',')}`;
    if (key === this.key) {
      if (this.pct && this.pct.textContent !== `${pct}%`) this.pct.textContent = `${pct}%`;
      return;
    }
    this.key = key;
    // What you could make right now comes first and stands out; the rest keep the order they were learned in.
    const ready = new Set(known.filter((id) => craftProblem(CONTENT, e, id, cart, this.share(e, id)) === null));
    const groups: string[][] = [];
    for (const id of [...known.filter((id) => ready.has(id)), ...known.filter((id) => !ready.has(id)), ...half]) {
      if (CONTENT.recipes[id]) (groups[groupOf(id)] ??= []).push(id);
    }
    const opened = (this.opened ??= new Set(this.pick ? [this.groupName(groupOf(this.pick))] : []));
    const list = groups
      .map((ids, gi) => {
        if (!ids?.length) return '';
        const name = this.groupName(gi);
        const now = ids.filter((id) => ready.has(id)).length;
        const learned = ids.filter((id) => known.includes(id)).length;
        const buttons = ids
          .map((id) => `<button class="rune${id === this.pick ? ' on' : ''}${ready.has(id) ? ' ready' : ''}${known.includes(id) ? '' : ' half'}" data-r="${esc(id)}"><small>${esc(known.includes(id) || !CONTENT.recipes[id]?.lore ? (CONTENT.recipes[id]?.name ?? id) : craftName(CONTENT, id))}</small></button>`)
          .join('');
        return `<details class="group" data-g="${esc(name)}"${opened.has(name) ? ' open' : ''}><summary>${esc(name)}<small${now ? ' class="ready"' : ''}>${now || learned}</small></summary><div class="grid">${buttons}</div></details>`;
      })
      .join('');
    const r = CONTENT.recipes[this.pick];
    const form = r?.grade && r.makes.item ? parseGear(CONTENT.gear, r.makes.item)?.form : undefined;
    const dials = form ? dialsOf(CONTENT.gear, form) : [];
    let detail = '<div class="problem">Pick things up to learn what they make.</div>';
    const learning = !!r && !known.includes(this.pick);
    if (r && learning) detail = halfHtml(e, this.pick, r, cart);
    else if (r) {
      const share = this.share(e, this.pick);
      const needs = r.takes
        .map((t) => {
          const all = haveFor(CONTENT, e, t, cart);
          const inCart = all - haveFor(CONTENT, e, t);
          const n = takeCount(t, share);
          return `<div${all < n ? ' class="short"' : ''}>· ${n}${n < t.count ? ` <s>${t.count}</s>` : ''} ${esc(takeName(CONTENT, t))} <small>(you have ${all}${inCart ? `, ${inCart} in the ${esc(cartName)}` : ''})</small></div>`;
        })
        .join('');
      const extra = [r.tool ? `a tool to ${r.tool} with` : '', r.heat ? 'a fire close by' : '', recipeAt(CONTENT, r, e) ? aName(Object.values(CONTENT.things).find((d) => d.workplace === recipeAt(CONTENT, r, e))?.name ?? 'workplace') : ''].filter(Boolean).join(', ');
      const why = craftProblem(CONTENT, e, this.pick, cart, share);
      detail = `<div class="spellname">${esc(r.name)}</div>${needs}${share < 1 ? '<div class="up"><small>The ember under this place makes it with less.</small></div>' : ''}
        ${extra ? `<div>Needs ${esc(extra)}.</div>` : ''}
        ${where(r) ? `<div><small>${esc(where(r))}</small></div>` : ''}
        <div>${esc(r.skill)} · about ${Math.round(workTicks(CONTENT, r, e, 1, this.want))} s at your hands</div>
        ${forecastHtml(e, r, this.near, cart, this.want, share)}${shardsHtml(e, r, this.want)}
        ${dials.length ? `<div>Made as you choose:</div>${dials.map((d) => `<label class="dial"><small>${esc(d.id.replace(/([A-Z])/g, ' $1').toLowerCase())}</small><select data-d="${esc(d.id)}">${['', ...d.options].map((o) => `<option value="${esc(o)}"${(this.want[d.id] ?? '') === o ? ' selected' : ''}>${esc(o || 'any')}</option>`).join('')}</select></label>`).join('')}` : ''}
        ${why ? `<div class="problem">${esc(why)}</div>` : ''}`;
    }
    const doing = wr ? `<div class="doing${wp?.away ? ' away' : ''}">Working on ${esc(wr.name.toLowerCase())}: <span class="pct">${pct}%</span> <small>${wp?.away ? '(paused: go back to where you began)' : '(stay put)'}</small></div>` : '';
    this.el.innerHTML = `<div class="leaf"><h2>Making</h2><div class="groups">${list}</div>${doing}</div>
      <div class="leaf"><div class="preview">${detail}</div>
      <div class="row"><button data-act="make"${r && !w && !learning ? '' : ' disabled'}>Make</button><button data-act="stop"${w ? '' : ' disabled'}>Stop</button><button data-act="close">Close <kbd>K</kbd></button></div></div>`;
    this.pct = this.el.querySelector('.pct');
    this.el.querySelectorAll<HTMLElement>('button[data-r]').forEach((b) =>
      b.addEventListener('click', () => {
        this.pick = b.dataset.r ?? '';
        this.update(e);
      }),
    );
    this.el.querySelectorAll<HTMLDetailsElement>('details[data-g]').forEach((g) =>
      g.addEventListener('toggle', () => {
        const name = g.dataset.g ?? '';
        if (g.open) opened.add(name);
        else opened.delete(name);
        try {
          localStorage.setItem(OPEN_KEY, JSON.stringify([...opened]));
        } catch {
          /* storage may be blocked */
        }
      }),
    );
    this.el.querySelectorAll<HTMLSelectElement>('select[data-d]').forEach((s) =>
      s.addEventListener('change', () => {
        const d = s.dataset.d ?? '';
        if (s.value) this.want[d] = s.value;
        else delete this.want[d];
        this.update(e);
      }),
    );
    this.el.querySelectorAll<HTMLElement>('button[data-act]').forEach((b) =>
      b.addEventListener('click', () => {
        const act = b.dataset.act;
        // Choices go with the recipe: gear make dials, the pace for graded work, the shards for a binding.
        const keys = [...dials.map((d) => d.id), ...(r?.grade ? ['pace'] : []), ...(r?.enchant ? ['shards'] : [])];
        if (act === 'make' && this.pick) this.cb.craft(keys.length ? `${this.pick}?${keys.flatMap((k) => (this.want[k] ? [`${k}=${this.want[k]}`] : [])).join('&')}` : this.pick);
        else if (act === 'stop') this.cb.craft('');
        else if (act === 'close') this.cb.close();
      }),
    );
  }
}
