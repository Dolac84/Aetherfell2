// GameUI: owns the HUD and every window, opens and closes them, routes sim events to them.
import { CoverPage, type CoverView } from './cover';
import type { BagView, ItemId, SimEvent, SimState } from '../../types';
import { CONTENT, itemDef, spellFor } from '../../content';
import { pulledBy } from '../../sim/towed';
import { LAYOUT_CSS } from './layout';
import { dressPieces, el, piecesCss, setHtml, setText, themeCss } from './pieces';
import { Hud } from './hud';
import { News } from './news';
import { SceneCard } from './sceneCard';
import { drawJournal } from './pages';
import { TalkWindow, type TalkKey } from './talkWindow';
import { buildTitleMenu } from './titleMenu';
import { CraftWindow } from './craftWindow';
import { MapLabels } from './mapLabels';
import { makeMovable } from './movable';
import { BagWindow } from './bag';
import { setTales, titleOf } from './bagParts';
import { promptText } from './prompt';
import { StoreWindow } from './storeWindow';
import { TradeBox } from './tradeBox';
import { PaperdollWindow } from './paperdoll';
import { SettingsMenu } from './settingsMenu';
import { TIP_CSS, Tooltips } from './tooltip';
import { cursorCss } from './cursor';
import { SpeechBubbles } from './speechBubbles';
import type { SpokenLine } from './speechBubbles';
import type { SettingsStore } from '../../settings';

import type { UiCallbacks, UiFrame } from './uiTypes';
import { setUiScale } from './uiScale';
export type { MenuAction, UiCallbacks, UiFrame } from './uiTypes';

export class GameUI {
  private root: HTMLElement;
  private hud: Hud;
  private making: CraftWindow;
  private map: MapLabels;
  private prompt: HTMLElement;
  private readonly news: News;
  private readonly scene: SceneCard;
  private dialogue: HTMLElement;
  private side: HTMLElement;
  private menuEl: HTMLElement;
  private debugEl: HTMLElement;
  private downedEl: HTMLElement;
  private restEl: HTMLElement;
  private sideMode: 'journal' | null = null;
  private bag: BagWindow;
  private bagOut = false;
  private doll: PaperdollWindow;
  private store: StoreWindow;
  private trade: TradeBox;
  /** Settings and the Debug cheats sub-menu (settingsMenu.ts). */
  readonly settings: SettingsMenu;
  private debugOn = false;
  private talk: TalkWindow;
  private sideKey = '';
  private says: SpeechBubbles;
  /** The timing of the line a speaker just voiced (set by main from the audio), so bubbles type in step. */
  spokenBy: (speaker: number) => SpokenLine | null = () => null;
  menuOpen = true;
  private readonly cover: CoverPage;
  /** Left Alt held for the pointer (main.ts). */
  pointerHeld = false;

  constructor(
    host: HTMLElement,
    private readonly cb: UiCallbacks,
    slots: readonly (string | null)[],
    store: SettingsStore,
  ) {
    const style = document.createElement('style');
    style.textContent = themeCss(CONTENT.hud) + piecesCss(CONTENT.ui) + LAYOUT_CSS + TIP_CSS + cursorCss(CONTENT.hud);
    document.head.appendChild(style);
    new Tooltips(host);
    this.root = host;
    host.classList.add('prestart');
    this.hud = new Hud(host);
    this.prompt = el('div', 'prompt', host);
    el('div', 'cross', host);
    this.scene = new SceneCard(host);
    this.news = new News(host);
    this.says = new SpeechBubbles(el('div', 'says', host));
    this.dialogue = el('div', 'panel page dialogue hidden', host);
    makeMovable(this.dialogue, 'dialogue', true);
    this.talk = new TalkWindow(this.dialogue, (i) => this.cb.choose(i));
    this.trade = new TradeBox(host, (give, take) => this.cb.barter(give, take), (id) => this.cb.hands('lay', id));
    this.side = el('div', 'panel book side hidden', host);
    makeMovable(this.side, 'journal', true);
    this.side.addEventListener('click', (ev) => {
      if (ev.target instanceof Element && ev.target.closest('[data-close]')) this.toggle('journal');
    });
    this.making = new CraftWindow(host, { craft: (r) => this.cb.craft(r), close: () => this.toggle('craft') });
    this.bag = new BagWindow(host, {
      use: (id) => this.cb.use(id),
      throwItem: (aim) => this.cb.throwItem(aim),
      pickUp: (id) => this.cb.pickUp(id),
      wear: (id, slot) => this.cb.wear(id, slot, this.doll.who),
      wearFrom: (id) => this.cb.wearFrom(id),
      heard: (act, id) => this.cb.hands(act, id),
    });
    this.doll = new PaperdollWindow(host, { remove: (r) => this.cb.remove(r, this.doll.who) });
    this.store = new StoreWindow(host, (id, item, put) => this.cb.stow(id, item, put), this.bag);
    this.bag.dollAt = (x, y) => this.doll.contains(x, y);
    this.bag.dollSlotAt = (x, y) => this.doll.slotAt(x, y);
    this.bag.dollOpen = () => this.doll.open;
    this.bag.pointerHeld = () => this.pointerHeld;
    this.map = new MapLabels(host);
    this.debugEl = el('div', 'debug hidden', host);
    this.downedEl = el('div', 'downed hidden', host, 'You are down…');
    this.restEl = el('div', 'resting hidden', host, '');
    this.menuEl = el('div', 'panel menu', host);
    this.settings = new SettingsMenu(host, store, { cheat: (id, v) => this.cb.cheat(id, v) });
    buildTitleMenu(this.menuEl, slots, () => this.settings.toggle(), (a, name, code, making) => this.cb.menu(a, name, code, making), (m) => this.cb.preview(m));
    this.cover = new CoverPage(host);
    dressPieces(host, CONTENT.ui);
    // Before the journey the game's keys are not read: Escape here closes the settings, or steps back from the new traveller.
    window.addEventListener('keydown', (ev) => {
      if (!this.menuOpen || ev.key !== 'Escape' || this.root.classList.contains('covered')) return;
      if (this.settings.open) this.settings.toggle(false);
      else this.menuEl.querySelector<HTMLButtonElement>('button[data-m=back]')?.click();
    });
  }

