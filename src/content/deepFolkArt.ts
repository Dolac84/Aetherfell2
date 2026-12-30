// How those with business under the land look: a delver with a lamp hung over the head on a pole from the pack, a thief in soot with a slit lantern, a shellback with a crew's finds roped on, and the marks of piled stone
import type { ArtDef, ArtId, ArtPart, Vec3 } from '../types';
import { figure } from './figure';
import { BEARD_STYLES, HAIR_STYLES, HAT_STYLES } from './hairStyles';
import { DEEP_ART } from './deepArt';

const v = (f: number, u: number, s: number): Vec3 => [f, u, s];
const shellback = DEEP_ART.shellback as ArtDef;

/** A pack frame on the back, a pole bending from it over the head, and the lamp swinging at its end. */
const LAMP: ArtPart[] = [
  { id: 'pack', parent: 'torso', shape: 'box', at: v(-0.2, 1.22, 0), size: v(0.09, 0.22, 0.15), color: 'pack', surface: 'leather' },
  { parent: 'pack', shape: 'drum', at: v(-0.2, 1.47, 0), size: v(0.07, 0.17, 0.07), color: 'roll', surface: 'cloth', roll: 90 },
  { parent: 'pack', shape: 'box', at: v(-0.3, 1.18, 0), size: v(0.016, 0.24, 0.018), color: 'pole', surface: 'wood', roll: 28 },
  { parent: 'pack', shape: 'drum', at: v(-0.24, 1.72, 0.12), size: v(0.018, 0.4, 0.018), color: 'pole', surface: 'wood' },
  { parent: 'pack', shape: 'drum', at: v(0.03, 2.13, 0.12), size: v(0.016, 0.29, 0.016), color: 'pole', surface: 'wood', tilt: 82 },
  { id: 'lamp', parent: 'pack', shape: 'drum', at: v(0.29, 1.95, 0.12), size: v(0.055, 0.075, 0.055), pivot: v(0.29, 2.15, 0.12), color: 'flame', surface: 'glow', idle: 7, plumb: true },
  { parent: 'lamp', shape: 'drum', at: v(0.29, 2.1, 0.12), size: v(0.02, 0.09, 0.02), color: 'iron', surface: 'metal' },
  { parent: 'lamp', shape: 'cone', at: v(0.29, 2.02, 0.12), size: v(0.075, 0.07, 0.075), color: 'iron', surface: 'metal' },
  { parent: 'lamp', shape: 'drum', at: v(0.29, 1.865, 0.12), size: v(0.066, 0.016, 0.066), color: 'iron', surface: 'metal' },
];

/** Drawn close about the face, down onto the shoulders. */
const HOOD: ArtPart[] = [
  { parent: 'head', shape: 'ball', at: v(-0.035, 1.61, 0), size: v(0.118, 0.145, 0.118), color: 'hood', surface: 'cloth' },
  { parent: 'torso', shape: 'cone', at: v(-0.01, 1.38, 0), size: v(0.16, 0.17, 0.2), color: 'hood', surface: 'cloth' },
];

const story = { wrap: ['#c8bda0'], sash: ['#8c2e3e'] };
const untold = { sash: 0, wrapHead: 0, wrapTorso: 0, wrapArms: 0, wrapLegs: 0, robe: 0, stick: 0, crown: 1 };

/** A crew's finds roped over the shell: a bundle each side, a chest across, a rolled blanket. */
const LOAD: ArtPart[] = [
  { parent: 'body', shape: 'box', at: v(-0.08, 0.5, 0.36), size: v(0.19, 0.14, 0.09), color: 'bag', surface: 'leather', mirror: true },
  { parent: 'body', shape: 'box', at: v(-0.08, 0.6, 0.365), size: v(0.2, 0.05, 0.1), color: 'flap', surface: 'leather', mirror: true },
  { parent: 'body', shape: 'box', at: v(-0.16, 0.84, 0), size: v(0.13, 0.1, 0.19), color: 'chest', surface: 'wood' },
  { parent: 'body', shape: 'box', at: v(-0.16, 0.86, 0), size: v(0.137, 0.014, 0.197), color: 'iron', surface: 'metal' },
  { parent: 'body', shape: 'drum', at: v(0.06, 0.8, 0), size: v(0.065, 0.24, 0.065), color: 'blanket', surface: 'cloth', roll: 90 },
  { parent: 'body', shape: 'box', at: v(-0.02, 0.66, 0), size: v(0.018, 0.11, 0.34), color: 'rope', surface: 'cloth' },
  { parent: 'body', shape: 'box', at: v(-0.28, 0.62, 0), size: v(0.018, 0.13, 0.32), color: 'rope', surface: 'cloth' },
];

