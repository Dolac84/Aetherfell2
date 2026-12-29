import { YEAR } from './year';
import { seasonName } from './yearClock';
import type { CheatArg, CheatDef, CheatZap, HandlingTune, SwingDir } from '../types';
import { SWING_DIRS } from '../types/input';
import { REALMS } from './realms';
import { GROUPS } from './groups';

/** Held-item handling numbers the cheats can set: name, help, and the slider's top and step. */
const ANGLE_TUNES = [
  { key: 'windup', name: 'wind-up', help: 'Time to wind up (bigger = slower).', max: 3, step: 0.05 },
  { key: 'swing', name: 'swing time', help: 'Time from letting go to the hit, and the recovery (bigger = slower).', max: 3, step: 0.05 },
  { key: 'damage', name: 'damage', help: 'Damage share of this angle (at most 1).', max: 1, step: 0.05 },
  { key: 'knock', name: 'knockback', help: 'How hard it shoves.', max: 5, step: 0.1 },
  { key: 'stamina', name: 'stamina', help: 'Stamina this swing costs.', max: 4, step: 0.1 },
] as const;
const WHOLE_TUNES = [
  { key: 'charge', name: 'Charge time', help: 'Time to wind up to a full charge (bigger = slower).', max: 3, step: 0.05 },
  { key: 'chargeDamage', name: 'Full-charge damage', help: 'Damage of a fully charged blow (1 = no gain).', max: 5, step: 0.1 },
  { key: 'stamina', name: 'Stamina', help: 'Stamina for every swing and for holding a charge.', max: 4, step: 0.1 },
  { key: 'hitstop', name: 'Hitstop', help: 'How long a hit freezes both bodies.', max: 5, step: 0.1 },
  { key: 'hitstun', name: 'Hitstun', help: 'How long the one hit flinches.', max: 5, step: 0.1 },
  { key: 'thrown', name: 'Thrown damage', help: 'Damage when thrown.', max: 5, step: 0.1 },
] as const;
const ANGLE_NAMES: Record<SwingDir, string> = { right: 'Sweep right', downRight: 'Slash down right', overhead: 'Overhead chop', downLeft: 'Slash down left', left: 'Sweep left', upLeft: 'Rising cut left', thrust: 'Thrust', upRight: 'Rising cut right' };
const HELD_NOTE = ' Slider starts at the held item\'s value; changes every item of that kind until you reload.';
const tuneRow = (id: string, group: string, name: string, help: string, max: number, step: number, tune: HandlingTune): CheatDef => {
  const arg: CheatArg = { kind: 'number', min: 0, max, step, value: 1, unit: '×' };
  return { id, group, name, help: help + HELD_NOTE, arg, action: { type: 'tuneHeld', tune } };
};
const HELD_CHEATS: CheatDef[] = [
  ...WHOLE_TUNES.map((t) => tuneRow(`held.${t.key}`, 'Held item', t.name, t.help, t.max, t.step, { key: t.key })),
  ...SWING_DIRS.flatMap((d) => ANGLE_TUNES.map((t) => tuneRow(`held.${d}.${t.key}`, `Held item: ${ANGLE_NAMES[d].toLowerCase()}`, `${ANGLE_NAMES[d]} ${t.name}`, t.help, t.max, t.step, { angle: d, key: t.key }))),
];

/** What "Zap what you look at" can do: plain effects, so a creature, a tile and a cell of the 3D layer all react their own way. */
const ZAPS: readonly CheatZap[] = [
  { value: 'ignite', label: 'Set on fire', effects: [{ type: 'heat', amount: 4 }] },
  { value: 'freeze', label: 'Freeze', effects: [{ type: 'chill', amount: 4 }] },
  { value: 'soak', label: 'Soak', effects: [{ type: 'soak', amount: 4 }] },
  { value: 'oil', label: 'Coat in oil', effects: [{ type: 'coat', liquid: 'oil', amount: 3 }] },
  { value: 'smash', label: 'Smash', effects: [{ type: 'damage', amount: 9999, kind: 'blunt' }] },
  { value: 'kill', label: 'Kill', effects: [{ type: 'damage', amount: 9999, kind: 'magic' }] },
  { value: 'hurt', label: 'Hurt a little', effects: [{ type: 'damage', amount: 10, kind: 'cut' }] },
  { value: 'shove', label: 'Shove away', effects: [{ type: 'push', force: 11, lift: 3 }] },
  { value: 'launch', label: 'Launch upward', effects: [{ type: 'push', force: 0, lift: 14 }] },
  { value: 'heal', label: 'Heal', effects: [{ type: 'heal', amount: 9999 }] },
];
const num = (min: number, max: number, step: number, value: number, unit: string): CheatArg => ({ kind: 'number', min, max, step, value, unit });
const none: CheatArg = { kind: 'none' };

