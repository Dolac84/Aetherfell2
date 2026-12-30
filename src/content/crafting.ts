// Gathering and making, shared by the sim and the craft window: what broken stuff yields to whom, tools, recipe checks, cart drag
import type { Content, Entity, GearMaterialDef, ItemId, ItemStack, RecipeDef, RecipeTake, Rng, TileInfo, YieldDef } from '../types';
import { TICK_DT, bagOf, removeItem, ungraded } from '../types';
import { itemDef, mended, withWear } from './itemDefs';
import { gearId, parseGear } from './gearItems';
import { taleNo, withTale } from './tales';
import { makeFor } from './gearMakes';
import { rollLoot, stackWeight, thingDef } from './helpers';
import { tileCode } from './tiles';
import { shapeId } from './shapes';
import { pieceOf, placesInWorld } from './pieces';
import { gradeOf, gradedMake, paceTime, rollRank, graded } from './craftGrade';

/** The tool kind of what is in the hands, if it is one. */
export function heldTool(c: Content, e: Entity | undefined): string | undefined {
  const id = e?.actor?.weapon;
  return id ? itemDef(c, id)?.tool : undefined;
}

/** A tool of this kind in the hands or the bag. */
export function hasTool(c: Content, e: Entity, kind: string): boolean {
  return heldTool(c, e) === kind || bagOf(e).some((s) => itemDef(c, s.id)?.tool === kind);
}

/** What a tile or 3D cell yields when it breaks: its own yield, else its material's. */
export function spotYield(c: Content, inf: TileInfo): YieldDef | undefined {
  return inf.yield ?? c.materials[inf.material]?.yield;
}

// What a piece laid by hand took, by its tile and shape (`RecipeDef.makes`).
const COSTS = new WeakMap<Content, Map<string, readonly RecipeTake[]>>();

/** What a broken cell of this tile and shape may give back: never more than laying it took. */
export function noMoreThanItTook(c: Content, tile: number, shape: number, drops: ItemStack[]): ItemStack[] {
  let m = COSTS.get(c);
  if (!m) {
    COSTS.set(c, (m = new Map()));
    for (const r of Object.values(c.recipes)) if (r.makes.tile && !r.makes.ground) m.set(`${c.tileIds[r.makes.tile]}:${shapeId(r.makes.shape ?? 'cube')}`, r.takes);
  }
  const takes = m.get(`${tile}:${shape}`);
  if (!takes) return drops;
  return drops.map((s) => ({ ...s, count: Math.min(s.count, takes.find((t) => t.item === s.id)?.count ?? s.count) })).filter((s) => s.count > 0);
}

/** How much harder a blow lands on stuff because the hands hold the tool that gathers it. */
export function gatherStrike(c: Content, y: YieldDef | undefined, by: Entity | undefined): number {
  return y && heldTool(c, by) === y.tool ? c.rules.gather.toolStrike : 1;
}

/** Rolls what broken stuff drops for whoever broke it: all of it with the right tool (and skill adds), a share without. */
export function gather(c: Content, y: YieldDef, by: Entity | undefined, rng: Rng, season = 1): ItemStack[] {
  const right = heldTool(c, by) === y.tool;
  const keep = (right ? 1 : (y.without ?? c.rules.gather.without)) * season;
  const level = by?.actor?.sheet.skills[y.skill].level ?? 1;
  const out: ItemStack[] = [];
  for (const s of rollLoot(c, y.loot, rng)) {
    const share = s.count * keep;
    let n = Math.floor(share) + (rng.chance(share - Math.floor(share)) ? 1 : 0);
    if (right && rng.chance((level - 1) * c.rules.gather.perLevel)) n++;
    if (n <= 0) continue;
    // Graded stuff (ore) comes out better with skill and a better tool, and richer where its yield says.
    const tool = right && by?.actor?.weapon ? gradeOf(c, by.actor.weapon) * c.rules.crafting.grade.tool : 0;
    const id = y.grade !== undefined ? graded(c, s.id, rollRank(c, y.grade + (level - 1) * c.rules.gather.grade + tool, rng)) : s.id;
    out.push({ id, count: n });
  }
  if (by?.actor && out.length) by.actor.sheet.skills[y.skill].xp += c.rules.gather.xp;
  return out;
}

