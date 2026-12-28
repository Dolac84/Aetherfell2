// Rune stones as art pieces: each carved with its own letter, the one the runebook shows (content/runes.ts glyph)
import type { ArtDef, ArtId, ArtPart, Content } from '../types';

export type Stroke = readonly [x0: number, y0: number, x1: number, y1: number];
/** Every letter's cuts, in a box 0..1 across and up. */
const CUTS: Readonly<Record<string, readonly Stroke[]>> = {
  ᚲ: [[0.8, 1, 0.2, 0.5], [0.2, 0.5, 0.8, 0]],
  ᛚ: [[0.3, 0, 0.3, 1], [0.3, 1, 0.8, 0.65]],
  ᛁ: [[0.5, 0, 0.5, 1]],
  ᚹ: [[0.25, 0, 0.25, 1], [0.25, 1, 0.8, 0.77], [0.8, 0.77, 0.25, 0.5]],
  ᚷ: [[0.1, 0, 0.9, 1], [0.1, 1, 0.9, 0]],
  ᛋ: [[0.75, 1, 0.25, 0.68], [0.25, 0.68, 0.75, 0.34], [0.75, 0.34, 0.25, 0]],
  ᛒ: [[0.2, 0, 0.2, 1], [0.2, 1, 0.8, 0.76], [0.8, 0.76, 0.2, 0.5], [0.2, 0.5, 0.8, 0.25], [0.8, 0.25, 0.2, 0]],
  ᚦ: [[0.25, 0, 0.25, 1], [0.25, 0.8, 0.8, 0.5], [0.8, 0.5, 0.25, 0.2]],
  ᛖ: [[0.1, 0, 0.1, 1], [0.9, 0, 0.9, 1], [0.1, 1, 0.5, 0.65], [0.5, 0.65, 0.9, 1]],
  ᛏ: [[0.5, 0, 0.5, 1], [0.5, 1, 0.1, 0.65], [0.5, 1, 0.9, 0.65]],
  ᛂ: [[0.5, 0, 0.5, 1], [0.25, 0.5, 0.75, 0.5]],
  ᛉ: [[0.5, 0, 0.5, 1], [0.5, 0.45, 0.05, 1], [0.5, 0.45, 0.95, 1]],
  ᛝ: [[0.1, 1, 0.8, 0.3], [0.9, 1, 0.2, 0.3], [0.2, 0.7, 0.9, 0], [0.8, 0.7, 0.1, 0]],
  ᛟ: [[0.1, 0, 0.85, 0.65], [0.9, 0, 0.15, 0.65], [0.15, 0.65, 0.5, 1], [0.85, 0.65, 0.5, 1]],
  ᚨ: [[0.3, 0, 0.3, 1], [0.3, 1, 0.85, 0.72], [0.3, 0.68, 0.85, 0.4]],
  ᛃ: [[0.5, 1, 0.15, 0.7], [0.15, 0.7, 0.5, 0.4], [0.5, 0.6, 0.85, 0.3], [0.85, 0.3, 0.5, 0]],
  ᛗ: [[0.1, 0, 0.1, 1], [0.9, 0, 0.9, 1], [0.1, 1, 0.9, 0.5], [0.9, 1, 0.1, 0.5]],
  ᚺ: [[0.1, 0, 0.1, 1], [0.9, 0, 0.9, 1], [0.1, 0.68, 0.9, 0.32]],
  ᚾ: [[0.5, 0, 0.5, 1], [0.15, 0.68, 0.85, 0.32]],
  ᛞ: [[0.05, 0, 0.05, 1], [0.95, 0, 0.95, 1], [0.05, 1, 0.95, 0], [0.95, 1, 0.05, 0]],
  ᚱ: [[0.2, 0, 0.2, 1], [0.2, 1, 0.8, 0.76], [0.8, 0.76, 0.2, 0.5], [0.2, 0.5, 0.85, 0]],
  ᛜ: [[0.5, 1, 0.95, 0.5], [0.95, 0.5, 0.5, 0], [0.5, 0, 0.05, 0.5], [0.05, 0.5, 0.5, 1]],
  ᛈ: [[0.15, 0, 0.15, 1], [0.15, 1, 0.5, 0.7], [0.5, 0.7, 0.9, 1], [0.15, 0, 0.5, 0.3], [0.5, 0.3, 0.9, 0]],
  ᛇ: [[0.5, 0, 0.5, 1], [0.5, 1, 0.95, 0.7], [0.5, 0, 0.05, 0.3]],
  ᛦ: [[0.5, 0, 0.5, 1], [0.5, 0.55, 0.05, 0], [0.5, 0.55, 0.95, 0]],
};
/** A letter's cuts (none for a letter not carved here), for whatever draws runes. */
export const runeCuts = (glyph: string): readonly Stroke[] => CUTS[glyph] ?? [];
/** The letter's size on the stone (m either side of its middle), and half the width of a cut. */
const LETTER = { wide: 0.12, tall: 0.17, up: 0.32, cut: 0.02 } as const;

export const runeForm = (id: string): string => `rune.${id}`;

/** One stone per rune, `item.rune.<rune id>`. */
export function runeArt(runes: Content['runes'], stone: ArtDef): Record<ArtId, ArtDef> {
  const out: Record<ArtId, ArtDef> = {};
  for (const [id, r] of Object.entries(runes)) {
    const cuts = r && CUTS[r.glyph];
    if (!cuts) continue;
    const parts = cuts.map(([x0, y0, x1, y1]): ArtPart => {
      const [dx, dy] = [(x1 - x0) * 2 * LETTER.wide, (y1 - y0) * 2 * LETTER.tall];
      return {
        shape: 'box', at: [(x0 + x1 - 1) * LETTER.wide, LETTER.up + (y0 + y1 - 1) * LETTER.tall, 0.095], size: [LETTER.cut, Math.hypot(dx, dy) / 2 + LETTER.cut / 2, 0.02],
        tilt: (Math.atan2(dx, dy) * 180) / Math.PI, color: 'glow', surface: 'glow',
      };
    });
    out[`item.${runeForm(id)}`] = { ...stone, parts: [...stone.parts, ...parts] };
  }
  return out;
}
