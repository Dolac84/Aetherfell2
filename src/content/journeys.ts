// What travelling groups set out to do (trade, haul, delve, prowl, raid, plunder, rest…), each easing some of their needs
import type { JourneyDef } from '../types';

const TOWNS = ['village', 'haven', 'hamlet', 'city', 'megacity'] as const;
/** What traders bring to sell: wares the towns' racks keep and stores want. */
const WARES = ['ironBar', 'bronzeBar', 'leather', 'cloth', 'spicedCider', 'antidote', 'aetherCrystal', 'steelBar', 'whitePelt'] as const;
/** What goes by sea: heavy and cheap by the hold, what the land has none of besides. */
const SHIPPED = ['grain', 'plank', 'ironBar', 'bronzeBar', 'cloth', 'leather', 'spicedCider', 'stockfish', 'aetherCrystal', 'steelBar', 'whitePelt'] as const;
/** What fishers bring in. */
const CATCH = ['herring', 'mackerel', 'cod', 'flounder'] as const;
/** What carts haul between towns (out of the home town's stores: food from the farms first). */
const HAUL = ['grain', 'bread', 'plank', 'cloth', 'leather', 'ironBar', 'spicedCider', 'steelBar', 'whitePelt'] as const;

/**
 * Journeys, by id. A free group takes the one of its kind's list that eases its needs most (sim/groupClock.ts). Far from
 * anyone it goes by the clock and one roll; near a traveller it is walked or flown there for real and lived through.
 */
