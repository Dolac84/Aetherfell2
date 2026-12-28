// The runebook's pages of spells you cast lately: how many your evocation keeps, where they float over the open book, and the moves of the page's show
import type { Content, RuneId, Sheet } from '../types';
import { spellKey } from './spellcraft';

/** Places in screen heights from the middle of the view (x right, y down): the same for the hand that points (input) and the eye that sees (render). */
export const PAGES = {
  /** The list on the right page: its left edge, a row's width and height, and the most rows. */
  list: { x: 0.055, wide: 0.4, tall: 0.07 },
  /** The circle on the left page, its outer rim `r`; its runes `rune` of the size they would have shrunk to with it. */
  circle: { x: -0.24, y: -0.005, r: 0.232, rune: 1.25 },
  /** The finger: how far the mouse moves it (screen heights per radian of turn), where it starts and how far it may go; the book follows it by `lean` (m per screen height) and is nudged as it touches another row. */
  pen: { speed: 0.62, x: 0.03, y: 0.12, wide: 0.6, tall: 0.42, lean: 0.022, nudge: 0.07 },
  /** The book brought from where it is drawn in to under your eyes: its spring, and the pages' share of the light, dimmed for what glows over them. */
  swing: { stiff: 330, damp: 30, shade: 0.62 },
  /** Leaves turning over as it comes: how many, one every `step` s, each `turn` s on its way. */
  leaves: { n: 4, step: 0.045, turn: 0.2 },
  /** Out of the spine (s): the circle at `circle`, the rows from `rows`, one every `step`, each `fly` on its way. */
  out: { circle: 0.1, rows: 0.15, step: 0.03, fly: 0.3 },
  /** Home again as the book shuts: shares of the closing (content/runeShow.ts `shut.gather`) the first and last things take; the spell picked goes last. */
  home: { first: 0.6, last: 0.95 },
  /** The row under the finger rises toward you: how much larger, how far (screen heights) and how fast (1/s). */
  lift: { size: 0.07, by: 0.014, rate: 20 },
  /** Everything hangs in the air a little way off the page, drifting (screen heights, rad/s). */
  hover: { by: 0.0022, rate: 1.7 },
} as const;

/** How many of your latest spells the book shows at this level of evocation. */
export function pagesRoom(c: Content, evocation: number): number {
  const R = c.rules.recent;
  return Math.min(R.most, R.first + Math.floor((evocation - 1) * R.perLevel));
}

/** The spells on the right page, the latest first. */
export function recentSpells(c: Content, s: Sheet): readonly RuneId[][] {
  return (s.recent ?? []).slice(0, pagesRoom(c, s.skills.evocation.level));
}

/** A spell let go goes to the top of the list, wherever it stood. The book keeps as many as anyone may ever see, so a better evoker finds older ones again. */
export function rememberSpell(c: Content, s: Sheet, runes: readonly RuneId[]): void {
  const key = spellKey(runes);
  s.recent = [[...runes], ...(s.recent ?? []).filter((r) => spellKey(r) !== key)].slice(0, c.rules.recent.most);
}

/** The middle of row `i` of `n`. */
export const pageRow = (i: number, n: number): { x: number; y: number } => ({ x: PAGES.list.x + PAGES.list.wide / 2, y: (i - (n - 1) / 2) * PAGES.list.tall });

/** The row at this place, or null. */
export function pageRowUnder(x: number, y: number, n: number): number | null {
  const L = PAGES.list;
  if (x < L.x || x > L.x + L.wide) return null;
  const i = Math.floor(y / L.tall + n / 2);
  return i >= 0 && i < n ? i : null;
}
