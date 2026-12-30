// A body rolled up into a ball and shoved: it bowls over whatever stands in its way
import type { SimContext } from '../../types';
import { bodyOf, rolling, thingDef } from '../../content';

/** Slower than this (m/s) it only bumps; what it hits takes `HARM` a kg and m/s, and is thrown at `THROW` of its speed (scaled by its weight). */
const SLOW = 2.2;
const HARM = 0.045;
const THROW = 1.7;

export function bowl(ctx: SimContext): void {
  const { state, content } = ctx;
  for (const e of ctx.query.lively()) {
    if (!e.kb || e.dead || !rolling(content, e.status)) continue;
    const speed = Math.hypot(e.kb.x, e.kb.y);
    if (speed < SLOW) continue;
    const def = thingDef(content, e.def);
    const by = e.actor?.lastAttacker ?? e.id;
    for (const o of ctx.query.near(e.pos.x, e.pos.y, def.body.radius + 1)) {
      if (o === e || o.dead || o.heldBy !== null || (!o.actor && o.hp <= 0) || Math.abs(o.z - e.z) > 1) continue;
      const [dx, dy] = [o.pos.x - e.pos.x, o.pos.y - e.pos.y];
      if (Math.hypot(dx, dy) > def.body.radius + bodyOf(content, state.tick, o).radius + 0.2 || dx * e.kb.x + dy * e.kb.y <= 0) continue;
      const mass = thingDef(content, o.def).body.mass;
      state.queues.effects.push({ target: { kind: 'entity', id: o.id }, effects: [{ type: 'damage', amount: Math.round(def.body.mass * speed * HARM), kind: 'blunt' }, { type: 'push', force: speed * THROW, lift: 1.5 }], source: by, from: { x: e.pos.x, y: e.pos.y } });
      ctx.emit({ type: 'living', act: 'rolled', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z });
      // What it bowls over takes some of its way off it.
      const left = Math.max(0.25, 1 - mass / def.body.mass);
      e.kb.x *= left;
      e.kb.y *= left;
      break;
    }
  }
}
