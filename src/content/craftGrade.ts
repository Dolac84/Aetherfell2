// How well made and gathered things come out (crude..masterwork): skill, what they are made from, where, with what tool and how carefully; and the odds told before
import type { Content, Entity, ItemId, ItemStack, RecipeDef, Rng } from '../types';
import { bagOf, splitGrade, unbound } from '../types';
import { itemDef, mended } from './itemDefs';
import { gearId, parseGear } from './gearItems';
import { thingDef } from './helpers';

/** How good an item is to make things from: its gear quality or grade mark, plus what its stuff is (`ItemDef.grade`). */
export function gradeOf(c: Content, id: ItemId): number {
  const plain = unbound(mended(id));
  const g = parseGear(c.gear, plain);
  if (g) return c.gear.qualities[g.quality]?.rank ?? 0;
  const { base, grade } = splitGrade(plain);
  return (grade ? (c.gear.qualities[grade]?.rank ?? 0) : 0) + (c.items[base]?.grade ?? 0);
}

/** Mean quality of what a recipe took. */
export function meanGrade(c: Content, taken: readonly ItemStack[]): number {
  const n = taken.reduce((k, s) => k + s.count, 0);
  return n ? taken.reduce((k, s) => k + gradeOf(c, s.id) * s.count, 0) / n : 0;
}

/** The quality ladder, lowest first. */
function ladder(c: Content): [string, number][] {
  return Object.entries(c.gear.qualities)
    .map(([k, d]): [string, number] => [k, d.rank])
    .sort((a, b) => a[1] - b[1]);
}

/** The same item at the quality of this rung (gear by its quality; other goods by a grade mark, none at rank 0). */
export function graded(c: Content, id: ItemId, rank: number): ItemId {
  const q = ladder(c).find(([, r]) => r === rank)?.[0];
  if (!q) return id;
  const g = parseGear(c.gear, id);
  if (g) return gearId({ ...g, quality: q });
  const base = splitGrade(id).base;
  return rank === 0 ? base : `${base}^${q}`;
}

/** Rolls a rung from `at`, spread evenly `rules.crafting.grade.spread` either way. */
export function rollRank(c: Content, at: number, rng: Rng): number {
  const s = c.rules.crafting.grade.spread;
  const l = ladder(c);
  return Math.max(l[0]?.[1] ?? 0, Math.min(l[l.length - 1]?.[1] ?? 0, Math.round(at + rng.range(-s, s))));
}

/** The share of rolls from `at` landing on each quality, most likely first. */
export function rankOdds(c: Content, at: number): { quality: string; share: number }[] {
  const s = c.rules.crafting.grade.spread;
  const l = ladder(c);
  return l
    .map(([quality, r], i) => {
      const lo = Math.max(at - s, i === 0 ? -Infinity : r - 0.5);
      const hi = Math.min(at + s, i === l.length - 1 ? Infinity : r + 0.5);
      return { quality, share: Math.max(0, hi - lo) / (2 * s) };
    })
    .filter((o) => o.share > 0.005)
    .sort((a, b) => b.share - a.share);
}

/** Where graded work stands before the dice, in grade steps by cause; `at` is their sum. */
export interface CraftAid {
  skill: number;
  inputs: number;
  place: number;
  tool: number;
  pace: number;
  at: number;
}

/**
 * The steps a maker's work stands at: Craft over the recipe's level, the mean quality of what it takes (`from`), the workplace it needs
 * (`kind`, battered or sound) and the other workplaces at hand round it (`near`), the tool's own quality and wear, and the pace chosen.
 */
export function craftAid(c: Content, r: RecipeDef, e: Entity, near: readonly Entity[], kind: string | undefined, from: number, make = e.actor?.sheet.make): CraftAid {
  const g = c.rules.crafting.grade;
  const sh = e.actor?.sheet;
  const skill = ((sh?.skills[r.skill].level ?? 1) - (r.level ?? 1)) / g.perLevel;
  const inputs = from * g.inputs;
  const works = near.filter((o) => !o.dead && Math.abs(o.z - e.z) < 1.5 && !!thingDef(c, o.def).workplace);
  const own = kind ? works.find((o) => thingDef(c, o.def).workplace === kind) : undefined;
  const kin = new Set(works.map((o) => thingDef(c, o.def).workplace)).size - (own ? 1 : 0);
  const hp = own ? thingDef(c, own.def).health?.hp : undefined;
  const place = Math.min(g.kinMost, kin) * g.kin + (own && hp && own.hp < hp * g.battered.below ? g.battered.grade : 0);
  let tool = 0;
  if (r.tool) {
    const held = e.actor?.weapon;
    const id = held && itemDef(c, held)?.tool === r.tool ? held : bagOf(e).find((s) => itemDef(c, s.id)?.tool === r.tool)?.id;
    const d = id ? itemDef(c, id) : undefined;
    if (id && d) tool = gradeOf(c, id) * g.tool + ((d.wear ?? 0) < (d.durability ?? 1) * g.worn.below ? g.worn.grade : 0);
  }
  const pace = c.rules.crafting.paces[make?.pace ?? '']?.grade ?? 0;
  return { skill, inputs, place, tool, pace, at: skill + inputs + place + tool + pace };
}

/** How much longer (or shorter) the pace chosen makes the work. */
export const paceTime = (c: Content, make: Readonly<Record<string, string>> | undefined): number => c.rules.crafting.paces[make?.pace ?? '']?.time ?? 1;

/** What a graded recipe gives at `at` steps: gear shaped as the maker chose (`make`), other goods with their grade mark. */
export function gradedMake(c: Content, base: ItemId, at: number, rng: Rng, make: () => number): ItemId {
  const rank = rollRank(c, at, rng);
  const g = parseGear(c.gear, base);
  return g ? graded(c, gearId({ ...g, make: make() }), rank) : graded(c, base, rank);
}

/** "fine", "masterwork", "plain" for ordinary work. */
export const qualityWord = (c: Content, quality: string): string => (c.gear.qualities[quality]?.name || 'plain').toLowerCase();
