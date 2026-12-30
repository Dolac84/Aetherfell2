// People with business under the land: the lamp crews who go down after what lies there, the beast that carries it, the marks they find their way out by, and the thieves who follow them in
import type { BrainDef, BrainId, GroupDef, JourneyDef, LootDef, PlaceEventDef, ThingDef, ThingId } from '../types';
import { DEEP_BRAINS, DEEP_CREATURES } from './deepLife';
import { STYLES } from './living';
import { person } from './people';
import { FOLK_VOICE, RAIDER_VOICE } from './speech';

const GRAZER = DEEP_BRAINS.capGrazer as BrainDef;
const SHELL = DEEP_CREATURES.shellback as ThingDef;

export const DEEP_FOLK: Record<ThingId, ThingDef> = {
  /** Goes down a stair for what lies below, a lamp swinging over its head: works a hall, and follows its own marks home. */
  delver: person({
    name: 'delver',
    faction: 'village',
    mind: { style: STYLES.folk, reserve: [0.05, 0.3], likes: { panic: 10, light: 9.5, fleeFire: 9, retreat: 8, mend: 7, follow: 6, avoid: 5, defend: 4.5, heed: 3.6, grab: 2.5, march: 2.4, delve: 2.3, wander: 1, yield: 8.8 } },
    outfit: [
      { chance: 1, roll: { region: 'hand', form: 'axe', materials: ['iron', 'bronze'], qualities: ['crude', 'common'] } },
      { chance: 0.8, roll: { region: 'torso', materials: ['leather', 'wool'], qualities: ['common'] } },
      { chance: 0.6, roll: { region: 'arms', materials: ['leather'], qualities: ['common'] } },
    ],
    talk: true,
    carries: 'delver',
    light: { r: 1, g: 0.72, b: 0.36, radius: 8.5, flicker: 0.12, at: 1 },
    sprite: 'delver',
    speech: { voice: FOLK_VOICE, barks: 'delver' },
  }),
  /** Soot on the face and a lantern with one slit open: lets a crew do the finding. */
  lampThief: person({
    name: 'lamp thief',
    faction: 'cabal',
    mind: { style: STYLES.brawler, reserve: [0.2, 0.5], likes: { panic: 10, light: 9.5, fleeFire: 9, retreat: 8.5, mend: 7, demand: 5.2, lure: 5, throw: 4.3, hunt: 4, heed: 3.5, track: 3.4, grab: 4.2, march: 1.8, wander: 1, yield: 8.7 } },
    outfit: [
      { chance: 1, roll: { region: 'hand', form: 'dagger', materials: ['iron', 'bronze'], qualities: ['crude', 'common'] } },
      { chance: 0.7, roll: { region: 'torso', materials: ['leather'], qualities: ['crude', 'common'] } },
    ],
    carries: 'raiderBag',
    onDestroy: { loot: 'raider' },
    despawn: 140,
    light: { r: 0.72, g: 0.8, b: 0.5, radius: 3.2, flicker: 0.05, at: 0.55 },
    sprite: 'lampThief',
    speech: { voice: RAIDER_VOICE, barks: 'thief' },
  }),
  /** A shellback raised on caps by hand, with a crew's finds roped to its back. */
  packShellback: { ...SHELL, name: 'pack shellback', brain: 'packGrazer', store: { slots: 16 }, ...(SHELL.actor ? { actor: { ...SHELL.actor, speed: 3.6 } } : {}), sprite: 'packShellback' },
  /** A pile of flat stones, a stick in it and a chalked arrow across: the way out. */
  trailMark: {
    name: 'trail mark',
    body: { radius: 0.22, height: 0.95, mass: 20, solid: false, anchored: true },
    material: 'stone',
    health: { hp: 8, armor: 0 },
    turns: { to: 'trailMark', text: 'Turn the arrow the way you face', aims: true, sound: 'stack' },
    sprite: 'trailMark',
  },
  /** A crew's lamp, burned dry where they died, with their names scratched in the soot of it. */
  coldLamp: {
    name: 'cold lamp',
    body: { radius: 0.2, height: 1.3, mass: 9, solid: false, anchored: true },
    material: 'wood',
    health: { hp: 10, armor: 0 },
    use: { text: 'A lamp, burned dry.', effects: [], cooldown: 0 },
    sprite: 'coldLamp',
  },
  trailMarkDown: {
    name: 'scattered trail mark',
    body: { radius: 0.3, height: 0.2, mass: 20, solid: false, anchored: true },
    material: 'stone',
    turns: { to: 'trailMark', text: 'Pile it up, arrow the way you face', aims: true, sound: 'stack' },
    sprite: 'trailMarkDown',
  },
};

export const DEEP_FOLK_BRAINS: Record<BrainId, BrainDef> = {
  /** Used to people: it does not roll up at every stranger, only walks behind whoever keeps it, or whoever feeds it better. */
  packGrazer: { ...GRAZER, behaviours: GRAZER.behaviours.filter((b) => b.do !== 'curl') },
};

