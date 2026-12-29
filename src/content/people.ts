// People as thing definitions: one body for everyone (travellers too), and each kind of person differs only in side, likes, magic and starting gear
import { CHILD_VOICE, FOLK_VOICE, HEXER_VOICE, RAIDER_VOICE, TRAVELLER_VOICE } from './speech';
import { STYLES } from './living';
import { natural } from './creatures';
import type { BodyRegionId, ThingDef, ThingId } from '../types';
import { SWING_DIRS } from '../types/input';

/** The body parts that people (and anything else built like them) can wear armour on. */
const HUMANOID: BodyRegionId[] = ['head', 'torso', 'arms', 'legs', 'back'];

/** Bare hands, the same for everyone built like a person; what they hold comes from their outfit (real gear). */
const FISTS = natural('Fists', 7, 'blunt', 1.4, { swings: [...SWING_DIRS] });

/** Everyone's body: travellers and every other person are built, hurt and move alike. Strength comes from gear and the sheet. */
const BODY = {
  body: { radius: 0.32, height: 1.75, mass: 70, solid: true },
  material: 'flesh',
  health: { hp: 170, armor: 2 },
  wears: HUMANOID,
  actor: { speed: 4.2, weapon: FISTS },
  voice: 'grunt',
  bleeds: true,
} satisfies Partial<ThingDef>;

/** What may differ between kinds of person: never the body, only who they side with, what they like, know and start with. */
type Kind = Pick<ThingDef, 'name' | 'faction' | 'outfit' | 'carries' | 'sprite' | 'speech' | 'talk' | 'despawn' | 'onDestroy' | 'light'> & Required<Pick<ThingDef, 'mind'>>;

/** A person: everyone's body, the shared `person` brain, and their own kind's starting self. */
export function person(kind: Kind): ThingDef {
  return { ...BODY, brain: 'person', ...kind };
}

/**
 * Kinds of person: where someone starts out, not what they are. Likes weigh the behaviours of the `person` brain
 * (content/living.ts; higher is tried first, missing = never); each person rolls their own a little differently and
 * keeps them. A job is the `routine` like plus a role (content/roles.ts) giving them a home and a workplace.
 */
