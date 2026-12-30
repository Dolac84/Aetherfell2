// Body states seen from outside as data rows: reeling from a blow, gliding, climbing, swimming, treading water, in the air, sidestepping, squared up to a foe, casting (left hand)
import type { PostureDef, Turn } from '../types';
import { CAST_POSTURES } from './castGestures';
import { ABOARD_POSTURES } from './posturesAboard';
import { DEED_POSTURES } from './posturesDeeds';

/**
 * Turns are [tilt, yaw, roll] as in content/moves.ts: tilt negative raises a hanging limb forward, 'off' is the left
 * (empty) arm and rolls out with negative values; a 'shin' tilts positive to bend the knee. Rows are tried in order.
 */
/** A cycle of keys started half way round: the other arm of a pair stroking in turn. */
const half = <T>(keys: readonly T[]): T[] => keys.map((_, i) => keys[(i + Math.floor(keys.length / 2)) % keys.length] as T);
const offOf = (keys: readonly Turn[]): Turn[] => keys.map(([t, y, r]) => [t, y, -r]);

const CRAWL: Turn[] = [[-170, 0, 10], [-130, 0, 20], [-60, 0, 26], [10, 0, 14], [-40, 0, 40], [-120, 0, 26]];
const CRAWL_FORE: Turn[] = [[-10, 0, 0], [-20, 0, 0], [-35, 0, 0], [-15, 0, 0], [-70, 0, 0], [-40, 0, 0]];
const REACH: Turn[] = [[-168, 0, 8], [-140, 0, 6], [-100, 0, 6], [-130, 0, 8]];
const REACH_FORE: Turn[] = [[-15, 0, 0], [-45, 0, 0], [-85, 0, 0], [-50, 0, 0]];

