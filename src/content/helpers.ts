import { SEEN } from './looksSeen';
import { CONTENT } from './index';
import type { ActorData, Content, NameStyle, News, ReadonlyTiles, RoleDef, Creature, Entity, FactionId, ItemDef, ItemStack, Rng, SkillId, StatusDef, ThingDef } from '../types';
import { itemDef } from './itemDefs';
import { rollGear } from './gearItems';

/** "a forge", "an anvil": the name with the article its first sound takes. */
export function aName(name: string): string {
  return `${/^[aeiou]/i.test(name) && !/^(one|use|usu|uni|eu)/i.test(name) ? 'an' : 'a'} ${name}`;
}

/** Fills {name} slots in a line of text from content ("Kill {count} of them"); {a:name} puts "a" or "an" before it. Unknown slots stay as they are. */
export function fillText(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(a:)?(\w+)\}/g, (m, a: string | undefined, k: string) => (k in vars ? (a ? aName(String(vars[k])) : String(vars[k])) : m));
}

const COMPASS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];

/** The compass word for the way from one spot to another. */
export function direction(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  const i = Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return COMPASS[i] ?? 'north';
}

/** "wolves" for a wolf: the definition's plural, or its name plus s. */
export function pluralName(def: ThingDef): string {
  return def.plural ?? `${def.name}s`;
}

/**
 * A name made from a style: one pattern, then one word per `{part}` in it. `pick` chooses from a list, told which
 * slot it is choosing (-1 the pattern, else the part's place in `style.parts`), so callers keep their own rolls.
 */
export function composeName(style: NameStyle | undefined, pick: (list: readonly string[], slot: number) => string | undefined): { name: string; words: Record<string, string> } {
  const words: Record<string, string> = {};
  if (!style) return { name: '', words };
  Object.entries(style.parts).forEach(([part, list], slot) => (words[part] = pick(list, slot) ?? ''));
  return { name: fillText(pick(style.patterns, -1) ?? '', words), words };
}

/**
 * One entry of a list where each takes `weight` slots (default 1), skipping those `fits` turns down. `at(total)` is the
 * caller's own roll in [0, total), so with even weights a pick is just the old `list[roll % length]`.
 */
export function pickWeighted<T extends { weight?: number }>(list: readonly T[], at: (total: number) => number, fits: (e: T) => boolean = () => true): T | undefined {
  let total = 0;
  for (const e of list) if (fits(e)) total += Math.max(0, e.weight ?? 1);
  if (total <= 0) return undefined;
  let left = at(total);
  for (const e of list) {
    if (!fits(e)) continue;
    left -= Math.max(0, e.weight ?? 1);
    if (left < 0) return e;
  }
  return undefined;
}

/** The made-up part of a place's name ("Ashford" from "Ruins of Ashford"), read back through its site's name pattern. */
export function siteBaseName(c: Content, kind: string, name: string): string {
  for (const pattern of c.sites[kind]?.name ?? []) {
    const at = pattern.indexOf('{base}');
    if (at < 0) continue;
    const before = pattern.slice(0, at);
    const after = pattern.slice(at + '{base}'.length);
    if (name.length > before.length + after.length && name.startsWith(before) && name.endsWith(after)) return name.slice(before.length, name.length - after.length);
  }
  return name;
}

/** Fallback for ids that are missing (e.g. from an older save) so nothing crashes. */
export const UNKNOWN_THING: ThingDef = {
  name: 'something',
  body: { radius: 0.3, height: 0.5, mass: 1, solid: false },
  material: 'wood',
  sprite: 'unknown',
};

export function thingDef(c: Content, id: string): ThingDef {
  return c.things[id] ?? UNKNOWN_THING;
}

/** Walks, fights and thinks for itself: an animal, a monster or a villager, all the same to the systems. */
export function isCreature(e: Entity): e is Creature {
  return e.actor !== undefined && e.ai !== undefined;
}

/** A creature on the travellers' side (someone hired into the party): it follows them and they can see to its gear. */
const PLAIN: NonNullable<RoleDef['knows']> = { keep: 1, places: 3, talk: 1, gossip: 1 };
/** How much someone knows and tells, by what they are in their place (an elder far more than most). */
export const knowsOf = (c: Content, e: Entity): NonNullable<RoleDef['knows']> => c.roles[e.npc?.role ?? '']?.knows ?? PLAIN;

export function isFollower(c: Content, e: Entity): e is Creature {
  return !e.player && !e.dead && isCreature(e) && e.faction === c.rules.factions.player;
}

/**
 * Whether others see this thing as dangerous: a traveller, or a creature whose brain hunts (and, for a person, who likes to).
 * Skittish creatures keep their distance from these.
 */
export function looksDangerous(c: Content, e: Entity): boolean {
  if (e.player) return true;
  const brain = c.brains[thingDef(c, e.def).brain ?? ''];
  const likes = e.ai?.likes;
  return (brain?.behaviours.some((b) => b.do === 'hunt') ?? false) && (!likes || (likes.hunt ?? 0) > 0);
}

