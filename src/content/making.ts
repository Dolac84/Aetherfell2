// What a new traveller may choose before setting out: skills to start ahead in, a weapon, an armour class (all crude) and how they look
import type { MakingRules } from '../types';
import { BEARD_STYLES, HAIR_STYLES } from './hairStyles';
import { LOOKS } from './looks';
import { PALETTES } from './palettes';

const own = (slot: string): readonly string[] => LOOKS.player?.colors[slot] ?? [];

export const MAKING: MakingRules = {
  // Each leans the body one way and the bag another, so friends set out as a team with different strengths.
  origins: {
    roadborn: { name: 'Roadborn', about: 'Raised on the roads between towns: no leaning, a little of everything.', stats: {}, kit: [{ id: 'bread', count: 1 }, { id: 'coin', count: 6 }] },
    farmstead: { name: 'Farmstead', about: 'Fields and haystacks: strong arms, slow to learn letters.', stats: { might: 2, will: -1 }, kit: [{ id: 'bread', count: 4 }, { id: 'sickle', count: 1 }] },
    hillfolk: { name: 'Hill folk', about: 'Cliffs and crags: sure-footed and quick, with a rope always to hand.', stats: { grace: 2, might: -1 }, kit: [{ id: 'rope', count: 1 }, { id: 'oilFlask', count: 1 }] },
    cloister: { name: 'Cloister', about: 'Books and quiet halls: a strong will, soft hands.', stats: { will: 2, might: -1 }, kit: [{ id: 'aetherCrystal', count: 1 }, { id: 'healingDraught', count: 1 }] },
    marketward: { name: 'Market ward', about: 'A city\'s stalls and alleys: a fuller purse, little toughness.', stats: { might: -1, grace: 1 }, kit: [{ id: 'coin', count: 40 }, { id: 'spicedCider', count: 2 }] },
  },
  picks: 2,
  boost: 2,
  weapons: ['gear:sword:iron:common', 'gear:axe:iron:common', 'gear:spear:iron:common', 'gear:dagger:iron:common', 'gear:halberd:iron:common', 'gear:hammer:bronze:crude', 'gear:staff:oak:common'],
  armours: {
    cloth: { name: 'Cloth', worn: ['gear:cap:linen:crude', 'gear:tunic:wool:crude', 'gear:wraps:linen:crude', 'gear:leggings:wool:crude'] },
    hide: { name: 'Hide', worn: ['gear:cap:leather:crude', 'gear:tunic:leather:crude', 'gear:bracers:leather:crude', 'gear:leggings:leather:crude'] },
    plate: { name: 'Plate', worn: ['gear:helm:bronze:crude', 'gear:cuirass:bronze:crude', 'gear:bracers:bronze:crude', 'gear:greaves:bronze:crude'] },
  },
  wornToo: ['burlapGlider'],
  tall: [0.9, 0.95, 1, 1.05, 1.1],
  wide: [0.86, 0.93, 1, 1.08, 1.16],
  colors: {
    skin: PALETTES.skin?.swatches ?? [],
    hair: PALETTES.hair?.swatches ?? [],
    eye: ['#1a1410', '#3a5a8a', '#4e6e3a', '#6a4a2a', '#5a5a62'],
    tunic: [...own('tunic'), '#7a2e24', '#4a4a3a', '#c8b898'],
    legs: [...own('legs'), '#3a2e24', '#5a5048', '#2a3440'],
    cape: own('cape'),
  },
  features: ['hat', 'cape'],
  styles: { hair: Object.keys(HAIR_STYLES), beard: Object.keys(BEARD_STYLES) },
};
