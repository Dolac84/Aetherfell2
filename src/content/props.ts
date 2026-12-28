// Props (barrels, crates, chests, beds, torches, campfires, trap plates) as art data grown from parts
import type { ArtDef, ArtId, ArtPart } from '../types';
import { CHESTS, FURN_COLORS, FURNITURE } from './propsFurniture';

/**
 * Props as forms: barrels, crates, chests, urns, torches, campfires and trap plates are put
 * together from pieces (balls, boxes, cones, drums) exactly like trees and rocks (content/forms.ts),
 * and drawn by the same painter. Each piece belongs to a colour region ('wood', 'hoop'), filled
 * from palettes (content/palettes.ts) per placed prop, so no two barrels are quite the same.
 * A thing names its prop in `sprite` (content/things.ts); a container that has been opened shows
 * the form named `<sprite>Open` when there is one.
 *
 * Measurements are metres, [forward, up, side], from the middle of the prop's foot. Pieces marked
 * `align` keep the prop's own facing so made things line up (a lid on its box, posts at corners).
 */

/** A band round a drum-shaped body: a hoop, a lip, a ring of runes. */
function band(radius: number, at: number, thick: number, color: string, surface: ArtPart['surface'] = 'metal'): ArtPart {
  return { shape: 'drum', align: true, size: [radius, thick, 0], raise: at - thick, color, surface };
}

function barrel(o: { tarred: boolean }): ArtDef {
  const parts: ArtPart[] = [
    // A belly between two flat ends: a drum for the ends, a squashed ball for the bulge.
    { shape: 'drum', align: true, size: [0.3, 0.48, 0], color: 'wood', surface: 'wood' },
    { shape: 'ball', align: true, size: [0.345, 0.42, 0], raise: 0.06, color: 'wood', surface: 'wood' },
    band(0.312, 0.13, 0.03, 'hoop'),
    band(0.312, 0.88, 0.03, 'hoop'),
    band(0.35, 0.36, 0.025, 'hoop'),
    band(0.35, 0.62, 0.025, 'hoop'),
    // Seams between the staves (a shade under the wood, few enough to leave whole staves between: at 20 px/m each is a
    // full pixel, and a dozen near-black ones read as a cage), a lid of boards, or a tap low on the belly.
    { shape: 'box', feature: 'staves', count: [6, 8], size: [0.012, 0.4, 0.012], spread: 0.34, raise: 0.08, color: 'seam' },
    { shape: 'drum', feature: 'lid', align: true, size: [0.29, 0.015, 0], raise: 0.96, color: 'wood', surface: 'wood' },
    { shape: 'drum', feature: 'tap', at: [0.37, 0.2, 0], tilt: 90, size: [0.025, 0.05, 0.025], color: 'hoop', surface: 'metal' },
  ];
  if (o.tarred) {
    // A bung on top and a dark stain running down from it.
    parts.push({ shape: 'drum', align: true, size: [0.05, 0.02, 0], raise: 0.95, offset: [0.15, 0, 0], color: '#1e1812' });
    parts.push({ shape: 'box', align: true, size: [0.04, 0.3, 0.06], raise: 0.35, offset: [0.33, 0, 0], color: '#1e1812' });
  }
  return { ppm: 20, variants: 3, vary: 0.06, features: { staves: 0.6, lid: 0.5, tap: 0.2 }, build: { tall: [0.8, 1.12], wide: [0.9, 1.1] }, colors: { wood: [o.tarred ? '@tarred' : '@plank'], hoop: ['@iron', '@brass'], seam: ['#4a3322', '#43301f'] }, parts };
}

