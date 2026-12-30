import { DROP_BELOW, ICON, PICK_PAD, STORE, type Spot, type WorldDrag, clamp01, iconUrl, readStore } from './bagParts';
import { BagArea, type DropTarget } from './bagArea';
import { toUi } from './uiScale';
import { CONTENT, carryLimit, itemDef, stackWeight, thingDef, wornWeight } from '../../content';
import type { BagPlace, BagView, Entity, ItemId, SimState, ThrowAim } from '../../types';
import { bagOf, countItem, HAND_SLOT } from '../../types';
import { type Projection, toScreen } from '../raycaster/camera';
import { itemWorldSize } from '../entities/itemArt';


export interface BagCallbacks {
  /** Double-click: drink, eat, wield or use. */
  use(id: ItemId): void;
  /** Let go over the view: throw (or set down) toward that point. */
  throwItem(aim: ThrowAim): void;
  /** A loose item (entity id) in the view was dragged into the bag. */
  pickUp(entity: number): void;
  /** An item was dragged from the bag onto the paperdoll: armour onto the body, anything onto the hands. */
  wear(id: ItemId, slot?: string): void;
  /** A piece of armour lying in the view was dragged onto the paperdoll. */
  wearFrom(entity: number): void;
  /** The hand in the bag is heard: a thing drawn out, a thing laid down. */
  heard(act: 'take' | 'lay', id: ItemId): void;
}

/**
 * The bag: held open in your left hand (I), everything you carry lying in it for the right hand to push
 * around. The view draws it (render/entities/viewBag.ts); this keeps what lies where, unseen, under the pointer. Click an item to identify it, double-click to use it, and drag it out over the world to
 * throw it at that point (higher up the screen throws harder; near the bottom just sets it down).
 * Where things lie in the bag is your own business, so it stays on this screen and never reaches
 * the sim; only uses and throws do, as input.
 */
export class BagWindow {
  readonly el: HTMLElement;
  open = false;
  readonly area: BagArea;
  /** Other bags the hand can take from (an open store). */
  readonly others: BagArea[] = [];
  private place: BagPlace | null = null;
  private placed = '';
  private load = 0;
  private readonly at = { x: innerWidth * 0.45, y: innerHeight * 0.6 };
  private threw = 0;
  private readonly spots: Map<ItemId, Spot>;
  private proj: Projection | null = null;
  private worldDrag: WorldDrag | null = null;
  private state: SimState | null = null;
  private me: Entity | null = null;
  private readonly hit = { sx: 0, sy: 0, depth: 0 };
  /** Set by the interface: is this screen point over the paperdoll window, and is it open (it also lets things be dragged out of the world). */
  dollAt: (x: number, y: number) => boolean = () => false;
  dollOpen: () => boolean = () => false;
  /** The pointer shown by holding Left Alt, with no window open: loose things can be taken too. */
  pointerHeld: () => boolean = () => false;
  /** Set by the interface: the paperdoll slot (body part or hands) under this screen point. */
  dollSlotAt: (x: number, y: number) => string | null = () => null;

  constructor(
    private readonly host: HTMLElement,
    private readonly cb: BagCallbacks,
  ) {
    const stored = readStore();
    this.spots = stored.spots;
    this.el = document.createElement('div');
    this.el.className = 'held-bag hidden';
    host.prepend(this.el);
    this.area = new BagArea(host, this.el, this.spots, { use: (id) => this.cb.use(id), moved: () => this.save(), inHand: (x, y) => this.inHand(x, y), heard: (act, id) => this.cb.heard(act, id) });
    this.area.el.classList.remove('slot');
    this.area.targets.push(this.dollTarget(), this.viewTarget());
    window.addEventListener('pointermove', (ev) => Object.assign(this.at, { x: ev.clientX, y: ev.clientY }), { capture: true });
    this.listenToView();
  }

  toggle(force?: boolean): void {
    this.open = force ?? !this.open;
    this.el.classList.toggle('hidden', !this.open);
    if (!this.open) {
      this.area.cancel();
      this.cancelWorldDrag();
      const canvas = document.getElementById('screen');
      if (canvas) {
        canvas.classList.remove('grabbable', 'in-hand');
        delete canvas.dataset.tip;
      }
    }
    this.lay(null);
  }

