import type { HudTheme, UiLookDef } from '../types';

/**
 * Colours of the screen furniture (bars, panels, menus, map marks). The interface turns each into a
 * CSS colour variable (`--gold`, `--hp-top`…), so a new look is a change here only.
 */
export const HUD: HudTheme = {
  text: '#eadfc3',
  textSoft: '#cfc4a6',
  dim: '#a49c86',
  bright: '#fff2c0',
  gold: '#f4d77a',
  brass: '#c9a24a',
  brassFaint: '#c9a24a88',
  brassGlow: '#c9a24a55',
  brassLit: '#e7c45a',
  ink: '#0d101c',
  inkGlass: '#0d101ccc',
  inkSoft: '#0d101caa',
  inkKbd: '#0d101cb0',
  inkDeep: '#0d101cee',
  panel: '#121626ee',
  button: '#1c2440',
  buttonOn: '#2a3050',
  edge: '#3a3424',
  leather: '#2a1c10',
  rune: '#9fe8dc',
  aether: '#9fb8f0',
  warn: '#f0a090',
  warnEdge: '#8a3a2a',
  danger: '#b0563a',
  go: '#6a8a3a',
  place: '#9fd8ff',
  friend: '#8cf08c',
  hpTop: '#e0574a',
  hpBottom: '#9a2a22',
  stTop: '#cfd36a',
  stBottom: '#7c8a2a',
  mpTop: '#6aa0f0',
  mpBottom: '#2a4c9a',
  mapFound: '#f4d77a',
  mapUnknown: '#ffffff55',
  mapFoe: '#ff5050',
  mapFriend: '#80ff80',
  mapHeart: '#ffc860',
  moodHostile: '#e0604a',
  moodGuarded: '#e0a050',
  moodFriendly: '#a8d060',
  moodWarm: '#70e090',
  stageGlow: '#e8c88a33',
};

/** Light lettering for dark pieces that may sit on a page (buttons, slots). */
const LIGHT: Partial<HudTheme> = { text: HUD.text, textSoft: HUD.textSoft, dim: HUD.dim, bright: HUD.bright, gold: HUD.gold, brass: HUD.brass, rune: HUD.rune, aether: HUD.aether, warn: HUD.warn, edge: HUD.edge };

/** Dark ink on parchment and vellum: headings rubricated red-brown, like an old hand-written book. */
const INK: Partial<HudTheme> = {
  text: '#2b1d10', textSoft: '#3d2a16', dim: '#6e5a3c', bright: '#1a0f06', gold: '#7a2a12', brass: '#5e3c16',
  rune: '#1e4f4a', aether: '#2a3c72', warn: '#8a1e10', place: '#22405c', friend: '#2a5a1e',
  moodHostile: '#8a1e10', moodGuarded: '#80480e', moodFriendly: '#3e5c12', moodWarm: '#17592c',
  ink: '#5a3a1418', inkGlass: '#5a3a1420', inkSoft: '#5a3a1420', inkDeep: '#5a3a1428', edge: '#7a5a34', brassFaint: '#5e3c1666',
};

/**
 * What the interface is made of. Materials are traits read by one painter (render/ui/materials.ts);
 * pieces say which material faces and rims each building block (render/ui/pieces.ts). A new look is a change here.
 */
export const UI_LOOK: UiLookDef = {
  marks: { '': '#d8c8a8', need: '#e0a860', cold: '#a8d0ff', warm: '#ffc890', wound: '#ff6a5a', hurt: '#ff9a78', down: '#ffb070', drink: '#d8b0e8', poison: '#9ee070', fire: '#ff9a40', water: '#9ab8e8', stun: '#f0e080', haste: '#e0dcff', hush: '#b8b0dc' },
  materials: {
    iron: { base: [86, 84, 80], grain: 'brushed', rough: 0.35, rust: 0.55, wear: 0.5, rivets: true, sheen: 0.6 },
    brass: { base: [150, 112, 52], grain: 'brushed', rough: 0.25, rust: 0.15, wear: 0.4, sheen: 0.8 },
    leather: { base: [66, 42, 25], grain: 'hide', rough: 0.4, wear: 0.45, stitch: true, sheen: 0.25 },
    hide: { base: [40, 27, 17], grain: 'hide', rough: 0.4, wear: 0.4 },
    oak: { base: [92, 62, 36], grain: 'planks', rough: 0.25, wear: 0.3, sheen: 0.35 },
    oakLit: { base: [122, 84, 46], grain: 'planks', rough: 0.35, wear: 0.3, sheen: 0.45 },
    parchment: { base: [214, 192, 146], grain: 'fibre', rough: 0.22, wear: 0.08 },
    cloth: { base: [70, 26, 22], grain: 'weave', rough: 0.35, wear: 0.4, tears: 0.6, stitch: true },
    slate: { base: [38, 38, 42], grain: 'blocks', rough: 0.45, wear: 0.3 },
  },
  pieces: {
    panel: { face: 'leather', rim: 'iron', rimWidth: 10, pad: [10, 14], shape: { corners: 'bracket', corner: 30, brackets: 'brass', calm: 0.6 } },
    page: { face: 'parchment', pad: [12, 18], vars: INK, shape: { corners: 'round', corner: 4, edge: 'torn', calm: 0.55 } },
    book: { face: 'parchment', rim: 'leather', pad: [30, 34], vars: INK, shape: { corners: 'square', corner: 0, form: 'book', endSize: 16, calm: 0.6 } },
    belt: { face: 'leather', rim: 'brass', pad: [4, 12], vars: LIGHT, shape: { corners: 'square', corner: 0, form: 'belt', calm: 0.4 } },
    shelf: { face: 'oak', rim: 'iron', pad: [0, 8], shape: { corners: 'square', corner: 0, form: 'shelf', endSize: 12 } },
    note: { face: 'parchment', pad: [4, 9], vars: INK, shape: { corners: 'round', corner: 3, edge: 'torn', calm: 0.6 } },
    button: { face: 'oak', rim: 'brass', rimWidth: 3, vars: LIGHT },
    pressed: { face: 'oakLit', rim: 'brass', rimWidth: 3, sunk: true, vars: LIGHT },
    slot: { face: 'hide', sunk: true, vars: LIGHT, shape: { corners: 'round', corner: 6, calm: 0.3 } },
    plate: { face: 'slate', rim: 'iron', rimWidth: 6, pad: [2, 6], vars: LIGHT, shape: { corners: 'cut', corner: 8, calm: 0.5 } },
    band: { face: 'iron', rim: 'brass', rimWidth: 4, pad: [1, 4], vars: LIGHT, shape: { corners: 'square', corner: 0, ends: 'points', endSize: 16, calm: 0.5 } },
    slab: { face: 'slate', pad: [6, 12], vars: LIGHT, shape: { corners: 'cut', corner: 10, edge: 'chipped', calm: 0.4 } },
    field: { face: 'parchment', sunk: true, vars: INK },
    tag: { face: 'brass', sunk: false, vars: { gold: '#1a1006', text: '#1a1006' } },
  },
};
