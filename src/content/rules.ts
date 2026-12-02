import type { RulesDef } from '../types';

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
    { from: 'rain', min: 0.3, every: 20, effects: [{ type: 'soak', amount: 0.4 }], scaled: true },
    { from: 'wet', min: 200, every: 20, effects: [{ type: 'soak', amount: 0.3 }] },
  ],
  temperature: { perHeat: 150, perChill: 60, jitter: 15, meltPerDegree: 4, dryPerDegree: 1.5, burns: 80, freezes: -30, thaws: -5, relax: 1, every: 15, limit: 400 },
  frost: { wetNeeded: 60, fade: 12 },
  combat: {
    parry: { status: 'staggered', ticks: 26, shove: 4 },
    block: { status: 'staggered', ticks: 3, damage: 0.25, stamina: 10 },
    heavyHit: { damage: 8, status: 'staggered', ticks: 6 },
    // A near fully charged blow on a limb with little left nearly always takes it off; edges sever best. Limb blows pass
    // `core` of their harm to the body; losing a limb costs `shock` of full health (so limbs usually go before the body).
    sever: { chance: 1, curve: 0.55, core: 0.2, shock: 0.12, kinds: { cut: 1, blunt: 0.5, pierce: 0.4 } },
    // Armour takes the sting out of blows: a cuirass (3.5) soaks about a fifth of a blow on top of its flat points.
    armour: { flat: 1, share: 0.06, most: 0.6 },
    // Four ways to swing (all lengths in 20 Hz ticks). The mouse picks one as you let go: sweep it
    // left or right, pull it down for a chop, or hold it still for a thrust.
    swings: {
      left: {
        windup: 7, recover: 12, arc: 1.25, reach: 1, damage: 0.9, stamina: 11, targets: 4,
        knock: { along: 0.35, side: 1.0, lift: 0 }, stun: 0, pierce: 0, breaking: 0.9,
        else: ['right', 'overhead', 'thrust'],
        help: 'sweep left: wide, hits several foes and throws them to the left',
      },
      right: {
        windup: 7, recover: 12, arc: 1.25, reach: 1, damage: 0.9, stamina: 11, targets: 4,
        knock: { along: 0.35, side: 1.0, lift: 0 }, stun: 0, pierce: 0, breaking: 0.9,
        else: ['left', 'overhead', 'thrust'],
        help: 'sweep right: wide, hits several foes and throws them to the right',
      },
      thrust: {
        windup: 5, recover: 11, arc: 0.4, reach: 1.2, damage: 1.2, stamina: 9, targets: 1,
        knock: { along: 1.3, side: 0, lift: 0 }, stun: 1, pierce: 0.5, breaking: 0.6,
        else: ['overhead', 'left', 'right'],
        help: 'thrust (hold the mouse still): long reach, slips past armour, drives foes straight back',
      },
      overhead: {
        windup: 10, recover: 15, arc: 0.55, reach: 0.95, damage: 1.45, stamina: 15, targets: 2,
        knock: { along: 0.25, side: 0, lift: 0 }, stun: 4, pierce: 0.15, breaking: 1.6,
        else: ['thrust', 'left', 'right'],
        help: 'chop (pull the mouse down): slow and heavy, staggers foes and smashes doors',
      },
    },
    // Hold the button to wind up: it costs stamina every moment, hits harder and shoves further.
    charge: { tap: 4, full: 18, stamina: 1.5, begin: 8, damage: 2.1, push: 1.6, reach: 1.1, regen: 0, slow: 0.55, snap: 2, guardBreak: 14 },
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
      { id: 'skyHorn', count: 1 },
      { id: 'coin', count: 12 },
    ],
    wield: 'gear:sword:iron:common',
    // Plain clothes to begin with; anything better is found, bought or taken.
    worn: ['gear:tunic:wool:common', 'gear:leggings:wool:common', 'glider'],
    prepared: ['ember'],
  },
  quickUse: ['healingDraught', '@throwable', 'torch', 'gear:sword:iron:common'],
  // Every item can be held, swung, thrown and broken. Flasks and pots break at the first blow.
  items: {
    durability: { currency: 400, potion: 1, throwable: 1, food: 3, weapon: 100, armour: 60, material: 8, key: 60, tool: 30, rune: 200 },
    material: { currency: 'metal', potion: 'glass', throwable: 'clay', food: 'flesh', weapon: 'metal', armour: 'cloth', material: 'fur', key: 'metal', tool: 'wood', rune: 'stone' },
    improvised: { damage: 2, perKg: 2.2, kind: 'blunt', reach: 1.6, speed: 0.85, slowPerKg: 0.08, push: 0.6, pushPerKg: 0.25 },
    dropPitch: -0.55,
    impactSpeed: 4,
  },
  skills: {
    blade: { maxHp: 4 },
    evocation: { maxMana: 6 },
    athletics: { maxStamina: 6 },
    speech: {},
  },
  pickReach: 4.5,
  gravity: 22,
  sites: { fill: 180, keep: 280, stage: 360 },
  chunks: { ahead: 4, rows: 32, lead: 4 },
  hireFee: 50,
  awake: 200,
  lod: { pace: [[32, 1], [64, 2], [120, 4], [200, 8]], rest: 8, paths: 2000 },
  crafts: { dock: { x: -60000, y: -60000, z: 64 }, spacing: 48 },
  coop: { timeout: 20, loadGrace: 60, joinWait: 30, retries: 3 },
  day: { minutes: 16, sunrise: 0.25, nightFrom: 0.8, nightUntil: 0.23, morningUntil: 0.45, afternoonUntil: 0.7 },
  // Folk with no routine of their own: out and about by day, the tavern or home of an evening, in out of the rain.
  routine: { night: ['home'], morning: ['square', 'marketHall', 'edge'], afternoon: ['square', 'marketHall', 'tavern', 'cathedral', 'edge'], evening: ['tavern', 'square', 'cathedral', 'home'], rain: ['home', 'tavern', 'marketHall'] },
  factions: { player: 'party', folk: 'village', default: 'wild' },
};
