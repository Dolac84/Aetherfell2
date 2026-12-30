// How people look at brief deeds as data rows (Actor.act, by stance): digging, dousing, sowing, hammering, reaching in, eating, holding each other, mourning, binding a wound, begging, squaring up to speak, clapping, dancing, playing, stretching; each with the beat its sound and motes fall on
import type { PostureDef, Turn } from '../types';

const STILL = ['moving', 'fighting', 'swimming', 'airborne', 'climbing', 'reeling'] as const;
const deed = (stance: string, p: Omit<PostureDef, 'when' | 'unless' | 'stance' | 'drive'>): PostureDef => ({ when: ['manning'], unless: STILL, stance, drive: 'time', ...p });
const left = (keys: readonly Turn[]): Turn[] => keys.map(([t, y, r]) => [t, -y, -r]);

const HUG: Turn[] = [[-78, 0, -14], [-80, 0, -15], [-82, 0, -16], [-80, 0, -15]];
const HUG_FORE: Turn[] = [[-26, 0, -34], [-26, 0, -36], [-28, 0, -38], [-26, 0, -36]];
const CLAP: Turn[] = [[-48, 0, 46], [-66, 0, -6], [-52, 0, 26]];
const CLAP_FORE: Turn[] = [[-62, 0, 6], [-38, 0, -26], [-52, 0, -8]];
const HOP: Turn[] = [[-30, 0, 30], [-120, 0, 40], [-150, 0, 34], [-60, 0, 36]];

