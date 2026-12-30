// Bells to ring, as art: the alarm bell on its post in every settlement's open, and the great bell of a bell tower; each hanging still and swung out (…On)
import type { ArtDef, ArtId, ArtPart } from '../types';

const COLORS: ArtDef['colors'] = { wood: ['@plank'], dark: ['#4a3826', '#3e2e20'], brass: ['@brass'], iron: ['@iron'], rope: ['#a08a5c', '#8c7850'] };

/** The bell itself about its yoke at `top`, mouth `r` across and `h` tall, leaning `lean` degrees. */
function bell(top: number, r: number, h: number, lean: number): ArtPart[] {
  const s = Math.sin((lean * Math.PI) / 180);
  const c = Math.cos((lean * Math.PI) / 180);
  const at = (down: number): [number, number, number] => [0, top - down * c, down * s];
  return [
    { shape: 'cone', at: at(h), roll: -lean, size: [r, h, r], color: 'brass', surface: 'metal' },
    { shape: 'drum', at: at(h), roll: -lean, size: [r * 1.08, h * 0.05, r * 1.08], color: 'brass', surface: 'metal' },
    { shape: 'ball', at: at(h * 1.02), size: [r * 0.22, r * 0.22, r * 0.22], color: 'iron', surface: 'metal' },
    { shape: 'box', at: at(h * 1.4), roll: -lean, size: [0.012, h * 0.4, 0.012], color: 'rope', surface: 'cloth' },
  ];
}

const post = (lean: number): ArtDef => ({
  ppm: 22,
  variants: 2,
  vary: 0.04,
  colors: COLORS,
  parts: [
    ...[-1, 1].map((s): ArtPart => ({ shape: 'box', at: [0, 1.05, s * 0.42], size: [0.06, 1.05, 0.06], color: 'wood', surface: 'wood' })),
    { shape: 'box', at: [0, 2.12, 0], size: [0.07, 0.06, 0.56], color: 'wood', surface: 'wood' },
    { shape: 'box', at: [0, 2.26, 0], size: [0.26, 0.03, 0.62], color: 'dark', surface: 'wood' },
    ...bell(2.02, 0.23, 0.5, lean),
  ],
});

const great = (lean: number): ArtDef => ({
  ppm: 20,
  variants: 1,
  colors: COLORS,
  parts: [
    ...[-1, 1].map((s): ArtPart => ({ shape: 'box', at: [0, 1.05, s * 0.72], size: [0.09, 1.05, 0.09], color: 'dark', surface: 'wood' })),
    { shape: 'box', at: [0, 2.1, 0], size: [0.1, 0.09, 0.82], color: 'dark', surface: 'wood' },
    ...bell(1.98, 0.52, 1.1, lean),
  ],
});

/** The watch's holding post: a squared oak trunk sunk in a stone footing, iron bands and rings to tie to, old rope ends about it. */
const HOLDING: ArtDef = {
  ppm: 24,
  variants: 3,
  vary: 0.05,
  colors: { ...COLORS, stone: ['#76726a', '#68645e'] },
  parts: [
    { shape: 'drum', at: [0, 0.09, 0], size: [[0.3, 0.34], 0.09, [0.3, 0.34]], color: 'stone', surface: 'stone' },
    { shape: 'box', at: [0, 0.98, 0], size: [0.12, 0.9, 0.12], color: 'dark', surface: 'wood' },
    { shape: 'cone', at: [0, 1.93, 0], size: [0.17, 0.08, 0.17], color: 'iron', surface: 'metal' },
    ...[0.62, 1.42].map((y): ArtPart => ({ shape: 'box', at: [0, y, 0], size: [0.135, 0.035, 0.135], color: 'iron', surface: 'metal' })),
    ...[-1, 1].flatMap((s): ArtPart[] => [
      { shape: 'ball', at: [0, 1.34, s * 0.17], size: [0.02, 0.07, 0.04], color: 'iron', surface: 'metal' },
      { shape: 'ball', at: [s * 0.17, 1.34, 0], size: [0.04, 0.07, 0.02], color: 'iron', surface: 'metal' },
    ]),
    { shape: 'drum', at: [0, 1.12, 0], size: [0.145, 0.05, 0.145], color: 'rope', surface: 'cloth' },
    { shape: 'box', at: [0.08, 0.86, 0.15], roll: 8, size: [0.014, 0.2, 0.014], color: 'rope', surface: 'cloth' },
  ],
};

/** A thief's sack slung over the shoulder, on a standing body (its shoulders at 1.4 m): fuller the more is in it. */
export const LOAD_ART: Record<ArtId, ArtDef> = {
  'load.sack': {
    ppm: 20,
    variants: 1,
    colors: {},
    parts: [
      { shape: 'ball', at: [-0.3, 1.18, -0.05], size: [0.2, 0.26, 0.22], tilt: -10, color: '#a08a62', surface: 'cloth' },
      { shape: 'ball', at: [-0.33, 1.0, -0.02], size: [0.18, 0.16, 0.2], color: '#927c56', surface: 'cloth' },
      { shape: 'cone', at: [-0.14, 1.46, -0.12], size: [0.07, 0.1, 0.07], tilt: 50, color: '#a08a62', surface: 'cloth' },
      { shape: 'drum', at: [-0.1, 1.44, -0.12], size: [0.045, 0.02, 0.045], tilt: 50, color: '#6e5a38', surface: 'cloth' },
    ],
  },
};

export const BELL_ART: Record<ArtId, ArtDef> = { holdingPost: HOLDING, ...LOAD_ART, alarmBell: post(0), alarmBellOn: post(24), towerBell: great(0), towerBellOn: great(16) };