export const PEOPLE: Record<ThingId, ThingDef> = {
  player: { ...BODY, name: 'traveller', faction: 'party', sprite: 'player', speech: { voice: TRAVELLER_VOICE } },
  /** Keeps a daily routine and steers clear of danger, but fights back once someone attacks them. */
  villager: person({
    name: 'villager',
    faction: 'village',
    mind: { style: STYLES.folk, reserve: [0, 0.35], likes: { panic: 10, light: 9.5, fleeFire: 9, retreat: 8, mend: 7, follow: 6, avoid: 5, defend: 4, tend: 3.8, heed: 3.6, grab: 2.5, sate: 3, chores: 3.2, errand: 3.5, march: 2.2, seek: 1.4, routine: 2, wander: 1, yield: 8.8 } },
    outfit: [
      { chance: 0.7, roll: { region: 'torso', materials: ['linen', 'wool'], qualities: ['crude', 'common'] } },
      { chance: 0.5, roll: { region: 'legs', materials: ['linen', 'wool'], qualities: ['crude', 'common'] } },
      { chance: 0.15, roll: { region: 'head', materials: ['linen', 'wool'], qualities: ['common'] } },
    ],
    talk: true,
    carries: 'villager',
    sprite: 'villager',
    speech: { voice: FOLK_VOICE, barks: 'folk' },
  }),
  /** Growing up (sim/kin.ts): keeps to a parent and runs from trouble; small and easily hurt, and the whole town minds. */
  child: {
    ...person({
      name: 'child',
      faction: 'village',
      mind: { style: STYLES.folk, reserve: [0, 0.1], likes: { panic: 10, fleeFire: 9, sate: 7, chores: 6.5, follow: 6, avoid: 5.5, play: 5, routine: 2, wander: 1.5 } },
      talk: true,
      sprite: 'child',
      speech: { voice: CHILD_VOICE, barks: 'child' },
    }),
    body: { radius: 0.24, height: 1.62, mass: 28, solid: true }, // full grown: bodyOf sizes it by age
    health: { hp: 60, armor: 0 },
    cherished: true,
  },
  /** The town watch: walks the streets and gates in mail with a spear and goes for anything that threatens the town. */
  guard: person({
    name: 'guard',
    faction: 'village',
    mind: { style: STYLES.soldier, reserve: [0.1, 0.35], likes: { light: 9.5, fleeFire: 9, retreat: 8, mend: 7, follow: 6, cover: 5.5, arrest: 5.2, defend: 5, hunt: 4.5, heed: 4.2, track: 4.1, tend: 3.8, sate: 3, chores: 3.2, errand: 3.5, march: 2.2, seek: 1.4, routine: 2, wander: 1, shoot: 5.1, yield: 8.5 } },
    outfit: [
      { chance: 0.35, roll: { region: 'hand', form: 'bow', qualities: ['common'] }, with: 'quiver' },
      { chance: 0.3, roll: { region: 'hand', form: 'halberd', materials: ['iron'], qualities: ['common'] } },
      { chance: 1, roll: { region: 'hand', form: 'spear', materials: ['iron', 'bronze'], qualities: ['common'] } },
      { chance: 1, roll: { region: 'torso', form: 'cuirass', materials: ['leather', 'iron'], qualities: ['common'] } },
      { chance: 0.85, roll: { region: 'head', form: 'helm', materials: ['leather', 'iron'], qualities: ['common'] } },
      { chance: 0.6, roll: { region: 'legs', materials: ['leather', 'wool'], qualities: ['common'] } },
    ],
    talk: true,
    carries: 'villager',
    sprite: 'villager',
    speech: { voice: FOLK_VOICE, barks: 'folk' },
  }),
  /** A hedge-magician who haunts old ruins: keeps its distance and casts from the spells it knows; swings its staff when cornered. */
  hexer: person({
    name: 'hexer',
    faction: 'cabal',
    mind: {
      style: STYLES.mage,
      reserve: [0.2, 0.6],
      likes: { panic: 10, light: 9.5, fleeFire: 9, retreat: 8, mend: 7, follow: 6, cast: 5, cover: 4.5, hunt: 4, heed: 3, wander: 1, yield: 8.6 },
      runes: ['fire', 'frost', 'air', 'lightning', 'nova', 'wave', 'beam', 'sound', 'earth'],
      spells: [
        { runes: ['fire'], range: [5, 18], chance: 0.55 },
        { runes: ['frost', 'nova'], range: [0, 5], chance: 0.8 },
        { runes: ['air', 'wave'], range: [0, 6], chance: 0.45 },
        { runes: ['lightning', 'beam'], range: [6, 16], chance: 0.3 },
        { runes: ['sound', 'earth'], range: [5, 16], chance: 0.35 },
      ],
    },
    outfit: [
      { chance: 1, roll: { region: 'hand', form: 'staff' } },
      { chance: 0.9, roll: { region: 'torso', materials: ['wool', 'linen'], qualities: ['common', 'fine'] } },
      { chance: 0.6, roll: { region: 'head', materials: ['wool', 'linen'], qualities: ['common', 'fine'] } },
      { chance: 0.4, roll: { region: 'legs', materials: ['wool'], qualities: ['common'] } },
    ],
    onDestroy: { loot: 'hexer' },
    despawn: 140,
    sprite: 'hexer',
    speech: { voice: HEXER_VOICE, barks: 'hexer' },
  }),
  /** A hard-bitten cutthroat with whatever weapon it took: swings every which way, heaves and throws, loots what it finds. */
  raider: person({
    name: 'raider',
    faction: 'cabal',
    mind: { style: STYLES.brawler, reserve: [0.3, 0.7], likes: { panic: 10, light: 9.5, fleeFire: 9, retreat: 8, mend: 7, cover: 5.5, demand: 5.2, lure: 5, heave: 4.6, throw: 4.3, hunt: 4, heed: 3.5, track: 3.4, grab: 3, kindle: 2.8, smash: 2.5, lift: 2, march: 1.8, follow: 1.5, wander: 1, yield: 8.7 } },
    outfit: [
      { chance: 0.6, roll: { region: 'hand', form: 'axe', materials: ['iron', 'bronze'], qualities: ['crude', 'common'] } },
      { chance: 0.25, roll: { region: 'hand', form: 'bow', qualities: ['crude', 'common'] }, with: 'quiver' },
      { chance: 1, roll: { region: 'hand', materials: ['metal'], qualities: ['crude', 'common'] } },
      { chance: 0.4, roll: { region: 'torso', materials: ['crimson'], qualities: ['crude', 'common'] } },
      { chance: 0.85, roll: { region: 'torso', materials: ['leather', 'iron', 'bronze'], qualities: ['crude', 'common'] } },
      { chance: 0.4, roll: { region: 'head', materials: ['crimson'], qualities: ['crude', 'common'] } },
      { chance: 0.5, roll: { region: 'head', materials: ['leather', 'iron', 'bronze'], qualities: ['crude', 'common'] } },
      { chance: 0.4, roll: { region: 'arms', materials: ['leather', 'iron'], qualities: ['crude', 'common'] } },
      { chance: 0.45, roll: { region: 'legs', materials: ['leather', 'iron'], qualities: ['crude', 'common'] } },
    ],
    carries: 'raiderBag',
    onDestroy: { loot: 'raider' },
    despawn: 140,
    sprite: 'raider',
    speech: { voice: RAIDER_VOICE, barks: 'raider' },
  }),
};
