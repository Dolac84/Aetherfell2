// The modular pieces every window and HUD part is built from (panel, page, button, slot, plate, field, tag), as CSS from content/hud.ts.
import type { HudTheme, UiLookDef, UiPieceDef, UiPieceId } from '../../types';
import { TILE, faceUrl, rimUrl } from './materials';
import { lightMaterial, skinUrl } from './skins';

/** Where each piece appears: a class any window can put on an element, or a plain element that always gets it. */
const SELECTOR: Readonly<Record<UiPieceId, string>> = {
  panel: '.panel',
  page: '.page',
  note: '.note',
  book: '.book',
  belt: '.belt',
  shelf: '.shelf',
  button: 'button',
  pressed: 'button.on, button:active:not([disabled])',
  slot: '.slot',
  plate: '.plate',
  band: '.band, .panel:not(.page):not(.book) > h2, .panel:not(.page):not(.book) > .grip > h2',
  slab: '.slab',
  field: 'input, select, textarea',
  tag: 'kbd',
};

/** `hpTop` → `--hp-top`. */
export function cssVar(k: string): string {
  return `--${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`;
}

/** The HUD colours (content/hud.ts) as CSS variables on #ui. */
export function themeCss(theme: HudTheme): string {
  return `#ui { ${Object.entries(theme).map(([k, v]) => `${cssVar(k)}: ${v};`).join(' ')} }\n`;
}

function pieceCss(look: UiLookDef, id: UiPieceId, p: UiPieceDef, face: (m: string) => string, rim: (m: string, b: number) => string): string {
  const mat = look.materials[p.face];
  if (!mat) return '';
  const light = lightMaterial(mat);
  const vars = Object.entries(p.vars ?? {}).map(([k, v]) => `${cssVar(k)}: ${v}`);
  const sel = SELECTOR[id].split(',').map((s) => `#ui ${s.trim()}`).join(', ');
  const sh = p.shape;
  if (sh) {
    // Painted whole by dressPieces(); here only the room inside and how it sits.
    const [pv, ph] = p.pad ?? [4, 8];
    const rimW = p.rim ? Math.ceil((p.rimWidth ?? 6) / 2) * 2 : 0;
    const e = sh.endSize ?? 0;
    const top = sh.form ? pv : pv + rimW + (sh.ends === 'scroll' ? Math.min(e, 20) * 2 : sh.ends === 'arch' ? e : 0);
    const side = sh.form ? ph : ph + rimW + (sh.ends === 'points' ? e : sh.ends === 'scroll' ? e * 0.6 : 0) + (sh.corners === 'bracket' ? 2 : 0);
    const out = [
      'background: 0 0 / 100% 100% no-repeat',
      'image-rendering: pixelated',
      'border: 0',
      `padding: ${top}px ${side}px`,
      'color: var(--text)',
      `text-shadow: ${light ? 'none' : '1px 1px 0 #000, 0 0 3px #000'}`,
      'box-shadow: none',
      p.sunk ? 'filter: none' : 'filter: drop-shadow(0 3px 3px #000b)',
      ...vars,
    ];
    return `${sel} { ${out.join('; ')}; }\n`;
  }
  const shade = p.sunk
    ? 'linear-gradient(#0000006a, #0000 45%), radial-gradient(ellipse at center, #0000 50%, #0000005a)'
    : 'linear-gradient(#ffffff12, #0000 35%, #0000003a), radial-gradient(ellipse at center, #0000 55%, #0000004a)';
  const out = [
    `background: ${shade}, url(${face(p.face)}) 0 0 / ${TILE * 2}px ${TILE * 2}px`,
    'image-rendering: pixelated',
    'color: var(--text)',
    `text-shadow: ${light ? 'none' : '1px 1px 0 #000'}`,
    `box-shadow: ${p.sunk ? 'inset 0 2px 5px #000c, inset 0 0 0 1px #0009' : '0 3px 8px #000b'}`,
  ];
  const rm = p.rim ? look.materials[p.rim] : undefined;
  if (p.rim && rm) {
    const b = Math.max(2, Math.ceil((p.rimWidth ?? 6) / 2));
    out.push(`border: ${b * 2}px solid transparent`, `border-image: url(${rim(p.rim, b)}) ${b} / ${b * 2}px round`, 'background-clip: padding-box');
  } else out.push('border: 0');
  out.push(...vars);
  return `${sel} { ${out.join('; ')}; }\n`;
}

