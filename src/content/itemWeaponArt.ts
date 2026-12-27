// Weapon pictures as art pieces: grips, guards, blades, pommels, hafts and heads, with the made variants gear makes swap in
import type { ArtDef, ArtId, ArtPart, Vec3, WornLook } from '../types';

/**
 * Pieces of weapon pictures, built by the one sprite assembler like creatures and trees. A gear form
 * lists its pieces (content/gear.ts `parts`); a make can swap one for a variant ('item.guard.cross')
 * or switch on a feature (fuller, shod, knob). The item picture is the pieces together, in the colours
 * of the item's material and quality, stretched by its numbers and make. Colour slots: metal (the
 * material), edge (the ground, brighter edge), dark (the metal in shadow), fittings (bronze, gold when fine),
 * grip, haft, gem, rune.
 *
 * Weapons stand upright from the butt (up 0) to the tip (up 1) and lie corner to corner in their
 * picture (`tilt`); their cutting edge is on the back side (-forward), which ends up on the LEFT,
 * upper side of the picture, so in the hand it faces the foe. Positive part tilt leans a part's top forward.
 * Blades and heads are rounded solids (drums, cones, balls) thin across, so the light rolls over their
 * bevels; a thinner, wider copy in the edge colour shows as the ground edge round them.
 */

const WEAPON = { metal: ['@iron'], edge: ['#dfe4ea'], dark: ['#50545c'], fittings: ['@brass'], grip: ['@leather'], haft: ['@haft'], gem: ['#5ac8e6'], rune: ['@aether'], feather: ['#d6cdb8'], string: ['#e4dcc0'], ribbon: ['#b8323a'] };
const WRAP = '#2a1e14';
const METAL = ['metal', 'edge', 'dark'];

/** Wear on every weapon: rust on its metal, nicks out of its edge, cracks across its metal and along its wood, a bent blade or head. */
const WORN: WornLook = {
  rust: { slots: [...METAL, 'fittings'], color: '#7a3c1c', share: 0.3, from: 0.25 },
  nicks: { slots: ['edge'], share: 0.35, from: 0.3 },
  cracks: [
    { slots: METAL, count: 3, length: 5, way: 'across', from: 0.5 },
    { slots: ['haft', 'grip'], count: 2, length: 6, way: 'along', from: 0.45 },
  ],
  bend: { slots: [...METAL, 'rune'], at: 0.62, deg: 14, from: 0.6 },
};

function weapon(parts: ArtPart[]): ArtDef {
  return { colors: WEAPON, features: { ribbon: 0, gem: 0, rune: 0, fuller: 0, shod: 0, knob: 0 }, tilt: 45, variants: 1, views: 1, parts, worn: WORN };
}

type P = Omit<ArtPart, 'shape' | 'at' | 'size' | 'color'>;
const part = (shape: ArtPart['shape'], color: string, at: Vec3, size: Vec3, o: P = {}): ArtPart => ({ shape, at, size, color, surface: color === 'haft' ? 'wood' : color === 'grip' ? 'cloth' : 'metal', ...o });
/** A flat piece in metal with its ground edge round it: `w` wide (forward radius), `t` thick. */
const plate = (shape: ArtPart['shape'], at: Vec3, size: Vec3, o: P = {}): ArtPart[] => [
  part(shape, 'edge', at, [size[0], size[1], size[2] * 0.55], o),
  part(shape, 'metal', [at[0], at[1], at[2]], [size[0] * 0.58, size[1] * (shape === 'cone' ? 0.95 : 0.97), size[2]], o),
];
const rune = (at: Vec3, size: Vec3): ArtPart => ({ shape: 'box', at, size, color: 'rune', surface: 'glow', feature: 'rune' });
const gem = (y: number, z: number): ArtPart => ({ shape: 'ball', at: [0, y, z], size: [0.022, 0.022, 0.022], color: 'gem', surface: 'glow', feature: 'gem' });
/** A head's socket: a tapering iron collar round the haft with a dark seam where it meets the wood. */
const socket = (y: number, r = 0.042, h = 0.1): ArtPart[] => [part('cone', 'metal', [0, y, 0], [r, h, r]), part('drum', 'dark', [0, y + 0.006, 0], [r * 1.06, 0.006, r * 1.06])];
/** A bar across the hilt (tilted to lie along forward). */
const bar = (x: number, y: number, half: number, r: number, tilt = 90): ArtPart => part('drum', 'fittings', [x, y, 0], [r, half, r], { tilt });

