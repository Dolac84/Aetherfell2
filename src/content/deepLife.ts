// Life in the dark under the land: shellbacks grazing the caps, the web spinners that lay for whatever passes, what each eats, fears and leaves behind
import type { BrainDef, BrainId, HabitatDef, ItemDef, ItemId, LootDef, MaterialDef, MaterialId, RecipeDef, StatusDef, StatusId, ThingDef, ThingId } from '../types';
import { natural } from './creatures';
import { STYLES } from './living';
import { mat } from './materials';
import { status } from './statuses';
import { TILE_LEDGER } from './tileCodes';

const T = (id: string): number => TILE_LEDGER.indexOf(id);

/** Ground where things grow down there, bare or grown over. */
const BEDS = ['caveFloor', 'mud', 'wildBed', 'wildCaps', 'rotBed', 'rotCaps'].map(T);
/** Every fungus that something eats, the dwellers' own beds among them. */
export const CAPS = ['wildCaps', 'rotCaps', 'caveCaps'];

export const DEEP_MATERIALS: Record<MaterialId, MaterialDef> = {
  silk: mat({ name: 'spun silk', sound: 'soft', hardness: 0.05, flammability: 1, burnTicks: 30, resist: { cut: 1.6, blunt: 0.35, pierce: 0.5, fire: 2.5, poison: 0, cold: 0.2 } }),
};

export const DEEP_STATUSES: Record<StatusId, StatusDef> = {
  /** A shellback rolled up: every plate outwards. Only a fire under it, or patience, opens it; a shove sends it rolling. */
  curled: status({ name: 'Curled up', tags: ['shut'], blockedBy: ['burning'], move: 0, weak: { cut: 0.12, pierce: 0.12, blunt: 0.4, fire: 1.3 }, shut: true, rolls: 0.3 }),
  /** Held in a web: the lighter the body, the longer. Cutting or burning the web lets go at once. */
  snared: status({ name: 'Caught in a web', tags: ['snare'], blockedBy: ['burning'], move: 0.08, motes: { fx: 'webThreads', rate: 5, rise: -0.2 } }),
};

export const DEEP_CREATURES: Record<ThingId, ThingDef> = {
  /** Goes from bed to bed eating caps, in small herds. Anyone it does not trust close by, and it is a ball of plates. */
  shellback: {
    name: 'shellback',
    body: { radius: 0.5, height: 0.75, mass: 140, solid: true },
    material: 'flesh',
    health: { hp: 60, armor: 3 },
    faction: 'wild',
    actor: { motion: 'quadruped', speed: 1.7, weapon: natural('Bulk', 5, 'blunt', 0.9, { push: 1.4 }) },
    brain: 'capGrazer',
    onDestroy: { loot: 'shellback' },
    despawn: 150,
    sprite: 'shellback',
    voice: 'creak',
    bleeds: true,
  },
  /** Strings a narrow way with webs and waits by them in the dark. It feels what blunders in, or hears it, and comes. */
  webSpinner: {
    name: 'web spinner',
    eyes: { at: [0.42, 0.05, 0.5], fx: 'eyeShine' },
    body: { radius: 0.5, height: 0.85, mass: 48, solid: true },
    material: 'flesh',
    health: { hp: 75, armor: 1 },
    faction: 'web',
    actor: { motion: 'quadruped', speed: 5.2, weapon: natural('Fangs', 9, 'pierce', 1.5, { effects: [{ type: 'status', id: 'poisoned', ticks: 50 }] }) },
    brain: 'weaver',
    wraps: 'cocoon',
    onDestroy: { loot: 'webSpinner' },
    despawn: 170,
    sprite: 'webSpinner',
    voice: 'chitter',
    bleeds: true,
  },
};

export const DEEP_THINGS: Record<ThingId, ThingDef> = {
  web: {
    name: 'web',
    body: { radius: 0.9, height: 1.9, mass: 2, solid: false, anchored: true },
    material: 'silk',
    health: { hp: 14, armor: 0 },
    contact: { minMass: 0.05, cooldown: 110, reach: 0.75, radius: 0, effects: [], fx: 'webThreads', holds: { status: 'snared', ticks: 100, strong: 125, most: 900, spares: ['webSpinner'] } },
    onDestroy: { radius: 1.6, effects: [{ type: 'cure', tag: 'snare' }], loot: 'web' },
    despawn: 190,
    sprite: 'web',
  },
  /** Somebody's dinner, put by: whatever its last owner had on them is still in there. */
  cocoon: {
    name: 'cocoon',
    body: { radius: 0.35, height: 0.6, mass: 22, solid: true },
    material: 'silk',
    health: { hp: 10, armor: 0 },
    carry: true,
    onDestroy: { loot: 'web' },
    despawn: 190,
    sprite: 'cocoon',
  },
};

