// What townsfolk say of the travelling groups about, sky or ground: who is going where, as a rumour of the journey they are on
import type { Entity, Group, SimContext, Vec2 } from '../../types';
import { fillText } from '../../content';
import { groupAt } from '../groupClock';
import { personOf, topScore } from '../rivals';
import { direction, distanceWords } from './topics';

/** Where a group is now: its ship if one is built (its own folder keeps the real one), else along its leg by the clock. */
function whereNow(ctx: SimContext, g: Group): Vec2 {
  const ship = ctx.content.groups[g.kind]?.ship && g.live?.[0] !== undefined ? ctx.state.entities.get(g.live[0]) : undefined;
  return ship ? ship.pos : groupAt(g, ctx.state.tick);
}

/** A rumour of one group within its way's `talk` of `npc` (`roll` picks which), or null when none is about. */
export function groupRumour(ctx: SimContext, npc: Entity, roll: number): { text: string; who?: number; mood: string } | null {
  const { state, content } = ctx;
  const near: { g: Group; at: Vec2 }[] = [];
  for (const g of state.groups?.list ?? []) {
    if (g.lost) continue;
    const at = whereNow(ctx, g);
    const talk = content.rules.groups.ways[content.groups[g.kind]?.way ?? '']?.talk ?? 0;
    if (Math.hypot(at.x - npc.pos.x, at.y - npc.pos.y) <= talk) near.push({ g, at });
  }
  const pick = near[Math.floor(roll * near.length)];
  const j = pick ? content.journeys[pick.g.journey] : undefined;
  if (!pick || !j) return null;
  const { g, at } = pick;
  const place = j.to === 'place' && g.target !== undefined ? state.locations[g.target]?.name : undefined;
  const prey = j.to === 'prey' ? state.groups?.list.find((o) => o.id === g.target)?.name : undefined;
  const lone = content.groups[g.kind]?.lone ? personOf(state, g) : undefined;
  const text = fillText(j.told, { who: (lone && topScore(ctx, lone)?.with) ?? 'someone', name: g.name, place: place ?? `somewhere ${direction(npc.pos, g.to)}`, prey: prey ?? 'traders', dir: direction(npc.pos, at), dist: distanceWords(ctx, Math.hypot(at.x - npc.pos.x, at.y - npc.pos.y)) });
  // What it means to those who hear it, by what the journey does.
  const mood = j.robs || j.raid || j.to === 'quarry' ? 'foe' : j.wards ? 'guard' : j.cargo ? 'trade' : j.show ? 'show' : 'road';
  return { text: text.charAt(0).toUpperCase() + text.slice(1), mood, ...(lone ? { who: lone.id } : {}) };
}
