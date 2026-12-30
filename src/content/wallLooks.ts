// How each built or hewn surface varies over the world: its stains, moss and wear, how its stones and tiles are laid, reed on a roof (a surface names one as its `ground`)
import type { GroundLook, GroundPatch } from '../types/ground';
import type { RGB } from '../types/tiles';

/** Moss and dirt gathered between stones. */
const mossy = (share: number): GroundPatch => ({ size: 1.7, share, soft: 0.07, colour: [66, 84, 48], keep: 0.5, on: 'joints' });
/** Wide washes of one colour: rain, soot, sun. */
const wash = (colour: RGB, share: number, size = 3.4, keep = 0.85): GroundPatch => ({ size, share, soft: 0.13, colour, keep });
/** Spots with a ragged rim: lichen, damp, rust, worn places. */
const spots = (colour: RGB, share: number, size = 0.7, keep = 0.8): GroundPatch => ({ size, share, soft: 0.09, colour, keep });

export const WALL = {
  /** Rough stone in courses. */
  rubble: { lay: { style: 'coursed', jitter: 0.65, sunk: 0.8 }, patches: [wash([96, 94, 92], 0.3), wash([134, 129, 118], 0.26, 2.3), mossy(0.3), spots([142, 142, 122], 0.1, 0.5)] },
  /** Great squared blocks, dark. */
  blocks: { lay: { style: 'coursed', jitter: 0.2, sunk: 0.3 }, patches: [wash([44, 42, 42], 0.3, 3.8, 0.9), wash([92, 89, 86], 0.18, 2.1, 0.9), spots([70, 76, 62], 0.08, 0.6)] },
  /** Fine pale stone, streaked by rain. */
  dressed: { lay: { style: 'coursed', jitter: 0.08, sunk: 0.15 }, patches: [wash([174, 166, 146], 0.3, 3.7, 0.9), wash([206, 199, 182], 0.24, 2.4, 0.9), spots([142, 138, 122], 0.08, 0.8, 0.9)] },
  sandy: { lay: { style: 'coursed', jitter: 0.25, sunk: 0.4 }, patches: [wash([172, 134, 90], 0.3), wash([212, 178, 128], 0.24, 2.2), spots([140, 112, 82], 0.08, 0.8, 0.9)] },
  /** Stones long fallen out of true, green in every joint. */
  ruined: { lay: { style: 'coursed', jitter: 0.7, sunk: 1.8, missing: 0.03 }, patches: [wash([84, 86, 92], 0.32, 3.1), mossy(0.55), spots([76, 88, 62], 0.12, 1.1, 0.7), spots([136, 138, 128], 0.1, 0.5)] },
  /** Field stones as they came, every size. */
  field: { lay: { style: 'scattered', size: 8, jitter: 0.9, sunk: 1 }, patches: [wash([104, 98, 86], 0.3), mossy(0.5), spots([150, 146, 124], 0.12, 0.5)] },
  brickwork: { lay: { style: 'coursed', jitter: 0.06, sunk: 0.3 }, patches: [wash([118, 56, 44], 0.3, 3.2), wash([168, 92, 70], 0.22, 2.2), spots([172, 104, 84], 0.08, 0.9, 0.85), spots([84, 48, 42], 0.1, 0.7, 0.85)] },
  burnt: { lay: { style: 'coursed', jitter: 0.12, sunk: 0.5 }, patches: [wash([70, 40, 36], 0.34, 2.8), wash([160, 82, 52], 0.2, 1.8), spots([40, 28, 28], 0.14, 0.8, 0.65)] },
  tiles: { lay: { style: 'stacked', jitter: 0.04, sunk: 0.2 }, patches: [wash([140, 74, 52], 0.3), wash([184, 110, 78], 0.22, 2.1), spots([112, 88, 70], 0.1, 0.8, 0.85)] },
  /** Boards and beams gone grey in the weather. */
  boards: { patches: [wash([104, 84, 64], 0.3, 2.9), wash([84, 54, 34], 0.26, 1.9), spots([126, 98, 70], 0.1, 0.6, 0.9)] },
  darkBoards: { patches: [wash([68, 46, 32], 0.3, 2.9), wash([108, 78, 54], 0.22, 1.9), spots([62, 50, 42], 0.1, 0.7, 0.85)] },
  tarred: { patches: [wash([44, 34, 30], 0.3, 2.9), wash([86, 72, 62], 0.2, 1.9), spots([30, 25, 24], 0.12, 0.7, 0.75)] },
  /** Limewash over mud: stained, and fallen off here and there. */
  lime: { patches: [wash([182, 170, 138], 0.32, 3.1, 0.9), wash([214, 206, 184], 0.24, 1.9, 0.9), spots([158, 142, 112], 0.09, 0.9, 0.75)] },
  ochre: { patches: [wash([190, 148, 82], 0.32, 3.1, 0.9), wash([222, 188, 122], 0.24, 1.9, 0.9), spots([164, 128, 78], 0.09, 0.9, 0.75)] },
  rose: { patches: [wash([186, 134, 118], 0.32, 3.1, 0.9), wash([220, 178, 162], 0.24, 1.9, 0.9), spots([160, 116, 102], 0.09, 0.9, 0.75)] },
  mudwall: { patches: [wash([152, 126, 90], 0.32, 2.7, 0.9), wash([194, 170, 132], 0.22, 1.7, 0.9), spots([118, 92, 62], 0.1, 0.8, 0.7)] },
  /** Fired tiles, no two the same red, lichen where the rain lies. */
  clayTiles: { lay: { style: 'coursed', jitter: 0.3 }, patches: [wash([116, 56, 42], 0.32, 2.8), wash([172, 96, 66], 0.24, 1.8), spots([140, 112, 80], 0.07, 0.5), spots([84, 76, 48], 0.07, 0.9, 0.7)] },
  slates: { lay: { style: 'coursed', jitter: 0.3 }, patches: [wash([62, 70, 84], 0.32, 2.8), wash([98, 106, 116], 0.22, 1.8), spots([132, 134, 112], 0.08, 0.5), spots([76, 84, 70], 0.07, 0.9, 0.7)] },
  shakes: { lay: { style: 'coursed', jitter: 0.6 }, patches: [wash([98, 82, 68], 0.32, 2.8), wash([88, 58, 38], 0.24, 1.8), spots([78, 78, 52], 0.09, 0.9, 0.7)] },
  reed: { patches: [wash([140, 116, 70], 0.32, 2.9, 1), wash([190, 164, 98], 0.24, 1.8, 1), spots([92, 98, 56], 0.1, 0.9, 0.75)], blades: { long: 6, tall: 2.2, dense: 0.95, loose: 0.03, hang: true, tone: [44, 36, 18] } },
  cloth: { patches: [wash([192, 178, 146], 0.32, 3.6, 0.95), wash([226, 216, 190], 0.24, 2.3, 0.95), spots([174, 158, 128], 0.08, 0.9, 0.9)] },
  redCloth: { patches: [wash([112, 32, 28], 0.32, 3.6, 0.95), wash([158, 56, 46], 0.24, 2.3, 0.95), spots([92, 30, 28], 0.1, 0.9, 0.9)] },
  blueCloth: { patches: [wash([98, 120, 142], 0.32, 3.6, 0.95), wash([142, 160, 176], 0.24, 2.3, 0.95), spots([160, 170, 178], 0.08, 0.9, 0.9)] },
  verdigris: { patches: [wash([74, 128, 112], 0.32, 3), wash([122, 174, 150], 0.24, 1.8), spots([124, 82, 56], 0.09, 0.7)] },
  rusty: { patches: [wash([78, 58, 46], 0.3, 1.9), wash([44, 42, 42], 0.26, 2.6), spots([112, 62, 36], 0.14, 0.5)] },
  veined: { patches: [wash([206, 200, 194], 0.3, 3.6, 0.95), wash([236, 232, 224], 0.24, 2.2, 0.95)] },
  /** Rock as the pick or the water left it: dark hollows, pale shoulders. */
  hewn: { lay: { style: 'scattered', size: 16, jitter: 1, sunk: 2 }, patches: [wash([52, 43, 36], 0.32, 3.3), wash([92, 78, 64], 0.24, 2.1), spots([104, 62, 38], 0.1, 0.8)] },
  veins: { patches: [wash([46, 42, 42], 0.32, 3.3), wash([82, 74, 70], 0.22, 2.1), spots([150, 112, 62], 0.09, 0.6, 0.65)] },
  poured: { patches: [wash([98, 86, 72], 0.32, 2.8, 0.95), wash([152, 140, 122], 0.24, 1.8, 0.95), spots([134, 104, 74], 0.09, 0.9, 0.9)] },
  foliage: { patches: [wash([46, 78, 34], 0.34, 2.2, 1), wash([72, 108, 48], 0.26, 1.3, 1)] },
  shelf: { lay: { style: 'stacked', jitter: 0.8, sunk: 1.4 }, patches: [wash([74, 44, 54], 0.3, 0.35, 1), wash([72, 66, 44], 0.3, 0.3, 1), wash([128, 88, 52], 0.2, 0.32, 1)].map((p) => ({ ...p, on: 'stones' as const })) },
} satisfies Record<string, GroundLook>;
