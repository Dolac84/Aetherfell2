// One drag behaviour for every window and HUD part: grab its frame or title, drop it anywhere, pull a window's corner to size it; remembered per screen.
import type { Spot } from './bagParts';
import { toUi, UI_SCALE_EVENT, uiView } from './uiScale';

const STORE = 'no-grave-but-the-road.layout';
/** What starts a drag: the frame itself, a heading or a `.grip` (title bar). `data-drag="all"` makes the whole piece a grip. */
const GRIP = 'h1, h2, h3, .grip';
/** Never starts a drag, so clicks and other drags inside still work. */
const OWN = 'button, input, select, textarea, a, [data-tip-own]';

const SIZES = 'no-grave-but-the-road.sizes';
/** How near the bottom-right corner (layer pixels) a press starts sizing, and the smallest a window gets. */
const CORNER = 16;
const MIN_W = 220;
const MIN_H = 140;

interface Size {
  w: number;
  h: number;
}

function readStore<T>(key: string): Record<string, T> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? '{}') as unknown;
    return raw && typeof raw === 'object' ? (raw as Record<string, T>) : {};
  } catch {
    return {};
  }
}

function writeStore(key: string, all: object): void {
  try {
    localStorage.setItem(key, JSON.stringify(all));
  } catch {
    /* storage may be blocked */
  }
}

/** Pieces in the order last touched; each one's z-index is its place, so the one you touched lies on top (kept below the settings book and notes). */
const order: HTMLElement[] = [];
const ownLayer = new WeakSet<HTMLElement>();
function raise(el: HTMLElement): void {
  const i = order.indexOf(el);
  if (i >= 0 && i === order.length - 1) return;
  // A piece with its own layer in the styles (the settings book) keeps it.
  if (i < 0 && (ownLayer.has(el) || getComputedStyle(el).zIndex !== 'auto')) {
    ownLayer.add(el);
    return;
  }
  if (i >= 0) order.splice(i, 1);
  order.push(el);
  order.forEach((e, k) => (e.style.zIndex = String(k + 1)));
}

const readLayout = (): Record<string, Spot> => readStore<Spot>(STORE);
const writeLayout = (all: Record<string, Spot>): void => writeStore(STORE, all);

const RESET = 'no-grave-layout-reset';

/** Forgets every moved piece and puts each back where its style puts it, now. */
export function resetLayout(): void {
  writeLayout({});
  writeStore(SIZES, {});
  window.dispatchEvent(new Event(RESET));
}

/**
 * Lets `el` be dragged around the screen and remembers where, under `name`. It stays fully on screen.
 * Double-click a grip to put it back where it started. With `sized`, pulling its bottom-right corner sizes it
 * (what no longer fits scrolls); double-click the corner for its own size again.
 */
