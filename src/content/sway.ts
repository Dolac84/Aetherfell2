// How plants and grass move in the wind: rules shared by every swaying tile picture and every grassy ground surface
/**
 * `full`: wind (m/s) that bends a plant its whole `sway` (a tile's share of its height at the top). `still`: share of that
 * kept as a slow breathing in still air; `flutter`: an uneven shiver on top, as a share of the wind's strength.
 * `beat`: sway rate (Hz) of a plant `tall` m and over, and of the smallest ones. `wave`: bands of laid-over blades
 * gust patches of laid-over blades rolling downwind over grass (a surface's `wave`), about `length` m across
 * (`across` < 1 stretches them crosswind), moving at `speed` x the wind, lighter by up to `gain`. Near the eye the blades
 * follow the surface fog's air instead: fully laid over where it moves at `air` m/s (fog field speed, half the wind's).
 */
export const SWAY = {
  full: 12,
  still: 0.12,
  flutter: 0.25,
  tall: 8,
  beat: [0.3, 1.1] as const,
  wave: { length: 7, across: 0.65, speed: 0.6, gain: 0.16, air: 4 },
};
