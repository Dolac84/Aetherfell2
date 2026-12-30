// What a save keeps of a place's people: only those with something lasting about them, at most `rules.life.keep` a place
import type { Content, Entity, Location } from '../../types';
import { bagOf } from '../../types';
import { lasting, taleNo } from '../../content';

/**
 * Townsfolk with nothing lasting (content/needs.ts `lasting`: no wounds, no feelings past `faint`) are left out and
 * their seat noted on their place (`Location.dropped`), to be remade from the seed when the party comes near. Past a
 * place's `keep` the least lasting go too; those who must stay (hired, quests, errands, maimed) are never left out,
 * and nobody is kept for the dead (a death is just a seat never remade). So a save grows with what happened, not with
 * how many places were seen.
 */
export function keepFolk(c: Content, entities: readonly Entity[], locations: readonly Location[]): { entities: Entity[]; locations: Location[] } {
  const L = c.rules.life;
  const byPlace = new Map<number, { e: Entity; score: number }[]>();
  const drop = new Set<Entity>();
  for (const e of entities) {
    if (e.dead || e.site === undefined || !e.npc || e.npc.seat === undefined) continue;
    const score = lasting(c, e);
    // Someone with a dead one's own piece back keeps it.
    if (score === Infinity || [e.actor?.sheathed, ...Object.values(e.worn ?? {}), ...bagOf(e).map((s) => s.id)].some((id) => taleNo(id) !== undefined)) continue;
    if (score < L.faint) {
      drop.add(e);
      continue;
    }
    let l = byPlace.get(e.site);
    if (!l) byPlace.set(e.site, (l = []));
    l.push({ e, score });
  }
  for (const l of byPlace.values()) {
    l.sort((a, b) => b.score - a.score);
    for (const { e } of l.slice(L.keep)) drop.add(e);
  }
  const seats = new Map<number, number[]>();
  for (const e of drop) {
    const site = e.site as number;
    const l = seats.get(site) ?? [];
    l.push(e.npc?.seat as number);
    seats.set(site, l);
  }
  return {
    entities: entities.filter((e) => !e.dead && !drop.has(e)),
    locations: locations.map((loc) => (seats.has(loc.id) ? { ...loc, dropped: [...(loc.dropped ?? []), ...(seats.get(loc.id) ?? [])] } : loc)),
  };
}
