// The colours runes glow in, and what keeps them readable against any sky
import type { RuneId } from '../../types';
import { CONTENT, composeSpell } from '../../content';
import { RUNE_SHOW } from '../../content/runeShow';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}
/** Runes with no colour of their own (forms, augments) glow in the runebook's own ink. */
export const INK: Rgb = { r: 159, g: 232, b: 220 };
export const WARN: Rgb = { r: 255, g: 110, b: 80 };

export const runeColour = (id: RuneId): Rgb => CONTENT.runes[id]?.essence?.color ?? INK;

/** How light a colour looks, 0..1. */
export const lightness = (c: Rgb): number => {
  const lin = (v: number): number => (v / 255) ** 2.2;
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
};

/** The colour lifted toward white until it reads on the dark behind each rune. */
export function legible(c: Rgb): Rgb {
  const want = RUNE_SHOW.sheet.light;
  let out = c;
  for (let k = 0; k < 1 && lightness(out) < want; k += 0.05) out = { r: c.r + (255 - c.r) * k, g: c.g + (255 - c.g) * k, b: c.b + (255 - c.b) * k };
  return out;
}

/** The colour at its brightest. */
function vivid(c: Rgb): Rgb {
  const k = 255 / Math.max(1, c.r, c.g, c.b);
  return { r: c.r * k, g: c.g * k, b: c.b * k };
}

/** The most colours one circle runs through. */
export const HUES = 4;
/**
 * The colours of the runes linked: each element's own, in the order laid, for a circle to run through, and all of them
 * blended for its letters and line. Elements that turn into another together (life in earth: rot) take that one's colour.
 */
export function spellHues(links: readonly RuneId[]): { hues: Rgb[]; core: Rgb } {
  const own = links.flatMap((id) => CONTENT.runes[id]?.essence?.color ?? []);
  if (!own.length) return { hues: [INK], core: INK };
  const sum = own.reduce((a, c) => ({ r: a.r + c.r, g: a.g + c.g, b: a.b + c.b }), { r: 0, g: 0, b: 0 });
  const blend = { r: sum.r / own.length, g: sum.g / own.length, b: sum.b / own.length };
  const made = composeSpell(CONTENT, links);
  const to = made.ok ? made.spell.color : blend;
  const turned = Math.hypot(to.r - blend.r, to.g - blend.g, to.b - blend.b) > 3;
  return { hues: turned ? [vivid(to)] : own.slice(0, HUES).map(vivid), core: vivid(to) };
}
