// Life in the sea and the dark rivers under the land: seals on the beaches, sharks in warm water, the serpent of the haunted stretches, and what they leave behind
import { Tile } from '../types';
import type { ArtDef, ArtId, ArtPart, BrainDef, BrainId, HabitatDef, ItemDef, ItemId, LootDef, RecipeDef, ThingDef, ThingId, Vec3 } from '../types';
import { natural } from './creatures';

export const SEA_CREATURES: Record<ThingId, ThingDef> = {
  /** Lies about on beaches in herds, slips into the water when anyone comes near, follows the shoals. */
  seal: {
    name: 'seal',
    body: { radius: 0.5, height: 0.75, mass: 110, solid: true },
    material: 'fur',
    health: { hp: 70, armor: 0 },
    faction: 'wild',
    actor: { motion: 'swimmer', speed: 1.7, weapon: natural('Teeth', 7, 'pierce', 1.2), swim: { speed: 2.6, dash: 6.5, turn: 2.6, climb: 2.5, room: 1.1, depth: [-0.15, 2.5], breath: 14, rear: 0.4, shore: true } },
    brain: 'basker',
    onDestroy: { loot: 'seal' },
    despawn: 150,
    sprite: 'seal',
    voice: 'bark',
    bleeds: true,
  },
  /** Hunts in open water. It goes for whatever swims, from much further off once there is blood in the water. */
  shark: {
    name: 'shark',
    body: { radius: 0.5, height: 0.8, mass: 260, solid: true },
    material: 'flesh',
    health: { hp: 130, armor: 1 },
    faction: 'brine',
    actor: { motion: 'swimmer', speed: 0.4, weapon: natural('Jaws', 17, 'cut', 1.5), swim: { speed: 2.4, dash: 7, turn: 1.7, climb: 2, room: 1.6, depth: [-0.2, 3], breath: 18, rear: 0.35 } },
    brain: 'seaHunter',
    onDestroy: { loot: 'shark' },
    despawn: 170,
    sprite: 'shark',
    bleeds: true,
  },
  /** Keeps to its own stretch of deep water and breaks what sails there. It hears a hull under way and sees a lamp from below. */
  seaSerpent: {
    name: 'sea serpent',
    body: { radius: 0.9, height: 1.6, mass: 2600, solid: true },
    material: 'flesh',
    health: { hp: 520, armor: 4 },
    faction: 'brine',
    actor: { motion: 'swimmer', speed: 0.4, weapon: natural('Fangs', 26, 'pierce', 2.8, { push: 2.5 }), swim: { speed: 3, dash: 8, turn: 1.1, climb: 2.4, room: 3, depth: [-0.7, 6], breath: 26, rear: 1.9 } },
    brain: 'hullbreaker',
    onDestroy: { loot: 'seaSerpent' },
    despawn: 240,
    sprite: 'seaSerpent',
    voice: 'bellow',
    bleeds: true,
  },
  /** Waits on the bed of the rivers under the land. A light over the water brings it up under the boat that carries it. */
  candlejaw: {
    name: 'candlejaw',
    body: { radius: 0.6, height: 0.9, mass: 420, solid: true },
    material: 'flesh',
    health: { hp: 160, armor: 1 },
    faction: 'brine',
    actor: { motion: 'swimmer', speed: 0.4, weapon: natural('Needle teeth', 15, 'pierce', 1.9, { push: 1 }), swim: { speed: 1.8, dash: 5.5, turn: 1.9, climb: 2, room: 1.3, depth: [0.2, 1.2], breath: 40, rear: 0.7 } },
    brain: 'lampRiser',
    onDestroy: { loot: 'candlejaw' },
    despawn: 150,
    sprite: 'candlejaw',
    voice: 'click',
    light: { r: 0.42, g: 0.86, b: 0.8, radius: 4, flicker: 0.1, flame: false },
    bleeds: true,
  },
};

