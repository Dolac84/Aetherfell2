// Element runes, the primordial substance of every spell (fire, water, frost, air, earth, lightning, life, sound), and the twists two make together
import type { RuneDef, RuneId } from '../types';
import { AUGMENT_RUNES, FORM_RUNES } from './runeForms';

/**
 * A spell is any number of runes: at least one ELEMENT (what it is made of), at most one FORM
 * (how it is let go, runeForms.ts) and any AUGMENTS (dials with a trade-off). Every rune adds its
 * aether and channel time. Elements laid twice count twice. A new rune is just a new entry.
 */
const ELEMENT_RUNES: Record<RuneId, RuneDef> = {
  fire: {
    name: 'Fire',
    word: 'Ign',
    glyph: 'ᚲ',
    cost: 8,
    channel: 0.15,
    text: 'Burns what it touches and sets dry things alight. Soaked into a body it keeps out cold and wet.',
    manner: { hand: { weight: -0.3, tremble: 0.003, sway: 0.004, hz: 3.5, curl: 0.22, quick: 0.2 }, voice: { rasp: 0.35, level: 1.1, rise: 2 } },
    essence: {
      hit: [{ type: 'damage', amount: 10, kind: 'fire' }, { type: 'heat', amount: 1 }],
      burst: { radius: 1, effects: [{ type: 'heat', amount: 1 }] },
      ward: [{ type: 'cure', tag: 'cold' }, { type: 'cure', tag: 'water' }, { type: 'status', id: 'warmed', ticks: 40 }],
      heft: 0,
      twists: [{ with: 'water', into: 'steam' }],
      friendly: true,
      light: { r: 1, g: 0.5, b: 0.15, radius: 6, flicker: 0.3 },
      color: { r: 255, g: 150, b: 50 },
      look: {
        motes: { core: { r: 255, g: 230, b: 140 }, edge: { r: 220, g: 60, b: 15 }, glow: 1, soft: 0.2, size: 0.2, grow: -1, life: 0.55, lift: 4, drag: 1.6, swirl: 0, jitter: 1, density: 32, spread: 4, upward: 0.5, streak: 2 },
        wake: { core: { r: 85, g: 80, b: 76 }, edge: { r: 50, g: 48, b: 48 }, glow: 0, soft: 1, size: 0.2, grow: 0.4, life: 1.8, lift: 1, drag: 1.8, swirl: 0.1, jitter: 0.15, density: 10, spread: 1.2, upward: 0.8, streak: 0 },
        strands: 1,
      },
    },
  },
  water: {
    name: 'Water',
    word: 'Mar',
    glyph: 'ᛚ',
    cost: 7,
    channel: 0.15,
    text: 'Soaks bodies and ground and puts fires out. Heavy: bolts of it fall in an arc.',
    manner: { hand: { weight: 0.25, sway: 0.016, hz: 0.9, curl: 0.12, quick: -0.2 }, voice: { slow: 1.2, throat: 1.08, breath: 0.12, rise: -1 } },
    essence: {
      hit: [{ type: 'damage', amount: 3, kind: 'blunt' }, { type: 'soak', amount: 1 }, { type: 'push', force: 3 }],
      burst: { radius: 2.4, effects: [{ type: 'soak', amount: 1 }] },
      ward: [{ type: 'soak', amount: 1 }],
      heft: 6,
      friendly: false,
      light: { r: 0.3, g: 0.6, b: 1, radius: 4, flicker: 0.1 },
      color: { r: 120, g: 170, b: 255 },
      look: {
        motes: { core: { r: 175, g: 215, b: 255 }, edge: { r: 50, g: 105, b: 210 }, glow: 0.2, soft: 0, size: 0.12, grow: 0, life: 0.85, lift: -9, drag: 0.2, swirl: 0, jitter: 0, density: 34, spread: 4.5, upward: 0.55, streak: 2 },
        wake: { core: { r: 230, g: 242, b: 255 }, edge: { r: 170, g: 195, b: 230 }, glow: 0.3, soft: 0.8, size: 0.08, grow: 0.3, life: 0.7, lift: -1, drag: 2.2, swirl: 0, jitter: 0.2, density: 12, spread: 2.5, upward: 0.3, streak: 0 },
        strands: 1,
        anchors: ['burst'],
      },
    },
  },
  frost: {
    name: 'Frost',
    word: 'Hrim',
    glyph: 'ᛁ',
    cost: 9,
    channel: 0.2,
    text: 'Chills and slows, and freezes water into ice you can walk on. Soaked into a body it smothers flames.',
    manner: { hand: { size: 0.9, tremble: 0.0035, jerk: 0.35 }, voice: { pitch: 1.06, breath: 0.4, level: 0.85, throat: 0.94 } },
    essence: {
      hit: [{ type: 'damage', amount: 8, kind: 'cold' }, { type: 'chill', amount: 1 }],
      burst: { radius: 2.6, effects: [{ type: 'chill', amount: 1 }] },
      ward: [{ type: 'cure', tag: 'fire' }],
      heft: 2,
      friendly: true,
      light: { r: 0.6, g: 0.85, b: 1, radius: 5, flicker: 0.05 },
      color: { r: 190, g: 235, b: 255 },
      look: {
        motes: { core: { r: 245, g: 253, b: 255 }, edge: { r: 120, g: 190, b: 255 }, glow: 0.85, soft: 0, size: 0.09, grow: -0.2, life: 1, lift: -2, drag: 1.5, swirl: 0.15, jitter: 0.05, density: 40, spread: 5.5, upward: 0, streak: 3 },
        wake: { core: { r: 205, g: 232, b: 250 }, edge: { r: 160, g: 195, b: 225 }, glow: 0.3, soft: 1, size: 0.12, grow: 0.3, life: 1.8, lift: -0.4, drag: 2.5, swirl: 0.1, jitter: 0.05, density: 10, spread: 1.6, upward: -0.6, streak: 0 },
        strands: 2,
        anchors: ['shed'],
      },
    },
  },
  air: {
    name: 'Air',
    word: 'Vael',
    glyph: 'ᚹ',
    cost: 6,
    channel: 0.1,
    text: 'Shoves and staggers, fans flames downwind and fills a sail. Soaked into a body it lifts it off the ground.',
    manner: { hand: { size: 1.12, weight: -0.5, sway: 0.02, hz: 1.5, curl: 0.08, quick: 0.35 }, voice: { breath: 0.55, slow: 1.1, pitch: 1.05, rise: 1 } },
    essence: {
      hit: [{ type: 'push', force: 11, lift: 3 }, { type: 'status', id: 'staggered', ticks: 8 }],
      burst: { radius: 1.5, effects: [{ type: 'push', force: 4 }] },
      ward: [{ type: 'push', force: 0, lift: 14 }],
      heft: 0,
      friendly: false,
      light: { r: 0.7, g: 0.9, b: 1, radius: 3, flicker: 0 },
      color: { r: 210, g: 230, b: 255 },
      look: {
        motes: { core: { r: 225, g: 238, b: 255 }, edge: { r: 110, g: 135, b: 170 }, glow: 0.6, soft: 0.2, size: 0.08, grow: 0, life: 0.55, lift: 0.2, drag: 0.5, swirl: 0.25, jitter: 0.05, density: 40, spread: 7, upward: -0.1, streak: 6 },
        wake: { core: { r: 175, g: 160, b: 135 }, edge: { r: 120, g: 110, b: 95 }, glow: 0, soft: 0.6, size: 0.1, grow: 0.3, life: 1, lift: -3, drag: 1.4, swirl: 0.35, jitter: 0.1, density: 12, spread: 3, upward: 0.4, streak: 0 },
        strands: 2,
      },
    },
  },
  earth: {
    name: 'Earth',
    word: 'Grud',
    glyph: 'ᚷ',
    cost: 8,
    channel: 0.25,
    text: 'A blow of stone that batters and knocks off feet. Heavy. Soaked into a body it steadies it and restores stamina.',
    manner: { hand: { size: 0.95, weight: 1, tremble: 0.001, quick: -0.1 }, voice: { pitch: 0.82, throat: 1.18, rasp: 0.3, slow: 1.15, rise: -2 } },
    essence: {
      hit: [{ type: 'damage', amount: 8, kind: 'blunt' }, { type: 'push', force: 5, lift: 4 }, { type: 'status', id: 'staggered', ticks: 12 }],
      burst: { radius: 1.2, effects: [{ type: 'damage', amount: 4, kind: 'blunt' }] },
      ward: [{ type: 'cure', tag: 'stun' }, { type: 'restore', stat: 'stamina', amount: 12 }],
      heft: 8,
      friendly: true,
      light: { r: 0.8, g: 0.6, b: 0.35, radius: 2, flicker: 0 },
      color: { r: 170, g: 130, b: 80 },
      look: {
        motes: { core: { r: 150, g: 115, b: 75 }, edge: { r: 85, g: 68, b: 50 }, glow: 0, soft: 0, size: 0.18, grow: 0, life: 1, lift: -12, drag: 0.1, swirl: 0, jitter: 0, density: 32, spread: 5.5, upward: 0.65, streak: 0 },
        wake: { core: { r: 180, g: 155, b: 120 }, edge: { r: 130, g: 115, b: 95 }, glow: 0, soft: 1, size: 0.18, grow: 0.8, life: 1.5, lift: 0.1, drag: 2, swirl: 0.1, jitter: 0.05, density: 16, spread: 3, upward: -0.8, streak: 0 },
        strands: 0,
        anchors: ['shed', 'burst'],
      },
    },
  },
  lightning: {
    name: 'Lightning',
    word: 'Thar',
    glyph: 'ᛋ',
    cost: 10,
    channel: 0.1,
    text: 'A crack of lightning that jolts and stuns; soaked bodies take double. Soaked into a body it quickens it.',
    manner: { hand: { jerk: 0.95, tremble: 0.004, quick: 0.8 }, voice: { pitch: 1.12, slow: 0.72, level: 1.2, rasp: 0.2, rise: 4 } },
    essence: {
      hit: [{ type: 'damage', amount: 9, kind: 'shock' }, { type: 'status', id: 'staggered', ticks: 5 }],
      burst: { radius: 1.3, effects: [{ type: 'damage', amount: 4, kind: 'shock' }, { type: 'heat', amount: 0.5 }] },
      ward: [{ type: 'status', id: 'quickened', ticks: 30 }],
      heft: 0,
      friendly: true,
      light: { r: 0.75, g: 0.7, b: 1, radius: 7, flicker: 0.7 },
      color: { r: 200, g: 190, b: 255 },
      // Hard white sparks crackling out in jagged dashes, a violet afterglow fizzing behind.
      look: {
        motes: { core: { r: 250, g: 250, b: 255 }, edge: { r: 120, g: 100, b: 255 }, glow: 1, soft: 0, size: 0.06, grow: 0, life: 0.25, lift: 0, drag: 0.6, swirl: 0, jitter: 6, density: 36, spread: 9, upward: 0, streak: 5 },
        wake: { core: { r: 210, g: 200, b: 255 }, edge: { r: 90, g: 80, b: 200 }, glow: 0.8, soft: 0, size: 0.05, grow: 0, life: 0.5, lift: 0.3, drag: 1.5, swirl: 0, jitter: 2, density: 10, spread: 2, upward: 0.2, streak: 0 },
        strands: 3,
        anchors: ['strand', 'beam'],
      },
    },
  },
  life: {
    name: 'Life',
    word: 'Sel',
    glyph: 'ᛒ',
    cost: 10,
    channel: 0.25,
    text: 'Closes wounds on whatever it reaches, friend or foe. Laid with Earth it sinks into rot.',
    manner: { hand: { weight: -0.1, sway: 0.007, hz: 0.6, curl: 0.18, quick: -0.3 }, voice: { slow: 1.25, breath: 0.15, rise: 1, level: 0.9 } },
    essence: {
      hit: [{ type: 'heal', amount: 14 }],
      burst: { radius: 1.5, effects: [{ type: 'heal', amount: 5 }] },
      ward: [{ type: 'heal', amount: 7 }, { type: 'cure', tag: 'poison' }],
      heft: 0,
      twists: [{ with: 'earth', into: 'rot' }],
      friendly: false,
      light: { r: 0.6, g: 1, b: 0.6, radius: 4, flicker: 0.1 },
      color: { r: 150, g: 255, b: 160 },
      look: {
        motes: { core: { r: 235, g: 255, b: 200 }, edge: { r: 70, g: 210, b: 110 }, glow: 0.9, soft: 0.3, size: 0.08, grow: -0.2, life: 1.2, lift: 1.5, drag: 1.6, swirl: 0.8, jitter: 0, density: 28, spread: 2.5, upward: 0.7, streak: 2 },
        wake: { core: { r: 255, g: 250, b: 200 }, edge: { r: 200, g: 230, b: 120 }, glow: 1, soft: 0, size: 0.06, grow: 0, life: 1.6, lift: 0.8, drag: 1, swirl: 0.3, jitter: 0.3, density: 8, spread: 1.2, upward: 0.9, streak: 0 },
        strands: 3,
      },
    },
  },

  sound: {
    name: 'Sound',
    word: 'Gal',
    glyph: 'ᚺ',
    cost: 6,
    channel: 0.15,
    text: 'Your voice, let go somewhere else: it calls out where it lands and whoever hears comes to see. Rings ice, glass and clay apart. Soaked into a body it holds its noise in. Laid with Earth it is buried into silence.',
    manner: { hand: { tremble: 0.007, size: 1.05 }, voice: { level: 1.3, slow: 1.35, again: 1 } },
    essence: {
      hit: [{ type: 'damage', amount: 4, kind: 'blunt' }, { type: 'damage', amount: 6, kind: 'sonic' }, { type: 'status', id: 'staggered', ticks: 14 }],
      burst: { radius: 2, effects: [{ type: 'voice', carry: 1 }, { type: 'damage', amount: 6, kind: 'sonic' }] },
      ward: [{ type: 'status', id: 'hushed', ticks: 40 }],
      heft: 0,
      twists: [{ with: 'earth', into: 'silence' }],
      friendly: true,
      light: { r: 0.95, g: 0.8, b: 0.6, radius: 2.5, flicker: 0.5 },
      color: { r: 240, g: 206, b: 160 },
      // Thin bronze rings shivering outward, a pale tremble left hanging in the air.
      look: {
        motes: { core: { r: 255, g: 240, b: 208 }, edge: { r: 196, g: 134, b: 84 }, glow: 0.75, soft: 0.1, size: 0.06, grow: 0.15, life: 0.6, lift: 0, drag: 0.9, swirl: 0, jitter: 2.2, density: 38, spread: 7.5, upward: -0.85, streak: 3 },
        wake: { core: { r: 226, g: 214, b: 236 }, edge: { r: 150, g: 138, b: 176 }, glow: 0.4, soft: 0.8, size: 0.1, grow: 0.7, life: 0.9, lift: 0.1, drag: 2.6, swirl: 0, jitter: 1.4, density: 8, spread: 2.4, upward: -0.5, streak: 0 },
        strands: 2,
        anchors: ['burst'],
      },
    },
  },

  // ── Twists: never laid by hand, made when two elements meet ────────────
  rot: {
    name: 'Rot',
    word: 'Thur',
    glyph: 'ᚦ',
    cost: 0,
    channel: 0,
    hidden: true,
    text: 'Life sunk into earth: decay that sickens and leaves a lingering cloud.',
    manner: { hand: { weight: 0.5, sway: 0.008, hz: 2.2, curl: 0.35 }, voice: { pitch: 0.86, rasp: 0.7, breath: 0.25, rise: -3 } },
    essence: {
      hit: [{ type: 'damage', amount: 4, kind: 'poison' }, { type: 'status', id: 'poisoned', ticks: 160 }],
      burst: { radius: 1.8, effects: [{ type: 'status', id: 'poisoned', ticks: 100 }] },
      ward: [{ type: 'cure', tag: 'poison' }],
      heft: 3,
      friendly: true,
      light: { r: 0.6, g: 0.3, b: 0.8, radius: 3, flicker: 0.2 },
      color: { r: 160, g: 90, b: 200 },
      look: {
        motes: { core: { r: 165, g: 110, b: 200 }, edge: { r: 80, g: 105, b: 45 }, glow: 0, soft: 1, size: 0.18, grow: 0.5, life: 1.8, lift: 0.15, drag: 3, swirl: 0.15, jitter: 0.25, density: 30, spread: 2.6, upward: 0.1, streak: 0 },
        wake: { core: { r: 210, g: 250, b: 120 }, edge: { r: 110, g: 160, b: 50 }, glow: 0.7, soft: 0, size: 0.05, grow: 0, life: 1.2, lift: 0, drag: 2, swirl: 0.7, jitter: 1.6, density: 12, spread: 1.5, upward: 0, streak: 0 },
        strands: 1,
      },
    },
  },
  silence: {
    name: 'Silence',
    word: 'Thagn',
    glyph: 'ᚾ',
    cost: 0,
    channel: 0,
    hidden: true,
    text: 'Sound buried in earth: whoever it takes makes no noise, cannot call for help and cannot speak a spell.',
    manner: { hand: { size: 0.8, weight: 0.3, quick: -0.3 }, voice: { breath: 1, level: 0.4, slow: 1.2, rise: -2 } },
    essence: {
      hit: [{ type: 'status', id: 'silenced', ticks: 120 }],
      burst: { radius: 2.4, effects: [{ type: 'status', id: 'silenced', ticks: 70 }] },
      ward: [{ type: 'status', id: 'hushed', ticks: 40 }, { type: 'cure', tag: 'stun' }, { type: 'restore', stat: 'stamina', amount: 8 }],
      heft: 1,
      friendly: true,
      light: { r: 0.45, g: 0.42, b: 0.6, radius: 2, flicker: 0 },
      color: { r: 138, g: 132, b: 172 },
      // Dull flakes that fall in on themselves and settle like dust in a shut room.
      look: {
        motes: { core: { r: 172, g: 166, b: 204 }, edge: { r: 70, g: 66, b: 92 }, glow: 0.1, soft: 0.7, size: 0.15, grow: -0.1, life: 1.5, lift: -0.8, drag: 3.6, swirl: 0.1, jitter: 0, density: 30, spread: 4, upward: 0.2, streak: 0 },
        wake: { core: { r: 112, g: 106, b: 136 }, edge: { r: 60, g: 56, b: 78 }, glow: 0, soft: 1, size: 0.22, grow: 0.25, life: 2, lift: -0.3, drag: 3, swirl: 0.05, jitter: 0, density: 8, spread: 1.4, upward: -0.6, streak: 0 },
        strands: 1,
      },
    },
  },
  steam: {
    name: 'Steam',
    word: 'Vap',
    glyph: 'ᛖ',
    cost: 0,
    channel: 0,
    hidden: true,
    text: 'Fire through water: scalding cloud that does not catch, and staggers. Soaked into a body it sweats out cold and poison.',
    manner: { hand: { weight: -0.4, sway: 0.014, hz: 1.8, curl: 0.15, tremble: 0.003 }, voice: { breath: 0.7, rasp: 0.15, rise: 2 } },
    essence: {
      hit: [{ type: 'damage', amount: 9, kind: 'fire' }, { type: 'status', id: 'staggered', ticks: 6 }],
      burst: { radius: 2.2, effects: [{ type: 'damage', amount: 3, kind: 'fire' }] },
      ward: [{ type: 'cure', tag: 'cold' }, { type: 'cure', tag: 'poison' }],
      heft: -1,
      friendly: true,
      light: { r: 0.9, g: 0.9, b: 0.95, radius: 3, flicker: 0.1 },
      color: { r: 230, g: 232, b: 240 },
      // A white billow rising and spreading, hot droplets spitting out of it.
      look: {
        motes: { core: { r: 245, g: 245, b: 250 }, edge: { r: 190, g: 195, b: 205 }, glow: 0.3, soft: 1, size: 0.22, grow: 0.8, life: 1.6, lift: 1.8, drag: 2.2, swirl: 0.3, jitter: 0.1, density: 30, spread: 3, upward: 0.8, streak: 0 },
        wake: { core: { r: 255, g: 220, b: 190 }, edge: { r: 200, g: 120, b: 90 }, glow: 0.5, soft: 0, size: 0.05, grow: 0, life: 0.6, lift: -6, drag: 0.5, swirl: 0, jitter: 0.2, density: 10, spread: 3, upward: 0.5, streak: 1 },
        strands: 2,
      },
    },
  },
};

export const RUNES: Record<RuneId, RuneDef> = { ...ELEMENT_RUNES, ...FORM_RUNES, ...AUGMENT_RUNES };

/** Every traveller knows a few elements, the plain bolt and the aura to turn them on yourself. */
export const STARTING_RUNES: readonly RuneId[] = ['fire', 'air', 'water', 'frost', 'bolt', 'aura'];

/** Runebook order (hidden twists left out). The first form listed is how a spell with none is let go. */
export const RUNE_ORDER: readonly RuneId[] = Object.keys(RUNES).filter((id) => !RUNES[id]?.hidden);
