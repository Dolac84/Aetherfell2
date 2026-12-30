// Everyday item pictures as art pieces: vessels, torch, coin, key, book, meat, pelt, shard, rune stone, bundle, ingot, lump
import type { ArtDef, ArtId, ArtPart } from '../types';

/**
 * The base shapes of items that are not gear, built by the one sprite assembler. An item names its
 * shape in `look.form` (or gets one from what it is, render/entities/itemLook.ts); vessels pick a
 * body ('item.vessel.round'…). Colours come from the item: fill (its tint or liquid), shell, glow
 * and the materials of its kind (glass, cork, clay, wood). Features: sparkle (motes in a liquid),
 * low (a vessel less than about half full), glow (a lit mark), lit (a burning head's fire, left off
 * the first-person picture, where the fire is drawn live). The side axis (+) faces the viewer.
 */

const GOODS = { fill: ['@clay'], shell: ['@stone'], glass: ['#c8dce8'], cork: ['@plank'], clay: ['@clay'], wood: ['@haft'], rag: ['@rag'], glow: ['@aether'], flame: ['@ember'], bone: ['#e6dcc8'], strap: ['#3a2818'], twine: ['#8a6a44'], cord: ['#5a4430'], iron: ['@iron'], pitch: ['#3e3224'], char: ['#1e140c'] };

function goods(parts: ArtPart[], tilt = 0, metres = 0.3): ArtDef {
  return { metres, colors: GOODS, features: { sparkle: 0, low: 0, glow: 0, lit: 1, seared: 0 }, tilt, variants: 1, views: 1, parts };
}

/** Liquid seen through the front of the glass: full, or only the lower part when `low`. */
function liquid(shape: 'ball' | 'drum', y: number, r: number, h: number): ArtPart[] {
  return [
    { shape, at: [0, y, 0.01], size: [r * 0.97, h * 0.96, r * 1.04], color: 'fill', surface: 'smooth', feature: '!low' },
    { shape, at: [0, y - h * 0.45, 0.01], size: [r * 0.97, h * 0.5, r * 1.04], color: 'fill', surface: 'smooth', feature: 'low' },
    { shape: 'ball', at: [-r * 0.3, y - h * 0.2, r], size: [0.018, 0.018, 0.02], color: 'glow', surface: 'glow', feature: 'sparkle' },
    { shape: 'ball', at: [r * 0.25, y - h * 0.45, r], size: [0.014, 0.014, 0.02], color: 'glow', surface: 'glow', feature: 'sparkle' },
  ];
}

/** Neck and stopper of a glass vessel. */
function neck(y: number, r: number, h: number): ArtPart[] {
  return [
    { shape: 'drum', at: [0, y + h, 0], size: [r, h, r], color: 'glass', surface: 'glass' },
    { shape: 'drum', at: [0, y + h * 2 + 0.03, 0], size: [r * 1.1, 0.035, r * 1.1], color: 'cork', surface: 'wood' },
  ];
}

/** A coopered bucket by its bail: staves flaring to the rim, two iron hoops, and what shows at its mouth. */
function bucket(mouth: string): ArtPart[] {
  return [
    { shape: 'drum', at: [0, 0.13, 0], size: [0.15, 0.12, 0.15], color: 'wood', surface: 'wood' },
    { shape: 'drum', at: [0, 0.28, 0], size: [0.17, 0.08, 0.17], color: 'wood', surface: 'wood' },
    { shape: 'drum', at: [0, 0.07, 0], size: [0.156, 0.018, 0.156], color: 'iron', surface: 'metal' },
    { shape: 'drum', at: [0, 0.29, 0], size: [0.176, 0.018, 0.176], color: 'iron', surface: 'metal' },
    { shape: 'ball', at: [0, 0.36, 0], size: [0.165, 0.032, 0.1], color: mouth, surface: 'smooth' },
    { shape: 'box', at: [-0.1, 0.46, 0], size: [0.011, 0.125, 0.011], color: 'iron', surface: 'metal', tilt: 32 },
    { shape: 'box', at: [0.1, 0.46, 0], size: [0.011, 0.125, 0.011], color: 'iron', surface: 'metal', tilt: -32 },
    { shape: 'drum', at: [0, 0.57, 0], size: [0.022, 0.05, 0.022], color: 'wood', surface: 'wood', tilt: 90 },
  ];
}