/** Whether a bag stack counts for a recipe input (the item itself, or anything carrying the tag). */
export function fits(c: Content, take: RecipeTake, id: string): boolean {
  return take.item !== undefined ? take.item === ungraded(id) : !!take.tag && !!itemDef(c, id)?.tags?.includes(take.tag);
}

/** How many of an item, or of a kind of item (`food`), are in a stack. */
export const kindCount = (c: Content, inv: readonly ItemStack[], target: string): number =>
  inv.reduce((n, s) => n + (ungraded(s.id) === target || itemDef(c, s.id)?.category === target ? s.count : 0), 0);

/** Takes `count` of an item or kind of item out of a stack and returns what was taken (check `kindCount` first). */
export function takeKind(c: Content, inv: ItemStack[], target: string, count: number): ItemStack[] {
  const out: ItemStack[] = [];
  let left = count;
  for (const s of [...inv]) {
    if (left <= 0) break;
    if (ungraded(s.id) !== target && itemDef(c, s.id)?.category !== target) continue;
    const n = Math.min(left, s.count);
    removeItem(inv, s.id, n);
    out.push({ id: s.id, count: n });
    left -= n;
  }
  return out;
}

/** How many of a recipe input you have: in your bag, and in the cart you pull (`cart`, its stored goods). */
export function haveFor(c: Content, e: Entity, take: RecipeTake, cart: readonly ItemStack[] = []): number {
  return [...bagOf(e), ...cart].reduce((n, s) => n + (fits(c, take, s.id) ? s.count : 0), 0);
}

/** How many of an input a recipe needs where work takes only this share of it (a heart's thrift): never less than one. */
export const takeCount = (t: RecipeTake, share = 1): number => Math.max(1, Math.ceil(t.count * share));

/** Why this person cannot start the recipe now (heat is the sim's to judge), or null. Inputs may come from the cart they pull. */
export function craftProblem(c: Content, e: Entity, id: string, cart: readonly ItemStack[] = [], share = 1): string | null {
  const r = c.recipes[id];
  const sh = e.actor?.sheet;
  if (!r || !sh) return 'You do not know how.';
  if (freeCraft(e, r)) return null;
  if (!sh.known?.includes(id)) return `You do not know how to make ${r.name.toLowerCase()} yet.`;
  if (sh.skills[r.skill].level < (r.level ?? 1)) return `Your ${r.skill} is not good enough for ${r.name.toLowerCase()}.`;
  if (r.tool && !hasTool(c, e, r.tool)) return `You need a tool to ${r.tool} with.`;
  if (r.mend) return mendProblem(c, e);
  if (r.enchant) {
    const plan = enchantPlan(c, e);
    if (typeof plan === 'string') return plan;
  }
  const short = r.takes.find((t) => haveFor(c, e, t, cart) < takeCount(t, share));
  return short ? `You need ${takeCount(short, share)} ${takeName(c, short)}.` : null;
}

/** The free-making cheat: no inputs, tool, skill, knowing, fire or workplace (mending and enchanting still need theirs). */
export function freeCraft(e: Entity, r: RecipeDef): boolean {
  return !!e.player?.cheats?.freeCraft && !r.mend && !r.enchant;
}

/** "log", "any hide". */
export function takeName(c: Content, t: RecipeTake): string {
  if (t.item !== undefined) return itemDef(c, t.item)?.name.toLowerCase() ?? t.item;
  const few = Object.values(c.items).filter((d) => d.tags?.includes(t.tag ?? '')).map((d) => d.name.toLowerCase());
  return few.length && few.length < 3 ? few.join(' or ') : `any ${t.tag ?? ''}`;
}

/** What learning a recipe is called: its own name, or the whole craft it belongs to ("iron gear"). */
export function craftName(c: Content, id: string): string {
  const r = c.recipes[id];
  return r?.lore ? `${c.gear.materials[r.lore]?.name ?? r.lore} gear` : (r?.name.toLowerCase() ?? id);
}

/** Adds a recipe, with every other of its lore, to what someone knows. */
export function learnRecipe(c: Content, known: string[], id: string): void {
  const lore = c.recipes[id]?.lore;
  for (const k of lore ? Object.keys(c.recipes).filter((o) => c.recipes[o]?.lore === lore) : [id]) if (!known.includes(k)) known.push(k);
}

