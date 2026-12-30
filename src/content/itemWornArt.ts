// What worn armour adds over each body part it covers: belts, cuffs, plates, bands, studs, visors, laid on the shell by its own size
import type { ArtDef, ArtId, ArtPart, Vec3 } from '../types';

/**
 * Recipes 'worn.<armour piece>': parts in the shell's own units ([-1, 1] across each of its axes,
 * [forward, up, side], the front of the body at forward +1), fitted onto every shell the piece puts
 * over a body part (render/entities/gearArt.ts). Shown when the worn item has the part's feature
 * (its make, plate, rune: content/itemGearArt.ts), so what the bag shows is what a body wears.
 * Colour slots are the item's own: shell, seam, trim, rune.
 */

const WORN = { shell: ['@leather'], seam: ['#3a2a1c'], trim: ['@brass'], rune: ['@aether'], ribbon: ['#b8323a'] };
const SLIT = '#141210';

/** Features a make or the item switches on (none by chance). */
const MADE = Object.fromEntries(['plate', 'rune', 'hood', 'brim', 'bands', 'quilt', 'scales', 'studs', 'edged', 'nasal', 'visor', 'crest', 'skirt', 'ribbon'].map((f) => [f, 0]));

function worn(parts: ArtPart[]): ArtDef {
  return { colors: WORN, features: MADE, variants: 1, views: 1, parts: [...parts, p('box', [1.06, 0.12, 0.42], [0.1, 0.09, 0.22], 'ribbon', 'ribbon'), p('box', [1.08, -0.12, 0.36], [0.07, 0.2, 0.08], 'ribbon', 'ribbon')] };
}

const p = (shape: 'box' | 'ball' | 'drum', at: Vec3, size: Vec3, color: string, feature?: string): ArtPart => ({ shape, at, size, color, surface: color === 'trim' ? 'metal' : 'cloth', ...(feature ? { feature } : {}) });
const band = (y: number, r: number, h: number, color: string, feature?: string): ArtPart => p('drum', [0, y, 0], [r, h, r], color, feature);
/** Dots across the front at these heights and sides. */
const front = (ys: readonly number[], zs: readonly number[], r: Vec3, color: string, feature: string): ArtPart[] => ys.flatMap((y) => zs.map((z) => p('ball', [1.02, y, z], r, color, feature)));

const LIMB: ArtPart[] = [
  band(-0.88, 1.1, 0.12, 'trim'),
  band(0.88, 1.1, 0.1, 'trim', 'edged'),
  p('ball', [0.98, 0, 0], [0.3, 0.75, 0.4], 'trim', 'plate'),
  band(-0.3, 1.05, 0.05, 'seam', 'bands'),
  band(0.25, 1.05, 0.05, 'seam', 'bands'),
  ...front([0.45, -0.05], [-0.35, 0.35], [0.15, 0.15, 0.25], 'seam', 'scales'),
  band(-0.33, 1.04, 0.04, 'seam', 'quilt'),
  band(0.33, 1.04, 0.04, 'seam', 'quilt'),
  ...front([0.45, -0.45], [0], [0.16, 0.13, 0.25], 'trim', 'studs'),
  p('ball', [1.02, 0.3, 0], [0.1, 0.12, 0.2], 'rune', 'rune'),
];

export const ITEM_WORN_ART: Record<ArtId, ArtDef> = {
  'worn.headgear': worn([
    p('ball', [-0.5, -0.85, 0], [0.82, 1.2, 1.06], 'shell', 'hood'),
    band(-0.35, 1.03, 0.13, 'trim', 'plate'),
    p('ball', [-0.55, -0.75, 0], [0.55, 0.74, 0.98], 'shell', 'plate'),
    band(-0.45, 1.0, 0.13, 'trim', '!plate'),
    band(-0.35, 1.38, 0.07, 'shell', 'brim'),
    band(0.2, 0.98, 0.05, 'seam', 'bands'),
    band(0.55, 0.84, 0.05, 'seam', 'bands'),
    band(0.15, 1.02, 0.04, 'seam', 'quilt'),
    band(-0.55, 1.06, 0.06, 'trim', 'edged'),
    p('ball', [0.98, -0.15, 0.5], [0.12, 0.12, 0.12], 'trim', 'studs'),
    p('ball', [0.98, -0.15, -0.5], [0.12, 0.12, 0.12], 'trim', 'studs'),
    p('box', [1.0, -0.75, 0], [0.12, 0.5, 0.12], 'trim', 'nasal'),
    p('box', [0.95, -0.85, 0], [0.18, 0.44, 0.82], 'shell', 'visor'),
    p('box', [1.1, -0.7, 0], [0.06, 0.09, 0.66], SLIT, 'visor'),
    p('box', [0, 1.05, 0], [0.85, 0.28, 0.12], 'trim', 'crest'),
    p('ball', [1.0, 0.3, 0], [0.1, 0.12, 0.2], 'rune', 'rune'),
  ]),
  'worn.torsowear': worn([
    p('box', [0, -1.35, 0], [1.08, 0.42, 1.08], 'shell', 'skirt'),
    p('box', [0, -1.75, 0], [1.1, 0.06, 1.1], 'trim', 'skirt'),
    p('box', [0, -0.9, 0], [1.06, 0.1, 1.06], 'trim'),
    p('ball', [1.0, 0.86, 0], [0.1, 0.13, 0.2], 'seam', '!plate'),
    p('box', [1.02, 0, 0], [0.06, 0.8, 0.08], 'trim', 'plate'),
    p('ball', [0, 0.72, 1.0], [0.8, 0.36, 0.42], 'shell', 'plate'),
    p('ball', [0, 0.72, -1.0], [0.8, 0.36, 0.42], 'shell', 'plate'),
    ...[-0.5, -0.1, 0.3].map((y) => p('box', [0, y, 0], [1.03, 0.05, 1.03], 'seam', 'bands')),
    ...front([0.4, -0.4], [-0.5, 0.5], [0.05, 0.1, 0.16], 'seam', 'scales'),
    ...front([0], [0], [0.05, 0.1, 0.16], 'seam', 'scales'),
    p('box', [1.02, 0, 0.45], [0.05, 0.85, 0.05], 'seam', 'quilt'),
    p('box', [1.02, 0, -0.45], [0.05, 0.85, 0.05], 'seam', 'quilt'),
    p('box', [1.02, 0.15, 0], [0.05, 0.05, 0.95], 'seam', 'quilt'),
    ...front([0.5, 0, -0.5], [-0.6, 0.6], [0.07, 0.08, 0.1], 'trim', 'studs'),
    p('box', [0, 0.93, 0], [1.05, 0.07, 1.05], 'trim', 'edged'),
    p('ball', [1.03, 0.4, 0], [0.06, 0.1, 0.12], 'rune', 'rune'),
  ]),
  'worn.armwear': worn(LIMB),
  'worn.legwear': worn(LIMB.map((q) => (q.feature === 'plate' ? { ...q, shape: 'ball', at: [1.0, 0.85, 0], size: [0.45, 0.25, 0.65] } : q))),
};