export const SEA_BRAINS: Record<BrainId, BrainDef> = {
  /** Seals: into the water and away from anyone they do not trust, else after fish or asleep on the sand. */
  basker: {
    senses: { sight: 18, dark: 0.7, arc: 2.6, behind: 0.6, ears: 1.3, trail: 0, alarm: 0 },
    hate: -0.3,
    startle: 14,
    behaviours: [
      { do: 'panic' },
      { do: 'dive', within: 9, distance: 24 },
      { do: 'feed', within: 60, eats: 1, sated: 150 },
      { do: 'haul', within: 70, chance: 0.12, stay: [300, 1200] },
      { do: 'prowl', roam: 30 },
    ],
  },
  /** Sharks: a meal floating by first, then the shoals, then anything warm in the water. */
  seaHunter: {
    senses: { sight: 20, dark: 1.1, arc: 2.6, behind: 0.7, ears: 1.3, trail: 0, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'retreat', below: 0.3, distance: 40 },
      { do: 'feed', within: 40, eats: 1, sated: 90 },
      { do: 'hunt', growl: 0, sated: 120, spares: true, upTo: 1.4, blood: 90 },
      { do: 'prowl', roam: 60 },
    ],
  },
  /** The serpent: thrown meat buys a boat time; else it breaks her open from below and takes whoever ends up in the water. */
  hullbreaker: {
    senses: { sight: 26, dark: 1.4, arc: 3.15, behind: 1, ears: 1.6, trail: 0, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'retreat', below: 0.25, distance: 80 },
      { do: 'feed', within: 55, eats: 3, sated: 100 },
      { do: 'ram', within: 110, sight: 0.15, noise: 0.5, glow: 0.45, rest: 20 },
      { do: 'hunt', growl: 0.2, sated: 150, spares: true, blood: 110 },
      { do: 'prowl', roam: 110 },
    ],
  },
  /** Candlejaws: a dark boat rowed softly goes over them; a lit one does not. Meat over the side keeps one busy. */
  lampRiser: {
    senses: { sight: 14, dark: 1, arc: 2.6, behind: 0.7, ears: 1.2, trail: 0, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'retreat', below: 0.35, distance: 40 },
      { do: 'feed', within: 30, eats: 2, sated: 90 },
      { do: 'ram', within: 55, sight: 0.05, noise: 0.15, glow: 0.8, rest: 14 },
      { do: 'hunt', growl: 0, sated: 120, spares: true, upTo: 1.4, blood: 60 },
      { do: 'prowl', roam: 40 },
    ],
  },
};

export const SEA_HABITATS: HabitatDef[] = [
  // Seals crowd cold quiet beaches, away from towns; gulls wheel wherever a shoal runs near the top.
  { thing: 'seal', tiles: [Tile.Sand], seasons: { summer: 0.7, winter: 1.4 }, day: 3, night: 3, group: [2, 5], nightGroup: [2, 5], clear: 60, biomes: { weights: { beach: 1.4 }, elsewhere: 0 } },
  { thing: 'gull', tiles: [], water: { depth: [0.8, 90], shoal: true }, seasons: { winter: 0.6 }, day: 5, night: 0, group: [3, 6], nightGroup: [0, 0] },
  { thing: 'seal', tiles: [], water: { depth: [1.5, 14], shoal: true }, day: 2, night: 1, group: [1, 3], nightGroup: [1, 2] },
  // Sharks come in with the warm months.
  { thing: 'shark', tiles: [], water: { depth: [2.2, 90] }, seasons: { summer: 1.6, spring: 1, autumn: 0.8, winter: 0.2 }, day: 1, night: 2, group: [1, 1], nightGroup: [1, 2], haunts: { share: 0.4, size: 512, stock: 2, regrow: 12 } },
  { thing: 'seaSerpent', tiles: [], water: { depth: [6, 400] }, day: 1, night: 1, group: [1, 1], nightGroup: [1, 1], haunts: { share: 0.14, size: 768, stock: 1, regrow: 40 }, wrecks: 6 },
  { thing: 'candlejaw', realm: 'underworld', tiles: [], water: { depth: [1.4, 40], fresh: true }, day: 2, night: 2, group: [1, 1], nightGroup: [1, 1], haunts: { share: 0.6, size: 256, stock: 2, regrow: 14 } },
];