/** One limb of a bow from the grip up (`s` = 1) or down (-1): three tapering lengths bending back toward the string, a recurve flicking its tip out ahead. */
const limb = (s: number, recurve = false): ArtPart[] => {
  const y = (v: number): number => 0.5 + s * v;
  const wood = (x: number, v: number, r: number, h: number, tilt: number): ArtPart => part('drum', 'metal', [x, y(v), 0], [r, h, r * 0.8], { tilt: s * tilt, surface: 'wood' });
  return [
    wood(-0.008, 0.15, 0.019, 0.09, -10),
    wood(-0.04, 0.31, 0.015, 0.085, -22),
    wood(-0.082, 0.43, 0.011, 0.045, -30),
    part('ball', 'dark', [-0.104, y(0.465), 0], [0.012, 0.012, 0.012]),
    ...(recurve ? [wood(-0.088, 0.49, 0.009, 0.032, 40)] : []),
  ];
};
/** The stave's middle: a wrapped grip with an arrow rest on its left. */
const BOW_GRIP: ArtPart[] = [part('drum', 'metal', [0, 0.5, 0], [0.022, 0.07, 0.018], { surface: 'wood' }), part('drum', 'grip', [0.002, 0.5, 0], [0.024, 0.05, 0.02])];
/** An arrowhead's socket on the shaft, lashed on. */
const lash = (y: number): ArtPart[] => [part('drum', 'dark', [0, y, 0], [0.013, 0.025, 0.013])];

/** A haft: wood with a leather wrap where the hands go and a swelled butt; a staff may be shod in metal or end in a knob. */
/** A ribbon knotted round the grip, its two ends hanging behind (someone's own piece: content/tales.ts). */
const ribbon = (y: number, r: number): ArtPart[] => [
  part('drum', 'ribbon', [0, y, 0], [r, 0.016, r], { surface: 'cloth', feature: 'ribbon' }),
  part('box', 'ribbon', [-r - 0.03, y - 0.035, 0.012], [0.014, 0.055, 0.006], { tilt: 34, surface: 'cloth', feature: 'ribbon' }),
  part('box', 'ribbon', [-r - 0.012, y - 0.05, -0.01], [0.012, 0.05, 0.006], { tilt: 12, surface: 'cloth', feature: 'ribbon' }),
];
const HAFT: ArtPart[] = [
  ...ribbon(0.27, 0.036),
  part('drum', 'haft', [0, 0.47, 0], [0.028, 0.45, 0.028]),
  part('ball', 'haft', [0, 0.035, 0], [0.036, 0.045, 0.036]),
  part('drum', 'grip', [0, 0.14, 0], [0.033, 0.1, 0.033]),
  ...[0.06, 0.11, 0.16, 0.21].map((y): ArtPart => ({ shape: 'drum', at: [0, y, 0], size: [0.035, 0.005, 0.035], color: WRAP })),
  part('cone', 'metal', [0, 0.84, 0], [0.032, 0.09, 0.032], { feature: 'shod' }),
  part('drum', 'metal', [0, 0.03, 0], [0.04, 0.04, 0.04], { feature: 'shod' }),
  part('ball', 'haft', [0, 0.93, 0], [0.055, 0.065, 0.055], { feature: 'knob' }),
  part('ball', 'haft', [0.012, 0.97, 0.01], [0.035, 0.04, 0.035], { feature: 'knob' }),
];

