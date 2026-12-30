// Checks the making tables: every yield's loot table and skill, every recipe's inputs, outputs, skill and made stuff exist
import { SHAPE_LEDGER } from './shapeTable';
import type { Content, YieldDef } from '../types';
import { itemDef, scrapTag } from './itemDefs';
import { madeMaterial } from './crafting';

export function recipeProblems(c: Content): string[] {
  const out: string[] = [];
  const tags = new Set([...Object.values(c.items).flatMap((d) => d.tags ?? []), ...Object.keys(c.gear.materials).map(scrapTag)]);
  const yieldOk = (where: string, y: YieldDef | undefined): void => {
    if (!y) return;
    if (!c.loot[y.loot]) out.push(`${where}: unknown yield loot ${y.loot}`);
    if (!c.rules.skills[y.skill]) out.push(`${where}: unknown yield skill ${y.skill}`);
  };
  for (const [id, m] of Object.entries(c.materials)) yieldOk(`material ${id}`, m.yield);
  for (const t of Object.values(c.tiles)) yieldOk(`tile ${t.id}`, t.yield);
  for (const [id, r] of Object.entries(c.recipes)) {
    const w = `recipe ${id}`;
    if (!c.rules.skills[r.skill]) out.push(`${w}: unknown skill ${r.skill}`);
    if (!(r.seconds > 0) || (!r.takes.length && !r.mend && !r.enchant)) out.push(`${w}: needs inputs and a time`);
    for (const t of r.takes) {
      if (t.item !== undefined ? !itemDef(c, t.item) : !t.tag || !tags.has(t.tag)) out.push(`${w}: unknown input ${t.item ?? t.tag ?? ''}`);
      if (!(t.count >= 1)) out.push(`${w}: input counts start at 1`);
    }
    if (!r.mend && !r.enchant && [r.makes.item, r.makes.thing, r.makes.tile, r.makes.structure, r.makes.hull].filter((x) => x !== undefined).length !== 1) out.push(`${w}: makes one item or one thing`);
    if (r.makes.item !== undefined && !itemDef(c, r.makes.item)) out.push(`${w}: unknown item ${r.makes.item}`);
    if (r.makes.thing !== undefined && !c.things[r.makes.thing]) out.push(`${w}: unknown thing ${r.makes.thing}`);
    if (r.makes.tile !== undefined && c.tileIds[r.makes.tile] === undefined) out.push(`${w}: unknown tile ${r.makes.tile}`);
    if (r.makes.shape !== undefined && !SHAPE_LEDGER.includes(r.makes.shape)) out.push(`${w}: unknown shape ${r.makes.shape}`);
    if (r.makes.structure !== undefined && !c.structures[r.makes.structure]) out.push(`${w}: unknown building ${r.makes.structure}`);
    if (!r.mend && !r.enchant && !c.materials[madeMaterial(c, r)]?.sound) out.push(`${w}: what it makes has no material to sound and look like`);
  }
  return out;
}
