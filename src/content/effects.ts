import type { BurstDef, EventPuffDef } from '../types';

/**
 * Bursts of motes for things that happen in the world (not spells: those have their own look in
 * content/spellcraft.ts). Colours are 0xRRGGBB; `colourTo` makes each mote a random mix between
 * the two. Counts and speeds are the base: harder blows scale them up in the drawing code.
 * Continuous ones (fire, torches, rain) are read every frame.
 */
export const EFFECTS: Record<string, BurstDef> = {
  // Blows
  parry: { kind: 'spark', count: 14, speed: 5, colour: 0xffe68c, glow: true, life: 0.35, size: 0.06 },
  block: { kind: 'spark', count: 7, speed: 3, colour: 0xffc878, glow: true, life: 0.3, size: 0.06 },
  blood: { kind: 'blood', count: 8, speed: 2.5, colour: 0x9a1616, colourTo: 0x5c0c0c, life: 0.6, size: 0.08 },
  hitDust: { kind: 'dust', count: 8, speed: 2, colour: 0x967850, colourTo: 0xb8a482, life: 0.6, size: 0.1 },
  strikeSpark: { kind: 'spark', count: 8, speed: 3.5, colour: 0xffdc8c, glow: true, life: 0.35, size: 0.05 },
  strikeDust: { kind: 'dust', count: 5, speed: 2, colour: 0x96948c, colourTo: 0xbab8b0, life: 0.5, size: 0.07 },
  recoil: { kind: 'spark', count: 6, speed: 4.5, colour: 0xfff5c8, glow: true, life: 0.25, size: 0.05 },
  keepsake: { kind: 'spark', count: 6, speed: 0.35, colour: 0xffe2a0, colourTo: 0xd88a6a, glow: true, life: 1.4, size: 0.035 },
  chargeGleam: { kind: 'spark', count: 5, speed: 1.2, colour: 0xfff0be, glow: true, life: 0.3, size: 0.04 },
  // Things breaking and falling
  impact: { kind: 'dust', count: 4, speed: 2, colour: 0x8c785a, colourTo: 0xab9878, life: 0.6, size: 0.1 },
  death: { kind: 'dust', count: 16, speed: 2, colour: 0x786450, colourTo: 0x9c8c74, life: 1, size: 0.12 },
  splash: { kind: 'water', count: 10, speed: 3, colour: 0xaac8f0, colourTo: 0xf4faff, life: 0.9, size: 0.07 },
  // Drinking and eating: keyed by the item's category, tinted toward the item's own colour
  potion: { kind: 'magic', count: 16, speed: 0.6, colour: 0xf0f8ff, glow: true, life: 1.1, size: 0.07 },
  food: { kind: 'crumb', count: 7, speed: 1.2, colour: 0xd8c8a0, life: 0.7, size: 0.05 },
  // Fire, frost and water on tiles
  ignite: { kind: 'flame', count: 4, speed: 1.5, colour: 0xffa03c, glow: true, life: 0.5, size: 0.2 },
  douse: { kind: 'smoke', count: 6, speed: 0.8, colour: 0xc8c8c8, life: 2, size: 0.4 },
  frostCreep: { kind: 'frost', count: 3, speed: 1.2, colour: 0xe4f6ff, glow: true, life: 0.9, size: 0.13 },
  trapFire: { kind: 'flame', count: 70, speed: 5, colour: 0xff7828, colourTo: 0xffc828, glow: true, life: 0.7, size: 0.3 },
  webThreads: { kind: 'mote', count: 5, speed: 0.5, colour: 0xdfe6ee, colourTo: 0xa8b2be, life: 1.1, size: 0.035 },
  // Life about its business: caps cropped, flesh torn, a shell slammed shut, silk drawn out, a shut one bowling into somebody
  'living.crop': { kind: 'crumb', count: 9, speed: 1.1, colour: 0xd8cbb0, colourTo: 0xa8784a, life: 0.9, size: 0.05 },
  'living.gnaw': { kind: 'crumb', count: 9, speed: 1.4, colour: 0xa03028, colourTo: 0x601818, life: 0.8, size: 0.05 },
  'living.shut': { kind: 'dust', count: 12, speed: 1.6, colour: 0x8c8478, colourTo: 0xb4aca0, life: 0.8, size: 0.09 },
  'living.spin': { kind: 'mote', count: 12, speed: 0.7, colour: 0xf0f4fa, colourTo: 0xb8c2ce, life: 1.4, size: 0.04 },
  'living.rolled': { kind: 'dust', count: 16, speed: 2.6, colour: 0x8c8478, colourTo: 0xb4aca0, life: 0.9, size: 0.11 },
  'living.stack': { kind: 'dust', count: 7, speed: 0.7, colour: 0xb8b2a6, colourTo: 0xe8e4d8, life: 0.8, size: 0.05 },
  'living.topple': { kind: 'dust', count: 14, speed: 1.8, colour: 0x8c8478, colourTo: 0xb4aca0, life: 0.9, size: 0.08 },
  'living.knock': { kind: 'dust', count: 6, speed: 0.8, colour: 0xb8b2a6, colourTo: 0x8c8478, life: 0.7, size: 0.05 },
  // Small things happening: a door or lid stirring old dust, a fire dying to ash, ice letting go, a spell failing in the hand
  doorDust: { kind: 'dust', count: 7, speed: 0.6, colour: 0x8c7c64, colourTo: 0xb4a68c, life: 1.1, size: 0.05 },
  // Happenings that were only heard before
  mendGlow: { kind: 'magic', count: 9, speed: 0.35, colour: 0xffe2a0, colourTo: 0xc8f0a8, glow: true, life: 1.2, size: 0.05 },
  regrowGlow: { kind: 'magic', count: 26, speed: 0.8, colour: 0xa8f0b0, colourTo: 0xf4ffe0, glow: true, life: 1.5, size: 0.06 },
  skillRise: { kind: 'magic', count: 20, speed: 0.7, colour: 0xffdc78, colourTo: 0xfff8dc, glow: true, life: 1.4, size: 0.05 },
  runeRise: { kind: 'magic', count: 24, speed: 0.8, colour: 0x78c8ff, colourTo: 0xd8a8ff, glow: true, life: 1.6, size: 0.05 },
  pageSnap: { kind: 'dust', count: 9, speed: 1.6, colour: 0xd8c49a, colourTo: 0xb8a482, life: 0.5, size: 0.05 },
  mapGrit: { kind: 'dust', count: 6, speed: 0.5, colour: 0x9a8c74, colourTo: 0x6e7a58, life: 0.55, size: 0.03 },
  mapSpark: { kind: 'magic', count: 6, speed: 0.6, colour: 0x78c8ff, colourTo: 0xd8a8ff, glow: true, life: 0.7, size: 0.02 },
  tuneMote: { kind: 'magic', count: 5, speed: 0.4, colour: 0xffd890, colourTo: 0xb8d8ff, glow: true, life: 1.8, size: 0.065 },
  coinGlint: { kind: 'spark', count: 4, speed: 0.9, colour: 0xf4f0e0, colourTo: 0xffe08c, glow: true, life: 0.25, size: 0.03 },
  voiceRing: { kind: 'magic', count: 14, speed: 1.6, colour: 0xfff0d0, colourTo: 0xc08a58, glow: true, life: 0.8, size: 0.05 },
  hushFall: { kind: 'dust', count: 1, speed: 0, colour: 0xb8b0dc, colourTo: 0x6a6488, life: 1.1, size: 0.05 },
  bellShiver: { kind: 'dust', count: 6, speed: 0.5, colour: 0xb09058, colourTo: 0x8a8272, life: 1.1, size: 0.04 },
  leverGrit: { kind: 'dust', count: 6, speed: 0.6, colour: 0x8a8478, colourTo: 0x6a5a48, life: 0.9, size: 0.045 },
  lodgeChip: { kind: 'crumb', count: 6, speed: 1.8, colour: 0x9a8468, colourTo: 0x6e5c46, life: 0.7, size: 0.035 },
  stringFluff: { kind: 'dust', count: 3, speed: 0.7, colour: 0xd8d0bc, life: 0.35, size: 0.025 },
  clothShred: { kind: 'leaf', count: 14, speed: 1.8, colour: 0xd8ccb0, colourTo: 0x9a8a6c, life: 3, size: 0.09 },
  floatDrip: { kind: 'water', count: 7, speed: 1.3, colour: 0xb4d4f4, colourTo: 0xf4faff, life: 0.5, size: 0.04 },
  stoke: { kind: 'spark', count: 12, speed: 1.4, colour: 0xff9a46, colourTo: 0xffdc8c, glow: true, life: 0.8, size: 0.04 },
  sceneGust: { kind: 'dust', count: 22, speed: 1.9, colour: 0x8a7c66, colourTo: 0xb8ab94, life: 1.1, size: 0.09 },
  hotBreath: { kind: 'smoke', count: 5, speed: 0.5, colour: 0xc8c4bc, life: 0.8, size: 0.09 },
  sweetSweat: { kind: 'magic', count: 1, speed: 0, colour: 0x9ad860, colourTo: 0x4a7a28, life: 1, size: 0.06 },
  dizzy: { kind: 'spark', count: 1, speed: 0, colour: 0xfff0b0, glow: true, life: 0.45, size: 0.04 },
  haste: { kind: 'magic', count: 1, speed: 0, colour: 0xe0dcff, colourTo: 0xffffff, glow: true, life: 0.5, size: 0.04 },
  flush: { kind: 'magic', count: 1, speed: 0, colour: 0xff8070, colourTo: 0xffc8a0, glow: true, life: 1, size: 0.045 },
  cheer: { kind: 'magic', count: 1, speed: 0, colour: 0xffd890, colourTo: 0xffb878, glow: true, life: 1.3, size: 0.04 },
  warmth: { kind: 'smoke', count: 1, speed: 0, colour: 0xf0d8c0, life: 1.1, size: 0.05 },
  // What moving gates and hidden slabs shed: rust off the bars, grit off stone on stone, and the dust of it coming to rest
  rustFall: { kind: 'crumb', count: 5, speed: 0.4, colour: 0x9a5a34, colourTo: 0x4a4644, life: 1, size: 0.06 },
  slabGrit: { kind: 'dust', count: 4, speed: 0.5, colour: 0x7c766c, colourTo: 0xa8a296, life: 1.4, size: 0.06 },
  gateThud: { kind: 'dust', count: 12, speed: 1.1, colour: 0x847c70, colourTo: 0xb4aca0, life: 1.2, size: 0.07 },
  lidDust: { kind: 'dust', count: 9, speed: 0.7, colour: 0x9a8a70, colourTo: 0xc8b898, life: 1.3, size: 0.05 },
  lockGlint: { kind: 'spark', count: 5, speed: 0.7, colour: 0xfff0c8, glow: true, life: 0.3, size: 0.04 },
  ashWisp: { kind: 'smoke', count: 3, speed: 0.35, colour: 0x6e6a66, colourTo: 0x8e8a86, life: 3, size: 0.35 },
  breath: { kind: 'smoke', count: 5, speed: 0.12, colour: 0xe4eaf0, life: 1.1, size: 0.05 },
  ashFleck: { kind: 'crumb', count: 6, speed: 0.8, colour: 0x4e4a48, colourTo: 0x8a8682, life: 0.8, size: 0.04 },
  lastEmbers: { kind: 'spark', count: 5, speed: 1.1, colour: 0xff9a46, colourTo: 0xffc878, glow: true, life: 0.9, size: 0.04 },
  thawDrip: { kind: 'water', count: 3, speed: 0.3, colour: 0xb4d4f4, colourTo: 0xe8f4ff, life: 0.6, size: 0.06 },
  fizzleSmoke: { kind: 'smoke', count: 5, speed: 0.6, colour: 0x8a8494, colourTo: 0xb4aec0, life: 1.2, size: 0.14 },
  // Continuous: one mote each time
  tileFlame: { kind: 'flame', count: 1, speed: 0, colour: 0xff7828, colourTo: 0xffd228, glow: true, life: 0.7, size: 0.18 },
  tileSmoke: { kind: 'smoke', count: 1, speed: 0, colour: 0x464240, life: 4, size: 0.5 },
  propWake: { kind: 'magic', count: 1, speed: 0, colour: 0x5fdccd, colourTo: 0xd2fff6, glow: true, life: 3.5, size: 0.4 },
  // Making: a puff of what is worked at each stroke (tinted to its stuff's debris), a glint as the thing is done (tinted toward what was made)
  // Hands at brief deeds (content/posturesDeeds.ts): earth off a spade, seed from a fist, dust under a stamp; and a bucketful in the air
  stoked: { kind: 'spark', count: 22, speed: 1.6, colour: 0xffc060, colourTo: 0xc04010, glow: true, life: 1.1, size: 0.04 },
  fireOut: { kind: 'smoke', count: 7, speed: 0.4, colour: 0x8a8680, colourTo: 0x4a4844, life: 2.4, size: 0.16 },
  clods: { kind: 'crumb', count: 9, speed: 2.2, colour: 0x5a4430, colourTo: 0x8a6c4a, life: 0.9, size: 0.07 },
  seeds: { kind: 'crumb', count: 12, speed: 1.8, colour: 0xc8a860, colourTo: 0xe8d090, life: 0.8, size: 0.03 },
  stampDust: { kind: 'dust', count: 4, speed: 0.5, colour: 0x9a8a70, colourTo: 0xb8a888, life: 0.6, size: 0.05 },
  flung: { kind: 'water', count: 26, speed: 3.6, colour: 0x9cc0ea, colourTo: 0xf0f8ff, life: 0.8, size: 0.08 },
  workDust: { kind: 'dust', count: 3, speed: 0.9, colour: 0x9a8a70, life: 0.45, size: 0.05 },
  heartMotes: { kind: 'magic', count: 30, speed: 0.9, colour: 0xffffff, glow: true, life: 1.6, size: 0.05 },
  heartActs: { kind: 'magic', count: 26, speed: 2.4, colour: 0xffffff, glow: true, life: 0.8, size: 0.08 },
  crafted: { kind: 'magic', count: 14, speed: 0.8, colour: 0xffe6a8, colourTo: 0xfff8e8, glow: true, life: 0.9, size: 0.05 },
  kitGhost: { kind: 'magic', count: 1, speed: 0, colour: 0xc8dcff, colourTo: 0xf0f6ff, glow: true, life: 0.4, size: 0.12 },
  // A held building piece's ghost, laid again many times a second so it follows the view: pale where it can go, red where it cannot
  pieceGhost: { kind: 'magic', count: 1, speed: 0, colour: 0xc8dcff, colourTo: 0xf0f6ff, glow: true, life: 0.14, size: 0.09 },
  pieceGhostBad: { kind: 'magic', count: 1, speed: 0, colour: 0xff7a64, colourTo: 0xffb4a0, glow: true, life: 0.14, size: 0.09 },
  glideTrail: { kind: 'magic', count: 1, speed: 0, colour: 0x3cf0ff, colourTo: 0xc8ffff, glow: true, life: 1.6, size: 0.24 },
  torchFlame: { kind: 'flame', count: 1, speed: 0, colour: 0xff9632, colourTo: 0xffdc32, glow: true, life: 0.35, size: 0.14 },
  petals: { kind: 'leaf', count: 5, speed: 0.5, colour: 0xd87a9a, colourTo: 0xf0d0dc, life: 1.4, size: 0.05 },
  eyeShine: { kind: 'spark', count: 1, speed: 0, colour: 0xc8f07a, glow: true, life: 0.09, size: 0.045 },
  burningBody: { kind: 'flame', count: 1, speed: 0, colour: 0xff8c28, glow: true, life: 0.5, size: 0.22 },
  wetDrip: { kind: 'water', count: 1, speed: 0, colour: 0x9ec4ee, life: 0.45, size: 0.05 },
  frozenGlint: { kind: 'frost', count: 1, speed: 0, colour: 0xf0faff, glow: true, life: 0.5, size: 0.09 },
  chilledBody: { kind: 'frost', count: 1, speed: 0, colour: 0xd2f0ff, glow: true, life: 0.6, size: 0.06 },
  ember: { kind: 'spark', count: 1, speed: 0, colour: 0xffbe5a, glow: true, life: 0.15, size: 0.07 },
  rinse: { kind: 'water', count: 5, speed: 0.7, colour: 0x8a1a16, colourTo: 0xb87a78, life: 0.7, size: 0.05 },
  rinsed: { kind: 'water', count: 9, speed: 1, colour: 0xbcd8f2, colourTo: 0xf0f8ff, life: 0.7, size: 0.05 },
  rainSplash: { kind: 'water', count: 1, speed: 0, colour: 0xbed2f0, life: 0.18, size: 0.05 },
};

