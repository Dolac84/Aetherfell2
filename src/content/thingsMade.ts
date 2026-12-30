// Things you make and haul: a storage crate carried in both hands, a handcart hitched behind you (merged into THINGS), and the cart's picture
import type { ArtDef, ArtId, ThingDef, ThingId } from '../types';

const STACK = [{ from: 0, as: 'woodstackBare' }, { from: 1, as: 'woodstackLow' }, { from: 8, as: 'woodstack' }] as const;

export const MADE_THINGS: Record<ThingId, ThingDef> = {
  /** Lifted full (F) and set down anywhere; what is inside stays inside. */
  storeCrate: {
    name: 'storage crate',
    body: { radius: 0.4, height: 0.8, mass: 26, solid: true },
    material: 'wood',
    health: { hp: 30, armor: 0 },
    carry: true,
    store: { slots: 16 },
    sprite: 'crate',
  },
  /** A chest you made: the ruins' look, but it keeps what you put in and holds no luck of its own. Too heavy to lift. */
  homeChest: {
    name: 'chest',
    body: { radius: 0.45, height: 0.7, mass: 80, solid: true },
    material: 'wood',
    health: { hp: 60, armor: 2 },
    store: { slots: 24 },
    sprite: 'chest',
  },
  /** A place's common store: its farmers carry their grain in, its sellers fetch their stock out, raiders and thieves empty it. */
  storehouse: {
    name: 'common store',
    body: { radius: 0.8, height: 1.4, mass: 400, solid: true },
    material: 'wood',
    health: { hp: 120, armor: 2 },
    store: { slots: 60, common: true },
    sprite: 'grainBin',
  },
  /** A household's firewood by the wall, as high as it is: you can see from the road who will not make it to spring. */
  woodstack: {
    name: 'woodpile',
    body: { radius: 0.6, height: 1.1, mass: 300, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 60, armor: 0 },
    store: { slots: 6, holds: 'wood', shows: STACK },
    sprite: 'woodstack',
  },
  /** The same with little left. */
  woodstackLow: {
    name: 'low woodpile',
    body: { radius: 0.6, height: 0.6, mass: 300, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 60, armor: 0 },
    store: { slots: 6, holds: 'wood', shows: STACK },
    sprite: 'woodstackLow',
  },
  /** The same with nothing but the stakes, the block and the axe. */
  woodstackBare: {
    name: 'bare woodpile',
    body: { radius: 0.6, height: 0.6, mass: 300, solid: true, anchored: true },
    material: 'wood',
    health: { hp: 60, armor: 0 },
    store: { slots: 6, holds: 'wood', shows: STACK },
    sprite: 'woodstackBare',
  },
  /** Hitched behind you (F) it rolls after you; mud, sand and snow drag, stairs and walls stop it. */
  handcart: {
    name: 'handcart',
    body: { radius: 0.55, height: 0.9, mass: 70, solid: true },
    material: 'wood',
    health: { hp: 60, armor: 0 },
    store: { slots: 40 },
    hitch: { gap: 1.7, drag: 0.004, loose: 5 },
    sprite: 'handcart',
  },
};

/** Split logs laid along the stack, `rows` of them high; stakes at the ends, a chopping block with the axe in it before them. */
const stack = (rows: number): ArtDef => ({
  ppm: 20,
  variants: 4,
  vary: 0.07,
  colors: { bark: ['#5c4430', '#6a4e36', '#4e3a2a'], cut: ['#b89a6c', '#a88a5c', '#c4a878'], wood: ['@plank'], iron: ['#5a5a62', '#4a4a50'] },
  features: { covered: 0.45 },
  parts: [
    { shape: 'box', at: [-0.05, 0.55, 0.68], size: [0.035, 0.55, 0.035], color: 'wood', surface: 'wood', mirror: true },
    { shape: 'box', at: [-0.05, 0.05, 0], size: [0.2, 0.03, 0.7], color: 'wood', surface: 'wood' },
    ...Array.from({ length: rows }, (_, r) => Array.from({ length: r % 2 ? 5 : 6 }, (_u, k) => {
      const at = [0, 0.17 + r * 0.17, (k - (r % 2 ? 2 : 2.5)) * 0.21] as [number, number, number];
      return [
        { shape: 'drum' as const, at, size: [0.1, 0.28, 0.1] as [number, number, number], tilt: 90, color: 'bark', surface: 'bark' as const },
        { shape: 'drum' as const, at: [at[0] + 0.285, at[1], at[2]] as [number, number, number], size: [0.085, 0.008, 0.085] as [number, number, number], tilt: 90, color: 'cut', surface: 'wood' as const },
      ];
    })).flat(2),
    ...(rows > 3 ? [{ shape: 'box' as const, feature: 'covered', at: [0, 0.17 + rows * 0.17 + 0.02, 0] as [number, number, number], roll: 3, size: [0.34, 0.02, 0.74] as [number, number, number], color: 'wood', surface: 'wood' as const }] : []),
    { shape: 'drum', at: [0.62, 0.17, -0.35], size: [0.16, 0.17, 0.16], color: 'bark', surface: 'bark' },
    { shape: 'drum', at: [0.62, 0.345, -0.35], size: [0.15, 0.008, 0.15], color: 'cut', surface: 'wood' },
    { shape: 'box', at: [0.62, 0.55, -0.35], tilt: 24, size: [0.018, 0.22, 0.018], color: 'wood', surface: 'wood' },
    { shape: 'box', at: [0.55, 0.4, -0.35], tilt: 24, size: [0.08, 0.05, 0.018], color: 'iron', surface: 'metal' },
  ],
});

