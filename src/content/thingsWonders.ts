// The hearts of the distant wonders (what each does to the land round it: `heart`), and what was left on the way up to them.
import { natural } from './creatures';
import type { ArtDef, ArtId, LootDef, LootId, ThingDef, ThingId } from '../types';

/**
 * Each can be lifted out of its seat and carried in both hands. It works from wherever it is, further the higher it
 * stands (`near` + `rise` x its height), so the same heart is a hearth on a table and a season on a mast.
 */
export const WONDER_THINGS: Record<ThingId, ThingDef> = {
  /** The seed the giant tree grew from. Whatever is harvested in its light is back by morning. */
  treeHeart: {
    name: 'heart of the tree',
    body: { radius: 0.34, height: 0.7, mass: 34, solid: true },
    material: 'wood',
    health: { hp: 120, armor: 4 },
    carry: true,
    light: { r: 0.8, g: 1, b: 0.4, radius: 17, flicker: 0.05, flame: false, at: 0.4 },
    heart: {
      near: 120,
      rise: 12,
      regrow: 'First light runs along the ground, and what you harvested stands ripe again.',
      toll: 44,
      enter: 'Green light moves over the ground. Whatever you harvest here is back by morning, snow or no snow.',
      leave: 'The green light ends here. What you harvest past it grows back in its own time.',
      gone: 'Overhead a million leaves turn at once. {name} has lost its heart, and the green goes with it.',
      set: 'The ground warms under your feet. {name} has a new root: whatever you harvest round here will be back by morning.',
    },
    onDestroy: { radius: 14, effects: [{ type: 'heal', amount: 60 }] },
    sprite: 'treeHeart',
  },
  /** A light with no fire in it. It calls home whoever it shines on, and lights the way back to where they were. */
  lampHeart: {
    name: 'unlit lamp',
    plural: 'unlit lamps',
    body: { radius: 0.34, height: 0.9, mass: 38, solid: true },
    material: 'metal',
    health: { hp: 120, armor: 6 },
    carry: true,
    light: { r: 0.78, g: 0.95, b: 1, radius: 44, flicker: 0.02, flame: false, at: 0.5 },
    heart: {
      near: 2500,
      rise: 250,
      recall: {
        home: 'Home, by the lamp',
        back: 'Back to where you left',
        dead: 'Out of the lamp\'s reach',
        far: 'The lamp does not reach you here. The higher it stands, the further it does.',
        wait: 'Wait for {who}: the lamp calls you all home together.',
        came: 'Light folds round you, and you are home. A second beam on your map marks where you left: pick it to go back.',
        went: 'The light lets go of you where you left off.',
      },
      toll: 233,
      enter: 'The lamp finds you. Open your map (M), look at its beam and press use to go home to it.',
      leave: 'You pass out of the lamp’s light. It cannot call you home from here.',
      gone: 'The great light swings away and the hills go dark, one after another. Set down where you live, it will call you home from wherever it shines.',
      set: '{name} burns here now. From as far as its light falls, look at its beam on your map (M) and press use: it brings you all home, and shows you the way back.',
    },
    onDestroy: { radius: 9, effects: [{ type: 'damage', amount: 30, kind: 'fire' }, { type: 'heat', amount: 4 }] },
    sprite: 'lampHeart',
  },
  /** The titan’s, still beating. A blow struck near it lands like the titan’s own. */
  titanHeart: {
    name: 'beating heart',
    body: { radius: 0.38, height: 0.7, mass: 46, solid: true },
    material: 'flesh',
    health: { hp: 160, armor: 2 },
    carry: true,
    light: { r: 1, g: 0.16, b: 0.08, radius: 12, flicker: 0.5, flame: false, at: 0.4 },
    heart: {
      near: 100,
      rise: 12,
      mighty: { fells: ['chop', 'quarry'], fling: 42, lift: 12 },
      toll: 31,
      enter: 'A slow beat comes up through your boots, and your hands feel enormous. One blow fells a tree or splits a rock here, and a bare fist sends a man flying.',
      leave: 'The beat fades out of the ground. Your hands are your own again.',
      gone: 'The beat you had stopped hearing is gone from the ground. {name} is only bones now.',
      set: 'It beats once, and your fist closes in time with it. Round here one blow of yours fells a tree or splits a rock, and your bare hands throw a man off his feet.',
    },
    // What it held off, it also held.
    onDestroy: { radius: 6, effects: [{ type: 'chill', amount: 6 }, { type: 'spawn', thing: 'paleHunter', count: 3 }] },
    sprite: 'titanHeart',
  },
  /** What the hanging mountain hangs from. Nobody near it remembers how heavy they are. */
  skyHeart: {
    name: 'stone that forgot',
    plural: 'stones that forgot',
    body: { radius: 0.36, height: 0.8, mass: 40, solid: true },
    material: 'stone',
    health: { hp: 150, armor: 6 },
    carry: true,
    light: { r: 0.62, g: 0.7, b: 1, radius: 14, flicker: 0.04, flame: false, at: 0.4 },
    heart: {
      near: 100,
      rise: 12,
      leap: 17,
      toll: 24,
      enter: 'Your stomach lifts. Hold jump here and you leap onto a roof; no fall hurts, and no load slows you.',
      leave: 'Your weight comes back, and the weight of all you carry with it.',
      gone: 'Under {name}, stones that had hung for an age all settle a hand’s breadth, and stop, and wait.',
      set: 'Your stomach lifts, and dust climbs off the ground. Hold jump round here and you leap onto a roof; no fall will hurt you, and a load is no weight at all.',
    },
    onDestroy: { radius: 12, effects: [{ type: 'push', force: 26 }] },
    sprite: 'skyHeart',
  },
  /** The first fire of the great kiln, never let out. Near it nothing worked is wasted. */
  kilnHeart: {
    name: 'first ember',
    body: { radius: 0.34, height: 0.7, mass: 36, solid: true },
    material: 'stone',
    health: { hp: 130, armor: 4 },
    carry: true,
    light: { r: 1, g: 0.5, b: 0.14, radius: 26, flicker: 0.3, at: 0.4 },
    heart: {
      near: 80,
      rise: 10,
      thrift: 0.5,
      toll: 73,
      enter: 'The air smells of hot clay. At a workplace here, everything you make takes half the materials.',
      leave: 'The warmth of the ember falls behind you. What you make takes all its materials again.',
      gone: 'The glow goes out of the top of {name} like an eye closing. The brick begins to tick as it cools.',
      set: 'Every flame near you stands up straight. Whatever you make at the workplaces round here will take half the materials.',
    },
    onDestroy: { radius: 12, effects: [{ type: 'heat', amount: 30 }, { type: 'damage', amount: 30, kind: 'fire' }, { type: 'push', force: 10 }] },
    sprite: 'kilnHeart',
  },
  /** A dog of fired clay with the fire still in it: it guards the kiln, and lights what it bites. */
  kilnHound: {
    name: 'kiln hound',
    body: { radius: 0.4, height: 0.8, mass: 90, solid: true },
    material: 'stone',
    health: { hp: 90, armor: 3 },
    faction: 'kiln',
    light: { r: 1, g: 0.42, b: 0.12, radius: 6, flicker: 0.4, at: 0.4 },
    actor: { motion: 'quadruped', speed: 5, weapon: natural('Coals', 9, 'blunt', 1.5, { effects: [{ type: 'heat', amount: 1.4 }] }) },
    brain: 'hearthguard',
    // Broken, the coals in it spill.
    onDestroy: { loot: 'kilnHound', radius: 1.6, effects: [{ type: 'heat', amount: 3 }] },
    despawn: 140,
    sprite: 'kilnHound',
    voice: 'bark',
    limbs: { legs: 4 },
  },
  /** Carried all the way up by somebody who did not come down. */
  climberChest: {
    name: 'climber’s chest',
    body: { radius: 0.45, height: 0.7, mass: 80, solid: true },
    material: 'wood',
    health: { hp: 60, armor: 2 },
    container: { loot: 'climber' },
    sprite: 'chest',
  },
  /** Set by a wonder's heart: what a hard climb was for, and a way back down. */
  heartChest: {
    name: 'old offering chest',
    body: { radius: 0.45, height: 0.7, mass: 90, solid: true },
    material: 'wood',
    health: { hp: 90, armor: 4 },
    container: { loot: 'wonderTop' },
    sprite: 'chest',
  },
};

