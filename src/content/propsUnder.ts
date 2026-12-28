// Underworld prop pictures: sarcophagus, bones, candles, lectern, altar, weapon rack, trap plates (merged into the art table)
import type { ArtDef, ArtId, ArtPart } from '../types';

/** The pictures of content/thingsUnder.ts, grown from parts like every prop (content/props.ts explains the measures). */

function sarcophagus(open: boolean): ArtDef {
  const parts: ArtPart[] = [
    { shape: 'box', align: true, size: [0.9, 0.3, 0.42], color: 'stone', surface: 'stone' },
    { shape: 'box', align: true, size: [0.92, 0.05, 0.44], color: 'dark', surface: 'stone' },
  ];
  if (open) {
    parts.push({ shape: 'box', align: true, size: [0.85, 0.01, 0.36], raise: 0.6, color: '#1a1612' });
    parts.push({ shape: 'box', align: true, size: [0.9, 0.06, 0.44], raise: 0.02, offset: [0, 0, 0.62], lean: 12, color: 'stone', surface: 'stone' });
    parts.push({ shape: 'ball', count: [3, 5], size: [[0.05, 0.08], 0.04, 0], spread: [0, 0.5], raise: 0.56, color: 'bone', surface: 'bone' });
  } else {
    // The lid, a carved figure laid on it.
    parts.push({ shape: 'box', align: true, size: [0.94, 0.06, 0.46], raise: 0.6, color: 'stone', surface: 'stone' });
    parts.push({ shape: 'box', align: true, size: [0.6, 0.06, 0.16], raise: 0.72, color: 'carve', surface: 'stone' });
    parts.push({ shape: 'ball', align: true, size: [0.1, 0.07, 0], raise: 0.72, offset: [-0.7, 0, 0], color: 'carve', surface: 'stone' });
    // A crack across the lid, or the carved hands of the one inside folded on the chest.
    parts.push({ shape: 'box', feature: 'cracked', align: true, size: [0.015, 0.01, 0.48], raise: 0.66, offset: [0.3, 0, 0], turn: 20, color: 'dark' });
    parts.push({ shape: 'ball', feature: 'hands', align: true, size: [0.08, 0.05, 0.1], raise: 0.78, offset: [0.05, 0, 0], color: 'carve', surface: 'stone' });
  }
  // A plinth under it, and moss or grave dust gathered at its foot.
  parts.push({ shape: 'box', feature: 'plinth', align: true, size: [1.0, 0.04, 0.5], lift: -0.02, color: 'dark', surface: 'stone' });
  parts.push({ shape: 'ball', feature: 'moss', count: [2, 4], size: [[0.15, 0.25], 0.05, 0], spread: [0.5, 0.9], color: 'moss', surface: 'leaves' });
  return { ppm: 20, variants: 3, vary: 0.05, features: { cracked: 0.35, hands: 0.4, plinth: 0.4, moss: 0.3 }, build: { tall: [0.9, 1.1], wide: [0.9, 1.1] }, colors: { stone: ['@stone'], dark: ['#3a3634', '#2e2a28'], carve: ['#8a8478', '#7a7468'], bone: ['#d8d0bc'], moss: ['@moss'] }, parts };
}

function plate(rune: readonly string[]): ArtDef {
  return {
    ppm: 20,
    variants: 2,
    colors: { stone: ['@stone'], rune },
    parts: [
      { shape: 'box', align: true, size: [0.48, 0.03, 0.48], color: 'stone', surface: 'stone' },
      { shape: 'box', align: true, count: 4, spread: 0.28, size: [0.05, 0.008, 0.05], raise: 0.055, color: 'rune', surface: 'glow' },
      { shape: 'box', align: true, size: [0.12, 0.008, 0.03], raise: 0.055, color: 'rune', surface: 'glow' },
    ],
  };
}

/** A lever in an iron stock: the handle leans back when set, forward and down when thrown. */
function lever(on: boolean): ArtDef {
  return {
    ppm: 22,
    variants: 2,
    colors: { iron: ['@iron'], dark: ['#2a2826', '#34302c'], grip: ['@haft'] },
    parts: [
      { shape: 'box', align: true, size: [0.26, 0.2, 0.2], color: 'dark', surface: 'metal' },
      { shape: 'box', align: true, size: [0.3, 0.04, 0.24], color: 'iron', surface: 'metal' },
      { shape: 'drum', align: true, size: [0.025, 0.62, 0], raise: 0.16, lean: on ? 48 : -30, color: 'iron', surface: 'metal', children: [
        { shape: 'drum', on: 'top', align: true, size: [0.035, 0.12, 0], color: 'grip', surface: 'wood' },
      ] },
    ],
  };
}