/** Turns as in content/postures.ts; `beat.at` is the share of the cycle its stroke falls at. */
export const DEED_POSTURES: Readonly<Record<string, PostureDef>> = {
  // Both hands on the haft: driven down in front, leant on, and the earth heaved up and over the shoulder.
  dig: deed('dig', {
    frames: 6,
    pace: 1.8,
    roles: {
      arm: [[-62, 0, -10], [-34, 0, -10], [-24, 0, -10], [-48, 10, -8], [-92, 34, 0], [-80, 14, -6]],
      fore: [[-52, 0, 0], [-28, 0, 0], [-34, 0, 0], [-40, 0, 0], [-46, 0, 0], [-56, 0, 0]],
      grip: [[104, 0, 0], [92, 0, 0], [84, 0, 0], [84, 0, 0], [112, 0, 0], [118, 0, 0]],
      off: [[-66, 0, 12], [-44, 0, 14], [-34, 0, 14], [-56, 10, 12], [-88, 34, 8], [-82, 14, 12]],
      offFore: [[-36, 0, 0], [-16, 0, 0], [-20, 0, 0], [-28, 0, 0], [-34, 0, 0], [-40, 0, 0]],
      torso: [[14, 0, 0], [32, 0, 0], [36, 0, 0], [26, 14, 0], [8, 30, 0], [8, 10, 0]],
      head: [[10, 0, 0], [6, 0, 0], [6, 0, 0], [6, 0, 0], [2, 0, 0], [6, 0, 0]],
      leg: [[-18, 0, -7], [-30, 0, -7], [-32, 0, -7], [-22, 0, -7], [-12, 0, -7], [-14, 0, -7]],
      shin: [[24, 0, 0], [42, 0, 0], [44, 0, 0], [30, 0, 0], [16, 0, 0], [18, 0, 0]],
    },
    rise: [-0.02, -0.07, -0.08, -0.04, -0.01, -0.01],
    beat: { at: 0.17, sound: { hit: 'earth', strength: 0.5, mass: 30, weapon: 'cut' }, motes: { burst: 'clods', ahead: 0.7, up: 0.35 } },
  }),
  // A four-legged beast that means to charge: head down, one forefoot tearing at the ground.
  paw: deed('paw', {
    frames: 4,
    pace: 0.8,
    roles: {
      neck: [[30, 0, 0], [34, 0, 0], [26, 6, 0], [30, -6, 0]],
      foreleg: [[-34, 0, -4], [-46, 0, -4], [10, 0, -4], [24, 0, -4]],
      hindleg: [[14, 0, -4], [16, 0, -4], [12, 0, -4], [14, 0, -4]],
    },
    tilt: [5, 7, 8, 6],
    beat: { at: 0.6, sound: { hit: 'earth', strength: 0.45, mass: 24, weapon: 'cut' }, motes: { burst: 'clods', ahead: 0.5, up: 0.1 } },
  }),
  // Up on its hind legs, forepaws hanging, swaying: as big as it can make itself.
  rear: deed('rear', {
    frames: 4,
    pace: 1.8,
    roles: {
      neck: [[34, 0, 0], [30, 8, 0], [34, 0, 0], [30, -8, 0]],
      foreleg: [[-26, 0, -8], [-34, 0, -10], [-24, 0, -8], [-36, 0, -10]],
      hindleg: [[52, 0, -8], [50, 0, -8], [52, 0, -8], [50, 0, -8]],
    },
    tilt: [-56, -60, -56, -60],
    at: 0.4,
    rise: [0.17],
    beat: { at: 0.4, sound: { hit: 'cloth', strength: 0.2, mass: 30 } },
  }),
  // Down on one knee by somebody, both arms under theirs, then heaving them up.
  uplift: deed('uplift', {
    frames: 4,
    pace: 1.6,
    roles: {
      leg: [[-84, 0, -8], [-86, 0, -8], [-70, 0, -8], [-78, 0, -8]],
      shin: [[96, 0, 0], [98, 0, 0], [84, 0, 0], [90, 0, 0]],
      torso: [[34, 0, 0], [44, 0, 0], [20, 0, 0], [26, 0, 0]],
      head: [[14, 0, 0], [18, 0, 0], [-6, 0, 0], [6, 0, 0]],
      arm: [[-52, 0, 12], [-44, 0, 10], [-74, 0, 12], [-64, 0, 12]],
      fore: [[-24, 0, 0], [-30, 0, 0], [-52, 0, 0], [-40, 0, 0]],
      off: [[-52, 0, -12], [-44, 0, -10], [-74, 0, -12], [-64, 0, -12]],
      offFore: [[-24, 0, 0], [-30, 0, 0], [-52, 0, 0], [-40, 0, 0]],
    },
    rise: [-0.46, -0.48, -0.34, -0.4],
    beat: { at: 0.6, sound: { hit: 'cloth', strength: 0.4, mass: 20 } },
  }),
  // A full bucket swung back low and its water flung out.
  toss: deed('toss', {
    frames: 5,
    pace: 1,
    roles: {
      arm: [[24, 0, 8], [40, 0, 10], [-30, 0, 6], [-94, 0, 4], [-60, 0, 6]],
      fore: [[-12, 0, 0], [-6, 0, 0], [-20, 0, 0], [-10, 0, 0], [-24, 0, 0]],
      off: [[10, 0, 14], [10, 0, 16], [-40, 0, 12], [-90, 0, 10], [-56, 0, 10]],
      offFore: [[-46, 0, 0], [-48, 0, 0], [-36, 0, 0], [-18, 0, 0], [-30, 0, 0]],
      torso: [[14, -26, 0], [16, -34, 0], [10, -6, 0], [4, 16, 0], [6, 6, 0]],
      leg: [[-16, 0, -8], [-20, 0, -8], [-14, 0, -8], [-8, 0, -8], [-10, 0, -8]],
      shin: [[24, 0, 0], [28, 0, 0], [18, 0, 0], [10, 0, 0], [14, 0, 0]],
    },
    beat: { at: 0.5, voice: 'effort' },
  }),
  // Bent over a well's rim or the water's edge, a bucket let down and drawn up full.
  dip: deed('dip', {
    frames: 4,
    pace: 1.1,
    roles: {
      arm: [[-46, 0, 4], [-30, 0, 4], [-28, 0, 4], [-52, 0, 4]],
      fore: [[-20, 0, 0], [-4, 0, 0], [-6, 0, 0], [-44, 0, 0]],
      off: [[-50, 0, -8], [-46, 0, -8], [-46, 0, -8], [-50, 0, -8]],
      offFore: [[-24, 0, 0]],
      torso: [[34, 0, 0], [52, 0, 0], [50, 0, 0], [26, 0, 0]],
      head: [[-8, 0, 0]],
      leg: [[-20, 0, -8], [-34, 0, -8], [-32, 0, -8], [-14, 0, -8]],
      shin: [[28, 0, 0], [46, 0, 0], [44, 0, 0], [20, 0, 0]],
    },
    beat: { at: 0.5, sound: { hit: 'water', strength: 0.5, mass: 8 } },
  }),
  // No bucket to hand: earth kicked and scooped over the flames with both hands.
  smother: deed('smother', {
    frames: 4,
    pace: 0.8,
    roles: {
      arm: [[-24, 0, 8], [-14, 0, 6], [-70, 0, 10], [-96, 0, 14]],
      fore: [[-14, 0, 0], [-10, 0, 0], [-30, 0, 0], [-10, 0, 0]],
      off: left([[-24, 0, 8], [-14, 0, 6], [-70, 0, 10], [-96, 0, 14]]),
      offFore: [[-14, 0, 0], [-10, 0, 0], [-30, 0, 0], [-10, 0, 0]],
      torso: [[48, 0, 0], [56, 0, 0], [28, 0, 0], [10, 0, 0]],
      leg: [[-36, 0, -8], [-44, 0, -8], [-22, 0, -8], [-10, 0, -8]],
      shin: [[52, 0, 0], [62, 0, 0], [30, 0, 0], [14, 0, 0]],
    },
    rise: [-0.12, -0.16, -0.05, 0],
    beat: { at: 0.6, sound: { hit: 'earth', strength: 0.3, mass: 6 }, motes: { burst: 'clods', ahead: 0.8, up: 0.9 } },
  }),
  // Seed from the fist cast in a wide sweep across the front, the pouch held at the hip.
  sow: deed('sow', {
    frames: 5,
    pace: 1.4,
    roles: {
      arm: [[-30, 30, -12], [-48, 40, -14], [-66, 0, 8], [-58, -40, 34], [-28, -10, 14]],
      fore: [[-70, 0, 0], [-60, 0, 0], [-20, 0, 0], [-8, 0, 0], [-50, 0, 0]],
      off: [[-20, 0, -4]],
      offFore: [[-84, 0, 24]],
      torso: [[10, 12, 0], [12, 16, 0], [14, 0, 0], [12, -18, 0], [10, -4, 0]],
      head: [[16, 0, 0]],
    },
    beat: { at: 0.45, sound: { hit: 'sand', strength: 0.16, mass: 2 }, motes: { burst: 'seeds', ahead: 0.7, up: 1 } },
  }),
  // Holding the piece up with one hand and knocking it home with the other.
  hammer: deed('hammer', {
    frames: 4,
    pace: 0.75,
    roles: {
      arm: [[-74, 0, 4], [-128, 0, 14], [-116, 0, 12], [-84, 0, 6]],
      fore: [[-34, 0, 0], [-66, 0, 0], [-50, 0, 0], [-20, 0, 0]],
      off: [[-84, 0, 6]],
      offFore: [[-22, 0, 0]],
      torso: [[8, 0, 0], [2, -8, 0], [4, -4, 0], [10, 4, 0]],
      head: [[4, 0, 0]],
    },
    beat: { at: 0, sound: { hit: 'wood', strength: 0.42, mass: 40, weapon: 'blunt' }, motes: { burst: 'workDust', ahead: 0.65, up: 1.25 } },
  }),
  // Bent over a chest or barrel, an arm in to the elbow and the other on the lid.
  reach: deed('reach', {
    frames: 4,
    pace: 1.2,
    roles: {
      arm: [[-50, 0, 0], [-34, 0, 4], [-26, 0, -4], [-46, 0, 0]],
      fore: [[-20, 0, 0], [-8, 0, 0], [-14, 0, 0], [-40, 0, 0]],
      off: [[-72, 0, -10], [-78, 0, -10], [-78, 0, -10], [-72, 0, -10]],
      offFore: [[-20, 0, 0]],
      torso: [[26, 0, 0], [40, 0, 0], [42, 0, 0], [28, 0, 0]],
      head: [[4, 0, 0]],
      leg: [[-14, 0, -6], [-22, 0, -6], [-22, 0, -6], [-14, 0, -6]],
      shin: [[20, 0, 0], [32, 0, 0], [32, 0, 0], [20, 0, 0]],
    },
    beat: { at: 0.45, sound: { hit: 'cloth', strength: 0.3, mass: 4 } },
  }),
  // A hand put out to something and drawn back with it: an item, a latch, a lever.
  grasp: {
    when: ['manning'],
    unless: ['fighting', 'swimming', 'climbing', 'reeling', 'casting', 'working'],
    stance: 'grasp',
    over: true,
    drive: 'time',
    frames: 4,
    pace: 0.6,
    roles: {
      off: [[-52, 0, 4], [-74, 0, 6], [-58, 0, 6], [-30, 0, 4]],
      offFore: [[-14, 0, 0], [-4, 0, 0], [-48, 0, 6], [-70, 0, 8]],
      torso: [[10, 6, 0], [18, 10, 0], [6, 2, 0], [0, 0, 0]],
      head: [[4, 0, 0], [8, 0, 0], [2, 0, 0], [0, 0, 0]],
    },
  },
  // Food or a cup brought up to the mouth, the head tipping to it.
  eat: {
    when: ['manning'],
    unless: ['fighting', 'swimming', 'climbing', 'reeling', 'casting', 'working'],
    stance: 'eat',
    over: true,
    drive: 'time',
    frames: 4,
    pace: 0.9,
    roles: {
      off: [[-30, 0, 4], [-56, 0, 10], [-60, 0, 12], [-40, 0, 6]],
      offFore: [[-70, 0, 10], [-122, 0, 22], [-126, 0, 24], [-92, 0, 14]],
      head: [[4, 0, 0], [-6, 0, 0], [8, 0, 0], [6, 0, 0]],
    },
    beat: { at: 0.4 },
  },
  // Something held out to another in the open hand, a little bow with it.
  offer: deed('offer', {
    frames: 4,
    pace: 1.6,
    roles: {
      arm: [[-30, 0, 4], [-66, 0, 2], [-74, 0, 0], [-64, 0, 2]],
      fore: [[-50, 0, 0], [-24, 0, 0], [-14, 0, 0], [-26, 0, 0]],
      off: [[-10, 0, -8]],
      offFore: [[-24, 0, 0]],
      torso: [[4, 0, 0], [10, 6, 0], [13, 8, 0], [9, 6, 0]],
      head: [[2, 0, 0], [8, 0, 0], [4, 0, 0], [2, 0, 0]],
    },
    beat: { at: 0.4, sound: { hit: 'cloth', strength: 0.2, mass: 3 } },
  }),
  // Sat down where they are, knees up, a meal in both hands, bite after bite.
  supper: deed('supper', {
    frames: 4,
    pace: 1.1,
    roles: {
      leg: [[-84, 0, -9]],
      shin: [[74, 0, 0]],
      arm: [[-34, 0, -4], [-52, 0, -8], [-56, 0, -10], [-40, 0, -6]],
      fore: [[-74, 0, -10], [-112, 0, -20], [-118, 0, -22], [-88, 0, -14]],
      off: [[-34, 0, 4], [-52, 0, 8], [-56, 0, 10], [-40, 0, 6]],
      offFore: [[-74, 0, 10], [-112, 0, 20], [-118, 0, 22], [-88, 0, 14]],
      torso: [[14, 0, 0], [10, 0, 0], [11, 0, 0], [13, 0, 0]],
      head: [[12, 0, 0], [2, 0, 0], [8, 0, 0], [12, 0, 0]],
    },
    rise: [-0.5],
    beat: { at: 0.4 },
  }),
  // Hands up to a hot face, looking anywhere but at you, shifting from foot to foot.
  blush: deed('blush', {
    frames: 4,
    pace: 2.6,
    roles: {
      arm: [[-44, 0, -12], [-48, 0, -14], [-46, 0, -12], [-42, 0, -12]],
      fore: [[-122, 0, -18], [-126, 0, -20], [-124, 0, -18], [-120, 0, -18]],
      off: [[-44, 0, 12], [-42, 0, 12], [-46, 0, 14], [-48, 0, 14]],
      offFore: [[-122, 0, 18], [-120, 0, 18], [-124, 0, 20], [-126, 0, 20]],
      torso: [[4, -10, 3], [6, -14, 0], [4, 8, -3], [6, 12, 0]],
      head: [[16, -24, 6], [20, -30, 4], [14, 18, -6], [18, 26, -4]],
    },
    beat: { at: 0.3, sound: { hit: 'cloth', strength: 0.1, mass: 2 } },
  }),
  // Down on one knee, something set on the ground before them with care, a hand left on it a moment.
  layDown: deed('layDown', {
    frames: 4,
    pace: 2.4,
    roles: {
      leg: [[-70, 0, -8], [-86, 0, -8], [-88, 0, -8], [-80, 0, -8]],
      shin: [[82, 0, 0], [98, 0, 0], [100, 0, 0], [92, 0, 0]],
      torso: [[22, 0, 0], [40, 0, 0], [44, 0, 0], [26, 0, 0]],
      head: [[16, 0, 0], [20, 0, 0], [24, 0, 0], [30, 0, 0]],
      arm: [[-50, 0, 0], [-34, 0, 0], [-30, 0, 0], [-40, 0, -6]],
      fore: [[-40, 0, 0], [-14, 0, 0], [-8, 0, 0], [-40, 0, -14]],
      off: [[-40, 0, -4], [-44, 0, -4], [-44, 0, -4], [-40, 0, 6]],
      offFore: [[-60, 0, 0], [-64, 0, 0], [-64, 0, 0], [-40, 0, 14]],
    },
    rise: [-0.34, -0.46, -0.47, -0.42],
    beat: { at: 0.45, sound: { hit: 'grass', strength: 0.22, mass: 2 } },
  }),
  // In each other's arms, swaying a little, heads bent together.
  embrace: deed('embrace', {
    frames: 4,
    pace: 3.2,
    roles: { arm: HUG, fore: HUG_FORE, off: left(HUG), offFore: left(HUG_FORE), torso: [[7, 0, 2], [8, 0, 0], [7, 0, -2], [8, 0, 0]], head: [[12, 14, 8], [13, 14, 8], [12, 14, 8], [13, 14, 8]] },
    beat: { at: 0.3, sound: { hit: 'cloth', strength: 0.1, mass: 3 } },
  }),
  // By a grave: head down, hands folded low before them, shoulders shaking now and then.
  mourn: deed('mourn', {
    frames: 6,
    pace: 5,
    roles: {
      arm: [[-22, 0, -10]],
      fore: [[-46, 0, -32]],
      off: [[-22, 0, 10]],
      offFore: [[-46, 0, 32]],
      torso: [[12, 0, 0], [13, 0, 0], [16, 0, 0], [13, 0, 0], [16, 0, 0], [13, 0, 0]],
      head: [[34, 0, 0], [34, 0, 0], [38, 0, 0], [35, 0, 0], [38, 0, 0], [35, 0, 0]],
    },
    beat: { at: 0.33, voice: 'sob', share: 0.4 },
  }),
  // Knowing something the moment they see it: back on the heels, a hand flown to the mouth, the other half out toward it.
  startle: deed('startle', {
    frames: 4,
    pace: 2.4,
    roles: {
      arm: [[-40, 0, 20], [-74, 0, -24], [-78, 0, -28], [-74, 0, -26]],
      fore: [[-60, 0, 0], [-124, 0, -20], [-128, 0, -22], [-124, 0, -20]],
      off: [[-14, 0, -8], [-34, 0, -10], [-56, 0, -8], [-60, 0, -6]],
      offFore: [[-20, 0, 6], [-26, 0, 8], [-18, 0, 6], [-14, 0, 4]],
      torso: [[-4, 0, 0], [-13, 0, 0], [-6, 0, 0], [3, 0, 0]],
      head: [[-12, 0, 0], [-8, 0, 0], [2, 0, 4], [8, 0, 6]],
    },
    beat: { at: 0.12, voice: 'gasp' },
  }),
  // A guard's weight going back a step, one hand laid on the hilt, the other held out flat: far enough.
  hilt: deed('hilt', {
    frames: 4,
    pace: 1.8,
    roles: {
      arm: [[-8, 0, 6], [6, 0, -16], [8, 0, -18], [7, 0, -17]],
      fore: [[-20, 0, 0], [-58, 0, -26], [-62, 0, -28], [-60, 0, -28]],
      off: [[-20, 0, -8], [-62, 0, -10], [-70, 0, -8], [-68, 0, -8]],
      offFore: [[-14, 0, 0], [-20, 0, 0], [-10, 0, 0], [-12, 0, 0]],
      torso: [[0, 0, 0], [-4, 10, 0], [-3, 12, 0], [-3, 12, 0]],
      head: [[0, 0, 0], [4, 0, 0], [5, 0, 0], [5, 0, 0]],
    },
    beat: { at: 0.3, sound: { hit: 'metal', strength: 0.1, mass: 0.6 } },
  }),
  // A hurt seen on someone else: the breath drawn in, shoulders up, a hand to the same place on their own body, the head aside.
  wince: deed('wince', {
    frames: 4,
    pace: 2,
    roles: {
      arm: [[-14, 0, 6], [-42, 0, -34], [-46, 0, -38], [-40, 0, -34]],
      fore: [[-30, 0, 0], [-88, 0, -34], [-92, 0, -38], [-86, 0, -34]],
      off: [[-6, 0, -8], [-10, 0, -4], [-12, 0, -4], [-8, 0, -6]],
      torso: [[0, 0, 0], [-6, -8, 0], [-4, -10, 0], [0, -6, 0]],
      head: [[0, 0, 0], [-4, 14, 8], [2, 20, 10], [6, 10, 6]],
    },
    beat: { at: 0.2, voice: 'gasp', share: 0.75 },
  }),
  // A small arm flung out at the wonder of it, up on the toes and down.
  point: deed('point', {
    frames: 4,
    pace: 1.2,
    roles: {
      arm: [[-60, 0, 4], [-92, 0, 0], [-88, 0, 4], [-94, 0, -2]],
      fore: [[-24, 0, 0], [-4, 0, 0], [-8, 0, 0], [-3, 0, 0]],
      off: [[-6, 0, -10], [-20, 0, -14], [-14, 0, -12], [-22, 0, -14]],
      torso: [[0, 0, 0], [6, 0, 0], [4, 0, 0], [6, 0, 0]],
      head: [[-6, 0, 0], [-10, 0, 0], [-6, 0, 4], [-10, 0, -4]],
    },
    rise: [0, 0.05, 0, 0.04],
    beat: { at: 0.25, voice: 'gasp', every: 3 },
  }),
  // Feet planted, the weapon levelled at you, the free hand jabbing as each point is made.
  challenge: {
    when: ['manning'],
    unless: ['moving', 'swimming', 'airborne', 'climbing', 'reeling', 'yielding', 'riding'],
    stance: 'challenge',
    drive: 'time',
    frames: 6,
    pace: 2.4,
    roles: {
      arm: [[-30, 0, 10], [-76, 0, 2], [-84, 0, 0], [-80, 0, 4], [-84, 0, -2], [-60, 0, 8]],
      fore: [[-40, 0, 0], [-12, 0, 0], [-6, 0, 0], [-10, 0, 0], [-6, 0, 0], [-22, 0, 0]],
      off: [[-10, 0, -14], [-14, 0, -18], [-40, 0, -22], [-16, 0, -18], [-46, 0, -20], [-14, 0, -16]],
      offFore: [[-24, 0, 0], [-30, 0, 0], [-58, 0, 0], [-34, 0, 0], [-62, 0, 0], [-28, 0, 0]],
      torso: [[0, 0, 0], [8, 8, 0], [10, 12, 0], [8, 8, 0], [10, 12, 0], [4, 4, 0]],
      head: [[-4, 0, 0], [2, -6, 0], [6, -10, 0], [0, -6, 3], [6, -10, -3], [0, -2, 0]],
      leg: [[-10, 0, -9]],
      shin: [[12, 0, 0]],
    },
    rise: [0, -0.02, -0.03, -0.02, -0.03, -0.01],
    beat: { at: 0.2, every: 3, sound: { hit: 'cloth', strength: 0.35, mass: 8 } },
  },
  // Having it out with one they followed: a hand to their own chest, then thrown out open at you, the head shaking.
  reproach: {
    when: ['manning'],
    unless: ['moving', 'swimming', 'airborne', 'climbing', 'reeling', 'yielding', 'riding'],
    stance: 'reproach',
    drive: 'time',
    frames: 6,
    pace: 2.8,
    roles: {
      arm: [[-38, 0, -20], [-40, 0, -22], [-62, 0, 14], [-70, 0, 26], [-66, 0, 24], [-44, 0, -8]],
      fore: [[-112, 0, -16], [-114, 0, -18], [-40, 0, 0], [-14, 0, 0], [-18, 0, 0], [-84, 0, -8]],
      off: [[-6, 0, -8], [-8, 0, -10], [-30, 0, -22], [-44, 0, -28], [-40, 0, -26], [-14, 0, -12]],
      offFore: [[-16, 0, 0], [-18, 0, 0], [-34, 0, 0], [-20, 0, 0], [-24, 0, 0], [-20, 0, 0]],
      torso: [[4, -4, 0], [4, -4, 0], [10, 4, 0], [14, 6, 0], [13, 5, 0], [6, 0, 0]],
      head: [[8, 0, 0], [4, 0, 0], [-4, 10, 0], [-6, -12, 0], [-6, 12, 0], [2, -8, 0]],
      leg: [[-8, 0, -6]],
      shin: [[10, 0, 0]],
    },
    rise: [0, 0, -0.02, -0.03, -0.03, -0.01],
    beat: { at: 0.4, every: 3, voice: 'gasp' },
  },
  // Begging: on their knees, face turned up, clasped hands lifted and shaken, sinking back between.
  plead: {
    when: ['manning', 'yielding'],
    unless: ['moving', 'swimming', 'airborne', 'climbing'],
    stance: 'plead',
    drive: 'time',
    frames: 6,
    pace: 2,
    roles: {
      leg: [[-6, 0, -7], [-3, 0, -7]],
      shin: [[92, 0, 0], [90, 0, 0]],
      torso: [[14, 0, 0], [2, 0, 0], [0, 0, 3], [2, 0, -3], [0, 0, 2], [10, 0, 0]],
      head: [[10, 0, 0], [-18, 0, 0], [-20, 0, 6], [-16, 0, -6], [-20, 0, 4], [-4, 0, 0]],
      arm: [[-46, 0, -12], [-74, 0, -14], [-80, 0, -14], [-72, 0, -14], [-80, 0, -14], [-60, 0, -12]],
      fore: [[-66, 0, -22], [-58, 0, -24], [-52, 0, -24], [-60, 0, -24], [-52, 0, -24], [-62, 0, -22]],
      off: [[-46, 0, 12], [-74, 0, 14], [-80, 0, 14], [-72, 0, 14], [-80, 0, 14], [-60, 0, 12]],
      offFore: [[-66, 0, 22], [-58, 0, 24], [-52, 0, 24], [-60, 0, 24], [-52, 0, 24], [-62, 0, 22]],
    },
    rise: [-0.48, -0.45, -0.44, -0.45, -0.44, -0.47],
    beat: { at: 0.25, every: 2, voice: 'sob' },
  },
  // Hurt and out of reach: down on their knees, a strip of cloth wound round the wound and pulled tight with a jerk.
  bind: {
    when: ['manning'],
    unless: ['moving', 'swimming', 'airborne', 'climbing', 'reeling', 'yielding', 'riding'],
    stance: 'bind',
    drive: 'time',
    frames: 6,
    pace: 1.1,
    roles: {
      leg: [[-10, 0, -7]],
      shin: [[96, 0, 0]],
      torso: [[24, 0, 0], [28, 6, 0], [26, 10, 0], [28, 4, 0], [22, -6, 0], [14, -8, 0]],
      head: [[34, 0, 0], [36, 6, 0], [36, 8, 0], [36, 4, 0], [30, 0, 6], [20, 0, 10]],
      arm: [[-30, 0, -10], [-44, 0, 4], [-52, 0, 10], [-36, 0, -6], [-26, 0, 14], [-16, 0, 40]],
      fore: [[-70, 0, -30], [-60, 0, -24], [-46, 0, -14], [-64, 0, -34], [-62, 0, 0], [-70, 0, 14]],
      off: [[-26, 0, 6], [-28, 0, 6], [-30, 0, 6], [-28, 0, 4], [-28, 0, 0], [-24, 0, -6]],
      offFore: [[-64, 0, 26], [-66, 0, 28], [-66, 0, 28], [-66, 0, 26], [-60, 0, 22], [-50, 0, 14]],
    },
    rise: [-0.4],
    beat: { at: 0.83, sound: { hit: 'cloth', strength: 0.6, mass: 5 }, motes: { burst: 'clothShred', ahead: 0.3, up: 0.7 } },
  },
  // Something dear had back: held in both arms against the chest, the head bent over it, rocking a little.
  cherish: deed('cherish', {
    frames: 6,
    pace: 3.4,
    roles: {
      arm: [[-52, 0, -26], [-54, 0, -28], [-56, 0, -28], [-54, 0, -26], [-52, 0, -26], [-51, 0, -25]],
      fore: [[-92, 0, -44], [-94, 0, -44], [-96, 0, -46], [-94, 0, -44], [-92, 0, -44], [-91, 0, -43]],
      off: [[-46, 0, 26], [-48, 0, 28], [-50, 0, 28], [-48, 0, 26], [-46, 0, 26], [-45, 0, 25]],
      offFore: [[-104, 0, 40], [-106, 0, 42], [-108, 0, 42], [-106, 0, 40], [-104, 0, 40], [-103, 0, 39]],
      torso: [[8, 0, 2], [10, 0, 0], [12, 0, -2], [10, 0, -2], [8, 0, 0], [7, 0, 2]],
      head: [[26, 0, 6], [28, 0, 4], [32, 0, 4], [30, 0, 6], [27, 0, 6], [25, 0, 6]],
    },
    beat: { at: 0.35, voice: 'sob', share: 0.6, sound: { hit: 'cloth', strength: 0.08, mass: 2 }, motes: { burst: 'keepsake', ahead: 0.3, up: 1.15 } },
  }),
  // Hands struck together before the chest.
  clap: deed('clap', {
    frames: 3,
    pace: 0.42,
    roles: { arm: CLAP, fore: CLAP_FORE, off: left(CLAP), offFore: left(CLAP_FORE), torso: [[-3, 0, 0], [6, 0, 0], [2, 0, 0]], head: [[-10, 0, 0], [2, 0, 0], [-4, 0, 0]] },
    beat: { at: 0.33, sound: { hit: 'flesh', strength: 0.22, mass: 1.5 } },
  }),
  // Talking with someone: a hand turning the words over, palm up and out on what matters, the head going with it. The free hand does it, whatever the other holds.
  talk: deed('talk', {
    frames: 6,
    pace: 2.6,
    roles: {
      off: [[-6, 0, -6], [-20, -4, -10], [-28, -12, -16], [-16, 4, -4], [-26, 8, 2], [-10, 0, -6]],
      offFore: [[-34, 0, 14], [-62, 0, 22], [-40, 0, -6], [-74, 0, 26], [-46, 0, 4], [-52, 0, 18]],
      torso: [[0, 0, 0], [2, -3, 0], [5, -4, 0], [2, 0, 0], [4, 3, 0], [1, 0, 0]],
      head: [[0, 0, 0], [5, -3, 2], [-3, 0, -2], [6, 3, 0], [-2, 4, 3], [2, 0, 0]],
    },
  }),
  // Shouting across water or a street: a cupped hand at the mouth, the other arm thrown up and beating the words out.
  shout: deed('shout', {
    frames: 3,
    pace: 0.7,
    roles: {
      arm: [[-150, 0, 24], [-166, 0, 12], [-138, 0, 34]],
      fore: [[-18, 0, 0], [-6, 0, 0], [-34, 0, 0]],
      off: [[-74, 0, -18], [-76, 0, -18], [-74, 0, -18]],
      offFore: [[-112, 0, 30], [-114, 0, 32], [-112, 0, 30]],
      torso: [[-6, 0, 0], [6, 0, 0], [-2, 0, 0]],
      head: [[-10, 0, 0], [-16, 0, 0], [-8, 0, 0]],
    },
  }),
  // A jig: knees up in turn, arms out, a stamp on each beat.
  jig: deed('jig', {
    frames: 4,
    pace: 0.9,
    roles: {
      arm: [[-20, 0, 70], [-40, 0, 96], [-20, 0, 70], [-10, 0, 52]],
      fore: [[-60, 0, 0], [-80, 0, 0], [-60, 0, 0], [-40, 0, 0]],
      off: [[-20, 0, -70], [-10, 0, -52], [-20, 0, -70], [-40, 0, -96]],
      offFore: [[-60, 0, 0], [-40, 0, 0], [-60, 0, 0], [-80, 0, 0]],
      torso: [[2, 10, 4], [2, 0, 0], [2, -10, -4], [2, 0, 0]],
      head: [[-4, 0, 6], [-4, 0, 0], [-4, 0, -6], [-4, 0, 0]],
    },
    stride: 1.5,
    rise: [0, 0.09, 0, 0.09],
    beat: { at: 0.5, sound: { hit: 'wood', strength: 0.35, mass: 30 }, motes: { burst: 'stampDust', ahead: 0, up: 0.05 } },
  }),
  // A child at play: hopping on the spot with both arms flung up, laughing.
  play: deed('play', {
    frames: 4,
    pace: 0.6,
    roles: { arm: HOP, fore: [[-20, 0, 0]], off: left(HOP), offFore: [[-20, 0, 0]], head: [[-10, 0, 6], [-14, 0, 0], [-10, 0, -6], [-6, 0, 0]], leg: [[-26, 0, -6], [-10, 0, -8], [-6, 0, -8], [-18, 0, -6]], shin: [[40, 0, 0], [34, 0, 0], [20, 0, 0], [28, 0, 0]] },
    rise: [0, 0.12, 0.17, 0.05],
    beat: { at: 0.2, voice: 'laugh', every: 2 },
  }),
  // A small one crying out, fists balled at its sides, head thrown back.
  wail: deed('wail', {
    frames: 4,
    pace: 1.5,
    roles: { arm: [[-20, 0, 30], [-74, 0, 44], [-26, 0, 32], [-66, 0, 40]], fore: [[-80, 0, 0]], off: left([[-20, 0, 30], [-74, 0, 44], [-26, 0, 32], [-66, 0, 40]]), offFore: [[-80, 0, 0]], head: [[-24, 0, 12], [-38, 0, 4], [-28, 0, -12], [-10, 0, -4]], torso: [[-6, 0, 4], [-14, 0, 0], [-6, 0, -4], [8, 0, 0]] },
    beat: { at: 0.1, voice: 'wail' },
  }),
  // Just up from bed: both arms stretched high, back arched, and a yawn.
  stretch: deed('stretch', {
    frames: 5,
    pace: 2,
    roles: {
      arm: [[-50, 0, 20], [-140, 0, 24], [-168, 0, 18], [-160, 0, 26], [-60, 0, 24]],
      fore: [[-80, 0, 0], [-60, 0, 0], [-14, 0, 0], [-20, 0, 0], [-60, 0, 0]],
      off: left([[-50, 0, 20], [-140, 0, 24], [-168, 0, 18], [-160, 0, 26], [-60, 0, 24]]),
      offFore: [[-80, 0, 0], [-60, 0, 0], [-14, 0, 0], [-20, 0, 0], [-60, 0, 0]],
      torso: [[4, 0, 0], [-6, 0, 0], [-12, 0, 0], [-10, 0, 4], [0, 0, 0]],
      head: [[4, 0, 0], [-14, 0, 0], [-24, 0, 0], [-18, 0, 0], [2, 0, 0]],
    },
    beat: { at: 0.25, voice: 'yawn' },
  }),
};
