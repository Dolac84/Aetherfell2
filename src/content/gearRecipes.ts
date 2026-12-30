// Gear recipes made from the gear tables (every form in every material with a `worked` item), and notes on any recipe as items `notes:<recipe>`
import type { GearTables, ItemDef, ItemId, RecipeDef } from '../types';
import { gearId } from './gearItems';
import { scrapTag } from './itemDefs';

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** `make:<form>:<material>`: one worked item per kg of the piece, learned once you have held that item. */
export function gearRecipes(t: GearTables): Record<string, RecipeDef> {
  const out: Record<string, RecipeDef> = {};
  for (const [fid, f] of Object.entries(t.forms)) {
    for (const [mid, m] of Object.entries(t.materials)) {
      if (!m.worked || !f.families.includes(m.family)) continue;
      const b = f.batch;
      const count = Math.max(1, Math.round(f.weight * m.weight * (b?.count ?? 1)));
      out[`make:${fid}:${mid}`] = {
        name: capital(`${m.name} ${f.name}`),
        takes: [{ item: m.worked.item, count }, ...(m.worked.needs ?? []), ...(b?.needs ?? [])],
        makes: { item: gearId({ form: fid, material: mid, quality: 'common' }), ...(b ? { count: b.count } : {}) },
        at: m.worked.at,
        skill: 'craft',
        level: m.worked.level ?? 1,
        seconds: 6 + 3 * count,
        grade: true,
        // Hard stuff is a craft to be taught, not guessed at from a bar.
        ...((m.worked.level ?? 1) >= 3 ? { discover: false, lore: mid } : {}),
      };
    }
  }
  // One battered piece gives back one load of its stuff, as good as the piece was made: old steel is worth carrying home.
  for (const [mid, m] of Object.entries(t.materials)) {
    if (!m.worked) continue;
    const metal = m.family === 'metal';
    out[`scrap:${mid}`] = { name: `${metal ? 'Melt down' : 'Cut up'} old ${m.name}`, takes: [{ tag: scrapTag(mid), count: 1 }], makes: { item: m.worked.item }, ...(metal ? { at: 'forge' } : {}), skill: 'craft', seconds: metal ? 6 : 3, grade: true };
  }
  return out;
}

/** `notes:<recipe>` (or `notes:<lore>`) for all that handling the parts never teaches: found in archives and ruins, they teach it when picked up; dearer for harder work. */
export function recipeNotes(recipes: Readonly<Record<string, RecipeDef>>, t: GearTables): Record<ItemId, ItemDef> {
  const out: Record<ItemId, ItemDef> = {};
  for (const [rid, r] of Object.entries(recipes)) {
    const id = r.lore ?? rid;
    if (r.discover !== false || out[`notes:${id}`]) continue;
    // Each sheet its own shade of parchment, so no two notes look alike.
    let h = 11;
    for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    const tint = ((180 + (h & 63)) << 16) | ((150 + ((h >>> 6) & 63)) << 8) | (90 + ((h >>> 12) & 127));
    out[`notes:${id}`] = { name: `Notes on ${r.lore ? `${t.materials[r.lore]?.name ?? r.lore} gear` : r.name.toLowerCase()}`, category: 'material', weight: 0.1, value: 10 + 15 * (r.level ?? 1), tint, recipe: rid, look: { form: 'scroll', fill: tint } };
  }
  return out;
}
