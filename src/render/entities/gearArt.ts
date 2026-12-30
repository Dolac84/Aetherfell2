// Worn armour and the held item laid onto any creature's art recipe: shells over the parts each slot covers, the item at the hand
import type { ArtDef, ArtId, ArtPart, Entity, ItemDef, Span, Surface, Vec3 } from '../../types';
import { HAND_SLOT } from '../../types';
import { CONTENT, bloodOn, itemDef, thingDef } from '../../content';
import { pack } from '../color';
import { shows } from './artGrow';
import { onCurve } from './bodyCurve';
import { itemRecipe } from './itemArt';
import { cardReach } from './itemCard';
import { limbed } from './limbArt';
import { isMirrored, mirrorEach, mirrorLost } from './spriteMirror';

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
  return { shape: p.shape, at, size, ...(p.curve ? { curve: p.curve } : {}), color, surface, tilt: p.tilt, yaw: p.yaw, roll: p.roll, mirror: p.mirror, feature: p.feature, ...(parent ? { parent } : {}), ...(p.stain ? { stain: p.stain } : {}), ...(p.wear ? { wear: p.wear } : {}) };
}

/** Detail part `q` of a worn piece (content/itemWornArt.ts, in the shell's own units) laid on shell `s`. */
function onShell(s: ArtPart, q: ArtPart, colour: (slot: string) => string, surface: Surface): ArtPart | null {
  if (!s.at || !q.at) return null;
  const S = [mid(s.size[0]), mid(s.size[1]), mid(s.size[2])] as const;
  const own: Vec3 = [mid(q.size[0]), mid(q.size[1]), mid(q.size[2])];
  const f = s.curve ? onCurve(s.curve, q, q.at, own) : { shape: q.shape, at: q.at, size: own };
  const at: Vec3 = [s.at[0] + f.at[0] * S[0], s.at[1] + f.at[1] * S[1], s.at[2] + f.at[2] * S[2]];
  const size: Vec3 = [f.size[0] * S[0], f.size[1] * S[1], f.size[2] * S[2]];
  const color = q.color.startsWith('#') ? q.color : colour(q.color);
  const surf: Surface = q.color === 'trim' ? 'metal' : q.color === 'rune' ? 'glow' : q.color.startsWith('#') ? 'smooth' : surface;
  const { tilt, yaw, roll, mirror, parent, wear, stain } = s;
  return { ...f, at, size, color, surface: surf, tilt, yaw, roll, mirror, ...(parent ? { parent } : {}), ...(wear ? { wear } : {}), ...(stain ? { stain } : {}) };
}

/** The held item at hand part `h`: one flat card of its bag picture, gripped there, pointing forward and up. */
function heldCard(h: ArtPart, id: string): ArtPart | null {
  if (!h.at) return null;
  const hold = CONTENT.gear.hand.hold;
  // A ball round the grip as big as the item reaches, so the picture's canvas has room for it.
  const hangs = itemDef(CONTENT, id)?.look?.hangs;
  const r = cardReach(id);
  const parent = h.parent ?? h.id;
  return { shape: 'ball', at: h.at, size: [r, r, r], color: '#000000', tilt: hangs ? 0 : hold.tilt, ...(hangs ? { plumb: true } : {}), card: id, act: 'grip', wear: HAND_SLOT, ...(parent ? { parent } : {}) };
}

/** How a worn piece looks wherever it is drawn (on a body, on your own arm in first person): colours by slot, texture, and the parts its features lay over its shell. */
export interface WornLook {
  colour(slot: string): number;
  surface: Surface;
  details: readonly ArtPart[];
  /** Its make's stretch of the shell, [forward, up, side]. */
  grow?: Vec3;
}

const looks = new Map<string, WornLook | null>();

