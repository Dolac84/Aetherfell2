// An item's bag picture as a card a body holds: where its grip is and which way it points on the picture
import { CONTENT, itemDef } from '../../content';
import { itemRecipe, itemWorldSize, paintItem } from './itemArt';
import type { CardPic } from './paintFinish';

const cards = new Map<string, CardPic>();

/**
 * Bodies hold exactly what the bag shows. The picture's long axis is its recipe's lean (weapons lie
 * corner to corner); it is gripped `GEAR.hand.hold.grip` of the way from its foot to its tip, on the
 * middle line of its painted pixels, so any item, from a sword to a jug, finds its own handle.
 */
export function itemCard(id: string, ppm: number): CardPic | undefined {
  const def = itemDef(CONTENT, id);
  if (!def) return undefined;
  const hold = CONTENT.gear.hand.hold;
  const size = itemWorldSize(def) * hold.length;
  // Painted at the body's own pixel size, so a sword's pixels match the arm holding it.
  const n = Math.max(8, Math.min(128, Math.round(size * ppm)));
  const key = `${id}|${n}`;
  const hit = cards.get(key);
  if (hit) return hit;
  const sprite = { px: paintItem(def, n) };
  const t = ((itemRecipe(def).art.tilt ?? 0) * Math.PI) / 180;
  const ux = Math.sin(t);
  const uy = -Math.cos(t);
  let lo = Infinity;
  let hi = -Infinity;
  let side = 0;
  let count = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!sprite.px[y * n + x]) continue;
      const along = (x + 0.5) * ux + (y + 0.5) * uy;
      lo = Math.min(lo, along);
      hi = Math.max(hi, along);
      side += -(x + 0.5) * uy + (y + 0.5) * ux;
      count++;
    }
  }
  if (!count) return undefined;
  const g = lo + (hi - lo) * (def.look?.grip ?? hold.grip);
  const m = side / count;
  const card: CardPic = { px: sprite.px, n, size, grip: [g * ux - m * uy, g * uy + m * ux], axis: [ux, uy] };
  if (cards.size > 300) cards.clear();
  cards.set(key, card);
  return card;
}

const reaches = new Map<string, number>();

/** How far (m) the item's picture reaches from its grip, head, blade edge and all. */
export function cardReach(id: string): number {
  const hit = reaches.get(id);
  if (hit !== undefined) return hit;
  const c = itemCard(id, 24);
  if (!c) return 0;
  let far = 0;
  for (let y = 0; y < c.n; y++) for (let x = 0; x < c.n; x++) {
    if (c.px[y * c.n + x]) far = Math.max(far, Math.hypot(Math.abs(x + 0.5 - c.grip[0]) + 0.5, Math.abs(y + 0.5 - c.grip[1]) + 0.5));
  }
  const r = (far * c.size) / c.n;
  if (reaches.size > 300) reaches.clear();
  reaches.set(id, r);
  return r;
}