/** Jobs whose folk teach a recipe (or its lore). */
export const teachersOf = (c: Content, id: string): string[] =>
  Object.keys(c.roles).filter((role) => c.roles[role]?.trade?.teach?.recipes.some((t) => t === id || (!!c.recipes[id]?.lore && c.recipes[t]?.lore === c.recipes[id]?.lore)));

/** A thing among `near` on their floor that burns what touches it, or is itself alight. */
export const fireIn = (c: Content, near: readonly Entity[], e: Entity): boolean => near.some((o) => Math.abs(o.z - e.z) < 1.5 && ablaze(c, o));

/** Burning, or a fire itself. */
export const ablaze = (c: Content, o: Entity): boolean => !o.dead && ((o.status.burning ?? 0) > 0 || !!thingDef(c, o.def).hot || !!thingDef(c, o.def).contact?.effects.some((f) => f.type === 'heat'));

/** Ticks a recipe takes this person: quicker with skill above what it needs, at most twice as fast. */
export function workTicks(c: Content, r: RecipeDef, e: Entity, dt: number, make = e.actor?.sheet.make): number {
  const over = (e.actor?.sheet.skills[r.skill].level ?? 1) - (r.level ?? 1);
  return Math.round((r.seconds / dt) * (1 - Math.min(0.5, over * c.rules.crafting.faster)) * paceTime(c, make));
}

/** How far along the work under way is (0..1), and whether it waits for you to come back to where you began. */
export function workProgress(c: Content, e: Entity): { recipe: RecipeDef; share: number; away: boolean } | null {
  const w = e.actor?.working;
  const r = w ? c.recipes[w.recipe] : undefined;
  if (!w || !r) return null;
  const ticks = e.player?.cheats?.quickCraft ? 1 : workTicks(c, r, e, TICK_DT);
  return { recipe: r, share: Math.min(1, w.t / Math.max(1, ticks)), away: Math.hypot(e.pos.x - w.x, e.pos.y - w.y) > c.rules.crafting.reach };
}

/** What a hitch's drag is reckoned against (kg). */
const MAN = 75;

/** Puller's speed share with this cart behind: heavier loads and softer ground drag more, and less on a beast heavier than a man (`mass`). */
export function towSpeed(c: Content, cart: Entity, ground: string, mass = MAN): number {
  const d = thingDef(c, cart.def);
  if (!d.hitch) return 1;
  const kg = d.body.mass + stackWeight(cart.stored ?? []);
  return 1 / (1 + kg * d.hitch.drag * Math.min(1, MAN / mass) * (c.materials[ground]?.roll ?? 1));
}

/** What the piece in these hands is worked from, if it can be worked at all. */
export function workedOf(c: Content, id: ItemId | null | undefined): GearMaterialDef['mends'] {
  const g = id ? parseGear(c.gear, mended(id)) : null;
  const m = g ? c.gear.materials[g.material] : undefined;
  return m?.mends ?? m?.worked;
}

/** The workplace a recipe needs: its own, or for mending, the one the held piece is worked at. */
export function recipeAt(c: Content, r: RecipeDef, e: Entity): string | undefined {
  return r.mend ? workedOf(c, e.actor?.weapon)?.at : r.at;
}

function mendProblem(c: Content, e: Entity): string | null {
  const id = e.actor?.weapon;
  const w = workedOf(c, id);
  const d = id ? itemDef(c, id) : undefined;
  if (!d) return 'Hold the piece you want to mend.';
  if (!w) return `You do not know how to mend ${d.name.toLowerCase()}.`;
  if ((d.wear ?? 0) >= (d.durability ?? 0)) return 'It needs no mending.';
  return bagOf(e).some((s) => ungraded(s.id) === w.item) ? null : `You need ${itemDef(c, w.item)?.name.toLowerCase() ?? w.item} to mend it.`;
}

/** What a recipe gives this maker: graded work comes out crude..masterwork from `at` steps (content/craftGrade `craftAid`), gear shaped as the maker chose (`sheet.make`) or its own way. */
export function madeItem(c: Content, r: RecipeDef, e: Entity, rng: Rng, at = 0): ItemId | undefined {
  const base = r.makes.item;
  if (!base || !r.grade) return base;
  const form = parseGear(c.gear, base)?.form ?? '';
  return gradedMake(c, base, at, rng, () => makeFor(c.gear, form, e.actor?.sheet.make ?? {}, 1 + rng.int(999999)));
}

