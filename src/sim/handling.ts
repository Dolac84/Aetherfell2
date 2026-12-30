// A traveller's hand put to something: everyone near sees the reach, and what it brings about waits for it on screen and in the ear (src/handLag.ts)
import { GROUND_Z, type Entity, type HandDeedId, type ItemId, type SimContext } from '../types';
import { HAND_DEEDS } from '../content/handDeeds';
import { act } from './acting';

/** Say so before what comes of it is said. Folk of the world have acts of their own (sim/acting.ts). */
export function handle(ctx: SimContext, e: Entity | undefined, how: HandDeedId, at: { x: number; y: number; z: number }, o: { item?: ItemId; thing?: number } = {}): void {
  if (!e?.player || !e.actor) return;
  const s = HAND_DEEDS[how].stance;
  if (s && !e.actor.using && !e.actor.working) act(ctx.state, e, s.act, s.secs);
  ctx.emit({ type: 'handled', entity: e.id, how, x: at.x, y: at.y, z: at.z, ...o });
}

/** Where a hand meets a standing thing: on the side toward you, `up` of the way up it. */
export function holdOf(e: Entity, t: Entity, body: { radius: number; height: number }, up: number): { x: number; y: number; z: number } {
  const d = Math.hypot(e.pos.x - t.pos.x, e.pos.y - t.pos.y) || 1;
  const r = Math.min(body.radius, d * 0.6);
  return { x: t.pos.x + ((e.pos.x - t.pos.x) / d) * r, y: t.pos.y + ((e.pos.y - t.pos.y) / d) * r, z: t.z + body.height * up };
}

/** A hand to a door: on the side of its leaf toward you, at the height of a latch. */
export function handleDoor(ctx: SimContext, e: Entity | undefined, how: HandDeedId, x: number, y: number, z: number, item?: ItemId): void {
  if (!e?.player) return;
  let foot = z;
  if (z !== GROUND_Z) for (const c of ctx.matter.leaf(x, y, z)) foot = Math.min(foot, c[2]);
  const p = z === GROUND_Z ? { x, y, z: ctx.tiles.ground(x + 0.5, y + 0.5) } : ctx.matter.place(x, y, foot);
  const [cx, cy] = [p.x + 0.5, p.y + 0.5];
  const d = Math.hypot(e.pos.x - cx, e.pos.y - cy) || 1;
  const off = Math.min(0.12, d * 0.4);
  handle(ctx, e, how, { x: cx + ((e.pos.x - cx) / d) * off, y: cy + ((e.pos.y - cy) / d) * off, z: Math.max(p.z + 0.5, Math.min(p.z + 1.9, e.z + 1.3)) }, item === undefined ? {} : { item });
}