export const ITEM_WEAPON_ART: Record<ArtId, ArtDef> = {
  'item.grip': weapon([
    ...ribbon(0.19, 0.036),
    part('ball', 'grip', [0, 0.11, 0], [0.03, 0.105, 0.03]),
    ...[0.04, 0.08, 0.12, 0.16].map((y): ArtPart => ({ shape: 'drum', at: [0, y, 0], size: [0.031, 0.006, 0.031], color: WRAP, tilt: 14 })),
    part('drum', 'fittings', [0, 0.205, 0], [0.034, 0.012, 0.03]),
  ]),
  'item.guard': weapon([bar(0, 0.222, 0.12, 0.018), part('box', 'fittings', [0, 0.222, 0], [0.04, 0.024, 0.026])]),
  'item.guard.cross': weapon([
    bar(0, 0.222, 0.16, 0.016),
    part('ball', 'fittings', [-0.165, 0.222, 0], [0.022, 0.022, 0.02]),
    part('ball', 'fittings', [0.165, 0.222, 0], [0.022, 0.022, 0.02]),
    part('cone', 'fittings', [0, 0.23, 0], [0.04, 0.06, 0.024]),
  ]),
  'item.guard.swept': weapon([
    part('box', 'fittings', [0, 0.222, 0], [0.04, 0.024, 0.026]),
    bar(-0.075, 0.245, 0.085, 0.015, 62),
    bar(0.075, 0.245, 0.085, 0.015, -62),
    part('ball', 'fittings', [-0.15, 0.29, 0], [0.018, 0.018, 0.018]),
    part('ball', 'fittings', [0.15, 0.29, 0], [0.018, 0.018, 0.018]),
  ]),
  'item.guard.disc': weapon([part('drum', 'fittings', [0, 0.222, 0], [0.085, 0.014, 0.085]), part('drum', 'dark', [0, 0.222, 0], [0.09, 0.004, 0.09])]),
  'item.blade': weapon([
    ...plate('drum', [0, 0.44, 0], [0.052, 0.21, 0.012]),
    ...plate('cone', [0, 0.63, 0], [0.052, 0.4, 0.012]),
    part('drum', 'dark', [0, 0.46, 0], [0.01, 0.2, 0.014], { feature: 'fuller' }),
    rune([0, 0.46, 0], [0.012, 0.18, 0.016]),
  ]),
  'item.blade.leaf': weapon([
    ...plate('drum', [0, 0.27, 0], [0.032, 0.05, 0.012]),
    ...plate('ball', [0, 0.63, 0], [0.066, 0.4, 0.012]),
    part('drum', 'edge', [0, 0.6, 0], [0.008, 0.3, 0.015]),
    part('drum', 'dark', [0.01, 0.58, 0], [0.006, 0.26, 0.015], { feature: 'fuller' }),
    rune([0, 0.58, 0], [0.012, 0.22, 0.016]),
  ]),
  'item.blade.cleaver': weapon([
    ...plate('drum', [-0.005, 0.44, 0], [0.05, 0.21, 0.012]),
    ...plate('ball', [-0.03, 0.78, 0], [0.075, 0.2, 0.012], { tilt: -8 }),
    part('box', 'dark', [0.038, 0.6, 0], [0.008, 0.36, 0.016], { tilt: -3 }),
    part('drum', 'dark', [0.008, 0.48, 0], [0.008, 0.2, 0.015], { feature: 'fuller' }),
    rune([0.005, 0.5, 0], [0.012, 0.18, 0.016]),
  ]),
  'item.blade.dagger': weapon([
    ...plate('drum', [0, 0.3, 0], [0.044, 0.08, 0.012]),
    ...plate('cone', [0, 0.37, 0], [0.044, 0.25, 0.012]),
    part('cone', 'dark', [0, 0.25, 0], [0.008, 0.32, 0.015]),
    rune([0, 0.38, 0], [0.008, 0.12, 0.016]),
  ]),
  'item.pommel': weapon([part('ball', 'fittings', [0, -0.012, 0], [0.04, 0.034, 0.034]), part('ball', 'fittings', [0, -0.05, 0], [0.012, 0.012, 0.012]), gem(-0.012, 0.03)]),
  'item.pommel.disc': weapon([
    part('drum', 'fittings', [0, -0.035, 0], [0.048, 0.016, 0.048], { roll: 90 }),
    part('drum', 'dark', [0, -0.035, 0.012], [0.026, 0.008, 0.026], { roll: 90 }),
    gem(-0.035, 0.026),
  ]),
  'item.pommel.fishtail': weapon([
    part('drum', 'fittings', [0, -0.01, 0], [0.024, 0.02, 0.022]),
    part('cone', 'fittings', [-0.012, -0.015, 0], [0.018, 0.06, 0.016], { tilt: 145 }),
    part('cone', 'fittings', [0.012, -0.015, 0], [0.018, 0.06, 0.016], { tilt: -145 }),
    gem(-0.012, 0.026),
  ]),
  'item.pommel.spike': weapon([part('ball', 'fittings', [0, -0.005, 0], [0.032, 0.026, 0.032]), part('cone', 'metal', [0, -0.02, 0], [0.026, 0.09, 0.026], { tilt: 180 }), gem(-0.005, 0.032)]),
  'item.haft': weapon(HAFT),
  'item.axeBit': weapon([
    part('drum', 'metal', [0, 0.84, 0], [0.042, 0.075, 0.036]),
    part('box', 'metal', [0.045, 0.84, 0], [0.022, 0.05, 0.03]),
    ...plate('cone', [-0.27, 0.84, 0], [0.11, 0.27, 0.02], { tilt: 90 }),
    ...plate('ball', [-0.27, 0.84, 0], [0.05, 0.145, 0.016]),
    rune([-0.15, 0.84, 0.022], [0.06, 0.012, 0.004]),
  ]),
  'item.axeBit.bearded': weapon([
    part('drum', 'metal', [0, 0.85, 0], [0.042, 0.075, 0.036]),
    part('box', 'metal', [0.045, 0.85, 0], [0.022, 0.05, 0.03]),
    ...plate('cone', [-0.25, 0.88, 0], [0.06, 0.25, 0.02], { tilt: 90 }),
    ...plate('cone', [-0.22, 0.7, 0], [0.06, 0.24, 0.02], { tilt: 55 }),
    ...plate('ball', [-0.25, 0.77, 0], [0.05, 0.16, 0.016], { tilt: -12 }),
    rune([-0.13, 0.87, 0.022], [0.05, 0.01, 0.004]),
  ]),
  'item.axeBit.spiked': weapon([
    part('drum', 'metal', [0, 0.84, 0], [0.042, 0.075, 0.036]),
    ...plate('cone', [-0.25, 0.84, 0], [0.1, 0.25, 0.02], { tilt: 90 }),
    ...plate('ball', [-0.25, 0.84, 0], [0.048, 0.135, 0.016]),
    part('cone', 'metal', [0.03, 0.84, 0], [0.03, 0.16, 0.024], { tilt: 90 }),
    rune([-0.14, 0.84, 0.022], [0.06, 0.012, 0.004]),
  ]),
  'item.axeBit.crescent': weapon([
    part('drum', 'metal', [0, 0.84, 0], [0.042, 0.08, 0.036]),
    part('box', 'metal', [0.045, 0.84, 0], [0.022, 0.05, 0.03]),
    ...plate('cone', [-0.2, 0.84, 0], [0.09, 0.2, 0.02], { tilt: 90 }),
    ...plate('ball', [-0.24, 0.93, 0], [0.05, 0.15, 0.014], { tilt: 28 }),
    ...plate('ball', [-0.24, 0.75, 0], [0.05, 0.15, 0.014], { tilt: -28 }),
    rune([-0.12, 0.84, 0.022], [0.05, 0.012, 0.004]),
  ]),
  'item.halberdHead': weapon([
    ...socket(0.74, 0.034, 0.12),
    part('box', 'metal', [0, 0.66, 0], [0.008, 0.09, 0.031]),
    part('drum', 'metal', [0, 0.9, 0], [0.034, 0.06, 0.03]),
    ...plate('cone', [-0.2, 0.88, 0], [0.1, 0.2, 0.018], { tilt: 90 }),
    ...plate('ball', [-0.205, 0.87, 0], [0.04, 0.125, 0.015], { tilt: -10 }),
    part('cone', 'metal', [0.02, 0.9, 0], [0.024, 0.17, 0.02], { tilt: 112 }),
    ...plate('cone', [0, 0.94, 0], [0.034, 0.32, 0.012]),
    rune([-0.1, 0.88, 0.02], [0.05, 0.012, 0.004]),
  ]),
  'item.pickHead': weapon([...socket(0.86), part('box', 'metal', [0, 0.87, 0], [0.04, 0.04, 0.034]), ...plate('cone', [0, 0.87, 0], [0.03, 0.24, 0.022], { tilt: -92 }), ...plate('cone', [0, 0.87, 0], [0.026, 0.17, 0.02], { tilt: 92 })]),
  'item.spade': weapon([part('box', 'dark', [0, 0.8, 0], [0.05, 0.03, 0.022]), ...plate('box', [0, 0.9, 0], [0.11, 0.1, 0.012])]),
  // A lute: a round belly in the crook of the arm, a sound hole, a long neck with its peg head bent back.
  'item.lute': weapon([
    part('ball', 'haft', [0, 0.16, 0], [0.15, 0.2, 0.07]),
    part('drum', 'dark', [0, 0.2, 0.066], [0.045, 0.01, 0.045], { roll: 90 }),
    part('box', 'grip', [0, 0.06, 0.068], [0.05, 0.012, 0.01]),
    part('box', 'haft', [0, 0.5, 0.02], [0.026, 0.2, 0.018]),
    part('box', 'grip', [0, 0.73, 0], [0.034, 0.06, 0.016]),
    ...[-0.012, 0, 0.012].map((x): ArtPart => ({ shape: 'box', at: [x, 0.38, 0.072], size: [0.002, 0.32, 0.002], color: WRAP })),
  ]),
  // A fishing rod: a long tapering pole that bends at the tip, whipped with line, a wooden reel at the butt.
  'item.rod': weapon([
    part('drum', 'haft', [0, 0.2, 0], [0.018, 0.2, 0.018]),
    part('drum', 'haft', [0.004, 0.56, 0], [0.013, 0.17, 0.013], { tilt: 2 }),
    part('drum', 'haft', [0.02, 0.85, 0], [0.008, 0.13, 0.008], { tilt: 7 }),
    part('drum', 'haft', [0.052, 1.06, 0], [0.005, 0.1, 0.005], { tilt: 16 }),
    part('drum', 'grip', [0, 0.1, 0], [0.024, 0.09, 0.024]),
    part('drum', 'haft', [0.04, 0.25, 0], [0.035, 0.02, 0.035], { tilt: 90 }),
    ...[0.36, 0.5, 0.64, 0.76, 0.9].map((y): ArtPart => ({ shape: 'drum', at: [0.002, y, 0], size: [0.017, 0.006, 0.017], color: WRAP })),
  ]),
  'item.sickleBlade': weapon([
    ...plate('box', [-0.02, 0.4, 0], [0.018, 0.12, 0.01], { tilt: -12 }),
    ...plate('box', [-0.09, 0.55, 0], [0.018, 0.09, 0.01], { tilt: -55 }),
    ...plate('box', [-0.19, 0.6, 0], [0.018, 0.07, 0.01], { tilt: -105 }),
  ]),
  'item.hammerHead': weapon([
    part('box', 'metal', [0, 0.87, 0], [0.04, 0.06, 0.036]),
    part('box', 'metal', [0, 0.77, 0], [0.01, 0.06, 0.032]),
    part('drum', 'metal', [-0.08, 0.87, 0], [0.028, 0.07, 0.028], { tilt: 90 }),
    part('drum', 'metal', [-0.16, 0.87, 0], [0.046, 0.02, 0.046], { tilt: 90 }),
    part('drum', 'edge', [-0.18, 0.87, 0], [0.042, 0.006, 0.042], { tilt: 90 }),
    part('cone', 'metal', [0.03, 0.87, 0], [0.028, 0.12, 0.022], { tilt: 96 }),
    rune([0, 0.87, 0.037], [0.024, 0.024, 0.004]),
  ]),
  'item.hammerHead.beaked': weapon([
    part('box', 'metal', [0, 0.87, 0], [0.04, 0.06, 0.036]),
    part('box', 'metal', [0, 0.77, 0], [0.01, 0.06, 0.032]),
    part('drum', 'metal', [-0.07, 0.87, 0], [0.034, 0.05, 0.034], { tilt: 90 }),
    part('drum', 'edge', [-0.12, 0.87, 0], [0.038, 0.008, 0.038], { tilt: 90 }),
    part('cone', 'metal', [0.03, 0.87, 0], [0.034, 0.26, 0.026], { tilt: 104 }),
    part('cone', 'edge', [0.03, 0.872, 0], [0.024, 0.262, 0.012], { tilt: 104 }),
    rune([0, 0.87, 0.037], [0.024, 0.024, 0.004]),
  ]),
  'item.hammerHead.maul': weapon([
    part('drum', 'metal', [0, 0.87, 0], [0.09, 0.17, 0.09], { tilt: 90 }),
    part('drum', 'fittings', [-0.12, 0.87, 0], [0.095, 0.014, 0.095], { tilt: 90 }),
    part('drum', 'fittings', [0.12, 0.87, 0], [0.095, 0.014, 0.095], { tilt: 90 }),
    part('drum', 'edge', [-0.172, 0.87, 0], [0.08, 0.005, 0.08], { tilt: 90 }),
    part('drum', 'edge', [0.172, 0.87, 0], [0.08, 0.005, 0.08], { tilt: 90 }),
    rune([0, 0.87, 0.076], [0.05, 0.014, 0.004]),
  ]),
  'item.clubHead': weapon([
    part('ball', 'haft', [0, 0.8, 0], [0.085, 0.24, 0.085]),
    part('ball', 'metal', [-0.085, 0.86, 0], [0.024, 0.024, 0.024]),
    part('ball', 'metal', [0.085, 0.76, 0], [0.024, 0.024, 0.024]),
    part('ball', 'metal', [0, 0.9, 0.085], [0.024, 0.024, 0.024]),
  ]),
  // Bows stand from the lower tip (up 0) to the upper (up 1), the stave ahead and the string behind (-forward).
  'item.bowStave': weapon([...ribbon(0.58, 0.03), ...BOW_GRIP, ...limb(1), ...limb(-1)]),
  'item.bowStave.recurve': weapon([...ribbon(0.58, 0.03), ...BOW_GRIP, ...limb(1, true), ...limb(-1, true)]),
  'item.bowString': { ...weapon([part('drum', 'string', [-0.104, 0.5, 0], [0.007, 0.465, 0.007], { surface: 'cloth', feature: '!unstrung' })]), features: { unstrung: 0 } },
  // Arrows stand from the nock (up 0) to the point; a picture 1 m across, so a 0.75 m shaft reads at its true length.
  'item.shaft': weapon([part('drum', 'haft', [0, 0.37, 0], [0.011, 0.36, 0.011]), part('drum', 'dark', [0, 0.012, 0], [0.012, 0.012, 0.012])]),
  'item.fletching': weapon([0, 120, 240].map((yaw): ArtPart => part('box', 'feather', [0, 0.1, 0], [0.028, 0.065, 0.003], { yaw, surface: 'cloth' }))),
  'item.arrowHead': weapon([...lash(0.71), ...plate('cone', [0, 0.73, 0], [0.026, 0.07, 0.006])]),
  'item.arrowHead.broad': weapon([...lash(0.71), ...plate('cone', [0, 0.73, 0], [0.045, 0.075, 0.006]), ...plate('cone', [0, 0.74, 0], [0.045, 0.018, 0.006], { tilt: 180 })]),
  'item.arrowHead.bodkin': weapon([...lash(0.71), part('cone', 'metal', [0, 0.72, 0], [0.012, 0.1, 0.012], { yaw: 45 })]),
  'item.arrowHead.barbed': weapon([...lash(0.71), ...plate('cone', [0, 0.74, 0], [0.024, 0.07, 0.006]), part('cone', 'metal', [-0.014, 0.75, 0], [0.008, 0.04, 0.006], { tilt: 160 }), part('cone', 'metal', [0.014, 0.75, 0], [0.008, 0.04, 0.006], { tilt: -160 })]),
  'item.arrowHead.blunt': weapon([...lash(0.71), part('drum', 'metal', [0, 0.745, 0], [0.024, 0.03, 0.024]), part('ball', 'edge', [0, 0.775, 0], [0.022, 0.012, 0.022])]),
  'item.spearHead': weapon([
    ...socket(0.8),
    ...plate('cone', [0, 0.96, 0], [0.075, 0.07, 0.012], { tilt: 180 }),
    ...plate('cone', [0, 0.955, 0], [0.075, 0.3, 0.012]),
    part('cone', 'dark', [0, 0.9, 0], [0.01, 0.33, 0.016]),
    rune([0, 1.02, 0.017], [0.008, 0.08, 0.004]),
  ]),
  'item.spearHead.leaf': weapon([
    ...socket(0.8, 0.036),
    ...plate('ball', [0, 1.06, 0], [0.07, 0.2, 0.012]),
    part('drum', 'edge', [0, 1.04, 0], [0.007, 0.16, 0.015]),
    rune([0, 1.03, 0.017], [0.008, 0.08, 0.004]),
  ]),
  'item.spearHead.winged': weapon([
    ...socket(0.8),
    ...plate('cone', [0, 0.96, 0], [0.065, 0.06, 0.012], { tilt: 180 }),
    ...plate('cone', [0, 0.955, 0], [0.065, 0.3, 0.012]),
    part('cone', 'dark', [0, 0.9, 0], [0.009, 0.33, 0.016]),
    part('cone', 'metal', [-0.005, 0.87, 0], [0.016, 0.11, 0.016], { tilt: -105 }),
    part('cone', 'metal', [0.005, 0.87, 0], [0.016, 0.11, 0.016], { tilt: 105 }),
    rune([0, 1.02, 0.017], [0.008, 0.08, 0.004]),
  ]),
  'item.spearHead.awl': weapon([
    ...socket(0.8, 0.036, 0.08),
    part('drum', 'dark', [0, 0.89, 0], [0.034, 0.012, 0.034]),
    part('cone', 'metal', [0, 0.89, 0], [0.024, 0.42, 0.024], { yaw: 45 }),
    part('cone', 'edge', [0, 0.89, 0], [0.026, 0.4, 0.008]),
    rune([0, 1.0, 0.02], [0.006, 0.1, 0.004]),
  ]),
};