const food = (name: string, weight: number, value: number, tint: number, heal: number, stamina: number, fills: number, more: Partial<ItemDef> = {}): ItemDef => ({
  name, category: 'food', weight, value, tint, use: [{ type: 'heal', amount: heal }, { type: 'restore', stat: 'stamina', amount: stamina }, { type: 'sate', need: 'hunger', amount: fills }], ...more,
});

export const SEA_ITEMS: Record<ItemId, ItemDef> = {
  sealMeat: food('Seal meat', 1.4, 7, 0x6e2a28, 16, 26, 0.6, { tags: ['meat'] }),
  sharkMeat: food('Shark meat', 1.6, 7, 0xc8a49a, 12, 24, 0.55, { tags: ['meat'] }),
  serpentMeat: food('Serpent meat', 2.4, 26, 0x9ab0a0, 40, 60, 1, { tags: ['meat'] }),
  roastSeaMeat: food('Roast sea meat', 1.4, 12, 0x5a3420, 32, 48, 0.95, { look: { form: 'haunch' } }),
  // Fat off a seal or a shark: a slick lump that beasts of the sea come to, or lamp oil once it has been over a fire.
  blubber: food('Blubber', 1.5, 9, 0xe8d8b8, 2, 10, 0.35, { look: { form: 'lump' } }),
  candlejawMeat: food('Candlejaw meat', 1.8, 9, 0xe0d4d0, 14, 26, 0.6, { tags: ['meat'] }),
  sealPelt: { name: 'Seal pelt', category: 'material', tags: ['hide'], grade: 0.7, weight: 2, value: 18, tint: 0x6e7478 },
  sharkSkin: { name: 'Shark skin', category: 'material', tags: ['hide'], grade: 0.55, weight: 2.2, value: 16, tint: 0x5e6e7a },
  serpentHide: { name: 'Serpent hide', category: 'material', tags: ['hide'], grade: 1.3, weight: 3, value: 70, tint: 0x2e6a62 },
  candlejawSkin: { name: 'Candlejaw skin', category: 'material', tags: ['hide'], grade: 0.8, weight: 2.4, value: 26, tint: 0xc8bcc4 },
  candlejawLure: { name: 'Candlejaw lure', category: 'material', weight: 0.4, value: 30, tint: 0x8ae0d0, look: { form: 'lump', glow: 0x6ad8c8 } },
  // It never burns down, lights no fires and shines on under water; it draws what a flame draws.
  coldTorch: {
    name: 'Cold torch', category: 'weapon', weight: 0.9, value: 45, tint: 0x8ae0d0, look: { form: 'torch', glow: 0x6ad8c8 }, light: { r: 0.42, g: 0.86, b: 0.8, radius: 7, flicker: 0.05, flame: false }, durability: 60, material: 'wood',
    weapon: { ...natural('Cold torch', 5, 'blunt', 1.8, { push: 0.8 }), speed: 0.95 },
  },
  serpentTooth: { name: 'Serpent tooth', category: 'material', tags: ['marvel'], weight: 0.8, value: 55, tint: 0xe6e0cc, look: { form: 'tooth' } },
};

export const SEA_LOOT: Record<string, LootDef> = {
  candlejaw: { entries: [{ item: 'candlejawLure', min: 1, max: 1, chance: 1 }, { item: 'candlejawMeat', min: 2, max: 3, chance: 1 }, { item: 'candlejawSkin', min: 1, max: 2, chance: 1 }] },
  seal: { entries: [{ item: 'sealMeat', min: 1, max: 2, chance: 1 }, { item: 'blubber', min: 1, max: 3, chance: 1 }, { item: 'sealPelt', min: 1, max: 1, chance: 1 }] },
  shark: { entries: [{ item: 'sharkMeat', min: 2, max: 3, chance: 1 }, { item: 'blubber', min: 1, max: 1, chance: 0.6 }, { item: 'sharkSkin', min: 1, max: 2, chance: 1 }] },
  // Its belly holds what it took off the boats before yours.
  seaSerpent: { entries: [{ item: 'serpentHide', min: 6, max: 9, chance: 1 }, { item: 'serpentTooth', min: 2, max: 4, chance: 1 }, { item: 'serpentMeat', min: 3, max: 5, chance: 1 }, { item: 'coin', min: 20, max: 90, chance: 0.8 }, { item: 'darkPearl', min: 1, max: 2, chance: 0.5 }, { item: '', gear: { qualities: ['common', 'fine'], wear: [0.04, 0.24] }, min: 1, max: 1, chance: 0.5 }] },
};