export function makeMovable(el: HTMLElement, name: string, sized = false): void {
  let win: Spot | null = readLayout()[name] ?? null;
  const home = { left: el.style.left, top: el.style.top, right: el.style.right, bottom: el.style.bottom, transform: el.style.transform };
  let size: Size | null = sized ? (readStore<Size>(SIZES)[name] ?? null) : null;
  const own = { width: el.style.width, height: el.style.height, maxWidth: el.style.maxWidth, maxHeight: el.style.maxHeight, overflow: el.style.overflow, boxSizing: el.style.boxSizing };
  const fit = (): void => {
    if (!size) return;
    const view = uiView();
    el.style.boxSizing = 'border-box';
    el.style.maxWidth = 'none';
    el.style.maxHeight = 'none';
    el.style.overflow = 'auto';
    el.style.width = `${Math.round(Math.max(MIN_W, Math.min(view.w, size.w)))}px`;
    el.style.height = `${Math.round(Math.max(MIN_H, Math.min(view.h, size.h)))}px`;
  };
  const atCorner = (ev: PointerEvent): boolean => {
    if (!sized) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && toUi(r.right - ev.clientX) < CORNER && toUi(r.bottom - ev.clientY) < CORNER && ev.clientX <= r.right && ev.clientY <= r.bottom;
  };
  let pull: { id: number; sx: number; sy: number; w: number; h: number } | null = null;
  const place = (): void => {
    if (!win) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (!w || !h) return;
    const view = uiView();
    el.style.left = `${Math.max(0, Math.min(view.w - w, win.x))}px`;
    el.style.top = `${Math.max(0, Math.min(view.h - h, win.y))}px`;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    el.style.transform = 'none';
  };
  const save = (): void => {
    const all = readLayout();
    if (win) all[name] = { x: Math.round(win.x), y: Math.round(win.y) };
    else delete all[name];
    writeLayout(all);
  };
  const isGrip = (t: EventTarget | null): boolean => {
    if (!(t instanceof Element) || t.closest(OWN)) return false;
    return t === el || el.dataset.drag === 'all' || !!t.closest(GRIP);
  };
  let grab: { id: number; ox: number; oy: number } | null = null;
  // Caught before the window's own pointer handling, so a corner pull never also drags what lies under it.
  el.addEventListener('pointerdown', (ev) => {
    raise(el);
    if (ev.button !== 0 || !atCorner(ev)) return;
    const r = el.getBoundingClientRect();
    if (!win) win = { x: toUi(r.left), y: toUi(r.top) };
    place();
    pull = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, w: el.offsetWidth, h: el.offsetHeight };
    el.setPointerCapture(ev.pointerId);
    el.classList.add('dragging');
    ev.preventDefault();
    ev.stopPropagation();
  }, true);
  el.addEventListener('pointerdown', (ev) => {
    if (pull || ev.button !== 0 || !isGrip(ev.target)) return;
    const r = el.getBoundingClientRect();
    grab = { id: ev.pointerId, ox: toUi(ev.clientX - r.left), oy: toUi(ev.clientY - r.top) };
    el.setPointerCapture(ev.pointerId);
    el.classList.add('dragging');
    ev.preventDefault();
  });
  el.addEventListener('pointermove', (ev) => {
    if (pull && pull.id === ev.pointerId) {
      size = { w: pull.w + toUi(ev.clientX - pull.sx), h: pull.h + toUi(ev.clientY - pull.sy) };
      fit();
      return;
    }
    if (sized && !grab) el.classList.toggle('at-corner', atCorner(ev));
    if (!grab || grab.id !== ev.pointerId) return;
    win = { x: toUi(ev.clientX) - grab.ox, y: toUi(ev.clientY) - grab.oy };
    place();
  });
  const end = (ev: PointerEvent): void => {
    if (pull && pull.id === ev.pointerId) {
      pull = null;
      el.classList.remove('dragging');
      saveSize();
      save();
      return;
    }
    if (!grab || grab.id !== ev.pointerId) return;
    grab = null;
    el.classList.remove('dragging');
    save();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  const goHome = (): void => {
    win = null;
    Object.assign(el.style, home);
  };
  el.addEventListener('pointerleave', () => el.classList.remove('at-corner'));
  const saveSize = (): void => {
    const all = readStore<Size>(SIZES);
    if (size) all[name] = { w: Math.round(size.w), h: Math.round(size.h) };
    else delete all[name];
    writeStore(SIZES, all);
  };
  const ownSize = (): void => {
    size = null;
    Object.assign(el.style, own);
  };
  el.addEventListener('dblclick', (ev) => {
    if (el.classList.contains('at-corner')) {
      ownSize();
      saveSize();
      ev.stopPropagation();
      return;
    }
    if (!isGrip(ev.target)) return;
    goHome();
    save();
  });
  window.addEventListener(RESET, () => {
    goHome();
    if (sized) ownSize();
  });
  window.addEventListener('resize', () => {
    fit();
    place();
  });
  window.addEventListener(UI_SCALE_EVENT, () => {
    fit();
    place();
  });
  // Hidden windows have no size yet: place them again once they show.
  // A window that comes into view lies on top of what was opened before it.
  let shown = false;
  new ResizeObserver(() => {
    const now = el.offsetWidth > 0;
    if (now && !shown) raise(el);
    shown = now;
    place();
  }).observe(el);
  fit();
  place();
}
