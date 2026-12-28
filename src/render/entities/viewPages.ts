// The runebook's pages this frame: the list of spells cast lately and the circle that shows how the one touched is drawn, each on its way out of the spine or home
import type { Entity, RuneId, SpellPagesView } from '../../types';
import { CONTENT, PAGES as P, composeSpell, pageRow, runeRing, spellDemo, spellKey } from '../../content';
import type { SpellDemo } from '../../content/spellDemo';
import { RUNE_SHOW as S } from '../../content/runeShow';
import { INK, legible, runeColour, spellHues, type Rgb } from '../vfx/runeColour';
import type { RuneShow } from './runeShow';
import type { RuneLayout } from './viewRunes';

type P2 = { x: number; y: number };

/** One spell of the list; places in screen heights from the middle of the view. */
export interface PageRow extends P2 {
  /** How far out of the book it is: 0 in the spine, 1 in its place. */
  k: number;
  name: string;
  cost: string;
  low: boolean;
  runes: readonly { glyph: string; c: Rgb }[];
  /** How many of its runes the demonstration has touched (all, when it is not the one shown). */
  lit: number;
  core: Rgb;
  hues: readonly Rgb[];
  over: boolean;
  shown: boolean;
  /** The spell you have ready. */
  ready: boolean;
  /** Just chosen: it flares as the book shuts on it. */
  picked: boolean;
}

export interface PagesSeen {
  rows: PageRow[];
  /** The little circle, laid out as the one you draw on, and its size against that; `fade` its line's strength as the loop begins again. */
  circle: P2 & { k: number; scale: number; seen: RuneLayout; fade: number };
  /** The spell at work in its middle, and how far into the loop it is (s). */
  demo: SpellDemo | null;
  t: number;
  /** What a brand clings to: the thing in your hand. */
  held: string | null;
  /** Written instead of a list while there is nothing to list. */
  empty: string;
  book: P2;
}

const rowsMade = new Map<string, Omit<PageRow, 'x' | 'y' | 'k' | 'low' | 'lit' | 'over' | 'shown' | 'ready' | 'picked'> & { need: number }>();
function madeRow(runes: readonly RuneId[]): Omit<PageRow, 'x' | 'y' | 'k' | 'low' | 'lit' | 'over' | 'shown' | 'ready' | 'picked'> & { need: number } {
  const key = spellKey(runes);
  let r = rowsMade.get(key);
  if (!r) {
    const s = composeSpell(CONTENT, runes);
    const { hues, core } = spellHues(runes);
    r = { name: s.ok ? s.spell.name : '', cost: s.ok ? `${s.spell.cost}` : '', need: s.ok ? s.spell.cost : 0, runes: runes.map((id) => ({ glyph: CONTENT.runes[id]?.glyph ?? '', c: legible(runeColour(id)) })), core: legible(core), hues };
    rowsMade.set(key, r);
  }
  return r;
}

const ease = (t: number): number => t * t * (3 - 2 * t);

