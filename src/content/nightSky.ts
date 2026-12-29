// The night sky's stars, galactic belt, nebulae, aurora and falling stars, as numbers and colours
import type { NightSkyDef } from '../types';

export const NIGHT_SKY: NightSkyDef = {
  layers: [
    { cells: 13, share: 0.16, from: 0.75, to: 1.5, belt: 0.2, halo: true },
    { cells: 46, share: 0.2, from: 0.22, to: 1, belt: 0.65 },
    { cells: 130, share: 0.8, from: 0.08, to: 0.55, belt: 0.95 },
  ],
  tints: [[255, 150, 92], [255, 206, 140], [255, 238, 208], [240, 244, 255], [196, 214, 255], [150, 186, 255]],
  twinkle: { high: 0.18, low: 0.6 },
  // At midnight the heart stands a third of the way up toward +y and the belt climbs from there over the top.
  belt: { core: [-0.5, 0.82, 0.28], through: [-0.8, -0.1, -0.6], width: 0.13, glow: 0.42, heart: [255, 206, 150], arm: [132, 158, 255], knots: [255, 84, 132], dust: 0.88 },
  nebulae: [
    { at: [-0.72, 0.62, -0.3], size: 0.3, core: [255, 96, 140], rim: [96, 70, 220], glow: 0.34, seed: 3 },
    { at: [-0.62, 0.35, 0.7], size: 0.24, core: [110, 236, 226], rim: [40, 90, 210], glow: 0.3, seed: 11 },
    { at: [-0.85, -0.42, 0.3], size: 0.34, core: [214, 110, 255], rim: [60, 60, 190], glow: 0.24, seed: 23 },
    { at: [-0.25, 0.5, -0.83], size: 0.26, core: [255, 164, 92], rim: [200, 50, 90], glow: 0.28, seed: 37 },
    { at: [0.1, -0.62, -0.78], size: 0.3, core: [104, 196, 255], rim: [110, 60, 200], glow: 0.28, seed: 41 },
    { at: [0.2, 0.55, 0.81], size: 0.28, core: [255, 120, 110], rim: [120, 50, 180], glow: 0.28, seed: 59 },
    { at: [0.8, 0.5, -0.33], size: 0.32, core: [120, 240, 190], rim: [60, 80, 220], glow: 0.26, seed: 67 },
  ],
  wash: { a: [58, 36, 120], b: [16, 84, 110], glow: 0.16 },
  aurora: { fringe: [255, 92, 150], low: [70, 255, 150], mid: [50, 190, 220], top: [170, 60, 220], scale: 1.1, glow: 2.6, light: 0.07 },
  falling: { every: 22, odds: 0.12, times: 12, reach: [0.28, 0.8], secs: [0.5, 1.6], fireball: 0.82, trail: 5, light: 0.3, colour: [225, 255, 240], tail: [255, 170, 90] },
};
