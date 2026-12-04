// GameUI: HUD, dialogue, journal, map, runebook (C)
import type { BodyRegionId, CheatValue, Entity, ItemId, NetStatus, RuneId, SimEvent, SimState, ThrowAim, WorldSampler } from '../../types';
import { CONTENT } from '../../content';
import type { Projection } from '../raycaster/camera';
import { UI_CSS, hudVariables } from './style';
import { BagWindow } from './bag';
import { promptText } from './prompt';
import { StoreWindow } from './storeWindow';
import { PaperdollWindow } from './paperdoll';
import { SettingsMenu } from './settingsMenu';
import { TIP_CSS, Tooltips } from './tooltip';
import { cursorCss } from './cursor';
import type { SettingsStore } from '../../settings';
import { el, esc } from './dom';
import { onEvent } from './uiEvents';
import { refreshPanels, updateSays, updateStatusLine, type HudHost } from './uiHud';
import { buildStartMenu, type MenuAction } from './uiMenu';
import { updateBook, type BookHost } from './uiBook';

export type { MenuAction } from './uiMenu';


export interface UiCallbacks {
  use(id: ItemId): void;
  drop(id: ItemId): void;
  /** The bag: an item let go over the view, to be thrown toward that point. */
  throwItem(aim: ThrowAim): void;
  /** The bag: a loose item in the view was dragged into it (entity id). */
  pickUp(entity: number): void;
  /** The paperdoll: put this piece of armour from the bag on (or, with a slot of the hands, hold anything). */
  wear(id: ItemId, slot?: string, on?: number): void;
  /** The paperdoll: put on a piece of armour lying in the view (entity id). */
  wearFrom(entity: number): void;
  /** The paperdoll: take what is worn on this part of the body off. */
  remove(region: BodyRegionId, on?: number): void;
  choose(i: number): void;
  /** The hold window: move a stack into (put) or out of a store. */
  stow(entity: number, item: ItemId, put: boolean): void;
  /** Runebook: make these runes the prepared spell. */
  prepare(runes: readonly RuneId[]): void;
  menu(action: MenuAction, name: string, code: string): void;
  /** Settings menu, Debug cheats: ask for a cheat (the host's sim decides). */
  cheat(id: string, value: CheatValue): void;
}

export interface UiFrame {
  state: SimState;
  local: Entity | null;
  net: NetStatus;
  proj: Projection | null;
  /** Quick-use keys 1..4: item id, '@throwable' or ''. */
  quick: readonly string[];
  fps: number;
  debug: string;
}

/** All the 2D interface, as plain DOM over the canvas. Reads state; talks back only through callbacks. */
export class GameUI {
  private root: HTMLElement;
  private hp: HTMLElement;
  private st: HTMLElement;
  private mp: HTMLElement;
  /** The HUD's own pieces and their last-drawn keys (uiHud.ts keeps them). */
  private readonly hud: HudHost;
  /** The runebook's pieces and the runes drafted into it (uiBook.ts keeps them). */
  private readonly bookHost: BookHost;
  private bookOpen = false;
  private menuEl: HTMLElement;
  private debugEl: HTMLElement;
  private downedEl: HTMLElement;
  private info: HTMLElement;
  private netEl: HTMLElement;
  private prompt: HTMLElement;
  private toastEl: HTMLElement;
  private log: HTMLElement;
  /** The speech-bubble layer, and the bubbles still alive (uiEvents.ts fills them). */
  readonly sayLayer: HTMLElement;
  readonly says: { speaker: number; text: string; until: number; el: HTMLElement }[] = [];
  private mapPanel: HTMLElement;
  private sideMode: 'journal' | null = null;
  private bag: BagWindow;
  private doll: PaperdollWindow;
  private store: StoreWindow;  /** Settings and the Debug cheats sub-menu (settingsMenu.ts). */
  readonly settings: SettingsMenu;
  private mapOpen = false;
  private debugOn = false;
  private toastTimer = 0;
  menuOpen = true;