/** Twelve moments of the year, three to a season. */
const SEASON_CHOICES = Array.from({ length: 12 }, (_, i) => {
  const phase = (i + 0.5) / 12;
  return { value: phase.toFixed(4), label: seasonName({ day: 1 + (phase - YEAR.start + 1) * YEAR.days, time: 0 }).replace(/^./, (l) => l.toUpperCase()) };
});

/**
 * Every debug cheat, as data. The Debug cheats menu builds one row per entry (in this order, under
 * its group), and the host's sim applies the action (sim/cheats/cheatSystem.ts).
 *
 * To add a cheat: add an entry here. If it can be said with an existing action and argument, that
 * is all. A new kind of action is one new case in CheatAction (types/cheats.ts) and in the sim.
 */
export const CHEATS: readonly CheatDef[] = [
  { id: 'god', group: 'You', name: 'God mode', help: 'Nothing can hurt you.', arg: { kind: 'none' }, action: { type: 'toggle', flag: 'god' } },
  { id: 'fly', group: 'You', name: 'Fly', help: 'No gravity. Walk the way you look (look down to go down); Space rises, Shift goes faster.', arg: { kind: 'none' }, action: { type: 'toggle', flag: 'fly' } },
  { id: 'endless', group: 'You', name: 'Endless aether and stamina', help: 'Cast and sprint as much as you like.', arg: { kind: 'none' }, action: { type: 'toggle', flag: 'endless' } },
  { id: 'restore', group: 'You', name: 'Heal fully', help: 'Full health, aether and stamina, and every ailment gone. Also gets you up if you are down.', arg: { kind: 'none' }, action: { type: 'restore' } },
  { id: 'noclip', group: 'You', name: 'Noclip', help: 'Fly straight through walls, floors and hills.', arg: none, action: { type: 'toggle', flag: 'noclip' } },
  { id: 'oneHit', group: 'You', name: 'One-hit kills', help: 'Every blow you land kills.', arg: none, action: { type: 'toggle', flag: 'oneHit' } },
  { id: 'unseen', group: 'You', name: 'Unseen', help: 'Creatures do not notice you (whoever you hurt still fights back).', arg: none, action: { type: 'toggle', flag: 'unseen' } },
  { id: 'feather', group: 'You', name: 'No load', help: 'Carry any weight without slowing down.', arg: none, action: { type: 'toggle', flag: 'feather' } },
  { id: 'speed', group: 'You', name: 'Move speed', help: 'Walking, running and flying speed times this.', arg: num(0.25, 10, 0.25, 3, '×'), action: { type: 'setStat', stat: 'speed' } },
  { id: 'reviveAll', group: 'You', name: 'Heal the whole party', help: 'Every traveller fully healed and back on their feet.', arg: none, action: { type: 'restore', everyone: true } },
  { id: 'hurtSelf', group: 'You', name: 'Hurt yourself', help: 'Takes this much health off you (to try out wounds and being downed).', arg: num(1, 200, 1, 20, 'hp'), action: { type: 'hurtSelf' } },
  { id: 'maxHp', group: 'You', name: 'Set max health', help: 'Sets your most health and fills it.', arg: num(10, 1000, 10, 100, 'hp'), action: { type: 'setStat', stat: 'maxHp' } },
  { id: 'maxMana', group: 'You', name: 'Set max aether', help: 'Sets your most aether and fills it.', arg: num(10, 1000, 10, 100, ''), action: { type: 'setStat', stat: 'maxMana' } },
  { id: 'maxStamina', group: 'You', name: 'Set max stamina', help: 'Sets your most stamina and fills it.', arg: num(10, 1000, 10, 100, ''), action: { type: 'setStat', stat: 'maxStamina' } },
  { id: 'stats', group: 'You', name: 'Set might, grace and will', help: 'All three of your attributes at once.', arg: num(1, 50, 1, 10, ''), action: { type: 'setStat', stat: 'stats' } },
  { id: 'setSkills', group: 'You', name: 'Set every skill', help: 'Every skill to this level.', arg: num(1, 100, 1, 20, 'lvl'), action: { type: 'setStat', stat: 'skills' } },
  { id: 'skills', group: 'You', name: 'Train every skill', help: 'Every skill goes up five levels.', arg: { kind: 'none' }, action: { type: 'addSkill', levels: 5 } },

  { id: 'giveItem', group: 'Things', name: 'Give item', help: 'Puts some of the chosen item in your bag.', arg: { kind: 'item', count: 5 }, action: { type: 'giveItem' } },
  { id: 'gold', group: 'Things', name: 'Give money', help: 'Coins in your bag.', arg: num(10, 5000, 10, 500, ''), action: { type: 'giveCurrency' } },
  { id: 'everything', group: 'Things', name: 'Give one of everything', help: 'One of every item there is (switch on No load first).', arg: none, action: { type: 'giveEverything' } },
  { id: 'emptyBag', group: 'Things', name: 'Empty your bag', help: 'Everything in your bag is gone (what you wear and hold stays).', arg: none, action: { type: 'emptyBag' } },
  { id: 'learnRune', group: 'Things', name: 'Learn rune', help: 'Teaches you the chosen rune.', arg: { kind: 'rune' }, action: { type: 'learnRune' } },
  { id: 'allRunes', group: 'Things', name: 'Learn every rune', help: 'Your runebook fills up.', arg: { kind: 'none' }, action: { type: 'learnAllRunes' } },

  { id: 'allRecipes', group: 'Making', name: 'Learn every recipe', help: 'Every recipe, workplace piece, building and kit shows in the making window (K).', arg: none, action: { type: 'learnAllRecipes' } },
  { id: 'learnRecipe', group: 'Making', name: 'Learn recipe', help: 'Teaches you the chosen recipe.', arg: { kind: 'recipe' }, action: { type: 'learnRecipe' } },
  { id: 'recipeKit', group: 'Making', name: 'Give what a recipe takes', help: 'Puts five makes worth of the chosen recipe\'s inputs in your bag, and a tool of the kind it needs.', arg: { kind: 'recipe' }, action: { type: 'giveRecipe', times: 5 } },
  { id: 'materials', group: 'Making', name: 'Give a pile of every material', help: 'Twenty of every raw and worked material (logs, stone, ore, bars, cloth…) and one of each gathering tool. Switch on No load first.', arg: none, action: { type: 'giveCategory', categories: ['material', 'tool'], count: 20 } },
  { id: 'quickCraft', group: 'Making', name: 'Instant making', help: 'Every recipe is done the moment you start it.', arg: none, action: { type: 'toggle', flag: 'quickCraft' } },
  { id: 'freeCraft', group: 'Making', name: 'Free making and building', help: 'Make and build anything without inputs, tools, skill, a fire or a workplace (mending and enchanting still need theirs).', arg: none, action: { type: 'toggle', flag: 'freeCraft' } },
  { id: 'sturdy', group: 'Making', name: 'Unbreakable tools', help: 'Nothing in your hands wears down or breaks.', arg: none, action: { type: 'toggle', flag: 'sturdy' } },
  { id: 'craftSkill', group: 'Making', name: 'Set Craft skill', help: 'Your Craft level (better gear, quicker work, harder recipes).', arg: num(1, 30, 1, 10, 'lvl'), action: { type: 'setSkill', skill: 'craft' } },
  { id: 'labourSkill', group: 'Making', name: 'Set Labour skill', help: 'Your Labour level (more from gathering, heavier loads, kits).', arg: num(1, 30, 1, 10, 'lvl'), action: { type: 'setSkill', skill: 'labour' } },
  { id: 'placeThing', group: 'Making', name: 'Set down a thing', help: 'Puts the chosen thing (workbench, forge, anvil, altar, crate, cart, bed…) a couple of steps ahead of you.', arg: { kind: 'thing' }, action: { type: 'placeThing', distance: 2 } },

  { id: 'toPlace', group: 'Travel', name: 'Teleport to a place', help: 'Places appear here once the world has noticed them (roughly within a few hundred metres of anyone).', arg: { kind: 'place' }, action: { type: 'teleportPlace' } },
  { id: 'ahead', group: 'Travel', name: 'Teleport ahead', help: 'Jumps you forward along where you are looking.', arg: { kind: 'number', min: 50, max: 3000, step: 50, value: 250, unit: 'm' }, action: { type: 'teleportAhead' } },
  { id: 'realm', group: 'Travel', name: 'Go to another realm', help: 'Takes the whole party to the same spot in the chosen realm (the underworld lies beneath the land, metre for metre).', arg: { kind: 'choice', options: Object.entries(REALMS).map(([value, r]) => ({ value, label: r.name })) }, action: { type: 'travelRealm' } },
  { id: 'toCoords', group: 'Travel', name: 'Teleport to map spot', help: 'Type two numbers, east then south, like "120 -340" (Where am I tells you yours).', arg: { kind: 'text', placeholder: 'x y' }, action: { type: 'teleportCoords' } },
  { id: 'toLook', group: 'Travel', name: 'Teleport where you look', help: 'Lands you at the first ground, wall or roof your view meets, up to 800 m.', arg: none, action: { type: 'teleportLook', reach: 800 } },
  { id: 'gather', group: 'Travel', name: 'Bring friends to you', help: 'Every other traveller lands beside you.', arg: none, action: { type: 'gatherParty' } },
  { id: 'where', group: 'Travel', name: 'Where am I', help: 'Your map spot, realm, chunk, ground, day, hour and the nearest place.', arg: none, action: { type: 'whereAmI' } },
  { id: 'reveal', group: 'Travel', name: 'Reveal known places', help: 'Marks every place the world knows about as discovered (map and compass).', arg: { kind: 'none' }, action: { type: 'revealPlaces' } },

  { id: 'inspect', group: 'Look at it', name: 'Inspect what you look at', help: 'Health, limb harm, lost limbs, ailments and what its mind is doing (or what a tile or cell is made of).', arg: none, action: { type: 'inspect', reach: 60 } },
  { id: 'zap', group: 'Look at it', name: 'Zap what you look at', help: 'Puts the effect on the creature, thing, wall or ground in the middle of your view (up to 60 m).', arg: { kind: 'choice', options: ZAPS.map((z) => ({ value: z.value, label: z.label })) }, action: { type: 'zap', reach: 60, zaps: ZAPS } },

  { id: 'stopAi', group: 'World', name: 'Stop every mind', help: 'Creatures and villagers stop thinking and stand still.', arg: none, action: { type: 'worldToggle', flag: 'stopAi' } },
  { id: 'travelNeeds', group: 'World', name: 'Pause needs', help: 'Hunger, tiredness and cold stop for everyone and their marks go. Off again, they run as normal: hungry and tired slow stamina and healing, starving and freezing hurt, exhausted drags your feet.', arg: none, action: { type: 'worldToggle', flag: 'noNeeds' } },
  { id: 'daySpeed', group: 'World', name: 'Day speed', help: 'How fast the sun moves (0 = stands still, 1 = normal).', arg: num(0, 60, 0.5, 0, '×'), action: { type: 'daySpeed' } },
  { id: 'time', group: 'World', name: 'Set time of day', help: 'Moves the sun to the chosen hour.', arg: { kind: 'number', min: 0, max: 23.5, step: 0.5, value: 12, unit: ':00' }, action: { type: 'setTime' } },
  { id: 'season', group: 'World', name: 'Go on to a season', help: 'Moves on to the next day in that part of the year (the hour stays).', arg: { kind: 'choice', options: SEASON_CHOICES }, action: { type: 'setSeason' } },
  {
    id: 'weather',
    group: 'World',
    name: 'Set weather',
    help: 'Debug: makes the air everywhere this wet right away. Natural hands the weather back to the wind.',
    arg: { kind: 'choice', options: [{ value: 'natural', label: 'Natural' }, { value: 'clear', label: 'Clear' }, { value: 'rain', label: 'Rain' }, { value: 'storm', label: 'Storm' }] },
    action: { type: 'setWeather' },
  },
  {
    id: 'nightSky',
    group: 'World',
    name: "Set tonight's sky",
    help: 'What shows among the stars until the next nightfall (after dark, under open sky).',
    arg: { kind: 'choice', options: [{ value: 'aurora', label: 'Aurora' }, { value: 'shower', label: 'Falling stars' }, { value: 'quiet', label: 'Quiet' }] },
    action: { type: 'setNightSky' },
  },
  { id: 'build', group: 'World', name: 'Build a building', help: 'Raises the chosen building a few steps ahead of you, door facing you. Trees in its way come down.', arg: { kind: 'structure' }, action: { type: 'build', distance: 8 } },
  {
    id: 'callGroup',
    group: 'World',
    name: 'Call a travelling group',
    help: 'A group of the chosen kind goes past you: a sky company flies by a few hundred metres off, crew and all; a band on foot comes by a stone\'s throw away.',
    arg: { kind: 'choice', options: Object.keys(GROUPS).map((k) => ({ value: k, label: k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()) })) },
    action: { type: 'callGroup' },
  },
  { id: 'spawn', group: 'World', name: 'Spawn creature', help: 'Brings the chosen creature to life a few steps in front of you.', arg: { kind: 'creature' }, action: { type: 'spawn', distance: 5 } },
  { id: 'horde', group: 'World', name: 'Spawn a pack', help: 'Six of the chosen creature in a ring ahead of you.', arg: { kind: 'creature' }, action: { type: 'spawn', distance: 8, count: 6 } },
  { id: 'unlock', group: 'World', name: 'Unlock everything nearby', help: 'Every locked door and chest within 30 m opens up.', arg: none, action: { type: 'unlock', radius: 30 } },
  { id: 'banish', group: 'World', name: 'Banish nearby creatures', help: 'Removes every animal and monster within 40 m. Villagers and friends stay.', arg: { kind: 'none' }, action: { type: 'banish', radius: 40 } },
  ...HELD_CHEATS,
];

export function cheatDef(id: string): CheatDef | undefined {
  return CHEATS.find((c) => c.id === id);
}
