// Puts a company aboard a ship: one person per post of its ship (content/groups.ts), each on the deck of a fitting of their post
import type { Entity, SimContext } from '../../types';
import { thingDef } from '../../content';
import { aboard } from '../hullRoom';

/** Brings a ship's company aboard (`kind`: a key of content.groups with a ship), each on the deck of their post. Returns them. */
export function crewShip(ctx: SimContext, ship: Entity, kind: string): Entity[] {
  const group = ctx.content.groups[kind];
  const def = group?.ship;
  const cd = thingDef(ctx.content, ship.def).craft;
  if (!group || !def || !cd) return [];
  const used = new Set<number>();
  const out: Entity[] = [];
  for (const post of def.posts) {
    const at = ctx.content.crewPosts[post]?.at ?? [];
    // By the first free fitting of the post, else amidships on the main deck.
    const i = cd.fittings.findIndex((f, k) => !used.has(k) && at.includes(f.thing));
    if (i >= 0) used.add(i);
    const f = cd.fittings[i];
    // On the walkway point of its fitting's deck nearest to it (a spot by the fitting itself may be in a wall), else amidships.
    const pts = cd.walk?.points ?? [];
    const near = f ? pts.filter((p) => Math.abs(p[2] - f.at[2]) < 0.6).sort((p, q) => Math.hypot(p[0] - f.at[0], p[1] - f.at[1]) - Math.hypot(q[0] - f.at[0], q[1] - f.at[1]))[0] : undefined;
    const [x, y, z] = near ?? pts[5] ?? [cd.pivot[0], cd.pivot[1], 0];
    const w = aboard(ship, cd, x, y);
    const e = ctx.spawn(group.member, w.x, w.y, { z: ship.z + z + 0.05, prevZ: ship.z + z + 0.05, angle: ship.angle });
    e.aboard = ship.id;
    e.crew = { craft: ship.id, post };
    out.push(e);
  }
  return out;
}
