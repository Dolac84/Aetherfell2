// Raw and worked stuff as art pieces: log, planks, rock, ore, sack, clay slab, peat, sheaf, roll, bolt of cloth, bricks
import type { ArtDef, ArtId, ArtPart } from '../types';

/**
 * Shapes for gathered and made materials, read like itemGoodsArt.ts: `fill` is the item's tint (or
 * look.fill), `shell` its look.shell (else stone), `seam`/`trim` darker and lighter shades of it.
 * The side axis (+) faces the viewer; a drum tilted 90 lies along the picture.
 */
const RAW = { fill: ['@clay'], shell: ['@stone'], seam: ['#3a2a1c'], trim: ['#c8a878'], rag: ['#b8a47a', '#a89468'], cord: ['#6a5034'], glow: ['@aether'], moss: ['#4a6a2a', '#5a7a32'] };

function raw(parts: ArtPart[], tilt = 0, metres = 0.4): ArtDef {
  return { metres, colors: RAW, features: { glow: 0 }, tilt, variants: 1, views: 1, parts };
}

const P = (shape: ArtPart['shape'], color: string, at: [number, number, number], size: [number, number, number], o: Partial<ArtPart> = {}): ArtPart => ({ shape, color, at, size, ...o });

/** Chunky angular stone: boxes turned every way, so it never reads as a ball. */
function rock(color: string, k = 1): ArtPart[] {
  return [
    P('box', color, [0, 0.3, 0], [0.2 * k, 0.15 * k, 0.15 * k], { surface: 'stone', tilt: 18, roll: 12 }),
    P('box', color, [0.1 * k, 0.36, 0.04], [0.13 * k, 0.12 * k, 0.12 * k], { surface: 'stone', tilt: -34, yaw: 30, shade: 0.12 }),
    P('box', color, [-0.12 * k, 0.24, 0.03], [0.11 * k, 0.09 * k, 0.11 * k], { surface: 'stone', tilt: 50, roll: -20, shade: -0.12 }),
  ];
}

