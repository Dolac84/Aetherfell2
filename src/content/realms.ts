import type { Content, RealmDef, RealmId } from '../types';
import { UNDER_BIOMES } from './underBiomes';

/**
 * The spaces the world is made of. A realm is a place with its own ground, light and sky; the whole
 * game's systems (fire, rain, blows, creatures, light, saving) work the same in every one. Travelling
 * swaps the loaded tiles, cells, things and places for another set — see docs/ARCHITECTURE.md, Realms.
 * A new realm is an entry here plus (only if its ground is a new kind) a ground generator in sim/world.
 */
export const REALMS: Record<RealmId, RealmDef> = {
  overworld: {
    name: 'the surface',
    sky: true,
    ground: 'surface',
    floor: 0,
    ambient: 1,
    fog: [0, 0, 0],
    fogDist: 2600,
    surfaceFog: 0.28,
    gather: 8,
  },
  /**
   * The Underworld: a lattice of halls, galleries and corridors laid out exactly beneath the land, one
   * metre below every metre above. The ways down on the surface are ways into it at the same spot.
   */
  underworld: {
    name: 'the underworld',
    sky: false,
    ground: 'lattice',
    floor: 2,
    ambient: 0.07,
    fog: [5, 4, 8],
    fogDist: 46,
    surfaceFog: 0.45,
    air: { count: 180, colour: [150, 140, 120], alpha: 0.5, drift: [0.05, 0.03, -0.04], box: 14, size: 1 },
    // In every hall; each biome (content/underBiomes.ts) and each room adds its own.
    scatter: [
      { thing: 'chest', chance: 0.06, at: 'middle', robbed: 0.3 },
      { thing: 'oilBarrel', chance: 0.15, at: 'corner' },
      { thing: 'crate', chance: 0.2, at: 'wall' },
      { thing: 'seep', chance: 0.1, at: 'any' },
      // Under the places above: the greater halls hold more, and are guarded. Risk and reward.
      { thing: 'chest', chance: 0.35, at: 'middle', robbed: 0.4, under: ['ruin', 'stones', 'city', 'hamlet'] },
      { thing: 'urn', chance: 0.35, at: 'wall', under: ['village', 'haven', 'farmstead', 'hamlet', 'city'] },
      { thing: 'crate', chance: 0.6, at: 'wall', under: ['village', 'city', 'watchtower'] },
      { thing: 'hexer', chance: 0.55, at: 'corner', under: ['stones'] },
      { thing: 'raider', chance: 0.5, at: 'corner', under: ['hamlet'] },
      // Cellars under farms and villages: rats after the stores above.
      { thing: 'caveRat', chance: 0.4, at: 'wall', under: ['village', 'watchtower'] },
      // Far from any way out: vaults that want a key, and those who keep the keys.
      { thing: 'ruinChest', chance: 0.07, at: 'middle', deep: 0.5 },
      { thing: 'raider', chance: 0.06, at: 'corner', deep: 0.4 },
      { thing: 'hexer', chance: 0.3, at: 'corner', deep: 0.6 },
      // Deeper still the bands grow, covens gather, and the blind hunters keep the dark.
      { thing: 'raider', chance: 0.08, at: 'corner', deep: 0.65 },
      { thing: 'raider', chance: 0.1, at: 'any', deep: 0.85 },
      { thing: 'hexer', chance: 0.25, at: 'corner', deep: 0.85 },
      { thing: 'paleHunter', chance: 0.25, at: 'any', deep: 0.6 },
      { thing: 'paleHunter', chance: 0.3, at: 'any', deep: 0.8 },
    ],
    glow: { r: 0.95, g: 0.66, b: 0.32, radius: 12, flicker: 0.12 },
    lattice: {
      depth: { far: 800 },
      // Cool, damp rock air; the deep is warmer, nearer the earth's own heat.
      air: { heat: 0.3, damp: 0.4, deep: 0.2 },
      tile: 'caveRock',
      shell: 2,
      corridor: 4,
      hall: 7,
      way: { widen: 1, height: [4, 6, 9], floor: ['gravel', 'setts', 'greatPaving'], kerb: 'kerb', lamp: { thing: 'wallTorch', every: 14 } },
      water: { bank: 3, height: 6, rise: 0.4, max: 18, sink: 0.35, depth: 2.4, boats: { thing: 'rowboat', every: 420, flood: 0.55 } },
      biomes: UNDER_BIOMES,
      zone: 112,
      streams: { scale: 150, width: 0.012, share: 0.45 },
      // Some tall halls are open to the sky: sun and moonlight, and rain, fall through a hole in the roof.
      skylights: {
        share: 0.15,
        minCeil: 9,
        minHall: 4,
        clear: 14,
        radius: [1.6, 3],
        wide: 1.5,
        cracks: [1, 3],
        crackLen: [3, 7],
        chimney: 4, flare: 0.5,
        pool: { depth: 2.7, rim: 1 },
        hole: 'sinkhole',
        crack: 'fissure',
        rim: 'rock',
        sink: 4,
        light: { sun: 1.1, moon: [0.34, 0.5, 0.95], fill: { gain: 2.4, sun: 1.1, moon: 1.7, radius: 26 }, reach: 48 },
      },
    },
    places: { name: 'the depths beneath {name}' },
    wipe: 'overworld',
    gather: 8,
    mood: { murk: 1, ruin: 0.6 },
  },
};

/** The realm laid out as a lattice of halls beneath the land, if any: found by its `lattice`, never by name. */
export function latticeRealm(content: Pick<Content, 'realms'>): RealmId | undefined {
  for (const id in content.realms) if (content.realms[id]?.lattice) return id;
  return undefined;
}

/** That realm's definition (its lattice, floor, skylights). */
export const latticeRealmDef = (content: Pick<Content, 'realms'>): RealmDef | undefined => {
  const id = latticeRealm(content);
  return id === undefined ? undefined : content.realms[id];
};
