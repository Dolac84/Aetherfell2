import type { RulesDef } from '../types';
import { FISHING } from './fish';
import { TEMPER } from './temper';

/**
 * World-wide rules that are not one definition: how bodies react to heat, water and cold, how
 * guards and heavy blows stagger, what a fire throws on the wind, and what a new traveller carries.
 * Systems read these instead of naming statuses or items in code.
 */
export const RULES: RulesDef = {
  currency: 'coin',
  reactions: {
    heat: { status: 'burning', ticks: 60, byFlammability: true },
    soak: { status: 'wet', ticks: 300 },
    chill: { status: 'chilled', ticks: 100, longerWhile: { status: 'wet', factor: 2 }, freezes: { while: 'wet', status: 'frozen', ticks: 60 } },
  },
  touch: [
    { from: 'fire', min: 1, every: 8, effects: [{ type: 'heat', amount: 1 }] },
    { from: 'water', min: 0.3, every: 5, effects: [{ type: 'soak', amount: 1 }] },
    // Water in freezing air bites.
    { from: 'icy', min: 0.3, every: 20, effects: [{ type: 'status', id: 'chilled', ticks: 60 }] },
    { from: 'rain', min: 0.3, every: 20, effects: [{ type: 'soak', amount: 0.4 }], scaled: true },
    { from: 'wet', min: 200, every: 20, effects: [{ type: 'soak', amount: 0.3 }] },
    // Water over the hand puts out a torch at once; a downpour beats it out within a few seconds, a shower takes longer.
    { from: 'water', min: 1.1, every: 5, effects: [{ type: 'soak', amount: 50 }], held: true },
    { from: 'rain', min: 0.3, every: 20, effects: [{ type: 'soak', amount: 0.025 }], scaled: true, held: true },
  ],
  temperature: { perHeat: 150, perChill: 60, jitter: 15, meltPerDegree: 4, dryPerDegree: 1.5, burns: 80, freezes: -30, thaws: -5, relax: 1, every: 15, limit: 400 },
  frost: { wetNeeded: 60, fade: 12 },
  combat: {
    parry: { status: 'staggered', ticks: 26, shove: 4, window: 4, perLevel: 0.5, miss: 0.35 },
    // Guard toward the side the blow comes from (drag the view that way as the guard goes up): the right way stops most of it.
    block: { status: 'staggered', ticks: 3, damage: 0.15, wrong: 0.75, still: 0.45, stamina: 10 },
    practice: { harm: 0.3, block: 2, parry: 5, fleeing: 0 },
    skill: { windup: 0.03, most: 0.25 },
    // Kilograms up to which a blow staggers in full, and the ticks below which a heavier body shrugs it off.
    poise: { mass: 120, least: 4 },
    heavyHit: { damage: 8, status: 'staggered', ticks: 6 },
    // A near fully charged blow on a limb with little left nearly always takes it off; edges sever best. Limb blows pass
    // `core` of their harm to the body; losing a limb costs `shock` of full health (so limbs usually go before the body).
    sever: { chance: 1, curve: 0.55, core: 0.2, shock: 0.12, fatalUnder: 0.35, knit: 0.02, kinds: { cut: 1, blunt: 0.5, pierce: 0.4 } },
    // Armour takes the sting out of blows: a cuirass (3.5) soaks about a fifth of a blow on top of its flat points.
    armour: { flat: 1, share: 0.06, most: 0.6, pass: { pierce: 0.35, blunt: 0.25 } },
    // Eight ways to swing, by the way the blade moves (all lengths in 20 Hz ticks). The mouse's motion as you let go is
    // an analog angle that blends the two rows beside it: sweep left or right, pull down for a chop, diagonals between,
    // push up or hold still for a thrust.
    swings: {
      right: {
        windup: 7, recover: 12, arc: 1.25, path: [1.25, 1.25], reach: 1, damage: 0.9, stamina: 11, targets: 4,
        knock: { along: 0.35, side: 1.0, lift: 0 }, tip: { low: 0.55, dive: 0.15, speed: 9 }, stun: 0, pierce: 0, breaking: 0.9,
        help: 'sweep right: wide, hits several foes and throws them to the right',
      },
      downRight: {
        windup: 8, recover: 13, arc: 0.95, path: [1.4, 0.8], reach: 0.97, damage: 1.15, stamina: 13, targets: 3,
        knock: { along: 0.3, side: 0.7, lift: 0 }, tip: { low: -0.1, dive: 0.55, speed: 9.5 }, stun: 2, pierce: 0.08, breaking: 1.25,
        help: 'slash down to the right: between a sweep and a chop',
      },
      overhead: {
        windup: 10, recover: 15, arc: 0.55, path: [1.5, 0.5], reach: 0.95, damage: 1.45, stamina: 15, targets: 2,
        knock: { along: 0.25, side: 0, lift: 0 }, tip: { low: -0.7, dive: 0.9, speed: 10 }, stun: 4, pierce: 0.15, breaking: 1.6,
        help: 'chop (pull the mouse down): slow and heavy, staggers foes and smashes doors',
      },
      downLeft: {
        windup: 8, recover: 13, arc: 0.95, path: [1.4, 0.8], reach: 0.97, damage: 1.15, stamina: 13, targets: 3,
        knock: { along: 0.3, side: 0.7, lift: 0 }, tip: { low: -0.1, dive: 0.55, speed: 9.5 }, stun: 2, pierce: 0.08, breaking: 1.25,
        help: 'slash down to the left: between a sweep and a chop',
      },
      left: {
        windup: 7, recover: 12, arc: 1.25, path: [1.25, 1.25], reach: 1, damage: 0.9, stamina: 11, targets: 4,
        knock: { along: 0.35, side: 1.0, lift: 0 }, tip: { low: 0.55, dive: 0.15, speed: 9 }, stun: 0, pierce: 0, breaking: 0.9,
        help: 'sweep left: wide, hits several foes and throws them to the left',
      },
      upLeft: {
        windup: 6, recover: 12, arc: 0.9, path: [1.2, 1], reach: 1.05, damage: 0.95, stamina: 10, targets: 3,
        knock: { along: 0.5, side: 0.7, lift: 0.35 }, tip: { low: 0.7, dive: 0.05, speed: 8.5 }, stun: 1, pierce: 0.1, breaking: 0.7,
        help: 'rising cut to the left: quick, lifts foes off their feet',
      },
      thrust: {
        windup: 5, recover: 11, arc: 0.4, path: [0, 0], reach: 1.2, damage: 1.2, stamina: 9, targets: 1,
        knock: { along: 1.3, side: 0, lift: 0 }, tip: { low: 0.8, dive: 0.1, speed: 7 }, stun: 1, pierce: 0.5, breaking: 0.6,
        help: 'thrust (push the mouse up or hold it still): long reach, slips past armour, drives foes straight back',
      },
      upRight: {
        windup: 6, recover: 12, arc: 0.9, path: [1.2, 1], reach: 1.05, damage: 0.95, stamina: 10, targets: 3,
        knock: { along: 0.5, side: 0.7, lift: 0.35 }, tip: { low: 0.7, dive: 0.05, speed: 8.5 }, stun: 1, pierce: 0.1, breaking: 0.7,
        help: 'rising cut to the right: quick, lifts foes off their feet',
      },
    },
    // Hold the button to wind up: it costs stamina every moment, hits harder and shoves further.
    charge: { tap: 4, full: 18, stamina: 0.9, begin: 8, damage: 2.1, push: 1.6, reach: 1.1, regen: 0, slow: 0.55, snap: 2, guardBreak: 14, aimRadius: 0.07, buffer: 5 },
    // Press again during a swing and the next blow follows as soon as this one has hit and begun to follow through.
    chain: { buffer: 12, from: 0.25, windup: 0.7, stamina: 1 },
    // How weapons handle unless they say otherwise (gear.ts forms can): by damage kind, then weight.
    // Angle damage never goes above 1; an angle a weapon is not made for just hits weaker.
    handling: {
      kinds: {
        cut: { angles: { thrust: { damage: 0.7, knock: 0.7 } }, chargeDamage: 1.9, hitstop: 0.85, hitstun: 0.9, thrown: 0.6 },
        // Swinging a point sideways hits with the shaft.
        pierce: {
          angles: { left: { windup: 1.15, swing: 1.1, damage: 0.55, knock: 0.8, kind: 'blunt' }, right: { windup: 1.15, swing: 1.1, damage: 0.55, knock: 0.8, kind: 'blunt' }, overhead: { damage: 0.75, knock: 0.7 }, thrust: { windup: 0.85, swing: 0.85 } },
          chargeDamage: 1.9, hitstop: 0.7, hitstun: 0.8, thrown: 1.6,
        },
        blunt: { angles: { thrust: { windup: 0.9, damage: 0.6, knock: 0.8 }, overhead: { knock: 1.15 } }, chargeDamage: 2.3, hitstop: 1.25, hitstun: 1.25, thrown: 0.8 },
      },
      mid: 2, slow: 1.06, heft: 1.08, thrown: 1,
    },
    hitstun: { status: 'staggered', base: 2, perDamage: 0.12, charged: 6, max: 14 },
    hitstop: { base: 1, perDamage: 0.07, charged: 2, max: 4, blocked: 1, parried: 3, kill: 1 },
    momentum: { per: 0.06, drop: 0.5, most: 1.6 },
    slam: { speed: 4, harm: 4, strength: 12 },
    unaware: { damage: 1.5, stun: 1.6 },
    surface: {
      // Hits of wear on the weapon per striking of something of full hardness (stone is about .85).
      wear: { cut: 3, pierce: 2.5, blunt: 1.2 },
      recoil: { hardness: 0.7, stun: 5, push: 2.4, hold: 2 },
      spark: 0.7,
      mend: 1.5,
    },
  },
  fire: {
    mote: 'spark',
    spread: 0.08,
    beat: 6,
    dying: 0.35,
    sleep: 110,
    spark: { chance: 0.0006, wind: 0.0008, max: 10 },
    vfx: { palette: [0xfff4b0, 0xffd23c, 0xff8a28, 0xd2441c, 0x74261a], smoke: [0x56504c, 0x3c3836, 0x2a2826], budget: 220, flame: 5, smokeRate: 0.7, ember: 0.6, range: 70, pixel: 3 },
    audio: { oneShots: 5, crackle: 0.5 },
  },
  start: {
    inventory: [
      { id: 'healingDraught', count: 2 },
      { id: 'oilFlask', count: 2 },
      { id: 'bread', count: 2 },
      { id: 'torch', count: 2 },
      { id: 'runebook', count: 1 },
      { id: 'coin', count: 12 },
    ],
    wield: 'gear:sword:iron:common',
    // Plain clothes to begin with; anything better is found, bought or taken.
    worn: ['gear:tunic:wool:common', 'gear:leggings:wool:common', 'burlapGlider'],
    prepared: ['fire'],
  },
  quickUse: ['healingDraught', '@throwable', 'torch', 'gear:sword:iron:common'],
  // Every item can be held, swung, thrown and broken. Flasks and pots break at the first blow.
  items: {
    durability: { currency: 400, potion: 1, throwable: 1, food: 3, weapon: 100, armour: 60, material: 8, key: 60, tool: 30, rune: 200 },
    material: { currency: 'metal', potion: 'glass', throwable: 'clay', food: 'flesh', weapon: 'metal', armour: 'cloth', material: 'fur', key: 'metal', tool: 'wood', rune: 'stone' },
    channel: { food: 50, potion: 16 },
    doing: { food: 'eating', potion: 'drinking' },
    improvised: { damage: 2, perKg: 2.2, kind: 'blunt', reach: 1.6, speed: 0.85, slowPerKg: 0.08, push: 0.6, pushPerKg: 0.25 },
    dropPitch: -0.55,
    impactSpeed: 4,
    strikeSpeed: 11,
    lookTan: 0.72,
    looseFrom: 1.5,
    fallenBag: 'fallenBag',
  },
  skills: {
    blade: { maxHp: 4 },
    evocation: { maxMana: 6 },
    athletics: { maxStamina: 6 },
    charisma: {},
    craft: {},
    labour: { maxStamina: 3 },
  },
  pickReach: 4.5,
  gravity: 22,
  splash: { fall: 2, wade: 0.7, step: 1.2, full: 6000 },
  films: { every: 20, shares: 4, thin: 4, carry: 0.9, most: 0.4, spread: 0.06 },
  bleed: { perDamage: 0.12, most: 3 },
  current: { steep: [0.0002, 0.006], speed: 1.3, rush: [0.03, 0.2], rushSpeed: 3.5, grip: 50, spray: { tries: 240, reach: 24 }, bank: 3 },
  // Nothing draws within 40 degrees of the wind's eye; best with it over the quarter, a little less dead before it.
  sea: {
    swell: { base: 0.05, wind: 0.045, storm: 1.2, shore: 6, waves: [38, 27, 19, 32, 23, 42, 17, 29] },
    surf: { period: 7.5, length: 10, reach: 26, lift: 1.25, breaks: [2, 7], run: [0.18, 1], steep: 1.3, tail: 3, rise: 0.3, around: 24, open: [0.16, 0.36], shove: 5, undertow: 0.1, slap: 0.25, drown: 0.7 },
    sinking: { fill: 0.07, sides: 0.03, lean: [0.13, 0.2], plunge: 0.7, lies: 0.22, turn: 0.2, speed: [0.12, 1.5], gain: 0.16, flotsam: { item: 'plank', every: 26, cells: 60, most: 5 }, pull: { speed: 1.5, past: 3, last: 7 } },
    drive: [[0, -0.12], [40, 0], [60, 0.6], [90, 0.92], [120, 1], [150, 0.93], [180, 0.8]],
  },
  fishing: FISHING,
  sites: { fill: 180, keep: 199, stage: 360, gather: 70, warm: 1000, hearts: 8000 },
  chunks: { keep: 7, ahead: 4, rows: 32, lead: 4 },
  riding: { trot: 0.55, gallop: 1, tire: 24, skill: 0.08, keep: 6, reach: 2.8, xp: 0.4, eye: 0.72, feed: { heal: 14, wind: 60, trust: 0.45, calm: 6, last: 0.8 }, own: { up: 20, down: 6, fetch: 30, mine: 'That is my horse! Get down!', grudge: -0.7 } },
  hire: { base: 4, perLevel: 0.6, days: 3, regard: 0.4, most: 2, perCharisma: 3, unpaid: 2, sour: 0.15, reach: 12 },
  awake: 200,
  lod: { pace: [[32, 1], [64, 2], [120, 4], [200, 8]], rest: 8, paths: 2000 },
  crafts: { dock: { x: -60000, y: -60000, z: 64 }, spacing: 48, row: 32 },
  coop: { timeout: 20, loadGrace: 60, joinWait: 30, retries: 8, foresee: ['swing', 'charge', 'footstep', 'jump', 'land', 'glide', 'strike', 'hit'],
    hands: ['handled', 'equip', 'armour', 'pickup', 'notice', 'thrown', 'loose', 'lodge', 'chant', 'fizzle', 'spellCast', 'spellBeam', 'spellBurst', 'spellPrepared', 'runeLinked', 'bookRaised', 'bookShut', 'consumed', 'doorToggled', 'doorJammed', 'locked', 'unlocked', 'storeOpened', 'containerOpened'],
    behind: 3, share: 30 },
  day: { minutes: 16, sunrise: 0.25, nightFrom: 0.8, nightUntil: 0.23, morningUntil: 0.45, afternoonUntil: 0.7 },
  // Folk with no routine of their own: out and about by day, the tavern or home of an evening, in out of the rain.
  routine: { night: ['home'], morning: ['square', 'marketHall', 'edge'], afternoon: ['square', 'marketHall', 'tavern', 'cathedral', 'edge'], evening: ['tavern', 'square', 'cathedral', 'home'], rain: ['home', 'tavern', 'marketHall'] },
  factions: { player: 'party', folk: 'village', default: 'wild' },
  sheet: { stamina: 100, mana: 60, stats: { might: 5, grace: 5, will: 5 } },
  people: { spread: 0.2, hurt: 0.35, saved: 0.25, fed: 0.3, witness: 16, remember: 12 },
  rout: { hurt: 0.5, clear: 10, away: 300, shake: 45, sight: 130, rest: 120 },
  gather: { toolStrike: 3, toolWear: 0.15, without: 0.34, perLevel: 0.08, xp: 4, grade: 0.15 },
  carry: { base: 30, perMight: 4, perLabour: 3, xp: 0.06 },
  ice: { bears: 900, groans: 0.4, wears: 12, every: 6, low: 0.6, takes: 0.7, trust: 200 },
  footing: { firm: 0.25, grip: 1.9, mud: 0.6, wade: 0.45 },
  crouch: { height: 0.62 },
  sprint: { pace: 1.7, cost: 18, jog: 1.2 },
  rest: { ail: 0.25, rough: [{ type: 'sate', need: 'rest', amount: 0.09 }, { type: 'heal', amount: 3 }, { type: 'knit', share: 0.05 }, { type: 'restore', stat: 'stamina', amount: 30 }], near: 18, wake: 8, rested: 0.15, most: 12, speed: 240, budget: 22, ears: 0.5, roused: 45 },
  recent: { first: 3, perLevel: 1, most: 8 },
  ring: { step: 0.09, least: 0.24, most: 0.38, hit: 0.037, pen: 0.95, reach: 1.35, tap: 0.25 },
  // Full iron (about 14 kg) on a body of Might 4 (46 kg limit): about 15% slower, 30% in deep water, a quarter slower to get its wind back.
  wind: { status: 'winded', from: 0.15, until: 0.45 },
  burden: { pace: 0.5, swim: 2, rest: 0.8, swing: 0.4, most: 0.6 },
  conduct: { shock: { reach: 4, keep: 0.6, jumps: 3, look: 'lightning' } },
  pace: { aged: 0.72, swim: 0.5, guard: 0.5, over: 0.55, held: 0.25, athletics: 0.03, crouch: 0.45, channel: 0.6, draw: 0.8 },
  temper: TEMPER,
  senses: {
    voice: { calls: ['Over here!', 'Psst! This way!', 'Hey! You there!', 'Help! Somebody!', 'Look what I found!', 'Come and see this!', 'Who left this here?'], again: 3 },
    loud: { hit: 28, impact: 18, strike: 20, swing: 16, thunder: 40, spellBurst: 30, spellCast: 16, chant: 11, growl: 22, death: 24, trapSprung: 20, switched: 14, shatter: 22, ignited: 16, tileBroken: 16, propBroken: 18, footstep: 6, runeLinked: 7, bookRaised: 5, bookShut: 9, rung: 60, horn: 90, tune: 20, voiceThrown: 28, living: 9 },
    step: { pace: 4, worn: 0.025, most: 18, ground: { stone: 1.3, wood: 1.25, metal: 1.4, water: 1.3, soft: 0.6, sand: 0.7, snow: 0.5, ice: 1.1, glass: 1.3 }, crouch: 0.5 },
    crouch: 0.5,
    lightReach: 12,
    keep: 8,
    edge: 0.5,
    through: { soft: 0.12, sand: 0.15, snow: 0.3, stone: 0.2, metal: 0.3, wood: 0.4, ice: 0.3, glass: 0.5, flesh: 0.6, water: 0.5 },
    alarm: { within: 4, drawn: { hits: 7, fear: 0, say: 'sawDrawn' }, status: { bleeding: { fear: 0.3, say: 'sawBleeding' }, burning: { fear: 0.5, say: 'sawBurning' } } },
    trail: { faint: 0.15, sweep: 100 },
  },
  herds: { size: 128, per: 3, regrow: 3, ring: [45, 65], far: [82, 95], camp: 90 },
  crafting: { reach: 1.5, xp: 1.5, faster: 0.06, heatReach: 3, watch: 20, placeReach: 3.5, kitDistance: 3, stroke: 14, lay: 6, raise: { cells: 6, reach: 3 }, patch: { reach: 3, cells: { cloth: 330, wood: 75 }, loads: 12 }, grade: { perLevel: 3, inputs: 1, tool: 0.5, worn: { below: 0.25, grade: -0.25 }, kin: 0.25, kinMost: 2, battered: { below: 0.5, grade: -0.5 }, spread: 0.75 },
    paces: { rush: { name: 'Rush it', time: 0.6, grade: -0.75 }, care: { name: 'Take your time', time: 1.6, grade: 0.6 } },
    misfire: { base: 0.15, perStrength: 0.12, perLevel: 0.05, radius: 2.5, burst: 0.5 } },
  places: { every: 1200, log: 6, fresh: 4, calm: 0.25, forget: 0.03, purse: 12, till: { share: 0.25, range: [12, 60], keep: 0.35, shelf: 5 }, fortune: [0.5, 1.7], racks: { perWealth: 1.6, most: 1.3, change: 0.2 }, reach: 60, outside: 80, share: { of: 0.3, reach: 40 }, wealth: [0.3, 1.6], keepIn: 0.6, settle: { safety: 0.7, perDay: 0.6, each: 0.15 },
    goods: { eat: 0.3, larder: 3, food: 'bread', field: 0.02, start: 0.5, cap: 2, loose: 12, most: 10, unseen: 3, pang: 0.25, own: 2, fetch: 160, bite: 0.6, price: [0.75, 1.8] },
    quests: { fresh: 4, stale: 6, reach: 14, open: 3, every: 2, liked: 0.6, wealth: 0.8 } },
  family: {
    grown: 12, clings: 0.5, span: [45, 75], old: { role: 'elder', days: 12 }, size: [0.4, 0.88],
    take: 0.4, spark: 0.15, talk: 0.09, sour: 0.06, unseen: 0.2, court: 0.5,
    child: 0.3, carry: 2, fed: 0.3, space: 5, reach: 80,
    found: { wed: 0.35, children: 2, court: 0.4 },
    starve: { ease: 0.4, at: 0.95, harm: 0.35 },
  },
  // Good deeds seen by a place's folk: `times` of it in a day before it counts, not on a day of `unless`; who within `near` m claps for `secs`, and how much they warm to the doer.
  good: { quenched: { record: 'quenched', times: 6, unless: 'arson', near: 24, stance: 'clap', secs: 5, warms: 0.15 },
    fed: { record: 'fedUs', times: 6, unless: 'thieved', near: 20, stance: 'clap', secs: 4, warms: 0.12 },
    buried: { record: 'laidRest', times: 1, unless: 'murdered', near: 24, stance: 'mourn', secs: 8, warms: 0.2 },
    gave: { record: 'gaveUs', times: 2, unless: 'thieved', near: 12, stance: 'clap', secs: 2, warms: 0.05 },
    rebuilt: { record: 'rebuilt', times: 4, unless: 'vandal', near: 20, stance: 'clap', secs: 4, warms: 0.12 } },
  law: {
    answer: 30, melee: 14,
    see: 18, dark: 0.45, least: 10, hush: 600, again: 'fined', call: 70, wait: 25, shun: -0.5, carry: 3, every: 40,
    crimes: {
      killed: { on: 'kill', record: 'murdered', fine: 250, unseen: 'slain', journal: true },
      hurt: { on: 'hurt', record: 'beaten', fine: 20 },
      childKilled: { on: 'kill', record: 'childSlain', fine: 500, unseen: 'slain', journal: true, cherished: true },
      childHurt: { on: 'hurt', record: 'childBeaten', fine: 120, cherished: true },
      pilfered: { on: 'take', record: 'thieved', worth: 3, petty: true },
      smashed: { on: 'break', record: 'vandal', fine: 15, petty: true },
      burned: { on: 'burn', record: 'arson', fine: 80 },
      dugUp: { on: 'dig', record: 'graveRobbed', fine: 60 },
      freed: { on: 'free', record: 'freed', fine: 40 },
      trespass: { on: 'use', record: 'trespass', fine: 10, petty: true },
    },
    heard: { killed: 'heardKilled', childKilled: 'heardChild', pilfered: 'heardThieved', smashed: 'heardVandal', burned: 'heardArson' },
    deeds: { murdered: 'killed', childSlain: 'childKilled', thieved: 'pilfered', vandal: 'smashed', arson: 'burned' },
    watch: ['guard'],
    grounds: { known: 0.15, trusted: 0.4, leave: 25, wait: 30 },
  },
  firewood: { stack: 'woodstack', log: 'log', axe: 'gear:axe:iron:common', winter: 20, thrift: [0.7, 1.6], least: 4, fire: 4, hours: [7, 24], reach: 13, near: 16, fell: 34, warms: 0.04 },
  gifts: {
    most: 6, day: 0.4, treat: { hunger: 0.6, liked: 0.25 },
    rows: [
      { key: 'meal', eases: 0.35, does: 'use', stance: 'supper', secs: 9, warms: 0.2, good: true },
      { key: 'cure', heals: 0.75, does: 'use', stance: 'eat', secs: 3, warms: 0.25, good: true },
      { key: 'warm', warmth: 0.2, does: 'wear', stance: 'embrace', secs: 2, warms: 0.25, good: true },
      { key: 'toy', tag: 'toy', young: true, does: 'hold', stance: 'play', secs: 8, warms: 0.25 },
      { key: 'posy', tag: 'flower', does: 'hold', stance: 'blush', secs: 5, warms: 0.1 },
      { key: 'alms', coin: 5, short: 0.55, does: 'keep', stance: 'offer', secs: 1.5, warms: 0.12, good: true },
      { key: 'larder', eases: 0, does: 'keep', stance: 'offer', secs: 1.5, warms: 0.04 },
    ],
  },
  graves: { flowers: 'posy', most: 40, old: 4, near: 16, warms: 0.12, fresh: 4, every: 5, pick: 45 },
  camp: { reach: 9, near: 25, wake: 22, turn: 2, nods: 0.85, rain: 4, seen: 15, draw: 0.35, hunt: 150 },
  captives: { rope: 'rope', lead: 2.4, leash: 12, slip: 6, asleep: 0.01, call: 90, leave: 12, days: 1, pay: 25, free: 2.5 },
  after: {
    every: 20, answer: 40, apt: 25,
    douse: { near: 2.4, reach: 2, crew: 3, soak: 1, draw: 18, fill: 0.9, fling: 0.5 },
    rescue: { hear: 45, least: -0.2, every: 20, lasts: 500, lift: 60, hp: 0.35, found: 0.4, thanks: 15, warms: 0.3, days: 2, cools: 0.35 },
    rites: { mourners: 6, mourn: 45, guests: 8, wed: 24, warms: 0.08 },
    look: { near: 2, ticks: 60 },
    // The alarm bell in a raid, and the few strokes at daybreak: how many, how many ticks apart; the watch within `call` m of it turns out.
    ring: { strokes: 14, hour: 3, every: 24, call: 160 },
    bury: { dig: 200, grave: 'grave', out: 5, row: 6, gap: 1.8, most: 8, on: ['grass', 'tallGrass', 'cutGrass', 'brush', 'goldGrass', 'cutGold', 'snow', 'sand', 'mud', 'sedge', 'peat', 'ash', 'caveFloor'] },
    loose: 7, missing: 8, litter: 6, mend: { per: 2, work: 100, most: 120, cost: { wood: 'plank', ironWood: 'plank', grass: 'plank', stone: 'roughStone', clay: 'brick', earth: 'grain' } },
  },
  tunes: { phrase: 40, reach: 9, gives: 'heartened', each: 120, most: 6000, company: 0.01, coin: 0.02, charm: 0.1, keep: 10, crowd: 6, xp: 0.05, round: 5, song: 15, warms: 0.08, sung: 'sung' },
  groups: {
    every: 20,
    spare: 0.5, arms: 2,
    // Ground bands fold by rules.awake (200): past it their people would stand frozen. How many are about is the `bodies` budget, nearest first.
    ways: { sky: { show: 300, fold: 420, most: 10, call: 260, talk: 3000, board: 0 }, ground: { show: 170, fold: 200, most: 12, call: 60, talk: 1500, board: 25 }, sea: { show: 300, fold: 420, most: 8, call: 170, talk: 3000, board: 25 } },
    bodies: 90,
    raid: { reach: 900, near: 350 },
    show: { every: 40, reach: 45, ring: [2.2, 6.6], safe: 0.4, parts: ['afternoon', 'evening'] },
    ship: { pace: 0.8, near: 30, recall: 90, clouds: [330, 470] },
    adrift: { most: 6, days: 4, show: 220, planks: 5, rags: 0.4, flood: [0.35, 0.6], kept: 0.6, left: 0.15, signs: { sea: ['rope'], seaSerpent: ['serpentTooth'], foes: ['arrow', 'arrow', 'torchStub'] }, keepsIn: 0.45, peril: 5 },
    // Visitors come to trade: sellers within `reach` of where they come in; one offer or ask each `every` ticks, standing within `near`.
    deal: { reach: 160, near: 2.2, every: 60 },
    fares: { wait: 400, step: 10, hold: 2, ease: 0.01 },
    stuck: { gain: 4, looks: 30, back: 2 },
  },
  // Travellers' hunger, tiredness and cold, while the world's Traveller needs switch is on: one look a second.
  travel: {
    every: 20,
    stages: {
      hunger: [{ at: 0.6, status: 'hungry' }, { at: 0.9, status: 'starving' }],
      rest: [{ at: 0.65, status: 'tired' }, { at: 0.92, status: 'exhausted' }],
      cold: [{ at: 0.35, status: 'shivering' }, { at: 0.7, status: 'freezing' }],
    },
    chill: { need: 'cold', rise: 0.8, fall: 2, hardy: 0.65, bitter: 0.2, work: 0.4 },
    full: 0.1,
  },
  life: { every: 100, plan: 800, send: 2, out: 64, pace: 1.3, scene: 25, heal: 0.08, fade: 0.97, faint: 0.05, lives: 6, keep: 40, area: 256, band: { bond: 0.5, share: 0.5, gap: 1.6 } },
};
