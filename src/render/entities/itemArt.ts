// Item pictures: one per item, built by the sprite assembler from its art pieces in its material's colours
import type { ArtDef, ArtPart, DressDef, ItemDef, Span, Vec3 } from '../../types';
import { CONTENT } from '../../content';
import { pack } from '../color';
import { paintSolids } from './bodyPaint';
import { type Solid, artColours, buildArt } from './artGrow';
import { poseSolids, solidBox } from './posing';
import { type Look, type Rgb, clamp, mix, resolveLook, seedOf } from './itemLook';
import { scarPicture, wearSolids, wornShare } from './itemWear';

/**
 * Items are drawn like everything else: their pieces are art recipes in CONTENT.art ('item.blade',
 * 'item.vessel.round'…, content/itemGearArt.ts and itemGoodsArt.ts). Gear lists its pieces; other
 * items are one base shape. The item's own definition then dresses the recipe: material and
 * tint give the colours, quality a gilded guard and a gem, an enchantment a glowing rune, wear
 * rust, reach and damage stretch it longer and heavier. Nothing here names an item id.
 *
 * Every item has exactly one picture: the bag and the hand use it (on the ground it lies as a solid thing, itemLying.ts), never mirrored,
 * so the edge (painted on the left) stays on the left.
 */

/** Side length of an item's bag and ground picture, in pixels. Held items are painted at the size of the body holding them (itemCard.ts). */
export const ITEM_ART = 40;
export { itemForm } from './itemLook';

const RUST: Rgb = [140, 74, 40];
const WHITE: Rgb = [255, 255, 255];
const SHADOW: Rgb = [16, 14, 12];
/** Anything swung without fighting numbers still gets a sensible size. */
const PLAIN = { damage: 6, reach: 1.6, push: 1 };

function hex(c: Rgb): string {
  const h = (v: number): string => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return `#${h(c[0])}${h(c[1])}${h(c[2])}`;
}

/** The art recipe of each piece the item is made of (a vessel by its body; a made variant 'blade.leaf' else its plain piece; unknown pieces are a lump), stretched by its make. */
function piecesOf(L: Look, grow: Readonly<Record<string, Vec3>> | undefined): ArtDef[] {
  const defs = L.parts.map((p) => CONTENT.art[p.startsWith('@') ? p.slice(1) : p === 'vessel' ? `item.vessel.${L.body}` : `item.${p}`] ?? CONTENT.art[`item.${p.split('.')[0]}`] ?? (CONTENT.art['item.lump'] as ArtDef));
  return grow ? grown(defs, L.parts.map((p) => grow[p.split('.')[0] ?? p])) : defs;
}

const sz = (s: Span, k: number): Span => (typeof s === 'number' ? s * k : [s[0] * k, s[1] * k]);
const top = (s: Span): number => (typeof s === 'number' ? s : s[1]);

/** Up-extent [foot, top] of a piece's fixed parts (a cone stands on its `at`). */
function extent(d: ArtDef): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of d.parts) {
    if (!p.at) continue;
    const h = top(p.size[1]);
    lo = Math.min(lo, p.shape === 'cone' ? p.at[1] : p.at[1] - h);
    hi = Math.max(hi, p.shape === 'cone' ? p.at[1] + h : p.at[1] + h);
  }
  return lo <= hi ? [lo, hi] : [0, 0];
}

/** Each piece stretched by its grow about its foot; pieces standing above a grown one ride up with its top (a spear head on a longer haft). */
function grown(defs: readonly ArtDef[], grow: readonly (Vec3 | undefined)[]): ArtDef[] {
  let lift = 0;
  let from = Infinity;
  return defs.map((d, i) => {
    const g = grow[i];
    const [lo, hi] = extent(d);
    const up = lo >= from ? lift : 0;
    if (!g && !up) return d;
    const [gx, gy, gz] = g ?? [1, 1, 1];
    const parts = d.parts.map((p): ArtPart => (p.at ? { ...p, at: [p.at[0] * gx, lo + (p.at[1] - lo) * gy + up, p.at[2] * gz], size: [sz(p.size[0], gx), sz(p.size[1], gy), sz(p.size[2], gz)] } : p));
    if (g) {
      lift += (hi - lo) * (gy - 1);
      from = Math.min(from, lo + (hi - lo) * 0.5);
    }
    return { ...d, parts };
  });
}

/** One recipe from several pieces: their parts together, every colour slot and feature any of them has. */
function combine(defs: readonly ArtDef[]): ArtDef {
  const colors: Record<string, readonly string[]> = {};
  const features: Record<string, number> = {};
  for (const d of defs) {
    for (const [k, v] of Object.entries(d.colors)) colors[k] ??= v;
    for (const [k, v] of Object.entries(d.features ?? {})) features[k] ??= v;
  }
  const worn = defs.find((d) => d.worn)?.worn;
  return { colors, features, parts: defs.flatMap((d) => d.parts), tilt: defs[0]?.tilt ?? 0, variants: 1, views: 1, ...(worn ? { worn } : {}) };
}

