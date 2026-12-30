// How people stand at their work as data rows (cue 'manning', picked by the fitting's, post's or job's `stance`): the wheel, a lever, the winch, the tank, the chart table, the stove, the lines, the lookout, a player playing
import type { PostureDef, Turn } from '../types';

/** A cycle of keys started half way round, the other hand of a pair (rolled the other way). */
const other = (keys: readonly Turn[]): Turn[] => keys.map((_, i) => {
  const [t, y, r] = keys[(i + Math.floor(keys.length / 2)) % keys.length] as Turn;
  return [t, -y, -r];
});
/** Stood still at it: not while walking, fighting, swimming or in the air. */
const STILL = ['moving', 'fighting', 'swimming', 'airborne', 'climbing'] as const;
const row = (stance: string, p: Omit<PostureDef, 'when' | 'unless' | 'stance' | 'drive'>): PostureDef => ({ when: ['manning'], unless: STILL, stance, drive: 'time', ...p });

const WHEEL: Turn[] = [[-70, 0, -16], [-84, 0, -10], [-70, 0, -16], [-58, 0, -20]];
const WHEEL_FORE: Turn[] = [[-38, 0, 0], [-30, 0, 0], [-38, 0, 0], [-46, 0, 0]];
const CRANK: Turn[] = [[-40, 0, -10], [-70, 0, -10], [-55, 0, -10], [-25, 0, -10]];
const CRANK_FORE: Turn[] = [[-60, 0, 0], [-30, 0, 0], [-20, 0, 0], [-55, 0, 0]];
const HAUL: Turn[] = [[-100, 0, -6], [-70, 0, -6], [-40, 0, -6], [-70, 0, -6]];
const HAUL_FORE: Turn[] = [[-20, 0, 0], [-35, 0, 0], [-60, 0, 0], [-35, 0, 0]];

const PULL: Turn[] = [[-88, 0, -8], [-70, 0, -8], [-30, 0, -8], [-55, 0, -8]];
const PULL_FORE: Turn[] = [[-8, 0, 0], [-30, 0, 0], [-85, 0, 0], [-50, 0, 0]];
/** On a thwart: thighs out along it, feet braced on the floorboards. */
const SAT: { leg: Turn[]; shin: Turn[] } = { leg: [[-76, 0, -7]], shin: [[62, 0, 0]] };

/**
 * Turns as in content/postures.ts ([tilt, yaw, roll]; tilt negative raises an arm forward; 'off' is the left arm, its
 * roll mirrored). Each fitting names its row by `stance` (content/thingsShips.ts); a post may name its own (content/crews.ts).
 */
