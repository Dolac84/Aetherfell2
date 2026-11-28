// Worn armour and the held item laid onto any creature's art recipe: shells over the parts each slot covers, the item at the hand
import type { ArtDef, ArtId, ArtPart, Entity, ItemDef, Span, Surface, Vec3 } from '../../types';
import { HAND_SLOT } from '../../types';
import { CONTENT, itemDef, thingDef } from '../../content';
import { pack } from '../color';
import { itemRecipe, itemWorldSize } from './itemArt';
import { limbsOf, withoutLost } from './limbArt';

/**
 * Nothing here knows a creature or an item. Body parts marked `wear` (content/looks.ts) say which
 * gear slot covers them. A worn piece becomes a shell over each marked part of its region: the same
 * shape grown and moved by the region's `fit` (content/gear.ts), in the piece's own colour and
 * texture (its material: leather, iron, linen). So every helm on every head shares one silhouette
 * and a new armour needs only data. The held item is its bag picture (itemArt.ts) on a flat card
 * gripped at the part marked 'hand' (bodyPaint stamps it facing the viewer), so it swings with the arm.
 */

export interface Outfitted {
  /** Recipe id plus what is worn and held: pictures are shared by everyone dressed alike. */
  id: ArtId;
  def: ArtDef;
  /** Features the gear covers up (a helm hides a hat). */
  hides: readonly string[];
}

const wearable = new WeakMap<ArtDef, boolean>();
const built = new Map<string, Outfitted>();

const mid = (s: Span): number => (typeof s === 'number' ? s : (s[0] + s[1]) / 2);

function hexOf(c: number): string {
  const h = (v: number): string => v.toString(16).padStart(2, '0');
  return `#${h(c & 255)}${h((c >>> 8) & 255)}${h((c >>> 16) & 255)}`;
}

/** An item's definition as it looks fresh: wear only rusts the bag picture, so bodies are not repainted every blow. */
function fresh(id: string): ItemDef | undefined {
  const def = itemDef(CONTENT, id);
  return def ? { ...def, wear: def.durability } : undefined;
}

/** A shell over body part `p`, in the worn piece's colour and texture. */
function shell(p: ArtPart, fit: { grow: Vec3; shift: Vec3 }, color: string, surface: Surface): ArtPart | null {
  if (!p.at) return null;
  const s = [mid(p.size[0]), mid(p.size[1]), mid(p.size[2])];
  const at: Vec3 = [p.at[0] + fit.shift[0] * (s[0] ?? 0), p.at[1] + fit.shift[1] * (s[1] ?? 0), p.at[2] + fit.shift[2] * (s[2] ?? 0)];
  const size: Vec3 = [(s[0] ?? 0) * fit.grow[0], (s[1] ?? 0) * fit.grow[1], (s[2] ?? 0) * fit.grow[2]];
  const parent = p.id ?? p.parent;
  return { shape: p.shape, at, size, color, surface, tilt: p.tilt, yaw: p.yaw, roll: p.roll, mirror: p.mirror, feature: p.feature, ...(parent ? { parent } : {}), ...(p.stain ? { stain: p.stain } : {}) };
}

/** The held item at hand part `h`: one flat card of its bag picture, gripped there, pointing forward and up. */
function heldCard(h: ArtPart, id: string): ArtPart | null {
  if (!h.at) return null;
  const hold = CONTENT.gear.hand.hold;
  // A ball round the grip as big as the item reaches, so the picture's canvas has room for it.
  const r = itemWorldSize(itemDef(CONTENT, id)) * hold.length * Math.max(hold.grip, 1 - hold.grip);
  const parent = h.parent ?? h.id;
  return { shape: 'ball', at: h.at, size: [r, r, r], color: '#000000', tilt: hold.tilt, card: id, ...(parent ? { parent } : {}) };
}

/** Strips the wear count off an item id: the same piece looks the same however worn. */
const base = (id: string): string => id.split('@')[0] ?? id;

/** How much of a hurt part is smeared, by wound level (0 = unhurt, 3 = nearly gone). */
const STAIN = [0, 0.16, 0.34, 0.58];

/**
 * Wound levels (1..3) of `e`'s body parts: a limb by the harm on the next one to come off (sim/effects/limbs.ts), parts
 * without limbs (the torso) by the body's own lost health.
 */
