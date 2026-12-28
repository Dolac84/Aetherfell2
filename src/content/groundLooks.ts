// How each ground varies over the land: its patches, blades, ripples and laid stones (a surface names one as its `ground`)
import type { GroundLook, GroundPatch } from '../types/ground';
import type { RGB } from '../types/tiles';

const MOSS: GroundPatch = { size: 2.6, share: 0.42, soft: 0.06, colour: [66, 88, 46], keep: 0.5, rise: 0.8, on: 'joints' };
/** Dirt trodden and washed over paving. */
const silt = (colour: RGB, share: number): GroundPatch => ({ size: 1.9, share, soft: 0.07, colour, keep: 0.55, rise: 0.4 });
const damp = (colour: RGB, share: number, size = 2.7): GroundPatch => ({ size, share, soft: 0.13, colour, keep: 0.8, rise: -0.8 });

export const GROUND = {
  meadow: {
    patches: [
      { size: 6.5, share: 0.3, soft: 0.12, colour: [66, 101, 40], keep: 1 },
      { size: 3.1, share: 0.3, soft: 0.1, colour: [48, 88, 34], keep: 1, rise: 0.9 },
      { size: 0.8, share: 0.16, soft: 0.06, colour: [52, 98, 40], keep: 0.8, rise: 0.6 },
      { size: 1.9, share: 0.03, soft: 0.05, colour: [92, 82, 50], keep: 0.5, rise: -1, bare: true },
    ],
    blades: { long: 7, tall: 2.4, dense: 0.85, loose: 0.3, tone: [22, 32, 12] },
  },
  scrub: {
    patches: [
      { size: 5, share: 0.3, soft: 0.12, colour: [128, 118, 66], keep: 1 },
      { size: 1.7, share: 0.28, soft: 0.06, colour: [138, 112, 74], keep: 0.55, rise: -1.2, bare: true },
      { size: 1.1, share: 0.16, soft: 0.08, colour: [166, 146, 84], keep: 1, rise: 1 },
    ],
    blades: { long: 6, tall: 2.6, dense: 0.6, loose: 0.6, tone: [32, 28, 14] },
  },
  marsh: {
    patches: [
      { size: 4, share: 0.32, soft: 0.1, colour: [84, 102, 48], keep: 1, rise: 1 },
      { size: 2.1, share: 0.2, soft: 0.06, colour: [46, 60, 52], keep: 0.5, rise: -1.6, bare: true },
      { size: 0.7, share: 0.14, soft: 0.06, colour: [96, 108, 56], keep: 0.8, rise: 1 },
    ],
    blades: { long: 6, tall: 3, dense: 0.8, loose: 0.2, tone: [28, 30, 14] },
  },
  dunes: {
    patches: [
      { size: 7, share: 0.35, soft: 0.2, colour: [206, 186, 134], keep: 1, rise: 0.4 },
      { size: 3.4, share: 0.28, soft: 0.14, colour: [178, 158, 110], keep: 1, rise: -0.5 },
      { size: 0.9, share: 0.07, soft: 0.05, colour: [160, 144, 108], keep: 0.7 },
    ],
    ripples: { wave: 8, tall: 1.5, share: 0.7, tone: [16, 14, 10] },
  },
  dirt: {
    patches: [
      { size: 2.4, share: 0.32, soft: 0.1, colour: [128, 112, 78], keep: 0.8, rise: 0.4 },
      damp([88, 76, 52], 0.26),
      { size: 0.9, share: 0.12, soft: 0.05, colour: [96, 100, 52], keep: 0.6, rise: 0.9 },
    ],
  },
  highway: {
    patches: [
      { size: 2.9, share: 0.34, soft: 0.1, colour: [142, 122, 90], keep: 0.8, rise: 0.4 },
      damp([96, 80, 56], 0.24),
      { size: 0.8, share: 0.1, soft: 0.05, colour: [106, 88, 62], keep: 0.6, rise: -0.7 },
    ],
  },
  mire: {
    patches: [
      { size: 1.8, share: 0.3, soft: 0.05, colour: [60, 50, 40], keep: 0.35, rise: -1.6 },
      { size: 3, share: 0.28, soft: 0.1, colour: [106, 86, 62], keep: 0.9, rise: 0.9 },
    ],
  },
  bog: {
    patches: [
      { size: 2.2, share: 0.26, soft: 0.05, colour: [44, 40, 32], keep: 0.4, rise: -1.6 },
      { size: 1.3, share: 0.2, soft: 0.06, colour: [72, 76, 44], keep: 0.7, rise: 1.2 },
      { size: 4, share: 0.3, soft: 0.14, colour: [88, 66, 44], keep: 1 },
    ],
    blades: { long: 5, tall: 1.6, dense: 0.3, loose: 0.8, tone: [22, 18, 10] },
  },
  shingle: {
    patches: [
      { size: 2.6, share: 0.3, soft: 0.1, colour: [152, 146, 134], keep: 1, rise: 0.6 },
      { size: 1.6, share: 0.24, soft: 0.08, colour: [116, 106, 90], keep: 0.8, rise: -0.7 },
    ],
  },
  drifts: {
    patches: [
      { size: 6, share: 0.35, soft: 0.2, colour: [232, 236, 243], keep: 1, rise: 0.9 },
      { size: 2.8, share: 0.28, soft: 0.16, colour: [206, 217, 233], keep: 1, rise: -0.7 },
    ],
    ripples: { wave: 13, tall: 1, share: 0.45, tone: [7, 6, 4] },
  },
  cinders: {
    patches: [
      { size: 2.8, share: 0.3, soft: 0.12, colour: [66, 62, 60], keep: 1, rise: 0.6 },
      { size: 1.4, share: 0.24, soft: 0.07, colour: [32, 29, 29], keep: 0.8, rise: -0.8 },
    ],
  },
  bedrock: {
    patches: [
      { size: 2.7, share: 0.32, soft: 0.05, colour: [74, 66, 70], keep: 0.9, rise: 1.6 },
      { size: 1.2, share: 0.24, soft: 0.04, colour: [44, 40, 46], keep: 0.9, rise: -1.6 },
      { size: 3.6, share: 0.14, soft: 0.08, colour: [50, 58, 48], keep: 0.8 },
    ],
  },
  straw: {
    patches: [
      { size: 1.5, share: 0.26, soft: 0.07, colour: [108, 88, 58], keep: 0.6, rise: -0.8 },
      { size: 2.4, share: 0.3, soft: 0.1, colour: [152, 130, 84], keep: 1, rise: 0.5 },
    ],
    blades: { long: 6, tall: 1.4, dense: 0.8, loose: 1, tone: [34, 30, 16] },
  },
  cobbles: {
    lay: { style: 'scattered', jitter: 0.8, size: 7, missing: 0.03, sunk: 1 },
    patches: [
      MOSS,
      silt([104, 92, 70], 0.13),
      { size: 3.3, share: 0.3, soft: 0.14, colour: [142, 135, 122], keep: 1, on: 'stones' },
      damp([108, 102, 94], 0.24, 4),
    ],
  },
  setts: {
    lay: { style: 'coursed', jitter: 0.55, missing: 0.015, sunk: 0.6 },
    patches: [{ ...MOSS, share: 0.2 }, silt([98, 90, 74], 0.08), { size: 3.1, share: 0.3, soft: 0.14, colour: [124, 121, 121], keep: 1, on: 'stones' }],
  },
  flags: {
    lay: { style: 'mixed', jitter: 0.4, missing: 0.008, sunk: 0.7 },
    patches: [MOSS, silt([100, 94, 78], 0.09), { size: 2.8, share: 0.3, soft: 0.14, colour: [126, 123, 115], keep: 1, on: 'stones' }, damp([94, 94, 92], 0.22, 3.6)],
  },
  slabs: {
    lay: { style: 'mixed', jitter: 0.2, sunk: 0.4 },
    patches: [{ size: 2.2, share: 0.12, soft: 0.07, colour: [58, 56, 50], keep: 0.6 }],
  },
} as const satisfies Record<string, GroundLook>;