export const DEEP_BRAINS: Record<BrainId, BrainDef> = {
  capGrazer: {
    senses: { sight: 11, dark: 1, arc: 2.2, behind: 0.5, ears: 1.1, trail: 0, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 1, distance: 14 },
      { do: 'curl', within: 7, trust: 0.35, ticks: 90 },
      { do: 'forage', within: 16, eats: ['caveCaps', 'graveCap'], tiles: CAPS, chance: 0.6, sated: 12, ticks: [70, 150] },
      { do: 'amble', within: 14, trust: 0.75, near: 2.5, chance: 0.7 },
      { do: 'follow', near: 3, far: 6, guard: 0 },
      { do: 'graze', chance: 0.3, ticks: [40, 90] },
      { do: 'wander', roam: 18, chance: 0.3 },
    ],
  },
  weaver: {
    // Feels more than it sees; what the web tells it comes to it as sound.
    senses: { sight: 5, dark: 1, arc: Math.PI, behind: 1, ears: 1.7, trail: 0, alarm: 0 },
    hate: -0.3,
    behaviours: [
      { do: 'panic' },
      { do: 'fleeFire', chance: 1, distance: 14 },
      { do: 'retreat', below: 0.35, distance: 22 },
      { do: 'forage', within: 9, eats: ['meat'], chance: 1, sated: 200, ticks: [90, 160] },
      { do: 'hunt', growl: 0.2, style: STYLES.beast, sated: 200, spares: true },
      { do: 'heed', ticks: 500 },
      { do: 'spin', web: 'web', keep: 4, within: 9, rest: 50, larder: { thing: 'cocoon', count: [0, 2], loot: 'larder' } },
      { do: 'lurk', roam: 5, chance: 0.12 },
    ],
  },
};

const U = { realm: 'underworld' } as const;
export const DEEP_HABITATS: HabitatDef[] = [
  { ...U, thing: 'shellback', tiles: BEDS, day: 4, night: 4, group: [2, 4], nightGroup: [2, 4], clear: 20, hunted: ['webSpinner', 'paleHunter'] },
  { ...U, thing: 'shellback', tiles: [T('gravel')], day: 1, night: 1, group: [1, 1], nightGroup: [1, 1], clear: 20 },
  { ...U, thing: 'webSpinner', tiles: [T('gravel')], day: 2, night: 2, group: [1, 1], nightGroup: [1, 1], clear: 45, needs: ['caveRat', 'bat'] },
  { ...U, thing: 'webSpinner', tiles: [T('caveFloor'), T('flowstone'), T('tiledFloor')], day: 1, night: 1, group: [1, 1], nightGroup: [1, 1], clear: 45, needs: ['caveRat', 'bat'], deep: 0.2 },
];

const hide = (name: string, weight: number, value: number, tint: number, grade: number, more: Partial<ItemDef> = {}): ItemDef => ({ name, category: 'material', grade, weight, value, tint, ...more });

export const DEEP_ITEMS: Record<ItemId, ItemDef> = {
  shellMeat: { name: 'Shellback meat', category: 'food', tags: ['meat'], weight: 1, value: 5, tint: 0xd8c0a8, use: [{ type: 'heal', amount: 9 }, { type: 'restore', stat: 'stamina', amount: 20 }, { type: 'sate', need: 'hunger', amount: 0.5 }] },
  roastShell: { name: 'Roast shellback', category: 'food', weight: 0.9, value: 9, tint: 0xa8603a, look: { form: 'haunch' }, use: [{ type: 'heal', amount: 24 }, { type: 'restore', stat: 'stamina', amount: 40 }, { type: 'sate', need: 'hunger', amount: 0.85 }] },
  shellPlate: hide('Shell plate', 1.8, 15, 0x5a6470, 0.9, { tags: ['hide'] }),
  spinnerSilk: hide('Spinner silk', 0.2, 9, 0xe4e6ea, 0.8, { tags: ['fibre'], look: { form: 'bundle' } }),
  // Grows where blood soaked in. Beasts with the stomach for it thrive on it; you have not.
  graveCap: { name: 'Grave cap', category: 'food', weight: 0.15, value: 7, tint: 0x9ad8b0, look: { form: 'caps', glow: 0x7ae0a8 }, use: [{ type: 'status', id: 'poisoned', ticks: 120 }, { type: 'sate', need: 'hunger', amount: 0.05 }] },
};

export const DEEP_LOOT: Record<string, LootDef> = {
  shellback: { entries: [{ item: 'shellMeat', min: 2, max: 3, chance: 1 }, { item: 'shellPlate', min: 1, max: 3, chance: 1 }] },
  webSpinner: { entries: [{ item: 'spinnerSilk', min: 2, max: 4, chance: 1 }] },
  web: { entries: [{ item: 'spinnerSilk', min: 1, max: 1, chance: 0.4 }] },
  // What whoever was wrapped up in there had on them.
  larder: { entries: [{ item: 'coin', min: 3, max: 18, chance: 0.6 }, { item: 'torch', min: 1, max: 2, chance: 0.3 }, { item: 'bread', min: 1, max: 2, chance: 0.25 }, { item: 'healingDraught', min: 1, max: 1, chance: 0.12 }, { item: '', gear: { qualities: ['common', 'fine'], wear: [0.1, 0.5] }, min: 1, max: 1, chance: 0.3 }] },
  'yield.graveCaps': { entries: [{ item: 'graveCap', min: 1, max: 2, chance: 1 }] },
};

export const DEEP_RECIPES: Record<string, RecipeDef> = {
  roastShell: { name: 'Roast shellback', takes: [{ item: 'shellMeat', count: 1 }], makes: { item: 'roastShell' }, heat: true, skill: 'craft', seconds: 5 },
  graveVial: { name: 'Nightshade vial from grave caps', takes: [{ item: 'graveCap', count: 2 }, { item: 'clay', count: 1 }], makes: { item: 'nightshade' }, heat: true, skill: 'craft', level: 2, seconds: 10 },
};
