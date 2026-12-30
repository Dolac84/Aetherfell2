// How drawing in the runebook looks and moves: the book's thrust and snap, the runes' flight, the floating circle, the circle at the feet
export const RUNE_SHOW = {
  /** Opening (s): the covers part after `part`, the first rune leaves the pages at `out`, one more every `step` (all within `spread`), each `fly` on its way, swinging `swirl` rad round the ring. */
  open: { part: 0.05, out: 0.07, step: 0.012, spread: 0.12, fly: 0.24, swirl: 1.1 },
  /** Closing (s): every rune is home by `gather`, those in the spell last; then the covers slam in `slam` s and the book is held up `hold` more (`quick` when the spell is cast at once). */
  shut: { gather: 0.15, step: 0.014, slam: 0.045, hold: 0.1, quick: 0.02, swirl: 0.8 },
  /** The arm's spring (1/s2, 1/s): it thrusts a little past where it holds the book; `down` is how it drops away. */
  arm: { stiff: 460, damp: 27, down: { stiff: 1000, damp: 58 } },
  /** The covers' spring: they swing open and bounce once. */
  hinge: { stiff: 620, damp: 30 },
  /** Weight coming back: each rune landing in the pages knocks the book by `rune` (m/s), the covers by `slam`, a rune linked nudges it `link`. */
  recoil: { stiff: 520, damp: 23, rune: 0.22, slam: 1.5, link: 0.16 },
  /** The book follows the pen by `lean` (m per rad), at most `most`. */
  lean: { by: 0.07, most: 0.04, rate: 12 },
  /** The drawing hand comes in and leaves at these rates (1/s), leaning into its stroke by `drag` (per rad/s). */
  hand: { in: 20, out: 26, z: 0.52, scale: 0.9, drag: 0.1, most: 0.45 },
  /** The circle floating round the runes: ring radii against the ring of runes, its turn (rad/s) and how much each linked rune adds. */
  ring: { inner: 0.8, outer: 1.17, rim: 1.27, spin: 0.25, perLink: 0.3, pulse: 0.45 },
  /** The rune layer has its own pixels whatever the game's resolution: about `lines` down the window, a rune `rune` and text `text` of them tall. */
  sheet: { lines: 600, rune: 25, over: 1.35, text: 14, title: 23, light: 0.55 },
  /** The circle on the ground (m): it grows in `grow` s and is drawn in, in `fold` s; seen within `far`, at most `most` at once, on ground within `tall` of the feet. */
  feet: { radius: 2.5, grow: 0.32, fold: 0.2, far: 60, most: 6, tall: 1.3, spin: 0.35, perLink: 0.25, cell: 0.03125, glow: 1.25 },
} as const;
