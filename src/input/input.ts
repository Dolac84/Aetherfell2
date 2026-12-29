import { pitchScale } from './look';
import type { BodyRegionId, InputSnapshot, ItemId, ItemStack, RuneDrawView, RuneId, SpellPagesView, ThrowAim, WearRequest } from '../types';
import { Keyboard } from './keyboard';
import { Mouse } from './mouse';
import { QUICK_SLOTS, QuickSlots } from './quickSlots';
import { RuneDraw } from './runeDraw';
import { MapHold } from './mapHold';
import { SpellPages } from './spellPages';
import { CONTENT, composeSpell } from '../content';

/** Local UI actions that never touch the simulation. */
export type UiAction = 'inventory' | 'paperdoll' | 'journal' | 'map' | 'debug' | 'save' | 'load' | 'escape' | 'host' | 'settings' | 'craft';

/**
 * Turns raw keyboard + mouse into one InputSnapshot per sim tick, and a list of local UI actions.
 * Edge-triggered actions are latched until the next snapshot so nothing is lost between ticks.
 */
const TALK_KEYS = [['ArrowUp', 'up'], ['ArrowDown', 'down'], ['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['Enter', 'go'], ['NumpadEnter', 'go']] as const;

export class InputSystem {
  readonly keyboard: Keyboard;
  readonly mouse: Mouse;
  private seq = 0;
  private latched = { interact: false, grab: false, cast: false, jump: false, throwHeld: false, sheathe: false, rest: false, attack: false, block: false, turnPiece: false };
  private prepare: RuneId[] | null = null;
  private useItem: ItemId | null = null;
  private dropItem: ItemId | null = null;
  private choice: number | null = null;
  private throwItem: ThrowAim | null = null;
  private pickUp: number | null = null;
  private wear: WearRequest | null = null;
  private stow: InputSnapshot['stow'] = null;
  private craft: string | null = null;
  private lastCraft = '';
  private barter: InputSnapshot['barter'] = null;
  private uiQueue: UiAction[] = [];
  /** Set by main while a conversation is open: number keys pick replies. */
  dialogueOpen = false;

  /** Left Alt held: the pointer shows without opening anything (to click the HUD or a loose item, or move a piece). */
  get pointerHeld(): boolean {
    return this.keyboard.isDown('AltLeft');
  }
  /** Settings: how fast the arrow keys turn you (1 = normal). */
  turnSpeed = 1;
  /** The arrow keys' turn now (-1..1), eased so a tap nudges and a hold sweeps. */
  private turning = 0;
  /** Quick-use keys 1..4. */
  readonly quick: QuickSlots;
  /** Set by main: the item picked in the open bag (a number key then puts it on that key). */
  pickedItem: () => ItemId | null = () => null;
  /** Set by main: the runes you know if you carry a runebook to draw them in (null: none, and main has said so). */
  runebook: () => readonly RuneId[] | null = () => null;
  /** The runebook raised in the other hand. */
  private readonly book = new RuneDraw();
  /** Set by main: the spells you cast lately, the latest first. */
  recent: () => readonly (readonly RuneId[])[] = () => [];
  /** The runebook held open on them. */
  private readonly pages = new SpellPages();
  /** Set by main: the full map is streaming out of the book, or back in. */
  pouring = false;
  /** Or under the small map. */
  private readonly hold = new MapHold();
  /** A mouse button used on the book swings or guards nothing until it is let go. */
  private hush = false;
  /** Set by main: keys pressed while talking go to the dialogue window; false when it had no use for one. */
  onTalkKey: (k: 'up' | 'down' | 'left' | 'right' | 'go' | number) => boolean = () => false;
  /** Set by main: told when a key gets a new item. */
  onQuickSet: (key: number, id: ItemId) => void = () => undefined;
  /** Set by main: told when a quick key is pressed to use what is in it (0-based), so its pouch can answer. */
  onQuickUse: (slot: number) => void = () => undefined;

  constructor(canvas: HTMLElement, quickDefaults: readonly string[] = []) {
    this.quick = new QuickSlots(quickDefaults);
    this.keyboard = new Keyboard(window);
    this.mouse = new Mouse(canvas);
  }

  /** Called every animation frame: latches presses and collects UI actions. */
  poll(): UiAction[] {
    const k = this.keyboard;
    const m = this.mouse;
    this.talkKeys();
    if (k.consume('KeyE') && !(this.dialogueOpen && this.onTalkKey('go'))) this.latched.interact = true;
    if (k.consume('KeyF')) this.latched.grab = true;
    if (k.consume('KeyG')) this.latched.throwHeld = true;
    if (k.consume('KeyR')) this.latched.sheathe = true;
    if (k.consume('KeyZ')) this.latched.rest = true;
    if (k.consume('KeyT')) this.latched.turnPiece = true;
    this.holdMap();
    this.drawRunes();
    if (k.consume('KeyQ') || m.consume(1)) this.latched.cast = true;
    if (this.latched.cast || this.book.up || this.pages.up) this.hold.drop();
    if (k.consume('Space')) this.latched.jump = true;
    for (let i = 0; i < 10; i++) {
      if (!k.consume(`Digit${i}`)) continue;
      if (this.dialogueOpen) this.onTalkKey(i);
      else if (i > 0 && i <= QUICK_SLOTS) this.quickKey(i - 1);
    }
    // The old key still works: H is quick key 1.
    if (k.consume('KeyH')) this.quickKey(0);
    if (k.consume('KeyI') || k.consume('Tab')) this.uiQueue.push('inventory');
    if (k.consume('KeyC')) this.uiQueue.push('paperdoll');
    if (k.consume('KeyJ')) this.uiQueue.push('journal');
    if (k.consume('KeyK')) this.uiQueue.push('craft');
    // P works the last recipe again: lay the next wall cell without opening the window.
    if (k.consume('KeyP') && this.lastCraft) this.craft = this.lastCraft;
    if (k.consume('F3')) this.uiQueue.push('debug');
    if (k.consume('F5')) this.uiQueue.push('save');
    if (k.consume('F9')) this.uiQueue.push('load');
    if (k.consume('Escape')) this.uiQueue.push('escape');
    if (k.consume('KeyO')) this.uiQueue.push('settings');
    // A click quicker than a world step still swings (or guards): the press is held for one snapshot.
    if (m.consume(0)) this.latched.attack = true;
    if (m.consume(2)) this.latched.block = true;
    const out = this.uiQueue;
    this.uiQueue = [];
    return out;
  }

  /** Taken every frame, talking or not, so an old press never answers a talk that opens later. */
  private talkKeys(): void {
    for (const [code, key] of TALK_KEYS) if (this.keyboard.consume(code) && this.dialogueOpen) this.onTalkKey(key);
  }

  /** M: a tap (or any press while the pointer is free) is the full map; held, the small one rises out of your runebook until you let go. */
  private holdMap(): void {
    const k = this.keyboard;
    const m = this.mouse;
    const now = performance.now();
    if (k.consume('KeyM')) {
      if (!m.locked) this.uiQueue.push('map');
      else {
        this.pages.close(m);
        this.hold.press(now);
      }
    }
    if (!m.locked) return this.hold.drop();
    if (this.hold.step(k.isDown('KeyM'), now, () => !!this.runebook())) this.uiQueue.push('map');
  }

  /** The small map is wanted over the open runebook. */
  get bookMap(): boolean {
    return this.hold.up;
  }

  /**
   * Hold B with the view caught: the runebook comes up and the mouse draws between its runes (the view holds still).
   * Let go and the line is your spell; click or Q casts it at once; right click takes back a rune; a quick tap opens the
   * book on the spells you cast lately instead.
   */
  private drawRunes(): void {
    const k = this.keyboard;
    const m = this.mouse;
    const book = this.book;
    if (this.hush && !m.isDown(0) && !m.isDown(2)) this.hush = false;
    if (this.pages.up) return this.readPages();
    if (k.consume('KeyB') && m.locked) {
      const known = this.runebook();
      if (known) book.raise(CONTENT, m, known, performance.now());
    }
    if (!book.up) return;
    this.hush = true;
    book.step(CONTENT, m);
    if (m.consume(2)) book.undo();
    const castNow = m.consume(0) || k.consume('KeyQ');
    if (!castNow && k.isDown('KeyB') && m.locked) return;
    const { links, tapped } = book.lower(CONTENT, m, performance.now());
    if (!m.locked) return;
    const made = links.length ? composeSpell(CONTENT, links) : null;
    if (links.length) this.prepare = links;
    if (castNow && (!made || made.ok)) this.latched.cast = true;
    else if (tapped) this.pages.open(m, this.recent(), this.runebook() ?? [], performance.now());
  }

  /** The book open on your latest spells: the mouse points; a click on one readies it and shuts the book, as do B, a right click or Q (which casts what is ready). */
  private readPages(): void {
    const k = this.keyboard;
    const m = this.mouse;
    this.hush = true;
    if (this.pages.picked) return this.pages.close(m);
    this.pages.step(m, performance.now());
    const pick = m.consume(0) ? this.pages.pick() : null;
    if (pick) this.prepare = [...pick];
    const cast = k.consume('KeyQ');
    if (cast && m.locked) this.latched.cast = true;
    const shut = [k.consume('KeyB'), m.consume(2)].some(Boolean);
    if (cast || shut || !m.locked) this.pages.close(m);
  }

  /** What the view shows of the book open on your latest spells, if it is. */
  pagesView(): SpellPagesView | null {
    return this.pages.shown();
  }

  /** What the view shows of the raised runebook, if it is up. */
  runeView(): RuneDrawView | null {
    return this.book.shown();
  }

  /** A quick key: with an item picked in the open bag, the key takes it; otherwise use what it holds. */
  private quickKey(i: number): void {
    const picked = this.pickedItem();
    if (picked) {
      this.quick.set(i, picked);
      this.onQuickSet(i + 1, picked);
      return;
    }
    const id = this.quick.get(i);
    if (id) this.useItem = id;
    this.onQuickUse(i);
  }

  /** UI buttons (inventory, dialogue) feed choices through here. */
  queueUse(id: ItemId): void {
    this.useItem = id;
  }
  queueDrop(id: ItemId): void {
    this.dropItem = id;
  }
  /** The bag: an item was let go over the view. */
  queueThrow(aim: ThrowAim): void {
    this.throwItem = { ...aim };
  }
  /** The bag: a loose item in the view was dragged into it. */
  queuePickUp(entity: number): void {
    this.pickUp = entity;
  }
  /** The paperdoll and the bag: put a piece from the bag on. */
  queueWear(item: ItemId, slot?: string, on?: number): void {
    this.wear = { do: 'wear', item, ...(slot ? { slot } : {}), ...(on !== undefined ? { on } : {}) };
  }
  /** A piece of armour lying in the view was dragged onto the paperdoll. */
  /** The hold window: move a stack into (put) or out of a store. */
  queueStow(entity: number, item: ItemId, put: boolean): void {
    this.stow = { entity, item, put };
  }
  /** The trade box: offer these for those. */
  queueBarter(give: ItemStack[], take: ItemStack[]): void {
    this.barter = { give, take };
  }

  queueWearFrom(entity: number): void {
    this.wear = { do: 'wearFrom', entity };
  }
  /** Take what is worn on this part of the body off. */
  queueRemove(region: BodyRegionId, on?: number): void {
    this.wear = { do: 'remove', region, ...(on !== undefined ? { on } : {}) };
  }
  queueChoice(i: number): void {
    this.choice = i;
  }
  /** The craft window: work this recipe ('' stops). */
  queueCraft(recipe: string): void {
    this.craft = recipe;
    if (recipe) this.lastCraft = recipe;
  }
  /** Called every drawn frame while playing: the arrow keys turn you smoothly, 1.6 rad/s at normal speed. */
  turn(dt: number): void {
    const k = this.keyboard;
    const want = this.dialogueOpen ? 0 : (k.isDown('ArrowRight') ? 1 : 0) - (k.isDown('ArrowLeft') ? 1 : 0);
    this.turning += (want - this.turning) * (1 - Math.exp(-dt / 0.06));
    if (Math.abs(this.turning) < 1e-3 && want === 0) this.turning = 0;
    this.mouse.yaw += this.turning * 1.6 * this.turnSpeed * dt;
  }

  /**
   * Called once per sim tick. `frozen` (a panel has the mouse) drops clicks and actions but still delivers
   * what the panel asked for; you can still walk unless `still` (a menu is up).
   */
  snapshot(frozen = false, still = false): InputSnapshot {
    const k = this.keyboard;
    const m = this.mouse;
    // While talking the arrows go through the answers.
    const arrow = (code: string): boolean => !this.dialogueOpen && k.isDown(code);
    const fwd = (k.isDown('KeyW') || arrow('ArrowUp') ? 1 : 0) - (k.isDown('KeyS') || arrow('ArrowDown') ? 1 : 0);
    const str = (k.isDown('KeyD') ? 1 : 0) - (k.isDown('KeyA') ? 1 : 0);
    const snap: InputSnapshot = {
      seq: ++this.seq,
      forward: fwd,
      strafe: str,
      yaw: m.yaw,
      pitch: m.pitch,
      tilt: Math.atan(m.pitch * pitchScale(m.fovDegrees)),
      sprint: k.isDown('ShiftLeft') || k.isDown('ShiftRight'),
      crouch: k.isDown('KeyX'),
      jump: this.latched.jump,
      jumpHeld: k.isDown('Space'),
      attack: !this.hush && (m.isDown(0) || this.latched.attack),
      block: !this.hush && (m.isDown(2) || this.latched.block),
      interact: this.latched.interact,
      grab: this.latched.grab,
      cast: this.latched.cast,
      prepare: this.prepare,
      drawing: this.book.up ? [...this.book.links] : this.pages.up || this.hold.up || this.pouring ? [] : null,
      useItem: this.useItem,
      dropItem: this.dropItem,
      throwItem: this.throwItem,
      throwHeld: this.latched.throwHeld,
      sheathe: this.latched.sheathe,
      rest: this.latched.rest,
      pickUp: this.pickUp,
      wear: this.wear,
      choice: this.choice,
      stow: this.stow,
      barter: this.barter,
      craft: this.craft,
      click: this.latched.attack,
      turnPiece: this.latched.turnPiece,
      mapGo: null,
    };
    this.latched = { interact: false, grab: false, cast: false, jump: false, throwHeld: false, sheathe: false, rest: false, attack: false, block: false, turnPiece: false };
    if (still) {
      snap.forward = snap.strafe = 0;
      snap.sprint = snap.crouch = snap.jump = snap.jumpHeld = false;
    }
    if (frozen) {
      snap.attack = snap.block = false;
      snap.interact = snap.grab = snap.cast = snap.throwHeld = snap.sheathe = snap.rest = snap.click = snap.turnPiece = false;
    }
    this.prepare = null;
    this.useItem = null;
    this.dropItem = null;
    this.throwItem = null;
    this.pickUp = null;
    this.wear = null;
    this.stow = null;
    this.barter = null;
    this.craft = null;
    this.choice = null;
    return snap;
  }
}
