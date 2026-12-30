// Workplaces recipes ask for (a thing's `workplace`): workbench, forge, anvil, cauldron, tanning rack, loom (merged into THINGS), and their pictures
import type { ArtDef, ArtId, ThingDef, ThingId } from '../types';

const place = (name: string, station: string, sprite: string, material: string, radius: number, height: number, mass: number, o: Partial<ThingDef> = {}): ThingDef => ({
  name,
  body: { radius, height, mass, solid: true, anchored: true },
  material,
  health: { hp: 80, armor: 2 },
  workplace: station,
  sprite,
  ...o,
});

export const STATION_THINGS: Record<ThingId, ThingDef> = {
  workbench: place('workbench', 'bench', 'workbench', 'wood', 0.6, 0.9, 60),
  // A forge counts as a fire for `heat` recipes too, and burns what is pressed into it.
  forge: place('forge', 'forge', 'forge', 'stone', 0.6, 1.1, 500, {
    health: { hp: 200, armor: 6 },
    light: { r: 1, g: 0.5, b: 0.18, radius: 9, flicker: 0.3, at: 0.7 },
    smoke: { rise: 1, rate: 3 },
    sounds: 'draught',
    chimney: { tile: 'stoneWall', above: 1.5 },
    contact: { minMass: 1, cooldown: 12, reach: 0.7, radius: 0.5, effects: [{ type: 'heat', amount: 1 }, { type: 'damage', amount: 3, kind: 'fire' }] },
  }),
  // The fire is under it: simple brews need no more than that, the strong ones the pot itself.
  cauldron: place('cauldron', 'cauldron', 'cauldron', 'metal', 0.45, 1, 90, {
    health: { hp: 160, armor: 6 },
    light: { r: 1, g: 0.55, b: 0.22, radius: 6, flicker: 0.3, at: 0.25 },
    smoke: { rise: 1.1, rate: 2 },
    sounds: 'boil',
    chimney: { tile: 'stoneWall', above: 1.5 },
    contact: { minMass: 1, cooldown: 14, reach: 0.55, radius: 0.4, effects: [{ type: 'heat', amount: 1 }, { type: 'damage', amount: 2, kind: 'fire' }] },
  }),
  anvil: place('anvil', 'anvil', 'anvil', 'metal', 0.35, 0.7, 120, { health: { hp: 300, armor: 10 } }),
  tanningRack: place('tanning rack', 'tannery', 'tanningRack', 'wood', 0.5, 1.4, 25),
  loom: place('loom', 'loom', 'loom', 'wood', 0.55, 1.4, 40),
};

const C = { brew: ['#5a8a3a', '#7a4a8a', '#3a7a7a'], froth: ['#c8d8a0'], wood: ['@plank'], dark: ['#2a1c12', '#241810'], stone: ['@stone'], ember: ['@ember'], iron: ['@iron'], hide: ['#9a7458', '#8a6448'], thread: ['#c8b890', '#a89870', '#8a6a4a'] };
const art = (parts: ArtDef['parts']): ArtDef => ({ ppm: 20, variants: 2, vary: 0.05, colors: C, parts });

