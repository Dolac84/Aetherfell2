// What people notice about how someone looks, and what comes of it (read by content/seenLook.ts, sim/looks.ts, sim/social/notice.ts)
import type { SeenRules } from '../types';

export const SEEN: SeenRules = {
  rows: {
    colours: { by: 'colours', least: 1, feel: { village: -0.5 }, fear: { child: 0.3, guard: 0, village: 0.12 }, act: { guard: 'hilt', village: 'startle' }, bad: true },
    bloodied: { by: 'blood', least: 0.3, feel: { village: -0.25, cabal: 0.1 }, fear: { child: 0.3, guard: 0, village: 0.06 }, act: { guard: 'hilt', village: 'startle' }, bad: true },
    maimed: { by: 'lost', least: 1, feel: { village: 0.08 }, act: { child: 'point', village: 'wince' } },
    steel: { by: 'plates', least: 3, feel: { guard: 0.05 }, act: { child: 'point' } },
    fine: { by: 'worth', least: 260, feel: { village: 0.12 }, asks: 0.12 },
    coatless: { by: 'coatless', least: 1, feel: { village: -0.08 }, asks: -0.06, bad: true },
  },
  within: 8,
  again: 180,
  secs: 1.8,
  liked: 0.3,
  blood: { reach: 3.2, blow: 0.05, harm: 0.004, kill: 0.12, chest: 0.6, water: 0.25, wet: 0.04, fade: 0.0004, tint: 0.5 },
  guise: { feel: 0.35, near: 3.5, chance: 0.14, perLevel: 0.25, cry: 14, fine: 25 },
  match: 0.5,
};
