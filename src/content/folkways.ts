// How the people of a place live: what its far country (content/countries.ts) lays over their trade's own goods, work and prices
import type { Content, CountryFolk, DistrictWays, Entity, ItemId, ItemStack, Location, SimState } from '../types';
import { unbound, ungraded } from '../types';
import { itemDef } from './itemDefs';

/** The ways of the country a place stands in (none on plain land). */
export function waysOf(c: Content, loc: Location | undefined): CountryFolk | undefined {
  return loc?.country === undefined ? undefined : c.countries[loc.country]?.folk;
}

/** The ways of the place someone lives in, wherever they were born. */
export function waysBy(c: Content, st: Pick<SimState, 'locations'>, e: Entity): CountryFolk | undefined {
  return e.npc && !e.npc.realm ? waysOf(c, st.locations[e.npc.locationId]) : undefined;
}

/** What a seller of this trade keeps on the rack here: the trade's own, the country's goods and their district's. */
export function rackOf(c: Content, role: string | undefined, ways: CountryFolk | undefined, ward?: string): readonly ItemStack[] {
  const own = c.roles[role ?? '']?.stock ?? [];
  const extra = ways?.wares[role ?? ''];
  const local = c.districts[ward ?? '']?.wares?.[role ?? ''];
  return extra || local ? [...own, ...(extra ?? []), ...(local ?? [])] : own;
}

/** How the district of a city they live in lives (none outside one). */
export const wardOf = (c: Content, e: Entity): DistrictWays | undefined => (e.npc?.ward === undefined ? undefined : c.districts[e.npc.ward]);

/** Whether a thing is another country's own goods: no store here opens with any, it has to be carried in. */
export function fromAfar(c: Content, ways: CountryFolk | undefined, id: ItemId): boolean {
  const sold = (w: CountryFolk): boolean => Object.values(w.wares).some((l) => l.some((s) => s.id === id));
  return !(ways && sold(ways)) && Object.values(c.countries).some((k) => sold(k.folk));
}

/** What a day's work of this trade brings in here. */
export function yieldsOf(c: Content, role: string | undefined, ways: CountryFolk | undefined): readonly ItemStack[] {
  return ways?.yields?.[role ?? ''] ?? c.roles[role ?? '']?.yields ?? [];
}

/** What a thing is worth here against anywhere else: by its own name, then the first of its tags, then its kind. */
export function worthIn(c: Content, ways: CountryFolk | undefined, id: ItemId): number {
  if (!ways) return 1;
  const plain = ungraded(unbound(id));
  const own = ways.worth[plain];
  if (own !== undefined) return own;
  const def = itemDef(c, id);
  for (const t of def?.tags ?? []) if (ways.worth[t] !== undefined) return ways.worth[t];
  return ways.worth[def?.category ?? ''] ?? 1;
}

/** How much better a thing sells among one people than where it was loaded. */
export const paysIn = (c: Content, from: CountryFolk | undefined, to: CountryFolk | undefined, id: ItemId): number => (from === to ? 1 : worthIn(c, to, id) / worthIn(c, from, id));