/** Worn item `id`'s look (fresh: wear only rusts the bag picture). */
export function wornLook(id: string): WornLook | null {
  const key = base(id);
  let w = looks.get(key);
  if (w !== undefined) return w;
  const d = fresh(key);
  w = null;
  if (d) {
    const { dress, colours, art } = itemRecipe(d);
    const slots = Object.keys(art.colors);
    const piece = (d.look?.parts?.[0] ?? '').split('.')[0] ?? '';
    const has = new Set(dress.features ?? []);
    const grow = d.look?.grow?.[piece];
    w = {
      colour: (slot) => colours[slots.indexOf(slot) + 1] ?? 0xff808080,
      surface: dress.surfaces?.shell ?? 'cloth',
      details: (CONTENT.art[`worn.${piece}`]?.parts ?? []).filter((q) => shows(q.feature, has)),
      ...(grow ? { grow } : {}),
    };
  }
  if (looks.size > 200) looks.clear();
  looks.set(key, w);
  return w;
}

/** Strips the wear count off an item id: the same piece looks the same however worn. */
const base = (id: string): string => id.split('@')[0] ?? id;

/** How much of a hurt part is smeared, by wound level (0 = unhurt, 3 = nearly gone). */
const STAIN = [0, 0.16, 0.34, 0.58];

/**
 * Wound levels (0..3) of `e`'s body parts, a limb each (content/hands.ts numbers them) by the harm on it; a part without
 * limbs (the torso) has one, by the body's own lost health.
 */
export function woundsOf(e: Entity): Record<string, number[]> | null {
  if (e.hp >= e.maxHp && !e.limbHarm) return null;
  let out: Record<string, number[]> | null = null;
  const lostHp = e.maxHp > 0 ? 1 - Math.max(0, e.hp) / e.maxHp : 0;
  for (const [r, d] of Object.entries(CONTENT.gear.regions)) {
    const most = d.limb ? Math.max(1, d.limb.share * e.maxHp) : 1;
    const levels = (d.limb ? (e.limbHarm?.[r] ?? []) : [lostHp]).map((n) => Math.min(3, Math.floor((n / most) * 3.4)));
    if (levels.some((n) => n > 0)) (out ??= {})[r] = levels;
  }
  return out;
}

/** Blood on each part, others' and its own, in the same steps. */
function soilOf(e: Entity): Record<string, number> | null {
  let out: Record<string, number> | null = null;
  for (const r of Object.keys(CONTENT.gear.regions)) {
    const n = Math.min(3, Math.ceil(bloodOn(e, r) * 3 - 0.3));
    if (n > 0) (out ??= {})[r] = n;
  }
  return out;
}

/** Recipe `id` dressed in what entity `e` wears and holds, without the limbs it lost, its wounds smeared on (the recipe itself when none of that shows). */
export function outfitted(id: ArtId, def: ArtDef, e: Entity): Outfitted | null {
  let can = wearable.get(def);
  if (can === undefined) wearable.set(def, (can = def.parts.some((p) => p.wear)));
  const held = e.actor?.act?.item ?? e.actor?.weapon ?? null;
  const flip = isMirrored(e);
  const lost = e.severed && Object.keys(e.severed).length ? e.severed : null;
  const cut = lost && flip ? mirrorLost(lost) : lost;
  const wounds = !e.dead ? woundsOf(e) : null;
  const hurt = wounds && flip ? mirrorEach(wounds) : wounds;
  const soil = e.actor?.stains ? soilOf(e) : null;
  const load = Math.min(3, e.ai?.swag?.length ?? 0);
  if (!can || (!e.worn && !held && !cut && !hurt && !soil && !load)) return null;
  // Blood on those that bleed; the dust they throw when struck on the rest (bone, stone).
  const smear = CONTENT.effects[thingDef(CONTENT, e.def).bleeds ? 'blood' : 'hitDust']?.colour ?? 0x606060;
  return dressed(id, def, e.worn ?? {}, held, cut, hurt, smear, load, soil);
}

