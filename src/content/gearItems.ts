import type {
  ArmourStats, BodyRegionId, DamageKind, Effect, EnchantDef, GearFormDef, GearMaterialDef, GearQualityDef, GearRoll, GearTables, ItemDef, ItemId, OutfitEntry, Rng, WeaponStats,
} from '../types';
import { HAND_SLOT, joinWear } from '../types';
import { type Made, makeOf } from './gearMakes';
import { valueAt } from './swingAngle';

/** Pieces of gear made from their ids: one generic recipe for weapons and armour alike (tables in content/gear.ts). */

const PREFIX = 'gear:';

export interface GearChoice {
  form: string;
  material: string;
  quality: string;
  enchant?: string;
  /** How strongly the enchantment is bound (2..`rules.strongest`; missing = 1). */
  strength?: number;
  /** How it was made (content/gearMakes.ts); 0 or missing = plain. */
  make?: number;
}

/** The id of a piece of gear (as good as new). */
export function gearId(c: GearChoice): ItemId {
  return `${PREFIX}${c.form}:${c.material}:${c.quality}${c.enchant ? `:${c.enchant}${(c.strength ?? 1) > 1 ? `*${c.strength}` : ''}` : ''}${c.make ? `~${c.make}` : ''}`;
}

/** The choice an id stands for, if it is a well-formed gear id of things that exist (without any `@wear`). */
export function parseGear(t: GearTables, id: ItemId): GearChoice | null {
  if (!id.startsWith(PREFIX)) return null;
  const [core = '', mk, more] = id.slice(PREFIX.length).replace(/#\d+$/, '').split('~');
  if (more !== undefined || (mk !== undefined && !/^[1-9]\d{0,5}$/.test(mk))) return null;
  const make = mk ? Number(mk) : 0;
  const [form, material, quality, bound, extra] = core.split(':');
  if (extra !== undefined || !form || !material || !quality || !t.forms[form] || !t.materials[material] || !t.qualities[quality]) return null;
  const [enchant, st] = bound?.split('*') ?? [];
  const strength = st === undefined ? 1 : /^[2-9]$/.test(st) ? Number(st) : 0;
  if (enchant !== undefined && (!t.enchants[enchant] || strength < 1 || strength > t.rules.strongest)) return null;
  return { form, material, quality, ...(enchant !== undefined ? { enchant } : {}), ...(strength > 1 ? { strength } : {}), ...(make ? { make } : {}) };
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function lighten(c: number, k: number): number {
  const ch = (shift: number): number => Math.min(255, Math.round(((c >> shift) & 255) * (1 + k)) + Math.round(k * 40));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

function resistOf(a: Partial<Record<DamageKind, number>>, b: Partial<Record<DamageKind, number>> | undefined): Partial<Record<DamageKind, number>> {
  if (!b) return a;
  const out: Partial<Record<DamageKind, number>> = { ...a };
  for (const [k, v] of Object.entries(b) as [DamageKind, number][]) out[k] = (out[k] ?? 1) * v;
  return out;
}

function durabilityOf(f: GearFormDef, m: GearMaterialDef, q: GearQualityDef, e: EnchantDef | undefined, made: Made): number {
  return Math.max(1, Math.round(f.durability * m.durability * q.durability * (e?.durability ?? 1) * (made.stats.durability ?? 1)));
}

const ROMAN = ['', '', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX'];

/** An enchantment bound `s` times over: its effects, resists and multipliers grow by `enchantStep` a strength. */
function strengthen(t: GearTables, en: EnchantDef, s: number): EnchantDef {
  if (s <= 1) return en;
  const k = 1 + (s - 1) * t.rules.enchantStep;
  const pow = (v: number | undefined): number | undefined => (v === undefined ? undefined : v ** k);
  const hit = en.hit?.map((f) => ({ ...f, ...('amount' in f ? { amount: f.amount * k } : {}), ...('ticks' in f ? { ticks: Math.round(f.ticks * k) } : {}) }) as Effect);
  const resist = en.resist && Object.fromEntries(Object.entries(en.resist).map(([d, v]) => [d, v ** k]));
  return { ...en, name: en.name + (ROMAN[s] ?? ''), hit, resist, power: pow(en.power), durability: pow(en.durability), push: pow(en.push), value: en.value * k };
}

const cache = new WeakMap<GearTables, Map<ItemId, ItemDef | null>>();

/** The full definition of a piece of gear, worked out from its id (and remembered). */
export function gearItem(t: GearTables, id: ItemId): ItemDef | null {
  let m = cache.get(t);
  if (!m) cache.set(t, (m = new Map()));
  const hit = m.get(id);
  if (hit !== undefined) return hit;
  const ch = parseGear(t, id);
  let def: ItemDef | null = null;
  if (ch) {
    const f = t.forms[ch.form] as GearFormDef;
    const mat = t.materials[ch.material] as GearMaterialDef;
    const q = t.qualities[ch.quality] as GearQualityDef;
    const en = ch.enchant ? strengthen(t, t.enchants[ch.enchant] as EnchantDef, ch.strength ?? 1) : undefined;
    const made = makeOf(t, ch.form, ch.make ?? 0);
    const k = (s: keyof Made['stats']): number => made.stats[s] ?? 1;
    const r2 = (v: number): number => Math.round(v * 100) / 100;
    const power = mat.power * q.power * (en?.power ?? 1);
    const name = capital([q.name, ...made.words, mat.name, f.name].filter(Boolean).join(' ')) + (en ? ` ${en.name}` : '');
    const tint = { r: (mat.tint >> 16) & 255, g: (mat.tint >> 8) & 255, b: mat.tint & 255 };
    const w = f.weapon;
    const weapon: WeaponStats | undefined = w && {
      name,
      damage: Math.round(w.damage * power * k('damage') * 10) / 10,
      kind: made.kind ?? w.kind,
      reach: r2(w.reach * k('reach')),
      speed: r2((w.speed ?? 1) * k('speed')),
      push: r2((w.push ?? 1) * (en?.push ?? 1) * k('push')),
      tint,
      ...(w.swings ? { swings: [...w.swings] } : {}),
      ...(w.charge !== undefined ? { charge: w.charge } : {}),
      ...(w.handling ? { handling: w.handling } : {}),
      ...(made.effects.length || en?.hit ? { effects: [...made.effects, ...(en?.hit ?? [])] } : {}),
      // Draw weight: a stronger stave (material, grade, make) sends the shaft faster.
      ...(w.shoots ? { shoots: { ...w.shoots, speed: r2(w.shoots.speed * Math.pow(power, 0.3) * k('push')) } } : {}),
    };
    const armour: ArmourStats | undefined = f.armor !== undefined && f.slot !== HAND_SLOT ? { region: f.slot, armor: Math.round(f.armor * power * k('armor') * 10) / 10, resist: resistOf(mat.resist, en?.resist) } : undefined;
    const glow = en ? en.glow : q.sheen > 0.2 ? lighten(mat.tint, 0.35 + q.sheen * 0.3) : undefined;
    def = {
      name,
      category: weapon ? 'weapon' : 'armour',
      weight: Math.round(f.weight * mat.weight * k('weight') * 10) / 10,
      value: Math.max(1, Math.round(f.value * mat.value * q.value * (en?.value ?? 1) * k('value'))),
      tint: mat.tint,
      material: mat.material,
      ...(mat.side && armour ? { side: mat.side } : {}),
      durability: durabilityOf(f, mat, q, en, made),
      look: { parts: made.parts, features: made.features, grow: made.grow, shell: mat.tint, glow, sparkle: q.sheen > 0.8 || !!en, plate: Math.min(1, (f.plate + mat.plate) / 2 + 0.05), surface: mat.surface, ...(f.grip !== undefined ? { grip: f.grip } : {}) },
      ...(weapon ? { weapon } : {}),
      ...(armour ? { armour } : {}),
      ...(f.tool ? { tool: f.tool } : {}),
      ...(f.hands ? { hands: f.hands } : {}),
      ...(f.ammo ? { ammo: f.ammo } : {}),
      ...(f.flies ? { flies: f.flies } : {}),
    };
  }
  m.set(id, def);
  return def;
}

/** How much of its protection a piece still gives, by how worn it is (1 as new). */
export function gearEffect(t: GearTables, def: Pick<ItemDef, 'wear' | 'durability'>): number {
  const k = (def.wear ?? def.durability ?? 1) / Math.max(1, def.durability ?? 1);
  return t.rules.worn + (1 - t.rules.worn) * k;
}

function weighted<T>(rng: Rng, items: readonly T[], weight: (t: T) => number): T | undefined {
  let total = 0;
  for (const i of items) total += weight(i);
  if (total <= 0) return undefined;
  let at = rng.next() * total;
  for (const i of items) {
    at -= weight(i);
    if (at <= 0) return i;
  }
  return items[items.length - 1];
}

/** Makes a piece of gear at random: anything the roll leaves open is chosen by how common it is. */
export function rollGear(t: GearTables, rng: Rng, roll: GearRoll, wearShare = roll.wear ? rng.range(roll.wear[0], roll.wear[1]) : 1): ItemId | null {
  const allowed = (m: GearMaterialDef, id: string): boolean => !roll.materials || roll.materials.includes(id) || roll.materials.includes(m.family);
  const forms = Object.entries(t.forms).filter(
    ([id, f]) => (!roll.form || roll.form === id) && (!roll.region || roll.region === f.slot) && Object.entries(t.materials).some(([mid, m]) => f.families.includes(m.family) && allowed(m, mid)),
  );
  const form = forms.length ? forms[rng.int(forms.length)] : undefined;
  if (!form) return null;
  const mats = Object.entries(t.materials).filter(([mid, m]) => form[1].families.includes(m.family) && allowed(m, mid));
  const mat = weighted(rng, mats, ([, m]) => m.rarity);
  const quals = Object.entries(t.qualities).filter(([qid, q]) => (roll.qualities ? roll.qualities.includes(qid) : !q.made));
  const qual = weighted(rng, quals, ([, q]) => q.rarity);
  if (!mat || !qual) return null;
  const choice: GearChoice = { form: form[0], material: mat[0], quality: qual[0], make: 1 + rng.int(999999) };
  const odds = roll.enchant ?? t.rules.enchantChance;
  if (odds > 0 && rng.chance(odds)) {
    const fits = Object.entries(t.enchants).filter(([, e]) => !e.slots || e.slots.includes(form[1].slot));
    const en = weighted(rng, fits, ([, e]) => e.rarity);
    if (en) choice.enchant = en[0];
  }
  const id = gearId(choice);
  const full = durabilityOf(form[1], mat[1], qual[1], choice.enchant ? t.enchants[choice.enchant] : undefined, makeOf(t, form[0], choice.make ?? 0));
  return wearShare < 1 ? joinWear(id, Math.max(1, Math.round(full * wearShare)), full) : id;
}

/** What a creature of this kind is found wearing, and holding (a HAND_SLOT roll), like a traveller's own gear. */
export function rollOutfit(t: GearTables, rng: Rng, outfit: readonly OutfitEntry[], regions: readonly BodyRegionId[]): { worn: Record<BodyRegionId, ItemId> | null; held: ItemId | null; with: string[] } {
  let worn: Record<BodyRegionId, ItemId> | null = null;
  let held: ItemId | null = null;
  const withs: string[] = [];
  for (const o of outfit) {
    if (!rng.chance(o.chance)) continue;
    // What people are found with is plain unless their outfit asks for magic.
    const id = rollGear(t, rng, { enchant: 0, ...o.roll }, rng.range(t.rules.droppedWear[0], t.rules.droppedWear[1]));
    const slot = id ? t.forms[parseGear(t, id.split('@')[0] ?? '')?.form ?? '']?.slot : undefined;
    if (!id || !slot) continue;
    if (slot === HAND_SLOT) {
      if (held) continue;
      held = id;
    } else if (regions.includes(slot) && !worn?.[slot]) (worn ??= {})[slot] = id;
    else continue;
    if (o.with) withs.push(o.with);
  }
  return { worn, held, with: withs };
}

/** Which part of the body a blow lands on: by how much of the fight lands there, leaning with the way it was swung. */
export function pickRegion(t: GearTables, regions: readonly BodyRegionId[], angle: number | null, rng: Rng): BodyRegionId | null {
  return weighted(rng, regions.filter((r) => t.regions[r]), (r) => (t.regions[r]?.cover ?? 0) * (angle !== null ? valueAt(t.regions[r]?.aim, angle, 1) : 1)) ?? null;
}