export const SEA_RECIPES: Record<string, RecipeDef> = {
  roastCandlejaw: { name: 'Roast candlejaw', takes: [{ item: 'candlejawMeat', count: 1 }], makes: { item: 'roastSeaMeat' }, heat: true, skill: 'craft', seconds: 6 },
  coldTorch: { name: 'Cold torch', takes: [{ item: 'candlejawLure', count: 1 }, { item: 'plank', count: 1 }, { tag: 'fibre', count: 2 }], makes: { item: 'coldTorch' }, skill: 'craft', seconds: 5 },
  roastSeal: { name: 'Roast seal', takes: [{ item: 'sealMeat', count: 1 }], makes: { item: 'roastSeaMeat' }, heat: true, skill: 'craft', seconds: 6 },
  roastShark: { name: 'Roast shark', takes: [{ item: 'sharkMeat', count: 1 }], makes: { item: 'roastSeaMeat' }, heat: true, skill: 'craft', seconds: 6 },
  roastSerpent: { name: 'Roast serpent', takes: [{ item: 'serpentMeat', count: 1 }], makes: { item: 'roastSeaMeat', count: 3 }, heat: true, skill: 'craft', seconds: 9 },
  lampOil: { name: 'Lamp oil from blubber', takes: [{ item: 'blubber', count: 2 }, { item: 'clay', count: 1 }], makes: { item: 'oilFlask' }, heat: true, skill: 'craft', seconds: 8 },
};

const v = (f: number, u: number, s: number): Vec3 => [f, u, s];

/** The serpent's back: humps hung one behind the other, each lifting a beat after the one before it. */
const COILS = [[1.1, 0.62, 0.62], [0.1, 0.66, 0.6], [-0.95, 0.62, 0.54], [-1.95, 0.56, 0.46], [-2.85, 0.5, 0.36], [-3.65, 0.44, 0.25], [-4.3, 0.4, 0.15]] as const;
const coils = (): ArtPart[] => COILS.flatMap(([f, u, r], i): ArtPart[] => [
  { id: `coil${i}`, ...(i ? { parent: `coil${i - 1}` } : {}), shape: 'ball', at: v(f, u, 0), size: v(Math.max(r * 1.25, 0.52), r * 0.95, r * 0.8), pivot: v(f + 0.55, u, 0), color: i % 2 ? 'coat' : 'back', surface: 'scales', idle: 3, stride: { swing: 11, phase: i * 0.21 } },
  { parent: `coil${i}`, shape: 'ball', at: v(f, u - r * 0.35, 0), size: v(r * 1.1, r * 0.62, r * 0.66), color: 'belly', surface: 'scales' },
  { parent: `coil${i}`, shape: 'cone', at: v(f - 0.1, u + r * 0.8, 0), size: v(r * 0.5, r * 0.9, 0.05), tilt: -32, color: 'fin', surface: 'leaves' },
]);

