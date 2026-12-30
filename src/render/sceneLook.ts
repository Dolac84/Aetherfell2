// The view when somebody stops you for words: it turns to their face and draws in on them, and eases out again after
import type { SimState } from '../types';
import { CONTENT } from '../content';
import { bodyHeight } from '../content/needs';
import { lookUp } from '../input/look';
import { poseBetween } from './lighting';

/** How quickly it turns and draws in (per second), and how large a face `near` m off is drawn at most. */
const EASE = { turn: 5, zoom: 3.2, most: 1.7, near: 2.2 } as const;

export class SceneLook {
  /** Times the view is magnified now. */
  zoom = 1;

  /** Turns `look` toward whoever speaks to you now. */
  follow(state: SimState, me: number | null, alpha: number, dt: number, look: { yaw: number; pitch: number }, fovDegrees: number): void {
    const you = me !== null ? state.entities.get(me) : undefined;
    const sc = you?.player?.scene;
    const e = sc && sc.to === me ? state.entities.get(sc.speaker) : undefined;
    let want = 1;
    if (you && e) {
      const a = poseBetween(you, alpha);
      const b = poseBetween(e, alpha);
      const d = Math.max(0.5, Math.hypot(b.x - a.x, b.y - a.y));
      const tall = bodyHeight(CONTENT, state.tick, e);
      // Lying where they fell, the eye is near the ground.
      const eye = (you.player?.downed ?? 0) > 0 ? 0.35 : bodyHeight(CONTENT, state.tick, you) * 0.9;
      const face = tall * 0.86;
      const k = 1 - Math.exp(-dt * EASE.turn);
      const yaw = Math.atan2(b.y - a.y, b.x - a.x);
      look.yaw += Math.atan2(Math.sin(yaw - look.yaw), Math.cos(yaw - look.yaw)) * k;
      look.pitch += (lookUp(0, Math.atan2(b.z + face - a.z - eye, d), fovDegrees) - look.pitch) * k;
      want = Math.max(1.12, Math.min(EASE.most, d / EASE.near));
    }
    this.zoom += (want - this.zoom) * (1 - Math.exp(-dt * EASE.zoom));
    if (Math.abs(this.zoom - want) < 0.001) this.zoom = want;
  }
}
