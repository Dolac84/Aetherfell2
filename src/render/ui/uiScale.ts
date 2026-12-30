// UI size: scales the whole #ui layer, and turns page (pointer) coordinates into the layer's own CSS pixels.

/** Fired on window when the size changes, so placed pieces can keep themselves on screen. */
export const UI_SCALE_EVENT = 'no-grave-ui-scale';

let scale = 1;
let pending: number | null = null;
let held = false;
let root: HTMLElement | null = null;

/** The layer is drawn at the page's size divided by the scale, then scaled up, so it always fills the page. */
function applyNow(s: number): void {
  scale = s;
  if (!root) return;
  const st = root.style;
  if (s === 1) {
    st.removeProperty('width');
    st.removeProperty('height');
    st.removeProperty('right');
    st.removeProperty('bottom');
    st.removeProperty('transform');
    st.removeProperty('transform-origin');
  } else {
    st.right = 'auto';
    st.bottom = 'auto';
    st.width = `calc(100% / ${s})`;
    st.height = `calc(100% / ${s})`;
    st.transform = `scale(${s})`;
    st.transformOrigin = '0 0';
  }
  window.dispatchEvent(new Event(UI_SCALE_EVENT));
}

/** Gives the layer its size. While a pointer is held (dragging the size slider) it waits, so nothing jumps under the pointer. */
export function setUiScale(host: HTMLElement, s: number): void {
  if (!root) {
    root = host;
    addEventListener('pointerdown', () => (held = true), true);
    const up = (ev: Event): void => {
      if (ev instanceof PointerEvent && ev.buttons) return;
      held = false;
      if (pending !== null) {
        const p = pending;
        pending = null;
        applyNow(p);
      }
    };
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', up, true);
    addEventListener('blur', up);
  }
  const next = Number.isFinite(s) && s > 0 ? s : 1;
  if (next === scale && pending === null) return;
  if (held) pending = next;
  else applyNow(next);
}

export function uiScale(): number {
  return scale;
}

/** A page coordinate (clientX, a page rect edge) in the layer's CSS pixels, for style.left/top. */
export function toUi(v: number): number {
  return v / scale;
}

/** The page's size in the layer's CSS pixels. */
export function uiView(): { w: number; h: number } {
  return { w: innerWidth / scale, h: innerHeight / scale };
}

export interface UiRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

let screen: Element | null = null;
let watching = false;
let screenPage: DOMRect | undefined;
let screenUi: UiRect | undefined;
let screenUiAt = 0;

/** The game view's rect in layer pixels. The page rect is measured only on resize, so callers never force a page layout. */
export function screenRect(): UiRect | undefined {
  const canvas = document.getElementById('screen');
  if (canvas !== screen) {
    screen = canvas;
    screenPage = undefined;
    if (canvas) new ResizeObserver(() => (screenPage = undefined)).observe(canvas);
    if (!watching) addEventListener('resize', () => (screenPage = undefined));
    watching = true;
  }
  if (!screenPage) {
    screenPage = canvas?.getBoundingClientRect();
    screenUi = undefined;
  }
  if (!screenPage) return undefined;
  if (!screenUi || screenUiAt !== scale) {
    screenUiAt = scale;
    screenUi = { left: screenPage.left / scale, top: screenPage.top / scale, width: screenPage.width / scale, height: screenPage.height / scale };
  }
  return screenUi;
}
