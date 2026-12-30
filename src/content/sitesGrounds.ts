// Open grounds a city lays out among its houses, by how well off the district is: parks and closes for the rich, commons and waste ground for the poor.
import type { GroundDef } from '../types';

export const CITY_GROUNDS: GroundDef[] = [
  // Kinds with `first` are tried before the rest, so the great landmarks get their room before parks and yards fill it.
  // The rich: hedged parks with gravel walks and a well, the great church's close, the prince's gardens.
  { name: 'park', weight: 3, wealth: [0.55, 1], size: [22, 32], gather: 8, sign: 'The park. Keep to the walks.',
    tiles: { ground: 'grass', rim: 'hedge', path: 'gravel', middle: 'well' },
    strew: [{ tile: 'oak', share: 0.045 }, { tile: 'birch', share: 0.03 }, { tile: 'flowers', share: 0.09 }, { tile: 'bush', share: 0.03 }] },
  { name: 'cathedral close', weight: 2, most: 1, first: true, structure: 'cathedral', wealth: [0.6, 1], size: [38, 44],
    tiles: { ground: 'grass', rim: 'hedge', path: 'flagstone' },
    strew: [{ tile: 'birch', share: 0.02 }, { tile: 'flowers', share: 0.05 }, { tile: 'bush', share: 0.02 }] },
  { name: 'palace gardens', weight: 1, most: 1, first: true, structure: 'palace', wealth: [0.85, 1], size: [40, 46],
    tiles: { ground: 'grass', rim: 'hedge', path: 'setts' },
    strew: [{ tile: 'flowers', share: 0.12 }, { tile: 'bush', share: 0.05 }, { tile: 'birch', share: 0.02 }] },
  // The middling: a castle in its own bailey, a parish church in its yard, a covered market on its square.
  { name: 'castle grounds', weight: 1.5, most: 2, structure: 'keep', wealth: [0.4, 1], size: [40, 44], sign: 'The castle.', first: true,
    tiles: { ground: 'gravel', path: 'flagstone' }, strew: [{ tile: 'woodpile', share: 0.01 }] },
  { name: 'churchyard', weight: 2, most: 3, structure: 'church', wealth: [0.2, 0.8], size: [26, 32],
    tiles: { ground: 'grass', rim: 'fence', path: 'gravel' },
    strew: [{ tile: 'cairn', share: 0.03 }, { tile: 'bush', share: 0.02 }, { tile: 'birch', share: 0.015 }] },
  { name: 'market square', weight: 1.5, most: 2, structure: 'marketHall', wealth: [0.45, 0.9], size: [34, 38],
    tiles: { ground: 'setts', path: 'setts', middle: 'well' } },
  // The poor and the working: a common with its well, an orchard, a timber yard, waste ground.
  { name: 'common', weight: 3, wealth: [0.1, 0.6], size: [18, 28], gather: 6, sign: 'The common.',
    tiles: { ground: 'grass', path: 'trail', middle: 'well' },
    strew: [{ tile: 'oak', share: 0.02 }, { tile: 'bush', share: 0.025 }, { tile: 'flowers', share: 0.03 }] },
  { name: 'orchard', weight: 2, wealth: [0.1, 0.5], size: [18, 26],
    tiles: { ground: 'grass', rim: 'fence', path: 'trail' }, strew: [{ tile: 'oak', share: 0.11 }, { tile: 'flowers', share: 0.02 }] },
  { name: 'timber yard', weight: 1.5, wealth: [0.25, 0.55], size: [16, 22],
    tiles: { ground: 'trail', rim: 'fence' }, strew: [{ tile: 'woodpile', share: 0.06 }, { tile: 'log', share: 0.03 }] },
  { name: 'waste ground', weight: 1.5, wealth: [0, 0.25], size: [14, 24], gather: 3,
    tiles: { ground: 'mud', path: 'trail' }, strew: [{ tile: 'rubble', share: 0.03 }, { tile: 'bush', share: 0.04 }, { tile: 'deadTree', share: 0.01 }] },
];