export const SEA_ART: Record<ArtId, ArtDef> = {
  seal: {
    ppm: 24,
    parts: [
      { id: 'body', shape: 'ball', at: v(0, 0.3, 0), size: v(0.62, 0.27, 0.27), color: 'coat', surface: 'fur', idle: 2, stride: { swing: 5, phase: 0 } },
      { parent: 'body', shape: 'ball', at: v(0.05, 0.2, 0), size: v(0.55, 0.2, 0.24), color: 'belly', surface: 'fur' },
      { parent: 'body', shape: 'ball', at: v(-0.55, 0.22, 0), size: v(0.34, 0.15, 0.15), color: 'coat', surface: 'fur' },
      { parent: 'body', shape: 'ball', at: v(-0.92, 0.16, 0.09), size: v(0.17, 0.04, 0.09), yaw: 14, color: 'flipper', surface: 'hide', mirror: true, idle: 5, stride: { swing: 16, phase: 0.4 } },
      { id: 'neck', parent: 'body', shape: 'ball', at: v(0.5, 0.42, 0), size: v(0.24, 0.24, 0.2), tilt: 40, pivot: v(0.35, 0.32, 0), color: 'coat', surface: 'fur', act: 'neck', idle: 4 },
      { id: 'head', parent: 'neck', shape: 'ball', at: v(0.7, 0.58, 0), size: v(0.17, 0.14, 0.14), color: 'coat', surface: 'fur', wear: 'head' },
      { parent: 'head', shape: 'ball', at: v(0.84, 0.54, 0), size: v(0.09, 0.075, 0.085), color: 'muzzle', surface: 'fur' },
      { parent: 'head', shape: 'ball', at: v(0.925, 0.57, 0), size: v(0.022, 0.022, 0.03), color: 'nose' },
      { parent: 'head', shape: 'ball', at: v(0.8, 0.63, 0.085), size: v(0.028, 0.028, 0.02), color: 'eye', surface: 'smooth', mirror: true },
      { parent: 'body', shape: 'ball', at: v(0.28, 0.1, 0.27), size: v(0.1, 0.035, 0.17), roll: -22, pivot: v(0.28, 0.2, 0.2), color: 'flipper', surface: 'hide', mirror: true, stride: { swing: 26, phase: 0 } },
    ],
    colors: { coat: ['#6e7478', '#5a5c58', '#7c7468', '#8a8c88'], belly: ['#a8a69c', '#948e80'], flipper: ['#3e4244', '#45403a'], muzzle: ['#b4b0a4', '#a09a8c'], nose: ['#141210'], eye: ['#0e0c0c'] },
    gait: { stride: 0.9, bounce: 0.05, hop: true },
    attack: { lean: 16, lunge: 0.25 },
    build: { tall: [0.9, 1.1], wide: [0.9, 1.15] },
    vary: 0.12,
  },
  shark: {
    ppm: 20,
    parts: [
      { id: 'body', shape: 'ball', at: v(0.1, 0.42, 0), size: v(0.95, 0.27, 0.26), color: 'back', surface: 'hide' },
      { parent: 'body', shape: 'ball', at: v(0.15, 0.33, 0), size: v(0.88, 0.21, 0.23), color: 'belly', surface: 'hide' },
      { parent: 'body', shape: 'cone', at: v(0.05, 0.62, 0), size: v(0.2, 0.42, 0.03), tilt: -34, color: 'fin', surface: 'hide' },
      { parent: 'body', shape: 'cone', at: v(0.35, 0.28, 0.2), size: v(0.14, 0.48, 0.03), tilt: -30, roll: -112, color: 'fin', surface: 'hide', mirror: true },
      { id: 'tail', parent: 'body', shape: 'ball', at: v(-0.95, 0.42, 0), size: v(0.42, 0.11, 0.08), pivot: v(-0.6, 0.42, 0), color: 'back', surface: 'hide', idle: 7, stride: { swing: 7, phase: 0.2 } },
      { parent: 'tail', shape: 'cone', at: v(-1.24, 0.45, 0), size: v(0.12, 0.46, 0.025), tilt: -38, color: 'fin', surface: 'hide' },
      { parent: 'tail', shape: 'cone', at: v(-1.22, 0.4, 0), size: v(0.09, 0.28, 0.025), tilt: -142, color: 'fin', surface: 'hide' },
      { id: 'head', parent: 'body', shape: 'ball', at: v(0.92, 0.43, 0), size: v(0.32, 0.17, 0.18), pivot: v(0.7, 0.42, 0), color: 'back', surface: 'hide', act: 'neck' },
      { parent: 'head', shape: 'box', at: v(0.98, 0.3, 0), size: v(0.14, 0.025, 0.12), color: 'maw' },
      { parent: 'head', shape: 'box', at: v(1.02, 0.325, 0), size: v(0.1, 0.018, 0.105), color: 'teeth', surface: 'shell' },
      { parent: 'head', shape: 'ball', at: v(1.02, 0.47, 0.145), size: v(0.024, 0.024, 0.016), color: 'eye', surface: 'smooth', mirror: true },
    ],
    colors: { back: ['#4e5c68', '#5a6872', '#46525e'], belly: ['#d8dcd8', '#c8ccc8'], fin: ['#3e4a56', '#46525c'], maw: ['#5a1e20'], teeth: ['#eeeadc'], eye: ['#0a0a0c'] },
    gait: { stride: 2.2, bounce: 0, sway: 5 },
    attack: { lean: 10, lunge: 0.45 },
    build: { tall: [0.9, 1.1], wide: [0.9, 1.2] },
    vary: 0.08,
  },
  candlejaw: {
    ppm: 20,
    parts: [
      { id: 'body', shape: 'ball', at: v(0, 0.45, 0), size: v(0.8, 0.36, 0.34), color: 'coat', surface: 'hide' },
      { parent: 'body', shape: 'ball', at: v(0.05, 0.33, 0), size: v(0.72, 0.27, 0.3), color: 'belly', surface: 'hide' },
      { parent: 'body', shape: 'cone', at: v(-0.15, 0.78, 0), size: v(0.4, 0.4, 0.03), tilt: -30, color: 'fin', surface: 'leaves' },
      { parent: 'body', shape: 'cone', at: v(0.2, 0.28, 0.3), size: v(0.16, 0.42, 0.03), tilt: -30, roll: -115, color: 'fin', surface: 'leaves', mirror: true },
      { id: 'tail', parent: 'body', shape: 'ball', at: v(-0.95, 0.44, 0), size: v(0.5, 0.14, 0.09), pivot: v(-0.6, 0.44, 0), color: 'coat', surface: 'hide', idle: 6, stride: { swing: 9, phase: 0.2 } },
      { parent: 'tail', shape: 'cone', at: v(-1.4, 0.46, 0), size: v(0.4, 0.5, 0.025), tilt: -90, color: 'fin', surface: 'leaves' },
      { id: 'head', parent: 'body', shape: 'ball', at: v(0.75, 0.52, 0), size: v(0.42, 0.32, 0.34), pivot: v(0.5, 0.45, 0), color: 'coat', surface: 'hide', act: 'neck' },
      { parent: 'head', shape: 'box', at: v(0.98, 0.42, 0), size: v(0.3, 0.12, 0.27), color: 'maw' },
      { parent: 'head', shape: 'box', at: v(1, 0.27, 0), size: v(0.36, 0.06, 0.28), tilt: 12, color: 'belly', surface: 'hide' },
      { parent: 'head', shape: 'cone', at: v(1.22, 0.42, 0.12), size: v(0.03, 0.22, 0.03), color: 'teeth', surface: 'shell', mirror: true },
      { parent: 'head', shape: 'cone', at: v(1.02, 0.42, 0.24), size: v(0.03, 0.2, 0.03), color: 'teeth', surface: 'shell', mirror: true },
      { parent: 'head', shape: 'cone', at: v(1.12, 0.5, 0.2), size: v(0.025, 0.15, 0.025), tilt: 180, color: 'teeth', surface: 'shell', mirror: true },
      { parent: 'head', shape: 'ball', at: v(0.92, 0.7, 0.24), size: v(0.05, 0.05, 0.03), color: 'eye', surface: 'smooth', mirror: true },
      { id: 'rod', parent: 'head', shape: 'ball', at: v(0.98, 1.02, 0), size: v(0.05, 0.36, 0.05), tilt: 38, pivot: v(0.75, 0.8, 0), color: 'fin', surface: 'hide', idle: 8 },
      { parent: 'rod', shape: 'ball', at: v(1.18, 1.26, 0), size: v(0.09, 0.09, 0.09), color: 'lure', surface: 'glow' },
    ],
    colors: { coat: ['#c8bcc4', '#b8b0b8', '#d0c0bc'], belly: ['#ece2de', '#e0d6d8'], fin: ['#a8707c', '#8e6a80'], maw: ['#7a2430'], teeth: ['#f0ecdc'], eye: ['#e8f0f0'], lure: ['#8af0e0', '#a0f0c8'] },
    gait: { stride: 2.4, bounce: 0, sway: 5 },
    attack: { lean: 10, lunge: 0.6 },
    build: { tall: [0.9, 1.15], wide: [0.9, 1.15] },
    vary: 0.06,
  },
  seaSerpent: {
    ppm: 13,
    parts: [
      ...coils(),
      { parent: 'coil6', shape: 'cone', at: v(-4.65, 0.42, 0), size: v(0.24, 0.85, 0.04), tilt: -96, color: 'fin', surface: 'leaves' },
      { id: 'neck', parent: 'coil0', shape: 'ball', at: v(1.75, 0.95, 0), size: v(0.42, 0.75, 0.42), tilt: 42, pivot: v(1.35, 0.6, 0), color: 'coat', surface: 'scales', act: 'neck', idle: 4 },
      { id: 'throat', parent: 'neck', shape: 'ball', at: v(2.3, 1.55, 0), size: v(0.33, 0.62, 0.34), tilt: 34, pivot: v(2, 1.3, 0), color: 'back', surface: 'scales', act: 'neck', idle: 3 },
      { parent: 'neck', shape: 'cone', at: v(1.5, 1.35, 0), size: v(0.34, 0.6, 0.04), tilt: -40, color: 'fin', surface: 'leaves' },
      { id: 'head', parent: 'throat', shape: 'ball', at: v(2.75, 1.98, 0), size: v(0.5, 0.27, 0.3), tilt: -8, color: 'coat', surface: 'scales', wear: 'head' },
      { parent: 'head', shape: 'box', at: v(3.2, 1.97, 0), size: v(0.36, 0.13, 0.2), tilt: -8, color: 'back', surface: 'scales' },
      { parent: 'head', shape: 'box', at: v(3.05, 1.76, 0), size: v(0.42, 0.07, 0.17), tilt: 10, color: 'belly', surface: 'scales' },
      { parent: 'head', shape: 'box', at: v(3.12, 1.85, 0), size: v(0.36, 0.05, 0.15), color: 'maw' },
      { parent: 'head', shape: 'cone', at: v(3.42, 1.82, 0.13), size: v(0.035, 0.2, 0.035), tilt: 180, color: 'teeth', surface: 'shell', mirror: true },
      { parent: 'head', shape: 'cone', at: v(3.15, 1.82, 0.16), size: v(0.03, 0.14, 0.03), tilt: 180, color: 'teeth', surface: 'shell', mirror: true },
      { parent: 'head', shape: 'ball', at: v(2.98, 2.12, 0.2), size: v(0.07, 0.055, 0.05), color: 'eye', surface: 'glow', mirror: true },
      { parent: 'head', shape: 'cone', at: v(2.5, 2.2, 0.17), size: v(0.07, 0.55, 0.05), tilt: -62, roll: -14, color: 'horn', surface: 'shell', mirror: true },
      { parent: 'head', shape: 'cone', at: v(2.55, 1.9, 0.3), size: v(0.2, 0.5, 0.03), tilt: -70, roll: -48, color: 'fin', surface: 'leaves', mirror: true },
    ],
    colors: { coat: ['#2e6a62', '#2a5a66', '#3a6a4e'], back: ['#234e4c', '#20444e'], belly: ['#a8b48e', '#98a898'], fin: ['#8a4a3a', '#7a5a34', '#5a3a5e'], maw: ['#6a1e24'], teeth: ['#ece4cc'], eye: ['#f0c23a', '#e06a2a'], horn: ['#c8bc98', '#a89a78'] },
    gait: { stride: 5, bounce: 0.06, sway: 3 },
    attack: { lean: 12, lunge: 0.9 },
    build: { tall: [0.95, 1.08], wide: [0.95, 1.1] },
    vary: 0.06,
  },
};
