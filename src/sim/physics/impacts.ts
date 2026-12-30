import type { Effect, Entity, SimContext, ThingDef } from '../../types';
import { bodyOf, itemDef, itemWeapon, takeBlows, thrownDamage } from '../../content';
import { flightMeets } from '../bodyParts';

/** How near a body something flying must pass to strike it (m), the same past its sides, its head and its feet. */
const GRAZE = 0.28;

/**
 * Things that fly into something: fast loose objects hurt whoever they hit, a thing with its own
 * `onImpact` bursts, and a thrown item takes a blow like one swung (with nothing left it breaks
 * there, by its `onBreak`). Returns whether it struck something.
 */
export function impacts(ctx: SimContext, e: Entity, d: ThingDef, hit: boolean, speed0: number, thrower: number | null): boolean {
  const { state, content } = ctx;
  // (An arrow or a bolt is no wider than its shaft, whatever room it takes lying about.)
  const r = e.item && itemDef(content, e.item.id)?.flies ? 0 : d.body.radius;
  let struck = hit;
    // Fast-moving loose objects hurt what they hit.
    if (!e.actor && d.body.mass >= 0.4) {
      const speed = Math.hypot(e.vel.x, e.vel.y);
      if (speed > 5) {
        for (const o of ctx.query.near(e.pos.x, e.pos.y, r + 2)) {
          if (o === e || !o.actor || o.id === e.heldBy || o.id === e.thrownBy) continue;
          // A hook or anchor paid out on its line goes clear of the people of its own craft.
          if (e.tether && o.aboard === e.tether.craft) continue;
          const b = bodyOf(content, state.tick, o);
          if (e.z < o.z - GRAZE || e.z > o.z + b.height + GRAZE || Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) > r + b.radius + GRAZE) continue;
          // A thrown item hits as its handling says (a spear point-first, a pot barely), as hard as its blow at strikeSpeed, with its own kind of harm and effects.
          const it = e.item ? itemDef(content, e.item.id) : undefined;
          const w = e.item ? itemWeapon(content, e.item.id) : null;
          const bow = e.sentBy ? itemWeapon(content, e.sentBy) : null;
          const spd = Math.hypot(speed, e.vz);
          const harm = e.item ? (w?.damage ?? 1) * thrownDamage(content, e.item.id) * (spd / content.rules.items.strikeSpeed) : d.body.mass * speed * 0.06;
          const dmg = Math.min(40, Math.round(harm));
          // Thrown, or pulled along behind someone (or the beast they ride): it is their doing.
          const puller = e.towedBy === undefined ? undefined : state.entities.get(e.towedBy);
          const by = e.thrownBy ?? puller?.rider ?? puller?.id ?? e.id;
          if (dmg > 0) {
            const met = flightMeets(ctx, o, { x: e.pos.x, y: e.pos.y, z: e.z }, { x: e.vel.x, y: e.vel.y, z: e.vz });
            state.queues.effects.push({
              target: { kind: 'entity', id: o.id },
              effects: [{ type: 'damage', amount: dmg, kind: w?.kind ?? 'blunt' }, { type: 'push', force: speed * 0.3 * (w?.push ?? 1) * (bow?.push ?? 1) }, ...shotMagic(ctx, e)],
              source: by,
              from: { x: e.pos.x - e.vel.x, y: e.pos.y - e.vel.y },
              ...(met.region ? { aim: met.region, ...(met.limb !== undefined ? { limb: met.limb } : {}) } : {}),
            });
          }
          ctx.emit({ type: 'impact', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z + d.body.height * 0.5, strength: Math.min(1, dmg / 30 + 0.2) });
          if (d.health) hurt(ctx, e.id, o.id, Math.round(dmg * 0.6), 'blunt');
          struck = true;
          // Point-first and fast enough, it goes in and stays (if the blow leaves anything of it); else it glances off.
          if (it?.flies && spd >= it.flies.stick && takeBlows(content, e.item?.id ?? '', 1)) lodgeIn(ctx, e, o, spd);
          else {
            e.vel.x *= -0.2;
            e.vel.y *= -0.2;
          }
          break;
        }
      }
    }

    if (struck && e.item && thrower !== null && speed0 >= content.rules.items.impactSpeed) itemImpact(ctx, e, thrower);
    const impact = d.onImpact;
    if (struck && impact && speed0 >= impact.minSpeed) {
      if (impact.effects.length) {
        state.queues.effects.push({
          target: { kind: 'area', x: e.pos.x, y: e.pos.y, z: e.z, radius: impact.radius },
          effects: impact.effects,
          source: e.thrownBy ?? e.id,
          from: { x: e.pos.x, y: e.pos.y },
          exclude: e.id,
        });
      }
      if (impact.shatter) {
        ctx.emit({ type: 'shatter', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z + d.body.height * 0.5 });
        if (d.health) hurt(ctx, e.id, e.thrownBy ?? e.id, 9999, 'blunt');
        else e.dead = true;
      }
    }
  return struck;
}

/** Lodges a flying thing in body `o` where it struck, pointing the way it flew, held in the body's own frame so it rides with it. */
function lodgeIn(ctx: SimContext, e: Entity, o: Entity, speed: number): void {
  const b = bodyOf(ctx.content, ctx.state.tick, o);
  const c = Math.cos(o.angle);
  const s = Math.sin(o.angle);
  const sp = Math.max(1e-3, speed);
  const toLocal = (x: number, y: number): { x: number; y: number } => ({ x: x * c + y * s, y: -x * s + y * c });
  // In from the struck side, at the body's skin.
  const fx = e.pos.x - e.vel.x * 0.02 - o.pos.x;
  const fy = e.pos.y - e.vel.y * 0.02 - o.pos.y;
  const fl = Math.max(1e-3, Math.hypot(fx, fy));
  const rr = b.radius * 0.8;
  const at = toLocal((fx / fl) * rr, (fy / fl) * rr);
  const d = toLocal(e.vel.x / sp, e.vel.y / sp);
  e.stuck = { in: o.id, at: { x: at.x, y: at.y, z: Math.max(0.2, Math.min(b.height * 0.92, e.z - o.z)) }, d: { x: d.x, y: d.y, z: e.vz / sp } };
  e.vel.x = e.vel.y = e.vz = 0;
  e.thrownBy = null;
  delete e.sentBy;
  ctx.emit({ type: 'lodge', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z, soft: true, speed });
}

/** A thrown item that flies into something takes a blow, like one swung; with nothing left it breaks there. */
function itemImpact(ctx: SimContext, e: Entity, by: number): void {
  if (!e.item) return;
  const next = takeBlows(ctx.content, e.item.id, 1);
  if (next) {
    e.item.id = next;
    return;
  }
  ctx.breakItem(e.item.id, e.pos.x, e.pos.y, e.z, by, e.id);
  e.dead = true;
}

function hurt(ctx: SimContext, target: number, source: number, amount: number, kind: 'blunt' | 'fall'): void {
  if (amount <= 0) return;
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: target }, effects: [{ type: 'damage', amount, kind }], source, from: null });
}

/** What magic a flying thing carries: its own, and that of the launcher that sent it, both landing together. */
export function shotMagic(ctx: SimContext, e: Entity): Effect[] {
  const own = e.item ? (itemWeapon(ctx.content, e.item.id)?.effects ?? []) : [];
  const sent = e.sentBy ? (itemWeapon(ctx.content, e.sentBy)?.effects ?? []) : [];
  return [...own, ...sent];
}