/** Shut up tight against whatever would eat it. */
export function isShut(c: Content, status: Readonly<Record<string, number>>): boolean {
  for (const id in status) if (c.statuses[id]?.shut) return true;
  return false;
}

/** The share of its weight a shove feels while it is rolled up into a ball, or 0 when it is not. */
export function rolling(c: Content, status: Readonly<Record<string, number>>): number {
  for (const id in status) if (c.statuses[id]?.rolls) return c.statuses[id].rolls;
  return 0;
}

/** Combined movement multiplier from every active status. */
export function moveFactor(c: Content, status: Readonly<Record<string, number>>): number {
  let m = 1;
  for (const id in status) m *= c.statuses[id]?.move ?? 1;
  return m;
}

/** How much longer its blows take to get under way, from every active status. */
export function swingSlow(c: Content, status: Readonly<Record<string, number>>): number {
  let m = 1;
  for (const id in status) m *= c.statuses[id]?.slows ?? 1;
  return m;
}

/** Share of its sight left to a brain, from every active status. */
export function sightLeft(c: Content, status: Readonly<Record<string, number>>): number {
  let m = 1;
  for (const id in status) m *= c.statuses[id]?.sight ?? 1;
  return m;
}

/** Radians its aim has wandered to at `tick`: a slow roll nobody quite controls, the same for its blows and its view. */
export function unsteady(c: Content, e: Entity, tick: number): number {
  let most = 0;
  for (const id in e.status) most = Math.max(most, c.statuses[id]?.sway ?? 0);
  if (!most) return 0;
  const t = tick + e.id * 37;
  return most * (0.65 * Math.sin(t * 0.09) + 0.35 * Math.sin(t * 0.217));
}

/** Any active status that drags the feet. */
export function limps(c: Content, status: Readonly<Record<string, number>>): boolean {
  for (const id in status) if ((status[id] ?? 0) > 0 && c.statuses[id]?.limps) return true;
  return false;
}

/** How much more of a kind of harm a body takes from its active statuses (soaked: lightning). */
export function statusWeakness(c: Content, status: Readonly<Record<string, number>>, kind: string): number {
  let m = 1;
  for (const id in status) if ((status[id] ?? 0) > 0) m *= c.statuses[id]?.weak?.[kind as keyof NonNullable<StatusDef['weak']>] ?? 1;
  return m;
}

/** Share of the noise it makes (`quiet`) or of its hearing (`ears`) that its statuses leave a body. */
export function soundShare(c: Content, status: Readonly<Record<string, number>>, of: 'quiet' | 'ears'): number {
  let m = 1;
  for (const id in status) if ((status[id] ?? 0) > 0) m = Math.min(m, c.statuses[id]?.[of] ?? 1);
  return m;
}

/** Any active status that lets no word out. */
export function isMute(c: Content, status: Readonly<Record<string, number>>): boolean {
  for (const id in status) if ((status[id] ?? 0) > 0 && c.statuses[id]?.mute) return true;
  return false;
}

/** Any active status that stops acting (stagger). */
export function isDisabled(c: Content, status: Readonly<Record<string, number>>): boolean {
  for (const id in status) if (c.statuses[id]?.disables) return true;
  return false;
}

/** Lying on the ground: struck down, or knocked flat by something heavier. */
export function isFloored(c: Content, e: Entity): boolean {
  if ((e.player?.downed ?? 0) > 0) return true;
  for (const id in e.status) if ((e.status[id] ?? 0) > 0 && c.statuses[id]?.tags.includes('down')) return true;
  return false;
}

/** Any active status that makes creatures panic (burning). */
export function isPanicking(c: Content, status: Readonly<Record<string, number>>): boolean {
  for (const id in status) if (c.statuses[id]?.panic) return true;
  return false;
}

/** Rolls a drop table with the sim's seeded random numbers. */
export function rollLoot(c: Content, id: string, rng: Rng, deep = 0): ItemStack[] {
  const out: ItemStack[] = [];
  for (const e of c.loot[id]?.entries ?? []) {
    if (e.deep !== undefined && deep < e.deep) continue;
    if (!rng.chance(e.chance)) continue;
    const id = e.gear ? rollGear(c.gear, rng, e.gear) : e.item;
    if (id) out.push({ id, count: e.min + rng.int(e.max - e.min + 1) });
  }
  return out;
}

/** Experience a skill needs to go from this level to the next. */
export function skillXp(level: number): number {
  return 20 + level * level * 12;
}

/** One level up in a skill, with what that level grows (shared by growing by doing and the making screen). */
export function raiseSkill(content: Content, e: Entity, sk: SkillId): void {
  const a = e.actor;
  if (!a) return;
  a.sheet.skills[sk].level++;
  const grow = content.rules.skills[sk];
  a.sheet.maxStamina += grow.maxStamina ?? 0;
  a.sheet.maxMana += grow.maxMana ?? 0;
  e.maxHp += grow.maxHp ?? 0;
}

