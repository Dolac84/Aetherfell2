// The beasts of the far countries (countries.ts) and how they look: woollybacks in the mountains, jackals in the desert
import type { ArtDef, ArtId, LootDef, LootId, ThingDef, ThingId, Vec3 } from '../types';
import { natural } from './creatures';
import { type FourLegs, fourLegs, headOf } from './bodyPlans';

const v = (f: number, u: number, s: number): Vec3 => [f, u, s];

export const FAR_CREATURES: Record<ThingId, ThingDef> = {
  /** Herds of them cross the White Mountains: the best hide there is, meat for a week, and a steady mount for a heavy load. */
  woollyback: {
    name: 'woollyback',
    body: { radius: 0.7, height: 1.6, mass: 480, solid: true },
    material: 'fur',
    health: { hp: 190, armor: 3 },
    faction: 'wild',
    actor: { motion: 'quadruped', speed: 5, weapon: natural('Horns', 17, 'blunt', 1.9, { push: 3 }) },
    brain: 'rooter',
    onDestroy: { loot: 'woollyback' },
    saddle: { seat: 1.3, carry: 260, breaks: 45, buck: 0.45, eats: ['grain', 'bread'] },
    despawn: 140,
    sprite: 'woollyback',
    voice: 'grunt',
    tread: 'hoof',
    wears: ['head', 'torso', 'legs'],
    limbs: { legs: 4 },
    bleeds: true,
  },
  /** Sleeps out the heat of the desert and hunts it in packs by night. */
  jackal: {
    name: 'jackal',
    eyes: { at: [0.45, 0.05, 0.6], fx: 'eyeShine' },
    body: { radius: 0.3, height: 0.75, mass: 18, solid: true },
    material: 'fur',
    health: { hp: 46, armor: 0 },
    faction: 'scorch',
    actor: { motion: 'quadruped', speed: 6.2, weapon: natural('Teeth', 7, 'pierce', 1.3) },
    brain: 'pack',
    onDestroy: { loot: 'jackal' },
    despawn: 140,
    sprite: 'jackal',
    voice: 'howl',
    tread: 'paw',
    wears: ['head', 'torso'],
    limbs: { legs: 4 },
    bleeds: true,
  },
};

export const FAR_LOOT: Record<LootId, LootDef> = {
  woollyback: { entries: [{ item: 'goatMeat', min: 4, max: 7, chance: 1 }, { item: 'whitePelt', min: 1, max: 2, chance: 1 }] },
  jackal: { entries: [{ item: 'rawhide', min: 1, max: 1, chance: 0.7 }] },
};

const WOOLLY: FourLegs = {
  back: 1.4, body: v(0.72, 0.42, 0.38), leg: 0.09, legAt: 0.46, legApart: 0.2, swing: 18,
  neck: 0.2, neckTilt: 80, neckThick: 0.3, head: v(0.2, 0.2, 0.17), muzzle: 0.16, muzzleThick: 0.12,
  ears: v(0.05, 0.06, 0.04), tail: v(0.05, 0.3, 0.05), tailDroop: 165, eyeSize: 0.02, foot: 'hoof',
};
const JACKAL: FourLegs = {
  back: 0.62, body: v(0.34, 0.12, 0.1), leg: 0.032, legAt: 0.24, legApart: 0.07, swing: 30,
  neck: 0.18, neckTilt: 44, neckThick: 0.07, head: v(0.1, 0.09, 0.08), muzzle: 0.14, muzzleThick: 0.04,
  ears: v(0.03, 0.15, 0.05), tail: v(0.04, 0.24, 0.04), tailDroop: 140, eyeSize: 0.016, foot: 'legs',
};
const woolHead = headOf(WOOLLY);

export const FAR_LOOKS: Record<ArtId, ArtDef> = {
  woollyback: {
    ppm: 18,
    parts: [
      ...fourLegs(WOOLLY),
      { parent: 'head', shape: 'cone', at: v(woolHead[0], woolHead[1] + 0.06, 0.16), size: v(0.05, 0.34, 0.05), tilt: 30, roll: 62, color: 'horn', surface: 'shell', mirror: true },
    ],
    colors: {
      coat: ['#e4e6e4', '#d8dad8', '#cfcabc'], back: ['#f2f4f4', '#e8e8e2'], belly: ['#b8b2a4', '#a8a498'], legs: ['#6a625a', '#5a544e'], hoof: ['#1e1c1a'],
      tail: ['#c8c4b8'], muzzle: ['#6a605a'], nose: ['#2a2624'], eye: ['#141010'], horn: ['#4a4038', '#5a5046'],
    },
    gait: { stride: 1.7, bounce: 0.03, sway: 4 },
    attack: { lean: 20, lunge: 0.4 },
    build: { tall: [0.9, 1.1], wide: [0.95, 1.2] },
    vary: 0.08,
  },
  jackal: {
    ppm: 22,
    parts: fourLegs(JACKAL),
    colors: {
      coat: ['#d8b890', '#c8a078', '#e0c8a4'], back: ['#8a6a50', '#a07858'], belly: ['#f0e4d0'], legs: ['#c08a60'], tail: ['#5a4438'],
      muzzle: ['#7a5a46'], nose: ['#1a1412'], eye: ['#e8b040'],
    },
    gait: { stride: 1.5, bounce: 0.03, sway: 2 },
    attack: { lean: 16, lunge: 0.35 },
    build: { tall: [0.92, 1.08], wide: [0.85, 1.05] },
    vary: 0.1,
  },
};
