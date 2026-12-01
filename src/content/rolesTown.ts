// Town trades: the people who keep the inns, workshops and the watch (content/structures.ts `staff` puts them to work).
import type { RoleDef, RoleId } from '../types';

/** Each works in (and lives over) a building whose recipe lists the role in its `staff`; their `sign` hangs by its door. */
export const TOWN_ROLES: Record<RoleId, RoleDef> = {
  innkeeper: {
    greeting: ' Hungry? Tired? There are beds upstairs.',
    about: 'I keep the fire lit and the beds aired for whoever walks in off the road.',
    sign: 'Inn. Food, drink and a bed for the night.',
    routine: { morning: ['tavern'], afternoon: ['tavern'], evening: ['tavern'], night: ['tavern'], rain: ['tavern'] },
    dress: { features: ['apron'], without: ['robe'], colors: { apron: ['#d8ccb0', '#c8b898'], tunic: ['#6e3a2a', '#3a4a2a'] } },
    stock: [
      { id: 'bread', count: 8 },
      { id: 'venison', count: 4 },
      { id: 'spicedCider', count: 8 },
    ],
    trade: { label: 'Buy food and drink', sellStock: { empty: 'The larder is bare tonight.', broke: 'Pay first, friend, then eat.' } },
  },
  tailor: {
    greeting: ' Your cloak has seen better days.',
    about: 'Wool, linen and good leather, cut to fit and sewn to last.',
    sign: 'Tailor. Clothes and leathers, cut to fit.',
    routine: { morning: ['workshop'], afternoon: ['workshop', 'square'], evening: ['tavern', 'home'], rain: ['workshop'] },
    dress: { features: ['hat'], colors: { tunic: ['#6a3a7a', '#2e5e6e', '#8a6a2e'], hat: ['#3a2a4a'] } },
    stock: [
      { id: 'gear:tunic:wool:common', count: 1 },
      { id: 'gear:leggings:leather:common', count: 1 },
      { id: 'gear:cap:leather:common', count: 1 },
      { id: 'gear:wraps:linen:common', count: 2 },
      { id: 'gear:cuirass:leather:common', count: 1 },
    ],
    trade: { label: 'Buy clothes', sellStock: { empty: 'Nothing left on the bench.', broke: 'Good cloth costs good silver.' } },
  },
  carpenter: {
    greeting: ' Mind the shavings.',
    about: 'Oak and ash. Staves, frames, anything that wants a straight grain.',
    sign: 'Carpenter. Staves, torches and frames.',
    routine: { morning: ['workshop'], afternoon: ['workshop'], evening: ['tavern', 'home'], rain: ['workshop'] },
    dress: { features: ['apron'], colors: { apron: ['#6a4a2a'], tunic: ['#7a6a4a', '#4a5a3a'] } },
    stock: [
      { id: 'gear:staff:oak:common', count: 2 },
      { id: 'torch', count: 4 },
      { id: 'burlapGlider', count: 1 },
    ],
    trade: { label: 'Buy woodwork', sellStock: { empty: 'All sold, come back in a day or two.', broke: 'That is not enough silver.' } },
  },
  alchemist: {
    greeting: ' Touch nothing that bubbles.',
    about: 'Roots, salts and a steady hand. Most of my draughts even work.',
    sign: 'Alchemist. Draughts, tonics and flasks.',
    routine: { morning: ['workshop'], afternoon: ['workshop', 'square'], evening: ['workshop', 'home'], rain: ['workshop'] },
    dress: { features: ['robe'], colors: { tunic: ['#2e5a4a', '#4a2e5a'] } },
    stock: [
      { id: 'healingDraught', count: 4 },
      { id: 'manaTonic', count: 3 },
      { id: 'vigourTonic', count: 2 },
      { id: 'antidote', count: 3 },
      { id: 'firePot', count: 2 },
      { id: 'frostFlask', count: 2 },
    ],
    trade: { label: 'Buy draughts', sellStock: { empty: 'My shelves are empty.', broke: 'Draughts are dear, friend.' } },
  },
  guard: {
    greeting: ' Keep the peace and we will get along.',
    about: 'I walk the walls and the streets, and I answer for anyone who starts trouble.',
    body: 'guard',
    routine: {
      morning: ['cityGate', 'square', 'edge'],
      afternoon: ['square', 'cityGate', 'edge'],
      evening: ['cityGate', 'square', 'barracks', 'tavern'],
      night: ['barracks', 'cityGate', 'keep', 'palace', 'home'],
      rain: ['barracks', 'cityGate', 'keep'],
    },
    dress: { without: ['robe', 'hat'], colors: { tunic: ['#6e2a2a', '#2a3a6e'], cape: ['#6e2a2a', '#2a3a6e'] } },
    stock: [],
  },
};
