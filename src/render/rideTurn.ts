// Turns a rider's view with the craft under them, so a ship coming about swings the deck and the view together
import type { SimState } from '../types';
import { poseBetween } from './lighting';

export class RideTurn {
  private craft: number | undefined;
  private yaw = 0;

  /** How far (rad) the drawn craft under `me` has turned since the last frame; 0 when not aboard or just boarded. */
  follow(state: SimState, me: number | null, alpha: number): number {
    const rider = me !== null ? state.entities.get(me) : undefined;
    const id = rider?.aboard ?? rider?.ride?.craft;
    const craft = id !== undefined ? state.entities.get(id) : undefined;
    if (!craft?.craft) {
      this.craft = undefined;
      return 0;
    }
    const yaw = poseBetween(craft, alpha).yaw;
    const turn = this.craft === id ? Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) : 0;
    this.craft = id;
    this.yaw = yaw;
    return turn;
  }
}