/** Recipe `id` with the limbs in `cut` taken off (limbArt.ts), wearing `wornBy` and holding `held`: shared by all alike. */
export function dressed(id: ArtId, def: ArtDef, wornBy: Readonly<Record<string, string>>, held: string | null, cut: Readonly<Record<string, readonly number[]>> | null, hurt: Readonly<Record<string, readonly number[]>> | null = null, smear = 0, load = 0, soil: Readonly<Record<string, number>> | null = null): Outfitted {
  const worn = Object.entries(wornBy).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const lost = cut ? Object.entries(cut).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([r, l]) => `${r}${l.join('+')}`).join(',') : '';
  const key = `${id}|${worn.map(([r, i]) => `${r}=${base(i)}`).join(',')}|${held ? base(held) : ''}${lost ? `|-${lost}` : ''}${hurt ? `|!${smear}:${Object.entries(hurt).map(([r, l]) => `${r}${l.join('+')}`).join(',')}` : ''}${load ? `|sack${load}` : ''}${soil ? `|~${Object.entries(soil).map(([r, n]) => `${r}${n}`).join(',')}` : ''}`;
  let o = built.get(key);
  if (o) return o;
  const color = pack((smear >> 16) & 255, (smear >> 8) & 255, smear & 255);
  const stain = (n: number): ArtPart['stain'] => (n > 0 ? { share: STAIN[n] ?? 0, color } : undefined);
  let parts = cut || hurt ? limbed(def, cut ?? {}, Object.fromEntries(Object.entries(hurt ?? {}).map(([r, l]) => [r, CONTENT.gear.regions[r]?.limb ? l.map(stain) : []]))) : def.parts;
  // A part of the body without limbs wears its wound all over.
  for (const [r, l] of Object.entries(hurt ?? {})) if (!CONTENT.gear.regions[r]?.limb) parts = parts.map((p) => (p.wear === r ? { ...p, stain: stain(l[0] ?? 0) } : p));
  if (soil) {
    const c = CONTENT.effects['blood']?.colour ?? 0x7a1410;
    const color = pack((c >> 16) & 255, (c >> 8) & 255, c & 255);
    parts = parts.map((p) => {
      const share = STAIN[soil[p.wear ?? ''] ?? 0] ?? 0;
      return share > (p.stain?.share ?? 0) ? { ...p, stain: { share, color } } : p;
    });
  }
  const extra: ArtPart[] = [];
  const hides: string[] = [];
  for (const [region, item] of worn) {
    const fit = CONTENT.gear.regions[region]?.fit;
    const w = fit ? wornLook(item) : null;
    if (!fit || !w) continue;
    const colour = (slot: string): string => hexOf(w.colour(slot));
    const color = colour('shell');
    const { surface, details, grow: g } = w;
    // A heavier make is a bulkier shell; its cut, work and trims are laid over it.
    const fitted = g ? { grow: [fit.grow[0] * g[0], fit.grow[1] * g[1], fit.grow[2] * g[2]] as Vec3, shift: fit.shift } : fit;
    for (const p of parts) if (p.wear === region) {
      const s = shell(p, fitted, color, surface);
      if (!s) continue;
      extra.push(s);
      if (!p.plain) for (const q of details) {
        const on = onShell(s, q, colour, surface);
        if (on) extra.push(on);
      }
    }
    hides.push(...(fit.hides ?? []));
  }
  // A sack on the back of whoever makes off with goods, fuller by the stack.
  const swell = 0.75 + load * 0.15;
  if (load && parts.some((p) => p.id === 'torso')) for (const p of CONTENT.art['load.sack']?.parts ?? []) extra.push({ ...p, parent: 'torso', size: [mid(p.size[0]) * swell, mid(p.size[1]) * swell, mid(p.size[2]) * swell] });
  const hand = parts.find((p) => p.wear === HAND_SLOT);
  const card = held && hand ? heldCard(hand, base(held)) : null;
  if (card) extra.push(card);
  if (built.size > 400) built.clear();
  o = { id: key, def: extra.length || parts !== def.parts ? { ...def, parts: [...parts, ...extra] } : def, hides };
  built.set(key, o);
  return o;
}
