// The sea as it stands this frame: its swell for the water shaders and for whatever is drawn afloat, and the hulls near the eye that keep it out
import type { CraftDef, Entity, ReadonlyTiles, SimState, Surf, SurfSpot, SwellWave } from '../../types';
import { TICK_RATE, surfLift, surfNow, surfOpen, surfShove, surfSpot, surfTop, surfWander, turnOf, swellAt, swellHeight, swellShare, swellWaves } from '../../types';
import { CONTENT, rainAt, skyOver, thingDef } from '../../content';
import { GPU_SWELL, type HullShape, type Swell } from '../gpu/gpuSwell';
import { wetTo } from '../../sim/craft/sinking';
import { poseBetween } from '../lighting';
import { emitSplash } from './splashEmitter';
import type { MoteSink } from './thingEmitters';
import { shipsAbout } from '../../nearby';

const NEAR = 90;
/** Spray off breaking crests: spots tried a second, within `reach` m of the eye. */
const SPRAY = { tries: 60, reach: 32 };

/** Half the width inside her at `ribs` places from stern to bow, read from the hull's own cells just over its floorboards. */
export function ribsOf(cd: CraftDef): { x0: number; length: number; yc: number; ribs: number[] } | null {
  const f = cd.float;
  if (!f) return null;
  const yc = (f.keel[1] + f.keel[3]) / 2;
  const wide = (x: number): number => {
    let w = 0;
    for (const b of cd.hull) {
      if (!b.shape || x < b.from[0] || x >= b.to[0] || f.line - 0.3 < b.from[2] || f.line - 0.3 >= b.to[2]) continue;
      w = Math.max(w, Math.min(b.to[1] - yc, yc - b.from[1], f.keel[3] - yc), b.to[1] <= yc ? yc - b.from[1] : b.from[1] >= yc ? b.to[1] - yc : 0);
    }
    return w;
  };
  let [x0, x1] = [f.keel[0], f.keel[2]];
  while (x0 < x1 && wide(x0 + 0.1) < 0.4) x0 += 0.25;
  while (x1 > x0 && wide(x1 - 0.1) < 0.4) x1 -= 0.25;
  const length = x1 - x0;
  if (length < 1) return null;
  const n = GPU_SWELL.ribs - 1;
  // (A little inside her planks, so no seam opens along them.)
  const ribs = Array.from({ length: n + 1 }, (_, k) => Math.max(0, wide(Math.min(x1 - 0.1, Math.max(x0 + 0.1, x0 + (length * k) / n))) - 0.12));
  return { x0, length, yc, ribs };
}

export class SeaSurface {
  private waves: SwellWave[] = [];
  private surf: Surf | null = null;
  private readonly at: SurfSpot = { d: 0, nx: 0, ny: 0, open: 0 };
  private readonly shapes = new Map<string, ReturnType<typeof ribsOf>>();

  constructor(private readonly out: Swell) {}

  /** Works out this frame's waves (`alpha`: how far it is from the last tick to the next) and the nearest hulls. */
  step(state: SimState, x: number, y: number, alpha: number, alphaOf: (e: Entity) => number): void {
    const R = CONTENT.rules.sea.swell;
    const w = state.weather;
    const rain = rainAt(CONTENT.sky, w, x, y, 0);
    const now = (state.tick - 1 + alpha) / TICK_RATE;
    const height = swellHeight(R, w.wind, rain);
    this.waves = swellWaves(R, w.wind, rain, now);
    this.surf = skyOver(CONTENT, state.realm) ? surfNow(CONTENT.rules.sea.surf, height, now) : null;
    const near: { d: number; h: HullShape }[] = [];
    for (const e of shipsAbout(state, x, y)) {
      if (!e.craft || e.dead) continue;
      const d = Math.hypot(e.pos.x - x, e.pos.y - y);
      const cd = d < NEAR ? thingDef(CONTENT, e.def).craft : undefined;
      if (!cd?.float) continue;
      let s = this.shapes.get(e.def);
      if (s === undefined) this.shapes.set(e.def, (s = ribsOf(cd)));
      if (!s) continue;
      const at = poseBetween(e, alphaOf(e));
      const flood = e.craft.flood ?? 0;
      const f = cd.float;
      if (flood >= 1) continue;
      // (While she floats a wave's crest may stand a little over her rim before it comes in.)
      near.push({ d, h: { x: at.x, y: at.y, z: at.z, yaw: at.yaw, floor: f.line, lie: turnOf(at.yaw, at.bow, at.side), rim: f.rim + 0.4 * (1 - flood), pivot: [cd.pivot[0], cd.pivot[1]], ...s, wet: at.z + wetTo(flood, f), flood } });
    }
    near.sort((a, b) => a.d - b.d);
    this.out.set(this.waves, height, near.map((n) => n.h), this.surf);
  }

  /** How far the water stands over its still level at a spot (0 off the open sea). */
  lift(tiles: ReadonlyTiles, x: number, y: number): number {
    const share = swellShare(tiles, CONTENT.rules.sea.swell, x, y);
    const s = CONTENT.rules.sea.surf;
    const surf = this.surf && surfSpot(tiles, s, x, y, this.at) ? surfLift(s, this.surf, x, y, this.at) : 0;
    return surf + (share > 0 ? share * swellAt(this.waves, x, y) : 0);
  }

  /** How high the waves stand up the shore about the eye (`null`: no beach near), for what they wash away there. */
  wash(tiles: ReadonlyTiles, x: number, y: number): ((x: number, y: number) => number) | null {
    const s = this.surf;
    const r = CONTENT.rules.sea.surf;
    if (!s || tiles.ground(x, y) > 8) return null;
    const open = surfOpen(tiles, r, x, y);
    return open > 0 ? (px, py) => surfTop(r, s, px, py, open) : null;
  }

  /** Crests breaking near the eye throw spray ahead of them, more the higher they stand. */
  spray(out: Pick<MoteSink, 'one'>, tiles: ReadonlyTiles, x: number, y: number, dt: number): void {
    const s = this.surf;
    const r = CONTENT.rules.sea.surf;
    if (!s || Math.abs(tiles.ground(x, y)) > 8) return;
    const { at } = this;
    for (let i = SPRAY.tries * dt * Math.min(1, s.lift); i > Math.random(); i--) {
      const a = Math.random() * Math.PI * 2;
      const far = Math.sqrt(Math.random()) * SPRAY.reach;
      let px = x + Math.cos(a) * far;
      let py = y + Math.sin(a) * far;
      if (tiles.ground(px, py) >= 0 || !tiles.loaded(px, py) || !surfSpot(tiles, r, px, py, at) || at.d <= 0) continue;
      // The crest nearest the shore from here.
      const q = s.beat - surfWander(px, py);
      const d = (Math.ceil(q) - q) * r.length;
      if (d > s.breaks || d < 1) continue;
      px += at.nx * (at.d - d);
      py += at.ny * (at.d - d);
      at.d = d;
      const h = surfLift(r, s, px, py, at);
      if (h < 0.12) continue;
      const v = 1 + surfShove(r, s, px, py, at);
      emitSplash(out, { type: 'splash', x: px, y: py, z: h, force: Math.min(0.6, h * 0.35), r: 0.3 + h * 0.3, vx: at.nx * v, vy: at.ny * v, vz: -h * 2 });
    }
  }
}
