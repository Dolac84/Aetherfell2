// Speech bubbles over speakers: glide after them, type their words as the voice says them and let the early words of a long line slide away on the left
import type { Entity, SimState } from '../../types';
import { bodyOf, CONTENT, spokenMarks, thingDef } from '../../content';
import { toScreen } from '../raycaster/camera';
import type { Projection } from '../raycaster/camera';
import { el, esc } from './pieces';
import { screenRect, uiView } from './uiScale';

/** When each part of a voiced line is heard: ms on the page clock, and seconds/characters marks. */
export type SpokenLine = { start: number; marks: readonly { at: number; chars: number }[] };

/** Widest a bubble's words get (CSS px): past it they scroll, so what was said a while ago is gone. */
const WINDOW = 270;
/** How long a bubble stays after its last word. */
const LINGER_MS = 2600;
/** Seconds for the bubble to close most of the gap to its speaker (the sim moves them in 20 Hz steps). */
const GLIDE = 0.07;

interface Bubble {
  speaker: number;
  /** A voice with nobody under it hangs here (a thrown voice). */
  at?: { x: number; y: number; z: number };
  text: string;
  start: number;
  marks: readonly { at: number; chars: number }[];
  until: number;
  shown: number;
  el: HTMLElement;
  /** The strip of words inside the window, its full width, and its width at each mark. */
  strip: HTMLElement;
  wide: number;
  widths: readonly number[];
  window: number;
  /** Smoothed anchor in the world; NaN until first placed. */
  x: number;
  y: number;
  z: number;
}

/** Writes a style only when it changes (an unchanged write still dirties the page's styles). */
function setStyle(el: HTMLElement, k: 'display' | 'transform' | 'opacity' | 'zIndex', v: string): void {
  if (el.style[k] !== v) el.style[k] = v;
}

export class SpeechBubbles {
  private list: Bubble[] = [];
  private last = performance.now();
  private readonly at = { sx: 0, sy: 0, depth: 0 };

  private pen: CanvasRenderingContext2D | null = null;

  constructor(private readonly layer: HTMLElement) {}

  /** Widths of the line's first `chars` characters for each mark, measured off the page so nothing is laid out for it. */
  private measure(b: HTMLElement, text: string, marks: Bubble['marks']): number[] {
    this.pen ??= document.createElement('canvas').getContext('2d');
    const pen = this.pen;
    if (!pen) return marks.map((m) => m.chars * 6);
    const font = getComputedStyle(b);
    pen.font = `${font.fontStyle} ${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
    const spacing = parseFloat(font.letterSpacing) || 0;
    return marks.map((m) => pen.measureText(text.slice(0, m.chars)).width + spacing * m.chars);
  }

  add(speaker: Entity, text: string, voiced: SpokenLine | null, at?: Bubble['at']): void {
    const now = performance.now();
    const marks = voiced?.marks.length ? voiced.marks : spokenMarks(thingDef(CONTENT, speaker.def).speech?.voice, speaker.id, text);
    const start = voiced?.start ?? now;
    const end = start + (marks[marks.length - 1]?.at ?? 0) * 1000;
    for (const b of this.list) if (b.speaker === speaker.id && !b.at === !at) b.until = Math.min(b.until, now);
    const box = el('div', 'say note', this.layer);
    const pane = el('div', 'pane', box);
    const strip = el('span', 'strip', pane);
    const widths = this.measure(box, text, marks);
    const wide = widths[widths.length - 1] ?? 0;
    const window = Math.min(wide, WINDOW, uiView().w * 0.7);
    pane.style.width = `${Math.ceil(window) + 1}px`;
    this.list.push({ speaker: speaker.id, ...(at ? { at } : {}), text, start, marks, until: Math.max(end + LINGER_MS, now + 3000), shown: -1, el: box, strip, wide, widths, window, x: NaN, y: NaN, z: NaN });
  }

  update(state: SimState, proj: Projection | null): void {
    const now = performance.now();
    const k = 1 - Math.exp(-Math.min(0.1, (now - this.last) / 1000) / GLIDE);
    this.last = now;
    const rect = this.list.length ? screenRect() : undefined;
    this.list = this.list.filter((b) => {
      const sp = state.entities.get(b.speaker);
      if (now > b.until || !sp) {
        b.el.remove();
        return false;
      }
      this.type(b, now);
      const [tx, ty, tz] = b.at ? [b.at.x, b.at.y, b.at.z + 0.5] : [sp.pos.x, sp.pos.y, sp.z + bodyOf(CONTENT, state.tick, sp).height + 0.3];
      // A first sight, or a jump (teleport, respawn), places it at once; otherwise it glides after.
      const far = Number.isNaN(b.x) || Math.hypot(tx - b.x, ty - b.y, tz - b.z) > 4;
      b.x = far ? tx : b.x + (tx - b.x) * k;
      b.y = far ? ty : b.y + (ty - b.y) * k;
      b.z = far ? tz : b.z + (tz - b.z) * k;
      if (!proj || !rect || !toScreen(proj, b.x, b.y, b.z, this.at) || this.at.depth > 30) {
        setStyle(b.el, 'display', 'none');
        return true;
      }
      setStyle(b.el, 'display', '');
      // Moved by transform, not left/top, so a talking crowd never re-lays out the page.
      const x = Math.round(rect.left + (this.at.sx / proj.W) * rect.width);
      const y = Math.round(rect.top + (this.at.sy / proj.H) * rect.height);
      setStyle(b.el, 'transform', `translate(${x}px, ${y}px) translate(-50%, -100%)`);
      // Nearer speakers stand in front, farther ones fade back, so a crowd's bubbles stay readable.
      const d = this.at.depth;
      setStyle(b.el, 'opacity', String(Math.round(20 * Math.max(0.35, Math.min(1, 1 - (d - 10) / 30))) / 20));
      setStyle(b.el, 'zIndex', String(Math.max(1, 40 - Math.round(d))));
      return true;
    });
  }

  /** Shows the characters said so far (the unsaid rest keeps its room so the bubble does not grow as it types), slid left once they fill the window. */
  private type(b: Bubble, now: number): void {
    const t = (now - b.start) / 1000;
    let prev = { at: 0, chars: 0, width: 0 };
    let chars = b.text.length;
    let width = b.wide;
    for (let i = 0; i < b.marks.length; i++) {
      const m = b.marks[i]!;
      const w = b.widths[i] ?? b.wide;
      if (t < m.at) {
        const k = Math.max(0, (t - prev.at) / Math.max(1e-3, m.at - prev.at));
        chars = prev.chars + (m.chars - prev.chars) * k;
        width = prev.width + (w - prev.width) * k;
        break;
      }
      prev = { ...m, width: w };
    }
    const gone = Math.max(0, width - b.window);
    if (gone > 0) {
      if (!b.el.classList.contains('rolled')) b.el.classList.add('rolled');
      setStyle(b.strip, 'transform', `translateX(${-Math.round(gone * 4) / 4}px)`);
    }
    const n = Math.min(b.text.length, Math.floor(chars));
    if (n === b.shown) return;
    b.shown = n;
    b.strip.innerHTML = `${esc(b.text.slice(0, n))}<span class="unsaid">${esc(b.text.slice(n))}</span>`;
  }
}
