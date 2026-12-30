// Your own body in trouble, as the whole view shows it: badly hurt (colour drains, the edges beat red with your heart),
// freezing (frost creeps in from the edges, melting back by a fire) and worn by need (dull, dark edges, drooping eyes). Numbers in content/screenFeel.ts; drawn in gpuPost.
import type { Entity, ReadonlyTiles, SimState } from '../types';
import { CONTENT } from '../content';
import { chillAt } from './vfx/breath';
import { feltCold } from '../sim/world/feltCold';
import type { Env } from './env';

/** What the finishing pass gets: wound (drain, red edge now, reach) and frost (amount, grain, cover) and their colours. */
export interface ScreenFeelOut {
  wound: [number, number, number];
  woundCol: [number, number, number];
  frost: [number, number, number];
  frostCol: readonly [number, number, number];
}

const sq = (v: number): number => v * v;
/** A heartbeat at `p` (0..1 of one beat): a strong knock, then a softer one. */
export const heartbeat = (p: number): number => Math.max(Math.exp(-sq((p - 0.06) / 0.05)), 0.6 * Math.exp(-sq((p - 0.26) / 0.05)));

export class ScreenFeel {
  wound = 0;
  cold = 0;
  weary = 0;
  private beat = 0;
  private breath = 0;
  private droop = 0;
  private coldAim = 0;
  private wait = 0;
  private readonly out: ScreenFeelOut;

  constructor() {
    const d = CONTENT.screenFeel;
    this.out = { wound: [0, 0, 0], woundCol: [...d.wound.colour], frost: [0, 0, 0], frostCol: d.cold.colour };
  }

  step(dt: number, state: SimState, tiles: ReadonlyTiles, env: Pick<Env, 'open' | 'night'>, me: Entity | undefined): ScreenFeelOut {
    const { wound: W, cold: C, weary: N } = CONTENT.screenFeel;
    const alive = !!me && !((me.player?.downed ?? 0) > 0);
    const aim = alive && me.maxHp > 0 ? Math.max(0, Math.min(1, (W.from - me.hp / me.maxHp) / W.from)) : 0;
    this.wound += Math.max(-W.fall * dt, Math.min(W.rise * dt, aim - this.wound));
    this.beat = (this.beat + (dt * (W.bpm[0] + (W.bpm[1] - W.bpm[0]) * this.wound)) / 60) % 1;
    const red = this.wound * W.edge * (1 - W.pulse + W.pulse * heartbeat(this.beat));
    let worn = 0;
    if (alive) for (const [id, v] of Object.entries(N.statuses)) if ((me.status[id] ?? 0) > 0) worn = Math.max(worn, v);
    this.weary += Math.max(-N.fall * dt, Math.min(N.rise * dt, worn - this.weary));
    this.breath = (this.breath + (dt * N.breath) / 60) % 1;
    this.droop = this.weary >= N.droop.from ? (this.droop + dt / N.droop.every) % 1 : 0;
    // A droop: the lids sink and lift over `length` seconds, once each `every`.
    const lid = Math.max(0, Math.sin((this.droop * N.droop.every * Math.PI) / N.droop.length)) * (this.droop * N.droop.every < N.droop.length ? 1 : 0);
    const dark = this.weary * N.edge * (0.8 + 0.2 * Math.sin(this.breath * 2 * Math.PI)) * (1 - lid) + lid * this.weary;
    const both = red + dark;
    this.out.wound[0] = Math.max(this.wound * W.drain, this.weary * N.drain);
    this.out.wound[1] = Math.min(1, both);
    this.out.wound[2] = both > 0 ? (red * W.reach + dark * (N.reach + (N.droop.reach - N.reach) * lid)) / both : W.reach;
    for (let i = 0; i < 3; i++) this.out.woundCol[i] = both > 0 ? (W.colour[i] * red + N.colour[i] * dark) / both : W.colour[i];

    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = C.every;
      this.coldAim = me && alive ? this.chill(state, tiles, env, me) : 0;
    }
    const d = this.coldAim - this.cold;
    this.cold += d > 0 ? Math.min(d, C.creep * dt) : Math.max(d, -C.melt * dt);
    this.out.frost[0] = this.cold;
    this.out.frost[1] = C.grain;
    this.out.frost[2] = C.cover;
    return this.out;
  }

  /** How frosted the view should be here and now, 0..most: the land's chill, wet clothes, cold on you, less by a fire. */
  private chill(state: SimState, tiles: ReadonlyTiles, env: Pick<Env, 'open' | 'night'>, me: Entity): number {
    return feltCold(state, me, chillAt(state, tiles, env, me.pos.x, me.pos.y));
  }
}
