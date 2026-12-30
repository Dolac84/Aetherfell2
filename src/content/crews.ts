// Who sails the skies: the posts a crew keeps aboard, and the people who crew sky companies' ships (sky hands, adventurers; raiders are the ground's own; the companies are content/groups.ts)
import type { CrewPostDef, ThingDef, ThingId } from '../types';
import { FOLK_VOICE, TRAVELLER_VOICE } from './speech';
import { STYLES } from './living';
import { person } from './people';

/**
 * Posts aboard. While all is calm a crew member keeps theirs; a fight, a fire or a fall is their own brain's to
 * handle as anywhere else. The helm flies the ship wherever its company is bound (sim/craft/crewHelm.ts).
 */
export const CREW_POSTS: Record<string, CrewPostDef> = {
  helm: { at: ['shipWheel'], works: true, night: true },
  /** Minds the aether tank and the lift lever. */
  engine: { at: ['fuelTank', 'altitudeLever'], roam: 25 },
  /** Up at the bow, watching the land and sky. */
  lookout: { at: ['figurehead', 'skullhead', 'shipBell'], lookout: true, night: true, stance: 'watch' },
  navigator: { at: ['chartTable'] },
  cook: { at: ['galleyStove'] },
  /** Goes about the ship: lines, sandbags, the cargo, the hold. */
  hand: { at: ['ropeCoil', 'sandbags', 'cargoNet', 'shipHold', 'anchorWinch'], roam: 18 },
  /** At a boat's tiller: she goes where it points her. */
  steer: { at: ['tiller'], works: true, night: true },
  /** On a bench at the oars, or the long sweeps of a big ship. */
  rower: { at: ['oars', 'sweepPort', 'sweepStar'], works: true, night: true },
  /** Shoots and hauls the net, stows the catch, bails when she ships water. */
  netter: { at: ['netDrum', 'shipHold'], works: true, night: true, bails: true },
  /** Up in the bow with the grapnel, first over the side. */
  boarder: { at: ['skullhead', 'sheets', 'shipHold'], night: true, boards: true, bails: true, stance: 'watch' },
  /** Goes about a ship of the sea: sail, cargo, the bailer. */
  deckhand: { at: ['sheets', 'cargoNet', 'shipBell'], roam: 18, bails: true },
  /** A party member come aboard after their leader: keeps near them on deck, takes no station (sim/ai/crewing.ts). */
  passenger: { at: [], follows: true },
};

/** People of the sky and the sea: hands who crew boats and traders' ships, and adventuring parties in skiffs of their own. */
export const SKY_PEOPLE: Record<ThingId, ThingDef> = {
  /** Works a trader's ship for wages: careful, backs off, fights for the ship if it must. */
  skyhand: person({
    name: 'sky hand',
    faction: 'village',
    mind: { style: STYLES.folk, reserve: [0.1, 0.4], likes: { panic: 10, fleeFire: 9, retreat: 8, mend: 7, follow: 6, avoid: 5, defend: 4.5, sate: 3, wander: 1 } },
    outfit: [
      { chance: 0.9, roll: { region: 'torso', materials: ['linen', 'wool', 'leather'], qualities: ['crude', 'common'] } },
      { chance: 0.7, roll: { region: 'legs', materials: ['linen', 'wool'], qualities: ['crude', 'common'] } },
      { chance: 0.35, roll: { region: 'hand', form: 'dagger', materials: ['iron', 'bronze'], qualities: ['crude', 'common'] } },
    ],
    talk: true,
    carries: 'villager',
    sprite: 'villager',
    speech: { voice: FOLK_VOICE, barks: 'folk' },
  }),
  /** Lives off the sea, at the nets or in a trader's hold: knows a boat, wants no trouble, and will fight for what is aboard. */
  sailor: person({
    name: 'sailor',
    faction: 'village',
    mind: { style: STYLES.folk, reserve: [0.15, 0.4], likes: { panic: 10, fleeFire: 9, retreat: 8, mend: 7, follow: 6, defend: 5.5, avoid: 5, sate: 3, wander: 1 } },
    outfit: [
      { chance: 0.9, roll: { region: 'torso', materials: ['wool', 'leather'], qualities: ['crude', 'common'] } },
      { chance: 0.7, roll: { region: 'legs', materials: ['wool', 'linen'], qualities: ['crude', 'common'] } },
      { chance: 0.6, roll: { region: 'hand', form: 'dagger', materials: ['iron', 'bronze'], qualities: ['crude', 'common'] } },
    ],
    talk: true,
    carries: 'villager',
    sprite: 'villager',
    speech: { voice: FOLK_VOICE, barks: 'folk' },
  }),
  /** Seeks out ruins and beasts for coin and fame: steady in a fight, keeps together. */
  adventurer: person({
    name: 'adventurer',
    faction: 'village',
    mind: { style: STYLES.soldier, reserve: [0.15, 0.4], likes: { fleeFire: 9, retreat: 8, mend: 7, follow: 6, cover: 5.5, defend: 5, hunt: 4.5, sate: 3, seek: 1.4, wander: 1 } },
    outfit: [
      { chance: 1, roll: { region: 'hand', materials: ['iron', 'bronze'], qualities: ['common', 'fine'] } },
      { chance: 0.9, roll: { region: 'torso', materials: ['leather', 'iron'], qualities: ['common', 'fine'] } },
      { chance: 0.6, roll: { region: 'head', materials: ['leather', 'iron'], qualities: ['common'] } },
      { chance: 0.6, roll: { region: 'legs', materials: ['leather', 'wool'], qualities: ['common'] } },
    ],
    talk: true,
    carries: 'villager',
    sprite: 'player',
    speech: { voice: TRAVELLER_VOICE, barks: 'folk' },
  }),
};
