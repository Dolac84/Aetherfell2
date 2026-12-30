// The ways someone with a score comes at their traveller: face to face or out of the grass; whom each suits, what gives it away and what undoes it
import type { ComingRules } from '../types';

export const COMINGS: ComingRules = {
  ways: {
    face: { base: 0.8, suits: { bold: 1, beaten: -0.6, maimed: -0.2 }, plan: 'I will walk up and say it to their face.' },
    ambush: { base: 0.75, suits: { timid: 1, maimed: 0.5, beaten: 0.3 }, plan: 'Not face to face. I will lie by the road where {who} walks, and keep still.', note: 'lurksFor' },
  },
  whim: 0.8,
  prowl: 260,
  edge: 1.12,
  ambush: {
    ahead: [10, 34],
    aside: [3.5, 7],
    ticks: 2400,
    springs: 5.5,
    loses: 75,
    spotted: { arc: 0.13, sees: 20, ticks: 24 },
    stirs: 70,
    warned: 15,
    marks: { sprung: 'waylaid', seen: 'caught' },
    warns: ['Wait. Somebody is lying low over there, to the {dir}.', 'Hold on. The grass moved, {dir} of us, and there is no wind.', 'Do not turn your head too fast. {dir}. Someone is waiting for us.'],
    seen: 'Damn!',
    bored: 'Enough of this. {who}!',
    journal: '{name} lay in wait for you by {place}.',
  },
};
