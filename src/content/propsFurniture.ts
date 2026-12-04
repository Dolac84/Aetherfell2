// The furniture props — tables, cupboards, chests and hearths — as art data grown from parts
import type { ArtDef, ArtId, ArtPart } from '../types';

/**
 * Furniture as forms, split out of content/props.ts (which re-exports them in its PROPS table).
 *
 * The same painter draws these as everything else; what differs is the shaping. Each of the four is
 * built so that its own silhouette says what it is at 20 px/m: a table needs the open air between its
 * legs, a cupboard needs a pale frame round darker doors, a chest needs a lid divided from its box by
 * a dark seam, and a hearth needs a recess with stone jambs and a lintel around it.
 *
 * Measurements are metres, [forward, up, side], from the middle of the prop's foot. Pieces marked
 * `align` keep the prop's own facing so made things line up (a lid on its box, posts at corners).
 */

export const FURN_COLORS = { wood: ['@plank'], dark: ['#2a1c12', '#241810'], sheet: ['#cfc7ae', '#bdb59c', '#d8d0b8'], blanket: ['#8a3a30', '#3a4a78', '#4a6a3a', '#7a5a2a'], brass: ['@brass'], stone: ['@stone'], ember: ['@ember'], log: ['@bark'] };

/**
 * A table's own colours. Its legs and stretchers are a paler, warmer wood than its top, because a
 * leg's side face takes only about half the key light the top does: at 20 px/m each surface is only
 * a couple of pixels, and equal tones fuse top, legs and the air between them into one dark
 * rectangle. The paler frame also keeps the gap between the legs reading as gap.
 */
const TABLE_COLORS = { wood: ['@plank'], dark: ['#2a1c12', '#241810'], frame: ['#b08a5c', '#a87f52', '#b89164'] };

/**
 * A cupboard's colours, for the same reason: a mid-wood carcass and doors read as panels against a
 * pale frame of stiles and top. A cupboard all in one tone is a slab with a shadow under it.
 */
const CUPBOARD_COLORS = { wood: ['@plank'], dark: ['#2a1c12', '#241810'], brass: ['@brass'], panel: ['#6a4a30', '#5e4028', '#724f34'], frame: ['#b08a5c', '#a87f52', '#b89164'] };

/**
 * A strong box with a lid that is shut or thrown open, iron bands and a lock. Its front (the lock)
 * faces forward; `w` is half its width across, `d` half its depth, `h` the height of the box.
 *
 * The lid overhangs the body and sits on a dark seam. Without that seam a chest at 20 px/m is one
 * flat rectangle: lid and box are the same wood in the same light, so nothing divides them.
 */
function chest(o: { w: number; d: number; h: number; open: boolean; bands: number; lock: string }): ArtDef {
  const lidH = o.h * 0.28;
  const parts: ArtPart[] = [
    // The box.
    { shape: 'box', align: true, size: [o.d, o.h * 0.5, o.w], color: 'wood', surface: 'wood' },
    // Iron bands wrapping the box (and the lid when it is shut), and a strip round the foot.
    ...Array.from({ length: o.bands }, (_, i): ArtPart => ({
      shape: 'box',
      align: true,
      size: [o.d + 0.012, (o.open ? o.h : o.h + lidH * 2) * 0.5 + 0.01, 0.025],
      offset: [0, 0, o.w * 0.7 * (o.bands > 1 ? (i / (o.bands - 1)) * 2 - 1 : 0)],
      color: 'band',
      surface: 'metal',
    })),
    { shape: 'box', align: true, size: [o.d + 0.01, 0.025, o.w + 0.01], color: 'band', surface: 'metal' },
  ];
  if (o.open) {
    // The lid thrown back on its hinges, the dark inside, and a heap of what it held.
    parts.push({ shape: 'box', align: true, size: [0.03, lidH * 1.6, o.w], raise: o.h - 0.03, offset: [-o.d - 0.03, 0, 0], lean: -22, color: 'wood', surface: 'wood' });
    parts.push({ shape: 'box', align: true, size: [o.d * 0.9, 0.01, o.w * 0.92], raise: o.h - 0.03, color: '#28180e' });
    parts.push({ shape: 'ball', count: [6, 9], size: [[0.05, 0.07], [0.04, 0.06], 0], spread: [0, o.d * 0.7], raise: o.h - 0.06, color: 'treasure', surface: 'metal', shade: 0.15 });
  } else {
    // A dark seam where the lid meets the box: the line that makes it a lid rather than a wall.
    parts.push({ shape: 'box', align: true, size: [o.d + 0.008, 0.022, o.w], raise: o.h - 0.022, color: 'seam' });
    // The lid itself, sitting just proud of the box so its edge catches the light.
    parts.push({ shape: 'box', align: true, size: [o.d + 0.01, lidH, o.w], raise: o.h, color: 'wood', surface: 'wood' });
    parts.push({ shape: 'box', align: true, size: [0.02, 0.06, 0.05], raise: o.h - 0.08, offset: [o.d + 0.015, 0, 0], color: o.lock, surface: o.lock === 'rune' ? 'glow' : 'metal' });
  }
  return { ppm: 20, variants: 3, vary: 0.05, colors: { wood: ['@plank'], band: ['@iron'], treasure: ['@gold'], rune: ['@aether'], lockBrass: ['@brass'], seam: ['#241810', '#1e140c'] }, parts };
}

