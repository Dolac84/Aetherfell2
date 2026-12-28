// What makes a ship feel lived in, as art: bell, pennants, figureheads, hammocks, galley stove, chart table, rope coils, sandbags, cargo under a net
import type { ArtDef, ArtId, ArtPart } from '../types';

const COLORS = {
  wood: ['@plank'],
  dark: ['#3a2a1c'],
  carved: ['#8a6038', '#7a5230'],
  gilt: ['#c8a040', '#d8b050'],
  brass: ['#b08838', '#c09a48'],
  iron: ['#3e4248', '#4a4e54'],
  rope: ['#9a8458', '#8a7448'],
  canvas: ['#c8bc9c', '#b8ac8c'],
  sack: ['#a08c64', '#94805a'],
  ember: ['#ff9a40'],
  chart: ['#d8c8a0'],
  ink: ['#6a4a30'],
  bone: ['#d8d0bc'],
  red: ['#a83828'],
  gold: ['#d0a030'],
  blue: ['#3c6a9c'],
  white: ['#e8e0d0'],
  black: ['#2a2426'],
};

function prop(parts: ArtPart[]): ArtDef {
  return { ppm: 24, variants: 1, colors: COLORS, parts };
}

/** A brass bell under a little timber gallows, its clapper rope hanging. */
const BELL = prop([
  { shape: 'box', at: [0, 0.04, 0], size: [0.16, 0.04, 0.22], color: 'dark', surface: 'wood' },
  ...[-1, 1].map((s): ArtPart => ({ shape: 'box', at: [0, 0.45, s * 0.18], size: [0.04, 0.42, 0.04], color: 'wood', surface: 'wood' })),
  { shape: 'box', at: [0, 0.88, 0], size: [0.05, 0.04, 0.24], color: 'wood', surface: 'wood' },
  { shape: 'cone', at: [0, 0.52, 0], size: [0.13, 0.3, 0.13], color: 'brass', surface: 'metal' },
  { shape: 'drum', at: [0, 0.53, 0], size: [0.14, 0.02, 0.14], color: 'brass', surface: 'metal' },
  { shape: 'ball', at: [0, 0.83, 0], size: [0.04, 0.03, 0.04], color: 'iron', surface: 'metal' },
  { shape: 'box', at: [0.02, 0.4, 0], size: [0.008, 0.16, 0.008], color: 'rope', surface: 'cloth' },
]);

/** A long swallow-tailed pennant on a staff, streaming forward (downwind: it is a vane) and stirring. */
function pennant(a: string, b: string): ArtDef {
  return prop([
    { shape: 'drum', at: [0, 0.9, 0], size: [0.02, 0.9, 0.02], color: 'wood', surface: 'wood' },
    { shape: 'ball', at: [0, 1.82, 0], size: [0.035, 0.035, 0.035], color: 'gilt', surface: 'metal' },
    ...[0, 1, 2, 3, 4].map((k): ArtPart => ({
      shape: 'box',
      at: [0.12 + k * 0.22, 1.66 - k * 0.03, 0],
      size: [0.11, 0.12 - k * 0.018, 0.008],
      pivot: [0, 1.66, 0],
      idle: 3 + k * 2.5,
      id: `pen${k}`,
      color: k % 2 ? b : a,
      surface: 'cloth',
    })),
    ...[-1, 1].map((s): ArtPart => ({ shape: 'box', at: [1.2, 1.52 + s * 0.05, 0], size: [0.1, 0.025, 0.008], roll: s * 10, pivot: [0, 1.66, 0], idle: 14, id: `tail${s}`, color: a, surface: 'cloth' })),
  ]);
}

/** A carved bird with spread wings, gilded, leaning out under the bowsprit (faces forward, its foot on the stem). */
const FIGUREHEAD = prop([
  { shape: 'box', at: [-0.1, 0.4, 0], size: [0.12, 0.4, 0.1], tilt: 30, color: 'carved', surface: 'wood' },
  { shape: 'ball', at: [0.22, 0.72, 0], size: [0.22, 0.16, 0.14], tilt: 35, color: 'carved', surface: 'wood' },
  { shape: 'ball', at: [0.42, 0.92, 0], size: [0.1, 0.09, 0.08], color: 'carved', surface: 'wood' },
  { shape: 'cone', at: [0.5, 0.9, 0], size: [0.04, 0.12, 0.03], tilt: 100, color: 'gilt', surface: 'metal' },
  ...[-1, 1].map((s): ArtPart => ({ shape: 'box', at: [0.12, 0.82, s * 0.32], size: [0.16, 0.03, 0.26], roll: s * -25, yaw: s * 15, color: 'gilt', surface: 'metal' })),
  { shape: 'ball', at: [0.46, 0.95, 0.05], size: [0.015, 0.015, 0.015], color: 'black', surface: 'smooth', mirror: true },
]);

