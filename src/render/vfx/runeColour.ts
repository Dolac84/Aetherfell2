// The colours runes glow in, and what keeps them readable against any sky
import type { RuneId } from '../../types';
import { CONTENT } from '../../content';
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
