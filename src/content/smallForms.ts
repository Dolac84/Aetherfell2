// Bushes, rocks, plants and rubble grown from parts, like trees (forms.ts); yard things are in smallFormsYard.ts
import type { ArtDef, ArtId } from '../types';
import { stones, BARK_BROWN, LEAF_GREEN, STONE_GREY } from './forms';
import { YARD_FORMS } from './smallFormsYard';

/** Smaller world objects: same growth rules and helpers as the trees in forms.ts. A tile names one in `sprite`. */
export const SMALL_FORMS: Record<ArtId, ArtDef> = {
  bush: {
    still: true,
    ppm: 14,
    colors: { leaf: LEAF_GREEN, bloom: ['#f0e8e0', '#e8a0c0', '#f0d050'], twig: BARK_BROWN },
    turns: { leaf: 'undergrowth', bloom: 'blossom' },
    features: { blossom: 0.3 },
    build: { tall: [0.7, 1.3], wide: [0.8, 1.2] },
    views: 1,
    vary: 0.2,
    variants: 6,
    parts: [
      {
        shape: 'ball',
        count: [3, 6],
        size: [[0.35, 0.55], [0.3, 0.45], 0],
        spread: [0.15, 0.5],
        lift: -0.12,
        color: 'leaf',
        surface: 'leaves',
        shade: 0.12,
        children: [
          { shape: 'ball', feature: 'blossom', count: [3, 6], size: [0.045, 0.035, 0], spread: [0.15, 0.4], lift: -0.12, color: 'bloom', shade: 0.1 },
        ],
      },
      { shape: 'cone', count: [6, 10], size: [[0.02, 0.03], [0.45, 0.75], 0], spread: [0.05, 0.3], lean: [10, 50], color: 'twig', surface: 'bark' },
    ],
  },
  /** Hung thick with fruit when the year brings it. */
  berryBush: {
    still: true,
    ppm: 14,
    colors: { leaf: LEAF_GREEN, berry: ['#a02a3a', '#3a3a8a', '#c04020'], bloom: ['#f0e8e0', '#e8a0c0', '#f0d050'], twig: BARK_BROWN },
    turns: { leaf: 'undergrowth', berry: 'fruit', bloom: 'blossom' },
    features: { berries: 1, blossom: 1 },
    build: { tall: [0.7, 1.3], wide: [0.8, 1.2] },
    views: 1,
    vary: 0.2,
    variants: 6,
    parts: [
      {
        shape: 'ball',
        count: [3, 6],
        size: [[0.35, 0.55], [0.3, 0.45], 0],
        spread: [0.15, 0.5],
        lift: -0.12,
        color: 'leaf',
        surface: 'leaves',
        shade: 0.12,
        children: [
          { shape: 'ball', feature: 'berries', count: [4, 7], size: [0.05, 0.05, 0.05], spread: [0.2, 0.4], lift: -0.25, color: 'berry' },
          { shape: 'ball', feature: 'blossom', count: [3, 6], size: [0.045, 0.035, 0], spread: [0.15, 0.4], lift: -0.12, color: 'bloom', shade: 0.1 },
        ],
      },
      { shape: 'cone', count: [6, 10], size: [[0.02, 0.03], [0.45, 0.75], 0], spread: [0.05, 0.3], lean: [10, 50], color: 'twig', surface: 'bark' },
    ],
  },
  /** A boulder: a big rounded stone with a few broken chunks against it, maybe mossy on top. */
  boulder: {
    still: true,
    ppm: 12,
    colors: { stone: STONE_GREY, moss: ['@moss'], lichen: ['#b8b070', '#c8c0a0', '#a8a050'] },
    features: { moss: 0.4, lichen: 0.45 },
    build: { tall: [0.7, 1.25], wide: [0.85, 1.25] },
    vary: 0.2,
    variants: 8,
    parts: [
      {
        shape: 'ball',
        size: [[0.7, 1.0], [0.55, 0.75], [0.6, 0.9]],
        lean: [0, 12],
        lift: -0.2,
        color: 'stone',
        surface: 'stone',
        children: [
          { shape: 'ball', feature: 'moss', size: [[0.45, 0.6], [0.12, 0.18], [0.4, 0.55]], on: 'top', lift: -0.3, color: 'moss', surface: 'leaves' },
          { shape: 'ball', feature: 'lichen', on: 'along', along: [0.3, 0.8], count: [3, 6], size: [[0.08, 0.14], 0.02, 0], spread: [0.55, 0.7], lean: [50, 80], color: 'lichen', surface: 'fur' },
        ],
      },
      stones([1, 3], [0.25, 0.45], [0.6, 1.0]),
    ],
  },
  /** A weathered outcrop stained green with copper and streaked rust-red with iron: ore close under the turf. */
  oreOutcrop: {
    still: true,
    ppm: 12,
    colors: { stone: STONE_GREY, verdigris: ['#4e8a72', '#5f9c80', '#3f7a64'], rust: ['#9a5428', '#b0682e', '#86482a'] },
    features: { verdigris: 0.8, rust: 0.6 },
    build: { tall: [0.8, 1.2], wide: [1, 1.4] },
    vary: 0.25,
    variants: 6,
    parts: [
      {
        shape: 'ball',
        size: [[0.75, 1.0], [0.6, 0.8], [0.65, 0.9]],
        lean: [0, 18],
        lift: -0.2,
        color: 'stone',
        surface: 'stone',
        children: [
          { shape: 'ball', feature: 'verdigris', on: 'along', along: [0.2, 0.9], count: [4, 8], size: [[0.1, 0.2], 0.03, 0], spread: [0.5, 0.75], lean: [40, 80], color: 'verdigris', surface: 'stone' },
          { shape: 'ball', feature: 'rust', on: 'along', along: [0.1, 0.6], count: [2, 5], size: [[0.06, 0.12], 0.02, 0], spread: [0.5, 0.7], lean: [60, 90], color: 'rust', surface: 'stone' },
        ],
      },
      stones([2, 4], [0.25, 0.45], [0.6, 1.1]),
    ],
  },
  /** A tall standing stone, leaning a little, its runes glowing faintly. */
  standingStone: {
    still: true,
    ppm: 12,
    colors: { stone: ['#6e7078', '#787a80', '#666870'], rune: ['#6edcd2', '#8ab4f0'], lichen: ['#b8b070', '#a8a050'] },
    features: { lichen: 0.5 },
    variants: 5,
    vary: 0.08,
    parts: [
      {
        shape: 'box',
        size: [[0.38, 0.5], [1.5, 1.7], [0.22, 0.3]],
        lean: [0, 6],
        lift: -0.1,
        color: 'stone',
        surface: 'stone',
        children: [
          { shape: 'box', on: 'along', along: [0.45, 0.85], count: [2, 3], size: [0.16, 0.03, 0.02], raise: 0, offset: [0, 0, [0.24, 0.3]], around: false, color: 'rune', surface: 'glow' },
          { shape: 'ball', feature: 'lichen', on: 'along', along: [0.05, 0.5], count: [2, 4], size: [[0.08, 0.14], [0.06, 0.1], 0.02], spread: 0.3, color: 'lichen', surface: 'fur' },
        ],
      },
      stones([0, 2], [0.15, 0.25], [0.5, 0.8]),
    ],
  },
  /** A fallen log in the grass, with a stub of a branch and a ring of moss. */
  log: {
    still: true,
    ppm: 12,
    colors: { bark: BARK_BROWN, moss: ['@moss'], fungus: ['#c8b090', '#a87a4a', '#d8c8a8'] },
    features: { moss: 0.5, fungus: 0.3 },
    variants: 6,
    vary: 0.15,
    parts: [
      {
        shape: 'ball',
        size: [[0.26, 0.34], [1.1, 1.6], 0],
        around: false,
        raise: [0.2, 0.28],
        lean: [86, 92],
        lift: -1.3,
        color: 'bark',
        surface: 'bark',
        children: [
          { shape: 'cone', on: 'along', along: [0.3, 0.7], size: [0.06, [0.4, 0.7], 0], lean: [50, 80], color: 'bark', surface: 'bark' },
          { shape: 'ball', feature: 'moss', on: 'along', along: [0.4, 0.6], size: [[0.25, 0.32], 0.3, [0.25, 0.32]], lean: 90, lift: -0.3, color: 'moss', surface: 'leaves' },
          { shape: 'ball', feature: 'fungus', on: 'along', along: [0.2, 0.8], count: [2, 4], size: [[0.06, 0.1], 0.025, 0], spread: 0.3, color: 'fungus', shade: 0.12 },
        ],
      },
    ],
  },
  /** An old stump: sawn flat (pale rings on top) or snapped jagged, roots reaching out, maybe moss or shelf fungus. */
  stump: {
    still: true,
    ppm: 16,
    colors: { bark: BARK_BROWN, cut: ['#b89a6c', '#a88a5c', '#8a7454'], moss: ['@moss'], fungus: ['#c8b090', '#a87a4a', '#d8c8a8'] },
    features: { sawn: 0.55, moss: 0.35, fungus: 0.3 },
    views: 1,
    variants: 6,
    vary: 0.2,
    parts: [
      { shape: 'drum', size: [[0.26, 0.36], [0.18, 0.3], 0], lift: -0.04, color: 'bark', surface: 'bark', children: [
        { shape: 'drum', feature: 'sawn', on: 'top', align: true, size: [0.24, 0.012, 0], lift: -0.01, color: 'cut', surface: 'wood' },
        { shape: 'cone', feature: '!sawn', count: [3, 5], size: [[0.07, 0.11], [0.12, 0.3], 0], spread: [0.12, 0.22], lean: [0, 18], lift: -0.05, color: 'bark', surface: 'bark' },
        { shape: 'ball', feature: 'fungus', on: 'along', along: [0.3, 0.8], count: [2, 4], size: [[0.06, 0.1], 0.025, 0], spread: 0.3, color: 'fungus', shade: 0.12 },
        { shape: 'ball', feature: 'moss', on: 'along', along: [0.1, 0.3], size: [[0.3, 0.38], 0.12, 0], color: 'moss', surface: 'leaves' },
      ] },
      { shape: 'cone', count: [3, 6], size: [[0.08, 0.13], [0.45, 0.7], 0], lean: [72, 84], lift: -0.12, color: 'bark', surface: 'bark' },
    ],
  },
  /** Fronds of fern arching out of the forest floor. */
  fern: {
    still: true,
    ppm: 16,
    colors: { leaf: ['#4a7a34', '#568838', '#3e6e30', '#6a8a3a'] },
    turns: { leaf: 'undergrowth' },
    views: 1,
    variants: 6,
    vary: 0.25,
    parts: [{ shape: 'cone', count: [5, 9], size: [[0.07, 0.11], [0.6, 0.95], [0.02, 0.03]], lean: [35, 70], lift: -0.05, color: 'leaf', surface: 'leaves', shade: 0.12 }],
  },
  /** Low stubs where a plant was cut, a few leaves already coming. */
  cutStems: {
    still: true,
    ppm: 18,
    colors: { stem: ['#8a8a4e', '#7a7c44', '#94905a'], leaf: LEAF_GREEN },
    turns: { leaf: 'undergrowth' },
    views: 1,
    variants: 6,
    vary: 0.2,
    parts: [
      { shape: 'cone', count: [6, 10], size: [[0.014, 0.022], [0.07, 0.14], 0], spread: [0, 0.35], lean: [0, 18], color: 'stem', shade: 0.12 },
      { shape: 'cone', count: [1, 3], size: [0.03, [0.06, 0.1], 0.01], spread: [0, 0.3], lean: [20, 60], color: 'leaf', surface: 'leaves' },
    ],
  },
  /** Nightshade: dull dark leaves, small violet flowers and glossy black berries hanging in ones and twos. */
  nightshade: {
    still: true,
    ppm: 18,
    colors: { leaf: ['#2e4a34', '#365238', '#28402e'], stem: ['#4a3a4a', '#54404e'], bloom: ['#7a4ab0', '#8a5ac0'], berry: ['#1c1026', '#241432'] },
    turns: { leaf: 'undergrowth' },
    views: 1,
    variants: 6,
    vary: 0.2,
    parts: [
      {
        shape: 'cone', count: [5, 8], size: [0.018, [0.4, 0.7], 0], spread: [0, 0.3], lean: [5, 35], color: 'stem',
        children: [
          { shape: 'cone', on: 'along', along: [0.2, 0.9], count: [3, 5], size: [[0.05, 0.08], [0.12, 0.18], 0.012], lean: [50, 85], color: 'leaf', surface: 'leaves', shade: 0.14 },
          { shape: 'ball', on: 'along', along: [0.4, 0.95], count: [1, 2], size: [0.034, 0.034, 0.034], spread: [0.05, 0.1], color: 'berry', surface: 'smooth' },
          { shape: 'ball', count: [0, 1], size: [0.04, 0.026, 0], lift: -0.02, color: 'bloom' },
        ],
      },
    ],
  },
  /** A clump of mushrooms: pale stems under round caps; a few glow in the dark. */
  mushrooms: {
    still: true,
    ppm: 18,
    colors: { cap: ['#a8402e', '#8a5a36', '#d8cbb0', '#b0884a'], stem: ['#e0d6c0', '#d2c6aa'] },
    features: { glowing: 0.15, spotted: 0.3 },
    views: 1,
    variants: 6,
    vary: 0.25,
    parts: [
      {
        shape: 'cone',
        count: [2, 5],
        size: [[0.03, 0.05], [0.12, 0.3], 0],
        spread: [0.05, 0.35],
        lean: [0, 15],
        color: 'stem',
        children: [
          { shape: 'ball', feature: '!glowing', size: [[0.07, 0.14], [0.04, 0.07], 0], lift: -0.05, color: 'cap', shade: 0.1 },
          { shape: 'ball', feature: 'glowing', size: [[0.07, 0.14], [0.04, 0.07], 0], lift: -0.05, color: '#6ad0e8', surface: 'glow' },
          { shape: 'ball', feature: 'spotted', count: [2, 4], size: [0.015, 0.012, 0], spread: [0.03, 0.07], lift: -0.01, color: '#f0ece0' },
        ],
      },
    ],
  },
  /** Wild flowers: thin stems with bright heads, all one kind per patch. */
  flowers: {
    still: true,
    ppm: 18,
    colors: { stem: ['#4e7a34', '#5a8438'], bloom: ['#e8d040', '#d84a5a', '#f0f0f0', '#8a6ad8', '#e88a3a', '#e0a0c8'] },
    turns: { bloom: 'bloom', stem: 'undergrowth' },
    views: 1,
    variants: 8,
    vary: 0.2,
    parts: [
      {
        shape: 'cone',
        count: [6, 11],
        size: [0.012, [0.22, 0.45], 0],
        spread: [0, 0.45],
        lean: [0, 20],
        color: 'stem',
        children: [
          { shape: 'ball', size: [[0.035, 0.055], [0.03, 0.045], 0], lift: -0.02, color: 'bloom', shade: 0.1 },
          { shape: 'cone', on: 'along', along: [0.2, 0.6], count: [1, 2], size: [0.02, [0.06, 0.1], 0.006], lean: [40, 70], color: 'stem', surface: 'leaves' },
        ],
      },
      { shape: 'cone', count: [4, 8], size: [0.01, [0.1, 0.2], 0], spread: [0, 0.35], lean: [0, 30], color: 'stem', surface: 'leaves' },
    ],
  },
  /** Reeds and bulrushes standing in the wet. */
  reeds: {
    still: true,
    ppm: 14,
    colors: { reed: ['#7a8a4a', '#8a9a52', '#6a7e44'], head: ['#5a3a24', '#66442a'] },
    features: { rushes: 0.6 },
    views: 1,
    variants: 6,
    vary: 0.2,
    parts: [
      { shape: 'cone', count: [8, 14], size: [[0.02, 0.035], [1.0, 1.7], 0], spread: [0, 0.4], lean: [0, 14], color: 'reed', surface: 'leaves', shade: 0.1 },
      {
        shape: 'cone',
        feature: 'rushes',
        count: [2, 4],
        size: [0.015, [1.1, 1.5], 0],
        spread: [0, 0.3],
        lean: [0, 10],
        color: 'reed',
        children: [{ shape: 'ball', size: [0.04, [0.12, 0.16], 0], lift: -0.35, color: 'head' }],
      },
    ],
  },
  /** A cairn: flat stones stacked into a crooked pillar by travellers marking the way. */
  cairn: {
    still: true,
    ppm: 14,
    colors: { stone: STONE_GREY },
    variants: 6,
    vary: 0.12,
    parts: [
      { shape: 'box', size: [[0.42, 0.52], [0.13, 0.18], [0.38, 0.48]], lift: -0.04, color: 'stone', surface: 'stone', shade: 0.12, chain: { links: [4, 6], shrink: [0.8, 0.9], bend: [4, 12], step: 1 } },
      stones([2, 4], [0.12, 0.2], [0.45, 0.7]),
    ],
  },
  /** A cluster of crystals pushing out of the rock, catching the light. */
  crystals: {
    still: true,
    ppm: 14,
    colors: { gem: ['#9a6ad8', '#5ac8d8', '#d86ab0', '#7ad8a0'], stone: STONE_GREY },
    variants: 6,
    vary: 0.2,
    parts: [
      { shape: 'ball', size: [[0.4, 0.55], [0.18, 0.26], [0.35, 0.5]], lift: -0.12, color: 'stone', surface: 'stone' },
      { shape: 'cone', count: [3, 6], size: [[0.08, 0.16], [0.5, 1.3], 0], spread: [0, 0.3], lean: [0, 38], lift: -0.05, color: 'gem', surface: 'glass', shade: 0.15 },
    ],
  },
  /** Tumbled stones where a wall came down. */
  rubble: {
    still: true,
    ppm: 12,
    colors: { stone: ['#7a7a80', '#6c6c72', '#86847e'], beam: ['#3a2c20', '#2a2018', '#5a4430'], dust: ['#8a8478', '#7a7468'] },
    features: { beam: 0.4 },
    variants: 6,
    vary: 0.15,
    parts: [
      { shape: 'ball', size: [[0.5, 0.7], 0.08, 0], lift: -0.04, color: 'dust', surface: 'stone' },
      stones([4, 8], [0.18, 0.34], [0, 0.55]),
      stones([3, 6], [0.06, 0.12], [0.3, 0.8]),
      { shape: 'box', feature: 'beam', size: [0.08, [0.6, 0.9], 0.08], lean: [60, 80], lift: -0.3, color: 'beam', surface: 'wood' },
    ],
  },
  ...YARD_FORMS,
};