export const WONDER_LOOT: Record<LootId, LootDef> = {
  kilnHound: { entries: [{ item: 'brick', min: 1, max: 3, chance: 1 }, { item: 'ironOre', min: 1, max: 1, chance: 0.3 }] },
  climber: {
    entries: [
      { item: 'coin', min: 6, max: 24, chance: 1 },
      { item: 'bread', min: 1, max: 3, chance: 0.7 },
      { item: 'torch', min: 1, max: 3, chance: 0.6 },
      { item: 'healingDraught', min: 1, max: 1, chance: 0.3 },
      { item: 'aetherCrystal', min: 1, max: 1, chance: 0.1 },
      { item: '', gear: { qualities: ['common', 'fine'] }, min: 1, max: 1, chance: 0.4 },
    ],
  },
  wonderTop: {
    entries: [
      { item: 'silkGlider', min: 1, max: 1, chance: 1 },
      { item: 'coin', min: 40, max: 120, chance: 1 },
      { item: 'darkPearl', min: 1, max: 2, chance: 0.8 },
      { item: 'aetherCrystal', min: 1, max: 2, chance: 1 },
      { item: 'rune:grand', min: 1, max: 1, chance: 0.35 },
      { item: '', gear: { qualities: ['fine'], enchant: 1 }, min: 1, max: 1, chance: 1 },
      { item: 'steelBar^masterwork', min: 3, max: 5, chance: 1 },
    ],
  },
};

