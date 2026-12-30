// The "you" window (C): your own figure, big and turnable, with what you wear on it; point at a part to see it, drag gear on or off it.
import type { BodyRegionId, Entity, ItemId } from '../../types';
import { bagOf, HAND_SLOT } from '../../types';
import { CONTENT, itemDef, skillXp, stackWeight } from '../../content';
import { describe, iconUrl, titleOf } from './bagParts';
import { makeMovable } from './movable';
import { toUi } from './uiScale';
import { dollStats } from './paperdollStats';
import { DollFigure } from './paperdollFigure';

export interface PaperdollCallbacks {
  /** Take what is worn on this part of the body off (it goes into the bag). */
  remove(region: BodyRegionId): void;
}

/** The figure is painted at this many pixels and shown 2× as big. */
const FIG_W = 300;
const FIG_H = 420;
const SHOW = 1;
/** Pixels of sideways drag on empty space that turn the figure one step. */
const TURN_PX = 28;

interface Drag {
  /** The part grabbed, or null: dragging empty space turns the figure. */
  region: BodyRegionId | null;
  pointer: number;
  sx: number;
  sy: number;
  turned: number;
  ghost: HTMLElement | null;
}

/**
 * The "you" window: your figure stands in the middle, as big as the window allows, in exactly what
 * you wear and hold. Point at a part of it to see what is worn there (it lights up); double-click
 * it or drag it off to take it off; drop a piece from the bag onto the part that should wear it.
 * Wheel or drag the empty space beside it to turn it. Your numbers sit on the page beside it.
 * All of it is read from the sim; the only thing sent back is the request to take something off.
 */
export class PaperdollWindow {
  readonly el: HTMLElement;
  open = false;
  /** Whose body is shown: a party member's (entity id), or undefined for your own. */
  who: number | undefined;
  private readonly heading: HTMLElement;
  private readonly host: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly figure: DollFigure;
  private readonly side: HTMLElement;
  private key = '';
  private figKey = '';
  private tipKey = '';
  private drag: Drag | null = null;
  private lastClick = { region: '', at: 0 };
  private lastWorn: Readonly<Record<BodyRegionId, ItemId>> | undefined;

