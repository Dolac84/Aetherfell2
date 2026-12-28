// The hands a body has left: which arm holds, whether it had to change over, and what can still be held in them
import type { BodyRegionId, Content, Entity, ItemId } from '../types';
import { itemDef } from './itemDefs';

/** A body's limbs are numbered in pairs from the front, the left of each pair first: its arms are 0 (left) and 1 (right). */
export const otherSide = (k: number): number => k ^ 1;

/** The limbs of one body part that are gone, by number. */
export const lostLimbs = (e: Pick<Entity, 'severed'>, region: BodyRegionId): readonly number[] => e.severed?.[region] ?? [];

/** How many limbs a body has lost in all. */
export const limbsLost = (e: Pick<Entity, 'severed'>): number => Object.values(e.severed ?? {}).reduce((n, l) => n + l.length, 0);

/** The body part that holds things, and which of its limbs does so while it is there. */
export function holder(c: Content): { region: BodyRegionId; limb: number; other: string } | null {
  for (const [region, d] of Object.entries(c.gear.regions)) if (d.limb?.holds) return { region, ...d.limb.holds };
  return null;
}

/** Arms still on the body (one that never had any counts as whole). */
export function handsOf(c: Content, e: Pick<Entity, 'severed'>): number {
  const h = e.severed && holder(c);
  return h ? Math.max(0, 2 - lostLimbs(e, h.region).length) : 2;
}

/** The arm it holds things in now: its weapon arm, the other once that is gone, null with neither. */
export function holdingArm(c: Content, e: Pick<Entity, 'severed'>): number | null {
  const h = holder(c);
  if (!h) return null;
  const lost = lostLimbs(e, h.region);
  return [h.limb, otherSide(h.limb)].find((k) => !lost.includes(k)) ?? null;
}

/** Its weapon arm is gone and the other does the holding. */
export const offHanded = (c: Content, e: Pick<Entity, 'severed'>): boolean => !!e.severed && handsOf(c, e) === 1 && holdingArm(c, e) !== holder(c)?.limb;

/** Whether it has the hands left that this item takes. */
export const canHold = (c: Content, e: Pick<Entity, 'severed'>, id: ItemId): boolean => handsOf(c, e) >= (itemDef(c, id)?.hands ?? 1);