export const STATION_ART: Record<ArtId, ArtDef> = {
  workbench: art([
    { shape: 'box', at: [0, 0.8, 0], size: [0.6, 0.05, 0.3], color: 'wood', surface: 'wood' },
    { shape: 'box', at: [0.52, 0.38, 0.24], size: [0.05, 0.38, 0.05], color: 'wood', surface: 'wood', mirror: true },
    { shape: 'box', at: [-0.52, 0.38, 0.24], size: [0.05, 0.38, 0.05], color: 'wood', surface: 'wood', mirror: true },
    { shape: 'box', at: [0, 0.2, 0], size: [0.5, 0.03, 0.22], color: 'wood', surface: 'wood', shade: 0.15 },
    { shape: 'box', at: [-0.4, 0.88, 0.1], size: [0.06, 0.04, 0.12], color: 'iron', surface: 'metal' },
    { shape: 'box', at: [0.2, 0.87, -0.05], size: [0.14, 0.02, 0.04], color: 'dark', surface: 'wood' },
  ]),
  forge: art([
    { shape: 'box', at: [0, 0.4, 0], size: [0.55, 0.4, 0.5], color: 'stone', surface: 'stone', shade: 0.1 },
    { shape: 'box', at: [0, 0.82, 0], size: [0.45, 0.04, 0.4], color: 'dark', surface: 'stone' },
    { shape: 'ball', count: [4, 6], size: [[0.06, 0.09], 0.05, 0], spread: [0, 0.25], raise: 0.84, color: 'ember', surface: 'glow' },
    { shape: 'box', at: [0, 0.3, 0.51], size: [0.2, 0.12, 0.02], color: 'dark' },
    { shape: 'box', at: [0.7, 0.5, 0], size: [0.18, 0.08, 0.2], color: 'hide', surface: 'fur' },
  ]),
  cauldron: art([
    { shape: 'drum', at: [0, 0.06, 0], size: [0.42, 0.06, 0.42], color: 'stone', surface: 'stone' },
    { shape: 'ball', count: [5, 7], size: [[0.05, 0.08], 0.05, 0], spread: [0.05, 0.3], raise: 0.14, color: 'ember', surface: 'glow' },
    { shape: 'cone', count: 4, size: [0.04, 0.3, 0.04], spread: [0.05, 0.25], raise: 0.1, lean: [55, 80], color: 'dark', surface: 'bark' },
    { shape: 'cone', at: [0.3, 0, 0.2], size: [0.035, 0.45, 0.035], color: 'iron', surface: 'metal', mirror: true },
    { shape: 'cone', at: [-0.3, 0, 0.2], size: [0.035, 0.45, 0.035], color: 'iron', surface: 'metal', mirror: true },
    { shape: 'ball', at: [0, 0.6, 0], size: [0.42, 0.32, 0.42], color: 'iron', surface: 'metal' },
    { shape: 'drum', at: [0, 0.84, 0], size: [0.42, 0.045, 0.42], color: 'iron', surface: 'metal', shade: -0.15 },
    { shape: 'drum', at: [0, 0.885, 0], size: [0.36, 0.015, 0.36], color: 'brew', surface: 'smooth' },
    { shape: 'ball', count: [3, 5], size: [[0.03, 0.06], 0.03, 0], spread: [0, 0.25], raise: 0.89, color: 'froth' },
  ]),
  anvil: art([
    { shape: 'drum', at: [0, 0.25, 0], size: [0.22, 0.25, 0.22], color: 'wood', surface: 'bark' },
    { shape: 'box', at: [0, 0.56, 0], size: [0.12, 0.06, 0.1], color: 'iron', surface: 'metal' },
    { shape: 'box', at: [0, 0.66, 0], size: [0.3, 0.05, 0.12], color: 'iron', surface: 'metal' },
    { shape: 'cone', at: [0.38, 0.66, 0], size: [0.05, 0.12, 0.05], roll: -90, color: 'iron', surface: 'metal' },
  ]),
  tanningRack: art([
    { shape: 'box', at: [0, 0.7, 0.45], size: [0.04, 0.7, 0.04], color: 'wood', surface: 'wood', mirror: true },
    { shape: 'box', at: [0, 1.36, 0], size: [0.04, 0.04, 0.5], color: 'wood', surface: 'wood' },
    { shape: 'box', at: [0, 0.2, 0], size: [0.04, 0.04, 0.5], color: 'wood', surface: 'wood' },
    { shape: 'box', at: [0.02, 0.78, 0], size: [0.015, 0.5, 0.4], color: 'hide', surface: 'fur' },
  ]),
  loom: art([
    { shape: 'box', at: [0, 0.7, 0.5], size: [0.04, 0.7, 0.04], color: 'wood', surface: 'wood', mirror: true },
    { shape: 'box', at: [0, 1.32, 0], size: [0.05, 0.04, 0.52], color: 'wood', surface: 'wood' },
    { shape: 'box', at: [0.25, 0.45, 0], size: [0.2, 0.03, 0.46], color: 'wood', surface: 'wood' },
    { shape: 'box', at: [0, 0.9, 0], size: [0.01, 0.4, 0.44], color: 'thread', surface: 'cloth' },
    { shape: 'drum', at: [0.15, 0.6, 0], size: [0.04, 0.46, 0.04], roll: 90, color: 'thread', surface: 'cloth' },
  ]),
};
