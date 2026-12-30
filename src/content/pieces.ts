// Building pieces you hold and place: every recipe that lays a cell, paves, raises a kit or sets a thing down makes a piece item (`piece:<recipe>`) whose `places` names that recipe
import type { ArtDef, ArtId, Content, ItemDef, ItemId, MaterialDef, RecipeDef, ThingDef, TileInfo } from '../types';
import { pieceForm } from './pieceArt';
import { tileCode } from './tiles';

/** The item id of the piece a placing recipe makes. */
export const pieceOf = (recipe: string): ItemId => `piece:${recipe}`;

/** Does this recipe make something put in the world where you aim (a cell, paving, a kit, a thing), rather than an item? */
export const placesInWorld = (r: RecipeDef): boolean => !r.makes.item && !r.mend && !r.enchant && !!(r.makes.tile || r.makes.structure || r.makes.thing);

/** The recipe a held item places (its `places`), if it is a piece. */
export function placedBy(c: Pick<Content, 'items' | 'recipes'>, id: ItemId | null | undefined): RecipeDef | undefined {
  const r = id ? c.items[id]?.places : undefined;
  return r ? c.recipes[r] : undefined;
}

type Tables = {
  items: Readonly<Record<ItemId, ItemDef>>;
  tiles: Readonly<Record<number, TileInfo>>;
  things: Readonly<Record<string, ThingDef>>;
  materials: Readonly<Record<string, MaterialDef>>;
};

/** One piece item for each placing recipe: named after it, weighing what went into it, coloured like what it lays. */
export function pieceItems(recipes: Readonly<Record<string, RecipeDef>>, t: Tables, art: Readonly<Record<ArtId, ArtDef>>): Record<ItemId, ItemDef> {
  const out: Record<ItemId, ItemDef> = {};
  for (const [id, r] of Object.entries(recipes)) {
    if (!placesInWorld(r)) continue;
    const tile = r.makes.tile ? t.tiles[tileCode(r.makes.tile)] : undefined;
    const thing = r.makes.thing ? t.things[r.makes.thing] : undefined;
    const material = tile?.material ?? thing?.material ?? 'wood';
    const rgb = tile?.far;
    const tint = rgb ? (rgb[0] << 16) | (rgb[1] << 8) | rgb[2] : (t.materials[material]?.debris?.colour ?? 0x9a7048);
    const weight = r.takes.reduce((n, k) => n + k.count * (k.item ? (t.items[k.item]?.weight ?? 1) : 0.5), 0);
    const value = Math.max(1, Math.round(r.takes.reduce((n, k) => n + k.count * (k.item ? (t.items[k.item]?.value ?? 1) : 1), 0) * 1.2));
    const big = !!(r.makes.structure || r.makes.thing);
    // A thing is shown as itself, a building kit as a little model of it.
    const own = r.makes.structure ? 'house' : thing?.sprite && art[thing.sprite] ? `@${thing.sprite}` : 'bundle';
    out[pieceOf(id)] = { name: r.name, category: 'material', weight: Math.round(weight * 10) / 10, value, tint, material, places: id, look: { form: big ? own : pieceForm(id), ...(r.makes.structure ? { shell: 0xa88a50, glow: 0xf0c060, size: (r.level ?? 1) > 2 ? 1.3 : 1.05, features: (r.level ?? 1) > 2 ? ['chimney'] : [] } : big ? { size: 1.15 } : {}) } };
  }
  return out;
}
