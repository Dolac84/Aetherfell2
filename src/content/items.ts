import { runeForm } from './runeArt';
import type { ItemDef, ItemId, ItemStack, RuneId, WeaponStats } from '../types';
import { RUNES } from './runes';
import { GATHERED } from './itemsGathered';

/** Gliders are worn on the back: they turn nothing aside, it is just where they go. */
const BACK = { region: 'back', armor: 0, resist: {} };

function weapon(name: string, p: Partial<WeaponStats> & Pick<WeaponStats, 'damage' | 'kind' | 'reach'>): WeaponStats {
  return { name, speed: 1, push: 1, tint: { r: 180, g: 186, b: 196 }, ...p };
}

/** Inventory goods. A new potion, food, throwable or tool is just a new entry here; weapons and armour are gear (content/gear.ts). */
export const ITEMS: Record<ItemId, ItemDef> = {
  coin: { name: 'Silver coin', category: 'currency', weight: 0.01, value: 1, tint: 0xd8d8e8 },
  healingDraught: { name: 'Healing draught', category: 'potion', weight: 0.3, value: 12, tint: 0xd04040, channel: 24, use: [{ type: 'heal', amount: 5 }, { type: 'knit', share: 0.3 }, { type: 'status', id: 'mending', ticks: 160 }] },
  manaTonic: { name: 'Aether tonic', category: 'potion', weight: 0.3, value: 14, tint: 0x4070e0, look: { sparkle: true, glow: 0xb0d0ff }, use: [{ type: 'restore', stat: 'mana', amount: 45 }] },
  antidote: { name: 'Bitterroot antidote', category: 'potion', weight: 0.2, value: 10, tint: 0x60b050, use: [{ type: 'cure', tag: 'poison' }, { type: 'heal', amount: 5 }] },
  regrowthDraught: { name: 'Regrowth draught', category: 'potion', weight: 0.3, value: 60, tint: 0x30c890, look: { sparkle: true, glow: 0xa0ffd0 }, use: [{ type: 'regrow', count: 1 }, { type: 'cure', tag: 'wound' }, { type: 'heal', amount: 10 }] },
  vigourTonic: { name: 'Vigour tonic', category: 'potion', weight: 0.3, value: 10, tint: 0xe0c040, use: [{ type: 'restore', stat: 'stamina', amount: 80 }] },
  bread: { name: 'Bread', category: 'food', weight: 0.2, value: 2, tint: 0xc09050, use: [{ type: 'heal', amount: 10 }, { type: 'restore', stat: 'stamina', amount: 30 }, { type: 'sate', need: 'hunger', amount: 0.45 }] },
  venison: { name: 'Venison', category: 'food', tags: ['meat'], weight: 1, value: 6, tint: 0x9a3a2a, use: [{ type: 'heal', amount: 16 }, { type: 'restore', stat: 'stamina', amount: 30 }, { type: 'sate', need: 'hunger', amount: 0.7 }] },
  hareMeat: { name: 'Hare meat', category: 'food', tags: ['meat'], weight: 0.4, value: 3, tint: 0xa04a3a, look: { form: 'carcass' }, use: [{ type: 'heal', amount: 8 }, { type: 'restore', stat: 'stamina', amount: 15 }, { type: 'sate', need: 'hunger', amount: 0.35 }] },
  caveCaps: { name: 'Mushroom caps', category: 'food', weight: 0.1, value: 1, tint: 0xc8b090, look: { form: 'caps' }, use: [{ type: 'restore', stat: 'stamina', amount: 4 }, { type: 'sate', need: 'hunger', amount: 0.15 }] },
  berries: { name: 'Berries', category: 'food', weight: 0.05, value: 1, tint: 0xa02a4a, look: { form: 'berries' }, use: [{ type: 'heal', amount: 2 }, { type: 'restore', stat: 'stamina', amount: 5 }, { type: 'sate', need: 'hunger', amount: 0.1 }] },
  ratMeat: { name: 'Rat meat', category: 'food', tags: ['meat'], weight: 0.2, value: 1, tint: 0x8a4a3e, look: { form: 'carcass', features: ['tail'] }, use: [{ type: 'heal', amount: 4 }, { type: 'restore', stat: 'stamina', amount: 8 }, { type: 'sate', need: 'hunger', amount: 0.2 }] },
  boarMeat: { name: 'Boar meat', category: 'food', tags: ['meat'], weight: 1.2, value: 7, tint: 0x8a3428, look: { form: 'joint' }, use: [{ type: 'heal', amount: 18 }, { type: 'restore', stat: 'stamina', amount: 35 }, { type: 'sate', need: 'hunger', amount: 0.8 }] },
  goatMeat: { name: 'Ibex meat', category: 'food', tags: ['meat'], weight: 0.7, value: 4, tint: 0x963e2e, look: { form: 'chop' }, use: [{ type: 'heal', amount: 12 }, { type: 'restore', stat: 'stamina', amount: 22 }, { type: 'sate', need: 'hunger', amount: 0.5 }] },
  horseMeat: { name: 'Horse meat', category: 'food', tags: ['meat'], weight: 1.5, value: 7, tint: 0x8e3a30, look: { form: 'ribs' }, use: [{ type: 'heal', amount: 20 }, { type: 'restore', stat: 'stamina', amount: 35 }, { type: 'sate', need: 'hunger', amount: 0.85 }] },
  bearMeat: { name: 'Bear meat', category: 'food', tags: ['meat'], weight: 1.6, value: 8, tint: 0x7e2e24, look: { form: 'steak' }, use: [{ type: 'heal', amount: 22 }, { type: 'restore', stat: 'stamina', amount: 40 }, { type: 'sate', need: 'hunger', amount: 0.9 }] },
  // Fire makes each meat better by its own worth: a boar's haunch roasts into more than a rat does (recipes.ts roast rows).
  roastRat: { name: 'Roast rat', category: 'food', weight: 0.2, value: 2, tint: 0x6e3a26, look: { form: 'carcass', features: ['tail', 'seared'] }, use: [{ type: 'heal', amount: 7 }, { type: 'restore', stat: 'stamina', amount: 12 }, { type: 'sate', need: 'hunger', amount: 0.25 }] },
  roastHare: { name: 'Roast hare', category: 'food', weight: 0.4, value: 5, tint: 0x74401e, look: { form: 'carcass', features: ['seared'] }, use: [{ type: 'heal', amount: 13 }, { type: 'restore', stat: 'stamina', amount: 22 }, { type: 'sate', need: 'hunger', amount: 0.45 }] },
  roastGoat: { name: 'Roast ibex', category: 'food', weight: 0.7, value: 7, tint: 0x6c3a1e, look: { form: 'chop', features: ['seared'] }, use: [{ type: 'heal', amount: 19 }, { type: 'restore', stat: 'stamina', amount: 30 }, { type: 'sate', need: 'hunger', amount: 0.6 }] },
  roastVenison: { name: 'Roast venison', category: 'food', weight: 1, value: 9, tint: 0x6a3a1e, look: { form: 'haunch', features: ['seared'] }, use: [{ type: 'heal', amount: 25 }, { type: 'restore', stat: 'stamina', amount: 40 }, { type: 'sate', need: 'hunger', amount: 0.8 }] },
  roastBoar: { name: 'Roast boar', category: 'food', weight: 1.2, value: 11, tint: 0x66341a, look: { form: 'joint', features: ['seared'] }, use: [{ type: 'heal', amount: 28 }, { type: 'restore', stat: 'stamina', amount: 45 }, { type: 'sate', need: 'hunger', amount: 0.9 }] },
  roastHorse: { name: 'Roast horse', category: 'food', weight: 1.5, value: 11, tint: 0x6a361e, look: { form: 'ribs', features: ['seared'] }, use: [{ type: 'heal', amount: 30 }, { type: 'restore', stat: 'stamina', amount: 45 }, { type: 'sate', need: 'hunger', amount: 0.95 }] },
  roastBear: { name: 'Roast bear', category: 'food', weight: 1.6, value: 13, tint: 0x5e301a, look: { form: 'steak', features: ['seared'] }, use: [{ type: 'heal', amount: 34 }, { type: 'restore', stat: 'stamina', amount: 50 }, { type: 'sate', need: 'hunger', amount: 1 }] },
  oilFlask: {
    name: 'Lamp-oil flask',
    category: 'throwable',
    weight: 0.6,
    value: 5,
    tint: 0x806020,
    look: { level: 0.55 },
    thrown: { speed: 13 },
    onBreak: { radius: 1.6, effects: [{ type: 'coat', liquid: 'oil', amount: 4 }] },
  },
  frostFlask: {
    name: 'Rimewater flask',
    category: 'throwable',
    weight: 0.6,
    value: 18,
    tint: 0xa0e0ff,
    look: { sparkle: true },
    thrown: { speed: 13 },
    onBreak: { radius: 2.4, effects: [{ type: 'chill', amount: 1 }, { type: 'damage', amount: 4, kind: 'cold' }] },
  },
  nightshade: {
    name: 'Nightshade vial',
    category: 'throwable',
    weight: 0.3,
    value: 15,
    tint: 0x704090,
    thrown: { speed: 14 },
    onBreak: { radius: 2.2, effects: [{ type: 'status', id: 'poisoned', ticks: 200 }] },
  },
  firePot: {
    name: 'Fire pot',
    category: 'throwable',
    weight: 0.9,
    value: 16,
    tint: 0xe06020,
    thrown: { speed: 12 },
    onBreak: { radius: 1.8, effects: [{ type: 'coat', liquid: 'oil', amount: 2 }, { type: 'heat', amount: 1 }, { type: 'damage', amount: 8, kind: 'fire' }] },
  },
  // A burning brand: lights the way while it is in your hand, hits for little but sets what it touches alight.
  torch: {
    name: 'Torch',
    category: 'weapon',
    weight: 0.8,
    value: 3,
    tint: 0xe8a040,
    look: { form: 'torch', glow: 0xffb050 },
    light: { r: 1, g: 0.62, b: 0.28, radius: 9, flicker: 0.25, flame: true },
    quench: { into: 'spentTorch', soak: 0.3, by: ['soak', 'chill'] },
    // About six minutes of flame; blows that knock sparks off it eat into the same wood.
    burns: { secs: 360, lying: 45, into: 'torchStub' },
    durability: 90,
    material: 'wood',
    // A broken brand scatters its fire.
    onBreak: { radius: 1.2, effects: [{ type: 'heat', amount: 2 }, { type: 'damage', amount: 3, kind: 'fire' }] },
    weapon: weapon('Torch', {
      damage: 6,
      kind: 'blunt',
      reach: 1.8,
      speed: 0.95,
      push: 0.8,
      tint: { r: 232, g: 160, b: 64 },
      effects: [{ type: 'heat', amount: 1 }, { type: 'damage', amount: 2, kind: 'fire' }],
    }),
  },
  // A torch the water put out: a stick with a sodden head until fire touches it again.
  spentTorch: {
    name: 'Doused torch',
    category: 'weapon',
    weight: 0.8,
    value: 1,
    tint: 0x6a5038,
    look: { form: 'torch' },
    kindle: 'torch',
    durability: 90,
    material: 'wood',
    weapon: weapon('Doused torch', { damage: 6, kind: 'blunt', reach: 1.8, speed: 0.95, push: 0.8, tint: { r: 106, g: 80, b: 56 } }),
  },
  // What is left once a torch has burnt down: a charred stick, no use as a light until its head is wrapped afresh.
  torchStub: {
    name: 'Burnt-out torch',
    category: 'weapon',
    weight: 0.4,
    value: 0,
    tint: 0x3a2c22,
    look: { form: 'torch' },
    durability: 30,
    material: 'wood',
    weapon: weapon('Burnt-out torch', { damage: 3, kind: 'blunt', reach: 1.5, speed: 1, push: 0.5, tint: { r: 58, g: 44, b: 34 } }),
  },
  // Gliders, worst to best: worn on the back, the cloth decides how they fly (`GlideDef`). Burlap only slows your fall (what you set out with); wyvern hide soars.
  burlapGlider: { name: 'Burlap glider', category: 'tool', material: 'cloth', weight: 2.5, value: 25, tint: 0x9a8058, armour: BACK, glide: { sink: 2.4, speed: 6.5, soar: 0, drag: 1, top: 8, grip: 0.05, trail: 'glideTrail' } },
  glider: { name: 'Sailcloth glider', category: 'tool', material: 'cloth', weight: 2, value: 60, tint: 0xd8c8a0, armour: BACK, glide: { sink: 1.7, speed: 8.5, soar: 0.3, drag: 0.8, top: 16, grip: 0.07, trail: 'glideTrail' } },
  silkGlider: { name: 'Silk glider', category: 'tool', material: 'cloth', weight: 1.2, value: 150, tint: 0xe8d8f0, armour: BACK, glide: { sink: 1.3, speed: 11, soar: 0.65, drag: 0.4, top: 28, grip: 0.12, trail: 'glideTrail' } },
  wyvernGlider: { name: 'Wyvern-hide glider', category: 'tool', weight: 1.8, value: 340, tint: 0x5a7860, armour: BACK, glide: { sink: 0.9, speed: 14, soar: 1, drag: 0.12, top: 46, grip: 0.22, trail: 'glideTrail' } },
  ruinKey: { name: 'Ruin key', category: 'key', weight: 0.1, value: 0, tint: 0x60e0d0 },
  wolfPelt: { name: 'Wolf pelt', category: 'material', tags: ['hide'], grade: 0.5, weight: 1.5, value: 9, tint: 0x6a6a70 },
  foxPelt: { name: 'Fox pelt', category: 'material', tags: ['hide'], grade: -0.25, weight: 0.8, value: 8, tint: 0xb8562a },
  bearPelt: { name: 'Bear pelt', category: 'material', tags: ['hide'], grade: 0.6, weight: 4, value: 22, tint: 0x4a3a2e },
  boarTusk: { name: 'Boar tusk', category: 'material', weight: 0.2, value: 5, tint: 0xe8e0c8, look: { form: 'tusk' } },
  feather: { name: 'Feather', category: 'material', weight: 0.02, value: 1, tint: 0x3a3a40, look: { form: 'feather' } },
  /** Only found far from any way out (deep loot entries); alchemists ask for it. */
  darkPearl: { name: 'Dark pearl', category: 'material', tags: ['marvel'], weight: 0.1, value: 60, tint: 0x8a70c0, look: { form: 'pearl' } },
  /** Bought from an innkeeper it is bound to that inn: read it (a long while, standing unhurt) and the party is carried back there. */
  lute: { name: 'Lute', category: 'tool', weight: 1.2, value: 30, tint: 0xa8743e, material: 'wood', look: { parts: ['lute'] }, hands: 2, plays: true },
  travelScroll: { name: 'Travel scroll', category: 'tool', weight: 0.1, value: 60, tint: 0xe0d0a8, look: { form: 'scroll' }, channel: 240, picks: true, use: [{ type: 'travel' }] },
  /** Carried by a raider band (marked with its id): reading it names their camp and puts it on the map. */
  orders: { name: 'Band orders', category: 'material', weight: 0.05, value: 4, tint: 0xc8b890, look: { form: 'scroll', fill: 0x8a3020 }, writes: { of: 'band', finds: ['camp', 'home'], words: 'Orders for {name}, {n} strong: lie up at the camp {dist} {dir} of {home}, and bring all you take back to the strongbox by the fire there. Burn this.', gone: 'Orders to a band that is no more. Whoever kept its camp is gone.' } },
  /** Carried by someone with a score, and left at their old camps (marked with their group's id): what they know and where they are camped now. */
  scrawl: { name: 'Scrawled note', category: 'material', weight: 0.05, value: 2, tint: 0xb8a888, look: { form: 'scroll', fill: 0x3a3430 }, writes: { of: 'band', finds: ['camp'], words: '{grudge} {plan} {heard} I sleep {dist} {dir} of {home}. - {name}', gone: 'A note in a rough hand, full of old grudges. Whoever wrote it is done with them.' } },
  /** Carried by a caravan (marked with its id): reading it names where it comes from and where it is bound. */
  waybill: { name: 'Waybill', category: 'material', weight: 0.05, value: 3, tint: 0xe0d4b0, look: { form: 'scroll', fill: 0x40507a }, writes: { of: 'band', finds: ['home', 'to'], words: 'Waybill of {name}, {n} hands, out of {home}: goods bound for {to}.', gone: 'An old waybill. The carts it was written for travel no more.' } },
  /** Carried, you can raise it and draw a new spell from the runes you know (hold B); lose it and your spell stays as it was. */
  runebook: { name: 'Runebook', category: 'tool', weight: 0.9, value: 45, tint: 0x6a2c22, look: { form: 'book' }, tool: 'runebook' },
  /** A ship's deed: a carpenter builds the ship to order and hands you its horn. Blow it and that ship (only that one) flies to you. */
  skyHorn: { name: 'Sky horn', category: 'tool', weight: 0.6, value: 400, tint: 0xd8c8a0, material: 'wood', look: { form: 'horn' }, calls: 'airship' },
  /** A raider band's: its bearer sounds the charge and calls them off. In other hands it still speaks to whoever cannot see who blows it. */
  warHorn: { name: 'War horn', category: 'tool', weight: 0.8, value: 35, tint: 0x8a5a3a, material: 'bone', look: { form: 'horn' },
    blown: { side: 'cabal', told: { charge: 'You sound the charge.', away: 'You sound the raiders\' call to break off.', gather: 'You sound the raiders\' call to gather. Any in earshot will come.' } } },
  /** Use it facing a drop: tied at the edge it hangs to the floor below for anyone to climb; take it back from its foot. */
  rope: { name: 'Rope', category: 'tool', weight: 2.5, value: 10, tint: 0xb89a62, material: 'cloth', look: { form: 'roll' }, hangs: { thing: 'hungRope', length: 24 } },
  ...runeStones(),
  spicedCider: { name: 'Spiced cider', category: 'food', weight: 0.4, value: 4, tint: 0xc07028, look: { form: 'vessel', body: 'jug' }, use: [{ type: 'status', id: 'warmed', ticks: 1200 }, { type: 'status', id: 'merry', ticks: 1200 }, { type: 'cure', tag: 'cold' }, { type: 'restore', stat: 'stamina', amount: 15 }, { type: 'sate', need: 'hunger', amount: 0.15 }] },
  ...GATHERED,
};

/**
 * One carved stone per rune, id `rune:<rune id>`. Picking one up teaches you the rune; stones of
 * runes you already know stay in the satchel and sell well.
 */
function runeStones(): Record<ItemId, ItemDef> {
  const out: Record<ItemId, ItemDef> = {};
  for (const [id, r] of Object.entries(RUNES) as [RuneId, (typeof RUNES)[string]][]) {
    if (!r || r.hidden) continue;
    out[`rune:${id}`] = { name: `${r.name} rune stone`, category: 'rune', weight: 0.2, value: 45, tint: 0x60e0d0, teaches: id, look: { form: runeForm(id) } };
  }
  return out;
}

export function stackWeight(items: readonly ItemStack[], defs: Readonly<Record<ItemId, ItemDef>> = ITEMS): number {
  let w = 0;
  for (const s of items) w += (defs[s.id]?.weight ?? 0) * s.count;
  return w;
}
