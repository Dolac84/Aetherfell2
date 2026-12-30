// What the hearts of the wonders give whoever stands in their reach (types/defs/hearts.ts): one question everything a gift changes asks of a spot.
import type { Content, Entity, Heart, HeartDef, SimContext, SimState, TileKind } from '../types';
import { recipeAt, thingDef } from '../content';

type Held = Pick<SimState, 'hearts' | 'realm'>;
const NONE: readonly Heart[] = [];
/** They give under the sky; nothing below it. */
const here = (state: Held, c: Content): readonly Heart[] => (state.hearts?.length && c.realms[state.realm]?.ground === 'surface' ? state.hearts : NONE);

export const heartDef = (c: Content, h: Heart): HeartDef | undefined => thingDef(c, h.thing).heart;

/** How far a heart reaches (m) from this high over the ground. */
export const heartReach = (h: HeartDef, high: number): number => h.near + h.rise * Math.max(0, high);

/** How far it reaches where it is now (0: it gives nothing there). */
export function reachOf(c: Content, h: Heart): number {
  const def = heartDef(c, h);
  return !def || h.lost || (def.recall && !h.away) ? 0 : heartReach(def, h.high);
}

/** The hearts whose reach this spot is in, `slack` metres past the edge counted in. */
export const heartsAt = (state: Held, c: Content, x: number, y: number, slack = 0): Heart[] =>
  here(state, c).filter((h) => {
    const r = reachOf(c, h);
    return r > 0 && Math.hypot(h.x - x, h.y - y) <= r + slack;
  });

/** One gift of the hearts here, and the heart it comes from (none reaches: undefined). */
export function giftAt<K extends keyof HeartDef>(state: Held, c: Content, x: number, y: number, what: K): { of: Heart; gives: NonNullable<HeartDef[K]> } | undefined {
  for (const h of here(state, c)) {
    const gives = heartDef(c, h)?.[what];
    if (gives === undefined || Math.hypot(h.x - x, h.y - y) > reachOf(c, h)) continue;
    return { of: h, gives: gives as NonNullable<HeartDef[K]> };
  }
  return undefined;
}

/** What a gift gives a traveller where they stand; nobody else is given any. */
export const giftOf = <K extends keyof HeartDef>(ctx: SimContext, e: Entity, what: K): { of: Heart; gives: NonNullable<HeartDef[K]> } | undefined => (e.player ? giftAt(ctx.state, ctx.content, e.pos.x, e.pos.y, what) : undefined);

/** The share of a recipe's materials this maker needs here: less for what is made at a workplace in a thrifty heart's reach. */
export function thriftOf(state: Held, c: Content, e: Entity, recipe: string): number {
  const r = c.recipes[recipe];
  return e.player && r && recipeAt(c, r, e) ? (giftAt(state, c, e.pos.x, e.pos.y, 'thrift')?.gives ?? 1) : 1;
}

/** A heart's gift does its work, there or on this body: seen and heard. */
export const heartActs = (ctx: SimContext, h: Heart, at: { x: number; y: number; z: number }, entity?: number): void => ctx.emit({ type: 'heart', thing: h.thing, act: 'act', ...at, ...(entity === undefined ? {} : { entity }) });

/** A wonder whose heart is gone from its seat (cx, cy: its middle): it stands without its living parts and lights. */
export const heartless = (state: Pick<SimState, 'hearts'>, cx: number, cy: number): boolean => !!state.hearts?.some((h) => h.seat?.cx === cx && h.seat.cy === cy && (h.away || h.lost));

/** Steps of growth followed at most (`ripeOf`). */
const STEPS = 6;

/** The first standing plant on the way from this tile that gives a harvest and grows again after it, by itself or sown (the tile itself, if it does); null where nothing of the kind comes. */
export function ripeOf(c: Content, kind: TileKind): TileKind | null {
  for (let k: TileKind | undefined = kind, n = 0; k !== undefined && n < STEPS; n++) {
    const t: Content['tiles'][TileKind] | undefined = c.tiles[k];
    const after = c.tiles[t?.breaksInto ?? -1];
    if (t?.yield && t.shape === 'billboard' && (after?.later || after?.sown !== undefined)) return k;
    k = t?.later?.into ?? t?.sown;
  }
  return null;
}