/** Weight of a pile of item stacks (kg). */
export function stackWeight(items: readonly ItemStack[]): number {
  let w = 0;
  for (const s of items) w += (itemDef(CONTENT, s.id)?.weight ?? 0) * s.count;
  return w;
}

/** Kilograms a thing weighs as it lies: a loose item by its stack, anything else by its body. */
export function weighs(c: Content, e: Entity): number {
  return e.item ? (itemDef(c, e.item.id)?.weight ?? 0) * e.item.count : thingDef(c, e.def).body.mass;
}

/** How fast an item leaves the hands at a full throw: light things fly further, things made to be thrown at their own speed. */
export function throwSpeed(def: ItemDef, might: number): number {
  return (def.thrown?.speed ?? Math.max(5, 13 - def.weight * 1.2)) * (1 + might * 0.03);
}

/** Whether a body can be lifted in both hands (crates, pots, barrels): marked `carry`, light enough, not already carried. */
export function liftable(c: Content, o: Entity): boolean {
  const d = thingDef(c, o.def);
  return !!d.carry && d.body.mass <= 60 && o.heldBy === null && !o.dead;
}

/** How fast a carried body leaves the hands at a full heave: heavy things fly short, strong arms throw further. */
export function heaveSpeed(mass: number, might: number): number {
  return Math.max(4, 15 - mass * 0.18) * (1 + might * 0.04);
}

/** Whether breaking a thing spills loot (crates, urns): it has health, drops loot when destroyed, and is not a creature. */
export function holdsLoot(c: Content, o: Entity): boolean {
  const d = thingDef(c, o.def);
  return !o.actor && !o.dead && o.heldBy === null && !!d.health && !!d.onDestroy?.loot;
}

/** Marks a body that has spent its wind until it has enough back (rules.wind). */
export function feelWind(c: Content, e: Entity): void {
  const s = e.actor?.sheet;
  if (!s) return;
  const W = c.rules.wind;
  const share = s.stamina / Math.max(1, s.maxStamina);
  if (share < W.from || ((e.status[W.status] ?? 0) > 0 && share < W.until)) e.status[W.status] = 4;
}

/** Stamina comes back while a body is not sprinting: slowly behind a raised guard or while winding a blow up. */
/** `burden`: its worn gear's share of what it can carry (content/pace.ts burdenOf), which slows getting its wind back. */
export function restStamina(c: Content, a: ActorData, dt: number, burden = 0): void {
  const s = a.sheet;
  s.stamina = Math.min(s.maxStamina, s.stamina + (a.guard ? 4 : 14) * (a.charge ? c.rules.combat.charge.regen : 1) * (s.rested ?? 1) * (1 - Math.min(c.rules.burden.most, burden * c.rules.burden.rest)) * dt);
}

type Sides = Readonly<Record<FactionId, Readonly<Record<FactionId, number>>>>;

/** How `e` feels about `o`, -1..1: its own feeling if it has one, else what its side feels about theirs. */
export function feelingOf(sides: Sides, e: Entity, o: Entity): number {
  if (o === e) return 1;
  return e.ai?.feels?.[o.id] ?? (o.faction === e.faction ? 1 : o.guise === e.faction ? SEEN.guise.feel : (sides[e.faction]?.[o.faction] ?? 0));
}

/** Moves `e`'s own feeling about `o` by `by`; only the latest `remember` people are kept (the oldest go first). */
export function sway(sides: Sides, remember: number, e: Entity, o: Entity, by: number): void {
  if (!e.ai || o === e) return;
  const now = Math.max(-1, Math.min(1, feelingOf(sides, e, o) + by));
  const feels = (e.ai.feels ??= {});
  delete feels[o.id];
  feels[o.id] = now;
  const keys = Object.keys(feels);
  if (keys.length > remember) delete feels[Number(keys[0])];
}

/** A body swims (not wades) where the water is deep and it is below the surface: the sim and its picture agree. */
export function swimming(tiles: ReadonlyTiles, x: number, y: number, z: number): boolean {
  const surf = tiles.waterLevel(x, y);
  return tiles.ground(x, y) < surf - 0.6 && z < surf;
}

/** Is this body swimming (whoever is aboard a boat is not, however deep in a trough she rides)? */
export const swims = (tiles: ReadonlyTiles, e: Pick<Entity, 'pos' | 'z' | 'aboard'>): boolean => e.aboard === undefined && swimming(tiles, e.pos.x, e.pos.y, e.z);

/** Keeps a piece of news on a person (a killing replaces the beating that led to it); the oldest are forgotten. Whether it was new to them. */
export function keepNews(c: Content, o: Entity, n: News): boolean {
  if (!o.ai) return false;
  const list = (o.ai.news ??= []);
  if (list.some((x) => x.did === n.did && x.doer === n.doer && x.whom === n.whom)) return false;
  if (c.rules.law.crimes[n.did]?.on === 'kill') o.ai.news = list.filter((x) => x.doer !== n.doer || x.whom !== n.whom);
  o.ai.news.push({ ...n });
  while (o.ai.news.length > c.barkRules.news.keep * knowsOf(c, o).keep) o.ai.news.shift();
  return true;
}