export function woundsOf(e: Entity): Record<string, number> | null {
  let out: Record<string, number> | null = null;
  const lostHp = e.maxHp > 0 ? 1 - Math.max(0, e.hp) / e.maxHp : 0;
  for (const [r, d] of Object.entries(CONTENT.gear.regions)) {
    const share = d.limb ? (e.limbHarm?.[r] ?? 0) / Math.max(1, d.limb.share * e.maxHp) : lostHp;
    const level = Math.min(3, Math.floor(share * 3.4));
    if (level > 0) (out ??= {})[r] = level;
  }
  return out;
}

/** Recipe `id` dressed in what entity `e` wears and holds, without the limbs it lost, its wounds smeared on (the recipe itself when none of that shows). */
export function outfitted(id: ArtId, def: ArtDef, e: Entity): Outfitted | null {
  let can = wearable.get(def);
  if (can === undefined) wearable.set(def, (can = def.parts.some((p) => p.wear)));
  const held = e.actor?.weapon ?? null;
  const cut = e.severed && Object.keys(e.severed).length ? e.severed : null;
  const hurt = !e.dead ? woundsOf(e) : null;
  if (!can || (!e.worn && !held && !cut && !hurt)) return null;
  // Blood on those that bleed; the dust they throw when struck on the rest (bone, stone).
  const smear = CONTENT.effects[thingDef(CONTENT, e.def).bleeds ? 'blood' : 'hitDust']?.colour ?? 0x606060;
  return dressed(id, def, e.worn ?? {}, held, cut, hurt, smear);
}

/** Recipe `id` with the limbs in `cut` taken off (limbArt.ts), wearing `wornBy` and holding `held`: shared by all alike. */
export function dressed(id: ArtId, def: ArtDef, wornBy: Readonly<Record<string, string>>, held: string | null, cut: Readonly<Record<string, number>> | null, hurt: Readonly<Record<string, number>> | null = null, smear = 0): Outfitted {
  const worn = Object.entries(wornBy).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const lost = cut ? Object.entries(cut).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([r, n]) => `${r}${n}`).join(',') : '';
  const key = `${id}|${worn.map(([r, i]) => `${r}=${base(i)}`).join(',')}|${held ? base(held) : ''}${lost ? `|-${lost}` : ''}${hurt ? `|!${smear}:${Object.entries(hurt).map(([r, n]) => `${r}${n}`).join(',')}` : ''}`;
  let o = built.get(key);
  if (o) return o;
  let parts = cut ? withoutLost(def, cut) : def.parts;
  if (hurt) {
    // The next limb of each hurt part (or every part marked with it, for one without limbs) wears its wound.
    const stained = new Map<ArtPart, number>();
    for (const [r, n] of Object.entries(hurt)) {
      const limb = CONTENT.gear.regions[r]?.limb ? limbsOf(def, r)[cut?.[r] ?? 0] : undefined;
      if (limb) for (const p of limb.parts) stained.set(p, n);
      else if (!CONTENT.gear.regions[r]?.limb) for (const p of def.parts) if (p.wear === r) stained.set(p, n);
    }
    const color = pack((smear >> 16) & 255, (smear >> 8) & 255, smear & 255);
    // withoutLost may copy a twin's part (unmirrored): match it back by everything but `mirror`.
    parts = parts.map((p) => {
      const n = stained.get(p) ?? [...stained].find(([q]) => q.at === p.at && q.size === p.size)?.[1];
      return n ? { ...p, stain: { share: STAIN[n] ?? 0, color } } : p;
    });
  }
  const extra: ArtPart[] = [];
  const hides: string[] = [];
  for (const [region, item] of worn) {
    const fit = CONTENT.gear.regions[region]?.fit;
    const d = fresh(item);
    if (!fit || !d) continue;
    const { dress, colours, art } = itemRecipe(d);
    const shellSlot = Object.keys(art.colors).indexOf('shell') + 1;
    const color = hexOf(colours[shellSlot] ?? 0x808080);
    const surface = dress.surfaces?.shell ?? 'cloth';
    for (const p of parts) if (p.wear === region) {
      const s = shell(p, fit, color, surface);
      if (s) extra.push(s);
    }
    hides.push(...(fit.hides ?? []));
  }
  const hand = parts.find((p) => p.wear === HAND_SLOT);
  const card = held && hand ? heldCard(hand, base(held)) : null;
  if (card) extra.push(card);
  if (built.size > 400) built.clear();
  o = { id: key, def: extra.length || parts !== def.parts ? { ...def, parts: [...parts, ...extra] } : def, hides };
  built.set(key, o);
  return o;
}