export interface EnchantPlan {
  /** The held piece as it will be. */
  id: ItemId;
  rune: ItemId;
  shards: number;
  strength: number;
  enchant: string;
  /** The piece as held before, and how many like it are bound at once (a bunch of arrows: the form's `batch`). */
  held: ItemId;
  bunch: number;
  /** Strength it has now, and the most shards it could take from what you carry. */
  from: number;
  most: number;
}

/** Everything that can be bound into gear of a slot, named. */
const bindersOf = (c: Content, slot: string | undefined): string =>
  Object.values(c.gear.enchants).filter((d) => d.binds && (!d.slots || (slot !== undefined && d.slots.includes(slot)))).map((d) => itemDef(c, d.binds ?? '')?.name.toLowerCase() ?? '').join(', ').replace(/, ([^,]*)$/, ' or $1');

/** Binding a rune into the held piece: the first thing in the bag that fits it, and the shards chosen (`make.shards`, else all it can take); or why not. */
export function enchantPlan(c: Content, e: Entity, make = e.actor?.sheet.make): EnchantPlan | string {
  const held = e.actor?.weapon;
  const g = held ? parseGear(c.gear, mended(held)) : null;
  if (!held || !g) return 'Hold the piece you want to enchant.';
  const slot = c.gear.forms[g.form]?.slot;
  const bag = bagOf(e);
  const fitting = (en: string): boolean => !g.enchant || g.enchant === en;
  const pick = bag.map((s) => s.id).find((id) => {
    const en = Object.entries(c.gear.enchants).find(([, d]) => d.binds === id);
    return en && fitting(en[0]) && (!en[1].slots || (slot !== undefined && en[1].slots.includes(slot)));
  });
  const entry = pick ? Object.entries(c.gear.enchants).find(([, d]) => d.binds === pick) : undefined;
  if (!pick || !entry) return g.enchant ? `It is bound to ${c.gear.enchants[g.enchant]?.name.replace(/^of /, '') ?? 'something else'}: only more of the same takes.` : `You need something to bind into it: ${bindersOf(c, slot)}.`;
  const now = g.enchant ? (g.strength ?? 1) : 0;
  const room = c.gear.rules.strongest - now;
  if (room <= 0) return 'It can hold no more.';
  const most = Math.min(room, bagOf(e).reduce((n, s) => n + (itemDef(c, s.id)?.tags?.includes('shard') ? s.count : 0), 0));
  if (most < 1) return 'You need an aether crystal to bind it with.';
  const want = Number(make?.shards);
  const shards = want >= 1 ? Math.min(most, Math.floor(want)) : most;
  const strength = now + shards;
  // A name on it stays on it.
  const fresh = withTale(gearId({ ...g, enchant: entry[0], strength }), taleNo(held));
  const wear = itemDef(c, held)?.wear;
  const id = held === mended(held) || wear === undefined ? fresh : withWear(c, fresh, wear);
  return { id, rune: pick, shards, strength, enchant: entry[0], held, bunch: c.gear.forms[g.form]?.batch?.count ?? 1, from: now, most };
}

/** Chance the binding misfires: more for stronger bindings, less with skill above what it needs. */
export function misfireChance(c: Content, r: RecipeDef, e: Entity, strength: number): number {
  const m = c.rules.crafting.misfire;
  const over = (e.actor?.sheet.skills[r.skill].level ?? 1) - (r.level ?? 1);
  return Math.max(0, Math.min(1, m.base + m.perStrength * (strength - 1) - m.perLevel * over));
}

/** How many of what a recipe makes are in `stack` (gear of its form and material, of any grade or make). */
export function madeCount(c: Content, stack: readonly ItemStack[], r: RecipeDef, rid?: string): number {
  // A wall, kit or thing is kept as its piece (content/pieces).
  const id = r.makes.item ?? (rid && placesInWorld(r) ? pieceOf(rid) : undefined);
  const g = id && r.grade ? parseGear(c.gear, id) : null;
  return stack.reduce((n, s) => {
    const h = g ? parseGear(c.gear, s.id) : null;
    return n + (ungraded(s.id) === id || (g && h && h.form === g.form && h.material === g.material) ? s.count : 0);
  }, 0);
}

