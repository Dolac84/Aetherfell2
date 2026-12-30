// The making window's dropdown groups: which recipes sit under which heading, by what they make (traits, never ids)
import type { CraftGroupDef } from '../types';

/** Shown in this order; a recipe goes under the first group it fits, so narrower groups come before wider ones. */
export const CRAFT_GROUPS: readonly CraftGroupDef[] = [
  { name: 'Buildings', makes: ['structure'] },
  { name: 'Walls, floors and roofs', makes: ['tile', 'ground'] },
  { name: 'Workplaces', makes: ['thing'], has: ['workplace'] },
  { name: 'Fires and light', has: ['light'] },
  { name: 'Furniture and storage', makes: ['thing'] },
  { name: 'Tools and supplies', category: ['tool', 'potion', 'throwable'] },
  { name: 'Weapons', category: ['weapon'] },
  { name: 'Armour and clothes', category: ['armour'] },
  { name: 'Food', category: ['food'] },
  { name: 'Materials', category: ['material'] },
  { name: 'Mending and runes', work: ['mend', 'enchant'] },
  { name: 'Ships', makes: ['hull'] },
  { name: 'Other' },
];
