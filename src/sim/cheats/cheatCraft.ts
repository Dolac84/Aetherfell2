// Debug cheats for gathering and making: learn recipes, get what a recipe takes, piles of materials, set a skill, set down any thing
import type { CheatDef, CheatValue, Content, Entity, ItemId, SimContext } from '../../types';
import { addItem, bagOf } from '../../types';
import { aName, itemDef } from '../../content';

/** Every item id there is, plain ones and the gear the recipes make. */
function allItems(c: Content): ItemId[] {
  const made = Object.values(c.recipes).map((r) => r.makes.item).filter((id): id is ItemId => !!id);
  return [...new Set([...Object.keys(c.items), ...made])];
}

const toolOf = (c: Content, kind: string): ItemId | undefined => allItems(c).find((id) => itemDef(c, id)?.tool === kind);
const taggedOf = (c: Content, tag: string): ItemId | undefined => Object.keys(c.items).find((id) => c.items[id]?.tags?.includes(tag));

export function craftCheat(ctx: SimContext, e: Entity, def: CheatDef, value: CheatValue, tell: (text: string) => void): boolean {
  const { content } = ctx;
  const sh = e.actor?.sheet;
  const a = def.action;
  if (!sh) return false;
  const num = (lo: number, hi: number): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(lo, Math.min(hi, value)) : lo);
  switch (a.type) {
    case 'learnRecipe': {
      const r = typeof value === 'string' ? content.recipes[value] : undefined;
      if (!r || typeof value !== 'string') return tell('no such recipe.'), true;
      const known = (sh.known ??= []);
      if (!known.includes(value)) known.push(value);
      tell(`you know how to make ${r.name.toLowerCase()} (K).`);
      return true;
    }
    case 'learnAllRecipes': {
      const known = (sh.known ??= []);
      const before = known.length;
      for (const id of Object.keys(content.recipes)) if (!known.includes(id)) known.push(id);
      tell(`learned ${known.length - before} recipes (K).`);
      return true;
    }
    case 'giveRecipe': {
      const r = typeof value === 'string' ? content.recipes[value] : undefined;
      if (!r) return tell('no such recipe.'), true;
      const bag = bagOf(e);
      for (const t of r.takes) {
        const id = t.item ?? (t.tag ? taggedOf(content, t.tag) : undefined);
        if (id) addItem(bag, id, t.count * a.times);
      }
      const tool = r.tool ? toolOf(content, r.tool) : undefined;
      if (tool && !bag.some((s) => itemDef(content, s.id)?.tool === r.tool) && itemDef(content, e.actor?.weapon ?? '')?.tool !== r.tool) addItem(bag, tool, 1);
      tell(`what ${r.name.toLowerCase()} takes, ${a.times} times over${tool ? ', and a tool' : ''}${r.at ? ` (it is made at ${aName(r.at)})` : ''}.`);
      return true;
    }
    case 'giveCategory': {
      const ids = Object.keys(content.items).filter((id) => a.categories.includes(content.items[id]?.category ?? '') && !content.items[id]?.recipe);
      for (const id of ids) addItem(bagOf(e), id, content.items[id]?.category === 'tool' ? 1 : a.count);
      tell(`${ids.length} kinds of ${a.categories.join(' and ')}.`);
      return true;
    }
    case 'setSkill': {
      const s = (sh.skills as Record<string, { level: number } | undefined>)[a.skill];
      if (!s) return tell('no such skill.'), true;
      s.level = num(1, 100);
      tell(`${a.skill} is now ${s.level}.`);
      return true;
    }
    case 'placeThing': {
      const d = typeof value === 'string' ? content.things[value] : undefined;
      if (!d || d.brain || typeof value !== 'string') return tell('no such thing.'), true;
      const x = e.pos.x + Math.cos(e.angle) * a.distance;
      const y = e.pos.y + Math.sin(e.angle) * a.distance;
      const z = Math.max(e.z, ctx.tiles.ground(x, y));
      ctx.spawn(value, x, y, { z, prevZ: z, angle: e.angle + Math.PI });
      tell(`${aName(d.name.toLowerCase())} is set down.`);
      return true;
    }
    default:
      return false;
  }
}
