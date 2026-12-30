// How well made the wares on a seller's rack are, from how well off their part of the place is: a poor town's smith hangs up crude iron, a rich one's fine steel
import type { Content, Entity, ItemId, ItemStack, Rng, SimState } from '../types';
import { addItem, bareKind, countItem, removeItem, unbound } from '../types';
import { graded, gradeOf, itemDef, mended, parseGear, rollRank, wardOf } from '../content';
import { fortuneOf, storeNear } from './stores';

/** Quality steps wealth is worth to whoever makes and stocks (0 where a place is as well off as most). */
export function wealthStep(c: Content, wealth: number): number {
  const R = c.rules.places.racks;
  return Math.max(-R.most, Math.min(R.most, (wealth - 1) * R.perWealth));
}

/** How well off the part of the place a person lives in is now: the silver in the store nearest their home against what it is founded with. */
export function wealthRound(state: SimState, c: Content, e: Entity): number {
  if (!e.npc) return 1;
  const s = storeNear(state, c, e.npc.locationId, e.npc.home.x, e.npc.home.y);
  return s?.founded ? countItem(s.stored ?? [], c.rules.currency) / s.founded : fortuneOf(state, c, e.npc.locationId, wardOf(c, e)?.wealth);
}

const graders = new WeakMap<Content, Set<ItemId>>();
/** Wares that come better and worse made: gear with nothing bound in it, and what graded recipes make. */
function comesGraded(c: Content, id: ItemId): boolean {
  if (id !== unbound(mended(id))) return false;
  const g = parseGear(c.gear, id);
  if (g) return !g.enchant;
  let m = graders.get(c);
  if (!m) graders.set(c, (m = new Set(Object.values(c.recipes).flatMap((r) => (r.grade && r.makes.item ? [r.makes.item] : [])))));
  return m.has(bareKind(id));
}

/** The ware at that rank, short of what only a hand at the forge makes (GearQualityDef.made). */
function hung(c: Content, id: ItemId, rank: number): ItemId {
  const to = graded(c, id, rank);
  const q = parseGear(c.gear, to)?.quality;
  return q && c.gear.qualities[q]?.made ? graded(c, id, rank - 1) : to;
}

/** A new seller's rack, each piece as well made as the part of the place they live in affords. */
export function dressed(c: Content, rack: readonly ItemStack[], wealth: number, rng: Rng): ItemStack[] {
  const out: ItemStack[] = [];
  const at = wealthStep(c, wealth);
  for (const s of rack) {
    if (!comesGraded(c, s.id)) addItem(out, s.id, s.count);
    // (A bundle comes out of one batch; single pieces are each their own.)
    else for (let left = s.count, n = s.count > 4 ? s.count : 1; left > 0; left -= n) addItem(out, hung(c, s.id, rollRank(c, gradeOf(c, s.id) + at, rng)), n);
  }
  return out;
}

/** Over days nobody saw, sellers change what hangs on the rack for what their town affords now, a step at a time; the store pays the difference or keeps it. */
export function changeRacks(c: Content, folk: readonly Entity[], goods: ItemStack[], founded: number, days: number, rng: Rng): void {
  const coin = c.rules.currency;
  const chance = 1 - (1 - c.rules.places.racks.change) ** days;
  for (const f of folk) for (const s of [...(f.npc?.stock ?? [])]) {
    if (!comesGraded(c, s.id) || !rng.chance(chance)) continue;
    const rank = gradeOf(c, s.id);
    const want = rollRank(c, wealthStep(c, countItem(goods, coin) / Math.max(1, founded)), rng);
    if (want === rank) continue;
    const to = hung(c, s.id, rank + Math.sign(want - rank));
    const n = s.count > 4 ? s.count : 1;
    const cost = ((itemDef(c, to)?.value ?? 0) - (itemDef(c, s.id)?.value ?? 0)) * n;
    if (to === s.id || (cost > 0 && !removeItem(goods, coin, cost)) || !f.npc) continue;
    if (cost < 0) addItem(goods, coin, -cost);
    removeItem(f.npc.stock, s.id, n);
    addItem(f.npc.stock, to, n);
  }
}
