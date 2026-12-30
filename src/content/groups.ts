// Travelling groups as data: sky companies (traders, adventurers, raiders aloft), ships of the sea (fishers, merchants, sea wolves) and ground bands (raiders, caravans, troupes, patrols), each by its way, needs and journeys
import type { GroupDef } from '../types';

/**
 * Each kind: its way (rules.groups.ways), how many roam, where they keep their home, who they are and what they need.
 * Needs grow by the hour; the group takes the journey of its list that eases them most (content/journeys.ts).
 */
export const GROUPS: Record<string, GroupDef> = {
  traders: {
    way: 'sky', member: 'skyhand', count: 4, homes: ['city', 'megacity', 'village'], out: [40, 40], renew: 6,
    ship: { thing: 'skyCog', posts: ['helm', 'navigator', 'engine', 'cook', 'hand', 'hand'], rest: 'hammock', clouds: 0.25 },
    needs: { coin: 0.09, stores: 0.05, rest: 0.035 }, journeys: ['trade', 'resupply', 'home'], fare: 3,
    names: ['Gilded Gull', 'Patient Mare', 'Saltwind', 'Copper Kettle', 'Long Ledger', 'Morning Bale', 'Second Chance', 'Weigher\'s Luck'],
  },
  adventurers: {
    way: 'sky', member: 'adventurer', count: 2, homes: ['village', 'haven', 'hamlet', 'city'], out: [40, 40], renew: 6,
    ship: { thing: 'skySkiff', posts: ['helm', 'lookout', 'navigator', 'hand'], rest: 'hammock', clouds: 0.35 },
    needs: { glory: 0.1, coin: 0.04, rest: 0.05 }, journeys: ['delve', 'trade', 'home'],
    names: ['Lantern Company', 'the Far Seekers', 'Brass Oath', 'the Wayward Five', 'Ember Band', 'the Last Map'],
  },
  skyRaiders: {
    way: 'sky', member: 'raider', count: 2, homes: ['ruin', 'camp', 'fen', 'watchtower'], out: [40, 40], renew: 6,
    ship: { thing: 'skySloop', posts: ['helm', 'lookout', 'engine', 'hand', 'hand', 'hand'], rest: 'hammock', clouds: 0.5 },
    needs: { plunder: 0.11, stores: 0.06, rest: 0.03 }, journeys: ['prowl', 'skyRaid', 'home'],
    names: ['Red Kestrel', 'the Gallows Wind', 'Black Tithe', 'Crow\'s Due', 'Hollow Moon', 'the Knife Cloud'],
  },
  /** Three to a smack: out to the fish, in to the nearest town with them. */
  fishers: {
    way: 'sea', member: 'sailor', count: 5, pace: 2.6, homes: ['haven', 'village', 'hamlet', 'city', 'megacity'], out: [0, 0], renew: 20,
    ship: { thing: 'smack', posts: ['steer', 'rower', 'netter'], rest: 'hammock', clouds: 0, lands: 'beach' },
    needs: { catch: 0.12, coin: 0.02, rest: 0.03 }, journeys: ['fish', 'landCatch', 'layUp'],
    names: ['Grey Heron', 'Wet Penny', 'Annie Rook', 'Cormorant', 'Third Son', 'Bitter Tide', 'Widow\'s Portion', 'Little Mercy', 'Kittiwake', 'Old Quarrel'],
  },
  /** A cog and her crew, from pier to pier; for silver they take a traveller along. */
  merchants: {
    way: 'sea', member: 'sailor', count: 3, pace: 3, homes: ['haven', 'city', 'megacity', 'village'], out: [0, 0], renew: 30,
    ship: { thing: 'seaCog', posts: ['steer', 'rower', 'rower', 'navigator', 'cook', 'deckhand'], rest: 'hammock', clouds: 0, lands: 'pier' },
    needs: { coin: 0.07, rest: 0.03 }, journeys: ['seaTrade', 'layUp'], fare: 2,
    names: ['Stout Margery', 'Salt Bishop', 'Far Promise', 'Wintering', 'Three Brothers', 'Slow Fortune', 'Empty Chair', 'Good Report'],
  },
  /** Sea wolves: a black longship from some ruin on the shore, after boats at sea and doors on land. */
  seaWolves: {
    way: 'sea', member: 'raider', count: 2, bold: 1.6, pace: 3.4, homes: ['ruin', 'camp', 'watchtower', 'stones', 'fen'], out: [0, 0], renew: 40,
    ship: { thing: 'longship', posts: ['steer', 'rower', 'rower', 'boarder', 'boarder', 'boarder'], rest: 'hammock', clouds: 0, lands: 'beach' },
    needs: { plunder: 0.09, stores: 0.04, rest: 0.03 }, journeys: ['seaHunt', 'shoreRaid', 'layUp'],
    names: ['Hungry Gull', 'Black Oar', 'Drowned King', 'Mother\'s Grief', 'Long Night', 'Bone Rudder'],
  },
  raiders: {
    way: 'ground', shuns: true, member: 'raider', light: 'torch', writ: 'orders', mounts: { thing: 'horse', chance: 0.35, pace: 1.8 }, count: 3, size: [4, 7], pace: 1.1, homes: ['village', 'farmstead'], out: [270, 500], renew: 72,
    pitch: [{ thing: 'campfire', at: [0, 0] }, { thing: 'stash', at: [2.5, 1], stash: true }],
    needs: { coin: 0.012, food: 0.015 }, journeys: ['plunder', 'waylay', 'forage', 'lurk'],
    names: ['the Red Knives', 'the Ash Wolves', 'the Hollow Crows', 'the Thornbacks', 'the Grey Hounds', 'the Gallows Men'],
  },
  /** Someone who got away from a traveller: one person, with a camp of their own (sim/rivalKeep.ts makes them; none roam otherwise). */
  loner: {
    way: 'ground', member: 'raider', light: 'torch', writ: 'scrawl', lone: true, count: 0, pace: 2.2, homes: ['village', 'haven', 'hamlet', 'farmstead', 'city', 'megacity'], out: [100, 200], renew: 0,
    pitch: [{ thing: 'campfire', at: [0.4, -2.8] }],
    needs: { rest: 0.02, word: 0.02, coin: 0.02, grudge: 0, ready: 0 }, journeys: ['lieLow', 'arm', 'askAfter', 'settle', 'drift'],
    names: [],
  },
  caravan: {
    way: 'ground', winters: 0.1, member: 'villager', light: 'torch', writ: 'waybill', count: 3, size: [2, 4], pace: 0.9, homes: ['city', 'megacity', 'village'], out: [100, 180], renew: 36,
    pitch: [{ thing: 'campfire', at: [0, 0] }, { thing: 'handcart', at: [-3, 1.5] }],
    needs: { trade: 0.03, rest: 0.015 }, journeys: ['haul', 'rest'], fare: 1,
    names: ['Orrin\'s train', 'the Saltway carts', 'the Brightwater wagons', 'Hale and Daughters', 'the Mill Road carts'],
  },
  troupe: {
    way: 'ground', winters: 0.14, member: 'villager', carries: 'lute', light: 'torch', count: 2, size: [2, 4], pace: 0.9, homes: ['city', 'megacity', 'village'], out: [100, 180], renew: 36,
    pitch: [{ thing: 'campfire', at: [0, 0] }, { thing: 'handcart', at: [-3, 1.5] }],
    needs: { coin: 0.03, rest: 0.015 }, journeys: ['perform', 'halt'],
    names: ['the Merry Lanterns', 'the Painted Wagon', 'the Harp and Drum', 'the Larkfield Players', 'the Twelfth Night Troupe'],
  },
  patrol: {
    way: 'ground', member: 'guard', light: 'torch', mounts: { thing: 'horse', chance: 0.5, pace: 1.8 }, count: 2, size: [3, 5], pace: 1.0, homes: ['city', 'megacity', 'village'], out: [60, 120], renew: 24,
    pitch: [{ thing: 'campfire', at: [0, 0] }],
    needs: { duty: 0.03, rest: 0.015 }, journeys: ['hunt', 'patrol', 'halt'],
    names: ['the Road Watch', 'the Grey Cloaks', 'the Shire Watch', 'the March Wardens', 'the Lamplight Watch'],
  },
};