export const ITEM_GOODS_ART: Record<ArtId, ArtDef> = {
  'item.bucket': goods(bucket('#2a2018'), 45, 0.5),
  'item.waterBucket': goods(bucket('#7ea8d8'), 45, 0.5),
  'item.vessel.round': goods([{ shape: 'ball', at: [0, 0.3, 0], size: [0.24, 0.24, 0.24], color: 'glass' }, ...liquid('ball', 0.3, 0.24, 0.24), ...neck(0.52, 0.06, 0.07)], 0, 0.2),
  'item.vessel.tall': goods([{ shape: 'drum', at: [0, 0.3, 0], size: [0.13, 0.27, 0.13], color: 'glass' }, ...liquid('drum', 0.3, 0.13, 0.27), ...neck(0.55, 0.05, 0.09)], 0, 0.24),
  'item.vessel.vial': goods([{ shape: 'drum', at: [0, 0.36, 0], size: [0.07, 0.26, 0.07], color: 'glass' }, ...liquid('drum', 0.36, 0.07, 0.26), ...neck(0.6, 0.04, 0.04)], 0, 0.14),
  // Made to be thrown: fat thin glass in a cord net, a rag for a stopper.
  'item.vessel.flung': goods([
    { shape: 'ball', at: [0, 0.27, 0], size: [0.27, 0.22, 0.27], color: 'glass' }, ...liquid('ball', 0.27, 0.27, 0.22),
    { shape: 'box', at: [0, 0.27, 0.27], size: [0.012, 0.21, 0.02], color: 'cord', tilt: 34 },
    { shape: 'box', at: [0, 0.27, 0.27], size: [0.012, 0.21, 0.02], color: 'cord', tilt: -34 },
    { shape: 'drum', at: [0, 0.27, 0], size: [0.278, 0.014, 0.278], color: 'cord' },
    { shape: 'drum', at: [0, 0.5, 0], size: [0.075, 0.045, 0.075], color: 'glass' },
    { shape: 'cone', at: [0.02, 0.54, 0], size: [0.07, 0.17, 0.05], color: 'rag', surface: 'cloth', tilt: 18 },
    { shape: 'cone', at: [-0.03, 0.54, 0], size: [0.05, 0.12, 0.05], color: 'rag', surface: 'cloth', tilt: -26, shade: 0.12 },
  ], 0, 0.22),
  'item.vessel.jug': goods([
    { shape: 'ball', at: [0, 0.3, 0], size: [0.24, 0.26, 0.24], color: 'clay' },
    { shape: 'drum', at: [0, 0.62, 0], size: [0.1, 0.1, 0.1], color: 'clay' },
    { shape: 'drum', at: [0, 0.725, 0], size: [0.085, 0.01, 0.085], color: 'fill' },
    { shape: 'box', at: [0.25, 0.45, 0], size: [0.03, 0.14, 0.025], color: 'clay', tilt: -20 },
  ], 0, 0.3),
  'item.vessel.pot': goods([
    { shape: 'ball', at: [0, 0.3, 0], size: [0.28, 0.25, 0.28], color: 'clay' },
    { shape: 'drum', at: [0, 0.58, 0], size: [0.13, 0.07, 0.13], color: 'clay' },
    { shape: 'drum', at: [0, 0.66, 0], size: [0.16, 0.025, 0.16], color: 'clay' },
    { shape: 'drum', at: [0, 0.69, 0], size: [0.12, 0.01, 0.12], color: 'fill' },
  ], 0, 0.32),
  'item.torch': {
    ...goods(
      [
        // A tapered ash shaft, a knob at its foot and a leather wrap where the hand goes.
        { shape: 'drum', at: [0, 0.2, 0], size: [0.026, 0.17, 0.026], color: 'wood', surface: 'wood' },
        { shape: 'drum', at: [0, 0.45, 0], size: [0.031, 0.1, 0.031], color: 'wood', surface: 'wood' },
        { shape: 'ball', at: [0, 0.03, 0], size: [0.038, 0.03, 0.038], color: 'wood', surface: 'wood' },
        { shape: 'drum', at: [0, 0.22, 0], size: [0.034, 0.1, 0.034], color: 'strap', surface: 'leather' },
        { shape: 'drum', at: [0, 0.135, 0], size: [0.037, 0.01, 0.037], color: 'twine', tilt: 10 },
        { shape: 'drum', at: [0, 0.31, 0], size: [0.037, 0.01, 0.037], color: 'twine', tilt: -10 },
        // An iron cup holding the head, and its rim.
        { shape: 'cone', at: [0, 0.54, 0], size: [0.05, 0.07, 0.05], color: 'iron', surface: 'metal', tilt: 180 },
        { shape: 'drum', at: [0, 0.555, 0], size: [0.054, 0.012, 0.054], color: 'iron', surface: 'metal' },
        // The head: rag wound in a fat bundle, tied with cord, soaked dark with pitch at the top.
        { shape: 'drum', at: [0, 0.6, 0], size: [0.058, 0.04, 0.058], color: 'rag', surface: 'cloth', yaw: 20 },
        { shape: 'drum', at: [0.004, 0.655, 0], size: [0.066, 0.035, 0.066], color: 'rag', surface: 'cloth', tilt: 7 },
        { shape: 'drum', at: [-0.003, 0.705, 0], size: [0.062, 0.035, 0.062], color: 'pitch', surface: 'cloth', tilt: -5 },
        { shape: 'drum', at: [0, 0.628, 0], size: [0.07, 0.007, 0.07], color: 'cord', tilt: 9 },
        { shape: 'drum', at: [0, 0.683, 0], size: [0.07, 0.007, 0.07], color: 'cord', tilt: -9 },
        { shape: 'ball', at: [0, 0.74, 0], size: [0.06, 0.035, 0.06], color: 'char', surface: 'stone' },
        // Coals glowing in the wrap.
        { shape: 'ball', at: [0.02, 0.705, 0.06], size: [0.012, 0.01, 0.01], color: 'flame', surface: 'glow', feature: 'lit' },
        { shape: 'ball', at: [-0.03, 0.735, 0.05], size: [0.014, 0.01, 0.012], color: 'flame', surface: 'glow', feature: 'lit' },
        { shape: 'ball', at: [0.035, 0.66, 0.06], size: [0.009, 0.008, 0.008], color: 'flame', surface: 'glow', feature: 'lit' },
        // Its fire, in tongues: a wide orange body, a yellow heart and a white root, licks to the sides.
        { shape: 'cone', at: [0, 0.73, 0], size: [0.078, 0.36, 0.072], color: 'flame', surface: 'glow', feature: 'lit' },
        { shape: 'cone', at: [-0.035, 0.75, 0.01], size: [0.034, 0.2, 0.03], color: 'flame', surface: 'glow', tilt: -16, feature: 'lit' },
        { shape: 'cone', at: [0.035, 0.75, 0.01], size: [0.03, 0.17, 0.03], color: 'flame', surface: 'glow', tilt: 14, feature: 'lit' },
        { shape: 'cone', at: [0, 0.74, 0.04], size: [0.048, 0.2, 0.03], color: '#ffd46a', surface: 'glow', feature: 'lit' },
        { shape: 'cone', at: [0, 0.74, 0.07], size: [0.03, 0.1, 0.02], color: '#fff4d0', surface: 'glow', feature: 'lit' },
      ],
      40,
    ),
    worn: { cracks: [{ slots: ['wood'], count: 2, length: 5, way: 'along', from: 0.5 }] },
  },
  'item.coin': goods([
    { shape: 'drum', at: [0, 0.3, 0], size: [0.24, 0.03, 0.24], color: 'fill', surface: 'metal', roll: 90 },
    { shape: 'drum', at: [0, 0.3, 0.02], size: [0.17, 0.02, 0.17], color: 'fill', surface: 'smooth', roll: 90 },
  ], 0, 0.1),
  'item.key': goods(
    [
      { shape: 'drum', at: [0, 0.85, 0], size: [0.13, 0.03, 0.13], color: 'fill', surface: 'metal', roll: 90 },
      { shape: 'drum', at: [0, 0.85, 0.02], size: [0.06, 0.03, 0.06], color: '#20242a', roll: 90 },
      { shape: 'box', at: [0, 0.45, 0], size: [0.035, 0.32, 0.03], color: 'fill', surface: 'metal' },
      { shape: 'box', at: [0.08, 0.18, 0], size: [0.07, 0.035, 0.03], color: 'fill', surface: 'metal' },
      { shape: 'box', at: [0.06, 0.28, 0], size: [0.05, 0.03, 0.03], color: 'fill', surface: 'metal' },
    ],
    45, 0.14,
  ),
  'item.scroll': goods([
    { shape: 'drum', at: [0, 0.4, 0], size: [0.1, 0.5, 0.1], color: 'fill', tilt: 60 },
    { shape: 'drum', at: [-0.22, 0.27, 0], size: [0.05, 0.06, 0.05], color: '#5a3a22', surface: 'wood', tilt: 60 },
    { shape: 'drum', at: [0.22, 0.53, 0], size: [0.05, 0.06, 0.05], color: '#5a3a22', surface: 'wood', tilt: 60 },
    { shape: 'box', at: [0, 0.4, 0.06], size: [0.03, 0.12, 0.02], color: '#8a2020', tilt: 60 },
    { shape: 'ball', at: [0.02, 0.38, 0.09], size: [0.05, 0.05, 0.03], color: '#a02828', surface: 'smooth' },
  ]),
  'item.book': goods([
    { shape: 'box', at: [0.02, 0.45, -0.02], size: [0.25, 0.32, 0.05], color: 'bone' },
    { shape: 'box', at: [0, 0.45, 0.05], size: [0.26, 0.34, 0.02], color: 'fill', surface: 'cloth' },
    { shape: 'box', at: [-0.25, 0.45, 0.01], size: [0.04, 0.36, 0.1], color: 'strap', surface: 'leather' },
    { shape: 'box', at: [0.26, 0.45, 0.04], size: [0.05, 0.05, 0.03], color: 'iron', surface: 'metal' },
    { shape: 'box', at: [0.22, 0.75, 0.06], size: [0.05, 0.05, 0.02], color: 'iron', surface: 'metal' },
    { shape: 'box', at: [0.22, 0.15, 0.06], size: [0.05, 0.05, 0.02], color: 'iron', surface: 'metal' },
    { shape: 'box', at: [0, 0.5, 0.07], size: [0.02, 0.12, 0.01], color: 'glow', surface: 'glow' },
    { shape: 'box', at: [0.03, 0.53, 0.07], size: [0.05, 0.015, 0.01], color: 'glow', surface: 'glow', tilt: 35 },
  ], 0, 0.26),
  'item.fish': goods([
    { shape: 'ball', at: [0.02, 0.32, 0], size: [0.28, 0.1, 0.07], color: 'fill', surface: 'scales' },
    { shape: 'ball', at: [0.02, 0.27, 0.01], size: [0.24, 0.055, 0.068], color: 'bone', surface: 'bone', shade: 0.1 },
    { shape: 'cone', at: [-0.34, 0.38, 0], size: [0.045, 0.1, 0.015], color: 'fill', surface: 'smooth', tilt: 55, shade: 0.2 },
    { shape: 'cone', at: [-0.34, 0.26, 0], size: [0.045, 0.1, 0.015], color: 'fill', surface: 'smooth', tilt: 125, shade: 0.2 },
    { shape: 'cone', at: [0, 0.43, 0], size: [0.07, 0.06, 0.012], color: 'fill', surface: 'smooth', tilt: 30, shade: 0.25 },
    { shape: 'ball', at: [0.2, 0.35, 0.06], size: [0.018, 0.018, 0.012], color: 'glass' },
  ], 0, 0.34),
  'item.haunch': goods([
    { shape: 'ball', at: [0.06, 0.32, 0], size: [0.25, 0.2, 0.18], color: 'fill', surface: 'hide' },
    { shape: 'drum', at: [-0.24, 0.34, 0], size: [0.03, 0.12, 0.03], color: 'bone', tilt: -80 },
    { shape: 'ball', at: [-0.37, 0.34, 0], size: [0.045, 0.04, 0.04], color: 'bone' },
    ...[-0.08, 0.04, 0.16].map((x): ArtPart => ({ shape: 'box', at: [x, 0.33, 0.18], size: [0.016, 0.1, 0.012], tilt: 28, color: 'char', feature: 'seared' })),
  ], 0, 0.4),
  'item.pelt': goods([
    { shape: 'box', at: [0, 0.4, 0], size: [0.3, 0.24, 0.02], color: 'fill', surface: 'fur' },
    { shape: 'box', at: [-0.32, 0.6, 0], size: [0.06, 0.05, 0.015], color: 'fill', surface: 'fur', tilt: -30 },
    { shape: 'box', at: [0.32, 0.6, 0], size: [0.06, 0.05, 0.015], color: 'fill', surface: 'fur', tilt: 30 },
    { shape: 'box', at: [-0.3, 0.18, 0], size: [0.06, 0.05, 0.015], color: 'fill', surface: 'fur', tilt: 30 },
    { shape: 'box', at: [0.3, 0.18, 0], size: [0.06, 0.05, 0.015], color: 'fill', surface: 'fur', tilt: -30 },
    { shape: 'cone', at: [0, 0.16, 0], size: [0.04, 0.16, 0.015], color: 'fill', surface: 'fur', tilt: 180 },
  ], 0, 0.9),
  'item.shard': goods(
    [
      { shape: 'cone', at: [0, 0.45, 0], size: [0.16, 0.38, 0.1], color: 'fill', surface: 'shell' },
      { shape: 'cone', at: [0, 0.45, 0], size: [0.16, 0.3, 0.1], color: 'fill', surface: 'shell', tilt: 180 },
      { shape: 'ball', at: [-0.04, 0.5, 0.06], size: [0.02, 0.06, 0.015], color: 'glow', surface: 'glow', feature: 'glow' },
    ],
    20, 0.16,
  ),
  // A curled horn: a tube that thickens along a curve to a flared bell, brass at the mouthpiece and round the bell.
  'item.horn': goods([
    ...Array.from({ length: 9 }, (_, i): ArtPart => {
      const a = -160 + i * 22;
      const r = (a * Math.PI) / 180;
      return { shape: 'drum', at: [0.05 + Math.cos(r) * 0.3, 0.42 + Math.sin(r) * 0.3, 0], size: [0.025 + i * 0.008, 0.075, 0.025 + i * 0.008], tilt: -a, color: 'bone', surface: 'bone' };
    }),
    { shape: 'cone', at: [0.05 + Math.cos(0.72) * 0.36, 0.42 + Math.sin(0.72) * 0.36, 0], size: [0.17, 0.16, 0.17], tilt: 180 - 41, color: 'bone', surface: 'bone' },
    { shape: 'drum', at: [0.05 + Math.cos(0.72) * 0.37, 0.42 + Math.sin(0.72) * 0.37, 0], size: [0.175, 0.015, 0.175], tilt: -41, color: '#b08838', surface: 'metal' },
    { shape: 'drum', at: [0.05 + Math.cos(-2.79) * 0.3, 0.42 + Math.sin(-2.79) * 0.3, 0], size: [0.03, 0.05, 0.03], tilt: 160, color: '#b08838', surface: 'metal' },
    { shape: 'drum', at: [0.05 + Math.cos(-1.4) * 0.3, 0.42 + Math.sin(-1.4) * 0.3, 0], size: [0.06, 0.015, 0.06], tilt: 80, color: '#b08838', surface: 'metal' },
  ], 0, 0.35),
  'item.stone': goods([
    { shape: 'ball', at: [0, 0.32, 0], size: [0.28, 0.27, 0.1], color: 'shell', surface: 'stone' },
  ], 0, 0.12),
  'item.bundle': goods(
    [
      { shape: 'drum', at: [-0.05, 0.5, 0], size: [0.016, 0.48, 0.016], color: 'wood', surface: 'wood' },
      { shape: 'drum', at: [0.05, 0.5, 0], size: [0.016, 0.48, 0.016], color: 'wood', surface: 'wood' },
      { shape: 'drum', at: [0, 0.5, 0], size: [0.16, 0.3, 0.1], color: 'fill', surface: 'cloth' },
      { shape: 'drum', at: [0, 0.5, 0], size: [0.17, 0.02, 0.11], color: 'rag', surface: 'cloth' },
    ],
    45, 0.8,
  ),
  'item.ingot': goods([
    { shape: 'box', at: [0, 0.08, 0], size: [0.3, 0.07, 0.12], color: 'fill', surface: 'metal' },
    { shape: 'box', at: [0, 0.16, 0], size: [0.26, 0.015, 0.09], color: 'fill', surface: 'metal', shade: -0.1 },
  ], 0, 0.25),
  'item.lump': goods([
    { shape: 'ball', at: [0, 0.3, 0], size: [0.26, 0.24, 0.24], color: 'fill', surface: 'stone' },
    { shape: 'ball', at: [-0.08, 0.4, 0.2], size: [0.03, 0.03, 0.03], color: 'glow', surface: 'glow', feature: 'glow' },
  ], 0, 0.3),
};
