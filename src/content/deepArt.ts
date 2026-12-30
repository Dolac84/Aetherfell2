// How life in the dark looks: the shellback on its feet and shut into a ball, the web spinner, what it hangs across a passage and what it wraps, and the caps that come up where something bled
import type { ArtDef, ArtId, ArtPart, Vec3 } from '../types';

const v = (f: number, u: number, s: number): Vec3 => [f, u, s];
const DEG = 180 / Math.PI;

/** A thin round limb from one spot to another. */
function strut(from: Vec3, to: Vec3, thick: number, color: string, more: Partial<ArtPart> = {}): ArtPart {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  return { shape: 'cone', at: from, size: v(thick, len, thick), color, tilt: Math.atan2(d[0], d[1]) * DEG, roll: Math.asin(d[2] / len) * DEG, ...more };
}

/** The same, as thick at its far end as at its near one. */
function rod(from: Vec3, to: Vec3, thick: number, color: string, more: Partial<ArtPart> = {}): ArtPart {
  return { ...strut(from, to, thick, color, more), shape: 'drum', at: v((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2), size: v(thick, Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / 2, thick) };
}

/** A shellback's plates from its shoulders to its rump: broad bands, each over the next. */
const PLATES: ArtPart[] = [-0.36, -0.22, -0.07, 0.09, 0.24].map((f, i) => {
  const big = [0.78, 0.94, 1, 0.95, 0.8][i];
  return { shape: 'ball', at: v(f, 0.46 * (0.88 + big * 0.12), 0), size: v(0.15, 0.27 * big, 0.36 * big), color: i % 2 ? 'plate' : 'rim', surface: 'shell', shade: 0.08, parent: 'body', id: `plate${i}` };
});

/** One of a spinner's legs on the left: out and up to a knee above its back, then down to a point. */
function spinnerLeg(i: number, hip: Vec3, knee: Vec3, foot: Vec3, phase: number): ArtPart[] {
  return [
    rod(hip, knee, 0.034, 'leg', { id: `leg${i}`, pivot: hip, mirror: true, stride: { swing: 13, phase, lift: 0.05 }, surface: 'fur' }),
    { shape: 'ball', at: knee, size: v(0.046, 0.046, 0.046), color: 'joint', parent: `leg${i}`, mirror: true },
    strut(knee, foot, 0.044, 'shin', { parent: `leg${i}`, mirror: true }),
  ];
}

/** Strands of a web: spokes out from its middle to the walls, and rings strung slack between them. It hangs across its own facing. */
const SPOKES = 11;
const spoke = (i: number, r: number): Vec3 => {
  const a = (i / SPOKES) * Math.PI * 2 + 0.2;
  const wide = 1.35 + 0.18 * Math.sin(i * 2.3);
  const high = 0.92 + 0.1 * Math.cos(i * 1.7);
  return v(0.03 * Math.sin(i * 3.1), 0.98 + Math.sin(a) * high * r, Math.cos(a) * wide * r);
};
const WEB: ArtPart[] = [
  ...Array.from({ length: SPOKES }, (_, i) => strut(v(0, 0.98, 0), spoke(i, 1), 0.012, 'thread', { shape: 'cone' })),
  ...[0.24, 0.42, 0.6, 0.78, 0.94].flatMap((r) => Array.from({ length: SPOKES }, (_, i) => {
    const [a, b] = [spoke(i, r), spoke((i + 1) % SPOKES, r)];
    return strut(a, b, 0.009, 'thread');
  })),
  // Drops and husks caught in it, so it shows in lamplight before you are in it.
  ...Array.from({ length: 9 }, (_, i): ArtPart => ({ shape: 'ball', at: spoke(i, [0.42, 0.78, 0.6][i % 3]), size: v(0.018, 0.018, 0.018), color: 'dew', surface: 'glow' })),
  { shape: 'ball', at: v(0, 0.55, 0.42), size: v(0.05, 0.08, 0.05), color: 'husk' },
  { shape: 'ball', at: v(0, 1.3, -0.5), size: v(0.035, 0.05, 0.035), color: 'husk' },
];

export const DEEP_ART: Record<ArtId, ArtDef> = {
  /** Low and broad: banded plates over a soft grey body, a blunt snout to the ground, short digging feet. */
  shellback: {
    ppm: 24,
    colors: {
      plate: ['#5c6e78', '#6a6a60', '#54705e'],
      rim: ['#86969a', '#948c78', '#7c9684'],
      skin: ['#8a7c70', '#7c7068'],
      claw: ['#d2c6a8'],
      snout: ['#b09284', '#a08478'],
      eye: ['#120e0c'],
      moss: ['#79c49a'],
    },
    build: { tall: [0.88, 1.08], wide: [0.9, 1.14] },
    vary: 0.12,
    gait: { stride: 0.7, bounce: 0.02, sway: 4 },
    attack: { lean: -8, lunge: 0.35 },
    parts: [
      { shape: 'ball', id: 'body', at: v(-0.04, 0.38, 0), size: v(0.44, 0.22, 0.29), color: 'skin', surface: 'hide', act: 'torso', breath: 0.03 },
      ...PLATES,
      // The skirt of small plates low down its sides.
      { shape: 'drum', at: v(-0.04, 0.36, 0.3), size: v(0.36, 0.06, 0.04), color: 'rim', surface: 'shell', mirror: true, parent: 'body' },
      // A few glowing caps have taken root along its back.
      { shape: 'ball', at: v(-0.28, 0.72, 0.09), size: v(0.045, 0.025, 0.045), color: 'moss', surface: 'glow', parent: 'body' },
      { shape: 'ball', at: v(-0.12, 0.745, -0.1), size: v(0.035, 0.022, 0.035), color: 'moss', surface: 'glow', parent: 'body' },
      { shape: 'ball', at: v(0.06, 0.745, 0.06), size: v(0.03, 0.02, 0.03), color: 'moss', surface: 'glow', parent: 'body' },
      { shape: 'ball', id: 'neck', at: v(0.38, 0.36, 0), size: v(0.13, 0.12, 0.13), color: 'skin', surface: 'hide', act: 'neck', pivot: v(0.3, 0.4, 0), idle: 9 },
      { shape: 'ball', id: 'head', parent: 'neck', at: v(0.52, 0.29, 0), size: v(0.14, 0.1, 0.1), color: 'skin', surface: 'hide', act: 'head', pivot: v(0.42, 0.34, 0) },
      { shape: 'ball', parent: 'head', at: v(0.5, 0.365, 0), size: v(0.12, 0.05, 0.1), color: 'plate', surface: 'shell' },
      { shape: 'cone', parent: 'head', at: v(0.6, 0.27, 0), size: v(0.06, 0.13, 0.06), color: 'snout', tilt: 112 },
      { shape: 'ball', parent: 'head', at: v(0.72, 0.22, 0), size: v(0.03, 0.028, 0.035), color: 'eye' },
      { shape: 'ball', parent: 'head', at: v(0.58, 0.33, 0.085), size: v(0.018, 0.02, 0.014), color: 'eye', mirror: true },
      { shape: 'cone', parent: 'head', at: v(0.44, 0.38, 0.09), size: v(0.035, 0.1, 0.015), color: 'snout', roll: 34, tilt: -20, mirror: true },
      { shape: 'drum', at: v(0.24, 0.14, 0.2), size: v(0.07, 0.14, 0.065), color: 'skin', surface: 'hide', mirror: true, pivot: v(0.24, 0.28, 0.2), stride: { swing: 24, phase: 0, lift: 0.03 }, id: 'fore' },
      { shape: 'ball', at: v(0.29, 0.03, 0.2), size: v(0.08, 0.03, 0.06), color: 'claw', mirror: true, parent: 'fore' },
      { shape: 'drum', at: v(-0.28, 0.14, 0.2), size: v(0.08, 0.14, 0.075), color: 'skin', surface: 'hide', mirror: true, pivot: v(-0.28, 0.28, 0.2), stride: { swing: 24, phase: 0.5, lift: 0.03 }, id: 'hind' },
      { shape: 'ball', at: v(-0.23, 0.03, 0.2), size: v(0.08, 0.03, 0.06), color: 'claw', mirror: true, parent: 'hind' },
      { shape: 'cone', at: v(-0.44, 0.38, 0), size: v(0.07, 0.3, 0.07), color: 'rim', surface: 'shell', tilt: -118, idle: 5, pivot: v(-0.44, 0.38, 0) },
    ],
  },
  /** Shut: a ball of plates with the seam where nose met tail, and nothing soft showing. */
  shellbackCurled: {
    ppm: 24,
    colors: { plate: ['#5c6e78', '#6a6a60', '#54705e'], rim: ['#86969a', '#948c78', '#7c9684'], seam: ['#201c1a'], moss: ['#79c49a'] },
    vary: 0.12,
    parts: [
      { shape: 'ball', at: v(0, 0.36, 0), size: v(0.37, 0.35, 0.33), color: 'seam', act: 'torso' },
      ...Array.from({ length: 8 }, (_, i): ArtPart => {
        const a = (i / 8) * 300 - 60;
        const r = a / DEG;
        return { shape: 'ball', at: v(Math.sin(r) * 0.17, 0.36 + Math.cos(r) * 0.17, 0), size: v(0.15, 0.225, 0.34), color: i % 2 ? 'plate' : 'rim', surface: 'shell', tilt: a, shade: 0.08 };
      }),
      { shape: 'ball', at: v(-0.12, 0.74, 0.1), size: v(0.045, 0.025, 0.045), color: 'moss', surface: 'glow' },
      { shape: 'ball', at: v(0.03, 0.755, -0.06), size: v(0.032, 0.02, 0.032), color: 'moss', surface: 'glow' },
    ],
  },
  /** Knee high in the body and man wide in the legs: a pale swollen abdomen, a dark fore part with a row of eyes that throw your lamp back at you. */
  webSpinner: {
    ppm: 24,
    colors: {
      back: ['#3e3640', '#3a3a34', '#4a3630'],
      belly: ['#a89c94', '#988e80', '#b0a08c'],
      mark: ['#d8cfc4', '#c8b088'],
      leg: ['#4a4048', '#46443a', '#543e36'],
      shin: ['#7c6e70', '#76705c', '#86685a'],
      joint: ['#c0b2a8'],
      fang: ['#1a1212'],
      eye: ['#ffb060', '#c8f08a'],
    },
    build: { tall: [0.85, 1.1], wide: [0.88, 1.15] },
    vary: 0.12,
    gait: { stride: 1.1, bounce: 0.03, sway: 2 },
    attack: { lean: -16, lunge: 0.5 },
    parts: [
      { shape: 'ball', id: 'fore', at: v(0.16, 0.42, 0), size: v(0.2, 0.13, 0.17), color: 'back', surface: 'fur', act: 'torso', breath: 0.035 },
      { shape: 'ball', id: 'aft', at: v(-0.3, 0.52, 0), size: v(0.33, 0.27, 0.28), color: 'belly', surface: 'fur', parent: 'fore', pivot: v(-0.04, 0.44, 0), idle: 3 },
      { shape: 'ball', parent: 'aft', at: v(-0.32, 0.63, 0), size: v(0.27, 0.18, 0.2), color: 'back', surface: 'fur' },
      ...[-0.16, -0.3, -0.44].map((f, i): ArtPart => ({ shape: 'ball', parent: 'aft', at: v(f, 0.79 - i * i * 0.022, 0), size: v(0.05, 0.03, 0.1 - i * 0.022), color: 'mark', surface: 'fur' })),
      { shape: 'cone', parent: 'aft', at: v(-0.58, 0.47, 0), size: v(0.05, 0.12, 0.05), color: 'mark', tilt: -118 },
      { shape: 'ball', id: 'head', parent: 'fore', at: v(0.35, 0.42, 0), size: v(0.1, 0.1, 0.11), color: 'back', surface: 'fur', act: 'head', pivot: v(0.27, 0.42, 0) },
      { shape: 'ball', parent: 'head', at: v(0.435, 0.455, 0.035), size: v(0.024, 0.026, 0.024), color: 'eye', surface: 'glow', mirror: true },
      { shape: 'ball', parent: 'head', at: v(0.405, 0.485, 0.075), size: v(0.017, 0.018, 0.017), color: 'eye', surface: 'glow', mirror: true },
      { shape: 'ball', parent: 'head', at: v(0.37, 0.51, 0.045), size: v(0.013, 0.013, 0.013), color: 'eye', surface: 'glow', mirror: true },
      strut(v(0.42, 0.38, 0.045), v(0.52, 0.24, 0.02), 0.026, 'fang', { parent: 'head', mirror: true, surface: 'smooth' }),
      strut(v(0.4, 0.4, 0.09), v(0.6, 0.3, 0.13), 0.02, 'shin', { parent: 'head', mirror: true, idle: 10, pivot: v(0.4, 0.4, 0.09) }),
      ...spinnerLeg(0, v(0.25, 0.42, 0.12), v(0.55, 0.74, 0.4), v(0.86, 0.01, 0.58), 0),
      ...spinnerLeg(1, v(0.18, 0.42, 0.15), v(0.27, 0.8, 0.52), v(0.4, 0.01, 0.86), 0.5),
      ...spinnerLeg(2, v(0.08, 0.42, 0.15), v(-0.08, 0.8, 0.52), v(-0.2, 0.01, 0.86), 0.12),
      ...spinnerLeg(3, v(0.02, 0.43, 0.13), v(-0.4, 0.76, 0.44), v(-0.76, 0.01, 0.66), 0.62),
    ],
  },
  web: { ppm: 24, colors: { thread: ['#c4ccd6', '#b4bcc8'], dew: ['#8fa4ba'], husk: ['#6e665e'] }, parts: WEB },
  /** What it wraps up and puts by: a hung bundle the length of whatever is in there. */
  cocoon: {
    ppm: 24,
    colors: { silk: ['#c8c8c6', '#b8b4ac'], band: ['#e2e2e0', '#d6d0c6'], stuck: ['#5a5048'] },
    vary: 0.18,
    parts: [
      { shape: 'ball', at: v(0, 0.36, 0), size: v(0.2, 0.36, 0.21), color: 'silk', surface: 'cloth' },
      ...[0.12, 0.26, 0.4, 0.54].map((u, i): ArtPart => ({ shape: 'drum', at: v(0, u, 0), size: v([0.165, 0.198, 0.202, 0.18][i], 0.022, [0.175, 0.208, 0.21, 0.188][i]), color: 'band', surface: 'cloth', tilt: [14, -12, 16, -10][i], roll: [-8, 12, -10, 8][i] })),
      { shape: 'cone', at: v(0, 0.66, 0), size: v(0.05, 0.22, 0.05), color: 'band', surface: 'cloth' },
      ...[[0.3, 0.2], [0.24, -0.26], [-0.28, 0.16], [-0.24, -0.24]].map(([f, s]) => strut(v(f * 0.45, 0.34, s * 0.45), v(f * 1.2, 0, s * 1.2), 0.012, 'band')),
      { shape: 'ball', at: v(0.17, 0.5, 0.05), size: v(0.045, 0.06, 0.04), color: 'stuck' },
    ],
  },
  /** Where something bled: thin stems, tall pointed caps that give a cold green light of their own. */
  graveCaps: {
    still: true,
    ppm: 18,
    colors: { cap: ['#7ae0a8', '#8ae8c0', '#68cc90'], stem: ['#c8d8c8', '#b4c8ba'], gill: ['#2e4a3c'] },
    views: 1,
    variants: 6,
    vary: 0.25,
    parts: [
      {
        shape: 'cone',
        count: [4, 7],
        size: [[0.018, 0.028], [0.16, 0.42], 0],
        spread: [0.04, 0.36],
        lean: [0, 14],
        color: 'stem',
        children: [
          { shape: 'cone', size: [[0.055, 0.085], [0.1, 0.17], 0], lift: -0.04, color: 'cap', surface: 'glow' },
          { shape: 'drum', size: [[0.05, 0.075], [0.008, 0.012], 0], lift: -0.045, color: 'gill' },
        ],
      },
    ],
  },
};
