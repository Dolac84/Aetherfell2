import type { BodyRegionId, BreakDef, Content, Entity, HeldLightDef, ItemDef, ItemId, ThingDef, WeaponStats } from '../types';
import { joinWear, splitGrade, splitWear, unbound } from '../types';
import { gearItem, parseGear } from './gearItems';
import { taleNo } from './tales';
import { spellFor, spellKey } from './spellcraft';

/**
 * One way to read any item id: a table entry or a piece of gear, plus how worn this one is
 * (`id@wear`). Every item has durability (its own, else its category's), can be swung (its own
 * weapon, else as it is: `rules.items.improvised`) and can break (its `onBreak`).
 */

type ItemContent = Pick<Content, 'items' | 'gear' | 'rules' | 'tales'>;

const cache = new WeakMap<object, Map<ItemId, ItemDef | null>>();

/** The definition of any item, with `durability` always filled in and `wear` for a worn one. */
export function itemDef(c: ItemContent, id: ItemId): ItemDef | undefined {
  let m = cache.get(c.items);
  if (!m) cache.set(c.items, (m = new Map()));
  const hit = m.get(id);
  if (hit !== undefined) return hit ?? undefined;
  const { base, wear } = splitWear(id);
  const { base: plain, grade } = splitGrade(unbound(base));
  const table = c.items[plain];
  const q = grade && table ? c.gear.qualities[grade] : undefined;
  // A graded plain item: its quality's word, worth and toughness, as gear has.
  const def = q && table ? { ...table, name: q.name ? `${q.name} ${table.name.charAt(0).toLowerCase()}${table.name.slice(1)}` : table.name, value: Math.max(1, Math.round(table.value * q.value)) } : (table ?? gearItem(c.gear, plain));
  let out: ItemDef | null = null;
  if (def) {
    const durability = Math.max(1, Math.round((def.durability ?? c.rules.items.durability[def.category] ?? 1) * (q?.durability ?? 1)));
    const w = wear === undefined ? durability : Math.max(0, Math.min(durability, wear));
    // A worn item is worth less.
    const value = w < durability ? Math.max(1, Math.round(def.value * (0.4 + (0.6 * w) / durability))) : def.value;
    const g = !table && !def.ammo && w < durability * c.gear.rules.scrap ? parseGear(c.gear, plain) : null;
    const scrap = g ? { name: `Battered ${def.name.charAt(0).toLowerCase()}${def.name.slice(1)}`, tags: [...(def.tags ?? []), scrapTag(g.material)] } : {};
    const no = parseGear(c.gear, plain) ? taleNo(base) : undefined;
    const ribbon = no === undefined ? {} : { look: { ...def.look, ribbon: c.tales.ribbons[no % c.tales.ribbons.length] } };
    out = { ...def, ...scrap, ...ribbon, durability, wear: w, value, material: def.material ?? c.rules.items.material[def.category], channel: def.channel ?? c.rules.items.channel[def.category] };
  }
  m.set(id, out);
  return out ?? undefined;
}

/** What a battered piece of this gear material counts as in a recipe. */
export const scrapTag = (material: string): string => `scrap ${material}`;

/** The same item with this many blows left. */
export function withWear(c: ItemContent, id: ItemId, wear: number): ItemId {
  const def = itemDef(c, id);
  return joinWear(splitWear(id).base, wear, def?.durability ?? 1);
}

/** The same item as good as new (mended). */
export function mended(id: ItemId): ItemId {
  return splitWear(id).base;
}

/** How sound an item is, in words. */
export function gearCondition(def: Pick<ItemDef, 'wear' | 'durability'>): string {
  const k = (def.wear ?? 1) / Math.max(1, def.durability ?? 1);
  return k >= 0.8 ? 'sound' : k >= 0.5 ? 'worn' : k >= 0.2 ? 'battered' : 'nearly broken';
}

/** What it does where it breaks: its own reaction, else nothing but the pieces. */
export function breakOf(c: ItemContent, id: ItemId): BreakDef {
  return itemDef(c, id)?.onBreak ?? {};
}

const swung = new WeakMap<object, Map<ItemId, WeaponStats | null>>();