/** Paints every material once and returns the stylesheet of all pieces. */
export function piecesCss(look: UiLookDef): string {
  const faces = new Map<string, string>();
  const rims = new Map<string, string>();
  const face = (m: string): string => {
    let u = faces.get(m);
    const def = look.materials[m];
    if (u === undefined && def) faces.set(m, (u = faceUrl(def)));
    return u ?? '';
  };
  const rim = (m: string, b: number): string => {
    const key = `${m}/${b}`;
    let u = rims.get(key);
    const def = look.materials[m];
    if (u === undefined && def) rims.set(key, (u = rimUrl(def, b)));
    return u ?? '';
  };
  let css = '';
  for (const id of Object.keys(SELECTOR) as UiPieceId[]) css += pieceCss(look, id, look.pieces[id], face, rim);
  return css + PIECE_RULES;
}

/**
 * Paints every shaped piece under `root` at its own size, now and whenever one appears or changes size.
 * The last piece in SELECTOR order an element matches wins (a page panel is a page).
 */
export function dressPieces(root: HTMLElement, look: UiLookDef): void {
  const shaped = (Object.keys(SELECTOR) as UiPieceId[]).filter((id) => look.pieces[id].shape).reverse();
  const anySel = shaped.map((id) => SELECTOR[id]).join(', ');
  const cache = new Map<string, string>();
  const pending = new Set<HTMLElement>();
  let frame = 0;
  const paint = (): void => {
    frame = 0;
    for (const el of pending) {
      const id = shaped.find((p) => el.matches(SELECTOR[p]));
      const w = Math.ceil(el.offsetWidth / 4) * 4;
      const h = Math.ceil(el.offsetHeight / 4) * 4;
      if (!id || !w || !h) continue;
      const key = `${id}|${w}|${h}`;
      if (el.dataset.skin === key) continue;
      let url = cache.get(key);
      if (url === undefined) {
        if (cache.size > 300) cache.clear();
        cache.set(key, (url = skinUrl(look, id, look.pieces[id], w, h)));
      }
      el.dataset.skin = key;
      el.style.backgroundImage = `url(${url})`;
    }
    pending.clear();
  };
  const sizes = new ResizeObserver((entries) => {
    for (const en of entries) if (en.target instanceof HTMLElement) pending.add(en.target);
    if (!frame) frame = requestAnimationFrame(paint);
  });
  const seen = new WeakSet<Element>();
  const scan = (n: Node): void => {
    if (!(n instanceof HTMLElement)) return;
    const found = n.matches(anySel) ? [n, ...n.querySelectorAll<HTMLElement>(anySel)] : [...n.querySelectorAll<HTMLElement>(anySel)];
    for (const el of found) if (!seen.has(el)) {
      seen.add(el);
      sizes.observe(el);
    }
  };
  scan(root);
  new MutationObserver((list) => {
    for (const m of list) m.addedNodes.forEach(scan);
  }).observe(root, { childList: true, subtree: true });
}

/** How pieces behave, whatever they are made of. */
const PIECE_RULES = `
#ui button { font: inherit; padding: 2px 10px; margin: 2px; cursor: pointer; }
#ui button:hover:not([disabled]) { filter: brightness(1.25) saturate(1.1); }
#ui button[disabled] { opacity: .45; cursor: default; filter: grayscale(.6); }
#ui input, #ui select, #ui textarea { font: inherit; padding: 3px 7px; }
#ui kbd { font: inherit; font-size: .85em; font-weight: bold; padding: 0 4px; border-radius: 2px; }
#ui .slot { border-radius: 2px; }
#ui .plate, #ui .band, #ui .belt, #ui .slab { pointer-events: auto; }
#ui .panel h2, #ui .panel h1, #ui .page h2, #ui .grip, #ui [data-drag=all] { cursor: move; }
#ui .dragging { opacity: .85; }
#ui .panel h2, #ui .page h2 { margin: 0 0 8px; font: 22px var(--serif); color: var(--gold); letter-spacing: .03em; }
#ui .panel:not(.page):not(.book) > h2, #ui .panel:not(.page):not(.book) > .grip > h2 { display: inline-block; font-size: 19px; margin: -2px 0 8px -6px; line-height: 1.2; }
#ui .panel h3, #ui .page h3 { border-bottom: 1px solid var(--edge); padding-bottom: 2px; }
`;

/** Makes an element with classes (pieces and layout) inside `parent`: the one builder the windows use. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  parent.appendChild(e);
  return e;
}

const drawn = new WeakMap<Element, string>();
/** Writes markup only when it changed: rewriting the same HUD text every frame re-lays out the page. */
export function setHtml(e: Element, html: string): void {
  if (drawn.get(e) === html) return;
  drawn.set(e, html);
  e.innerHTML = html;
}

/** Writes text only when it changed (the same reason as setHtml). */
export function setText(e: Element, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}

export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}