/** Which of the bursts above a happening gives off, and where (render/vfx/eventPuffs.ts plays them). */
/** Only within this many metres of the eye. */
export const PUFF_RANGE = 40;

export const EVENT_PUFFS: readonly EventPuffDef[] = [
  { on: 'doorToggled', burst: 'doorDust', tile: true, z: 0.05, spread: 0.8 },
  { on: 'doorToggled', burst: 'doorDust', tile: true, z: 1.9, spread: 0.8, count: 0.5, speed: 0.4 },
  { on: 'doorJammed', burst: 'doorDust', tile: true, z: 1, spread: 0.8, tall: 1.4, count: 0.6 },
  { on: 'rinsed', burst: 'rinse', z: 0.7, hand: 0.25, spread: 0.4, tall: 0.5, where: { clean: false } },
  { on: 'rinsed', burst: 'rinsed', z: 0.8, hand: 0.25, spread: 0.4, tall: 0.6, where: { clean: true } },
  { on: 'poured', burst: 'flung', z: 0 },
  // A hand takes hold: what lay there leaves its dust, a door shaken sheds some.
  { on: 'handled', burst: 'lidDust', where: { how: 'take' }, z: -0.04, spread: 0.15, count: 0.35, speed: 0.6 },
  { on: 'handled', burst: 'doorDust', where: { how: 'heft' }, z: -0.3, spread: 0.6, count: 0.8 },
  { on: 'handled', burst: 'doorDust', where: { how: 'rattle' }, z: 0.3, spread: 0.5, tall: 0.6, count: 0.5 },
  { on: 'handled', burst: 'lidDust', where: { how: 'pull' }, z: 0, spread: 0.12, count: 0.4 },
  { on: 'containerOpened', burst: 'lidDust', z: 0.6, spread: 0.5 },
  { on: 'unlocked', burst: 'lockGlint', z: 0.9 },
  { on: 'burntOut', burst: 'ashWisp', tile: true, z: 0.2, spread: 0.6 },
  { on: 'burntOut', burst: 'ashFleck', tile: true, z: 0.1, spread: 0.8 },
  { on: 'burntOut', burst: 'lastEmbers', tile: true, z: 0.15, spread: 0.6 },
  { on: 'strain', burst: 'frostCreep', tile: true, z: 0.1, spread: 0.9 },
  { on: 'thawed', burst: 'thawDrip', tile: true, z: 0.15, spread: 0.8 },
  // A wonder's heart, in its own light: motes rising round you as you come into its reach or leave it, and a brighter burst where its gift does its work.
  { on: 'heart', burst: 'heartMotes', acts: ['enter'], z: -0.8, spread: 3, tall: 1.6, lit: true },
  { on: 'heart', burst: 'heartMotes', acts: ['leave'], z: -0.8, spread: 3, tall: 1.6, count: 0.5, speed: 0.4, lit: true },
  { on: 'heart', burst: 'heartActs', acts: ['act'], z: 0, spread: 0.9, tall: 0.6, lit: true },
  // Hands, health and craft
  { on: 'spellPrepared', burst: 'runeRise', z: 1.1, hand: 0.45, count: 0.4, speed: 0.6 },
  { on: 'bookRaised', burst: 'runeRise', z: 1, hand: 0.5, count: 0.7, speed: 1.4 },
  { on: 'bookShut', burst: 'pageSnap', z: 1, hand: 0.5 },
  { on: 'runeLinked', burst: 'runeRise', z: -1.25, spread: 4.4, count: 0.8, speed: 0.7 },
  { on: 'healed', burst: 'mendGlow', z: 0.3, spread: 0.7, tall: 1.2 },
  { on: 'regrown', burst: 'regrowGlow', z: 0.2, spread: 0.6, tall: 1.4 },
  { on: 'skillUp', burst: 'skillRise', z: 0.1, spread: 1.4, tall: 0.8 },
  { on: 'runeLearned', burst: 'runeRise', z: 0.1, spread: 1.4, tall: 1.2 },
  { on: 'tune', burst: 'tuneMote', z: 1.15, hand: 0.35 },
  { on: 'laid', burst: 'petals', z: 0.25 },
  { on: 'dealt', burst: 'coinGlint', z: 1, where: { coin: true } },
  { on: 'filched', burst: 'coinGlint', z: 0.9 },
  // Somebody plants their feet to speak: the dust goes out from round them.
  { on: 'scene', burst: 'sceneGust', z: 0.08, spread: 0.7, tall: 0.1 },
  { on: 'growl', burst: 'hotBreath', z: 0.7, hand: 0.6 },
  // Things worked
  { on: 'tied', burst: 'clothShred', z: 0.9, count: 0.3, spread: 0.3 },
  { on: 'drum', burst: 'bellShiver', z: 1.2, count: 0.5, spread: 0.4 },
  { on: 'voiceThrown', burst: 'voiceRing', z: 0, spread: 0.3 },
  { on: 'rung', burst: 'bellShiver', z: 1.7, spread: 0.5 },
  { on: 'switched', burst: 'leverGrit', z: 0.1, spread: 0.5 },
  { on: 'latch', burst: 'lockGlint', z: 0.3 },
  { on: 'locked', burst: 'doorDust', z: 1, spread: 0.6, tall: 0.6, count: 0.5 },
  { on: 'station', burst: 'stoke', z: 0.7, hand: 0.6, acts: ['feed'] },
  { on: 'station', burst: 'workDust', z: 0.8, hand: 0.6, acts: ['mend', 'take'] },
  { on: 'rip', burst: 'clothShred', z: 0 , spread: 1 },
  // Bows and lines
  { on: 'loose', burst: 'stringFluff', z: 1.35, hand: 0.45 },
  { on: 'lodge', burst: 'lodgeChip', z: 0, where: { soft: false } },
  { on: 'line', burst: 'floatDrip', z: 0.02, where: { what: 'bite' }, spread: 0.2 },
  { on: 'line', burst: 'floatDrip', z: 0.02, where: { what: 'strike' }, count: 1.8, speed: 1.5, spread: 0.2 },
  { on: 'line', burst: 'floatDrip', z: 0.05, where: { what: 'land' }, count: 2.4, speed: 1.3, spread: 0.3 },
  { on: 'fizzle', burst: 'fizzleSmoke', z: 1.2, hand: 0.6 },
];
