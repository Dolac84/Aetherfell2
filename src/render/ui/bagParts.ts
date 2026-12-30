import { CONTENT, effectWords, gearCondition, itemDef, taleLines, taleOf } from '../../content';
import { ITEM_ART, paintItem } from '../entities/itemArt';
import type { ItemDef, ItemId, Tale } from '../../types';


/** Inside of the bag, in CSS pixels. */
export const AREA_W = 288;
export const AREA_H = 208;
/** Items are drawn at their art's own size, pixel for pixel. */
export const ICON = ITEM_ART;
/** Below this share of the view height, letting go is a drop rather than a throw (matches the sim). */
export const DROP_BELOW = 0.15;
export const STORE = 'no-grave-but-the-road.bag';

export interface Spot {
  x: number;
  y: number;
}

export interface Icon {
  el: HTMLElement;
  count: HTMLElement;
  shown: number;
}

export interface Drag {
  id: ItemId;
  el: HTMLElement;
  pointer: number;
  sx: number;
  sy: number;
  ox: number;
  oy: number;
  ghost: HTMLElement | null;
}

/** A loose item being pulled out of the view towards the bag. */
export interface WorldDrag {
  entity: number;
  item: ItemId;
  /** With the bag held open the hand takes it for good as it closes on it: how many you had before, whether it is in the fingers yet, and where it was let go of before it was. */
  asked: { had: number; got: boolean; until: number; letGo: Spot | null } | null;
  /** The size it was seen at (view heights). */
  size: number;
  pointer: number;
  sx: number;
  sy: number;
  ghost: HTMLElement | null;
}

/** Extra screen pixels (of the low-res view) around an item's picture that still count as touching it. */
export const PICK_PAD = 2;

export const iconUrls = new Map<ItemId, string>();

/** The item's picture as an image URL, painted once from its definition. */
export function iconUrl(id: ItemId): string {
  let url = iconUrls.get(id);
  if (url !== undefined) return url;
  const c = document.createElement('canvas');
  c.width = ITEM_ART;
  c.height = ITEM_ART;
  const g = c.getContext('2d');
  if (g) {
    const img = g.createImageData(ITEM_ART, ITEM_ART);
    new Uint32Array(img.data.buffer).set(paintItem(itemDef(CONTENT, id)));
    g.putImageData(img, 0, 0);
  }
  url = c.toDataURL();
  iconUrls.set(id, url);
  return url;
}

export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}

/** What a single click tells you about an item, in plain words. */
/** The named pieces this screen knows of, set each frame (render/ui/ui.ts). */
let tales: readonly Tale[] | undefined;
export const setTales = (t: readonly Tale[] | undefined): void => void (tales = t);

/** An item's name as its owner would have it. */
export function titleOf(id: ItemId, def: ItemDef): string {
  const t = taleOf(tales, id);
  return t ? `${def.name} of ${t.dead}` : def.name;
}

export function describe(def: ItemDef, id?: ItemId): string[] {
  const t = taleOf(tales, id);
  const out: string[] = t ? taleLines(CONTENT, t) : [];
  if (def.armour) {
    const a = def.armour;
    const reg = CONTENT.gear.regions[a.region]?.name.toLowerCase() ?? a.region;
    out.push(a.armor > 0 ? `Armour for the ${reg}: turns ${a.armor} off each blow. Double-click to wear.` : `Worn on the ${reg}. Double-click to wear.`);
    const res = Object.entries(a.resist).filter(([, v]) => v !== undefined && Math.abs(v - 1) > 0.01).map(([k, v]) => `${k} ${(v ?? 1) < 1 ? '−' : '+'}${Math.round(Math.abs(1 - (v ?? 1)) * 100)}%`);
    if (res.length) out.push(`Harm taken: ${res.join(', ')}.`);
  }
  if (def.weapon) out.push(`Weapon: ${def.weapon.damage} ${def.weapon.kind}, reach ${def.weapon.reach.toFixed(1)} m. Double-click to wield.`);
  if (def.weapon?.effects?.length) out.push(`Each blow also: ${effectWords(CONTENT, def.weapon.effects, 1)}.`);
  out.push(`Condition: ${gearCondition(def)} (${def.wear}/${def.durability} blows left).`);
  if (def.use?.length) {
    const verb = def.category === 'potion' ? 'Drink' : def.category === 'food' ? 'Eat' : 'Use';
    out.push(`${verb} (double-click): ${effectWords(CONTENT, def.use, 1)}.`);
  }
  if (def.onBreak?.effects?.length) out.push(`When it breaks: ${effectWords(CONTENT, def.onBreak.effects, 1)}.`);
  if (def.glide) out.push('Worn, it opens when you jump and hold Space in the air.');
  if (def.teaches) out.push(`Carved with the ${CONTENT.runes[def.teaches]?.name ?? def.teaches} rune.`);
  if (def.writes) out.push('Written in a hand: use it to read it.');
  if (def.category === 'key') out.push('Opens the lock it fits.');
  out.push(`${def.weight} kg${def.value ? ` · worth about ${def.value} silver` : ''}`);
  return out;
}

export function readStore(): { spots: Map<ItemId, Spot>; win: Spot | null } {
  const spots = new Map<ItemId, Spot>();
  let win: Spot | null = null;
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    if (typeof raw === 'object' && raw !== null) {
      const r = raw as { spots?: unknown; win?: unknown };
      if (typeof r.spots === 'object' && r.spots !== null) {
        for (const [id, v] of Object.entries(r.spots as Record<string, unknown>)) {
          if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number') spots.set(id, { x: clamp01(v[0]), y: clamp01(v[1]) });
        }
      }
      if (Array.isArray(r.win) && typeof r.win[0] === 'number' && typeof r.win[1] === 'number') win = { x: r.win[0], y: r.win[1] };
    }
  } catch {
    /* storage may be blocked or hold junk: start fresh */
  }
  return { spots, win };
}

export function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5;
}