const flat = (at: Vec3, size: Vec3, turn: number, shade = 0): ArtPart => ({ shape: 'box', at, size, color: 'stone', surface: 'stone', yaw: turn, shade });

export const DEEP_FOLK_ART: Record<ArtId, ArtDef> = {
  delver: {
    ppm: 21,
    parts: [...figure(1.7), ...LAMP],
    colors: {
      skin: ['@skin'], hair: ['@hair'], eye: ['#1a1410'],
      tunic: ['#7a5a34', '#6a4a3a', '#54603e', '#5a5a62'],
      sleeve: ['#8c7850', '#6a5a44', '@cloth.undyed'],
      legs: ['@cloth.dark'], boots: ['@leather'], belt: ['@leather'], apron: ['@leather'],
      hat: ['#6a5038', '#544636'], cape: ['#4a4a3a'],
      pack: ['#6e4c2c', '#5c4430'], roll: ['#a8583a', '#8c7850', '#5e6e7c'], pole: ['#6e5234'], iron: ['#3c3c40'], flame: ['#ffd27a'],
      ...story,
    },
    features: { beard: 0.4, apron: 0.5, ...untold },
    styles: { hair: HAIR_STYLES, beard: BEARD_STYLES, hat: HAT_STYLES },
    gait: { stride: 1.25, bounce: 0.03, sway: 5 },
    attack: { lean: 10, lunge: 0.1 },
    build: { tall: [0.92, 1.04], wide: [0.95, 1.2] },
    vary: 0.06,
  },
  lampThief: {
    ppm: 21,
    parts: [
      ...figure(1.7),
      ...HOOD,
      { parent: 'foreL', shape: 'box', at: v(0.05, 0.7, 0.235), size: v(0.05, 0.075, 0.05), color: 'iron', surface: 'metal' },
      { parent: 'foreL', shape: 'box', at: v(0.103, 0.7, 0.235), size: v(0.004, 0.055, 0.012), color: 'slit', surface: 'glow' },
      { parent: 'foreL', shape: 'cone', at: v(0.05, 0.77, 0.235), size: v(0.05, 0.05, 0.05), color: 'iron', surface: 'metal' },
    ],
    colors: {
      skin: ['#4a4038', '#3e362e'], hair: ['#1e1a18'], eye: ['#e8e2d0'],
      tunic: ['#33363a', '#3a3230', '#2c3630'], sleeve: ['#2a2c30', '#302a28'], legs: ['#26282c'], boots: ['#1e1a18'], belt: ['@leather'], apron: ['@rag'],
      hat: ['#26282c'], cape: ['#2a2c30'], hood: ['#2a2c32', '#332c2a', '#28322c'], iron: ['#2e2e32'], slit: ['#e6f0a0'],
      ...story,
    },
    features: { cape: 0.8, ...untold },
    styles: { hair: Object.fromEntries(Object.keys(HAIR_STYLES).map((k) => [k, k === 'bald' ? 1 : 0])), beard: BEARD_STYLES, hat: HAT_STYLES },
    gait: { stride: 1.3, bounce: 0.015, sway: 3 },
    attack: { lean: 16, lunge: 0.18 },
    build: { tall: [0.92, 1.02], wide: [0.82, 0.98] },
    vary: 0.06,
  },
  packShellback: { ...shellback, colors: { ...shellback.colors, bag: ['#7a5632', '#6a4a30'], flap: ['#8c6a40'], chest: ['#6e4e2e'], blanket: ['#a8483a', '#4e6a86', '#8c7a3a'], rope: ['#c0a878'], iron: ['#3c3c40'] }, parts: [...shellback.parts, ...LOAD] },
  trailMark: {
    ppm: 24,
    vary: 0.08,
    colors: { stone: ['#7c7a76', '#8a8478'], chalk: ['#f0ece0'], pole: ['#6e5234'] },
    parts: [
      flat(v(0, 0.06, 0), v(0.2, 0.06, 0.18), 12),
      flat(v(0.01, 0.17, -0.01), v(0.165, 0.05, 0.15), -20, 0.06),
      flat(v(-0.01, 0.265, 0.01), v(0.13, 0.045, 0.12), 34, -0.04),
      // A stick wedged in the pile and a chalked slat across it: a bar and a barbed head, the way out.
      { shape: 'drum', at: v(-0.02, 0.58, 0), size: v(0.024, 0.34, 0.024), color: 'pole', surface: 'wood', tilt: 3 },
      { shape: 'box', at: v(0.02, 0.78, 0), size: v(0.33, 0.05, 0.022), color: 'chalk', surface: 'smooth' },
      { shape: 'box', at: v(0.31, 0.85, 0), size: v(0.15, 0.042, 0.022), color: 'chalk', surface: 'smooth', tilt: 42 },
      { shape: 'box', at: v(0.31, 0.71, 0), size: v(0.15, 0.042, 0.022), color: 'chalk', surface: 'smooth', tilt: -42 },
    ],
  },
  coldLamp: {
    ppm: 24,
    vary: 0.06,
    colors: { stone: ['#7c7a76', '#8a8478'], pole: ['#6e5234'], iron: ['#3c3c40'], glass: ['#2c2a28', '#3a342c'], pack: ['#6e4c2c', '#5c4430'], roll: ['#a8583a', '#5e6e7c'] },
    parts: [
      flat(v(0.02, 0.07, 0.02), v(0.19, 0.07, 0.17), 12),
      flat(v(-0.05, 0.19, 0), v(0.13, 0.055, 0.13), -26, 0.05),
      { shape: 'drum', at: v(-0.02, 0.68, 0), size: v(0.018, 0.6, 0.018), color: 'pole', surface: 'wood', tilt: 7 },
      { shape: 'drum', at: v(0.14, 1.25, 0), size: v(0.016, 0.13, 0.016), color: 'pole', surface: 'wood', tilt: 78 },
      { shape: 'drum', at: v(0.25, 1.16, 0), size: v(0.008, 0.07, 0.008), color: 'iron', surface: 'metal' },
      { shape: 'cone', at: v(0.25, 1.09, 0), size: v(0.075, 0.07, 0.075), color: 'iron', surface: 'metal' },
      { shape: 'drum', at: v(0.25, 1.0, 0), size: v(0.055, 0.075, 0.055), color: 'glass', surface: 'smooth' },
      { shape: 'drum', at: v(0.25, 0.915, 0), size: v(0.066, 0.016, 0.066), color: 'iron', surface: 'metal' },
      { shape: 'box', at: v(-0.26, 0.15, 0.18), size: v(0.15, 0.14, 0.09), color: 'pack', surface: 'leather', yaw: 28, roll: 12 },
      { shape: 'drum', at: v(-0.2, 0.08, -0.24), size: v(0.07, 0.19, 0.07), color: 'roll', surface: 'cloth', tilt: 90 },
    ],
  },
  trailMarkDown: {
    ppm: 24,
    vary: 0.12,
    colors: { stone: ['#7c7a76', '#8a8478'], chalk: ['#f0ece0'], pole: ['#6e5234'] },
    parts: [
      flat(v(0, 0.055, 0), v(0.2, 0.055, 0.18), 12),
      { ...flat(v(0.26, 0.06, 0.16), v(0.16, 0.045, 0.14), -30), tilt: 14 },
      { ...flat(v(-0.24, 0.05, -0.2), v(0.13, 0.045, 0.12), 50), roll: 12 },
      { shape: 'drum', at: v(0.02, 0.2, 0.05), size: v(0.024, 0.3, 0.024), color: 'pole', surface: 'wood', tilt: 66 },
      { shape: 'box', at: v(-0.16, 0.16, -0.1), size: v(0.3, 0.05, 0.022), color: 'chalk', surface: 'smooth', tilt: -24, yaw: 20 },
      { shape: 'box', at: v(0.1, 0.05, -0.2), size: v(0.13, 0.04, 0.022), color: 'chalk', surface: 'smooth', yaw: 40 },
    ],
  },
};