export const POSTURES: Readonly<Record<string, PostureDef>> = {
  // Astride a mount: thighs out and forward over its back, shins down its flanks, sitting tall (it does the walking).
  astride: {
    when: ['riding'],
    frames: 2,
    drive: 'time',
    pace: 1.4,
    roles: {
      leg: [[-64, 0, -24], [-62, 0, -24]],
      shin: [[68, 0, 0], [70, 0, 0]],
      torso: [[6, 0, 0], [4, 0, 0]],
    },
    rise: [-0.42, -0.41],
    hangs: true,
  },
  // Asleep: on its back, knees drawn up a little, an arm across its chest, the chest rising and falling slowly.
  asleep: {
    when: ['sleeping'],
    frames: 4,
    drive: 'time',
    pace: 4.5,
    roles: {
      leg: [[-40, 0, -4]],
      shin: [[74, 0, 0]],
      torso: [[0, 0, 0], [-2, 0, 0], [-3, 0, 0], [-1, 0, 0]],
      head: [[8, 14, 0], [7, 14, 0], [6, 14, 0], [7, 14, 0]],
      arm: [[-20, 0, -8]],
      fore: [[-70, 0, -30]],
      off: [[-4, 0, -10]],
      offFore: [[-12, 0, 0]],
    },
    tilt: [-88],
    at: 0.5,
    rise: [-1],
    beat: { at: 0.05, voice: 'snore', share: 0.35 },
  },
  // Staggered by a blow (hitstun): rocked back on its heels, chest and head thrown back, arms flung out to catch its balance.
  reel: {
    when: ['reeling'],
    frames: 2,
    drive: 'time',
    pace: 0.5,
    roles: {
      torso: [[-12, 6, 0], [-16, 8, 0]],
      head: [[-16, 0, 6], [-20, 0, 8]],
      arm: [[-40, 0, 32], [-52, 0, 38]],
      fore: [[-25, 0, 0], [-35, 0, 0]],
      off: [[-44, 0, -34], [-56, 0, -40]],
      offFore: [[-30, 0, 0], [-40, 0, 0]],
    },
    tilt: [-8, -10],
    at: 0.3,
  },
  // A four-legged body staggered: reared back onto its haunches, head flung up, forelegs braced out front.
  rear: {
    when: ['reeling'],
    frames: 2,
    drive: 'time',
    pace: 0.5,
    roles: {
      neck: [[-18, 0, 0], [-24, 0, 0]],
      foreleg: [[-22, 0, -8], [-26, 0, -8]],
      hindleg: [[12, 0, -6], [14, 0, -6]],
    },
    tilt: [-6, -8],
  },
  // Hanging under the glider: both hands up on its bar, body leaning into the air, legs trailing and swaying.
  glide: {
    when: ['gliding'],
    frames: 4,
    drive: 'time',
    pace: 1.8,
    roles: {
      arm: [[-160, 0, 14], [-163, 0, 12], [-160, 0, 14], [-157, 0, 16]],
      off: [[-160, 0, -14], [-157, 0, -16], [-160, 0, -14], [-163, 0, -12]],
      fore: [[-12, 0, 0]],
      offFore: [[-12, 0, 0]],
      leg: [[14, 0, -3], [18, 0, -5], [14, 0, -3], [10, 0, -2]],
      shin: [[22, 0, 0], [30, 0, 0], [22, 0, 0], [16, 0, 0]],
      head: [[-28, 0, 0]],
    },
    tilt: [38, 40, 38, 36],
    at: 0.8,
  },
  // On a chain or rope: hand over hand as it climbs, the legs stepping up in turn.
  climb: {
    when: ['climbing'],
    frames: 4,
    drive: 'height',
    pace: 0.9,
    roles: { arm: REACH, fore: REACH_FORE, off: offOf(half(REACH)), offFore: half(REACH_FORE), head: [[-14, 0, 0]] },
    stride: 1.6,
  },
  // Swimming along: lying forward in the water, arms stroking in turn, legs kicking.
  swim: {
    when: ['swimming', 'moving'],
    frames: 6,
    drive: 'time',
    pace: 1.3,
    roles: { arm: CRAWL, fore: CRAWL_FORE, off: offOf(half(CRAWL)), offFore: half(CRAWL_FORE), head: [[-55, 0, 0]], torso: [[0, 8, 0], [0, 4, 0], [0, -4, 0], [0, -8, 0], [0, -4, 0], [0, 4, 0]] },
    stride: 0.7,
    tilt: [72],
    at: 0.6,
    rise: [-0.35],
  },
  // Treading water: upright, arms sculling to and fro, legs pedalling slowly.
  tread: {
    when: ['swimming'],
    frames: 4,
    drive: 'time',
    pace: 1.6,
    roles: {
      arm: [[-55, -25, 38], [-60, 0, 44], [-55, 25, 38], [-50, 0, 32]],
      off: [[-55, -25, -38], [-50, 0, -32], [-55, 25, -38], [-60, 0, -44]],
      fore: [[-30, 0, 0]],
      offFore: [[-30, 0, 0]],
    },
    stride: 0.6,
    tilt: [8, 10, 8, 6],
    rise: [-0.05, -0.02, -0.05, -0.08],
  },
  // Begging goes before the plain kneel (content/posturesDeeds.ts).
  plead: DEED_POSTURES.plead as PostureDef,
  // Given up the fight: down on both knees, head bowed, both hands open and held out low, away from the body.
  kneel: {
    when: ['yielding'],
    unless: ['moving', 'swimming', 'airborne', 'climbing', 'gliding'],
    frames: 2,
    drive: 'time',
    pace: 2.2,
    roles: {
      leg: [[-6, 0, -7], [-3, 0, -7]],
      shin: [[92, 0, 0], [90, 0, 0]],
      torso: [[16, 0, 0], [18, 0, 0]],
      head: [[24, 0, 0], [26, 0, 0]],
      arm: [[-34, 0, 26], [-36, 0, 28]],
      fore: [[-30, 0, 0], [-34, 0, 0]],
      off: [[-34, 0, -26], [-36, 0, -28]],
      offFore: [[-30, 0, 0], [-34, 0, 0]],
    },
    rise: [-0.46, -0.45],
  },
  // Tied: wrists roped together before the belly, shoulders round, looking at the ground, on foot or standing.
  bound: {
    when: ['bound'],
    unless: ['swimming', 'airborne', 'climbing'],
    over: true,
    frames: 2,
    drive: 'time',
    pace: 2.6,
    roles: {
      arm: [[-22, 0, -14], [-24, 0, -14]],
      fore: [[-58, 0, -26], [-60, 0, -26]],
      off: [[-22, 0, 14], [-24, 0, 14]],
      offFore: [[-58, 0, 26], [-60, 0, 26]],
      torso: [[10, 0, 0], [12, 0, 0]],
      head: [[16, 0, 0], [18, 6, 0]],
    },
  },
  // Making off with a sack: bent under it, one fist at the shoulder holding its neck.
  laden: {
    when: ['laden'],
    unless: ['swimming', 'airborne', 'climbing', 'fighting', 'bound', 'yielding', 'riding'],
    over: true,
    frames: 2,
    drive: 'ground',
    pace: 1.1,
    roles: {
      off: [[-58, 0, 6], [-54, 0, 6]],
      offFore: [[-112, 0, 0], [-116, 0, 0]],
      torso: [[20, -4, 0], [24, 4, 0]],
      head: [[-14, 0, 0], [-16, 0, 0]],
    },
  },
  // Crouched and still: thighs up level, knees deep and apart, back bent over them, head up to look ahead.
  stoop: {
    when: ['crouching'],
    unless: ['moving', 'swimming', 'airborne', 'climbing', 'gliding'],
    frames: 2,
    drive: 'time',
    pace: 2.4,
    roles: {
      leg: [[-78, 0, -10], [-76, 0, -10]],
      shin: [[112, 0, 0], [110, 0, 0]],
      torso: [[28, 0, 0], [30, 0, 0]],
      head: [[-22, 0, 0], [-24, 0, 0]],
    },
    rise: [-0.5, -0.49],
  },
  // Creeping along crouched: the legs keep their stride, low and bent, the back hunched over them.
  // Lame: one long step on the good leg, then a short one with the weight pitched off the bad.
  limp: {
    when: ['moving', 'lame'],
    unless: ['swimming', 'airborne', 'climbing', 'gliding', 'riding', 'crouching'],
    frames: 4,
    drive: 'ground',
    pace: 1.15,
    roles: {
      torso: [[8, 0, 0], [20, 0, 9], [12, 0, 3], [7, 0, -2]],
      head: [[-4, 0, 0], [-12, 0, -5], [-7, 0, 0], [-4, 0, 0]],
      shin: [[8, 0, 0], [30, 0, 0], [18, 0, 0], [8, 0, 0]],
    },
    stride: 0.55,
    tilt: [3, 10, 6, 2],
    rise: [0, -0.07, -0.03, 0],
  },
  creep: {
    when: ['crouching', 'moving'],
    unless: ['swimming', 'airborne', 'climbing', 'gliding'],
    frames: 2,
    drive: 'ground',
    pace: 1.1,
    roles: {
      shin: [[70, 0, 0], [62, 0, 0]],
      torso: [[32, 0, 0], [30, 0, 0]],
      head: [[-24, 0, 0], [-22, 0, 0]],
    },
    stride: 0.6,
    rise: [-0.36, -0.4],
  },
  // In the air: knees tucked and arms up as it springs, opening out at the top, then arms out and legs reaching as it falls.
  jump: {
    when: ['airborne'],
    frames: 4,
    drive: 'rise',
    pace: 5,
    roles: {
      arm: [[-120, 0, 16], [-80, 0, 28], [-60, 0, 46], [-130, 0, 52]],
      off: [[-120, 0, -16], [-80, 0, -28], [-60, 0, -46], [-130, 0, -52]],
      fore: [[-50, 0, 0], [-35, 0, 0], [-20, 0, 0], [-15, 0, 0]],
      offFore: [[-50, 0, 0], [-35, 0, 0], [-20, 0, 0], [-15, 0, 0]],
      leg: [[-55, 0, 0], [-38, 0, -4], [-14, 0, -6], [4, 0, -8]],
      shin: [[75, 0, 0], [55, 0, 0], [26, 0, 0], [10, 0, 0]],
      torso: [[8, 0, 0], [4, 0, 0], [0, 0, 0], [-4, 0, 0]],
      head: [[-6, 0, 0], [0, 0, 0], [4, 0, 0], [-10, 0, 0]],
    },
  },
  // Stepping sideways while facing ahead (squared up to a foe, or a friend strafing): feet out and together in turn.
  sidestep: {
    when: ['moving', 'sidestep'],
    frames: 4,
    drive: 'ground',
    pace: 0.9,
    roles: {
      leg: [[-4, 0, -5], [-3, 0, -15], [-4, 0, -5], [-1, 0, 2]],
      shin: [[8, 0, 0], [20, 0, 0], [8, 0, 0], [4, 0, 0]],
      torso: [[4, 0, 0]],
    },
    tilt: [2],
  },
  // Out of breath: bent over the knees, back and head heaving with each gasp.
  winded: {
    when: ['winded'],
    unless: ['moving', 'swimming', 'airborne', 'climbing', 'gliding', 'riding', 'sleeping'],
    frames: 4,
    drive: 'time',
    pace: 0.95,
    roles: {
      leg: [[-20, 0, -8], [-23, 0, -8], [-22, 0, -8], [-19, 0, -8]],
      shin: [[34, 0, 0], [40, 0, 0], [38, 0, 0], [33, 0, 0]],
      torso: [[26, 0, 0], [40, 0, 0], [36, 0, 0], [22, 0, 0]],
      head: [[-22, 0, 0], [-6, 0, 0], [-10, 0, 0], [-26, 0, 0]],
    },
    tilt: [4, 6, 5, 3],
    at: 0.3,
    rise: [-0.02, -0.07, -0.05, 0],
    beat: { at: 0.75, voice: 'gasp', motes: { burst: 'breath', ahead: 0.45, up: 1.35 } },
  },
  // A beast out of breath: head hung low, neck and forelegs rocking as it pants.
  panting: {
    when: ['winded'],
    unless: ['moving', 'swimming', 'airborne', 'sleeping'],
    frames: 4,
    drive: 'time',
    pace: 0.6,
    roles: {
      neck: [[30, 0, 0], [38, 0, 0], [35, 0, 0], [27, 0, 0]],
      foreleg: [[-8, 0, -4], [-10, 0, -4], [-9, 0, -4], [-7, 0, -4]],
      hindleg: [[7, 0, -3], [9, 0, -3], [8, 0, -3], [6, 0, -3]],
    },
    tilt: [2, 5, 4, 1],
    beat: { at: 0.75, motes: { burst: 'breath', ahead: 0.6, up: 0.6 } },
  },
  // Squared up to a foe and standing: knees bent and apart, weight forward, chin down (the arms come from 'ready').
  stance: {
    when: ['fighting'],
    unless: ['moving', 'swimming', 'airborne'],
    frames: 2,
    drive: 'time',
    pace: 1.4,
    roles: {
      leg: [[-16, 0, -8], [-18, 0, -8]],
      shin: [[28, 0, 0], [32, 0, 0]],
      torso: [[10, 0, 0], [12, 0, 0]],
      head: [[-8, 0, 0], [-9, 0, 0]],
    },
    tilt: [3, 4],
    at: 0.3,
  },
  // A four-legged body squared up: forelegs braced out front, haunches set back, head and neck low.
  crouch: {
    when: ['fighting'],
    unless: ['moving', 'swimming', 'airborne'],
    frames: 2,
    drive: 'time',
    pace: 1.2,
    roles: {
      neck: [[24, 0, 0], [27, 0, 0]],
      foreleg: [[-14, 0, -5], [-15, 0, -5]],
      hindleg: [[14, 0, -4], [16, 0, -4]],
    },
    tilt: [6, 7],
  },
  // Working a spell with the left hand: each form its own way, then drawing one in the air.
  ...CAST_POSTURES,
  cast: {
    when: ['casting'],
    over: true,
    frames: 3,
    drive: 'time',
    pace: 0.6,
    roles: {
      off: [[-84, -10, -8], [-92, -16, -10], [-88, -12, -6]],
      offFore: [[-30, 0, 0], [-16, 0, 0], [-24, 0, 0]],
      torso: [[0, -12, 0], [0, -14, 0], [0, -12, 0]],
    },
  },
  // A horn at the lips: the weapon hand bringing it up, the chest filled, the head thrown back as it sounds.
  blow: {
    when: ['manning'],
    unless: ['swimming', 'airborne', 'climbing', 'reeling'],
    stance: 'blow',
    over: true,
    frames: 4,
    drive: 'time',
    pace: 2.4,
    roles: {
      arm: [[-70, 0, -18], [-98, 0, -22], [-104, 0, -22], [-96, 0, -20]],
      fore: [[-80, 0, -20], [-92, 0, -24], [-88, 0, -24], [-90, 0, -22]],
      off: [[-20, 0, -16], [-34, 0, -26], [-38, 0, -30], [-30, 0, -22]],
      offFore: [[-30, 0, 0], [-60, 0, 0], [-66, 0, 0], [-50, 0, 0]],
      torso: [[4, 0, 0], [-10, 0, 0], [-14, 0, 0], [-8, 0, 0]],
      head: [[2, 0, 0], [-16, 0, 0], [-22, 0, 0], [-14, 0, 0]],
    },
  },
  // Crying out at a foe: weapon flung up, chest open, chin out.
  shout: {
    when: ['shouting'],
    unless: ['swimming', 'airborne', 'climbing', 'reeling', 'casting'],
    over: true,
    frames: 3,
    drive: 'time',
    pace: 0.7,
    roles: {
      arm: [[-128, 0, 22], [-146, 0, 26], [-136, 0, 20]],
      fore: [[-34, 0, 0], [-20, 0, 0], [-30, 0, 0]],
      off: [[-30, 0, -34], [-40, 0, -42], [-34, 0, -36]],
      offFore: [[-50, 0, 0], [-40, 0, 0], [-50, 0, 0]],
      torso: [[-8, 0, 0], [-12, 0, 0], [-8, 0, 0]],
      head: [[-18, 0, 0], [-24, 0, 0], [-16, 0, 0]],
    },
  },
  // A beast letting its foe know: neck stretched low and shaking.
  snarl: {
    when: ['shouting'],
    unless: ['swimming', 'airborne', 'reeling'],
    over: true,
    frames: 4,
    drive: 'time',
    pace: 0.3,
    roles: { neck: [[34, 7, 0], [38, -7, 0], [32, 6, 0], [36, -6, 0]] },
  },
  // Squared up to a foe holding a weapon: elbow bent, the weapon at the waist angled up toward the foe; the empty
  // hand hangs loose, a little bent, ready to come up. Laid over standing or stepping.
  ready: {
    when: ['fighting'],
    over: true,
    frames: 1,
    drive: 'time',
    pace: 1,
    roles: {
      arm: [[-20, 0, 8]],
      fore: [[-70, 0, 0]],
      grip: [[45, 0, 0]],
      off: [[-16, 0, -12]],
      offFore: [[-60, 0, 0]],
    },
  },
  // Squared up bare-handed: both fists up before the chest, the lead one a little further out.
  fists: {
    when: ['fighting'],
    over: true,
    frames: 1,
    drive: 'time',
    pace: 1,
    roles: {
      arm: [[-22, 0, 10]],
      fore: [[-100, 0, 0]],
      off: [[-34, 0, -10]],
      offFore: [[-92, 0, 0]],
    },
  },
  // A beast squared up, standing or circling: head and neck held low toward the foe.
  prowl: {
    when: ['fighting'],
    over: true,
    frames: 1,
    drive: 'time',
    pace: 1,
    roles: { neck: [[22, 0, 0]] },
  },
  // At work on a recipe (a smith at the anvil, anyone at a bench): bent over it, the working arm rising and striking.
  work: {
    when: ['working'],
    over: true,
    frames: 3,
    drive: 'time',
    pace: 0.7,
    roles: {
      arm: [[-40, 0, 6], [-110, 0, 10], [-70, 0, 8]],
      fore: [[-50, 0, 0], [-20, 0, 0], [-60, 0, 0]],
      torso: [[14, 0, 0], [8, 0, 0], [16, 0, 0]],
      head: [[16, 0, 0]],
    },
  },
  // At a ship's fittings (content/posturesAboard.ts).
  ...ABOARD_POSTURES,
  // At a brief deed (content/posturesDeeds.ts).
  ...DEED_POSTURES,
  // Old age, laid over standing and walking: the back bent, chin forward, a hand on the stick that takes the weight.
  aged: {
    when: ['aged'],
    unless: ['fighting', 'swimming', 'airborne', 'climbing', 'riding', 'sleeping', 'manning', 'working', 'crouching', 'yielding', 'reeling'],
    over: true,
    frames: 4,
    drive: 'ground',
    pace: 0.9,
    roles: {
      torso: [[20, 2, 0], [22, 0, 0], [20, -2, 0], [22, 0, 0]],
      head: [[-10, 0, 0]],
      off: [[-46, 0, -4], [-36, 0, -4], [-30, 0, -4], [-38, 0, -4]],
      offFore: [[-14, 0, 0]],
    },
  },
  // One of yours who is not sure of you: arms folded tight, chin down, the face turned off to one side and back.
  doubting: {
    when: ['doubting'],
    unless: ['fighting', 'swimming', 'airborne', 'climbing', 'riding', 'sleeping', 'manning', 'working', 'crouching', 'yielding', 'reeling', 'casting'],
    over: true,
    frames: 4,
    drive: 'time',
    pace: 4,
    roles: {
      arm: [[-16, 0, -14]],
      fore: [[-78, 0, -58]],
      off: [[-22, 0, 14]],
      offFore: [[-76, 0, 58]],
      torso: [[4, -6, 0], [5, -6, 0], [4, -4, 0], [5, -6, 0]],
      head: [[12, -26, 0], [14, -30, 0], [8, -8, 0], [13, -28, 0]],
    },
  },
  // One who only does as told: shoulders up round the ears, hands held close, eyes on the ground.
  cowed: {
    when: ['cowed'],
    unless: ['fighting', 'swimming', 'airborne', 'climbing', 'riding', 'sleeping', 'manning', 'working', 'crouching', 'yielding', 'reeling', 'casting'],
    over: true,
    frames: 4,
    drive: 'time',
    pace: 1.6,
    roles: {
      arm: [[-24, 0, -20], [-26, 0, -20], [-24, 0, -20], [-27, 0, -21]],
      fore: [[-78, 0, -18]],
      off: [[-24, 0, 20], [-26, 0, 20], [-24, 0, 20], [-27, 0, 21]],
      offFore: [[-78, 0, 18]],
      torso: [[24, 0, 0], [26, 0, 0], [24, 0, 0], [27, 0, 0]],
      head: [[26, 0, 0], [28, 4, 0], [26, 0, 0], [28, -4, 0]],
    },
  },
};
