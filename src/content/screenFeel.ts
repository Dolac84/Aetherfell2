// How your whole view feels when your body is in trouble: badly hurt (colour drains, the edges beat red with your heart)
// freezing (frost creeps in from the edges, melting back by a fire) and worn down by need (dull colours, heavy dark edges, eyes that droop). Read by render/screenFeel.ts, drawn in gpuPost.
import type { ScreenFeelDef } from '../types';

export const SCREEN_FEEL: ScreenFeelDef = {
  wound: {
    /** Starts below this share of health; full at 0. */
    from: 0.45,
    /** Eases in and out (per second). */
    rise: 1.2, fall: 0.5,
    /** Colour drained toward grey at full, red edge strength, and how far in from the corners the red reaches (0 = all the screen, 1 = corners only). */
    drain: 0.7, edge: 0.6, reach: 0.25,
    /** Heartbeats per minute from the first sign to the worst, and the share of the red that beats (the rest stays). */
    bpm: [62, 118], pulse: 0.6,
    colour: [150, 6, 10],
  },
  cold: {
    /** The land's chill (sim/world/feltCold landChill: under a sky, colder at night) where frost starts and where it is full; wet makes it bite `wet` times as hard. Snowfields by day give a little at the corners, by night or soaked much more. */
    start: 0.15, full: 0.6, wet: 1.6,
    /** Share of the land's chill in a room with no fire. */
    indoors: 0.5,
    /** Frost straight from being chilled or frozen through. */
    statuses: { chilled: 0.6, frozen: 1 },
    /** Fire within `reach` metres warms you (close counts most); `warmed` (a hot drink) keeps frost off. */
    reach: 7, perFire: 0.8, warmStatus: 'warmed',
    /** How much of the cold each part of the body lets in when bare: what is worn there (its resistance to cold) keeps that share out. */
    worn: { torso: 0.4, legs: 0.25, head: 0.2, arms: 0.15 },
    /** Frost creeps in slowly, melts faster (share per second), and never covers more than `most`. */
    creep: 0.06, melt: 0.25, most: 0.85,
    /** Crystal size (more = finer), whiteness of the frost, its colour. */
    grain: 9, cover: 0.8, colour: [212, 232, 255],
    /** How often the land and nearby fires are looked at (seconds). */
    every: 0.25,
  },  weary: {
    /** How worn each need status leaves you (the worst counts); starving, exhausted and freezing weigh most. */
    statuses: { hungry: 0.2, tired: 0.25, shivering: 0.15, starving: 0.6, exhausted: 0.7, freezing: 0.5, dazed: 0.75, giddy: 0.35 },
    rise: 0.3, fall: 0.6,
    /** Colour drained at full, dark edge strength and how far in it reaches, and its slow breathing (breaths a minute). */
    drain: 0.4, edge: 0.55, reach: 0.3, breath: 9,
    /** From this much worn the eyes droop shut now and then: about every `every` s, for `length` s, darkness reaching in to `reach`. */
    droop: { from: 0.5, every: 9, length: 1.6, reach: -0.6 },
    colour: [6, 5, 8],
  },
};
