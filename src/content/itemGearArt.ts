// Armour pictures as art pieces: the four kinds of armour, with the cuts, work and trims gear makes switch on
import type { ArtDef, ArtId, ArtPart, Vec3 } from '../types';

/**
 * Armour stands upright, its front (+side) to the viewer. The silhouette comes from the form (a
 * helm's visor, a cuirass's shoulder plates), the colour and texture of the shell from the material
 * (dress `surfaces`), so leather and iron share a shape. Features: plate (hard armour), rune, and the
 * make's cut and work (content/gear.ts `makes`): nasal, visor, crest, brim, hood, skirt, bands,
 * scales, quilt, studs, edged. Colour slots: shell, seam (the shell in shadow), trim, rune.
 * Worn on a body the same features show through content/itemWornArt.ts.
 */

const ARMOUR = { shell: ['@leather'], seam: ['#3a2a1c'], trim: ['@brass'], rune: ['@aether'], ribbon: ['#b8323a'] };
/** The dark of an opening: a visor slit, a neck hole. */
const SLIT = '#141210';

/** Features a make or the item switches on (none by chance). */
const MADE = Object.fromEntries(['plate', 'rune', 'hood', 'brim', 'bands', 'quilt', 'scales', 'studs', 'edged', 'nasal', 'visor', 'crest', 'skirt', 'ribbon'].map((f) => [f, 0]));

/** A bow of ribbon tied on (someone's own piece: content/tales.ts). */
const RIBBON: readonly ArtPart[] = ([[0.1, 0.52, 20], [0.17, 0.52, -20], [0.12, 0.44, 78], [0.155, 0.43, 100]] as const).map(([x, y, tilt]) => ({ shape: 'box', at: [x, y, 0.27], size: [0.034, 0.013, 0.008], tilt, color: 'ribbon', surface: 'cloth', feature: 'ribbon' }));

function armour(parts: ArtPart[], metres: number): ArtDef {
  return { metres, colors: ARMOUR, features: MADE, variants: 1, views: 1, parts: [...parts, ...RIBBON] };
}

const dot = (at: Vec3, r: number, color: string, feature: string): ArtPart => ({ shape: 'ball', at, size: [r, r, r * 0.6], color, surface: 'metal', feature });
const line = (at: Vec3, size: Vec3, color: string, feature: string, shape: 'box' | 'drum' = 'box'): ArtPart => ({ shape, at, size, color, surface: color === 'trim' ? 'metal' : 'cloth', ...(feature ? { feature } : {}) });
/** The same dot on both sides of the middle. */
const pair = (x: number, y: number, z: number, r: number, color: string, feature: string): ArtPart[] => [dot([-x, y, z], r, color, feature), dot([x, y, z], r, color, feature)];

