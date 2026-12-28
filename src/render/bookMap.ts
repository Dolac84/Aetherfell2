// The map held in your open runebook: how the land stands on the tilted page, seen from an eye of its own that turns with you
import { BOOK_MAP, BOOK_MAP_HOLD as H } from '../content';
import type { Entity, SimState } from '../types';
import type { CamBasis } from './gpu/glUtil';
import { MiniMap, type MiniMapFrame } from './miniMap';

type V3 = readonly [number, number, number];

/** The open pages this frame: their middle and the land's radius in screen heights (x right, y down of the view's middle), the page's angle to the line of sight, how far the land has risen out of it. */
export interface MapPose {
  x: number;
  y: number;
  r: number;
  tilt: number;
  k: number;
}

/** How wide the view is: tangent of half its height, and width over height. */
export interface Lens {
  tanY: number;
  aspect: number;
}

export interface HeldMap {
  frame: MiniMapFrame;
  view: CamBasis;
  eye: { x: number; y: number; z: number };
}

/** How the look (rad, up is +) shares itself between the book facing you (1) and lying edge on, out of the way (0). */
export function mapFacing(look: number): number {
  const t = Math.max(0, Math.min(1, (H.look.up - look) / (H.look.up - H.look.down)));
  return t * t * (3 - 2 * t);
}

/** An eye that sees the land lie on the page: forward for you is up the page. */
export function mapView(p: MapPose, yaw: number, lens: Lens): { view: CamBasis; page: V3; at(v: V3): { x: number; y: number } } {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const [ct, st] = [Math.cos(p.tilt), Math.sin(p.tilt)];
  const fwd: [number, number, number] = [c * ct, s * ct, -st];
  const right: [number, number, number] = [-s, c, 0];
  const up: [number, number, number] = [c * st, s * st, ct];
  const span = 2 * lens.tanY;
  const D = BOOK_MAP.radius / (p.r * span);
  const [x, y] = [p.x * span * D, -p.y * span * D];
  const page: V3 = [0, 1, 2].map((i) => (right[i] as number) * x + (up[i] as number) * y + (fwd[i] as number) * D) as unknown as V3;
  const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return {
    view: { fwd, right, up, tanY: lens.tanY, aspect: lens.aspect },
    page,
    at: (v) => {
      const q: V3 = [page[0] + v[0], page[1] + v[1], page[2] + v[2]];
      const z = Math.max(0.1, dot(q, fwd)) * span;
      return { x: dot(q, right) / z, y: -dot(q, up) / z };
    },
  };
}

export class BookMap {
  private readonly map = new MiniMap(BOOK_MAP);
  private level: number | null = null;

  step(dt: number, state: SimState, me: Entity | undefined, x: number, y: number, ground: number, yaw: number, pose: (MapPose & { lens: Lens }) | null): HeldMap | null {
    if (!pose || pose.k <= 0 || !me) {
      this.level = null;
      return null;
    }
    this.level = this.level === null ? ground : this.level + (ground - this.level) * (1 - Math.exp(-dt * H.level));
    const frame = this.map.held(state, me, x, y, this.level, pose.k, yaw);
    const { view, page } = mapView(pose, yaw, pose.lens);
    return { frame, view, eye: { x: x - page[0], y: y - page[1], z: -page[2] } };
  }
}
