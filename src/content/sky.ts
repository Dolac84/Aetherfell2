import type { SkyDef } from '../types';
import { NIGHT_SKY } from './nightSky';

/**
 * The sky and the air. Each layer is a sheet of cloud at its own height and shape size, carried by the wind like all the air (clouds up high,
 * mist down low), and covers more or less of the sky as wet or dry air (`mass`) drifts over. Storm cells are the only clouds rain falls
 * from, so you can watch a shower coming and walk out from under it: weather is just the clouds the wind carries over you. A new kind of cloud or mist is a new entry here.
 * Sky colours, sun and moon are here too (stars, aurora and the like: nightSky.ts). The land sits mostly 0..150 m with peaks to about 600 m, so the
 * low layers hang just over the hills and wrap the peaks; `wet` makes a layer gather over damp land.
 */
export const SKY: SkyDef = {
  layers: [
    // Wisps of ice far up, drawn out by the high wind.
    { name: 'cirrus', height: 3400, thickness: 120, tower: 0, billow: 0.4, scale: 1400, stretch: 4, cover: { base: 0.12, perCloud: 0.18, perRain: -0.1 }, softness: 0.35, detail: 3, tint: [255, 252, 246], belly: 0, opacity: 0.4, shadow: 0, seed: 11 },
    // A mackerel sky of small flat puffs.
    { name: 'altocumulus', height: 1500, thickness: 120, tower: 0.45, billow: 0.7, scale: 260, cover: { base: -0.1, perCloud: 0.36, perRain: 0.1 }, softness: 0.12, detail: 4, tint: [238, 236, 234], belly: 0.15, opacity: 0.8, shadow: 0.25, land: { dry: 150, ground: 0, grow: 0.3, hills: 0 }, seed: 23 },
    // Fair-weather heaps a few hundred metres across with sky between: bright tops, flat dark bases.
    { name: 'cumulus', height: 300, thickness: 280, wet: 0.5, tower: 0.9, billow: 1, scale: 340, cover: { base: 0.03, perCloud: 0.36, perRain: 0.15 }, softness: 0.09, detail: 5, tint: [250, 250, 248], belly: 0.3, opacity: 1, shadow: 0.45, land: { dry: 160, ground: 0.8, grow: 0.6, hills: 0.15 }, seed: 37 },
    // Storm cells: dark-bellied towers, mostly in wet weather, thicker over damp land and hills. Rain falls from their thick cores (`rain`).
    { name: 'storm', height: 240, thickness: 1100, wet: 0.4, tower: 0.95, billow: 0.8, scale: 1100, cover: { base: -0.08, perCloud: 0.05, perRain: 0.8 }, softness: 0.18, detail: 4, tint: [214, 216, 224], belly: 0.62, opacity: 1, shadow: 0.7, rain: true, land: { dry: 100, ground: 0.5, grow: 0.4, hills: 0.1 }, seed: 53 },
    // Low ragged cloud round the hills and upper slopes, so a high peak stands in it or above it: it gathers over wet land, so valleys and marshes go grey and dry steppe stays bright.
    { name: 'stratus', height: 220, thickness: 300, tower: 0.3, billow: 0.6, scale: 520, cover: { base: -0.12, perCloud: 0.36, perRain: 0.3 }, softness: 0.2, detail: 4, tint: [226, 228, 232], belly: 0.35, opacity: 0.85, shadow: 0.3, wet: 1, land: { dry: 50, ground: 0, grow: 0.5, hills: 0.2 }, seed: 71 },
    // Ground mist far off: a thin patchy sheet that thickens in wet weather (near the eye, fog over water and wet land is `fog`, breathed out and carried by the wind).
    { name: 'mist', height: 4, thickness: 40, tower: 0.2, billow: 0.6, scale: 220, cover: { base: 0.02, perCloud: 0.22, perRain: 0.35 }, softness: 0.3, detail: 3, tint: [214, 218, 224], belly: 0.1, opacity: 0.5, shadow: 0, land: { dry: 0, ground: 0, grow: 0.6, hills: 0 }, seed: 89 },
  ],
  colours: {
    zenith: { night: [8, 10, 26], day: [62, 110, 196], dusk: [86, 60, 108] },
    horizon: { night: [20, 24, 48], day: [178, 204, 228], dusk: [236, 146, 92] },
    overcast: [154, 162, 178],
  },
  overcastFill: 0.5,
  sun: { size: 0.045, glow: [120, 80, 30], disc: [255, 240, 200], twilight: { warm: 0.7, cool: [0.3, 0.2, 0] }, low: { below: 0.7, warm: 0.4, dim: 0.15 } },
  moon: { size: 0.03, colour: [210, 214, 226], halo: [36, 39, 48] },
  nightSky: NIGHT_SKY,
  cloudRange: 40000,
  haze: 13,
  // Wet and dry air ~18 km across, carried by the wind and slowly changing shape: weather rolls in and out over an hour or so.
  mass: { scale: 18000, change: 0.35, contrast: 2.4, bias: 0, storm: 0.62, seed: 101 },
  look: { map: [8, 40, 200], size: 384, rows: 16, ext: 0.05, self: 0.7, fine: 24, fray: 0.6 },
  damp: { cell: 32, count: 128, reach: 90, shift: 0.5 },
  shade: { ext: 0.02, floor: 0.12 },
  rays: { strength: 0.6, samples: 48, decay: 0.985, reach: 0.9 },
  shafts: { strength: 1.0, samples: 32, steps: 48, reach: 32, density: 0.2, open: 0.1, forward: 1.2 },
  // Fog: 8 m cells over half a kilometre round the eye, breathed out over water and wet land, rolled away by the wind.
  fog: { cell: 8, count: 64, tall: 12, step: 0.25, rise: 0.02, spread: 0.02, fade: 0.012, ext: 0.07, colour: [214, 218, 224], rate: 0.01 },
  // Rain falls from a storm cell's core (density over 0.55, sooner in wet air), a grey curtain down to the ground, seen from far off.
  rain: { from: 0.4, veil: 0.0007, lite: 0.5, fall: 8, far: 6 },
  snow: { from: 0.02, full: 0.1, reach: 40, every: 20, turns: 4, melt: 0 },
  lightning: { core: 0.55, tries: 3, reach: 14000, odds: 0.25, land: { tries: 0.12, reach: 260, radius: 1.5, effects: [{ type: 'damage', amount: 45, kind: 'shock' }, { type: 'heat', amount: 3 }, { type: 'status', id: 'staggered', ticks: 20 }] } },
  smoke: { cell: 1, count: 64, tall: 48, step: 0.1, rise: 0.8, spread: 0.006, fade: 0.03, ext: 1, colour: [52, 50, 48] },
};