  /** Called every frame; `place`: where the view has just drawn the bag's inside. */
  update(e: Entity, proj: Projection | null, state: SimState, place: BagPlace | null): void {
    this.proj = proj;
    this.state = state;
    this.me = e;
    const p = e.player ? e.actor?.sheet : undefined;
    if (!this.open || !p) return;
    this.lay(place);
    this.area.sync(bagOf(e));
    this.take(e);
    const a = e.actor;
    const held = a?.holding != null ? state.entities.get(a.holding) : undefined;
    // The same load the sim slows you by: bag, what you wear, and a quarter of anything you hold up.
    this.load = (stackWeight(bagOf(e)) + wornWeight(CONTENT, e.worn) + (held ? thingDef(CONTENT, held.def).body.mass * 0.25 : 0)) / Math.max(1, carryLimit(CONTENT, p));
    document.getElementById('screen')?.classList.toggle('in-hand', !!place?.hand);
  }

  /** Keeps the bag's inside, as the pointer feels it, over the one drawn in your hand. */
  private lay(place: BagPlace | null): void {
    this.place = place;
    const c = document.getElementById('screen')?.getBoundingClientRect();
    if (!place || !c) {
      if (this.placed !== '') this.el.style.visibility = 'hidden';
      this.placed = '';
      return;
    }
    const H = toUi(c.height);
    this.area.size(place.w * H, place.h * H, place.size * H);
    const at = `translate(${(toUi(c.left + c.width / 2) + place.x * H).toFixed(1)}px, ${(toUi(c.top + c.height / 2) + place.y * H).toFixed(1)}px)`;
    if (at === this.placed) return;
    if (this.placed === '') this.el.style.visibility = 'visible';
    this.placed = at;
    this.el.style.transform = at;
  }

  /** Whether the hand in the view is what moves things at this screen point (over windows it is the plain pointer). */
  inHand(x: number, y: number): boolean {
    const at = this.open && this.place?.hand ? this.targetAt(x, y) : 'none';
    return at === 'view' || at === 'bag';
  }

  /** The open bag for the view to show, or null while it is shut. */
  view(): BagView | null {
    const c = document.getElementById('screen')?.getBoundingClientRect();
    if (!this.open || !this.me || !c || c.height <= 0) return null;
    const { x, y } = this.at;
    const d = this.worldDrag;
    const got = d?.asked?.got ? d.item : null;
    const id = got ?? this.area.carrying ?? this.others.map((o) => o.carrying).find((o) => o !== null) ?? null;
    const over = this.targetAt(x, y);
    const things = this.area.lying(x, y);
    const one = got !== null ? things.find((t) => t.id === got) : undefined;
    if (one) one.count--;
    const under = over === 'view' && !d && id === null ? this.worldItemAt(x, y) : null;
    const aim = id !== null && over === 'view' ? this.aimAt(id, x, y) : null;
    return {
      load: this.load,
      things: things.filter((t) => t.count > 0),
      pen: { x: (x - c.left - c.width / 2) / c.height, y: (y - c.top - c.height / 2) / c.height },
      away: over !== 'view' && over !== 'bag',
      carry: id !== null ? { id, from: got !== null ? (d?.size ?? 0) : 0 } : null,
      taking: d?.item ?? null,
      touch: !!under && this.inReach(under.entity) === true,
      power: aim && aim.power >= DROP_BELOW ? aim.power : 0,
      threw: this.threw,
    };
  }

  /** What the hand closed on in the world is in the fingers once it is in your bag; let go of before that, it goes where it was let go. */
  private take(e: Entity): void {
    const d = this.worldDrag;
    const ask = d?.asked;
    if (!d || !ask) return;
    if (!ask.got && countItem(bagOf(e), d.item) > ask.had) ask.got = true;
    if (ask.letGo && ask.got) this.area.letGo(d.item, ask.letGo.x, ask.letGo.y);
    if (ask.letGo ? ask.got || performance.now() > ask.until : !ask.got && performance.now() > ask.until) this.cancelWorldDrag();
  }

  /** The item you last clicked, while the bag is open and its label shows (for the quick keys). */
  picked(): ItemId | null {
    return this.open ? this.area.picked() : null;
  }

  /** Let go over the paperdoll: armour onto the body, anything onto the hands. */
  private dollTarget(): DropTarget {
    return {
      tag: (id, x, y) => (this.dollAt(x, y) ? (this.toHand(id, x, y) ? 'hold' : 'wear') : null),
      drop: (id, x, y) => this.cb.wear(id, this.toHand(id, x, y) ? HAND_SLOT : undefined),
    };
  }

