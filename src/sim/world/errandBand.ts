// Errands as a party (housemates, or those whose own needs call them the same way, set out together) and the story each brings home
import type { Content, Entity, ErrandDef, Location, News, SimContext } from '../../types';
import { feelingOf, isCreature, keepNews, pickErrand, thingDef } from '../../content';
import { addItem, removeItem } from '../../types';
import type { makeRng } from '../rng';
import { isFood, storeNear } from '../stores';
import { OUT, catchUp } from './placeSleep';

/** Nobody sets out with an empty bag while their town has food: awake they fetch some first (sim/ai/chores.ts), out of sight it is packed for them. */
export function provisioned(ctx: SimContext, e: Entity): boolean {
  const { content, state } = ctx;
  if (!e.npc || !e.actor || e.actor.inventory.some((st) => isFood(content, st.id))) return true;
  const store = storeNear(state, content, e.npc.locationId, e.pos.x, e.pos.y, false, (o) => !!o.stored?.some((st) => isFood(content, st.id)));
  const food = store?.stored?.find((st) => isFood(content, st.id));
  if (!store?.stored || !food) return true;
  if (e.sleptAt === undefined) return false;
  const n = Math.min(food.count, content.rules.places.goods.own);
  if (removeItem(store.stored, food.id, n)) addItem(e.actor.inventory, food.id, n);
  return true;
}

/** Up to `def.band` of the leader's place go along: not soured on each other, and sharing a home or wanting the same errand. */
export function gather(ctx: SimContext, lead: Entity, def: ErrandDef, folk: Entity[], r: ReturnType<typeof makeRng>): Entity[] {
  const { content, state } = ctx;
  const er = lead.errand;
  const B = content.rules.life.band;
  if (!er || !def.band) return [];
  const kind = er.kind;
  const likes = (e: Entity): boolean => !def.like || (e.ai?.likes?.[def.like.do] ?? 0) >= def.like.least;
  const fits = folk.filter((o) => o.npc && isCreature(o) && !o.errand && likes(o) && feelingOf(state.factions, o, lead) >= B.bond && feelingOf(state.factions, lead, o) >= B.bond);
  const band: Entity[] = [];
  while (band.length < def.band && fits.length) {
    const o = fits.splice(r.int(fits.length), 1)[0] as Entity;
    if (o.sleptAt !== undefined) catchUp(ctx, o);
    if (o.npc?.home !== lead.npc?.home && pickErrand(content, o)?.[0] !== kind) continue;
    if (!provisioned(ctx, o)) continue;
    band.push(o);
    folk.splice(folk.indexOf(o), 1);
  }
  er.band = { lead: lead.id, slot: 0, size: band.length + 1 };
  band.forEach((o, i) => {
    o.errand = { ...er, way: er.way.map((p) => ({ ...p })), band: { lead: lead.id, slot: i + 1, size: band.length + 1 } };
  });
  return band;
}

/** Everyone else out on the same party errand, live or away. */
export function mates(ctx: SimContext, e: Entity): Entity[] {
  const b = e.errand?.band;
  if (!b) return [];
  const all = [...ctx.state.entities.values(), ...(ctx.state.asleep.get(OUT) ?? [])];
  return all.filter((o) => o !== e && !o.dead && o.errand?.band?.lead === b.lead);
}

function placeNear(c: Content, locs: readonly Location[], x: number, y: number): string {
  const N = c.barkRules.news;
  let place = N.wilds;
  let best = N.placeReach * N.placeReach;
  for (const l of locs) {
    const d = (l.pos.x - x) ** 2 + (l.pos.y - y) ** 2;
    if (d < best) [best, place] = [d, l.name];
  }
  return place;
}

/** What they did out there, kept as news on them (and on their companions), so they tell it at home. */
export function story(ctx: SimContext, e: Entity, def: ErrandDef, did = def.story, whom?: Entity): void {
  const { state, content } = ctx;
  const er = e.errand;
  const spot = er?.way[er.way.length - 1];
  if (!er || !did || !spot) return;
  const place = def.realm ? placeNear(content, state.locations, er.way[0]?.x ?? spot.x, er.way[0]?.y ?? spot.y) : placeNear(content, state.locations, spot.x, spot.y);
  const prey = er.prey ? content.things[er.prey] : undefined;
  const what = whom ? (whom.npc?.name ?? thingDef(content, whom.def).name) : prey ? `${prey.name.toLowerCase()}s` : place;
  const n: News = { did, doer: e.id, doerName: e.npc?.name ?? thingDef(content, e.def).name, whom: whom?.id ?? -1, whomName: what, whomSide: whom?.faction ?? e.faction, place, day: state.weather.day };
  keepNews(content, e, n);
}