/** A raider's horned skull, bleached, nailed to the stem with a ragged red cloth. */
const SKULLHEAD = prop([
  { shape: 'box', at: [-0.05, 0.35, 0], size: [0.08, 0.35, 0.08], tilt: 25, color: 'dark', surface: 'wood' },
  { shape: 'ball', at: [0.22, 0.7, 0], size: [0.2, 0.17, 0.16], color: 'bone', surface: 'bone' },
  { shape: 'box', at: [0.36, 0.6, 0], size: [0.08, 0.06, 0.1], color: 'bone', surface: 'bone' },
  { shape: 'ball', at: [0.36, 0.74, 0.07], size: [0.04, 0.04, 0.03], color: 'black', surface: 'smooth', mirror: true },
  ...[-1, 1].map((s): ArtPart => ({ shape: 'cone', at: [0.18, 0.86, s * 0.16], size: [0.05, 0.3, 0.05], roll: s * -55, tilt: -20, color: 'bone', surface: 'bone' })),
  { shape: 'box', at: [0.05, 0.45, 0], size: [0.02, 0.2, 0.18], pivot: [0.05, 0.62, 0], idle: 6, id: 'rag', color: 'red', surface: 'cloth' },
]);

/** A canvas hammock slung between two hooks, sagging, a blanket rolled in it. */
const HAMMOCK = prop([
  ...[-1, 1].map((s): ArtPart => ({ shape: 'box', at: [s * 0.95, 1.05, 0], size: [0.03, 0.05, 0.03], color: 'iron', surface: 'metal' })),
  ...[-1, 1].map((s): ArtPart => ({ shape: 'box', at: [s * 0.78, 0.98, 0], size: [0.18, 0.008, 0.008], roll: s * -25, color: 'rope', surface: 'cloth' })),
  { shape: 'ball', at: [0, 0.82, 0], size: [0.62, 0.1, 0.3], color: 'canvas', surface: 'cloth' },
  { shape: 'drum', at: [0.2, 0.86, 0], size: [0.08, 0.25, 0.08], roll: 90, color: 'red', surface: 'cloth' },
]);

/** An iron galley stove on brick-red feet: a firebox glowing through its grate, a kettle, a pipe up through the deck. */
const STOVE = prop([
  ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a = 0, b = 0]): ArtPart => ({ shape: 'box', at: [a * 0.2, 0.05, b * 0.2], size: [0.03, 0.05, 0.03], color: 'iron', surface: 'metal' })),
  { shape: 'box', at: [0, 0.35, 0], size: [0.27, 0.25, 0.27], color: 'iron', surface: 'metal' },
  { shape: 'box', at: [0.272, 0.3, 0], size: [0.005, 0.1, 0.16], color: 'ember', surface: 'glow' },
  ...[-0.1, 0, 0.1].map((z): ArtPart => ({ shape: 'box', at: [0.278, 0.3, z], size: [0.006, 0.11, 0.008], color: 'iron', surface: 'metal' })),
  { shape: 'box', at: [0, 0.61, 0], size: [0.29, 0.015, 0.29], color: 'iron', surface: 'metal' },
  { shape: 'drum', at: [0.08, 0.7, 0.08], size: [0.09, 0.08, 0.09], color: 'brass', surface: 'metal' },
  { shape: 'box', at: [0.08, 0.8, 0.17], size: [0.008, 0.03, 0.04], color: 'brass', surface: 'metal' },
  { shape: 'drum', at: [-0.15, 1.3, -0.12], size: [0.06, 0.7, 0.06], color: 'iron', surface: 'metal' },
]);

