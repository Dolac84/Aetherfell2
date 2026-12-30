// A ship's walkways from its plan: points on each deck and the clear ways between them (round the hatch, up the stairs), for crews to find their way aboard
import type { DeckWalk } from '../types';
import type { ShipFrame } from './shipPlan';

/**
 * Points (craft metres, deck height) a crew member walks between to get from one deck to another without falling
 * down the hatch: the stern deck, the tops and feet of its two stairs, the cabin door and cabin, a lane down the port
 * side of the main deck past the hatch, the foredeck, the hatch stairs and the hold. Ships differ only by their plan.
 */
export function deckWalk(f: ShipFrame): DeckWalk {
  const p = f.plan;
  const { yc } = f;
  const stairs = Math.round((p.quarter - p.main) / 0.5);
  const sx = p.aft + 0.5 * (stairs - 1);
  const so = p.beam - 0.75;
  const hatchSteps = Math.round((p.main - p.floor) / 0.5);
  const lane = yc - 1;
  const points: [number, number, number][] = [
    [p.aft - 2, yc, p.quarter], // 0 stern deck
    [p.aft - 0.6, yc - so + 0.5, p.quarter], // 1 port stair top
    [p.aft - 0.6, yc + so - 0.5, p.quarter], // 2 starboard stair top
    [sx + 1, yc - so + 0.5, p.main], // 3 port stair foot
    [sx + 1, yc + so - 0.5, p.main], // 4 starboard stair foot
    [sx + 1.2, lane, p.main], // 5 main deck, abaft the hatch
    [p.aft - 0.5, yc, p.main], // 6 cabin door
    [Math.max(1, p.aft - 2.5), yc, p.main], // 7 cabin
    [p.hatch + 1.5, lane, p.main], // 8 beside the hatch
    [p.hatch + 0.5 * hatchSteps + 0.6, lane, p.main], // 9 fore of the hatch
    [p.hatch + 0.5 * hatchSteps + 0.6, yc + 1, p.main], // 10 head of the hatch stairs
    [p.length - p.bow * 0.5, yc, p.main], // 11 foredeck
    [p.hatch - 0.6, yc + 1, p.floor], // 12 foot of the hatch stairs
    [p.hatch - 1.5, yc, p.floor], // 13 hold
  ];
  const links: [number, number][] = [
    [0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5], [5, 6], [6, 7], [5, 8], [8, 9], [9, 10], [9, 11], [10, 11], [10, 12], [12, 13],
  ];
  return { points, links };
}