  constructor(
    host: HTMLElement,
    private readonly cb: PaperdollCallbacks,
  ) {
    this.host = host;
    this.el = document.createElement('div');
    this.el.className = 'panel doll hidden';
    this.el.innerHTML = `<div class="doll-title grip"><h2>You</h2><button data-close>×</button></div>
      <div class="doll-body"><div class="doll-stage"><canvas></canvas></div><div class="page doll-side"></div></div>`;
    host.appendChild(this.el);
    makeMovable(this.el, 'doll', true);
    const canvas = this.el.querySelector<HTMLCanvasElement>('canvas');
    const side = this.el.querySelector<HTMLElement>('.doll-side');
    const heading = this.el.querySelector<HTMLElement>('h2');
    if (!canvas || !side || !heading) throw new Error('paperdoll markup');
    this.heading = heading;
    this.canvas = canvas;
    this.side = side;
    canvas.width = FIG_W;
    canvas.height = FIG_H;
    canvas.style.width = `${FIG_W * SHOW}px`;
    canvas.style.height = `${FIG_H * SHOW}px`;
    this.figure = new DollFigure(canvas);
    canvas.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.figure.turn(ev.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    canvas.addEventListener('pointerdown', (ev) => this.down(ev));
    canvas.addEventListener('pointermove', (ev) => this.move(ev));
    canvas.addEventListener('pointerup', (ev) => this.up(ev));
    canvas.addEventListener('pointercancel', () => this.cancelDrag());
    canvas.addEventListener('pointerleave', () => {
      if (!this.drag) this.point(null);
    });
    this.el.querySelector('button[data-close]')?.addEventListener('click', () => this.toggle(false));
  }

  toggle(force?: boolean): void {
    this.open = force ?? !this.open;
    this.el.classList.toggle('hidden', !this.open);
    if (!this.open) this.cancelDrag();
    this.key = '';
    this.figKey = '';
    this.figure.reset();
    this.figure.hover = null;
  }

  /** Is this screen point over the open window? (The bag asks, to know where things are being dropped.) */
  contains(x: number, y: number): boolean {
    if (!this.open) return false;
    const r = this.el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  /** Called every frame. */
  update(e: Entity): void {
    this.who = e.player ? undefined : e.id;
    if (!this.open) return;
    const name = e.npc?.name ?? 'You';
    if (this.heading.textContent !== name) {
      this.heading.textContent = name;
      this.key = '';
      this.side.innerHTML = '';
    }
    // The hands are one more slot: whatever is held shows there.
    const worn: Record<BodyRegionId, ItemId> = { ...(e.worn ?? {}) };
    if (e.actor?.weapon) worn[HAND_SLOT] = e.actor.weapon;
    this.lastWorn = worn;
    const wornKey = Object.entries(worn).map(([r, id]) => `${r}=${id}`).join(',');
    if (wornKey !== this.figKey) {
      this.figKey = wornKey;
      this.tipKey = '';
    }
    this.figure.paint(e);
    const p = e.player ? e.actor?.sheet : undefined;
    if (!p) return;
    const a = e.actor;
    const key = [
      Math.ceil(e.hp), e.maxHp, Math.floor(p.stamina), Math.floor(p.mana), wornKey,
      Object.entries(p.skills).map(([k, v]) => `${k}${v.level}.${Math.floor((v.xp * 20) / skillXp(v.level))}`).join(','),
      Object.entries(e.status).filter(([, t]) => t > 0).map(([k, t]) => `${k}${Math.ceil(t / 20)}`).join(','),
      a?.weapon ?? '', p.stats.might, p.stats.grace, p.stats.will,
      // The load line: picking something up must show, even standing still with full flasks.
      stackWeight(bagOf(e)).toFixed(1),
    ].join('|');
    if (key === this.key) return;
    this.key = key;
    this.side.innerHTML = dollStats(e);
  }

  // -------------------------------------------------------------------------------------------
  // Pointing at the figure: look, double-click or drag a piece off, drag empty space to turn.

  /** Lights up a part and says what is worn there (hover tip and the line under the figure). */
  private point(region: string | null): void {
    this.figure.hover = region;
    const key = `${region ?? ''}|${this.figKey}`;
    if (key === this.tipKey) return;
    this.tipKey = key;
    if (!region) {
      delete this.canvas.dataset.tip;
      this.canvas.style.cursor = '';
      return;
    }
    const id = this.wornId(region);
    const def = id ? itemDef(CONTENT, id) : undefined;
    this.canvas.dataset.tip = def ? [`${this.slotName(region)}: ${titleOf(id ?? '', def)}`, ...describe(def, id ?? undefined)].join('\n') : `${this.slotName(region)}\n${region === HAND_SLOT ? 'Empty. Drag anything here to hold it.' : 'Nothing worn. Drag armour here to wear it.'}`;
    this.canvas.style.cursor = id ? 'grab' : '';
  }

  private down(ev: PointerEvent): void {
    if (ev.button !== 0 || this.drag) return;
    ev.preventDefault();
    this.canvas.setPointerCapture(ev.pointerId);
    this.drag = { region: this.figure.partAt(ev.clientX, ev.clientY), pointer: ev.pointerId, sx: ev.clientX, sy: ev.clientY, turned: 0, ghost: null };
  }

  private move(ev: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pointer !== ev.pointerId) {
      if (!d) this.point(this.figure.partAt(ev.clientX, ev.clientY));
      return;
    }
    if (!d.region) {
      // Turning: every TURN_PX across is one step round.
      const steps = Math.trunc((ev.clientX - d.sx) / TURN_PX);
      if (steps !== d.turned) {
        this.figure.turn(steps - d.turned);
        d.turned = steps;
      }
      return;
    }
    if (!d.ghost) {
      if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 4) return;
      const id = this.wornId(d.region);
      if (!id) return;
      const g = document.createElement('div');
      g.className = 'bag-item bag-ghost';
      g.style.setProperty('--icon', '40px');
      g.innerHTML = `<img alt="" src="${iconUrl(id)}"><span class="tag">take off</span>`;
      this.host.appendChild(g);
      d.ghost = g;
    }
    d.ghost.style.left = `${toUi(ev.clientX) - 20}px`;
    d.ghost.style.top = `${toUi(ev.clientY) - 20}px`;
    const t = d.ghost.querySelector<HTMLElement>('.tag');
    const text = this.contains(ev.clientX, ev.clientY) ? '' : 'take off';
    if (t && t.textContent !== text) t.textContent = text;
  }

  private up(ev: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pointer !== ev.pointerId) return;
    const region = d.region;
    const ghost = d.ghost;
    this.cancelDrag();
    if (!region) return;
    if (!ghost) this.click(region);
    else if (!this.contains(ev.clientX, ev.clientY)) this.cb.remove(region);
  }

  private cancelDrag(): void {
    const d = this.drag;
    if (!d) return;
    d.ghost?.remove();
    if (this.canvas.hasPointerCapture(d.pointer)) this.canvas.releasePointerCapture(d.pointer);
    this.drag = null;
  }

  private wornId(region: BodyRegionId): ItemId | undefined {
    return this.lastWorn?.[region];
  }

  private slotName(region: string): string {
    return region === HAND_SLOT ? CONTENT.gear.hand.name : (CONTENT.gear.regions[region]?.name ?? region);
  }

  /** The body part (or hands) under this screen point, if any; lights it up (the bag asks while a piece is dragged over). */
  slotAt(x: number, y: number): string | null {
    if (!this.open) return null;
    const r = this.figure.partAt(x, y);
    this.figure.hover = r;
    return r;
  }

  private click(region: BodyRegionId): void {
    const now = performance.now();
    if (this.lastClick.region === region && now - this.lastClick.at < 380) {
      this.lastClick = { region: '', at: 0 };
      if (this.wornId(region)) this.cb.remove(region);
      return;
    }
    this.lastClick = { region, at: now };
  }
}