/** How an item fights in the hands: its own weapon, else swung as it is (heavier hits harder and slower). */
export function itemWeapon(c: ItemContent, id: ItemId): WeaponStats | null {
  let m = swung.get(c.items);
  if (!m) swung.set(c.items, (m = new Map()));
  const hit = m.get(id);
  if (hit !== undefined) return hit;
  const def = itemDef(c, id);
  let w: WeaponStats | null = def?.weapon ?? null;
  if (def && !w) {
    const r = c.rules.items.improvised;
    w = {
      name: def.name,
      damage: Math.round((r.damage + r.perKg * def.weight) * 10) / 10,
      kind: r.kind,
      reach: r.reach,
      speed: r.speed + r.slowPerKg * def.weight,
      push: r.push + r.pushPerKg * def.weight,
      tint: { r: (def.tint >> 16) & 255, g: (def.tint >> 8) & 255, b: def.tint & 255 },
    };
  }
  m.set(id, w);
  return w;
}

/** The weapon an actor is swinging: whatever is in its hands, or the natural one from its definition. */
export function weaponStats(c: Content, def: ThingDef, held: ItemId | null): WeaponStats | null {
  return (held ? itemWeapon(c, held) : null) ?? def.actor?.weapon ?? null;
}

/** The light an actor carries: what it holds (a torch in the hand; one let fall burning gives its own), else the magic in its other hand (a spell gathering, runes drawn). */
export function heldLight(c: Content, e: Entity): HeldLightDef | undefined {
  const w = e.alight ? e.item?.id : e.actor?.weapon;
  return (w ? itemDef(c, w)?.light : undefined) ?? handLight(c, e);
}

const handLights = new Map<string, HeldLightDef | null>();
/** A gathering spell glows with its own light; runes being drawn glow fainter, in the colour of what they make so far. */
function handLight(c: Content, e: Entity): HeldLightDef | undefined {
  const s = e.actor?.sheet;
  const id = s?.channel?.spell ?? (s?.drawing?.length ? spellKey(s.drawing) : '');
  if (!s || !id) return undefined;
  const key = `${s.channel ? 'c' : 'd'}${id}`;
  let L = handLights.get(key);
  if (L === undefined) {
    // Runes that make no spell yet still glow with their elements.
    const sp = spellFor(c, id) ?? spellFor(c, spellKey((s.channel ? [] : (s.drawing ?? [])).filter((r) => c.runes[r]?.essence)));
    const k = s.channel ? 0.7 : 0.45;
    L = sp ? { ...sp.light, radius: sp.light.radius * k, at: 1.3, flame: false } : null;
    handLights.set(key, L);
  }
  return L ?? undefined;
}

/** The glider worn on the body, if any (the one that soars best, should several be worn). */
export function wornGlider(c: ItemContent, e: Entity): ItemDef | undefined {
  let best: ItemDef | undefined;
  for (const id of Object.values(e.worn ?? {})) {
    const d = itemDef(c, id);
    if (d?.glide && !(best?.glide && best.glide.soar >= d.glide.soar)) best = d;
  }
  return best;
}

/** Total weight of what is worn (kg). */
export function wornWeight(c: ItemContent, worn: Readonly<Record<BodyRegionId, ItemId>> | undefined): number {
  let w = 0;
  if (worn) for (const id of Object.values(worn)) w += itemDef(c, id)?.weight ?? 0;
  return w;
}

/** The load (kg) you carry before you slow down: the one rule the sim moves you by and the windows show. */
export function carryLimit(c: ItemContent, sheet: { stats: { might: number }; skills: { labour: { level: number } } }): number {
  const cr = c.rules.carry;
  return cr.base + sheet.stats.might * cr.perMight + (sheet.skills.labour.level - 1) * cr.perLabour;
}

/** The item after taking `n` blows, or null when that breaks it. */
export function takeBlows(c: ItemContent, id: ItemId, n: number): ItemId | null {
  const def = itemDef(c, id);
  if (!def) return null;
  const left = (def.wear ?? def.durability ?? 1) - n;
  return left > 0 ? withWear(c, id, left) : null;
}