  /** Let go over the open world: throw toward that point (higher up harder, near the bottom just set down). */
  private viewTarget(): DropTarget {
    return {
      tag: (id, x, y) => {
        if (this.targetAt(x, y) !== 'view') return null;
        const aim = this.aimAt(id, x, y);
        return aim ? (aim.power < DROP_BELOW ? 'set down' : aim.power > 0.7 ? 'hurl' : 'throw') : null;
      },
      drop: (id, x, y) => {
        const aim = this.aimAt(id, x, y);
        if (!aim) return;
        this.cb.throwItem(aim);
        this.threw++;
        this.area.sent(id);
      },
    };
  }

  /** Dropped on the paperdoll here, does it go into the hands? (Anything not armour does, and anything dropped on the hands.) */
  private toHand(id: ItemId, x: number, y: number): boolean {
    return !itemDef(CONTENT, id)?.armour || this.dollSlotAt(x, y) === HAND_SLOT;
  }

  /** Is this screen point inside the bag, over the open world, or over some other window? */
  private targetAt(x: number, y: number): 'bag' | 'doll' | 'view' | 'none' {
    if (this.dollAt(x, y)) return 'doll';
    const hit = document.elementFromPoint(x, y);
    if (hit instanceof Element && hit.closest('.panel, .spellbar')) return 'none';
    if (this.open && this.area.contains(x, y)) return 'bag';
    const canvas = document.getElementById('screen');
    const c = canvas?.getBoundingClientRect();
    if (!c || x < c.left || x > c.right || y < c.top || y > c.bottom) return 'none';
    return 'view';
  }

  /**
   * The throw toward a point on the view: the direction is the line from your eye through that
   * point, and its height on the screen sets how hard.
   */
  private aimAt(item: ItemId, x: number, y: number): ThrowAim | null {
    const p = this.proj;
    const canvas = document.getElementById('screen');
    const c = canvas?.getBoundingClientRect();
    if (!p || !c || c.width <= 0 || c.height <= 0) return null;
    const sx = ((x - c.left) / c.width) * p.W;
    const sy = ((y - c.top) / c.height) * p.H;
    return {
      item,
      yaw: p.cam.yaw + Math.atan2(sx - p.W / 2, p.F),
      lift: Math.atan2(p.HOR - sy, p.F),
      power: clamp01(1 - sy / p.H),
    };
  }

  /**
   * With the bag open the mouse is free, so things lying in the world can be pulled straight into
   * it: press on a loose item in the view, drag it over the bag and let go, or just click it. The sim decides whether
   * you can actually reach it (distance and walls); this only finds what is under the cursor.
   */
  private listenToView(): void {
    window.addEventListener('pointerdown', (ev) => {
      if ((!this.open && !this.dollOpen() && !this.pointerHeld()) || ev.button !== 0 || this.area.dragging || this.worldDrag) return;
      if (this.targetAt(ev.clientX, ev.clientY) !== 'view') return;
      const hit = this.worldItemAt(ev.clientX, ev.clientY);
      if (!hit) return;
      ev.preventDefault();
      this.worldDrag = { entity: hit.entity, item: hit.item, pointer: ev.pointerId, sx: ev.clientX, sy: ev.clientY, ghost: null, asked: null, size: hit.size };
    });
    window.addEventListener('pointermove', (ev) => {
      const d = this.worldDrag;
      if (!d) {
        if ((this.open || this.dollOpen() || this.pointerHeld()) && !this.area.dragging) this.hover(ev.clientX, ev.clientY);
        return;
      }
      if (d.pointer !== ev.pointerId) return;
      if (d.asked) return;
      if (!d.ghost) {
        if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 4) return;
        if (this.place?.hand && this.me) {
          // Out of reach the hand closes on nothing.
          if (!this.inReach(d.entity)) return this.cancelWorldDrag();
          d.asked = { had: countItem(bagOf(this.me), d.item), got: false, until: performance.now() + 1500, letGo: null };
          this.cb.pickUp(d.entity);
          this.cb.heard('take', d.item);
          return;
        }
        const g = document.createElement('div');
        g.className = 'bag-item bag-ghost';
        g.style.setProperty('--icon', `${ICON}px`);
        g.innerHTML = `<img alt="" src="${iconUrl(d.item)}"><span class="tag"></span>`;
        this.host.appendChild(g);
        d.ghost = g;
      }
      d.ghost.style.left = `${toUi(ev.clientX) - ICON / 2}px`;
      d.ghost.style.top = `${toUi(ev.clientY) - ICON / 2}px`;
      const reach = this.inReach(d.entity);
      const over = this.targetAt(ev.clientX, ev.clientY);
      const tag = reach === null ? '✕' : !reach ? 'too far' : over === 'bag' ? 'into the bag' : over === 'doll' ? (itemDef(CONTENT, d.item)?.armour ? 'wear it' : '✕') : '';
      const t = d.ghost.querySelector<HTMLElement>('.tag');
      if (t && t.textContent !== tag) t.textContent = tag;
    });
    const end = (ev: PointerEvent): void => {
      const d = this.worldDrag;
      if (!d || d.pointer !== ev.pointerId) return;
      if (d.asked && !d.asked.letGo) {
        d.asked.letGo = { x: ev.clientX, y: ev.clientY };
        d.asked.until = performance.now() + 1500;
        if (this.me) this.take(this.me);
        return;
      }
      if (!d.ghost) {
        // A click, no drag: into the bag, wherever there is room.
        if (this.inReach(d.entity)) this.cb.pickUp(d.entity);
      } else if (this.targetAt(ev.clientX, ev.clientY) === 'doll' && this.inReach(d.entity) && itemDef(CONTENT, d.item)?.armour) {
        this.cb.wearFrom(d.entity);
      } else if (this.targetAt(ev.clientX, ev.clientY) === 'bag' && this.inReach(d.entity)) {
        // It lands in the bag where you let go of it.
        this.area.landAt(d.item, ev.clientX, ev.clientY);
        this.cb.pickUp(d.entity);
      }
      this.cancelWorldDrag();
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', () => this.cancelWorldDrag());
  }

