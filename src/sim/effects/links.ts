// Linked things: a lever, a plate or any thing with `linked` switches and sends a signal on along its links; a linked door swings to it
import { jamDoor, moveDoor } from '../doors';
import { type EffectRequest, type Entity, GROUND_Z, type SimContext } from '../../types';
import { thingDef } from '../../content';

/** Ticks a struck lever rests before another blow can throw it again (one swing, one spell burst: one throw). */
const STRUCK_REST = 10;

/** What a request does to a linked thing: a signal sets or flips it; a lever (`pull`) is also thrown by any blow or shove. */
export function linkedHit(ctx: SimContext, e: Entity, r: EffectRequest): void {
  const l = thingDef(ctx.content, e.def).linked;
  if (!l) return;
  for (const f of r.effects) {
    if (f.type === 'signal') switchThing(ctx, e, f.on, r.source);
    else if (l.pull !== undefined && (f.type === 'push' || f.type === 'damage') && e.cooldown === 0) {
      e.cooldown = STRUCK_REST;
      switchThing(ctx, e, undefined, r.source);
    }
  }
}

/** Sets `e` (left out: flips it) and, when that changed it, sends the same signal to everything it is linked to. */
function switchThing(ctx: SimContext, e: Entity, on: boolean | undefined, source: number | null): void {
  const now = on ?? !e.on;
  if (now === !!e.on) return;
  e.on = now;
  ctx.emit({ type: 'switched', entity: e.id, x: e.pos.x, y: e.pos.y, on: now });
  for (const t of e.link ?? []) ctx.state.queues.effects.push({ target: t, effects: [{ type: 'signal', on: now }], source, from: { x: e.pos.x, y: e.pos.y } });
}

/** A signal at a spot: a linked door swings open (on) or shut (off), on the ground or as a whole leaf in the 3D layer; a body in the way jams it. */
export function signalSpot(ctx: SimContext, x: number, y: number, z: number, on: boolean | undefined): void {
  const open = ctx.matter.doorOpen(x, y, z);
  if (open === null || !ctx.matter.info(x, y, z)?.linked) return;
  const want = on ?? !open;
  if (want === open) return;
  const base = z === GROUND_Z ? ctx.tiles.ground(x + 0.5, y + 0.5) : z;
  if (!want && ctx.query.near(x + 0.5, y + 0.5, 1.2).some((o) => {
    const od = thingDef(ctx.content, o.def);
    return (od.body.solid || !!od.carry) && !od.body.ghost && !o.dead && Math.abs(o.pos.x - (x + 0.5)) < 0.5 + od.body.radius && Math.abs(o.pos.y - (y + 0.5)) < 0.5 + od.body.radius && o.z < base + 2.5 && o.z + od.body.height > base - 0.5;
  })) {
    jamDoor(ctx, x, y, z);
    return;
  }
  moveDoor(ctx, x, y, z, want);
}