/** What this item lays over its recipe: colours from its material and quality, features, and its size. */
function dressOf(def: ItemDef, L: Look): DressDef {
  const worn = wornShare(def);
  const colors: Record<string, string[]> = { fill: [hex(L.fill)] };
  const features: string[] = [];
  const t = def.weapon?.tint;
  const metal = L.shell ?? (t && t.r + t.g + t.b > 0 ? ([t.r, t.g, t.b] as Rgb) : ([196, 202, 212] as Rgb));
  const steel = mix(metal, SHADOW, worn * 0.2);
  colors.metal = [hex(steel)];
  colors.edge = [hex(mix(steel, WHITE, 0.4))];
  colors.dark = [hex(mix(steel, SHADOW, 0.5))];
  if (def.value >= 35) colors.fittings = ['@gold'];
  const base = mix(L.shell ?? L.fill, RUST, worn * 0.4);
  if (def.armour || L.shell) colors.shell = [hex(base)];
  colors.seam = [hex(mix(base, SHADOW, 0.45))];
  colors.trim = [hex(L.glow ?? mix(base, WHITE, 0.3))];
  const gem = L.glow ?? (def.weapon && def.value >= 50 ? ([90, 200, 230] as Rgb) : null);
  if (gem) {
    colors.gem = [hex(gem)];
    features.push('gem');
  }
  if (L.glow) {
    colors.glow = colors.rune = [hex(L.glow)];
    features.push('glow');
    if (L.sparkle) features.push('rune');
  }
  if (def.light) colors.flame = [hex([def.light.r * 255, def.light.g * 255, def.light.b * 255])];
  if (L.sparkle) features.push('sparkle');
  if (L.level < 0.6) features.push('low');
  if ((def.look?.plate ?? 0) >= 0.5) features.push('plate');
  features.push(...(def.look?.features ?? []));
  if (def.look?.ribbon !== undefined) {
    const r = def.look.ribbon;
    colors.ribbon = [hex([(r >> 16) & 255, (r >> 8) & 255, r & 255])];
    features.push('ribbon');
  }
  const surfaces = def.look?.surface ? { shell: def.look.surface } : undefined;
  let stretch: [number, number, number] | undefined;
  if (def.weapon || L.parts.length > 1) {
    // Pieces are drawn in metres at their true length (forms and makes stretch them); heavier ones are broader.
    const heft = clamp(((def.weapon ?? PLAIN).damage - 8) / 20, 0, 1);
    if (!def.armour) stretch = [0.8 + heft * 0.6, L.size, 1];
  }
  return { colors, features, stretch, surfaces };
}

/** An item's recipe and what dresses it (its own colours, features, size, textures): drawn in its picture or in a hand. */
export function itemRecipe(def: ItemDef): { art: ArtDef; dress: DressDef; colours: Uint32Array } {
  const L = resolveLook(def);
  const art = combine(piecesOf(L, def.look?.grow));
  // A thing shown as itself wears its own colours.
  const dress = L.form.startsWith('@') ? { colors: {} } : dressOf(def, L);
  return { art, dress, colours: artColours(art, seedOf(def), dress) };
}

/**
 * Builds and paints one item `n` pixels square: posed, its colours baked in, centred and fitted to the
 * picture. `bare` leaves off its 'lit' parts (a torch's fire, drawn live in first person) but keeps the
 * fit, so the rest sits exactly where it does with them. `upright` (features to add): stood on its foot, unedged, to be read row by row (stripPic.ts).
 */
export function paintItem(def: ItemDef | undefined, n = ITEM_ART, bare = false, upright?: readonly string[]): Uint32Array {
  const out = new Uint32Array(n * n);
  const L = def ? resolveLook(def) : null;
  const r = def ? itemRecipe(def) : null;
  const art0: ArtDef = r ? r.art : (CONTENT.art['item.lump'] as ArtDef);
  const art: ArtDef = upright ? { ...art0, tilt: 0 } : art0;
  const dress: DressDef = r ? r.dress : { colors: { fill: ['#ff00ff'] } };
  const seed = def ? seedOf(def) : 1;
  const colours = r ? r.colours : artColours(art, seed, dress);
  const posed = (d: DressDef): ReturnType<typeof poseSolids> => poseSolids({ ...buildArt(art, seed, d), def: art }, 'idle', 0);
  const whole = posed(dress);
  const solids = bare ? posed({ ...dress, without: [...(dress.without ?? []), 'lit'], features: [...(dress.features ?? []), ...(upright ?? [])] }) : whole;
  const worn = def ? wornShare(def) : 0;
  bake(solids, art, colours, worn, seed);
  if (!solids.length) return out;
  // Fit the picture: the middle of what was built goes to the middle. Stretched things (weapons) keep
  // their length, shrunk only if they would not fit; everything else fills the picture by its size.
  const box = solidBox(whole);
  // A thing shown as itself stands turned a little, so its front and its side both show.
  const turn = L?.form.startsWith('@') ? -0.75 : 0;
  const span = turn ? Math.max(0.01, box.max[1] - box.min[1], (box.max[0] - box.min[0]) * Math.cos(turn) - (box.max[2] - box.min[2]) * Math.sin(turn)) : spanOf(whole);
  const k = fitOf(dress, span, L?.size);
  const cx = (box.max[0] + box.min[0]) / 2;
  const cy = (box.max[1] + box.min[1]) / 2;
  const cz = turn ? (box.max[2] + box.min[2]) / 2 : 0;
  for (const s of solids) {
    s.c = [(s.c[0] - cx) * k, (s.c[1] - cy) * k + 0.475, (s.c[2] - cz) * k];
    s.size = [s.size[0] * k, s.size[1] * k, s.size[2] * k];
    // Its grain is sized to the picture; carried, it gathers no mud from the ground.
    s.rest = { c: [s.c[0], s.c[1] + 1, s.c[2]], a: s.a, salt: seed % 61 };
  }
  // Seen from the front (+side faces the viewer), forward to the right, never mirrored.
  const pic = paintSolids(solids, n, turn, -1, 0.45, 0.95);
  scarPicture(pic, art, worn, seed, n / ITEM_ART);
  for (let y = 0; y < Math.min(n, pic.h); y++) for (let x = 0; x < Math.min(n, pic.w); x++) out[y * n + x] = pic.px[y * pic.w + x] ?? 0;
  if (!upright) ring(out, n);
  return out;
}