export const MADE_ART: Record<ArtId, ArtDef> = {
  woodstack: stack(5),
  woodstackLow: stack(2),
  woodstackBare: stack(0),
  grainBin: {
    ppm: 20,
    variants: 2,
    vary: 0.06,
    colors: { wood: ['@plank'], lid: ['@plank'], iron: ['#3a3a40', '#4a4440'], sack: ['#c8b088', '#b8a070'] },
    parts: [
      { shape: 'box', at: [0, 0.62, 0], size: [0.72, 0.6, 0.55], color: 'wood', surface: 'wood' },
      { shape: 'box', at: [0, 1.25, 0], size: [0.78, 0.05, 0.6], color: 'lid', surface: 'wood' },
      { shape: 'box', at: [0, 0.3, 0], size: [0.74, 0.03, 0.57], color: 'iron', surface: 'metal' },
      { shape: 'box', at: [0, 0.95, 0], size: [0.74, 0.03, 0.57], color: 'iron', surface: 'metal' },
      { shape: 'box', at: [0.66, 0.08, 0.5], size: [0.06, 0.08, 0.06], color: 'wood', surface: 'wood', mirror: true },
      { shape: 'box', at: [-0.66, 0.08, 0.5], size: [0.06, 0.08, 0.06], color: 'wood', surface: 'wood', mirror: true },
      { shape: 'ball', at: [0.3, 1.42, 0.1], size: [0.22, 0.16, 0.2], color: 'sack', surface: 'cloth' },
      { shape: 'ball', at: [-0.25, 1.4, -0.15], size: [0.2, 0.14, 0.18], color: 'sack', surface: 'cloth' },
    ],
  },
  handcart: {
    ppm: 20,
    variants: 2,
    vary: 0.05,
    colors: { wood: ['@plank'], slat: ['@plank'], iron: ['#3a3a40', '#4a4440'] },
    parts: [
      { shape: 'box', at: [0, 0.45, 0], size: [0.55, 0.05, 0.35], color: 'wood', surface: 'wood' },
      { shape: 'box', at: [0, 0.6, 0.33], size: [0.55, 0.12, 0.025], color: 'slat', surface: 'wood', mirror: true },
      { shape: 'box', at: [0.53, 0.6, 0], size: [0.025, 0.12, 0.33], color: 'slat', surface: 'wood' },
      { shape: 'box', at: [-0.53, 0.6, 0], size: [0.025, 0.12, 0.33], color: 'slat', surface: 'wood' },
      { shape: 'drum', at: [0, 0.3, 0.41], size: [0.3, 0.03, 0.3], roll: 90, color: 'wood', surface: 'wood', mirror: true },
      { shape: 'drum', at: [0, 0.3, 0.43], size: [0.31, 0.015, 0.31], roll: 90, color: 'iron', surface: 'metal', mirror: true },
      { shape: 'ball', at: [0, 0.3, 0.46], size: [0.05, 0.05, 0.05], color: 'iron', surface: 'metal', mirror: true },
      { shape: 'box', at: [0.85, 0.5, 0.24], size: [0.35, 0.025, 0.025], color: 'wood', surface: 'wood', mirror: true },
      { shape: 'box', at: [-0.48, 0.22, 0.26], size: [0.025, 0.2, 0.025], color: 'wood', surface: 'wood', mirror: true },
    ],
  },
};