  /** The cover over the way into a world, and the title page's line about the graphics. */
  showCover(v: CoverView | null, graphics: { done: number; total: number; failed: boolean }): void {
    this.cover.show(v, this.menuOpen, graphics);
  }

  closeMenu(): void {
    this.menuOpen = false;
    this.menuEl.classList.add('hidden');
    this.root.classList.remove('prestart');
    this.settings.toggle(false);
  }

  /** True while the map's miniature is wanted open (it leaves the mouse to look round it). */
  get mapOpen(): boolean {
    return this.map.open;
  }

  /** True while a panel that needs the mouse is open. */
  get blocking(): boolean {
    return this.menuOpen || this.settings.open || this.sideMode !== null || this.making.open || this.bag.open || this.doll.open || this.store.open || !this.dialogue.classList.contains('hidden');
  }

  /** The frame-rate and details corner (F3, or the Video setting). */
  /** Interface size: 1 = as designed. */
  setScale(s: number): void {
    setUiScale(this.root, s);
  }

  setDebug(on: boolean): void {
    this.debugOn = on;
    this.debugEl.classList.toggle('hidden', !on);
  }

  /** Opens or shuts a window, and lets the hands be heard at it: a buckle for the bag and what is worn, paper for what is read. */
  toggle(what: Parameters<GameUI['turn']>[0]): void {
    const shown = (): [string, string] => [`${this.bag.open}${this.doll.open}${this.making.open}`, `${this.map.open}${this.sideMode}`];
    const was = shown();
    this.turn(what);
    const is = shown();
    if (is[1] !== was[1]) this.cb.hands('paper');
    else if (is[0] !== was[0]) this.cb.hands('bag');
  }

  private turn(what: 'inventory' | 'paperdoll' | 'journal' | 'map' | 'craft' | 'debug' | 'escape' | 'settings'): void {
    if (what === 'debug') {
      this.setDebug(!this.debugOn);
      return;
    }
    if (what === 'settings') {
      this.settings.toggle();
      return;
    }
    if (what === 'escape') {
      // Escape closes whatever is open; in a conversation it steps back or says farewell; with nothing open it opens the settings.
      const talking = !this.dialogue.classList.contains('hidden');
      if (talking && this.talk.leaveAt >= 0 && !this.settings.open) {
        this.cb.choose(this.talk.leaveAt);
        return;
      }
      const anyOpen = this.settings.open || this.sideMode !== null || this.bag.open || this.doll.open || this.store.open || this.map.open || this.making.open;
      if (!anyOpen) {
        this.settings.toggle(true);
        return;
      }
      this.settings.toggle(false);
      this.sideMode = null;
      this.bag.toggle(false);
      this.doll.toggle(false);
      this.store.toggle(null);
      this.map.toggle(false);
      this.making.toggle(false);
    } else if (what === 'craft') {
      this.making.toggle();
    } else if (what === 'map') {
      this.map.toggle();
      // The runebook and the bag want the same hand.
      if (this.map.open) this.bag.toggle(false);
    } else if (what === 'paperdoll') {
      this.doll.toggle();
    } else if (what === 'inventory') {
      this.bag.toggle();
      if (this.bag.open) {
        this.sideMode = null;
        this.map.toggle(false);
      }
    } else {
      this.sideMode = this.sideMode === what ? null : what;
      if (this.sideMode) this.bag.toggle(false);
    }
    this.side.classList.toggle('hidden', this.sideMode === null);
    this.sideKey = '';
  }

  toast(title: string, sub = ''): void {
    this.news.toast(title, sub);
  }

  line(text: string): void {
    this.news.line(text);
  }

