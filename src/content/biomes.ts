import type { BiomeDef, BiomeWeights } from '../types';

/**
 * Kinds of landscape. Each point of land takes the first biome (in this order) whose `when` fits
 * its height and moisture. A biome says what its ground is, which trees grow and how thickly, what
 * is scattered about, and how it looks from far away. A new landscape is a new entry here.
 */
export const BIOMES: Record<string, BiomeDef> = {
  ocean: { name: 'sea', when: { below: 0 }, ground: 'water', roads: false, far: [30, 70, 100], map: [34, 70, 104] },
  beach: { name: 'beach', when: { below: 2.2 }, ground: 'sand', roads: false, bareSlopes: false, far: [198, 184, 138], map: [196, 182, 136] },
  // The far countries (content/countries.ts): bare peaks over pine woods, and dunes among dry red-rock country.
  peaks: {
    name: 'mountain peaks',
    air: { count: 420, colour: [240, 246, 252], alpha: 0.75, drift: [2.2, 0.8, -0.35], box: 24, size: 1 },
    when: { country: 'mountains', above: 145 },
    ground: 'snow',
    patches: [{ tile: 'gravel', salt: 540, scale: 34, above: 0.7 }],
    scatter: [{ tile: 'snowBoulder', chance: 0.012 }, { tile: 'rock', chance: 0.004 }, { tile: 'cairn', chance: 0.0008 }],
    far: [220, 228, 240],
    map: [214, 226, 240],
    surfaceFog: 0.8,
    mood: { wind: 1, moor: 0.3 },
  },
  pineWoods: {
    name: 'snowy pine woods',
    air: { count: 240, colour: [236, 242, 250], alpha: 0.65, drift: [0.5, 0.2, -0.4], box: 22, size: 1 },
    when: { country: 'mountains' },
    ground: 'snow',
    trees: { tile: 'pine', density: 0.045, mix: [{ tile: 'deadTree', share: 0.06 }] },
    scatter: [{ tile: 'snowBoulder', chance: 0.007 }, { tile: 'log', chance: 0.002 }, { tile: 'stump', chance: 0.002 }],
    far: [178, 196, 206],
    map: [172, 192, 206],
    canopy: 70,
    mood: { moor: 0.6, wind: 0.4 },
  },
  dunes: {
    name: 'sand dunes',
    air: { count: 200, colour: [236, 214, 160], alpha: 0.5, drift: [1.6, 0.6, 0.1], box: 28, size: 1 },
    when: { country: 'desert', drier: 0.12 },
    ground: 'sand',
    scatter: [{ tile: 'dryBones', chance: 0.0014 }, { tile: 'redOutcrop', chance: 0.0006 }],
    far: [214, 190, 138],
    map: [224, 198, 144],
    surfaceFog: 0.1,
    mood: { plains: 0.7, wind: 0.6 },
  },
  drylands: {
    name: 'dry red-rock country',
    air: { count: 160, colour: [222, 184, 130], alpha: 0.45, drift: [1.1, 0.4, 0.1], box: 28, size: 1 },
    when: { country: 'desert' },
    ground: 'sand',
    trees: { tile: 'thornTree', density: 0.008, mix: [{ tile: 'deadTree', share: 0.2 }] },
    patches: [{ tile: 'gravel', salt: 547, scale: 26, above: 0.66 }],
    scatter: [{ tile: 'redOutcrop', chance: 0.0035 }, { tile: 'rock', chance: 0.007 }, { tile: 'dryBones', chance: 0.0008 }],
    far: [196, 164, 116],
    map: [206, 170, 122],
    surfaceFog: 0.1,
    mood: { plains: 1, wind: 0.3 },
  },
  snow: {
    name: 'snowfields',
    air: { count: 260, colour: [235, 240, 250], alpha: 0.7, drift: [0.8, 0.3, -0.5], box: 22, size: 1 },
    when: { colder: 0.12 },
    ground: 'snow',
    // Sparse pine with the odd birch, wind-scoured boulders, and ore showing where the snow lies thin.
    trees: { tile: 'pine', density: 0.02, mix: [{ tile: 'birch', share: 0.15 }] },
    scatter: [
      { tile: 'rock', chance: 0.006 },
      { tile: 'oreOutcrop', chance: 0.0006 },
      { tile: 'crystals', chance: 0.0008 },
    ],
    far: [226, 232, 242],
    map: [226, 232, 240],
  },
  highland: {
    name: 'highlands',
    when: { above: 85 },
    ground: 'grass',
    // Pine and birch on stony ground: scree runs, boulders, bracken, and outcrops where the ore breaks the surface.
    trees: { tile: 'pine', density: 0.028, mix: [{ tile: 'deadTree', share: 0.08 }, { tile: 'birch', share: 0.15 }] },
    patches: [{ tile: 'gravel', salt: 510, scale: 30, above: 0.68 }, { tile: 'tallGrass', salt: 562, scale: 10, above: 0.66 }],
    scatter: [
      { tile: 'rock', chance: 0.016 },
      { tile: 'oreOutcrop', chance: 0.0015 },
      { tile: 'fern', chance: 0.012 },
      { tile: 'cairn', chance: 0.0015 },
      { tile: 'crystals', chance: 0.0005 },
      { tile: 'stump', chance: 0.002 },
    ],
    far: [104, 116, 82],
    map: [112, 118, 92],
    surfaceFog: 1.3,
    mood: { moor: 0.85 },
  },
  // Low, wet ground near the sea: sedge with sunken pools of peat and a few bushes.
  marsh: {
    name: 'marsh',
    air: { count: 120, colour: [190, 210, 170], alpha: 0.4, drift: [0.1, 0.05, 0.15], box: 20, size: 1 },
    when: { below: 14, wetter: 0.6 },
    ground: 'sedge',
    trees: { tile: 'willow', density: 0.01, mix: [{ tile: 'oak', share: 0.25 }] },
    patches: [
      { tile: 'peat', salt: 500, scale: 40, above: 0.6 },
      // Mud flats, where the clay is.
      { tile: 'mud', salt: 520, scale: 24, above: 0.68 },
    ],
    scatter: [
      { tile: 'bush', chance: 0.026 },
      { tile: 'berryBush', chance: 0.004 },
      { tile: 'nightshade', chance: 0.0025 },
      { tile: 'reeds', chance: 0.07 },
      { tile: 'mushrooms', chance: 0.008 },
      { tile: 'log', chance: 0.003 },
    ],
    far: [74, 100, 60],
    map: [70, 98, 74],
    surfaceFog: 2.4,
    mood: { murk: 0.55 },
  },
  forest: {
    name: 'forest',
    air: { count: 160, colour: [236, 222, 150], alpha: 0.55, drift: [0.15, 0.1, 0.12], box: 24, size: 1 },
    when: { wetter: 0.56 },
    ground: 'grass',
    // Thin enough to walk between and to draw: a woodland patch peaks near one tile in ten.
    trees: { tile: 'oak', density: 0.06, mix: [{ tile: 'birch', share: 0.25 }] },
    // Old woods: thick undergrowth, deadfall, and mushrooms in the leaf litter.
    patches: [{ tile: 'tallGrass', salt: 561, scale: 9, above: 0.67 }],
    scatter: [
      { tile: 'bush', chance: 0.038 },
      { tile: 'berryBush', chance: 0.012 },
      { tile: 'fern', chance: 0.07 },
      { tile: 'mushrooms', chance: 0.014 },
      { tile: 'log', chance: 0.009 },
      { tile: 'stump', chance: 0.004 },
    ],
    far: [56, 90, 42],
    map: [48, 86, 42],
    canopy: 90,
    surfaceFog: 1.4,
  },
  steppe: {
    name: 'steppe',
    air: { count: 200, colour: [214, 190, 146], alpha: 0.5, drift: [1.1, 0.4, 0.05], box: 28, size: 1 },
    when: { drier: 0.42 },
    ground: 'brush',
    // Lone wind-bent trees, scrub, stony flats where flint lies loose, and old cairns on the skyline.
    trees: { tile: 'oak', density: 0.006, mix: [{ tile: 'deadTree', share: 0.45 }] },
    patches: [{ tile: 'gravel', salt: 530, scale: 45, above: 0.72 }, { tile: 'goldGrass', salt: 563, scale: 16, above: 0.62 }],
    scatter: [
      { tile: 'bush', chance: 0.022 },
      { tile: 'berryBush', chance: 0.003 },
      { tile: 'rock', chance: 0.007 },
      { tile: 'oreOutcrop', chance: 0.0003 },
      { tile: 'cairn', chance: 0.0008 },
    ],
    far: [150, 136, 82],
    map: [160, 144, 90],
    surfaceFog: 0.35,
    mood: { plains: 0.85, wind: 0.15 },
  },
  meadow: {
    name: 'meadow',
    air: { count: 140, colour: [250, 236, 170], alpha: 0.5, drift: [0.3, 0.2, 0.1], box: 26, size: 1 },
    when: {},
    ground: 'grass',
    trees: { tile: 'oak', density: 0.025, mix: [{ tile: 'birch', share: 0.3 }] },
    patches: [{ tile: 'tallGrass', salt: 560, scale: 13, above: 0.64 }],
    scatter: [
      { tile: 'bush', chance: 0.004 },
      { tile: 'berryBush', chance: 0.002 },
      { tile: 'rock', chance: 0.002 },
      { tile: 'flowers', chance: 0.035 },
      { tile: 'stump', chance: 0.001 },
    ],
    far: [82, 124, 54],
    map: [92, 132, 62],
  },
};

/** A thing's weight in this biome (1 when it names none). */
export function biomeShare(w: BiomeWeights | undefined, biome: string): number {
  return w ? (w.weights[biome] ?? w.elsewhere ?? 1) : 1;
}
/** The most any biome scales it: more than this it can never be, wherever it stands. */
export function biomeTop(w: BiomeWeights | undefined): number {
  return w ? Math.max(w.elsewhere ?? 1, ...Object.values(w.weights)) : 1;
}