function urn(o: { sealed: boolean }): ArtDef {
  const parts: ArtPart[] = [
    { shape: 'ball', align: true, size: [0.22, 0.24, 0], raise: 0.02, color: 'clay', surface: 'clay' },
    { shape: 'drum', align: true, size: [0.085, 0.07, 0], raise: 0.46, color: 'clay', surface: 'clay' },
    band(0.115, 0.62, 0.02, 'clay', 'skin'),
    // A painted band round the belly.
    band(0.222, 0.3, 0.018, 'paint', 'smooth'),
    // Loop handles on the shoulders, a second painted band, a chipped lip.
    { shape: 'drum', feature: 'handles', at: [0, 0.44, 0.17], tilt: 90, size: [0.05, 0.012, 0.03], color: 'clay', surface: 'clay' },
    { shape: 'drum', feature: 'handles', at: [0, 0.44, -0.17], tilt: 90, size: [0.05, 0.012, 0.03], color: 'clay', surface: 'clay' },
    band(0.2, 0.42, 0.012, 'paint', 'smooth'),
    { shape: 'box', feature: 'chipped', at: [0.1, 0.6, 0.04], size: [0.03, 0.025, 0.04], color: '#1e140c' },
  ];
  if (o.sealed) {
    parts.push({ shape: 'ball', align: true, size: [0.1, 0.04, 0], raise: 0.6, color: 'seal', surface: 'glow' });
    parts.push(band(0.224, 0.22, 0.014, 'seal', 'glow'));
  }
  return { ppm: 22, variants: 4, vary: 0.08, features: { handles: 0.5, chipped: 0.25 }, build: { tall: [0.8, 1.25], wide: [0.85, 1.15] }, colors: { clay: ['@clay'], paint: ['#2a1c14', '#e0d0b0', '#5a2a1a'], seal: ['@aether'] }, parts };
}