  onEvent(e: SimEvent, localId: number | null, state: SimState): void {
    switch (e.type) {
      case 'storeOpened':
        if (e.player !== localId) break;
        this.store.toggle(e.entity);
        if (!state.entities.get(e.entity)?.stored) this.doll.toggle(true);
        break;
      case 'discovered':
        this.toast(e.name, 'discovered');
        break;
      case 'journal':
        this.line(e.text);
        break;
      case 'notice':
        if (e.player === localId) this.line(e.text);
        break;
      case 'pickup':
        if (e.player === localId) {
          const d = itemDef(CONTENT, e.item);
          this.line(`+${e.count} ${d ? titleOf(e.item, d) : e.item}`);
        }
        break;
      case 'skillUp':
        if (e.player === localId) this.toast(`${e.skill[0]?.toUpperCase() ?? ''}${e.skill.slice(1)} ${e.level}`, 'skill improved');
        break;
      case 'doorJammed':
        this.line('Something heavy is blocking the door.');
        break;
      case 'fizzle':
        if (e.entity === localId) this.line('Not enough aether.');
        break;
      case 'runeLearned':
        if (e.player === localId) this.toast(`${CONTENT.runes[e.rune]?.glyph ?? ''} ${CONTENT.runes[e.rune]?.name ?? e.rune}`, 'rune learned · hold B to draw it into a spell');
        break;
      case 'spellPrepared':
        if (e.entity === localId) {
          const sp = spellFor(CONTENT, e.spell);
          this.line(sp ? `Prepared ${sp.name} — "${sp.words}"` : 'Your hands are empty of magic.');
        }
        break;
      case 'playerJoined':
        this.line(`${e.name} joined.`);
        break;
      case 'say': {
        const sp = state.entities.get(e.speaker);
        if (sp) this.says.add(sp, e.text, this.spokenBy(e.speaker));
        break;
      }
      case 'voiceThrown': {
        const sp = state.entities.get(e.source);
        if (sp) this.says.add(sp, e.text, null, { x: e.x, y: e.y, z: e.z });
        break;
      }
      default:
        break;
    }
  }

  update(f: UiFrame): void {
    const now = performance.now();
    this.news.update(now);
    this.scene.update(f.local);
    setTales(f.state.ledger?.tales);
    const e = f.local;
    const p = e?.player;
    if (e && p) {
      if (this.making.open) {
        const cart = pulledBy(f.state, CONTENT, e);
        const reach = CONTENT.rules.crafting.heatReach;
        const near = [...f.state.entities.values()].filter((o) => !!CONTENT.things[o.def]?.workplace && Math.abs(o.pos.x - e.pos.x) <= reach && Math.abs(o.pos.y - e.pos.y) <= reach);
        this.making.update(e, cart?.stored ?? [], cart ? (CONTENT.things[cart.def]?.name ?? 'cart') : '', near, f.state);
      }
      this.downedEl.classList.toggle('hidden', p.downed <= 0);
      const wake = `you wake at the road in ${Math.ceil(p.downed / 20)}s`;
      if (p.downed > 0) setText(this.downedEl, f.net.role === 'solo' ? `You are down. Alone, ${wake}.` : `You are down. A friend can revive you (E), or ${wake}.`);
      this.restEl.classList.toggle('hidden', !p.rest);
      if (p.rest) {
        const all = Object.values(f.state.players).every((id) => !!f.state.entities.get(id)?.player?.rest);
        setText(this.restEl, all ? 'Resting. The hours go by... (Z or move to get up)' : 'Resting. Time runs on faster once the whole party lies down too. (Z to get up)');
      }
      setHtml(this.prompt, promptText(f.state, e));
      this.talk.update(p.dialogue);
      this.trade.update(e);
      if (this.sideMode) this.sideKey = drawJournal(this.side, f.state, this.sideKey, e);
      this.bag.update(e, f.proj, f.state, f.bagPlace);
      this.store.update(f.state, e);
      this.doll.update(this.store.mate(f.state) ?? e);
    }
    this.hud.update(f.state, f.local, f.quick, f.net);
    if (this.debugOn) setText(this.debugEl, `${f.fps.toFixed(0)} fps\n${f.debug}`);
    this.settings.update(f.state, f.local, f.net.role, !this.menuOpen);
    this.says.update(f.state, f.proj);
    this.map.update(f.mapLabels);
  }

  /** A key pressed while talking: a number, the arrows or `go` (pick the lit answer). */
  talkKey(k: TalkKey): boolean {
    return !this.settings.open && this.talk.press(k);
  }

  /** A quick key was pressed: its pouch lights up (or shakes red when it is empty). */
  quickUsed(slot: number): void {
    this.hud.flash(slot);
  }

  /** The open bag, for the view to show in your hands; what stands where it is held makes room. */
  bagView(): BagView | null {
    if (this.bag.open !== this.bagOut) {
      this.bagOut = this.bag.open;
      const all = this.root.getBoundingClientRect();
      for (const el of this.root.querySelectorAll<HTMLElement>('.hud-left, .log')) {
        const r = el.getBoundingClientRect();
        el.classList.toggle('aside', this.bag.open && (r.height ? r.left < all.width * 0.45 && r.bottom > all.height * 0.55 : !el.style.top));
      }
    }
    return this.bag.view();
  }

  /** The item picked in the open bag, for the quick keys. */
  pickedItem(): ItemId | null {
    return this.bag.picked();
  }

  get element(): HTMLElement {
    return this.root;
  }
}
