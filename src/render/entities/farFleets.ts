// Ship companies far from everyone, drawn as one far picture of their ship each where their unit flies or sails (no crew, no cells)
import type { Entity, SimState, ThingDef, WorldSampler } from '../../types';
import { CONTENT, thingDef } from '../../content';
import { makeEntity } from '../../sim/templates';
import { groupAt } from '../../sim/groupClock';
import { sits } from '../../sim/craft/floating';

/** Stand-ins' ids, far above any thing's (negative ids are the culler's tiles). */
const BASE = 2 ** 30;
/** A stand-in looks up the ground again once its unit has flown this far (m): the far ground is costly to sample. */
const REGROUND = 24;

interface Stand {
  e: Entity;
  ground: number;
  /** The water's surface there. */
  water: number;
  gx: number;
  gy: number;
}

/** Kept stand-ins (one entity each, made once) for the companies whose ship is not built near a player. */
export class FarFleets {
  private readonly stands = new Map<number, Stand>();
  private sampler: WorldSampler | null = null;

  use(sampler: WorldSampler): void {
    this.sampler = sampler;
  }

  /** Each far company within its ship's `far` of (cx, cy), drawn between ticks by `alphaOf`. */
  each(state: SimState, alphaOf: (e: Entity) => number, cx: number, cy: number, draw: (e: Entity, def: ThingDef, x: number, y: number, z: number, d: number) => void): void {
    const fleets = state.groups?.list;
    if (!fleets?.length) {
      if (this.stands.size) this.stands.clear();
      return;
    }
    if (this.stands.size > fleets.length + 8) this.stands.clear();
    for (const f of fleets) {
      // A built ship is a thing of its own (a friend's copy may be out of their feed: then its unit stands in).
      const ship = CONTENT.groups[f.kind]?.ship?.thing;
      if (f.lost || (f.live?.[0] !== undefined && state.entities.has(f.live[0])) || !ship) continue;
      const def = thingDef(CONTENT, ship);
      const now = groupAt(f, state.tick);
      if (Math.hypot(now.x - cx, now.y - cy) > (def.far ?? 160) + 4) continue;
      let s = this.stands.get(f.id);
      if (!s || s.e.def !== ship) {
        s = { e: makeEntity(CONTENT, BASE + f.id, ship, now.x, now.y), ground: 0, water: 0, gx: Infinity, gy: 0 };
        this.stands.set(f.id, s);
      }
      const at = groupAt(f, state.tick - 1 + alphaOf(s.e));
      const d = Math.hypot(at.x - cx, at.y - cy);
      // The land there may take a city's plan to know: worked out a piece a frame, the ship keeps its height (or stays unseen) till then.
      const moved = Math.abs(at.x - s.gx) + Math.abs(at.y - s.gy) > REGROUND;
      const known = !moved || !this.sampler || this.sampler.prepare(at.x, at.y, at.x, at.y, REGROUND);
      if (!known && s.gx === Infinity) continue;
      if (moved && known) {
        const there = this.sampler?.sample(at.x, at.y, REGROUND);
        s.water = there?.water ?? 0;
        s.ground = there?.ground ?? 0;
        s.gx = at.x;
        s.gy = at.y;
      }
      const e = s.e;
      const float = def.craft?.float;
      // A boat lies in the water as deep as a built one does (run up on whatever is shallower); a ship of the air cruises over what is below.
      const z = float
        ? Math.max(s.water - sits(e, float), s.ground + (def.craft?.clearance ?? 0))
        : Math.max(Math.max(s.water, s.ground) + (def.craft?.flight?.called.cruise ?? 30), f.stage === 'out' ? (f.high ?? 0) : 0);
      if (f.stage === 'out') e.angle = Math.atan2(f.to.y - f.from.y, f.to.x - f.from.x);
      e.prev.x = e.pos.x = at.x;
      e.prev.y = e.pos.y = at.y;
      e.prevZ = e.z = z;
      draw(e, def, at.x, at.y, z, d);
    }
  }
}
