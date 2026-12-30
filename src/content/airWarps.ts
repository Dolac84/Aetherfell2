// Air warps as data: the shimmer of heat over big fires and the ring of bent air a blast, a crash or a heavy blow throws out
import type { AirWarpDef } from '../types';

export const AIR_WARPS: AirWarpDef = {
  most: 8,
  heat: { most: 4, reach: 32, tall: 2.4, width: 0.7, bend: 1.4 },
  fill: [0.35, 0.7],
  rings: [
    { from: 'spellBurst', size: 1.5, last: 0.5, bend: 4 },
    { from: 'impact', size: 1.6, last: 0.35, bend: 2.5, over: { field: 'strength', at: 0.3 } },
    { from: 'land', size: 1.8, last: 0.3, bend: 2.5, height: 0.1, over: { field: 'speed', at: 8 } },
    { from: 'hit', size: 1, last: 0.22, bend: 2.5, over: { field: 'power', at: 0.75 } },
    { from: 'trapSprung', size: 3, last: 0.5, bend: 3, height: 0.3 },
    { from: 'voiceThrown', size: 3, last: 0.8, bend: 3 },
    { from: 'spellBeam', size: 0.9, last: 0.25, bend: 2 },
  ],
};