/** The reshaped chests, kept separate so `content/props.ts` can slot them in after the crate. */
export const CHESTS: Record<ArtId, ArtDef> = {
  chest: chest({ w: 0.42, d: 0.28, h: 0.42, open: false, bands: 2, lock: 'lockBrass' }),
  chestOpen: chest({ w: 0.42, d: 0.28, h: 0.42, open: true, bands: 2, lock: 'lockBrass' }),
  ironChest: chest({ w: 0.5, d: 0.32, h: 0.46, open: false, bands: 3, lock: 'rune' }),
  ironChestOpen: chest({ w: 0.5, d: 0.32, h: 0.46, open: true, bands: 3, lock: 'rune' }),
};

/** The reshaped furniture, in the order they appear in `content/props.ts`'s PROPS table. */
export const FURNITURE: Record<ArtId, ArtDef> = {
  table: {
    ppm: 20,
    variants: 3,
    vary: 0.05,
    colors: TABLE_COLORS,
    parts: [
      // The top: a thick slab in the darker top wood, so its lit upper face is the widest bright band.
      { shape: 'box', align: true, at: [0, 0.7, 0], size: [0.48, 0.065, 0.48], color: 'wood', surface: 'wood' },
      // A taller dark apron tucked under it: the shadow band that stops the top fusing into the legs.
      { shape: 'box', align: true, at: [0, 0.62, 0], size: [0.44, 0.05, 0.44], color: 'dark', surface: 'wood' },
      // Four legs in the pale frame wood, wide enough to paint a column rather than a hairline.
      { shape: 'box', align: true, at: [0.4, 0.28, 0.4], size: [0.085, 0.28, 0.085], color: 'frame', surface: 'wood' },
      { shape: 'box', align: true, at: [0.4, 0.28, -0.4], size: [0.085, 0.28, 0.085], color: 'frame', surface: 'wood' },
      { shape: 'box', align: true, at: [-0.4, 0.28, 0.4], size: [0.085, 0.28, 0.085], color: 'frame', surface: 'wood' },
      { shape: 'box', align: true, at: [-0.4, 0.28, -0.4], size: [0.085, 0.28, 0.085], color: 'frame', surface: 'wood' },
      // Low stretchers between the legs: the open air above them is what makes the silhouette furniture.
      { shape: 'box', align: true, at: [0, 0.1, 0.4], size: [0.4, 0.045, 0.05], color: 'frame', surface: 'wood' },
      { shape: 'box', align: true, at: [0, 0.1, -0.4], size: [0.4, 0.045, 0.05], color: 'frame', surface: 'wood' },
    ],
  },
  cupboard: {
    ppm: 20,
    variants: 3,
    vary: 0.05,
    colors: CUPBOARD_COLORS,
    parts: [
      // The carcass, set back so the top and the feet stand proud of it: a moulding line at the top
      // and a shadow at the bottom, which is what separates a cupboard from a plain box.
      { shape: 'box', align: true, at: [0, 0.56, 0], size: [0.24, 0.46, 0.4], color: 'wood', surface: 'wood' },
      // The top, overhanging on every side.
      { shape: 'box', align: true, at: [0, 1.05, 0], size: [0.29, 0.045, 0.45], color: 'frame', surface: 'wood' },
      // Stiles down the two front corners, pale like the top: the vertical edges that give it a front.
      { shape: 'box', align: true, at: [0.234, 0.6, 0.4], size: [0.03, 0.44, 0.045], color: 'frame', surface: 'wood' },
      { shape: 'box', align: true, at: [0.234, 0.6, -0.4], size: [0.03, 0.44, 0.045], color: 'frame', surface: 'wood' },
      // Feet: short blocks under the carcass, so daylight shows under the doors.
      { shape: 'box', align: true, at: [0.17, 0.05, 0.33], size: [0.05, 0.05, 0.05], color: 'dark', surface: 'wood' },
      { shape: 'box', align: true, at: [0.17, 0.05, -0.33], size: [0.05, 0.05, 0.05], color: 'dark', surface: 'wood' },
      { shape: 'box', align: true, at: [-0.17, 0.05, 0.33], size: [0.05, 0.05, 0.05], color: 'dark', surface: 'wood' },
      { shape: 'box', align: true, at: [-0.17, 0.05, -0.33], size: [0.05, 0.05, 0.05], color: 'dark', surface: 'wood' },
      // Two recessed door panels, cut into the front in a mid wood tone: dark enough to read as
      // doors, light enough not to read as an open hole. The stile between them is the pale frame.
      { shape: 'box', align: true, at: [0.236, 0.66, 0.2], size: [0.012, 0.4, 0.15], color: 'panel', surface: 'wood' },
      { shape: 'box', align: true, at: [0.236, 0.66, -0.2], size: [0.012, 0.4, 0.15], color: 'panel', surface: 'wood' },
      // The middle stile between the doors.
      { shape: 'box', align: true, at: [0.237, 0.66, 0], size: [0.014, 0.4, 0.035], color: 'frame', surface: 'wood' },
      // A brass knob on each door.
      { shape: 'box', align: true, at: [0.252, 0.64, 0.1], size: [0.018, 0.045, 0.045], color: 'brass', surface: 'metal' },
      { shape: 'box', align: true, at: [0.252, 0.64, -0.1], size: [0.018, 0.045, 0.045], color: 'brass', surface: 'metal' },
    ],
  },
  hearth: {
    ppm: 20,
    variants: 3,
    vary: 0.05,
    colors: { ...FURN_COLORS, jamb: ['#b0aca4', '#a8a49c', '#bcb8b0'] },
    parts: [
      // The chimney breast: the mass the fireplace is cut into, standing back from its face.
      { shape: 'box', align: true, at: [-0.04, 0.4, 0], size: [0.24, 0.4, 0.5], color: 'stone', surface: 'stone', shade: 0.1 },
      // The firebox opening: a dark panel on the breast's face, so the fire is seen in a hole.
      { shape: 'box', align: true, at: [0.21, 0.18, 0], size: [0.03, 0.18, 0.26], color: 'dark' },
      // A pale stone surround: two jambs up each side of the opening and a lintel across it. These
      // are the vertical and horizontal edges that make the recess read as a fireplace and not as a
      // painted rectangle on a block.
      { shape: 'box', align: true, at: [0.24, 0.17, 0.33], size: [0.05, 0.17, 0.09], color: 'jamb', surface: 'stone', shade: 0.05 },
      { shape: 'box', align: true, at: [0.24, 0.17, -0.33], size: [0.05, 0.17, 0.09], color: 'jamb', surface: 'stone', shade: 0.05 },
      { shape: 'box', align: true, at: [0.24, 0.4, 0], size: [0.05, 0.05, 0.42], color: 'jamb', surface: 'stone', shade: 0.04 },
      // The mantel shelf over the lot.
      { shape: 'box', align: true, at: [0.26, 0.47, 0], size: [0.07, 0.03, 0.5], color: 'jamb', surface: 'stone', shade: 0.04 },
      // Logs lying in the opening, and the embers under them.
      { shape: 'drum', count: [2, 3], size: [0.045, [0.14, 0.18], 0], spread: [0.05, 0.1], lean: [-80, -70], raise: 0.07, offset: [0.2, 0, 0], color: 'log', surface: 'bark' },
      { shape: 'ball', count: [3, 4], size: [[0.045, 0.06], 0.035, 0], spread: [0, 0.07], raise: 0.07, offset: [0.21, 0, 0], color: 'ember', surface: 'glow' },
    ],
  },
};
