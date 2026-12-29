import type { GearTables, SwingDir } from '../types';

/** Every cutting way of swinging (all but the thrust): axes, hammers and staves. */
const CUTS: readonly SwingDir[] = ['right', 'downRight', 'overhead', 'downLeft', 'left', 'upLeft', 'upRight'];

/**
 * Gear as data: everything worn or made to be held and swung. Forms (garments and weapons),
 * materials, grades of work and enchantments are small tables; a piece is one entry from each, so
 * "Fine steel axe of embers" is not written anywhere. Its id carries the choice
 * (`gear:axe:steel:fine:embers`) and, once it has taken blows, how many it has left (`…@41`), so a
 * bag, a drop, a save and a message over the network all carry it as a plain string, like every
 * other item. content/gearItems.ts turns the id back into a full definition.
 *
 * Adding a metal, a garment, a weapon, a grade of work, an enchantment or a body part is a new
 * entry below and nothing else. How a piece was made (blade length, guard shape, helm cut) is a make number
 * in its id (`…~5821`) read through `makes`, independent of material, grade and wear. A form's picture is its list of `parts` (art pieces 'item.<name>', content/itemGearArt.ts).
 */
export const GEAR: GearTables = {
  regions: {
    head: { name: 'Head', cover: 0.2, aim: { overhead: 2.4, left: 0.8, right: 0.8, thrust: 0.9 }, at: [{ x: 0.34, y: 0.02, w: 0.32, h: 0.2 }], limb: { share: 0.12, count: 1, fatal: true, hurt: { at: 0.8, status: 'dazed', ticks: 140 } }, fit: { grow: [1.2, 0.78, 1.14], shift: [-0.1, 0.6, 0], hides: ['hat', 'crown'] } },
    torso: { name: 'Torso', cover: 0.45, aim: { thrust: 1.5, overhead: 0.8 }, at: [{ x: 0.28, y: 0.24, w: 0.44, h: 0.34 }], winds: 0.6, fit: { grow: [1.2, 1.04, 1.1], shift: [0, 0.02, 0] } },
    arms: { name: 'Arms', cover: 0.15, aim: { left: 1.7, right: 1.7, thrust: 0.6, overhead: 0.5 }, at: [{ x: 0.08, y: 0.25, w: 0.18, h: 0.34 }, { x: 0.74, y: 0.25, w: 0.18, h: 0.34 }], limb: { share: 0.08, count: 2, holds: { limb: 1, other: 'wrongHand' }, hurt: { at: 0.9, status: 'shaky' }, effects: [{ type: 'status', id: 'bleeding', ticks: 200 }] }, fit: { grow: [1.45, 0.62, 1.45], shift: [0, -0.3, 0] } },
    back: { name: 'Back', cover: 0.05, aim: { thrust: 1.4 }, at: [{ x: 0.02, y: 0.02, w: 0.26, h: 0.2 }], winds: 0.6, struck: { at: [{ x: 0.3, y: 0.24, w: 0.4, h: 0.34 }], fore: -0.6 }, fit: { grow: [1, 1, 1], shift: [0, 0, 0] } },
    legs: { name: 'Legs', cover: 0.2, aim: { left: 1.3, right: 1.3, thrust: 0.9 }, at: [{ x: 0.3, y: 0.6, w: 0.18, h: 0.38 }, { x: 0.52, y: 0.6, w: 0.18, h: 0.38 }], limb: { share: 0.09, count: 2, hurt: { at: 0.9, status: 'limping' }, lost: 'lame', effects: [{ type: 'status', id: 'bleeding', ticks: 200 }] }, fit: { grow: [1.2, 0.88, 1.24], shift: [0, 0.1, 0] } },
  },
  hand: { name: 'Hands', at: [{ x: 0.74, y: 0.62, w: 0.22, h: 0.22 }], hold: { tilt: 62, length: 0.62, grip: 0.12 } },
  forms: {
    cap: { name: 'cap', slot: 'head', families: ['cloth', 'hide'], armor: 1, weight: 0.3, value: 6, durability: 30, parts: ['headgear'], plate: 0 },
    helm: { name: 'helm', slot: 'head', families: ['hide', 'metal'], armor: 2.2, weight: 1.5, value: 25, durability: 60, parts: ['headgear'], plate: 0.8 },
    tunic: { name: 'tunic', slot: 'torso', families: ['cloth', 'hide'], armor: 1.5, weight: 1.2, value: 12, durability: 40, parts: ['torsowear'], plate: 0.1 },
    cuirass: { name: 'cuirass', slot: 'torso', families: ['hide', 'metal'], armor: 3.5, weight: 5.5, value: 55, durability: 90, parts: ['torsowear'], plate: 0.9 },
    wraps: { name: 'arm wraps', slot: 'arms', families: ['cloth', 'hide'], armor: 0.7, weight: 0.3, value: 5, durability: 30, parts: ['armwear'], plate: 0 },
    bracers: { name: 'bracers', slot: 'arms', families: ['hide', 'metal'], armor: 1.6, weight: 1.1, value: 20, durability: 60, parts: ['armwear'], plate: 0.7 },
    leggings: { name: 'leggings', slot: 'legs', families: ['cloth', 'hide'], armor: 1, weight: 0.6, value: 8, durability: 35, parts: ['legwear'], plate: 0.05 },
    greaves: { name: 'greaves', slot: 'legs', families: ['hide', 'metal'], armor: 2, weight: 2.4, value: 30, durability: 70, parts: ['legwear'], plate: 0.8 },
    // Held: numbers before the material's and quality's power (iron ×1.6).
    sword: { name: 'sword', slot: 'hand', families: ['metal'], weapon: { damage: 9, kind: 'cut', reach: 2.1, handling: { angles: { thrust: { damage: 0.9, knock: 0.8 } } } }, weight: 1.9, value: 8, durability: 70, parts: ['grip', 'guard', 'blade', 'pommel'], plate: 1 },
    // The axe's edge is drawn on its left: a right sweep leads with the back of the head (blunt, weaker, shoves more).
    axe: { name: 'axe', slot: 'hand', families: ['metal'], weapon: { damage: 13, kind: 'cut', reach: 1.9, speed: 1.3, push: 1.2, swings: CUTS, charge: 0.5, handling: { angles: { right: { damage: 0.55, knock: 1.3, kind: 'blunt' }, overhead: { windup: 1.1 } } } }, weight: 2.7, value: 10, durability: 90, parts: ['haft', 'axeBit'], plate: 1, tool: 'chop' },
    hammer: { name: 'war hammer', slot: 'hand', hands: 2, families: ['metal'], weapon: { damage: 15.6, kind: 'blunt', reach: 2, speed: 1.5, push: 2.4, swings: CUTS, charge: 0.7, handling: { angles: { left: { windup: 1.1, damage: 0.85 }, right: { windup: 1.1, damage: 0.85 } } } }, weight: 4.6, value: 21, durability: 130, parts: ['haft', 'hammerHead'], plate: 1, tool: 'quarry' },
    spear: { name: 'spear', slot: 'hand', families: ['metal'], weapon: { damage: 9.4, kind: 'pierce', reach: 2.9, speed: 0.9, push: 0.8, swings: ['thrust', 'overhead'], charge: 0.3 }, weight: 1.9, value: 12, durability: 82, parts: ['haft', 'spearHead'], grow: { haft: [1, 1.8, 1] }, plate: 1 },
    dagger: { name: 'dagger', slot: 'hand', families: ['metal'], weapon: { damage: 6.5, kind: 'pierce', reach: 1.4, speed: 0.6, push: 0.5, charge: 0.15 }, weight: 0.5, value: 5, durability: 55, parts: ['grip', 'guard', 'blade.dagger', 'pommel'], grow: { grip: [1, 0.6, 1] }, plate: 1, tool: 'cut' },
    halberd: { name: 'halberd', slot: 'hand', hands: 2, families: ['metal'], weapon: { damage: 14.5, kind: 'cut', reach: 3.1, speed: 1.7, push: 1.6, charge: 0.7, handling: { angles: { thrust: { damage: 0.8, kind: 'pierce' } } } }, weight: 3.6, value: 26, durability: 110, parts: ['haft', 'halberdHead'], grow: { haft: [1, 1.95, 1] }, plate: 1 },
    // Loosed, not swung: drawing is the blow's charge; let go, the first arrow in the bag flies along the look. Swung, it is a stick.
    bow: { name: 'bow', slot: 'hand', hands: 2, families: ['wood'], weapon: { damage: 3, kind: 'blunt', reach: 1.5, push: 0.6, charge: 1, shoots: { ammo: 'arrow', speed: 55, tap: 0.3, set: 8, nock: 4 }, handling: { charge: 1.6, stamina: 0.55 } }, weight: 0.9, value: 14, durability: 110, parts: ['bowStave', 'bowString'], grip: 0.5, grow: { bowStave: [1, 1.45, 1], bowString: [1, 1.45, 1] }, plate: 0 },
    // Flies point-first whatever its head (handling `thrown`), so a loosed shaft at five times `rules.items.strikeSpeed` strikes like a charged blow.
    arrow: { name: 'arrow', slot: 'ammo', families: ['wood', 'metal'], ammo: 'arrow', flies: { stick: 12 }, batch: { count: 12, needs: [{ item: 'feather', count: 2 }, { item: 'plank', count: 1 }] }, weapon: { damage: 2.6, kind: 'pierce', reach: 0.8, speed: 0.6, push: 0.4, handling: { thrown: 1.5 } }, weight: 0.05, value: 1, durability: 3, parts: ['shaft', 'fletching', 'arrowHead'], plate: 0.2 },
    staff: { name: 'staff', slot: 'hand', families: ['wood'], weapon: { damage: 7.5, kind: 'blunt', reach: 1.8, swings: CUTS, charge: 0.2 }, weight: 1.6, value: 3, durability: 50, parts: ['haft'], grow: { haft: [1, 1.85, 1] }, plate: 0 },
  },
  materials: {
    linen: { name: 'linen', family: 'cloth', material: 'cloth', tint: 0xe2d6b8, power: 0.5, weight: 0.6, durability: 0.6, value: 0.6, resist: { fire: 1.25, blunt: 0.92 }, rarity: 4, plate: 0, worked: { item: 'cloth', at: 'loom' }, surface: 'cloth' },
    wool: { name: 'wool', family: 'cloth', material: 'cloth', tint: 0x8d8068, power: 0.7, weight: 1, durability: 0.8, value: 0.9, resist: { cold: 0.7, fire: 1.2, blunt: 0.88 }, rarity: 4, plate: 0, worked: { item: 'cloth', at: 'loom', level: 2 }, surface: 'cloth' },
    // What raiders dye their cloth: only ever taken off one of them.
    crimson: { name: 'crimson', family: 'cloth', material: 'cloth', tint: 0x9a1f1c, power: 0.7, weight: 0.9, durability: 0.8, value: 0.7, resist: { fire: 1.2, blunt: 0.9 }, rarity: 0.02, plate: 0, mends: { item: 'cloth', at: 'loom' }, surface: 'cloth', side: 'cabal' },
    // What the rich have made for them: no warmer than wool and no use against a blade, but nobody mistakes who is wearing it.
    velvet: { name: 'velvet', family: 'cloth', material: 'cloth', tint: 0x4a2466, power: 0.5, weight: 0.8, durability: 0.7, value: 9, resist: { cold: 0.85, fire: 1.3, blunt: 0.92 }, rarity: 0.05, plate: 0, mends: { item: 'cloth', at: 'loom' }, surface: 'cloth' },
    leather: { name: 'leather', family: 'hide', material: 'fur', tint: 0x8a5a32, power: 1, weight: 1, durability: 1.2, value: 1.2, resist: { cut: 0.85, blunt: 0.95 }, rarity: 4, plate: 0.15, worked: { item: 'leather', at: 'tannery' }, surface: 'leather' },
    // The mountains' white pelts, sewn hair out: soft against a blade and heavy when wet, but the one thing that keeps a winter pass out.
    whiteFur: { name: 'white-fur', family: 'hide', material: 'fur', tint: 0xe8ecf0, power: 0.8, weight: 1.3, durability: 1, value: 3, resist: { cold: 0.35, fire: 1.3, cut: 0.92 }, rarity: 0.4, plate: 0, worked: { item: 'whitePelt', at: 'loom', level: 2 }, surface: 'fur' },
    oak: { name: 'oak', family: 'wood', material: 'wood', tint: 0x7a5a38, power: 0.8, weight: 0.8, durability: 1, value: 0.5, resist: { fire: 1.3 }, rarity: 3, plate: 0, worked: { item: 'plank', at: 'bench' }, surface: 'wood' },
    bronze: { name: 'bronze', family: 'metal', material: 'metal', tint: 0xb88a4a, power: 1.3, weight: 1.2, durability: 1.4, value: 2, resist: { fire: 0.9, cut: 0.75, shock: 1.3 }, rarity: 2, plate: 1, worked: { item: 'bronzeBar', at: 'anvil', level: 2 }, surface: 'metal' },
    iron: { name: 'iron', family: 'metal', material: 'metal', tint: 0x9aa0a8, power: 1.6, weight: 1.3, durability: 1.7, value: 2.6, resist: { fire: 0.9, cut: 0.7, shock: 1.3 }, rarity: 2, plate: 1, worked: { item: 'ironBar', at: 'anvil', level: 3 }, surface: 'metal' },
    yew: { name: 'yew', family: 'wood', material: 'wood', tint: 0x9a5a34, power: 1.05, weight: 0.85, durability: 1.2, value: 1.4, resist: { fire: 1.3 }, rarity: 1.2, plate: 0, mends: { item: 'plank', at: 'bench' }, surface: 'wood' },
    ash: { name: 'ash', family: 'wood', material: 'wood', tint: 0xc0a478, power: 0.9, weight: 0.9, durability: 1.1, value: 0.8, resist: { fire: 1.3 }, rarity: 2.5, plate: 0, mends: { item: 'plank', at: 'bench' }, surface: 'wood' },
    // The best a smith can make, out of what two far countries have: the desert's metal, and the mountains' hide to line and grip it.
    steel: { name: 'steel', family: 'metal', material: 'metal', tint: 0xc4ccd8, power: 2, weight: 1.2, durability: 2.2, value: 4.5, resist: { fire: 0.85, cold: 1.05, cut: 0.62, shock: 1.3 }, rarity: 0.7, plate: 1, worked: { item: 'steelBar', at: 'anvil', level: 4, needs: [{ item: 'whitePelt', count: 1 }] }, surface: 'metal' },
    // Out of the dark under the land: plates that turn a blade and take a blow, and silk too tough to cut that burns like a wick.
    shell: { name: 'shell-plate', family: 'hide', material: 'bone', tint: 0x5a6470, power: 1.3, weight: 1.35, durability: 1.6, value: 2.6, resist: { cut: 0.7, pierce: 0.7, blunt: 0.95 }, rarity: 0.05, plate: 0.7, worked: { item: 'shellPlate', at: 'tannery', level: 2 }, surface: 'shell' },
    silk: { name: 'silk', family: 'cloth', material: 'silk', tint: 0xd8dce4, power: 0.8, weight: 0.35, durability: 1.3, value: 3, resist: { cut: 0.72, pierce: 0.8, fire: 1.5 }, rarity: 0.05, plate: 0, worked: { item: 'spinnerSilk', at: 'loom', level: 2 }, surface: 'cloth' },
    // Only what is taken off the beast itself: light as hide, turns a blade like plate, and the cold of the sea with it.
    serpentScale: { name: 'serpent-scale', family: 'hide', material: 'fur', tint: 0x2e6a62, power: 1.7, weight: 1.05, durability: 2.1, value: 6, resist: { cut: 0.65, blunt: 0.85, cold: 0.6, fire: 0.85 }, rarity: 0.002, plate: 0.6, worked: { item: 'serpentHide', at: 'tannery', level: 3 }, surface: 'scales' },
  },
  qualities: {
    crude: { name: 'Crude', rank: -1, power: 0.75, durability: 0.6, value: 0.5, sheen: 0, rarity: 2 },
    common: { name: '', rank: 0, power: 1, durability: 1, value: 1, sheen: 0.1, rarity: 6 },
    fine: { name: 'Fine', rank: 1, power: 1.2, durability: 1.3, value: 1.8, sheen: 0.45, rarity: 2 },
    masterwork: { name: 'Masterwork', rank: 2, power: 1.45, durability: 1.7, value: 3.5, sheen: 0.9, rarity: 0.4, made: true },
  },
  enchants: {
    embers: { name: 'of embers', hit: [{ type: 'heat', amount: 0.6 }, { type: 'damage', amount: 3, kind: 'fire' }], resist: { fire: 0.6 }, value: 2.5, glow: 0xff8a30, binds: 'rune:fire', rarity: 2 },
    rime: { name: 'of rime', hit: [{ type: 'chill', amount: 0.6 }, { type: 'damage', amount: 3, kind: 'cold' }], resist: { cold: 0.6 }, value: 2.5, glow: 0x9ad8ff, binds: 'rune:frost', rarity: 2 },
    venom: { name: 'of venom', slots: ['hand', 'ammo'], hit: [{ type: 'status', id: 'poisoned', ticks: 60 }], value: 2.2, glow: 0x7ad050, binds: 'nightshade', rarity: 1.5 },
    warding: { name: 'of warding', resist: { magic: 0.7, fire: 0.8, cold: 0.8, shock: 0.8 }, power: 1.2, value: 2, glow: 0xc8b8ff, binds: 'rune:life', rarity: 1.5 },
    thunder: { name: 'of thunder', slots: ['hand'], push: 5, value: 2.4, glow: 0xb8d0ff, binds: 'rune:lightning', rarity: 1 },
    enduring: { name: 'of enduring', durability: 1.8, value: 1.6, glow: 0xe8d890, binds: 'rune:earth', rarity: 2 },
  },
  // Ways a piece is made, whatever its material, grade or wear: each bends its numbers and its picture.
  makes: {
    length: { forms: ['sword', 'dagger', 'axe', 'hammer', 'spear', 'halberd', 'staff'], scale: { stats: { reach: 0.14, weight: 0.15, speed: 0.08, damage: 0.05 }, grow: { blade: [0, 0.32, 0], haft: [0, 0.22, 0] }, words: ['short', 'long'] } },
    breadth: { forms: ['sword', 'dagger', 'axe', 'spear'], scale: { stats: { damage: 0.1, weight: 0.12, durability: 0.15, speed: 0.05 }, grow: { blade: [0.4, 0, 0.15], axeBit: [0.1, 0.35, 0], spearHead: [0.45, 0.1, 0] }, words: ['slender', 'broad'] } },
    heft: { forms: ['axe', 'hammer', 'halberd'], scale: { stats: { damage: 0.12, push: 0.15, weight: 0.18, speed: 0.08 }, grow: { axeBit: [0.25, 0.2, 0.2], hammerHead: [0.3, 0.25, 0.25], halberdHead: [0.25, 0.12, 0.2] }, words: ['light', 'heavy'] } },
    blade: { forms: ['sword'], pick: { piece: 'blade', options: { straight: { rarity: 2 }, leaf: { swap: true, word: 'leaf-bladed', stats: { damage: 1.04, durability: 0.92 } }, cleaver: { swap: true, word: 'cleaving', stats: { damage: 1.1, speed: 1.08, weight: 1.1 } }, fullered: { features: ['fuller'], stats: { weight: 0.9, speed: 0.95 } } } } },
    guard: { forms: ['sword', 'dagger'], pick: { piece: 'guard', options: { bar: {}, cross: { swap: true, stats: { weight: 1.04 } }, swept: { swap: true, stats: { durability: 1.06, value: 1.1 } }, disc: { swap: true, stats: { durability: 1.1, weight: 1.06 } } } } },
    pommel: { forms: ['sword', 'dagger'], pick: { piece: 'pommel', options: { ball: {}, disc: { swap: true }, fishtail: { swap: true, stats: { value: 1.08 } }, spike: { swap: true, stats: { push: 1.1, weight: 1.03 } } } } },
    axeHead: { forms: ['axe'], pick: { piece: 'axeBit', options: { plain: { rarity: 1.5 }, bearded: { swap: true, word: 'bearded', stats: { damage: 1.06, weight: 1.05 } }, spiked: { swap: true, word: 'spiked', stats: { push: 1.15, weight: 1.08 } }, crescent: { swap: true, word: 'crescent', stats: { damage: 1.08, speed: 1.05 } } } } },
    hammerHead: { forms: ['hammer'], pick: { piece: 'hammerHead', options: { plain: { rarity: 1.5 }, beaked: { swap: true, word: 'beaked', stats: { damage: 1.08, push: 0.9 } }, maul: { swap: true, word: 'round-headed', stats: { push: 1.2, damage: 0.95 } } } } },
    spearHead: { forms: ['spear'], pick: { piece: 'spearHead', options: { plain: { rarity: 1.5 }, leaf: { swap: true, stats: { damage: 1.03 } }, winged: { swap: true, word: 'winged', stats: { push: 1.2, weight: 1.05 } }, awl: { swap: true, word: 'needle', stats: { damage: 1.08, durability: 0.85 } } } } },
    staffEnds: { forms: ['staff'], pick: { options: { plain: { rarity: 1.5 }, shod: { features: ['shod'], word: 'iron-shod', stats: { durability: 1.3, weight: 1.1 } }, knobbed: { features: ['knob'], word: 'knobbed', stats: { damage: 1.15, push: 1.1, weight: 1.1 } } } } },
    // A longer stave draws heavier (a faster shaft) and takes longer to set the next to its string.
    stave: { forms: ['bow'], scale: { stats: { push: 0.18, speed: 0.12, weight: 0.15, value: 0.1 }, grow: { bowStave: [0, 0.28, 0], bowString: [0, 0.28, 0] }, words: ['short', 'long'] } },
    bowCut: { forms: ['bow'], pick: { piece: 'bowStave', options: { self: { rarity: 2 }, recurve: { swap: true, word: 'recurved', stats: { push: 1.12, durability: 0.9, value: 1.3 } } } } },
    arrowHead: { forms: ['arrow'], pick: { piece: 'arrowHead', options: { leaf: { rarity: 1.5 }, broad: { swap: true, word: 'broadhead', kind: 'cut', stats: { damage: 1.15, durability: 0.85 } }, bodkin: { swap: true, word: 'bodkin', stats: { damage: 1.05, durability: 1.5 } }, barbed: { swap: true, word: 'barbed', hit: [{ type: 'status', id: 'bleeding', ticks: 90 }], stats: { durability: 0.8, value: 1.3 } }, blunt: { swap: true, word: 'blunt', kind: 'blunt', stats: { damage: 0.8, push: 3, durability: 2 } } } } },
    bulk: { forms: ['cap', 'helm', 'tunic', 'cuirass', 'wraps', 'bracers', 'leggings', 'greaves'], scale: { stats: { armor: 0.12, weight: 0.18, durability: 0.1 }, grow: { headgear: [0.08, 0, 0.08], torsowear: [0.12, 0, 0.12], armwear: [0.12, 0, 0.12], legwear: [0.12, 0, 0.12] }, words: ['light', 'heavy'] } },
    helmCut: { forms: ['helm'], pick: { options: { open: { rarity: 1.5 }, nasal: { features: ['nasal'], stats: { armor: 1.05 } }, visored: { features: ['visor'], word: 'visored', stats: { armor: 1.12, weight: 1.1 } }, crested: { features: ['crest'], word: 'crested', stats: { value: 1.25 } } } } },
    capCut: { forms: ['cap'], pick: { options: { plain: { rarity: 1.5 }, brimmed: { features: ['brim'], word: 'brimmed', stats: { value: 1.1 } }, hooded: { features: ['hood'], word: 'hooded', stats: { armor: 1.1, weight: 1.2 } } } } },
    torsoCut: { forms: ['tunic', 'cuirass'], pick: { options: { short: { rarity: 2 }, long: { features: ['skirt'], word: 'long', stats: { armor: 1.1, weight: 1.2 } } } } },
    work: { forms: ['helm', 'cuirass', 'bracers', 'greaves'], pick: { options: { plain: { rarity: 1.5 }, banded: { features: ['bands'], word: 'banded', stats: { armor: 1.06, weight: 1.08 } }, scaled: { features: ['scales'], word: 'scaled', stats: { armor: 1.04, durability: 0.9, weight: 0.95 } } } } },
    stitch: { forms: ['cap', 'tunic', 'wraps', 'leggings'], pick: { options: { plain: { rarity: 1.5 }, quilted: { features: ['quilt'], word: 'quilted', stats: { armor: 1.12, weight: 1.1 } } } } },
    trim: { forms: ['cap', 'helm', 'tunic', 'cuirass', 'wraps', 'bracers', 'leggings', 'greaves'], pick: { options: { plain: { rarity: 2 }, edged: { features: ['edged'], stats: { value: 1.12 } }, studded: { features: ['studs'], word: 'studded', stats: { armor: 1.05, weight: 1.05 } } } } },
  },
  rules: { worn: 0.5, heavyBlow: 12, warn: 0.25, warnText: 'Your {item} is close to breaking.', dropChance: 0.55, droppedWear: [0.35, 0.9], scrap: 0.25, enchantChance: 0.12, enchantStep: 0.5, strongest: 3 },
};