/** The circle as it stands `t` s into showing how `runes` are drawn: the ring you know, the line so far and the pen on its way to the next. Places are screen heights of the full-sized circle. */
export function demoCircle(runes: readonly RuneId[], known: readonly RuneId[], demo: SpellDemo | null, t: number, spin: number, time: number, dt: number): RuneLayout {
  const ring = runeRing(CONTENT, [...new Set([...known, ...runes])]);
  const at = (id: RuneId | undefined): P2 => {
    const s = ring.spots.find((q) => q.rune === id);
    return s ? { x: s.x, y: -s.y } : { x: 0, y: 0 };
  };
  const touches = demo?.touches ?? [];
  let n = 0;
  while (n < touches.length && (touches[n] as number) <= t) n++;
  const links = runes.slice(0, n);
  let pen: P2 | null = null;
  if (n < touches.length) {
    const [a, b] = [at(runes[n - 1]), at(runes[n])];
    const from = n ? (touches[n - 1] as number) : 0;
    const u = ease(Math.max(0, Math.min(1, (t - from) / Math.max(1e-3, (touches[n] as number) - from))));
    // The same rune twice: the pen leaves it for the middle and comes back.
    const back = n > 0 && runes[n - 1] === runes[n] ? 1 - 0.45 * Math.sin(Math.PI * u) : 1;
    pen = { x: (a.x + (b.x - a.x) * u) * back, y: (a.y + (b.y - a.y) * u) * back };
  }
  const since = (i: number): number => t - (touches[i] ?? 0);
  const pulse = n ? Math.max(0, 1 - since(n - 1) / S.ring.pulse) : 0;
  const { hues, core } = spellHues(links.length ? links : runes);
  return {
    runes: ring.spots.map((s) => {
      const join = links.lastIndexOf(s.rune);
      const def = CONTENT.runes[s.rune];
      return { x: s.x, y: -s.y, rune: s.rune, glyph: def?.glyph ?? '', name: def?.name ?? '', c: legible(runeColour(s.rune)), k: 1, linked: join >= 0, over: false, flash: join >= 0 ? Math.max(0, 1 - since(join) / S.ring.pulse) : 0 };
    }),
    line: links.map(at),
    pen,
    ring: { x: 0, y: 0, r: ring.radius, k: 1, spin },
    pulse,
    slam: 0,
    book: { x: 0, y: 0 },
    core: legible(core),
    edge: core,
    hues: runes.length ? hues : [INK],
    title: '',
    note: '',
    low: false,
    time,
    dt,
  };
}

export function placePages(v: SpellPagesView, show: RuneShow, e: Entity, book: P2, time: number, dt: number): PagesSeen {
  const sheet = e.actor?.sheet;
  const n = v.rows.length;
  const now = v.rows[v.shown] ?? [];
  const demo = now.length ? spellDemo(CONTENT, spellKey(now)) : null;
  const t = demo ? v.since % demo.loop : 0;
  const seen = demoCircle(now, v.known, demo, t, show.spin + v.since * (S.ring.spin + now.length * S.ring.perLink * 0.5), time, dt);
  const drift = (i: number): number => Math.sin(time * P.hover.rate + i * 1.7) * P.hover.by;
  const ready = spellKey(sheet?.prepared ?? []);
  const rows = v.rows.map((runes, i): PageRow => {
    const { need, ...made } = madeRow(runes);
    const picked = v.picked && i === v.over;
    const k = show.lifted(P.out.rows + i * P.out.step, picked ? 1 : 0.5 * (1 - i / Math.max(1, n)));
    const q = pageRow(i, n);
    // Each arcs up out of the spine and over to its line.
    const arc = Math.sin(Math.PI * Math.max(0, Math.min(1, k))) * 0.05;
    const x = book.x + (q.x - book.x) * k;
    const y = book.y + (q.y - book.y) * k - arc + drift(i) * k;
    return { ...made, x, y, k, low: need > (sheet?.mana ?? 0), lit: i === v.shown ? seen.line.length : runes.length, over: i === v.over, shown: i === v.shown, ready: spellKey(runes) === ready, picked };
  });
  const k = show.lifted(P.out.circle, 0.8);
  // Another spell put there: the circle draws in and springs open on it.
  const fresh = 1 - 0.16 * Math.exp(-v.since * 14);
  return {
    rows,
    circle: { x: book.x + (P.circle.x - book.x) * k, y: book.y + (P.circle.y - book.y) * k + drift(9) * k, k, scale: (P.circle.r / (seen.ring.r * S.ring.rim)) * Math.max(0, k) * fresh, seen, fade: demo ? Math.max(0, Math.min(1, (demo.loop - t) / 0.3)) : 1 },
    demo,
    t,
    held: e.actor?.weapon ?? null,
    empty: n ? '' : 'You have cast nothing yet',
    book,
  };
}