export const WONDER_ART: Record<ArtId, ArtDef> = {
  // A seed as big as a head, split and shining, still in its cradle of roots.
  treeHeart: {
    ppm: 22,
    variants: 1,
    colors: { root: ['#4a3826'], husk: ['#6a4a2a'], glow: ['#d8ff7a'], leaf: ['#7ab03a'] },
    parts: [
      { shape: 'drum', align: true, count: 7, size: [0.03, 0.42, 0], spread: 0.16, lean: [-34, 34], color: 'root', surface: 'wood' },
      { shape: 'ball', align: true, size: [0.2, 0.3, 0.2], raise: 0.12, color: 'glow', surface: 'glow' },
      { shape: 'ball', align: true, count: 5, spread: 0.17, size: [0.08, 0.24, 0.06], raise: 0.12, color: 'husk', surface: 'wood' },
      { shape: 'cone', align: true, count: 4, spread: 0.06, size: [0.05, 0.2, 0], lean: [-40, 40], raise: 0.62, color: 'leaf', surface: 'cloth' },
    ],
  },
  // An egg of white light in a cage of black iron.
  lampHeart: {
    ppm: 22,
    variants: 1,
    colors: { iron: ['#24262e'], light: ['#f4fcff'], halo: ['#a8dcff'] },
    parts: [
      { shape: 'drum', align: true, size: [0.24, 0.07, 0], color: 'iron', surface: 'metal' },
      { shape: 'ball', align: true, size: [0.23, 0.33, 0.23], raise: 0.12, color: 'halo', surface: 'glow' },
      { shape: 'ball', align: true, size: [0.15, 0.22, 0.24], raise: 0.22, color: 'light', surface: 'glow' },
      { shape: 'drum', align: true, count: 5, spread: 0.25, size: [0.028, 0.38, 0], raise: 0.05, color: 'iron', surface: 'metal' },
      { shape: 'cone', align: true, size: [0.26, 0.16, 0], raise: 0.78, color: 'iron', surface: 'metal' },
    ],
  },
  // Dark muscle, veins lit from inside.
  titanHeart: {
    ppm: 22,
    variants: 1,
    colors: { flesh: ['#4a1216'], dark: ['#2a0a10'], vein: ['#ff4a22'] },
    parts: [
      { shape: 'ball', align: true, size: [0.3, 0.3, 0.26], color: 'flesh', surface: 'hide' },
      { shape: 'ball', align: true, size: [0.2, 0.22, 0.2], offset: [-0.12, 0, 0], raise: 0.3, color: 'dark', surface: 'smooth' },
      { shape: 'drum', align: true, count: 3, spread: 0.12, size: [0.06, 0.22, 0], lean: [-30, 30], raise: 0.5, color: 'dark', surface: 'smooth' },
      { shape: 'drum', align: true, count: 6, spread: 0.24, size: [0.024, 0.34, 0], lean: [-28, 28], raise: 0.12, color: 'vein', surface: 'glow' },
      { shape: 'ball', align: true, count: 4, spread: 0.2, size: [0.03, 0.05, 0], raise: 0.28, color: 'vein', surface: 'glow' },
    ],
  },
  // A green bronze drop as long as an arm, on the stub of its shaft; what it swallowed shimmers under it.
  // A long pale stone standing on nothing, crumbs of itself hung round it.
  skyHeart: {
    ppm: 22,
    variants: 1,
    colors: { stone: ['#b8bccc'], dark: ['#7c8298'], light: ['#dce4ff'] },
    parts: [
      { shape: 'cone', align: true, size: [0.24, 0.5, 0], raise: 0.42, color: 'stone', surface: 'stone' },
      { shape: 'ball', align: true, size: [0.24, 0.26, 0.22], raise: 0.2, color: 'dark', surface: 'smooth' },
      { shape: 'ball', align: true, size: [0.1, 0.16, 0.24], raise: 0.32, color: 'light', surface: 'glow' },
      { shape: 'ball', align: true, count: 5, spread: 0.36, size: [0.05, 0.06, 0.05], raise: 0.3, color: 'stone', surface: 'stone' },
      { shape: 'ball', align: true, count: 4, spread: 0.3, size: [0.03, 0.04, 0.03], raise: 0.74, color: 'dark', surface: 'smooth' },
    ],
  },
  // A coal the size of a head in a cracked clay cup, burning white at the middle.
  kilnHeart: {
    ppm: 22,
    variants: 1,
    colors: { clay: ['#7a4030'], coal: ['#ff7a1e'], white: ['#fff0b0'], crust: ['#2a1a18'] },
    parts: [
      { shape: 'drum', align: true, size: [0.27, 0.2, 0], color: 'clay', surface: 'clay' },
      { shape: 'ball', align: true, size: [0.27, 0.27, 0.25], raise: 0.12, color: 'coal', surface: 'glow' },
      { shape: 'ball', align: true, size: [0.13, 0.15, 0.27], raise: 0.24, color: 'white', surface: 'glow' },
      { shape: 'ball', align: true, count: 6, spread: 0.22, size: [0.07, 0.06, 0.05], raise: 0.3, color: 'crust', surface: 'stone' },
      { shape: 'cone', align: true, count: 4, spread: 0.12, size: [0.05, 0.22, 0], lean: [-14, 14], raise: 0.6, color: 'coal', surface: 'glow' },
    ],
  },
};