  constructor(
    host: HTMLElement,
    private readonly cb: UiCallbacks,
    private readonly sampler: () => WorldSampler | null,
    hasSave: boolean,
    store: SettingsStore,
  ) {
    const style = document.createElement('style');
    style.textContent = hudVariables(CONTENT.hud) + UI_CSS + TIP_CSS + cursorCss(CONTENT.hud);
    document.head.appendChild(style);
    new Tooltips(host);
    this.root = host;
    host.classList.add('prestart');
    const bars = el('div', 'hud-bars', host);
    const quickbar = el('div', 'quickbar', bars);
    this.hp = el('div', '', el('div', 'bar hp', bars));
    this.st = el('div', '', el('div', 'bar st', bars));
    this.mp = el('div', '', el('div', 'bar mp', bars));
    const spellbar = el('div', 'spellbar', host);
    const compass = el('div', 'compass', host);
    this.info = el('div', 'info', host);
    this.netEl = el('div', 'net', host);
    this.prompt = el('div', 'prompt', host);
    el('div', 'cross', host);
    this.toastEl = el('div', 'toast', host);
    this.log = el('div', 'log', host);
    this.sayLayer = el('div', '', host);
    const dialogue = el('div', 'panel dialogue hidden', host);
    const side = el('div', 'panel side hidden', host);
    const book = el('div', 'panel book hidden', host);
    this.bag = new BagWindow(host, {
      use: (id) => this.cb.use(id),
      throwItem: (aim) => this.cb.throwItem(aim),
      pickUp: (id) => this.cb.pickUp(id),
      wear: (id, slot) => this.cb.wear(id, slot, this.doll.who),
      wearFrom: (id) => this.cb.wearFrom(id),
    });
    this.doll = new PaperdollWindow(host, { remove: (r) => this.cb.remove(r, this.doll.who) });
    this.store = new StoreWindow(host, (id, item, put) => this.cb.stow(id, item, put), this.bag);
    this.bag.dollAt = (x, y) => this.doll.contains(x, y);
    this.bag.dollSlotAt = (x, y) => this.doll.slotAt(x, y);
    this.bag.dollOpen = () => this.doll.open;
    this.mapPanel = el('div', 'panel map hidden', host, '<h2>Map</h2>');
    const mapCanvas = el('canvas', '', this.mapPanel);
    mapCanvas.width = 220;
    mapCanvas.height = 220;
    this.debugEl = el('div', 'debug hidden', host);
    this.downedEl = el('div', 'downed hidden', host, 'You are down…');
    this.menuEl = el('div', 'panel menu', host);
    this.settings = new SettingsMenu(host, store, { cheat: (id, v) => this.cb.cheat(id, v) });
    // The HUD and runebook draw into these same elements; they keep their own last-drawn state.
    const self = this;
    this.hud = {
      spellbar,
      spellbarKey: '',
      quickbar,
      quickKey: '',
      compass,
      dialogue,
      dialogueKey: '',
      side,
      get sideMode() {
        return self.sideMode;
      },
      sideKey: '',
      mapCanvas,
      mapJob: null,
      says: this.says,
      sampler: this.sampler,
      toggle: (w) => this.toggle(w),
      choose: (i) => this.cb.choose(i),
    };
    this.bookHost = {
      book,
      bookKey: '',
      draft: [],
      toggle: (w) => this.toggle(w),
      prepare: (runes) => this.cb.prepare(runes),
    };
    this.buildMenu(hasSave);
  }

  private buildMenu(hasSave: boolean): void {
    buildStartMenu(this.menuEl, hasSave, () => this.settings.toggle(), (a, name, code) => this.cb.menu(a, name, code));
  }
  closeMenu(): void {
    this.menuOpen = false;
    this.menuEl.classList.add('hidden');
    this.root.classList.remove('prestart');
    this.settings.toggle(false);
  }

  /** True while a panel that needs the mouse is open. */
  get blocking(): boolean {
    return this.menuOpen || this.settings.open || this.sideMode !== null || this.mapOpen || this.bookOpen || this.bag.open || this.doll.open || this.store.open || !this.hud.dialogue.classList.contains('hidden');
  }

  /** The frame-rate and details corner (F3, or the Video setting). */
  setDebug(on: boolean): void {
    this.debugOn = on;
    this.debugEl.classList.toggle('hidden', !on);
  }