  private cancelWorldDrag(): void {
    this.worldDrag?.ghost?.remove();
    this.worldDrag = null;
  }

  /** A grab cursor over loose items you could pull into the bag. */
  private hover(x: number, y: number): void {
    const canvas = document.getElementById('screen');
    if (!canvas) return;
    const item = this.targetAt(x, y) === 'view' ? this.worldItemAt(x, y) : null;
    canvas.classList.toggle('grabbable', item !== null);
    const def = item ? itemDef(CONTENT, item.item) : undefined;
    // The hand's click takes it: nothing more to tell.
    if (def && !this.place?.hand) canvas.dataset.tip = def.name;
    else delete canvas.dataset.tip;
  }

  /** Is that loose item close enough to reach? null when it is gone. */
  private inReach(entity: number): boolean | null {
    const it = this.state?.entities.get(entity);
    const me = this.me;
    if (!it?.item || it.dead || !me) return null;
    const d = Math.hypot(it.pos.x - me.pos.x, it.pos.y - me.pos.y, it.z - (me.z + 1));
    return d <= CONTENT.rules.pickReach;
  }

  /** The nearest loose item whose picture is under this screen point, as last drawn. */
  private worldItemAt(x: number, y: number): { entity: number; item: ItemId; size: number } | null {
    const p = this.proj;
    const st = this.state;
    const canvas = document.getElementById('screen');
    const c = canvas?.getBoundingClientRect();
    if (!p || !st || !c || c.width <= 0 || c.height <= 0) return null;
    const px = ((x - c.left) / c.width) * p.W;
    const py = ((y - c.top) / c.height) * p.H;
    let best: { entity: number; item: ItemId; size: number } | null = null;
    let bestDepth = Infinity;
    for (const e of st.entities.values()) {
      if (!e.item || e.dead || e.heldBy !== null) continue;
      if (!toScreen(p, e.pos.x, e.pos.y, e.z, this.hit) || this.hit.depth > 40 || this.hit.depth >= bestDepth) continue;
      const size = (itemWorldSize(itemDef(CONTENT, e.item.id)) * p.F) / this.hit.depth;
      const half = size / 2 + PICK_PAD;
      if (px < this.hit.sx - half || px > this.hit.sx + half || py < this.hit.sy - size - PICK_PAD || py > this.hit.sy + PICK_PAD) continue;
      best = { entity: e.id, item: e.item.id, size: size / p.H };
      bestDepth = this.hit.depth;
    }
    return best;
  }

  private save(): void {
    const spots: Record<string, [number, number]> = {};
    for (const [id, s] of this.spots) spots[id] = [Math.round(s.x * 1000) / 1000, Math.round(s.y * 1000) / 1000];
    try {
      localStorage.setItem(STORE, JSON.stringify({ spots }));
    } catch {
      /* storage may be blocked: the layout just won't be remembered */
    }
  }
}