/** A plate let into the floor: a worn flagstone with a crack round it, or a bronze-bound slab; pressed, it sits sunk in its frame. */
function weighPlate(on: boolean, slab: boolean): ArtDef {
  return {
    ppm: 20,
    variants: 2,
    colors: { stone: ['@stone'], seam: ['#1e1c1a'], band: slab ? ['#6a5030', '#7a5c34'] : ['@stone'] },
    parts: [
      { shape: 'box', align: true, size: [0.5, 0.012, 0.5], color: 'seam', surface: 'stone' },
      { shape: 'box', align: true, size: [0.44, on ? 0.008 : 0.035, 0.44], raise: 0.005, color: 'stone', surface: 'stone' },
      ...(slab ? [{ shape: 'box' as const, align: true, count: 2, spread: 0.3, size: [0.46, on ? 0.01 : 0.04, 0.04] as [number, number, number], color: 'band', surface: 'metal' as const }] : []),
    ],
  };
}

export const UNDER_PROPS: Record<ArtId, ArtDef> = {
  lever: lever(false),
  leverOn: lever(true),
  // Mortar crumbled away all round it: the dark gap and the pale chipped lip give it away to whoever looks.
  looseStone: { ppm: 22, variants: 3, colors: { stone: ['@stone'], gap: ['#1c1814'], lip: ['#c8c0b0'] }, parts: [{ shape: 'box', align: true, size: [0.29, 0.2, 0.02], color: 'gap' }, { shape: 'box', align: true, raise: 0.04, size: [0.23, 0.15, 0.06], color: 'stone', surface: 'stone' }, { shape: 'box', align: true, raise: 0.33, size: [0.2, 0.02, 0.062], color: 'lip', surface: 'stone' }] },
  looseStoneOn: { ppm: 22, variants: 3, colors: { stone: ['@stone'] }, parts: [{ shape: 'box', align: true, size: [0.24, 0.16, 0.02], color: 'stone', surface: 'stone' }] },
  plateWorn: weighPlate(false, false),
  plateWornOn: weighPlate(true, false),
  plateSlab: weighPlate(false, true),
  plateSlabOn: weighPlate(true, true),
  sarcophagus: sarcophagus(false),
  sarcophagusOpen: sarcophagus(true),
  bonePile: {
    ppm: 22,
    variants: 4,
    colors: { bone: ['#d8d0bc', '#c8bea4', '#e0d8c4'] },
    parts: [
      { shape: 'drum', count: [6, 9], size: [0.025, [0.18, 0.3], 0], spread: [0.05, 0.3], lean: [-85, -70], raise: 0.02, color: 'bone', surface: 'bone' },
      { shape: 'ball', size: [0.11, 0.1, 0], raise: 0.04, offset: [0.08, 0, 0.05], color: 'bone', surface: 'bone' },
      { shape: 'box', size: [0.03, 0.015, 0.02], raise: 0.1, offset: [0.18, 0, 0.03], color: '#2a2420' },
      // Ribs curving out of the heap, a second skull, a rusted blade among them.
      { shape: 'drum', feature: 'ribs', count: [3, 5], size: [0.012, 0.14, 0], spread: [0.05, 0.12], lean: [40, 70], offset: [-0.1, 0, -0.05], color: 'bone', surface: 'bone' },
      { shape: 'ball', feature: 'skulls', size: [0.09, 0.08, 0], raise: 0.03, offset: [-0.18, 0, 0.12], color: 'bone', surface: 'bone' },
      { shape: 'box', feature: 'blade', size: [0.012, 0.02, 0.3], raise: 0.03, turn: [0, 90], offset: [0.05, 0, -0.15], color: '#5a3a2a', surface: 'metal' },
    ],
    features: { ribs: 0.5, skulls: 0.3, blade: 0.25 },
  },
  candles: {
    ppm: 24,
    variants: 3,
    colors: { iron: ['@iron'], wax: ['#e8dcc0', '#d8c8a0'], flame: ['@ember'] },
    parts: [
      { shape: 'drum', align: true, size: [0.18, 0.05, 0], color: 'iron', surface: 'metal' },
      { shape: 'drum', align: true, size: [0.04, 0.85, 0], color: 'iron', surface: 'metal' },
      { shape: 'box', align: true, size: [0.24, 0.03, 0.04], raise: 0.86, color: 'iron', surface: 'metal' },
      { shape: 'drum', align: true, count: 3, spread: 0.4, size: [0.045, [0.12, 0.18], 0], raise: 0.9, color: 'wax', surface: 'smooth' },
      { shape: 'ball', align: true, count: 3, spread: 0.4, size: [0.03, 0.05, 0], raise: 1.06, color: 'flame', surface: 'glow' },
      // Wax run down the stand and pooled at its foot.
      { shape: 'drum', feature: 'drips', size: [0.012, [0.08, 0.2], 0], spread: 0.05, raise: [0.55, 0.75], color: 'wax', surface: 'smooth' },
      { shape: 'ball', feature: 'drips', size: [[0.12, 0.16], 0.02, 0], color: 'wax', surface: 'smooth' },
    ],
    features: { drips: 0.5 },
    build: { tall: [0.85, 1.15], wide: [0.9, 1.1] },
  },
  lectern: {
    ppm: 20,
    variants: 3,
    colors: { wood: ['@plank'], page: ['#d8ccaa', '#cabd98'], cover: ['#5a2a1a', '#2a3a5a'] },
    parts: [
      { shape: 'box', align: true, size: [0.2, 0.03, 0.2], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.05, 0.5, 0.05], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.2, 0.03, 0.26], raise: 1.02, lean: -20, color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.16, 0.02, 0.22], raise: 1.08, lean: -20, color: 'cover', surface: 'cloth' },
      { shape: 'box', align: true, size: [0.14, 0.012, 0.2], raise: 1.1, lean: -20, color: 'page', surface: 'cloth' },
    ],
  },
  altar: {
    ppm: 20,
    variants: 2,
    colors: { stone: ['@stone'], cloth: ['#5a1a1a', '#1a2a5a'], glow: ['@aether'], gold: ['@gold'] },
    parts: [
      { shape: 'box', align: true, size: [0.4, 0.45, 0.7], color: 'stone', surface: 'stone' },
      { shape: 'box', align: true, size: [0.44, 0.04, 0.74], raise: 0.9, color: 'stone', surface: 'stone' },
      { shape: 'box', align: true, size: [0.02, 0.3, 0.3], raise: 0.3, offset: [0.42, 0, 0], color: 'cloth', surface: 'cloth' },
      { shape: 'drum', align: true, size: [0.06, 0.12, 0], raise: 0.98, color: 'gold', surface: 'metal' },
      { shape: 'ball', align: true, size: [0.05, 0.05, 0], raise: 1.12, color: 'glow', surface: 'glow' },
    ],
  },
  weaponRack: {
    ppm: 20,
    variants: 3,
    colors: { wood: ['@plank'], iron: ['@iron'], haft: ['@haft'] },
    parts: [
      { shape: 'box', align: true, size: [0.12, 0.03, 0.45], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, count: 2, spread: 0.8, turn: 90, size: [0.04, 0.6, 0.04], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.05, 0.03, 0.45], raise: 1.1, color: 'wood', surface: 'wood' },
      { shape: 'drum', count: [3, 4], size: [0.018, [0.6, 0.7], 0], spread: [0.1, 0.35], lean: [-8, 8], raise: 0.05, color: 'haft', surface: 'wood', children: [
        { shape: 'cone', on: 'top', align: true, size: [0.035, 0.14, 0], color: 'iron', surface: 'metal' },
      ] },
    ],
  },
  // Emptied long ago: bare wood.
  weaponRackOpen: {
    ppm: 20,
    variants: 3,
    colors: { wood: ['@plank'] },
    parts: [
      { shape: 'box', align: true, size: [0.12, 0.03, 0.45], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, count: 2, spread: 0.8, turn: 90, size: [0.04, 0.6, 0.04], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.05, 0.03, 0.45], raise: 1.1, color: 'wood', surface: 'wood' },
    ],
  },
  lecternOpen: {
    ppm: 20,
    variants: 3,
    colors: { wood: ['@plank'] },
    parts: [
      { shape: 'box', align: true, size: [0.2, 0.03, 0.2], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.05, 0.5, 0.05], color: 'wood', surface: 'wood' },
      { shape: 'box', align: true, size: [0.2, 0.03, 0.26], raise: 1.02, lean: -20, color: 'wood', surface: 'wood' },
    ],
  },
  plateSpike: plate(['#9a9a9a', '#b0b0b0']),
  plateFrost: plate(['#80c8f0', '#a0d8ff']),
  plateGust: plate(['#c8e8d0', '#a8d8b8']),
  plateOil: plate(['#4a3a20', '#5a4828']),
};
