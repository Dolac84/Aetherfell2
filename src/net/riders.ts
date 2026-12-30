// Things aboard a craft travel to friends by their place on its deck, so a sailing ship's load costs nothing while it sits still
import type { Entity } from '../types';
import { CONTENT, thingDef } from '../content';
import { fittedAt } from '../sim/hullRoom';

/** A thing bolted to a craft (a wheel, a lever, a lamp): where it stands follows from the craft, so it is not sent. */
function fixedAboard(e: Entity): boolean {
  return !!e.ride && !e.actor && e.heldBy === null;
}

/** Loose aboard (cargo, crew, an anchor at its rail). Players are left as they are (their friends foresee them), and so is what someone holds. */
function looseAboard(e: Entity): boolean {
  return e.aboard != null && !e.player && e.heldBy === null && !e.ride && !e.craft;
}

/** A vane turns with the wind, not the deck: its heading is its own and still travels. */
function ownHeading(e: Entity): boolean {
  return !!thingDef(CONTENT, e.def).vane;
}

function liveCraft(crafts: ReadonlyMap<number, Entity>, id: number): Entity | undefined {
  const s = crafts.get(id);
  return s?.craft && !s.dead ? s : undefined;
}

/** A place on the deck to a millimetre, so the same place sends the same text whatever the ship's turn did to it. */
const MM = 1024;
const snap = (v: number): number => Math.round(v * MM) / MM;

export interface Place {
  x: number;
  y: number;
  z: number;
  angle: number;
}

/** Where a friend is told the thing is: on the deck for loose things aboard, nothing for fittings, null for the rest (as it is). */
export function sentPlace(e: Entity, crafts: ReadonlyMap<number, Entity>): Place | null {
  if (fixedAboard(e)) return { x: 0, y: 0, z: 0, angle: ownHeading(e) ? e.angle : 0 };
  if (!looseAboard(e)) return null;
  const s = liveCraft(crafts, e.aboard ?? -1);
  if (!s) return null;
  const c = Math.cos(s.angle);
  const n = Math.sin(s.angle);
  const dx = e.pos.x - s.pos.x;
  const dy = e.pos.y - s.pos.y;
  return { x: snap(dx * c + dy * n), y: snap(dy * c - dx * n), z: snap(e.z - s.z), angle: snap(e.angle - s.angle) };
}

/** To a millimetre (or a thousandth of a turn): nobody sees finer, and a dozen idle digits a number are most of what a beast on the move would cost. */
const fine = (v: number): number => Math.round(v * 1000) / 1000;

/** A mover's place and pace, told no finer than it shows. Travellers go as they are: their own games carry on from them. */
function trimmed(e: Entity): Entity {
  if (e.player || (!e.actor && !e.craft)) return e;
  const status: Entity['status'] = {};
  for (const [k, v] of Object.entries(e.status) as [keyof Entity['status'], number][]) status[k] = Math.ceil(v * 100) / 100;
  return {
    ...e, pos: { x: fine(e.pos.x), y: fine(e.pos.y) }, z: fine(e.z), angle: fine(e.angle), vel: { x: fine(e.vel.x), y: fine(e.vel.y) }, vz: fine(e.vz), status,
    ...(e.craft ? { craft: { ...e.craft, vel: { x: fine(e.craft.vel.x), y: fine(e.craft.vel.y) }, vz: fine(e.craft.vz), prevYaw: fine(e.craft.prevYaw) } } : {}),
  };
}

/** The thing as a friend is sent it (the same object when it travels as it is). A rope's top is worked out at the friend's end. */
export function asSent(thing: Entity, crafts: ReadonlyMap<number, Entity>): Entity {
  const e = trimmed(thing);
  const p = sentPlace(thing, crafts);
  const t = e.tether?.top ? { ...e.tether, top: undefined } : e.tether;
  if (!p) return t === e.tether ? e : { ...e, tether: t };
  return { ...e, pos: { x: p.x, y: p.y }, z: p.z, angle: p.angle, tether: t };
}

/**
 * Puts what was sent by its place aboard back in the world on the friend's copy of its craft, as the host's craft
 * motion does, and ties each rope's top to its craft. Returns those whose craft we were not sent (its middle lies just
 * past our reach): they are left out rather than drawn at the world's corner.
 */
export function placeAboard(things: readonly Entity[]): Set<Entity> {
  const crafts = new Map<number, Entity>();
  for (const e of things) if (e.craft) crafts.set(e.id, e);
  const lost = new Set<Entity>();
  for (const o of things) {
    const fixed = fixedAboard(o);
    const loose = looseAboard(o);
    if (fixed || loose) {
      const s = liveCraft(crafts, (fixed ? o.ride?.craft : o.aboard) ?? -1);
      const cd = s ? thingDef(CONTENT, s.def).craft : undefined;
      if (!s || !cd) {
        // Sent as it is when the host had no craft for it either; otherwise its place means nothing here.
        if (fixed) lost.add(o);
        else if (loose && o.aboard != null && !crafts.has(o.aboard)) lost.add(o);
        continue;
      }
      if (o.ride && fixed) {
        const at = fittedAt(s, cd, o.ride.x, o.ride.y, o.ride.z);
        o.pos.x = at.x;
        o.pos.y = at.y;
        o.z = at.z;
        if (!ownHeading(o)) o.angle = s.angle + o.ride.face;
      } else {
        const c = Math.cos(s.angle);
        const n = Math.sin(s.angle);
        const x = o.pos.x;
        const y = o.pos.y;
        o.pos.x = s.pos.x + x * c - y * n;
        o.pos.y = s.pos.y + x * n + y * c;
        o.z += s.z;
        o.angle += s.angle;
      }
      o.prev = { x: o.pos.x, y: o.pos.y };
      o.prevZ = o.z;
    }
    const t = o.tether;
    const tc = t?.craft !== undefined ? liveCraft(crafts, t.craft) : undefined;
    const td = tc ? thingDef(CONTENT, tc.def).craft : undefined;
    if (t && tc && td) {
      t.top = fittedAt(tc, td, t.x, t.y, t.z);
    }
  }
  return lost;
}