export const ABOARD_POSTURES: Readonly<Record<string, PostureDef>> = {
  // Both hands on the spokes at chest height, easing the wheel one way and back, shoulders turning with it.
  helm: row('helm', {
    frames: 4,
    pace: 4,
    roles: { arm: WHEEL, fore: WHEEL_FORE, off: other(WHEEL), offFore: other(WHEEL_FORE), head: [[-4, 0, 0]], torso: [[0, 4, 0], [0, 0, 0], [0, -4, 0], [0, 0, 0]] },
    tilt: [4],
  }),
  // A hand on the lever, pushing it on and easing it back, the other on the hip.
  lever: row('lever', {
    frames: 4,
    pace: 5,
    roles: { arm: [[-48, 0, -6], [-60, 0, -6], [-66, 0, -6], [-56, 0, -6]], fore: [[-50, 0, 0], [-35, 0, 0], [-25, 0, 0], [-40, 0, 0]], off: [[6, 0, -16]], offFore: [[-60, 0, 0]], head: [[2, 0, 0]], torso: [[4, 0, 0], [7, 0, 0], [9, 0, 0], [6, 0, 0]] },
    tilt: [2],
  }),
  // Bent over the winch, both hands round its crank in turn.
  crank: row('crank', {
    frames: 4,
    pace: 1.6,
    roles: { arm: CRANK, fore: CRANK_FORE, off: other(CRANK), offFore: other(CRANK_FORE), head: [[6, 0, 0]], torso: [[18, 0, 0], [12, 0, 0], [14, 0, 0], [20, 0, 0]] },
    tilt: [2],
  }),
  // At the aether tank: a hand on its valve, turning it a little, eyes on the gauge.
  tend: row('tend', {
    frames: 2,
    pace: 2.4,
    roles: { arm: [[-55, 10, -8], [-58, -10, -8]], fore: [[-45, 0, 0]], off: [[-20, 0, -10]], offFore: [[-20, 0, 0]], head: [[10, 0, 0]], torso: [[12, 0, 0]] },
    tilt: [2],
  }),
  // Leaning on the chart table: one hand flat on the map, the other tracing a course, head bent over it.
  study: row('study', {
    frames: 3,
    pace: 6,
    roles: { arm: [[-40, 0, -8], [-50, -12, -8], [-44, 10, -8]], fore: [[-30, 0, 0]], off: [[-36, 0, 10]], offFore: [[-30, 0, 0]], head: [[14, 0, 0], [16, 6, 0], [14, -6, 0]], torso: [[24, 0, 0]] },
    tilt: [3],
  }),
  // Stirring the pot on the galley stove, the other hand steadying it.
  stir: row('stir', {
    frames: 4,
    pace: 1.5,
    roles: { arm: [[-50, 8, -10], [-55, 0, -14], [-50, -8, -10], [-45, 0, -6]], fore: [[-50, 0, 0], [-45, 0, 0], [-50, 0, 0], [-55, 0, 0]], off: [[-30, 0, 8]], offFore: [[-70, 0, 0]], head: [[10, 0, 0]], torso: [[10, 0, 0]] },
    tilt: [1],
  }),
  // Hauling on a line hand over hand, leaning back into each pull.
  haul: row('haul', {
    frames: 4,
    pace: 1.8,
    roles: { arm: HAUL, fore: HAUL_FORE, off: other(HAUL), offFore: other(HAUL_FORE), head: [[-6, 0, 0]], torso: [[8, 0, 0], [2, 0, 0], [-4, 0, 0], [2, 0, 0]] },
    tilt: [-2, -4, -6, -4],
  }),
  // Sat on the bench with an oar in each hand: reaching forward, then leaning back into the pull.
  row: row('row', {
    frames: 4,
    pace: 1.9,
    roles: { ...SAT, arm: PULL, fore: PULL_FORE, off: PULL, offFore: PULL_FORE, head: [[2, 0, 0]], torso: [[20, 0, 0], [6, 0, 0], [-12, 0, 0], [2, 0, 0]] },
    rise: [-0.42],
  }),
  // Resting on the oars.
  sit: row('sit', {
    frames: 2,
    pace: 4,
    roles: { ...SAT, arm: [[-48, 0, -6]], fore: [[-30, 0, 0]], off: [[-48, 0, -6]], offFore: [[-30, 0, 0]], head: [[4, 0, 0], [8, 0, 0]], torso: [[8, 0, 0], [11, 0, 0]] },
    rise: [-0.42],
  }),
  // Out over the side: a hand shading the eyes, the other on the rail, looking slowly along the horizon.
  watch: row('watch', {
    frames: 4,
    pace: 8,
    roles: { arm: [[-30, 0, -6]], fore: [[-40, 0, 0]], off: [[-125, 0, -30]], offFore: [[-140, 0, 0]], head: [[-6, -18, 0], [-6, 0, 0], [-6, 18, 0], [-6, 0, 0]] },
    tilt: [3],
  }),
  // A lute across the chest: the right hand strums, the left walks the neck, the head going with it.
  play: row('play', {
    frames: 4,
    pace: 6,
    roles: { arm: [[-34, 0, 14], [-28, 0, 16], [-34, 0, 14], [-40, 0, 12]], fore: [[-88, 0, 30], [-80, 0, 30], [-88, 0, 30], [-96, 0, 30]], off: [[-46, 0, -10], [-50, 0, -10], [-46, 0, -10], [-42, 0, -10]], offFore: [[-84, 0, 0], [-90, 0, 0], [-84, 0, 0], [-78, 0, 0]], head: [[6, 8, 0], [9, 4, 0], [6, 0, 0], [3, 4, 0]], torso: [[2, 3, 0], [3, 0, 0], [2, -3, 0], [3, 0, 0]] },
    tilt: [2],
  }),
};