export const PROPS: Record<ArtId, ArtDef> = {
  // Town signs (content/thingsTown.ts): a post with pointing boards, and a bracket with a painted board hung from it.
  signpost: {
    ppm: 20,
    variants: 3,
    vary: 0.05,
    colors: { wood: ['@plank'], board: ['#b89868', '#a8885a', '#c8a878'], ink: ['#2a1c14'] },
    parts: [
      { shape: 'box', align: true, size: [0.06, 1.15, 0.06], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.04, 0.1, 0.42], raise: 1.85, offset: [0, 0, 0.3], color: 'board', surface: 'wood' },
      { shape: 'box', align: true, turn: 90, size: [0.04, 0.1, 0.38], raise: 1.6, offset: [0.28, 0, 0], color: 'board', surface: 'wood' },
      { shape: 'box', align: true, size: [0.045, 0.02, 0.3], raise: 1.93, offset: [0, 0, 0.3], color: 'ink', surface: 'wood' },
      { shape: 'box', feature: 'third', align: true, turn: -60, size: [0.04, 0.09, 0.34], raise: 1.35, offset: [0, 0, -0.28], color: 'board', surface: 'wood' },
      { shape: 'cone', feature: 'cap', align: true, size: [0.1, 0.12, 0.1], raise: 2.3, color: 'wood', surface: 'wood' },
    ],
    features: { third: 0.4, cap: 0.5 },
    build: { tall: [0.9, 1.1], wide: [0.9, 1.1] },
  },
  shopSign: {
    ppm: 20,
    variants: 4,
    vary: 0.05,
    colors: { wood: ['@plank'], iron: ['#3a3a3e'], board: ['#7a2a22', '#2a4a6a', '#3a5a2a', '#8a6a2a'], ink: ['#e0c878', '#d8d0b8'] },
    parts: [
      { shape: 'box', align: true, size: [0.06, 1.2, 0.06], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.03, 0.03, 0.4], raise: 2.3, offset: [0, 0, 0.36], color: 'iron', surface: 'metal' },
      { shape: 'box', align: true, size: [0.03, 0.26, 0.3], raise: 1.66, offset: [0, 0, 0.42], color: 'board', surface: 'wood' },
      { shape: 'ball', align: true, size: [0.08, 0.08, 0], raise: 1.86, offset: [0.035, 0, 0.42], color: 'ink', surface: 'metal' },
    ],
  },
  bed: {
    ppm: 20,
    variants: 3,
    vary: 0.05,
    colors: FURN_COLORS,
    parts: [
      { shape: 'box', align: true, size: [0.75, 0.13, 0.42], offset: [0.25, 0, 0], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.04, 0.3, 0.45], offset: [-0.48, 0, 0], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.72, 0.07, 0.4], raise: 0.26, offset: [0.25, 0, 0], color: 'sheet', surface: 'cloth' },
      { shape: 'box', align: true, size: [0.16, 0.05, 0.3], raise: 0.33, offset: [-0.3, 0, 0], color: 'sheet', surface: 'cloth' },
      { shape: 'box', feature: '!rumpled', align: true, size: [0.45, 0.04, 0.42], raise: 0.33, offset: [0.4, 0, 0], color: 'blanket', surface: 'cloth' },
      // A blanket kicked into a heap, a footboard, and on the grander ones corner posts.
      { shape: 'ball', feature: 'rumpled', align: true, size: [0.3, 0.09, 0.36], raise: 0.3, offset: [0.55, 0, 0], color: 'blanket', surface: 'cloth' },
      { shape: 'box', feature: 'footboard', align: true, size: [0.035, 0.2, 0.43], offset: [0.98, 0, 0], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: 'posts', at: [-0.48, 0.6, 0.42], size: [0.035, 0.6, 0.035], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: 'posts', at: [-0.48, 0.6, -0.42], size: [0.035, 0.6, 0.035], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: 'posts', at: [0.98, 0.6, 0.42], size: [0.035, 0.6, 0.035], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: 'posts', at: [0.98, 0.6, -0.42], size: [0.035, 0.6, 0.035], color: 'wood', surface: 'wood' },
      { shape: 'box', feature: 'pillow2', align: true, size: [0.13, 0.05, 0.13], raise: 0.36, offset: [-0.32, 0, 0.18], color: 'sheet', surface: 'cloth' },
    ],
    features: { rumpled: 0.35, footboard: 0.5, posts: 0.15, pillow2: 0.3 },
    build: { tall: [0.9, 1.15], wide: [0.9, 1.12] },
  },
  // Tables, cupboards, chests and hearths: content/propsFurniture.ts.
  ...FURNITURE,
  barrel: barrel({ tarred: false }),
  oilBarrel: barrel({ tarred: true }),
  crate: {
    ppm: 20,
    variants: 3,
    vary: 0.06,
    colors: { wood: ['@plank'], slat: ['@plank'], mark: ['#2a1c12', '#5a2a1a'], rope: ['#b09a6a', '#9a865a'] },
    parts: [
      { shape: 'box', align: true, size: [0.38, 0.36, 0.38], color: 'wood', surface: 'wood' },
      // Corner posts, top and bottom rims, and a brace across two faces.
      { shape: 'box', align: true, count: 4, spread: 0.54, turn: 45, size: [0.045, 0.37, 0.045], color: 'slat', surface: 'wood' },
      { shape: 'box', align: true, size: [0.4, 0.035, 0.4], color: 'slat', surface: 'wood' },
      { shape: 'box', align: true, size: [0.4, 0.035, 0.4], raise: 0.65, color: 'slat', surface: 'wood' },
      { shape: 'box', align: true, size: [0.36, 0.03, 0.02], raise: 0.36, offset: [0, 0, 0.385], lean: 0, color: 'slat', surface: 'wood' },
      { shape: 'box', align: true, size: [0.02, 0.03, 0.36], raise: 0.36, offset: [0.385, 0, 0], color: 'slat', surface: 'wood' },
      // A merchant's mark burnt on one face, rope handles, or the lid left askew.
      { shape: 'box', feature: 'mark', align: true, size: [0.012, 0.08, 0.08], raise: 0.25, offset: [0.385, 0, -0.18], turn: 45, color: 'mark' },
      { shape: 'drum', feature: 'rope', at: [0, 0.5, 0.4], roll: 90, size: [0.06, 0.012, 0.03], color: 'rope', surface: 'thatch' },
      { shape: 'drum', feature: 'rope', at: [0, 0.5, -0.4], roll: 90, size: [0.06, 0.012, 0.03], color: 'rope', surface: 'thatch' },
      { shape: 'box', feature: 'ajar', at: [0.05, 0.76, 0.06], yaw: 12, roll: 4, size: [0.4, 0.025, 0.4], color: 'slat', surface: 'wood' },
    ],
    features: { mark: 0.4, rope: 0.3, ajar: 0.2 },
    build: { tall: [0.75, 1.15], wide: [0.85, 1.15] },
  },
  ...CHESTS,
  urn: urn({ sealed: false }),
  urnSealed: urn({ sealed: true }),
  // A fallen traveller's bag: a slumped leather sack tied at the neck, its flap fallen open.
  sack: {
    ppm: 20,
    variants: 3,
    vary: 0.08,
    colors: { hide: ['#6a4a2e', '#5a3e26', '#74522f'], cord: ['#b09a6a', '#9a865a'] },
    parts: [
      { shape: 'ball', align: true, size: [0.26, 0.17, 0.22], raise: 0.01, color: 'hide', surface: 'leather' },
      { shape: 'drum', align: true, size: [0.07, 0.07, 0], raise: 0.3, lean: 12, color: 'hide', surface: 'leather' },
      band(0.075, 0.33, 0.015, 'cord', 'thatch'),
      { shape: 'box', feature: 'flap', align: true, size: [0.16, 0.02, 0.14], raise: 0.27, offset: [0.14, 0, 0], lean: 20, color: 'hide', surface: 'leather' },
    ],
    features: { flap: 0.6 },
  },
  torch: {
    ppm: 22,
    variants: 3,
    views: 1,
    colors: { shaft: ['@haft'], wrap: ['@rag'], soot: ['#2a221c', '#3a3028'] },
    parts: [
      { shape: 'drum', size: [0.04, 0.68, 0], lean: [0, 3], color: 'shaft', surface: 'wood', children: [
        // Oily rag wrapped round the head, scorched black at the top; the flame itself is particles.
        { shape: 'drum', on: 'top', align: true, size: [0.07, 0.09, 0], lift: -0.18, color: 'wrap', surface: 'cloth' },
        { shape: 'ball', on: 'top', align: true, size: [0.072, 0.05, 0], lift: -0.03, color: 'soot', surface: 'fur' },
      ] },
    ],
  },
  // Faces away from its wall: an iron plate on the wall, a cup, and the brand leaning out of it.
  wallTorch: {
    ppm: 22,
    variants: 3,
    colors: { iron: ['@iron'], shaft: ['@haft'], wrap: ['@rag'], soot: ['#2a221c', '#3a3028'] },
    parts: [
      { shape: 'box', align: true, size: [0.012, 0.1, 0.045], raise: 0.04, offset: [-0.055, 0, 0], color: 'iron', surface: 'metal' },
      { shape: 'box', align: true, size: [0.05, 0.012, 0.012], raise: 0.12, offset: [-0.01, 0, 0], color: 'iron', surface: 'metal' },
      { shape: 'drum', align: true, size: [0.034, 0.03, 0], raise: 0.1, offset: [0.045, 0, 0], color: 'iron', surface: 'metal' },
      { shape: 'drum', align: true, size: [0.03, 0.4, 0], raise: 0.06, offset: [0.03, 0, 0], lean: 14, color: 'shaft', surface: 'wood', children: [
        { shape: 'drum', on: 'top', align: true, size: [0.058, 0.09, 0], lift: -0.15, color: 'wrap', surface: 'cloth' },
        { shape: 'ball', on: 'top', align: true, size: [0.06, 0.045, 0], lift: -0.04, color: 'soot', surface: 'fur' },
      ] },
    ],
  },
  coldAsh: {
    ppm: 20,
    variants: 4,
    colors: { stone: ['@stone'], log: ['#2a2420', '#38302a'], ash: ['#6a645c', '#7a746a'] },
    parts: [
      { shape: 'drum', align: true, size: [0.36, 0.02, 0], color: 'ash', surface: 'stone' },
      { shape: 'box', count: [5, 8], size: [[0.1, 0.14], [0.07, 0.1], [0.09, 0.13]], spread: [0.4, 0.52], lean: [0, 35], lift: -0.03, color: 'stone', surface: 'stone', shade: 0.12 },
      // Charred ends, fallen flat.
      { shape: 'drum', count: [2, 4], size: [0.04, [0.12, 0.2], 0], spread: [0.05, 0.2], lean: [78, 88], color: 'log', surface: 'bark', shade: 0.1 },
    ],
  },
  campfire: {
    ppm: 20,
    variants: 4,
    colors: { stone: ['@stone'], log: ['@bark'], ember: ['@ember'], ash: ['#3a3430', '#4a4440'], iron: ['@iron'] },
    parts: [
      { shape: 'drum', align: true, size: [0.32, 0.02, 0], color: 'ash', surface: 'stone' },
      // A ring of stones, tipped every which way.
      { shape: 'box', count: [7, 9], size: [[0.1, 0.14], [0.08, 0.11], [0.09, 0.13]], spread: [0.42, 0.48], lean: [0, 25], lift: -0.03, color: 'stone', surface: 'stone', shade: 0.12 },
      // Logs leaning together over the embers.
      { shape: 'drum', count: [3, 5], size: [0.05, [0.28, 0.34], 0], spread: [0.26, 0.32], lean: [-42, -32], raise: 0.02, color: 'log', surface: 'bark', shade: 0.1 },
      { shape: 'ball', count: [3, 5], size: [[0.06, 0.09], 0.05, 0], spread: [0, 0.14], color: 'ember', surface: 'glow' },
      // A cooking spit on forked sticks, or a pot hung from a tripod.
      { shape: 'drum', feature: 'spit', at: [0, 0.3, 0.42], size: [0.02, 0.3, 0.02], color: 'log', surface: 'bark' },
      { shape: 'drum', feature: 'spit', at: [0, 0.3, -0.42], size: [0.02, 0.3, 0.02], color: 'log', surface: 'bark' },
      { shape: 'drum', feature: 'spit', at: [0, 0.58, 0], roll: 90, size: [0.015, 0.5, 0.015], color: 'log', surface: 'bark' },
      { shape: 'drum', feature: 'pot', count: 3, size: [0.018, 0.5, 0], spread: 0.38, lean: -24, color: 'log', surface: 'bark' },
      { shape: 'ball', feature: 'pot', at: [0, 0.38, 0], size: [0.12, 0.1, 0.12], color: 'iron', surface: 'metal' },
      { shape: 'box', feature: 'pot', at: [0, 0.6, 0], size: [0.008, 0.12, 0.008], color: 'iron', surface: 'metal' },
    ],
    features: { spit: 0.25, pot: 0.25 },
  },
  /** Burnt down: the same ring, stubs of log fallen in on a few embers. */
  lowCampfire: {
    ppm: 20,
    variants: 4,
    colors: { stone: ['@stone'], log: ['@bark'], ember: ['@ember'], ash: ['#3a3430', '#4a4440'], iron: ['@iron'] },
    parts: [
      { shape: 'drum', align: true, size: [0.32, 0.02, 0], color: 'ash', surface: 'stone' },
      // A ring of stones, tipped every which way.
      { shape: 'box', count: [7, 9], size: [[0.1, 0.14], [0.08, 0.11], [0.09, 0.13]], spread: [0.42, 0.48], lean: [0, 25], lift: -0.03, color: 'stone', surface: 'stone', shade: 0.12 },
      // Logs leaning together over the embers.
      { shape: 'drum', count: [3, 4], size: [0.045, [0.2, 0.26], 0], spread: [0.18, 0.24], lean: [-56, -44], raise: 0.02, color: 'log', surface: 'bark', shade: 0.1 },
      { shape: 'ball', count: [4, 5], size: [[0.05, 0.08], 0.05, 0], spread: [0, 0.18], raise: 0.05, color: 'ember', surface: 'glow' },
      // A cooking spit on forked sticks, or a pot hung from a tripod.
      { shape: 'drum', feature: 'spit', at: [0, 0.3, 0.42], size: [0.02, 0.3, 0.02], color: 'log', surface: 'bark' },
      { shape: 'drum', feature: 'spit', at: [0, 0.3, -0.42], size: [0.02, 0.3, 0.02], color: 'log', surface: 'bark' },
      { shape: 'drum', feature: 'spit', at: [0, 0.58, 0], roll: 90, size: [0.015, 0.5, 0.015], color: 'log', surface: 'bark' },
      { shape: 'drum', feature: 'pot', count: 3, size: [0.018, 0.5, 0], spread: 0.38, lean: -24, color: 'log', surface: 'bark' },
      { shape: 'ball', feature: 'pot', at: [0, 0.38, 0], size: [0.12, 0.1, 0.12], color: 'iron', surface: 'metal' },
      { shape: 'box', feature: 'pot', at: [0, 0.6, 0], size: [0.008, 0.12, 0.008], color: 'iron', surface: 'metal' },
    ],
    features: { spit: 0.25, pot: 0.25 },
  },
  plate: {
    ppm: 20,
    variants: 2,
    colors: { stone: ['@stone'], rune: ['#c85a28', '#d87030'] },
    parts: [
      { shape: 'box', align: true, size: [0.48, 0.03, 0.48], color: 'stone', surface: 'stone' },
      // Runes cut into the top, glowing faintly.
      { shape: 'box', align: true, count: 4, spread: 0.28, size: [0.05, 0.008, 0.05], raise: 0.055, color: 'rune', surface: 'glow' },
      { shape: 'box', align: true, size: [0.08, 0.008, 0.08], raise: 0.055, turn: 45, color: 'rune', surface: 'glow' },
    ],
  },
};