export const DEEP_FOLK_LOOT: Record<string, LootDef> = {
  delver: { entries: [{ item: 'coin', min: 6, max: 14, chance: 1 }, { item: 'torch', min: 1, max: 2, chance: 0.6 }, { item: 'bread', min: 1, max: 2, chance: 0.6 }, { item: 'bandage', min: 1, max: 1, chance: 0.3 }] },
  /** What a crew prises out of a hall's stones: ore for the most part, now and then what somebody left there long ago. */
  lampFinds: { entries: [{ item: 'copperOre', min: 1, max: 3, chance: 0.6 }, { item: 'ironOre', min: 1, max: 2, chance: 0.45 }, { item: 'silverOre', min: 1, max: 2, chance: 0.3 }, { item: 'manaTonic', min: 1, max: 1, chance: 0.15 }, { item: 'darkPearl', min: 1, max: 1, chance: 0.15 }, { item: '', gear: { qualities: ['common', 'fine'] }, min: 1, max: 1, chance: 0.12 }] },
};

export const DEEP_JOURNEYS: Record<string, JourneyDef> = {
  /** In from the stair, a mark at every hall, to one with something in it. */
  delveHall: { to: 'hall', out: [70, 220], digs: { reach: 12, loot: 'lampFinds', rolls: 3 }, stay: [4, 8], eases: { coin: 0.9, rest: -0.9 }, risk: 0.05, told: '{name} have gone down with their lamps.' },
  /** Out again by the marks, and the finds up the stair to the town. */
  upStair: { to: 'home', stay: [3, 6], eases: { rest: 1 }, risk: 0, told: '{name} are up out of the dark, and drinking to it.' },
  /** The marks sent them wrong: they sit where they are and knock on the stone until somebody comes, or nobody does. */
  strayed: { to: 'hall', out: [0, 60], stay: [20, 30], eases: {}, risk: 0, perish: 0.5, told: '{name} should have been back by now.' },
  /** In after a crew, along its own marks. */
  dogCrew: { to: 'prey', prey: ['lampCrew'], reach: 500, stay: [0.5, 1.5], eases: { plunder: 1 }, takes: 0.7, risk: 0.2, told: '{name} are after {prey}, down in the dark.' },
  lieUp: { to: 'home', stay: [4, 9], eases: { rest: 1, plunder: 0.1 }, risk: 0, told: '{name} are lying up somewhere below.' },
};

export const DEEP_GROUPS: Record<string, GroupDef> = {
  lampCrew: {
    way: 'ground', realm: 'underworld', near: { span: [60, 420], stair: true }, member: 'delver', folk: 'folk', count: 3, size: [2, 4], pace: 1, homes: ['city', 'megacity', 'village', 'haven', 'hamlet'], out: [0, 0], renew: 20,
    marks: { thing: 'trailMark', down: 'trailMarkDown', strays: 'strayed', thanks: [6, 12], mishap: 0.22, last: { thing: 'coldLamp', strayed: 'The arrows are wrong. Do not follow the arrows.', slain: 'It came in from the dark. We heard it too late.' } }, leads: { thing: 'packShellback', count: [1, 1] },
    pitch: [{ thing: 'campfire', at: [0, 0] }],
    needs: { coin: 0.12, rest: 0.05 }, journeys: ['delveHall', 'upStair'],
    names: ['the Tallow Lamps', 'Odd Shoes', 'the Last Candle', 'the Ropewalk Lot', 'Mother Quill\'s Lamps', 'the Low Road Company', 'the Seven Knocks', 'the Damp Few', 'Bellwether\'s Crew', 'the Patient Lamps'],
  },
  lampThieves: {
    way: 'ground', realm: 'underworld', near: { span: [120, 300] }, member: 'lampThief', count: 2, size: [2, 3], pace: 1.15, homes: [], out: [0, 0], renew: 30,
    pitch: [{ thing: 'stash', at: [0, 0], stash: true }],
    needs: { plunder: 0.1, rest: 0.03 }, journeys: ['dogCrew', 'lieUp'],
    names: ['the Snuffers', 'the Short Wicks', 'the Quiet Shoes', 'the Pinch', 'the Soot Hands', 'the Long Fingers'],
  },
};

export const DEEP_NOTES: Record<string, PlaceEventDef> = {
  crewBack: { coin: 25, safety: 0.03, told: '{by} came up {when} with a full pack. There will be odd things on the racks.' },
  crewLate: { safety: -0.02, told: '{by} went down with their lamps and should be back by now. If you are below and hear knocking on the stone, three and three, that is them.' },
  ledOut: { standing: 0.12, safety: 0.03, told: '{by} found {got} lost down in the dark and brought them out {when}.' },
  crewLost: { safety: -0.05, told: '{by} never came up. Their marks will still be standing down there, pointing at nobody.' },
};
