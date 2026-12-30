// What each district of a city is like to walk through and deal in: who settles there, how they dress, how they take you, who keeps it and who works it
import type { DistrictWays, WardLife } from '../types';
import { CITY_DISTRICTS, WARD_KINDS } from './sitesWards';

const RICH_CLOTH = ['#5a2a5e', '#243a78', '#7a1e34', '#1e5a4e', '#8a6420'];
/** Old, patched and handed down, in whatever colour it has faded to. */
const RAGS = { tunic: ['#6a604e', '#5a5448', '#73654a', '#4e4c46'], sleeve: ['#5e5646', '#6a604e'], legs: ['#4a4338', '#3e3a34'], hat: ['#5a5042', '#4a463e'], cape: ['#4e483c', '#5a4e3e'] };

/** By district name (content/sitesWards.ts says how each is built). Every field but those three is its own small say in the systems that read it. */
export const WARD_WAYS: Readonly<Record<string, WardLife>> = {
  // --- A walled city ----------------------------------------------------------------------------------
  market: {
    folk: { trader: 4, innkeeper: 4, tailor: 2.5, guard: 2, alchemist: 1.5, farmer: 0.1, smith: 0.4, carpenter: 0.3 },
    colors: { tunic: ['#7a3a2a', '#2e5a6a', '#8a6a24', '#5a2e52', '#3e6236'], cape: ['#6a2a3a', '#2a4a6a'] },
    features: { hat: 0.5, cape: 0.25 },
    wears: [{ chance: 0.35, roll: { region: 'torso', materials: ['linen', 'wool'], qualities: ['common', 'fine'] } }, { chance: 0.06, roll: { region: 'torso', materials: ['velvet'], qualities: ['common'] } }, { chance: 0.4, roll: { region: 'legs', materials: ['wool'], qualities: ['common'] } }],
    wares: { tailor: [{ id: 'gear:tunic:velvet:common', count: 1 }, { id: 'gear:leggings:velvet:common', count: 1 }] },
    purse: 2, mind: 1.2, asks: 0.08, thieves: 0.1,
    yard: [{ thing: 'barrel', share: 0.2 }],
    air: { revelry: 0.3, welcome: 0.4 },
  },
  'craft quarter': {
    folk: { smith: 5, carpenter: 5, tailor: 3, brewer: 1.5, guard: 0.6, elder: 0.4, trader: 0.5, healer: 0.4, alchemist: 0.5 },
    colors: { tunic: ['#6e5234', '#5c4a3a', '#4e5a48', '#7a5a2a'], apron: ['#5a3e26', '#6a4a2e', '#4a3a2c'] },
    features: { apron: 0.85 },
    wears: [{ chance: 0.25, roll: { region: 'torso', materials: ['linen'], qualities: ['common'] } }, { chance: 0.5, roll: { region: 'legs', materials: ['leather', 'wool'], qualities: ['common'] } }, { chance: 0.4, roll: { region: 'arms', materials: ['leather'], qualities: ['common'] } }],
    purse: 1, mind: 0.7, work: 0.7,
    yard: [{ thing: 'crate', share: 0.3 }],
    air: { company: 0.4 },
  },
  residential: {
    folk: { elder: 5, healer: 3, tailor: 1.5, guard: 1.5, alchemist: 1.5, trader: 0.6, farmer: 0.4, smith: 0.3 },
    colors: { tunic: ['#5a6e8a', '#8a6a7a', '#6a7a5e', '#8a7a52'], cape: ['#4a5a72', '#6a4a5a'] },
    features: { cape: 0.3 },
    wears: [{ chance: 0.5, roll: { region: 'torso', materials: ['linen', 'wool'], qualities: ['common', 'fine'] } }, { chance: 0.6, roll: { region: 'legs', materials: ['wool'], qualities: ['common'] } }],
    purse: 1.4, mind: 1.4,
    keep: { when: 'night', passes: ['known', 'company', 'errand', 'prisoner'], fine: 10 },
    air: { warmth: 0.4, home: 0.3 },
  },
  'trade quarter': {
    folk: { trader: 4, guard: 3, brewer: 3, carpenter: 1.5, smith: 1.2, elder: 0.3, healer: 0.5 },
    colors: { tunic: ['#5a5a42', '#6a4a2e', '#3e4e5a', '#74603a'], hat: ['#4a4034', '#6a5a3a'] },
    features: { hat: 0.55 },
    wears: [{ chance: 0.45, roll: { region: 'torso', materials: ['wool', 'leather'], qualities: ['common'] } }, { chance: 0.6, roll: { region: 'legs', materials: ['wool', 'leather'], qualities: ['common'] } }],
    purse: 1.2, mind: 0.8, asks: -0.08,
    yard: [{ thing: 'crate', share: 0.3 }, { thing: 'barrel', share: 0.2 }],
    air: { company: 0.4 },
  },
  outskirts: {
    folk: { farmer: 6, brewer: 1.5, healer: 0.4, guard: 0, elder: 0.5, trader: 0.3, tailor: 0.3, smith: 0.5, innkeeper: 0.4 },
    colors: RAGS,
    features: { hat: 0.4 },
    wears: [{ chance: 0.5, roll: { region: 'torso', materials: ['linen', 'wool'], qualities: ['crude'] } }, { chance: 0.35, roll: { region: 'legs', materials: ['linen'], qualities: ['crude'] } }],
    purse: 0.4, mind: 0.3, thanks: 1.8, hush: 0.8, thieves: 0.15, asks: -0.05,
    air: { moor: 0.3, grief: 0.15 },
  },
  // --- A megacity's wards -------------------------------------------------------------------------------
  bazaar: {
    folk: { trader: 6, tailor: 3, alchemist: 2, innkeeper: 3, guard: 1.2, brewer: 1.5, farmer: 0.3, elder: 0.2, smith: 0.4 },
    colors: { tunic: ['#a8481e', '#c08a1e', '#1e6a72', '#8a2a5a', '#4a7a2a'], hat: ['#b8421e', '#d8a83a', '#2a6a8a'], cape: ['#a83a1e', '#2a5a7a'], sleeve: ['#d8c08a', '#a8481e', '#1e6a72'] },
    features: { hat: 0.7, cape: 0.2 },
    wears: [{ chance: 0.2, roll: { region: 'torso', materials: ['linen'], qualities: ['common'] } }, { chance: 0.35, roll: { region: 'legs', materials: ['linen', 'wool'], qualities: ['common'] } }],
    wares: { tailor: [{ id: 'gear:tunic:velvet:common', count: 1 }, { id: 'gear:cap:velvet:common', count: 1 }, { id: 'gear:leggings:velvet:common', count: 1 }] },
    purse: 1.8, mind: 0.8, asks: -0.04, thieves: 0.16,
    yard: [{ thing: 'crate', share: 0.3 }, { thing: 'barrel', share: 0.2 }],
    air: { revelry: 0.5, company: 0.4 },
  },
  'merchant homes': {
    folk: { trader: 4, elder: 3, tailor: 2, guard: 1, healer: 1.5, alchemist: 1.5, farmer: 0.1, smith: 0.2, carpenter: 0.3 },
    colors: { tunic: RICH_CLOTH, cape: ['#4a1e3e', '#1e2e5a', '#5a1e24'] },
    features: { cape: 0.45, hat: 0.4 },
    wears: [{ chance: 0.3, roll: { region: 'torso', materials: ['wool'], qualities: ['fine'] } }, { chance: 0.12, roll: { region: 'torso', materials: ['velvet'], qualities: ['common', 'fine'] } }, { chance: 0.6, roll: { region: 'legs', materials: ['wool'], qualities: ['common', 'fine'] } }],
    wares: { tailor: [{ id: 'gear:tunic:velvet:fine', count: 1 }, { id: 'gear:leggings:velvet:common', count: 1 }] },
    purse: 2.6, mind: 1.5, asks: 0.1,
    keep: { when: 'night', passes: ['fine', 'known', 'company', 'errand', 'prisoner'], fine: 20 },
    air: { warmth: 0.4 },
  },
  cloister: {
    folk: { healer: 7, elder: 4, alchemist: 3, brewer: 1, guard: 0.2, trader: 0.2, smith: 0.1, farmer: 0.6, innkeeper: 0.5 },
    colors: { tunic: ['#d8d0b8', '#b8b0a0', '#6a6458'], sleeve: ['#d8d0b8', '#b8b0a0'], hat: ['#6a6458'], cape: ['#8a8474', '#5a564c'] },
    features: { robe: 1, cape: 0.2 },
    wears: [{ chance: 0.3, roll: { region: 'legs', materials: ['linen'], qualities: ['common'] } }],
    purse: 0.8, mind: 1.6, thanks: 1.3, sanctuary: true,
    yard: [{ thing: 'candles', share: 0.35 }],
    air: { grief: 0.2, wonder: 0.4 },
  },
  garrison: {
    folk: { guard: 12, smith: 4, healer: 1, carpenter: 0.8, trader: 0.2, tailor: 0.2, elder: 0.1, alchemist: 0.1, farmer: 0.2, innkeeper: 0.4 },
    colors: { tunic: ['#6e2a2a', '#2a3a6e'], cape: ['#6e2a2a', '#2a3a6e'] },
    wears: [{ chance: 0.6, roll: { region: 'torso', materials: ['leather'], qualities: ['common'] } }, { chance: 0.6, roll: { region: 'legs', materials: ['leather'], qualities: ['common'] } }],
    purse: 1, mind: 1.2, work: 0.85,
    keep: { passes: ['ranked', 'trusted', 'company', 'errand', 'prisoner'], fine: 30 },
    yard: [{ thing: 'weaponRack', share: 0.35 }],
    air: { threat: 0.35, company: 0.3 },
  },
  workshops: {
    folk: { smith: 7, carpenter: 6, tailor: 2, brewer: 2, guard: 0.5, alchemist: 1, trader: 0.3, healer: 0.4, elder: 0.2 },
    colors: { tunic: ['#5c4a3a', '#6e5234', '#46423c'], apron: ['#4a3626', '#5a3e26', '#3a322a'], sleeve: ['#8a7a62', '#5c4a3a'] },
    features: { apron: 1 },
    wears: [{ chance: 0.5, roll: { region: 'legs', materials: ['leather'], qualities: ['common'] } }, { chance: 0.6, roll: { region: 'arms', materials: ['leather'], qualities: ['common'] } }],
    purse: 1, mind: 0.6, work: 0.6,
    yard: [{ thing: 'crate', share: 0.35 }, { thing: 'oilBarrel', share: 0.12 }],
    air: { company: 0.4 },
  },
  estates: {
    folk: { elder: 7, guard: 1.8, healer: 1, alchemist: 1.5, tailor: 0.8, trader: 0.6, farmer: 0, smith: 0, carpenter: 0.1, brewer: 0.1, innkeeper: 0 },
    colors: { tunic: RICH_CLOTH, sleeve: ['#d8c48a', '#e0d8c8', '#7a1e34'], cape: ['#4a1e3e', '#1e2e5a', '#6a1420'], hat: ['#2a2030', '#4a1e3e'], legs: ['#2a2430', '#3a2a2a'] },
    features: { cape: 0.8, robe: 0.45 },
    wears: [{ chance: 0.9, roll: { region: 'torso', materials: ['velvet'], qualities: ['common', 'fine'] } }, { chance: 0.85, roll: { region: 'legs', materials: ['velvet'], qualities: ['common', 'fine'] } }, { chance: 0.3, roll: { region: 'head', materials: ['velvet'], qualities: ['common', 'fine'] } }],
    purse: 5, mind: 2, asks: 0.15, thanks: 0.7,
    keep: { passes: ['fine', 'trusted', 'company', 'errand', 'prisoner'], fine: 40 },
    air: { vista: 0.4, wonder: 0.3 },
  },
  tenements: {
    folk: { brewer: 3, farmer: 1.5, carpenter: 1.5, innkeeper: 3, tailor: 1, trader: 1, guard: 0, elder: 0.4, healer: 0.5, smith: 0.8 },
    colors: { ...RAGS, tunic: ['#5a4a42', '#4e5046', '#6a5a3e', '#52464e'] },
    features: { hat: 0.45 },
    wears: [{ chance: 0.55, roll: { region: 'torso', materials: ['linen', 'wool'], qualities: ['crude'] } }, { chance: 0.4, roll: { region: 'legs', materials: ['linen', 'wool'], qualities: ['crude'] } }],
    purse: 0.6, mind: 0.4, hush: 1, thieves: 0.35, thanks: 1.4, asks: -0.06,
    yard: [{ thing: 'barrel', share: 0.25 }],
    air: { sneaking: 0.5, dread: 0.2 },
  },
  shanties: {
    folk: { farmer: 4, brewer: 1.5, carpenter: 0.6, guard: 0, elder: 0.3, healer: 0.2, trader: 0.2, tailor: 0.2, smith: 0.2, innkeeper: 0.2, alchemist: 0.3 },
    colors: RAGS,
    features: { hat: 0.3 },
    wears: [{ chance: 0.3, roll: { region: 'torso', materials: ['linen'], qualities: ['crude'] } }],
    purse: 0.2, mind: 0.1, thanks: 2.4, hush: 1, thieves: 0.2, asks: -0.1,
    yard: [{ thing: 'firePit', share: 0.12 }],
    air: { grief: 0.35, murk: 0.3 },
  },
  farmland: {
    folk: { farmer: 9, brewer: 1, healer: 0.4, guard: 0.1, carpenter: 0.4, trader: 0.2, tailor: 0.1, smith: 0.2, elder: 0.3 },
    colors: { tunic: ['#7a6a42', '#5e6a3c', '#6a5a44'], hat: ['#c8a85a', '#b8984a'] },
    features: { hat: 0.8 },
    wears: [{ chance: 0.4, roll: { region: 'torso', materials: ['linen'], qualities: ['crude', 'common'] } }, { chance: 0.4, roll: { region: 'legs', materials: ['linen', 'wool'], qualities: ['crude', 'common'] } }],
    purse: 0.6, mind: 0.4, thanks: 1.5, asks: -0.06,
    air: { plains: 0.5, bloom: 0.3 },
  },
};

const PLAIN: WardLife = { purse: 1, mind: 1 };

/** Every district anywhere, by name: how it lives, with how well off it is and what its signpost says. */
export const DISTRICTS: Readonly<Record<string, DistrictWays>> = Object.fromEntries(
  [...CITY_DISTRICTS, ...WARD_KINDS.flatMap((w) => w.districts)].map((d) => [d.name, { ...PLAIN, ...WARD_WAYS[d.name], name: d.name, wealth: d.wealth ?? 0.5, sign: d.sign ?? `The ${d.name}.` }]),
);
