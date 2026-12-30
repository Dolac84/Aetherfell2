// An item lying in the world as a solid thing: its own pieces, laid down as such a thing would lie (bodyPoints.ts makes its pixels)
import type { ArtDef, ItemDef, ItemId } from '../../types';
import { CONTENT, itemDef } from '../../content';
import type { Assembled } from './assembler';
import { type M3, mul } from './bodyMath';
import { itemSolids } from './itemArt';
import { seedOf } from './itemLook';
import { solidBox } from './posing';

/**
 * `across`: pixels along its longest side, within `least`..`most` to a metre. It stands on its foot, as a flask does, if it is as
 * deep as `stands` of its width and height and no more than `tall` times as high as wide; else (a blade, a coat, a coin) it lies on its back.
 * `glass`: a flask's wall is drawn this much smaller, so that what is in it shows from every side.
 */
const LYING = { across: 26, least: 24, most: 56, views: 8, stands: 0.65, tall: 2.8, glass: 0.9 } as const;
/** On its back: its front looks up, its top away. */
const BACK: M3 = [1, 0, 0, 0, 0, 1, 0, -1, 0];

const laid = new Map<ItemId, Assembled | null>();

/** Item `id` as it lies about; null for one that nothing defines. */
export function lyingItem(id: ItemId): Assembled | null {
  const had = laid.get(id);
  if (had !== undefined) return had;
  const def = itemDef(CONTENT, id);
  const made = def ? layDown(id, def) : null;
  laid.set(id, made);
  return made;
}

function layDown(id: ItemId, def: ItemDef): Assembled {
  const solids = itemSolids(def);
  const { min, max } = solids.length ? solidBox(solids) : { min: [0, 0, 0] as const, max: [0, 0, 0] as const };
  const [wide, high, deep] = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const flat = deep < Math.min(wide, high) * LYING.stands || high > Math.max(wide, deep) * LYING.tall;
  const salt = seedOf(def) % 61;
  for (const s of solids) {
    const x = s.c[0] - (min[0] + max[0]) / 2;
    s.c = flat ? [x, s.c[2] - min[2], (min[1] + max[1]) / 2 - s.c[1]] : [x, s.c[1] - min[1], s.c[2] - (min[2] + max[2]) / 2];
    if (flat) s.a = mul(BACK, s.a);
    if (s.surface === 'glass') s.size = [s.size[0] * LYING.glass, s.size[1] * LYING.glass, s.size[2] * LYING.glass];
    s.rest = { c: [s.c[0], s.c[1] + 1, s.c[2]], a: s.a, salt };
  }
  const ppm = Math.min(LYING.most, Math.max(LYING.least, LYING.across / Math.max(0.01, wide, high, deep)));
  const art: ArtDef = { colors: {}, parts: [], still: true, variants: 1, views: LYING.views, ppm };
  return { solids, joints: [], features: [], key: `item:${id}`, def: art, colours: new Uint32Array(1), ppm };
}