export const ITEM_RAW_ART: Record<ArtId, ArtDef> = {
  'item.log': raw([
    P('drum', 'fill', [0, 0.3, 0], [0.13, 0.42, 0.13], { surface: 'bark', tilt: 90 }),
    P('ball', 'trim', [0.42, 0.3, 0.02], [0.02, 0.12, 0.12], { surface: 'wood' }),
    P('ball', 'seam', [0.435, 0.3, 0.03], [0.01, 0.05, 0.05]),
    P('cone', 'fill', [-0.08, 0.4, 0.06], [0.035, 0.1, 0.035], { surface: 'bark', tilt: -30 }),
  ], 0, 0.9),
  'item.planks': raw([
    P('box', 'fill', [0, 0.18, 0], [0.4, 0.035, 0.1], { surface: 'wood', tilt: -6 }),
    P('box', 'fill', [0.04, 0.27, 0.01], [0.38, 0.035, 0.1], { surface: 'wood', tilt: -6, shade: 0.1 }),
    P('box', 'fill', [-0.03, 0.36, 0.02], [0.39, 0.035, 0.1], { surface: 'wood', tilt: -6, shade: -0.06 }),
    P('box', 'cord', [0.22, 0.27, 0.12], [0.02, 0.15, 0.01], { tilt: -6 }),
    P('box', 'cord', [-0.22, 0.27, 0.12], [0.02, 0.15, 0.01], { tilt: -6 }),
  ], 0, 0.9),
  'item.rock': raw(rock('fill'), 0, 0.3),
  'item.ore': raw([
    ...rock('shell'),
    P('ball', 'fill', [0.04, 0.37, 0.17], [0.07, 0.06, 0.04], { surface: 'metal' }),
    P('ball', 'fill', [-0.1, 0.22, 0.15], [0.055, 0.05, 0.04], { surface: 'metal' }),
    P('ball', 'fill', [0.14, 0.24, 0.15], [0.05, 0.055, 0.04], { surface: 'metal' }),
    P('box', 'fill', [-0.08, 0.36, 0.16], [0.07, 0.018, 0.02], { surface: 'metal', tilt: 65 }),
    P('cone', 'glow', [0.02, 0.4, 0.08], [0.05, 0.16, 0.05], { surface: 'glow', tilt: -15, feature: 'glow' }),
    P('cone', 'glow', [-0.1, 0.36, 0.06], [0.035, 0.11, 0.035], { surface: 'glow', tilt: 30, feature: 'glow' }),
  ], 0, 0.3),
  'item.sack': raw([
    P('ball', 'rag', [0, 0.26, 0], [0.22, 0.22, 0.18], { surface: 'cloth' }),
    P('drum', 'cord', [0, 0.47, 0], [0.09, 0.02, 0.08]),
    P('cone', 'rag', [0, 0.5, 0], [0.12, 0.08, 0.1], { surface: 'cloth', tilt: 180 }),
    P('ball', 'fill', [0, 0.56, 0.01], [0.1, 0.05, 0.08], { surface: 'stone' }),
  ], 0, 0.45),
  'item.slab': raw([
    P('box', 'fill', [0, 0.22, 0], [0.24, 0.13, 0.16], { surface: 'smooth', tilt: 4 }),
    P('box', 'fill', [0.02, 0.36, 0], [0.22, 0.02, 0.15], { surface: 'smooth', tilt: 4, shade: 0.15 }),
    P('ball', 'seam', [-0.08, 0.24, 0.155], [0.05, 0.05, 0.015], { surface: 'smooth' }),
    P('ball', 'seam', [0.08, 0.2, 0.155], [0.04, 0.04, 0.015], { surface: 'smooth' }),
  ], 0, 0.35),
  'item.turf': raw([
    P('box', 'fill', [0, 0.16, 0], [0.24, 0.1, 0.12], { surface: 'stone', tilt: 3 }),
    P('box', 'fill', [0.05, 0.36, 0], [0.22, 0.1, 0.12], { surface: 'stone', tilt: -5, shade: 0.12 }),
    P('box', 'moss', [0.05, 0.47, 0], [0.22, 0.02, 0.12], { surface: 'leaves', tilt: -5 }),
    P('box', 'seam', [-0.1, 0.16, 0.125], [0.1, 0.008, 0.01], { tilt: 8 }),
  ], 0, 0.35),
  'item.sheaf': raw([
    ...[-24, -15, -7, 0, 7, 15, 24].map((t, i): ArtPart => P('drum', 'fill', [Math.sin((t * Math.PI) / 180) * 0.25, 0.45, (i % 2) * 0.02], [0.012, 0.32, 0.012], { surface: 'thatch', tilt: t, shade: (i % 3) * 0.08 - 0.08 })),
    P('drum', 'cord', [0, 0.42, 0.01], [0.05, 0.03, 0.04]),
  ], 0, 0.6),
  'item.roll': raw([
    P('box', 'fill', [0.02, 0.2, 0.06], [0.24, 0.14, 0.01], { surface: 'leather', tilt: -4, shade: -0.1 }),
    P('drum', 'fill', [0, 0.38, 0], [0.1, 0.28, 0.1], { surface: 'leather', tilt: 90, shade: 0.08 }),
    P('drum', 'cord', [-0.15, 0.38, 0], [0.105, 0.02, 0.105], { tilt: 90 }),
    P('drum', 'cord', [0.15, 0.38, 0], [0.105, 0.02, 0.105], { tilt: 90 }),
    ...[-0.18, -0.06, 0.06, 0.18].map((x): ArtPart => P('box', 'seam', [x, 0.08, 0.075], [0.015, 0.008, 0.005])),
  ], 0, 0.55),
  'item.bolt': raw([
    P('box', 'fill', [0, 0.15, 0], [0.26, 0.055, 0.14], { surface: 'cloth', shade: -0.12 }),
    P('box', 'fill', [0.05, 0.27, 0.01], [0.26, 0.055, 0.14], { surface: 'cloth', shade: 0.08 }),
    P('box', 'fill', [-0.03, 0.39, 0.02], [0.26, 0.055, 0.14], { surface: 'cloth', shade: -0.02 }),
    P('box', 'seam', [0.05, 0.21, 0.15], [0.26, 0.006, 0.005]),
    P('box', 'seam', [-0.03, 0.33, 0.165], [0.26, 0.006, 0.005]),
    P('box', 'cord', [0.1, 0.27, 0.16], [0.025, 0.2, 0.01]),
  ], 0, 0.5),
  'item.brick': raw([
    P('box', 'fill', [0, 0.14, 0], [0.24, 0.08, 0.11], { surface: 'stone' }),
    P('box', 'fill', [0.06, 0.32, 0.01], [0.24, 0.08, 0.11], { surface: 'stone', shade: 0.1 }),
    P('box', 'trim', [0.03, 0.23, 0.02], [0.25, 0.012, 0.11], { shade: -0.1 }),
    P('box', 'seam', [0.06, 0.4, 0.05], [0.12, 0.004, 0.04]),
  ], 0, 0.3),
};