export const ITEM_GEAR_ART: Record<ArtId, ArtDef> = {
  'item.headgear': armour([
    { shape: 'ball', at: [0, 0.38, -0.04], size: [0.34, 0.3, 0.32], color: 'shell', surface: 'cloth', feature: 'hood' },
    { shape: 'drum', at: [0, 0.14, 0], size: [0.32, 0.08, 0.3], color: 'shell', surface: 'cloth', feature: 'hood' },
    { shape: 'ball', at: [0, 0.5, 0], size: [0.3, 0.27, 0.3], color: 'shell', surface: 'cloth' },
    { shape: 'drum', at: [0, 0.32, 0], size: [0.29, 0.12, 0.29], color: 'shell', surface: 'cloth', feature: 'plate' },
    { shape: 'box', at: [0, 0.32, 0.28], size: [0.17, 0.07, 0.03], color: SLIT, surface: 'smooth', feature: 'plate' },
    { shape: 'ball', at: [0, 0.4, 0.27], size: [0.17, 0.14, 0.08], color: SLIT, surface: 'smooth', feature: 'hood' },
    line([0, 0.43, 0], [0.315, 0.035, 0.315], 'trim', 'plate', 'drum'),
    line([0, 0.3, 0], [0.32, 0.05, 0.32], 'trim', '!plate', 'drum'),
    line([0, 0.33, 0], [0.43, 0.022, 0.43], 'shell', 'brim', 'drum'),
    line([0, 0.58, 0], [0.29, 0.012, 0.29], 'seam', 'bands', 'drum'),
    line([0, 0.68, 0], [0.23, 0.012, 0.23], 'seam', 'bands', 'drum'),
    line([-0.1, 0.56, 0.28], [0.012, 0.16, 0.02], 'seam', 'quilt'),
    line([0.1, 0.56, 0.28], [0.012, 0.16, 0.02], 'seam', 'quilt'),
    ...pair(0.09, 0.62, 0.27, 0.025, 'seam', 'scales'),
    dot([0, 0.54, 0.3], 0.025, 'seam', 'scales'),
    ...pair(0.16, 0.43, 0.27, 0.02, 'trim', 'studs'),
    dot([0, 0.43, 0.32], 0.02, 'trim', 'studs'),
    line([0, 0.25, 0], [0.31, 0.02, 0.31], 'trim', 'edged', 'drum'),
    line([0, 0.32, 0.3], [0.032, 0.12, 0.02], 'trim', 'nasal'),
    line([0, 0.31, 0.29], [0.24, 0.12, 0.04], 'shell', 'visor'),
    line([0, 0.35, 0.33], [0.2, 0.018, 0.02], SLIT, 'visor'),
    ...pair(0.08, 0.26, 0.33, 0.014, SLIT, 'visor'),
    { shape: 'ball', at: [0, 0.82, -0.04], size: [0.05, 0.13, 0.24], color: 'trim', surface: 'cloth', feature: 'crest' },
    { shape: 'ball', at: [0, 0.6, 0.25], size: [0.04, 0.03, 0.02], color: 'rune', surface: 'glow', feature: 'rune' },
  ], 0.3),
  'item.torsowear': armour([
    { shape: 'box', at: [0, 0.06, 0], size: [0.2, 0.13, 0.1], color: 'shell', surface: 'cloth', feature: 'skirt' },
    line([0, -0.06, 0.01], [0.205, 0.02, 0.105], 'trim', 'skirt'),
    { shape: 'box', at: [0, 0.42, 0], size: [0.18, 0.26, 0.1], color: 'shell', surface: 'cloth' },
    { shape: 'box', at: [0, 0.6, 0], size: [0.22, 0.1, 0.1], color: 'shell', surface: 'cloth' },
    { shape: 'drum', at: [-0.3, 0.52, 0], size: [0.07, 0.19, 0.07], color: 'shell', surface: 'cloth', tilt: 32, feature: '!plate' },
    { shape: 'drum', at: [0.3, 0.52, 0], size: [0.07, 0.19, 0.07], color: 'shell', surface: 'cloth', tilt: -32, feature: '!plate' },
    { shape: 'ball', at: [-0.23, 0.64, 0], size: [0.12, 0.1, 0.12], color: 'shell', surface: 'cloth', feature: 'plate' },
    { shape: 'ball', at: [0.23, 0.64, 0], size: [0.12, 0.1, 0.12], color: 'shell', surface: 'cloth', feature: 'plate' },
    line([-0.23, 0.6, 0.1], [0.1, 0.012, 0.03], 'seam', 'plate'),
    line([0.23, 0.6, 0.1], [0.1, 0.012, 0.03], 'seam', 'plate'),
    { shape: 'ball', at: [0, 0.655, 0.09], size: [0.07, 0.035, 0.03], color: SLIT, surface: 'smooth' },
    line([0, 0.6, 0.1], [0.008, 0.05, 0.006], SLIT, '!plate'),
    line([0, 0.3, 0.1], [0.182, 0.008, 0.006], 'seam', 'bands'),
    line([0, 0.4, 0.1], [0.182, 0.008, 0.006], 'seam', 'bands'),
    line([0, 0.5, 0.1], [0.182, 0.008, 0.006], 'seam', 'bands'),
    ...pair(0.1, 0.5, 0.1, 0.024, 'seam', 'scales'),
    dot([0, 0.42, 0.1], 0.024, 'seam', 'scales'),
    ...pair(0.1, 0.34, 0.1, 0.024, 'seam', 'scales'),
    line([-0.06, 0.42, 0.1], [0.008, 0.22, 0.006], 'seam', 'quilt'),
    line([0.06, 0.42, 0.1], [0.008, 0.22, 0.006], 'seam', 'quilt'),
    line([0, 0.42, 0.1], [0.18, 0.008, 0.006], 'seam', 'quilt'),
    ...pair(0.12, 0.5, 0.1, 0.016, 'trim', 'studs'),
    ...pair(0.12, 0.3, 0.1, 0.016, 'trim', 'studs'),
    line([0, 0.7, 0.01], [0.225, 0.014, 0.105], 'trim', 'edged'),
    line([0, 0.18, 0.01], [0.185, 0.03, 0.105], 'trim', ''),
    line([0, 0.42, 0.1], [0.016, 0.2, 0.01], 'trim', 'plate'),
    { shape: 'ball', at: [0, 0.58, 0.1], size: [0.04, 0.03, 0.012], color: 'rune', surface: 'glow', feature: 'rune' },
  ], 0.7),
  'item.armwear': armour([
    { shape: 'drum', at: [-0.2, 0.52, 0], size: [0.085, 0.2, 0.085], color: 'shell', surface: 'cloth', tilt: 6 },
    { shape: 'drum', at: [0.2, 0.52, 0], size: [0.085, 0.2, 0.085], color: 'shell', surface: 'cloth', tilt: -6 },
    { shape: 'ball', at: [-0.215, 0.26, 0], size: [0.075, 0.075, 0.065], color: 'shell', surface: 'cloth' },
    { shape: 'ball', at: [0.215, 0.26, 0], size: [0.075, 0.075, 0.065], color: 'shell', surface: 'cloth' },
    { shape: 'drum', at: [-0.19, 0.71, 0], size: [0.1, 0.03, 0.1], color: 'trim', surface: 'metal', tilt: 6 },
    { shape: 'drum', at: [0.19, 0.71, 0], size: [0.1, 0.03, 0.1], color: 'trim', surface: 'metal', tilt: -6 },
    { shape: 'drum', at: [-0.205, 0.45, 0], size: [0.092, 0.022, 0.092], color: 'trim', surface: 'cloth', tilt: 6, feature: '!plate' },
    { shape: 'drum', at: [0.205, 0.45, 0], size: [0.092, 0.022, 0.092], color: 'trim', surface: 'cloth', tilt: -6, feature: '!plate' },
    { shape: 'ball', at: [-0.2, 0.52, 0.085], size: [0.03, 0.12, 0.02], color: 'trim', surface: 'metal', feature: 'plate' },
    { shape: 'ball', at: [0.2, 0.52, 0.085], size: [0.03, 0.12, 0.02], color: 'trim', surface: 'metal', feature: 'plate' },
    ...pair(0.2, 0.4, 0.086, 0.02, 'seam', 'bands').map((p) => ({ ...p, shape: 'box' as const, size: [0.085, 0.008, 0.01] as Vec3 })),
    ...pair(0.2, 0.6, 0.086, 0.02, 'seam', 'bands').map((p) => ({ ...p, shape: 'box' as const, size: [0.085, 0.008, 0.01] as Vec3 })),
    ...pair(0.18, 0.4, 0.085, 0.02, 'seam', 'scales'),
    ...pair(0.22, 0.55, 0.085, 0.02, 'seam', 'scales'),
    ...pair(0.2, 0.35, 0.086, 0.02, 'seam', 'quilt').map((p) => ({ ...p, shape: 'box' as const, size: [0.085, 0.007, 0.01] as Vec3 })),
    ...pair(0.2, 0.6, 0.088, 0.016, 'trim', 'studs'),
    ...pair(0.2, 0.42, 0.088, 0.016, 'trim', 'studs'),
    { shape: 'drum', at: [-0.215, 0.33, 0], size: [0.08, 0.022, 0.08], color: 'trim', surface: 'metal', feature: 'edged' },
    { shape: 'drum', at: [0.215, 0.33, 0], size: [0.08, 0.022, 0.08], color: 'trim', surface: 'metal', feature: 'edged' },
    { shape: 'ball', at: [0.2, 0.6, 0.09], size: [0.025, 0.025, 0.012], color: 'rune', surface: 'glow', feature: 'rune' },
  ], 0.4),
  'item.legwear': armour([
    { shape: 'box', at: [0, 0.83, 0], size: [0.22, 0.07, 0.095], color: 'shell', surface: 'cloth' },
    { shape: 'box', at: [-0.12, 0.45, 0], size: [0.095, 0.36, 0.085], color: 'shell', surface: 'cloth', tilt: 6 },
    { shape: 'box', at: [0.12, 0.45, 0], size: [0.095, 0.36, 0.085], color: 'shell', surface: 'cloth', tilt: -6 },
    line([0, 0.89, 0.01], [0.225, 0.022, 0.1], 'trim', ''),
    line([-0.15, 0.12, 0.01], [0.1, 0.035, 0.09], 'trim', ''),
    line([0.15, 0.12, 0.01], [0.1, 0.035, 0.09], 'trim', ''),
    { shape: 'ball', at: [-0.13, 0.45, 0.08], size: [0.065, 0.055, 0.03], color: 'trim', surface: 'metal', feature: 'plate' },
    { shape: 'ball', at: [0.13, 0.45, 0.08], size: [0.065, 0.055, 0.03], color: 'trim', surface: 'metal', feature: 'plate' },
    line([-0.12, 0.3, 0.086], [0.09, 0.008, 0.006], 'seam', 'bands'),
    line([0.12, 0.3, 0.086], [0.09, 0.008, 0.006], 'seam', 'bands'),
    line([-0.12, 0.62, 0.086], [0.09, 0.008, 0.006], 'seam', 'bands'),
    line([0.12, 0.62, 0.086], [0.09, 0.008, 0.006], 'seam', 'bands'),
    ...pair(0.12, 0.65, 0.086, 0.02, 'seam', 'scales'),
    ...pair(0.13, 0.28, 0.086, 0.02, 'seam', 'scales'),
    line([-0.12, 0.45, 0.086], [0.008, 0.3, 0.006], 'seam', 'quilt'),
    line([0.12, 0.45, 0.086], [0.008, 0.3, 0.006], 'seam', 'quilt'),
    ...pair(0.12, 0.7, 0.088, 0.016, 'trim', 'studs'),
    ...pair(0.12, 0.25, 0.088, 0.016, 'trim', 'studs'),
    line([-0.17, 0.45, 0.01], [0.014, 0.34, 0.09], 'trim', 'edged'),
    line([0.17, 0.45, 0.01], [0.014, 0.34, 0.09], 'trim', 'edged'),
    { shape: 'ball', at: [-0.12, 0.65, 0.085], size: [0.025, 0.025, 0.012], color: 'rune', surface: 'glow', feature: 'rune' },
  ], 0.95),
};
