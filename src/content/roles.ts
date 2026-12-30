import type { RoleDef, RoleId } from '../types';

/**
 * Villager jobs: what they add to a greeting, what they keep on the rack, the trouble they ask
 * help with and how they trade. Which roles a village has comes from its site entry.
 */
export const ROLES: Record<RoleId, RoleDef> = {
  elder: {
    greeting: ' Sit a while. I have nowhere to be.',
    about: 'My working days are done. I sit, I listen, and I forget nothing.',
    old: true,
    knows: { keep: 3, places: 12, talk: 3, gossip: 3 },
    routine: { morning: ['hall', 'square', 'chapel', 'church'], afternoon: ['square', 'hall'], evening: ['tavern', 'home'] },
    stock: [],
    dress: { features: ['robe', 'stick'], without: ['hat'], colors: { hair: ['#d8d0c0', '#a8a4a0'], tunic: ['#5a4a6e', '#3e4a5e'] } },
  },
  smith: {
    greeting: ' Mind the forge.',
    about: 'Iron and fire, every day since I could lift a hammer.',
    sign: 'Smithy. Arms sold, blades sharpened.',
    routine: { morning: ['smithy'], afternoon: ['smithy'], evening: ['tavern', 'home'], rain: ['smithy'] },
    dress: { features: ['apron'], without: ['robe'], colors: { apron: ['#4a3a2a', '#3a3230'], tunic: ['#5a5048', '#46403a'], sleeve: ['#c89070', '#a87050'] } },
    stock: [
      { id: 'gear:sword:iron:fine', count: 1 },
      { id: 'gear:axe:iron:common', count: 1 },
      { id: 'gear:spear:bronze:common', count: 1 },
      { id: 'gear:dagger:iron:common', count: 1 },
      { id: 'gear:halberd:iron:common', count: 1 },
      { id: 'gear:arrow:iron:common', count: 12 },
      { id: 'glider', count: 1 },
      { id: 'silkGlider', count: 1 },
      { id: 'ironBar', count: 6 },
      { id: 'bronzeBar', count: 3 },
    ],
    // Smiths dig their own ore below (the mine errand) with it.
    tools: ['pick'],
    trade: {
      favours: ['weapon', 'armour', 'material'],
      make: { recipes: ['make:sword:iron', 'make:axe:iron', 'make:dagger:iron', 'make:helm:iron', 'make:spear:bronze', 'make:arrow:iron', 'make:sword:steel', 'make:helm:steel', 'make:cuirass:steel'], keep: 1, label: 'Forge to order: {what} ({price}c)', price: 12, done: 'Leave it with me. It will be yours when it has cooled.', busy: 'One thing at a time. Let me finish this first.', out: 'I am out of {what}. Bring me some and I will see.', broke: 'Good work costs coin, friend.' },
      rent: { label: 'Let me use your {what} a while ({price}c)', price: 10, seconds: 300, done: 'It is yours for a while. Mind my tools.', broke: 'Benches are not free, friend.', theirs: 'That {what} is {who}\'s. Ask to rent it first.' },
      mend: { label: 'Mend my blade and plate ({price}c)', price: 5, materials: ['metal'], worth: 0.04, done: 'There. Edge like new, and the dents beaten out.', broke: 'No coin, no mending.', whole: 'Nothing here wants my hammer.' },
      teach: { recipes: ['forge', 'ironBar', 'bronzeBar', 'anvil', 'silverBar', 'steelBar', 'cauldron', 'make:sword:iron', 'make:sword:steel'], label: 'Show me how to make {what} ({price}c)', ask: { label: 'What goes into {what}?', say: '{What}? {needs}{where}. Handle it all and you will see the way of it.' }, price: 30, done: 'Watch the colour of the iron, not the clock.', broke: 'Lessons cost coin, friend.' },
    },
  },
  trader: {
    greeting: ' Looking to buy?',
    about: 'I buy cheap, sell dear and hear everything in between.',
    routine: { morning: ['square'], afternoon: ['square'], evening: ['tavern', 'square'], rain: ['tavern', 'home'] },
    dress: { features: ['hat'], colors: { tunic: ['#8c2e3e', '#2e6e6e', '#8c6e2e'], hat: ['#4a2e5a', '#2e3e6e'] } },
    stock: [
      { id: 'healingDraught', count: 1 },
      { id: 'oilFlask', count: 5 },
      { id: 'bread', count: 6 },
      { id: 'antidote', count: 2 },
      { id: 'frostFlask', count: 1 },
      { id: 'lute', count: 1 },
    ],
    trade: { favours: ['material', 'food', 'throwable'] },
  },
  scavenger: {
    greeting: ' Keep your light low. Things down here come to it.',
    about: 'I live in what fell. Whatever the dark leaves lying about, I find first.',
    routine: { morning: ['home', 'edge', 'square'], afternoon: ['square', 'edge'], evening: ['home'] },
    stock: [
      { id: 'ratMeat', count: 3 },
      { id: 'torch', count: 2 },
      { id: 'bandage', count: 2 },
    ],
    yields: [{ id: 'caveCaps', count: 3 }],
    tools: ['knife'],
    trade: { favours: ['food', 'material'] },
    dress: { features: ['cape'], without: ['hat'], colors: { tunic: ['#4a4438', '#3a3a34', '#5a4e3e'], cape: ['#3e3a32', '#4e463a'] } },
  },
  child: {
    greeting: ' Are you a real traveller?',
    about: 'I am not big enough to work yet. I am helping, though.',
    routine: { morning: ['square', 'home'], afternoon: ['square'], evening: ['home', 'square'], night: ['home'], rain: ['home'] },
    stock: [],
    body: 'child',
    young: true,
    dress: { without: ['robe', 'beard', 'hat'], colors: { tunic: ['#8a5a3a', '#5a7a5e', '#7a5a7e', '#a8884a'] } },
  },
  farmer: {
    greeting: '',
    about: 'Up before the sun, out in the fields till dusk.',
    routine: { morning: ['field', 'field', 'edge'], afternoon: ['field', 'barn', 'square'], evening: ['tavern', 'home'] },
    stock: [],
    yields: [{ id: 'grain', count: 4 }, { id: 'bread', count: 2 }],
    tools: ['sickle', 'shovel', 'bucket'],
    fields: true,
    trade: { favours: ['food', 'tool'] },
    dress: { colors: { tunic: ['#6e7a3c', '#7a6040', '#8c7850'], hat: ['#c8a85a'] } },
  },
  brewer: {
    greeting: ' Cold out there? Have a cup.',
    about: 'I keep the cups full and the gossip flowing.',
    routine: { morning: ['tavern', 'square'], afternoon: ['tavern'], evening: ['tavern'], rain: ['tavern'] },
    dress: { features: ['apron'], colors: { apron: ['#d8ccb0'] } },
    tools: ['bucket'],
    stock: [
      { id: 'spicedCider', count: 6 },
      { id: 'antidote', count: 2 },
    ],
    yields: [{ id: 'spicedCider', count: 2 }],
    trade: {
      favours: ['food'],
      make: { recipes: ['bake'], keep: 4, label: 'Bake to order: {what} ({price}c)', price: 2, done: 'It goes in by the fire now. Come back when it smells right.', busy: 'The oven is full. Give it a moment.', out: 'No flour in the house. Bring me grain and I will bake.', broke: 'Bread costs coin, friend.' },
    },
  },
};