/** Wear on its pieces, and their colours painted in. */
function bake(solids: Solid[], art: ArtDef, colours: Uint32Array, worn: number, seed: number): void {
  wearSolids(solids, art, worn, seed);
  for (const s of solids) {
    if (s.region <= 0) continue;
    const c = colours[s.region] ?? 0;
    const k = s.tone;
    s.color = pack((c & 255) * k, ((c >>> 8) & 255) * k, ((c >>> 16) & 255) * k);
    s.region = 0;
  }
}

/** How much smaller its pieces are drawn in a picture 1 across, `span` being their longest side. */
const fitOf = (dress: DressDef, span: number, size = 1): number => (dress.stretch ? Math.min(1, FILL / span) : Math.min(0.95, 0.82 * size) / span);

/** The pieces of an item, straight up, in its own colours and as big as its picture shows them lying in the world (itemLying.ts). */
export function itemSolids(def: ItemDef): Solid[] {
  const r = itemRecipe(def);
  const seed = seedOf(def);
  const art: ArtDef = { ...r.art, tilt: 0 };
  const solids = poseSolids({ ...buildArt(art, seed, r.dress), def: art }, 'idle', 0);
  if (!solids.length) return solids;
  const k = fitOf(r.dress, spanOf(solids), resolveLook(def).size) * itemWorldSize(def);
  bake(solids, art, r.colours, wornShare(def), seed);
  for (const s of solids) {
    s.c = [s.c[0] * k, s.c[1] * k, s.c[2] * k];
    s.size = [s.size[0] * k, s.size[1] * k, s.size[2] * k];
  }
  return solids;
}

/** Share of the picture a long item may fill; a picture is 1 m across unless the item is longer. */
const FILL = 0.92;
const spanOf = (solids: Parameters<typeof solidBox>[0]): number => {
  const box = solidBox(solids);
  return Math.max(0.01, box.max[0] - box.min[0], box.max[1] - box.min[1]);
};
const metres = new WeakMap<ItemDef, number>();

/** How many metres an item's art truly spans (its longest side), posed as in its picture. */
export function itemMetres(def: ItemDef): number {
  const hit = metres.get(def);
  if (hit !== undefined) return hit;
  const r = itemRecipe(def);
  const built = buildArt(r.art, seedOf(def), r.dress);
  const m = spanOf(poseSolids({ ...built, def: r.art }, 'idle', 0));
  metres.set(def, m);
  return m;
}

/** A dark ring round the picture's outside, so it reads on any background (bag, ground, hand). */
function ring(px: Uint32Array, n: number): void {
  const near: number[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (px[y * n + x]) continue;
      const on = (xx: number, yy: number): boolean => xx >= 0 && yy >= 0 && xx < n && yy < n && (px[yy * n + xx] ?? 0) >>> 24 === 255;
      if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) near.push(y * n + x);
    }
  }
  for (const o of near) px[o] = pack(18, 16, 14);
}

/** How big the item looks lying in the world, in metres. */
export function itemWorldSize(def: ItemDef | undefined): number {
  if (!def) return 0.35;
  const L = resolveLook(def);
  if ((def.weapon || L.parts.length > 1) && !def.armour) return Math.max(1, itemMetres(def) / FILL);
  // Its true size (the main piece's `metres`, times its size) over the share of the picture it fills.
  const main = piecesOf(L, undefined)[0];
  const share = Math.min(0.95, 0.82 * L.size);
  return Math.max(LEAST, (main?.metres ?? 0.3) * L.size) / share;
}

/** Smallest a loose thing is drawn on the ground (m), so a key or a coin can still be spotted. */
const LEAST = 0.14;

/** The base shapes and gear pieces items can name (art recipes 'item.<name>'; vessels by body). */
export const ITEM_FORMS: readonly string[] = [
  'vessel',
  ...Object.keys(CONTENT.art)
    .filter((k) => k.startsWith('item.') && !k.startsWith('item.vessel.'))
    .map((k) => k.slice(5)),
];