export const JOURNEYS: Record<string, JourneyDef> = {
  /** Carry goods to a town's market: coin in, stores filled. */
  trade: { to: 'place', apart: 1, sites: TOWNS, land: true, draw: true, cargo: { goods: WARES, stacks: [2, 4], count: [2, 5] }, buys: ['bread'], off: 1.15, ashore: ['hand', 'cook', 'navigator'], stay: [2, 5], eases: { coin: 0.8, stores: 0.4 }, risk: 0.01, note: 'skyTrade', told: 'The {name} is flying for {place} with a full hold. Traders, they are.' },
  /** Buy food and aether at a farm or small village. */
  resupply: { to: 'place', apart: 1, sites: ['farmstead', 'hamlet', 'village', 'haven'], land: true, buys: ['bread', 'grain'], off: 1.2, ashore: ['hand'], stay: [1, 3], eases: { stores: 0.9 }, risk: 0.01, note: 'skyResupply', told: 'The {name} is putting in at {place} for food and aether.' },
  /** Delve a ruin, stone ring, old tower or fen for what lies there: glory, and something to sell. */
  delve: { to: 'place', sites: ['ruin', 'stones', 'watchtower', 'fen'], land: true, off: 1.3, ashore: ['lookout', 'navigator', 'hand'], stay: [3, 7], eases: { glory: 0.9, coin: 0.1 }, risk: 0.08, finds: 0.6, apart: 40, note: 'delved', tells: 'delveHome', missed: 'delverLost', told: 'Adventurers on the {name} have gone after whatever lies at {place}.' },
  /** Hunt a trader's ship on its way and take what it carries. */
  prowl: { to: 'prey', prey: ['traders'], stay: [0.5, 1.5], eases: { plunder: 0.8, stores: 0.3 }, robs: { coin: 0.5, stores: 0.4 }, risk: 0.25, told: 'Raiders in the {name} are hunting the {prey} across the sky. Traders fly scared.' },
  /** Set down at the edge of a farm, hamlet or camp and take what they can. */
  skyRaid: { to: 'place', rich: true, apart: 2, sites: ['farmstead', 'hamlet', 'camp'], wary: 0.8, land: true, off: 1.1, ashore: ['hand', 'lookout'], storms: true, stay: [1, 2], eases: { plunder: 0.7, stores: 0.6 }, risk: 0.1, note: 'skyRaided', fails: 'repelled', told: 'Raiders! The {name} was seen heading for {place}. Pity anyone there.' },
  /** Back to their own mooring to rest and mend. */
  home: { to: 'home', land: true, stay: [4, 9], eases: { rest: 1, stores: 0.2 }, risk: 0, told: 'The {name} is going home to its mooring, {dist} to the {dir}.' },
  /** On foot, fall on a village or farm not on its guard. */
  plunder: { to: 'place', rich: true, apart: 3, sites: ['village', 'farmstead'], wary: 0.85, stay: [1, 3], eases: { coin: 0.7, food: 0.5 }, risk: 0.12, note: 'raided', fails: 'repelled', raid: 'village raid', told: '{name} were seen on the move toward {place}. Keep your doors barred.' },
  /** On foot, lie in wait for a caravan near the town it is bound for and take its carts: that town goes without. */
  waylay: { to: 'prey', prey: ['caravan'], reach: 900, near: 320, stay: [0.5, 1.5], eases: { coin: 0.4, food: 0.3 }, robs: { trade: 0.5 }, takes: 0.6, risk: 0.15, tells: 'caravanTaken', told: '{name} are lying in wait on the road for {prey}. Carters beware.' },
  forage: { to: 'home', stay: [8, 20], eases: { food: 0.4 }, risk: 0.02, told: '{name} have a camp out to the {dir}. Folk give it a wide berth.' },
  lurk: { to: 'home', stay: [4, 10], eases: { coin: 0.1 }, risk: 0, told: 'There is smoke from a camp to the {dir} most nights. {name}, they say.' },
  haul: { to: 'place', apart: 1, sites: ['city', 'megacity', 'village'], draw: true, cargo: { goods: HAUL, stacks: [2, 3], count: [3, 8] }, buys: ['spicedCider'], stay: [4, 10], eases: { trade: 0.8 }, risk: 0.06, note: 'caravanTrade', fails: 'caravanLost', word: true, told: '{name} is on the road to {place} with a load of goods.' },
  rest: { to: 'home', stay: [8, 20], eases: { rest: 0.8 }, risk: 0, told: '{name} is resting up to the {dir} before the next run.' },
  /** Evenings in a town's tavern, playing for coin: long enough there that an evening always falls in it. */
  perform: { to: 'place', sites: TOWNS, off: 0.12, stay: [16, 26], eases: { coin: 0.9 }, risk: 0.03, show: { most: 10, need: 'coin', note: 'show' }, told: '{name} are on the road to {place} to play the tavern. Worth an evening.' },
  /** Walk the roads out to the villages and farms and keep them safe. */
  patrol: { to: 'place', sites: ['village', 'farmstead', 'hamlet'], stay: [1, 3], eases: { duty: 0.9 }, risk: 0.05, wards: 260, told: '{name} are walking the road out to {place}. The roads are safer for it.' },
  /** Go after a raider band camped near home and break it. */
  hunt: { to: 'prey', prey: ['raiders'], reach: 700, stay: [1, 2], eases: { duty: 1 }, risk: 0.45, tells: 'bandBroken', wards: 260, told: '{name} have gone after {prey}. There will be a fight.' },
  /** Someone who got away (one person, with a score: content/scores.ts): lie low till the wounds close. */
  lieLow: { to: 'home', stay: [6, 12], eases: { rest: 1 }, pull: { rest: 1.6 }, heals: true, risk: 0, told: 'Someone has a small fire going out to the {dir}, {dist}, and does not want company.' },
  /** Work a while in a town and have arms made against how the traveller fights. */
  arm: { to: 'place', sites: TOWNS, off: 0.3, stay: [4, 9], eases: { ready: 1, coin: 0.4 }, pull: { ready: 3, coin: 0.4 }, arms: true, risk: 0, told: '{name} is on the road to {place} to see a smith. Something about {who}.' },
  /** Go into a town and ask where the traveller they want was last seen. */
  askAfter: { to: 'place', sites: TOWNS, apart: 2, off: 0.3, asks: true, stay: [1, 3], eases: { word: 0.9 }, pull: { word: 0.9, grudge: 1 }, risk: 0, note: 'askedAfter', told: '{name} is on the road to {place}, asking after {who} at every door.' },
  /** Camp by the place the traveller was last heard of, and wait; if folk there say they went on, soon after them. */
  settle: { to: 'quarry', off: 1.35, camps: true, asks: true, stay: [10, 20], eases: { grudge: 0.15 }, pull: { grudge: 2.5 }, risk: 0, note: 'waitedFor', told: '{name} has gone to wait for {who} by {place}. There will be blood.' },
  /** Get on with life: from town to town. */
  drift: { to: 'place', sites: TOWNS, off: 0.3, stay: [3, 8], eases: { coin: 0.4 }, arms: true, risk: 0, note: 'passedBy', told: '{name} was seen on the road to {place}, alone.' },
  /** Out to the fishing ground, the net shot and drawn till there is enough of a catch, or no more time. A full hold wants selling. */
  fish: { to: 'sea', out: [260, 700], catches: { goods: CATCH, count: [16, 40] }, stay: [3, 6], eases: { catch: 0.9, coin: -0.7 }, risk: 0.015, missed: 'boatLost', told: 'The {name} is out after fish, off to the {dir}.' },
  /** In to a town with the catch: it eats, or it does not. */
  landCatch: { to: 'place', sites: TOWNS, land: true, draw: true, cargo: { goods: CATCH, stacks: [0, 0], count: [0, 0] }, buys: ['bread'], ashore: ['netter', 'rower'], stay: [5, 8], eases: { coin: 0.9 }, risk: 0.005, note: 'fishLanded', fails: 'catchLost', missed: 'boatLost', told: 'The {name} is bringing a catch in to {place}. There will be fish tonight.' },
  /** Goods over the sea from port to port. */
  seaTrade: { to: 'place', apart: 1, sites: TOWNS, land: true, draw: true, cargo: { goods: SHIPPED, stacks: [3, 5], count: [4, 10] }, buys: ['bread', 'stockfish'], ashore: ['deckhand', 'cook', 'navigator'], stay: [3, 6], eases: { coin: 0.8 }, risk: 0.02, note: 'seaTrade', fails: 'shipLost', missed: 'boatLost', told: 'The {name} is on her way to {place} with her hold full.' },
  /** In harbour till her people have slept and her seams are tight. */
  layUp: { to: 'home', land: true, stay: [5, 10], eases: { rest: 1 }, risk: 0, told: 'The {name} is lying at home, {dist} to the {dir}.' },
  /** A longship lying off the harbours for whoever comes out. */
  seaHunt: { to: 'prey', prey: ['fishers', 'merchants'], near: 500, reach: 3200, stay: [1, 3], eases: { plunder: 0.8, stores: 0.4 }, robs: { coin: 0.4 }, takes: 0.7, risk: 0.2, told: 'A black longship is out after the {prey}. If you see a red sail, turn round.' },
  /** Up a beach by the houses, and at them before they can bar a door. */
  shoreRaid: { to: 'place', rich: true, apart: 3, sites: ['haven', 'village', 'hamlet', 'farmstead'], wary: 0.8, land: true, ashore: ['boarder', 'rower'], storms: true, stay: [3, 5], eases: { plunder: 0.8, stores: 0.6 }, risk: 0.1, note: 'seaRaided', fails: 'repelled', told: 'The {name} was seen making for {place} under a red sail. God help them.' },
  /** Stop at camp to rest. */
  halt: { to: 'home', stay: [8, 20], eases: { rest: 0.8 }, risk: 0, told: '{name} have made camp to the {dir} to rest.' },
};