/** The first input `stack` lacks for a recipe, or null. */
export const shortOf = (c: Content, stack: readonly ItemStack[], r: RecipeDef): RecipeTake | undefined =>
  r.takes.find((t) => stack.reduce((n, s) => n + (fits(c, t, s.id) ? s.count : 0), 0) < t.count);

/**
 * Takes a recipe's inputs out of `stack`, then out of `more` for what it lacks (check `shortOf`/`craftProblem` first), and returns what it took.
 * Graded work takes the best of what fits first; other work the poorest, keeping good stuff for where it counts.
 */
export function takeInputs(c: Content, stack: ItemStack[], r: RecipeDef, more: ItemStack[] = [], share = 1): ItemStack[] {
  const taken: ItemStack[] = [];
  const way = r.grade ? -1 : 1;
  for (const t of r.takes) {
    let left = takeCount(t, share);
    for (const from of [stack, more]) {
      for (const s of from.filter((x) => fits(c, t, x.id)).sort((a, b) => way * (gradeOf(c, a.id) - gradeOf(c, b.id)))) {
        if (left <= 0) break;
        const n = Math.min(left, s.count);
        removeItem(from, s.id, n);
        taken.push({ id: s.id, count: n });
        left -= n;
      }
    }
  }
  return taken;
}

/** What a recipe would take from these stacks, leaving them as they are. */
export const wouldTake = (c: Content, stack: readonly ItemStack[], r: RecipeDef, more: readonly ItemStack[] = [], share = 1): ItemStack[] =>
  takeInputs(c, stack.map((s) => ({ ...s })), r, more.map((s) => ({ ...s })), share);

/** Recipes you are on the way to knowing: an input handled, told of by a crafter, or watched being made (one for each lore). */
export function halfKnown(c: Content, e: Entity): string[] {
  const sh = e.actor?.sheet;
  if (!sh) return [];
  const known = new Set(sh.known ?? []);
  const touched = new Set(sh.touched ?? []);
  const lores = new Set<string>();
  return Object.entries(c.recipes)
    .filter(([id, r]) => !known.has(id) && (sh.hinted?.includes(id) || (sh.watched?.[r.lore ?? id] ?? 0) > 0 || r.takes.some((t) => touched.has(t.item ?? t.tag ?? ''))))
    .filter(([, r]) => !r.lore || (!lores.has(r.lore) && !!lores.add(r.lore)))
    .map(([id]) => id);
}

/** The workplace of `kind` among `near` (things round `e`) on its floor, if any. */
export const workplaceIn = (c: Content, near: readonly Entity[], e: Entity, kind: string): Entity | undefined =>
  near.find((o) => !o.dead && Math.abs(o.z - e.z) < 1.5 && thingDef(c, o.def).workplace === kind);

/** Whose a workplace is now: a crafter who rents theirs out, standing by it (`near`: those round it). */
export const keeperIn = (c: Content, near: readonly Entity[], at: Entity): Entity | undefined =>
  near.find((o) => !!o.npc && !o.dead && !!c.roles[o.npc.role]?.trade?.rent && Math.abs(o.z - at.z) < 1.5);

/** The stuff working a recipe strikes, for its strokes and dust: what is worked (first input, the piece mended, else what it makes) and the workplace's. */
export function workMaterials(c: Content, r: RecipeDef, e: Entity): { worked: string; at?: string } {
  const t = r.takes[0];
  const id = r.mend ? e.actor?.weapon : (t?.item ?? (t?.tag ? Object.keys(c.items).find((k) => c.items[k]?.tags?.includes(t.tag ?? '')) : undefined));
  const worked = (id ? itemDef(c, id)?.material : undefined) ?? madeMaterial(c, r);
  const kind = recipeAt(c, r, e);
  const at = kind ? Object.values(c.things).find((d) => d.workplace === kind)?.material : undefined;
  return at ? { worked, at } : { worked };
}

/** What a finished recipe is made of: the item, the thing set down, or the cell laid. */
export function madeMaterial(c: Content, r: RecipeDef): string {
  const m = r.makes;
  return (m.item ? itemDef(c, m.item)?.material : undefined) ?? (m.thing ? thingDef(c, m.thing).material : undefined) ?? (m.tile ? c.tiles[tileCode(m.tile)]?.material : undefined) ?? 'wood';
}
