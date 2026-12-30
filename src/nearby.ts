// What is about the eye and ear, looked up once a step for everything that draws or sounds: a city's thousands are gone through once, not by each.
import type { Entity, SimState } from './types';

/** How far each list reaches (m), nearest first: a looker takes the first that reaches as far as it looks. */
const REACH = [40, 64, 100] as const;
/** How far past its reach a list goes (m): what a step or an update moves things, and how far the looker may go before it is made anew. */
const SLACK = 10;
const MOVED = 4;

/** One look over the world: lists in the world's own order, all things or only bodies (what acts). */
interface Look {
  of: SimState['entities'];
  tick: number;
  size: number;
  /** The next number to be given out: one gone and another come in the same step shows here. */
  next: number;
  x: number;
  y: number;
  things: Entity[][];
  bodies: Entity[][];
  /** Crafts and what is aboard them or tied to them, however far. */
  ships: Entity[];
}
let last: Look | null = null;

function look(state: SimState, x: number, y: number): Look {
  const all = state.entities;
  if (last && last.of === all && last.tick === state.tick && last.size === all.size && last.next === state.nextEntityId && Math.abs(x - last.x) < MOVED && Math.abs(y - last.y) < MOVED) return last;
  const things: Entity[][] = REACH.map(() => []);
  const bodies: Entity[][] = REACH.map(() => []);
  const ships: Entity[] = [];
  for (const e of all.values()) {
    if (e.craft || e.ride || e.control || e.tether) ships.push(e);
    const d = Math.max(Math.abs(e.pos.x - x), Math.abs(e.pos.y - y)) - SLACK;
    for (let i = REACH.length - 1; i >= 0 && d <= (REACH[i] ?? 0); i--) {
      things[i]?.push(e);
      if (e.actor) bodies[i]?.push(e);
    }
  }
  last = { of: all, tick: state.tick, size: all.size, next: state.nextEntityId, x, y, things, bodies, ships };
  return last;
}

const at = (reach: number): number => {
  const i = REACH.findIndex((r) => r >= reach);
  if (i < 0) throw new Error(`nearby: nothing is listed ${reach} m off`);
  return i;
};

/** Everything within `reach` m (up to 100) of (x, y), and some a little past it: test the distance still. */
export function thingsNear(state: SimState, x: number, y: number, reach: number): readonly Entity[] {
  return look(state, x, y).things[at(reach)] ?? [];
}

/** The same, only what acts: people, beasts, travellers. */
export function bodiesNear(state: SimState, x: number, y: number, reach: number): readonly Entity[] {
  return look(state, x, y).bodies[at(reach)] ?? [];
}

/** Every craft, and all that rides on one, is worked by hand or hangs by a rope, however far off. */
export function shipsAbout(state: SimState, x: number, y: number): readonly Entity[] {
  return look(state, x, y).ships;
}