  toggle(what: 'inventory' | 'paperdoll' | 'journal' | 'map' | 'runebook' | 'debug' | 'escape' | 'settings'): void {
    if (what === 'debug') {
      this.setDebug(!this.debugOn);
      return;
    }
    if (what === 'settings') {
      this.settings.toggle();
      return;
    }
    if (what === 'escape') {
      // Escape closes whatever is open; with nothing open it opens the settings.
      const anyOpen = this.settings.open || this.sideMode !== null || this.bag.open || this.doll.open || this.store.open || this.mapOpen || this.bookOpen;
      if (!anyOpen) {
        this.settings.toggle(true);
        return;
      }
      this.settings.toggle(false);
      this.sideMode = null;
      this.bag.toggle(false);
      this.doll.toggle(false);
      this.store.toggle(null);
      this.mapOpen = false;
      this.bookOpen = false;
    } else if (what === 'runebook') {
      this.bookOpen = !this.bookOpen;
      this.bookHost.draft = [];
      this.bookHost.bookKey = '';
      if (this.bookOpen) {
        this.sideMode = null;
        this.mapOpen = false;
      }
    } else if (what === 'map') {
      this.mapOpen = !this.mapOpen;
      this.hud.mapJob = null;
    } else if (what === 'paperdoll') {
      this.doll.toggle();
    } else if (what === 'inventory') {
      // The bag and the journal share the right side of the screen.
      this.bag.toggle();
      if (this.bag.open) this.sideMode = null;
    } else {
      this.sideMode = this.sideMode === what ? null : what;
      if (this.sideMode) this.bag.toggle(false);
    }
    this.hud.side.classList.toggle('hidden', this.sideMode === null);
    this.mapPanel.classList.toggle('hidden', !this.mapOpen);
    this.bookHost.book.classList.toggle('hidden', !this.bookOpen);
    this.hud.sideKey = '';
  }

  toast(title: string, sub = ''): void {
    this.toastEl.innerHTML = `${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
    this.toastEl.style.opacity = '1';
    this.toastTimer = performance.now() + 3500;
  }

  /** A chat-line in the log: fades, then goes; only the last six stay. */
  line(text: string): void {
    const d = el('div', '', this.log, esc(text));
    setTimeout(() => (d.style.opacity = '0'), 6000);
    setTimeout(() => d.remove(), 7000);
    while (this.log.children.length > 6) this.log.firstElementChild?.remove();
  }

  onEvent(e: SimEvent, localId: number | null, state: SimState): void {
    onEvent({ toast: (t, s) => this.toast(t, s), line: (t) => this.line(t), sayLayer: this.sayLayer, says: this.says, store: this.store, doll: this.doll }, e, localId, state);
  }

  update(f: UiFrame): void {
    const now = performance.now();
    if (this.toastTimer && now > this.toastTimer) {
      this.toastEl.style.opacity = '0';
      this.toastTimer = 0;
    }
    const e = f.local;
    const p = e?.player;
    if (e && p) {
      this.hp.style.width = `${(100 * Math.max(0, e.hp)) / e.maxHp}%`;
      this.st.style.width = `${(100 * p.stamina) / p.maxStamina}%`;
      this.mp.style.width = `${(100 * p.mana) / p.maxMana}%`;
      refreshPanels(this.hud, { bag: this.bag, store: this.store, doll: this.doll }, f.state, e, f.proj, f.quick, this.mapOpen);
      if (this.bookOpen) updateBook(this.bookHost, e);
      this.downedEl.classList.toggle('hidden', p.downed <= 0);
      if (p.downed > 0) this.downedEl.textContent = `You are down — a friend can revive you (E). Waking in ${Math.ceil(p.downed / 20)}s`;
      this.prompt.innerHTML = promptText(f.state, e);
    }
    updateStatusLine(this.info, this.netEl, this.debugEl, f, this.debugOn);
    this.settings.update(f.state, f.local, f.net.role, !this.menuOpen);
    // Speech bubbles follow their speaker.
    updateSays(this.hud, f.state, f.proj, now);
  }

  /** The item picked in the open bag, for the quick keys. */
  pickedItem(): ItemId | null {
    return this.bag.picked();
  }

  get element(): HTMLElement {
    return this.root;
  }
}