/** A chart table: a stout table with a chart weighted down by brass dividers, a lamp-glass and a sextant. */
const CHART_TABLE = prop([
  ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a = 0, b = 0]): ArtPart => ({ shape: 'box', at: [a * 0.42, 0.42, b * 0.3], size: [0.04, 0.42, 0.04], color: 'dark', surface: 'wood' })),
  { shape: 'box', at: [0, 0.86, 0], size: [0.5, 0.03, 0.36], color: 'wood', surface: 'wood' },
  { shape: 'box', at: [0, 0.895, 0], size: [0.4, 0.005, 0.28], yaw: 6, color: 'chart', surface: 'smooth' },
  ...[[-0.2, 0.05, 0.14, 20], [0.1, -0.08, 0.1, -40], [0.15, 0.12, 0.12, 70]].map(([x = 0, z = 0, l = 0.1, y = 0]): ArtPart => ({ shape: 'box', at: [x, 0.902, z], size: [l, 0.003, 0.004], yaw: y, color: 'ink', surface: 'smooth' })),
  { shape: 'box', at: [-0.05, 0.92, 0.02], size: [0.11, 0.008, 0.008], yaw: 30, color: 'brass', surface: 'metal' },
  { shape: 'drum', at: [0.3, 0.95, -0.2], size: [0.05, 0.06, 0.05], color: 'brass', surface: 'metal' },
  { shape: 'drum', at: [-0.3, 0.92, -0.18], size: [0.07, 0.008, 0.07], tilt: 60, color: 'brass', surface: 'metal' },
]);

/** A coil of rope flaked down on deck. */
const ROPE_COIL = prop([
  ...[0, 1, 2, 3].map((k): ArtPart => ({ shape: 'drum', at: [0, 0.03 + k * 0.045, 0], size: [0.3 - k * 0.03, 0.025, 0.3 - k * 0.03], color: 'rope', surface: 'cloth' })),
  { shape: 'drum', at: [0, 0.1, 0], size: [0.12, 0.1, 0.12], color: 'dark', surface: 'wood' },
  { shape: 'box', at: [0.34, 0.02, 0.1], size: [0.14, 0.015, 0.015], yaw: 20, color: 'rope', surface: 'cloth' },
]);

/** Two ballast sacks hung by short ropes over the rail: its foot is 0.9 m under the rail cap's outer edge, the iron hook lies back over the cap. */
const SANDBAGS = prop([
  { shape: 'box', at: [-0.06, 0.92, 0], size: [0.12, 0.02, 0.18], color: 'iron', surface: 'metal' },
  ...[-1, 1].flatMap((s): ArtPart[] => [
    { shape: 'box', at: [0.14, 0.7, s * 0.1], size: [0.006, 0.2, 0.006], color: 'rope', surface: 'cloth' },
    { shape: 'ball', at: [0.17, 0.4, s * 0.1], size: [0.11, 0.16, 0.1], color: 'sack', surface: 'cloth' },
    { shape: 'drum', at: [0.17, 0.54, s * 0.1], size: [0.05, 0.02, 0.05], color: 'rope', surface: 'cloth' },
  ]),
]);

/** Goods lashed down under a rope net on deck: bales, a crate's corner and a keg showing through. */
const CARGO_NET = prop([
  { shape: 'box', at: [-0.2, 0.3, 0.15], size: [0.35, 0.3, 0.3], color: 'wood', surface: 'wood' },
  { shape: 'ball', at: [0.3, 0.28, -0.15], size: [0.35, 0.28, 0.32], color: 'canvas', surface: 'cloth' },
  { shape: 'drum', at: [0.35, 0.25, 0.3], size: [0.18, 0.25, 0.18], color: 'dark', surface: 'wood' },
  { shape: 'ball', at: [0, 0.4, 0], size: [0.72, 0.38, 0.58], color: 'rope', surface: 'cloth', shade: 0.05 },
  ...[-1, 1].flatMap((s): ArtPart[] => [0, 1].map((k): ArtPart => ({ shape: 'box', at: [(k - 0.5) * 0.9, 0.05, s * 0.6], size: [0.03, 0.05, 0.03], color: 'iron', surface: 'metal' }))),
]);

export const SHIP_DECK_ART: Record<ArtId, ArtDef> = {
  shipBell: BELL,
  pennantRed: pennant('red', 'black'),
  pennantGold: pennant('gold', 'white'),
  pennantBlue: pennant('blue', 'white'),
  pennantWhite: pennant('white', 'red'),
  figurehead: FIGUREHEAD,
  skullhead: SKULLHEAD,
  hammock: HAMMOCK,
  galleyStove: STOVE,
  chartTable: CHART_TABLE,
  ropeCoil: ROPE_COIL,
  sandbags: SANDBAGS,
  cargoNet: CARGO_NET,
};
