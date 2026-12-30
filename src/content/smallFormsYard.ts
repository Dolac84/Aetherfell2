// Yard things grown from parts: haystacks, wheat and shoots in the fields, woodpiles and wells (merged into smallForms.ts)
import type { ArtDef, ArtId } from '../types';
import { BARK_BROWN, STONE_GREY } from './forms';

export const YARD_FORMS: Record<ArtId, ArtDef> = {
  /** A grave by a town: a long mound of turned earth, a wooden marker or a small headstone at its head, flowers on some. */
  grave: {
    ppm: 16,
    still: true,
    colors: { earth: ['#5a4632', '#4e3c2a', '#614a34'], wood: ['@plank'], stone: STONE_GREY, flower: ['#d8c060', '#c87890', '#e8e0d0'] },
    features: { stone: 0.45, flowers: 0.4 },
    variants: 6,
    vary: 0.08,
    build: { tall: [0.9, 1.1], wide: [0.9, 1.1] },
    parts: [
      { shape: 'ball', align: true, size: [0.9, 0.16, 0.4], lift: -0.06, color: 'earth', surface: 'stone', shade: 0.1 },
      { shape: 'box', feature: '!stone', at: [-0.85, 0.42, 0], size: [0.04, 0.42, 0.04], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: '!stone', at: [-0.85, 0.62, 0], size: [0.035, 0.035, 0.2], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: 'stone', at: [-0.85, 0.3, 0], size: [0.06, 0.3, 0.24], color: 'stone', surface: 'stone', shade: 0.1 },
      { shape: 'ball', feature: 'flowers', count: [2, 4], size: [0.05, 0.04, 0], spread: [0.15, 0.4], raise: 0.12, color: 'flower', surface: 'leaves' },
    ],
  },
  /** Ripe wheat standing in its row: a thick stand of golden stalks, each with a bearded ear, a few bent over. */
  wheat: {
    ppm: 14,
    colors: { stalk: ['#c8a850', '#d4b45a', '#b8983e'], ear: ['#d8b860', '#c8a44a', '#e0c46a'] },
    features: { bent: 0.5 },
    views: 1,
    variants: 6,
    vary: 0.15,
    parts: [
      { shape: 'cone', count: [14, 22], size: [0.012, [0.85, 1.1], 0], spread: [0, 0.48], lean: [0, 10], color: 'stalk', surface: 'leaves', shade: 0.12,
        children: [{ shape: 'ball', size: [0.035, [0.1, 0.14], 0], lift: -0.45, color: 'ear', shade: 0.1 }] },
      { shape: 'cone', feature: 'bent', count: [2, 5], size: [0.012, [0.7, 0.9], 0], spread: [0.1, 0.45], lean: [25, 45], color: 'stalk', surface: 'leaves',
        children: [{ shape: 'ball', size: [0.035, [0.1, 0.13], 0], lift: -0.45, color: 'ear' }] },
    ],
  },
  /** Young green shoots in a furrow. */
  sprouts: {
    ppm: 16,
    colors: { leaf: ['#6a9a3a', '#7aaa44', '#5a8a34'] },
    views: 1,
    variants: 4,
    vary: 0.2,
    parts: [{ shape: 'cone', count: [10, 16], size: [0.012, [0.12, 0.25], 0], spread: [0, 0.48], lean: [0, 30], color: 'leaf', surface: 'leaves', shade: 0.1 }],
  },
  /** A haystack, round and thatched, with a peaked top. */
  haystack: {
    ppm: 12,
    still: true,
    colors: { hay: ['@hay'], old: ['#8a7a4a', '#7a6c44'], wood: ['@plank'], rope: ['#9a865a'] },
    features: { pole: 0.5, tied: 0.4, weathered: 0.35 },
    views: 8,
    variants: 6,
    vary: 0.12,
    build: { tall: [0.85, 1.2], wide: [0.85, 1.1] },
    parts: [
      { shape: 'ball', size: [[0.9, 1.05], [0.75, 0.9], 0], lift: -0.3, color: 'hay', surface: 'thatch', children: [{ shape: 'cone', size: [[0.5, 0.65], [0.7, 0.9], 0], lift: -0.45, color: 'hay', surface: 'thatch' }] },
      // A rain-greyed cap, a pole up through the middle, a rope round the waist; loose wisps at the foot.
      { shape: 'cone', feature: 'weathered', size: [[0.55, 0.65], [0.55, 0.7], 0], raise: [1.05, 1.15], color: 'old', surface: 'thatch' },
      { shape: 'drum', feature: 'pole', size: [0.03, [0.95, 1.05], 0], color: 'wood', surface: 'wood' },
      { shape: 'drum', feature: 'tied', align: true, size: [[0.98, 1.0], 0.025, 0], raise: 0.55, color: 'rope', surface: 'thatch' },
      { shape: 'cone', count: [4, 7], size: [0.05, [0.2, 0.35], 0], spread: [0.85, 0.95], lean: [55, 80], color: 'hay', surface: 'leaves' },
    ],
  },
  /** Split logs stacked side by side. */
  woodpile: {
    ppm: 14,
    still: true,
    colors: { bark: BARK_BROWN, cut: ['#b89a6c', '#a88a5c'], wood: ['@plank'], iron: ['@iron'] },
    features: { stakes: 0.5, covered: 0.3, block: 0.35 },
    variants: 6,
    vary: 0.1,
    build: { tall: [0.8, 1.15], wide: [0.85, 1.15] },
    parts: [
      // Stakes holding the ends, boards laid over the top against the rain, a chopping block beside it.
      { shape: 'box', feature: 'stakes', at: [0, 0.5, 0.66], size: [0.035, 0.5, 0.035], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: 'stakes', at: [0, 0.5, -0.66], size: [0.035, 0.5, 0.035], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: 'covered', at: [0, 1.0, 0], roll: 4, size: [0.24, 0.02, 0.72], color: 'wood', surface: 'wood' },
      { shape: 'drum', feature: 'block', at: [0.55, 0.2, 0.4], size: [0.18, 0.2, 0.18], color: 'bark', surface: 'bark' },
      { shape: 'drum', feature: 'block', at: [0.55, 0.405, 0.4], size: [0.17, 0.008, 0.17], color: 'cut', surface: 'wood' },
      {
        shape: 'ball',
        count: [7, 11],
        around: false,
        size: [[0.1, 0.14], [0.55, 0.7], 0],
        offset: [0, [0.1, 0.75], [-0.55, 0.55]],
        lean: 90,
        turn: [-6, 6],
        lift: -0.62,
        color: 'bark',
        surface: 'wood',
        shade: 0.1,
      },
    ],
  },
  /**
   * A village well: a round shaft of coursed stone with a coping rim, two posts carrying a windlass with its rope
   * and crank, a bucket on the rim or hung up, and on most a gabled roof of shingles or thatch.
   */
  well: {
    ppm: 16,
    still: true,
    colors: { stone: STONE_GREY, cap: ['#8a8680', '#7a766e', '#96928a'], wood: ['@plank'], roof: ['#6a4a34', '#7a3e2e', '#5e5a52', '#4a3a2c'], thatch: ['@hay'], rope: ['#b09a6a', '#9a865a'], iron: ['@iron'], moss: ['@moss'] },
    features: { roof: 0.75, thatched: 0.35, hung: 0.5, moss: 0.4 },
    variants: 4,
    vary: 0.06,
    build: { tall: [0.92, 1.1], wide: [0.9, 1.08] },
    parts: [
      // The shaft: a solid drum, coursed stones round it (each course turned half a stone), a dark hole under the coping.
      { shape: 'drum', align: true, size: [0.6, 0.34, 0], color: 'stone', surface: 'stone' },
      { shape: 'box', count: [11, 13], size: [0.07, [0.08, 0.1], [0.15, 0.19]], spread: 0.6, color: 'stone', surface: 'stone', shade: 0.14 },
      { shape: 'box', count: [11, 13], size: [0.07, [0.08, 0.1], [0.15, 0.19]], spread: 0.6, raise: 0.22, turn: 15, color: 'stone', surface: 'stone', shade: 0.14 },
      { shape: 'box', count: [11, 13], size: [0.07, [0.08, 0.1], [0.15, 0.19]], spread: 0.6, raise: 0.44, color: 'stone', surface: 'stone', shade: 0.14 },
      { shape: 'drum', align: true, size: [0.68, 0.05, 0], raise: 0.66, color: 'cap', surface: 'stone' },
      { shape: 'drum', align: true, size: [0.5, 0.012, 0], raise: 0.755, color: '#10161c' },
      { shape: 'ball', feature: 'moss', count: [3, 5], size: [[0.1, 0.16], [0.07, 0.1], 0], spread: 0.62, lift: -0.04, color: 'moss', surface: 'leaves' },
      // Two posts on the rim; taller when they carry a roof.
      { shape: 'box', feature: 'roof', at: [0, 1.29, 0.58], size: [0.055, 0.58, 0.055], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: 'roof', at: [0, 1.29, -0.58], size: [0.055, 0.58, 0.055], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: '!roof', at: [0, 1.12, 0.58], size: [0.055, 0.42, 0.055], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: '!roof', at: [0, 1.12, -0.58], size: [0.055, 0.42, 0.055], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: '!roof', at: [0, 1.56, 0], size: [0.05, 0.04, 0.66], color: 'wood', surface: 'wood' },
      // The windlass: an axle between the posts, a drum wound with rope, and the crank out past one post.
      { shape: 'drum', at: [0, 1.38, 0], roll: 90, size: [0.025, 0.6, 0.025], color: 'wood', surface: 'wood' },
      { shape: 'drum', at: [0, 1.38, 0], roll: 90, size: [0.085, 0.24, 0.085], color: 'wood', surface: 'wood' },
      { shape: 'drum', at: [0, 1.38, 0], roll: 90, size: [0.092, 0.16, 0.092], color: 'rope', surface: 'thatch' },
      { shape: 'box', at: [0.07, 1.33, -0.68], size: [0.02, 0.09, 0.02], color: 'iron', surface: 'metal' },
      { shape: 'box', at: [0.07, 1.25, -0.74], size: [0.015, 0.015, 0.07], color: 'iron', surface: 'metal' },
      // The rope down to a bucket hung over the hole, or a short end and the bucket left on the rim.
      { shape: 'box', feature: 'hung', at: [0.08, 1.12, 0], size: [0.012, 0.26, 0.012], color: 'rope', surface: 'thatch' },
      { shape: 'drum', feature: 'hung', at: [0.08, 0.84, 0], size: [0.11, 0.1, 0.11], color: 'wood', surface: 'wood' },
      { shape: 'drum', feature: 'hung', at: [0.08, 0.86, 0], size: [0.115, 0.018, 0.115], color: 'iron', surface: 'metal' },
      { shape: 'box', feature: '!hung', at: [0.08, 1.24, 0], size: [0.012, 0.1, 0.012], color: 'rope', surface: 'thatch' },
      { shape: 'drum', feature: '!hung', at: [0.42, 0.87, 0.38], size: [0.11, 0.1, 0.11], color: 'wood', surface: 'wood' },
      { shape: 'drum', feature: '!hung', at: [0.42, 0.89, 0.38], size: [0.115, 0.018, 0.115], color: 'iron', surface: 'metal' },
      // The gable roof: two pitched slabs on a ridge beam, shingled or thatched.
      { shape: 'drum', feature: 'roof', at: [0, 2.08, 0], tilt: 90, size: [0.04, 0.62, 0.04], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: 'roof', at: [0, 1.86, 0.33], size: [0.66, 0.03, 0.42], roll: 36, color: 'roof', surface: 'wood' },
      { shape: 'box', feature: 'roof', at: [0, 1.86, -0.33], size: [0.66, 0.03, 0.42], roll: -36, color: 'roof', surface: 'wood' },
      { shape: 'box', feature: 'thatched', at: [0, 1.9, 0.33], size: [0.7, 0.06, 0.44], roll: 36, color: 'thatch', surface: 'thatch' },
      { shape: 'box', feature: 'thatched', at: [0, 1.9, -0.33], size: [0.7, 0.06, 0.44], roll: -36, color: 'thatch', surface: 'thatch' },
    ],
  },
};
