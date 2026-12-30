import type { ItemId } from './defs';

export interface ItemStack {
  id: ItemId;
  count: number;
}

/** Stuff on its way to the ground; `alight`: a flame that goes on burning there (`litBy`: whose). */
export interface LooseStack extends ItemStack {
  alight?: true;
  litBy?: number;
}

/** Inventory helpers shared by every system that touches items. */
export function addItem(inv: ItemStack[], id: ItemId, count: number): void {
  const s = inv.find((x) => x.id === id);
  if (s) s.count += count;
  else inv.push({ id, count });
}

export function removeItem(inv: ItemStack[], id: ItemId, count: number): boolean {
  const i = inv.findIndex((x) => x.id === id);
  const s = inv[i];
  if (!s || s.count < count) return false;
  s.count -= count;
  if (s.count <= 0) inv.splice(i, 1);
  return true;
}

export function countItem(inv: readonly ItemStack[], id: ItemId): number {
  return inv.find((x) => x.id === id)?.count ?? 0;
}

/** A plain item made or gathered better or worse than ordinary carries its quality (a `GearQualityDef` key) as a mark: `leather^fine`, `pick^crude@40`. Gear keeps quality in its own id. */
export function splitGrade(id: ItemId): { base: ItemId; grade: string | undefined } {
  const m = /\^([a-z]+)/.exec(id);
  return m ? { base: id.replace(m[0], ''), grade: m[1] } : { base: id, grade: undefined };
}

/** The item without its grade mark: what recipes, stores and counts know it as. */
export const ungraded = (id: ItemId): ItemId => splitGrade(id).base;

/** What a ware is whatever its quality or make: ungraded goods, or gear by form and stuff alone (a bound, worn or enchanted piece is only itself). */
export function bareKind(id: ItemId): ItemId {
  return /^(gear:[^:~@#]+:[^:~@#]+):[^:~@#]+(?:~\d+)?$/.exec(id)?.[1] ?? ungraded(id);
}

/** How many of this there are, however well made. */
export function countKind(inv: readonly ItemStack[], id: ItemId): number {
  const base = bareKind(id);
  return inv.reduce((n, s) => (bareKind(s.id) === base ? n + s.count : n), 0);
}

/** The stack of this to use up first: the plain kind, else one of any make. */
export function plainest(inv: readonly ItemStack[], id: ItemId): ItemStack | undefined {
  const [plain, base] = [ungraded(id), bareKind(id)];
  return inv.find((s) => s.id === plain && s.count > 0) ?? inv.find((s) => bareKind(s.id) === base && s.count > 0);
}

/**
 * Any item id may carry how many blows this one has left: `torch@12`, `gear:sword:iron:fine@40`.
 * A new item carries nothing. These split and join that mark; content/itemDefs.ts reads it.
 */
export function splitWear(id: ItemId): { base: ItemId; wear: number | undefined } {
  const at = id.lastIndexOf('@');
  if (at <= 0) return { base: id, wear: undefined };
  const w = Number(id.slice(at + 1));
  return Number.isFinite(w) ? { base: id.slice(0, at), wear: w } : { base: id, wear: undefined };
}

/** The id of `base` with this many blows left (no mark when it is as good as new). */
export function joinWear(base: ItemId, wear: number | undefined, durability: number): ItemId {
  if (wear === undefined || wear >= durability) return base;
  return `${base}@${Math.max(0, Math.round(wear))}`;
}

/** A written thing's mark: the id of what it was written of (`orders#12`). */
export const writOf = (id: ItemId): number | undefined => {
  const m = /#(\d+)(?:@|$)/.exec(id);
  return m ? Number(m[1]) : undefined;
};

/** The id without its mark (and without wear when it has none). */
export function unbound(id: ItemId): ItemId {
  return id.replace(/#[^@]*/, '');
}

/** The bag an entity carries: players and creatures alike (ActorData.inventory). Things without hands carry nothing. */
export function bagOf(e: { actor?: { inventory: ItemStack[] } }): ItemStack[] {
  return e.actor?.inventory ?? [];
}
