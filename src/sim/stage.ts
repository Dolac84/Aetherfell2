// Where a tune is played and who comes to hear it: the tavern's floor, clear spots round the players, folk drawn over to watch
import type { Entity, Location, SimContext, Vec2 } from '../types';
import { thingDef } from '../content';

export interface Stage extends Vec2 {
  z: number;
}

/** Ears and eyes of someone standing, over their feet (m). */
const HEAD = 1.5;
/** Room a listener takes (m). */
const ROOM = 1.1;

export const floorAt = (ctx: SimContext, x: number, y: number): number => ctx.state.volume.standAt(x, y, ctx.tiles.ground(x, y), 1.8);

/** The room or square is one: same floor, nothing standing between. */
export const hears = (ctx: SimContext, s: Stage, o: Stage): boolean => Math.abs(s.z - o.z) < 2 && ctx.matter.clearLine(s.x, s.y, s.z + HEAD, o.x, o.y, o.z + HEAD);

function clear(ctx: SimContext, s: Stage, x: number, y: number): boolean {
  if (ctx.tiles.blocked(x, y) || ctx.tiles.info(x, y).liquid) return false;
  const z = floorAt(ctx, x, y);
  if (Math.abs(z - s.z) > 0.6 || ctx.state.volume.solidBetween(x, y, z + 0.6, z + HEAD) || !hears(ctx, s, { x, y, z })) return false;
  for (const o of ctx.query.near(x, y, 0.8)) if (!o.actor && !o.dead && Math.abs(o.z - z) < 1.5 && thingDef(ctx.content, o.def).body.anchored) return false;
  return true;
}

/** Clear spots to stand from `ring[0]` to `ring[1]` m round a stage, nearest first, none within a body of one `taken`. */
export function spotsRound(ctx: SimContext, s: Stage, ring: readonly [number, number], most: number, taken: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  const free = (x: number, y: number): boolean => [...taken, ...out].every((o) => Math.hypot(o.x - x, o.y - y) >= ROOM * 0.9);
  for (let r = ring[0]; r <= ring[1]; r += ROOM) {
    const n = Math.max(1, Math.floor((Math.PI * 2 * r) / ROOM));
    for (let k = 0; k < n; k++) {
      if (out.length >= most) return out;
      const a = (k / n) * Math.PI * 2 + r;
      const x = s.x + Math.cos(a) * r;
      const y = s.y + Math.sin(a) * r;
      if (free(x, y) && clear(ctx, s, x, y)) out.push({ x, y });
    }
  }
  return out;
}

/** Where players of this place perform: the floor of the tavern nearest `at`, or its square where it has none. */
export function stageOf(ctx: SimContext, loc: Location, at: Vec2): Stage {
  let best: Vec2 | undefined;
  for (const e of ctx.state.entities.values()) {
    const h = e.npc?.locationId === loc.id && !e.dead ? e.npc.haunts['tavern'] : undefined;
    if (h && (!best || Math.hypot(h.x - at.x, h.y - at.y) < Math.hypot(best.x - at.x, best.y - at.y))) best = h;
  }
  const p = best ?? loc.landmarks?.['square'] ?? at;
  const s = { x: p.x, y: p.y, z: floorAt(ctx, p.x, p.y) };
  const [spot] = clear(ctx, s, p.x, p.y) ? [p] : spotsRound(ctx, s, [ROOM, ROOM * 4], 1, []);
  return spot ? { ...spot, z: floorAt(ctx, spot.x, spot.y) } : s;
}

/** Folk of a place with nothing better to do come from `reach` m round to stand and watch until `until`, at most `most` of them. Returns how many are at it. */
export function drawCrowd(ctx: SimContext, place: number, s: Stage, reach: number, ring: readonly [number, number], most: number, until: number, taken: readonly Vec2[]): number {
  const held = [...taken];
  const free: Entity[] = [];
  let n = 0;
  for (const e of ctx.query.near(s.x, s.y, reach)) {
    const ai = e.ai;
    if (!ai || e.dead || e.npc?.locationId !== place) continue;
    if (ai.tend?.job === 'watch' && !ai.tend.words) {
      Object.assign(ai.tend, { until, gx: s.x, gy: s.y });
      held.push({ x: ai.tend.x, y: ai.tend.y });
      n++;
      continue;
    }
    if (ai.tend || ai.arrest || ai.raid || ai.asleep || e.errand || ai.mode === 'attack' || ai.mode === 'chase' || ai.mode === 'flee' || !thingDef(ctx.content, e.def).mind?.likes.tend) continue;
    free.push(e);
  }
  if (n >= most || !free.length) return n;
  free.sort((a, b) => Math.hypot(a.pos.x - s.x, a.pos.y - s.y) - Math.hypot(b.pos.x - s.x, b.pos.y - s.y) || a.id - b.id);
  const spots = spotsRound(ctx, s, ring, Math.min(most - n, free.length), held);
  spots.forEach((p, i) => {
    const ai = free[i]?.ai;
    if (!ai) return;
    ai.tend = { job: 'watch', place, x: p.x, y: p.y, z: s.z, until, gx: s.x, gy: s.y };
    ai.think = 0;
    n++;
  });
  return n;
}
