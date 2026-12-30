// One picture of an assembled thing, from plain data to pixels: poses it, sizes its canvas and paints it, on this core or another (jobs/jobKinds.ts `paint`)
import type { Manner } from '../../content/manners';
import type { Built, Solid } from './artGrow';
import type { ArtDef } from '../../types';
import { paintSolids } from './bodyPaint';
import { type BodyPoints, paintPoints, pointsOf } from './bodyPoints';
import type { CardPic } from './paintFinish';
import { AIR_EXTREMES, type Pose, extent, poseFrames, poseSolids } from './posing';
import type { Sprite } from './sprites';

/** Room a pose needs: radius around the foot and height. */
export interface Room {
  radius: number;
  top: number;
}

export interface PaintArgs {
  asm: Pick<Built, 'solids' | 'joints'> & { def: ArtDef; ppm: number; manner?: Manner };
  pose: Pose;
  frame: number;
  air: number;
  twist?: Readonly<Record<string, number>>;
  /** The pose's room where it is known already; else it is worked out here (every frame posed: most of the cost of a first picture). */
  room?: Room;
  psi: number;
  hand: number;
  lean: number;
  scene: boolean;
  /** The picture of each card part (held items). */
  cards: Readonly<Record<string, CardPic | undefined>>;
}

function bounds(sets: readonly Solid[][]): Room {
  let radius = 0.1;
  let top = 0.1;
  for (const set of sets) {
    for (const s of set) {
      const [of, hf] = extent(s, 0);
      const [ou, hu] = extent(s, 1);
      const [os, hs] = extent(s, 2);
      radius = Math.max(radius, Math.hypot(Math.abs(s.c[0] + of) + hf, Math.abs(s.c[2] + os) + hs));
      top = Math.max(top, s.c[1] + ou + hu);
    }
  }
  return { radius, top };
}

/** Has cloth or hair the air moves: only then is the air part of a picture. */
export const flowsInAir = (asm: PaintArgs['asm']): boolean => !!asm.def.gait && asm.joints.some((j) => j.part.flow);

/** The room all frames of a pose share, so the body does not jump. */
export function roomFor(asm: PaintArgs['asm'], pose: Pose): Room {
  const star = pose.indexOf('*');
  if (star > 0 && !pose.includes('+')) {
    // A blow over legs reaches as far as the legs' pose and the blow's do (a little spare for the two together):
    // its many pictures need not all be posed just to size its canvas.
    const legs = roomFor(asm, pose.slice(0, star));
    const blow = roomFor(asm, pose.slice(star + 1));
    return { radius: Math.max(legs.radius, blow.radius) * 1.05, top: Math.max(legs.top, blow.top) * 1.05 };
  }
  const airs = flowsInAir(asm) ? AIR_EXTREMES : [0];
  const sets: Solid[][] = [];
  for (let i = 0; i < poseFrames(asm.def, pose); i++) for (const air of airs) sets.push(poseSolids(asm, pose, i, air));
  return bounds(sets);
}

/** A thing that keeps still, as its solid set of pixels (bodyPoints.ts): what is sent back, without what painting keeps beside it. */
export function makePoints({ asm }: Pick<PaintArgs, 'asm'>): BodyPoints {
  const { n, wood, data, cell, at, reach, top } = pointsOf(asm, roomFor(asm, 'idle').top);
  return { n, wood, data: data.slice(), cell, at, reach, top };
}

export function paintArt(p: PaintArgs): { sprite: Sprite; room: Room } {
  const room = p.room ?? roomFor(p.asm, p.pose);
  if (p.scene && p.asm.def.still) return { room, sprite: paintPoints(p.asm, p.psi, p.hand, room.radius, room.top, p.lean) };
  const solids = poseSolids(p.asm, p.pose, p.frame, p.air, p.twist);
  return { room, sprite: paintSolids(solids, p.asm.ppm, p.psi, p.hand, room.radius, room.top, (id) => p.cards[id], p.lean, p.scene, !!p.asm.def.gait) };
}
