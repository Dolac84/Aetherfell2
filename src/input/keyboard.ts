/** Tracks held keys and keys pressed since the last poll (edge-triggered). */
export class Keyboard {
  private held = new Set<string>();
  private pressed = new Set<string>();

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (isTypingTarget(e.target)) return;
      if (!e.repeat) this.pressed.add(e.code);
      this.held.add(e.code);
      if (GAME_KEYS.has(e.code)) e.preventDefault();
    });
    target.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      // Alt alone would otherwise wake the browser's own menu.
      if (e.code === 'AltLeft') e.preventDefault();
    });
    target.addEventListener('blur', () => this.held.clear());
  }

  isDown(code: string): boolean {
    return this.held.has(code);
  }

  /** True once per physical press. */
  consume(code: string): boolean {
    if (!this.pressed.has(code)) return false;
    this.pressed.delete(code);
    return true;
  }

  clearPressed(): void {
    this.pressed.clear();
  }
}

const GAME_KEYS = new Set(['Space', 'Tab', 'F3', 'F5', 'F9', 'KeyQ', 'AltLeft']);

/** Fields that take typed letters. A clicked slider, tick box or dropdown keeps the focus but must not swallow the game's keys. */
const TYPED = new Set(['text', 'search', 'number', 'password', 'email', 'url', 'tel']);

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && TYPED.has(t.type)) || (t instanceof HTMLElement && t.isContentEditable);
}
