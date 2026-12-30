// What a place's folk say of their own town's record and how the place feels now
import type { Entity, PlaceEvent, SimContext } from '../../types';
import { standingOf } from '../../types';
import { fillText, looksLike, itemDef, knowsOf } from '../../content';
import { wealthRound } from '../racks';
import { journal, learn, travellerNamed } from '../scoreMarks';
import { markCamp } from '../campMarks';
import { homeBook, homeOf, homeRealm } from '../homes';
import { knownTo } from '../looks';

/** An event of the speaker's place in their words, and the event. */
export interface PlaceTold {
  text: string;
  of: PlaceEvent;
}

/** The newest event of the speaker's place still fresh enough to tell (someone after the asker first, else the `roll`-th of the last few, the town's own troubles before its families' news), in their words. */
export function placeNews(ctx: SimContext, npc: Entity, roll: number, asker?: Entity, told: readonly string[] = []): PlaceTold | null {
  const { state, content } = ctx;
  const loc = homeOf(state, content, npc);
  const b = homeBook(state, content, npc);
  if (!loc || !b) return null;
  const keep = knowsOf(content, npc).keep;
  const fresh = b.log.filter((e) => state.weather.day - e.day <= content.rules.places.fresh * keep && content.places[e.what]?.told);
  // A stranger's deed is told by how they looked, unless this one knows the face.
  const seenAs = (e: PlaceEvent): string | undefined => {
    const doer = e.look && content.places[e.what]?.wanted ? travellerNamed(state, e.by ?? '') : undefined;
    return doer && !npc.ai?.faces?.includes(doer.id) && !(doer === asker && knownTo(ctx, npc, doer)) ? e.look : undefined;
  };
  const words = (e: PlaceEvent): string => {
    const when = content.talk.gossip.when[Math.min(2, Math.max(0, state.weather.day - e.day))] ?? '';
    const text = fillText(content.places[e.what]?.told ?? '', { by: seenAs(e) ?? e.by ?? 'someone', when, place: loc.name, look: e.look ?? 'someone', whom: e.whom ?? 'someone', got: e.got ?? 'something', fear: e.fear ?? 'trouble' });
    const taken = content.places[e.what]?.take ? Object.keys(b.missing ?? {}).slice(0, 3).map((id) => (itemDef(content, id)?.name ?? id).toLowerCase()) : [];
    const lost = taken.length ? ` ${fillText(content.talk.after.missing, { taken: taken.join(' and ') })}` : '';
    // Told to someone who fits the look, whoever they turn out to be.
    const like = seenAs(e) && asker?.player && looksLike(content, b.looks?.[e.by ?? '']?.marks ?? ['?'], asker) ? content.talk.law.like : '';
    return text.charAt(0).toUpperCase() + text.slice(1) + lost + like;
  };
  const mine = [...fresh].reverse().find((e) => e.whom !== undefined && e.whom === asker?.player?.name && !told.includes(`h:${words(e)}`));
  const homely = (e: PlaceEvent): boolean => !!content.places[e.what]?.homely;
  const all = [...fresh.filter((q) => !homely(q)).slice(-2 * keep).reverse(), ...fresh.filter(homely).slice(-keep)];
  const untold = all.filter((q) => !told.includes(`h:${words(q)}`));
  const few = untold.length ? untold : all;
  const e = mine ?? few[Math.floor(roll * few.length)];
  return e ? { text: words(e), of: e } : null;
}

/** A traveller has been told of an event: what it says of someone they have a score with goes on that one's page, and a camp spoken of on the map. */
export function tookIn(ctx: SimContext, npc: Entity, asker: Entity, t: PlaceTold): void {
  if (t.of.who === undefined) return;
  learn(ctx, asker, t.of.who, t.text, t.of.look);
  const loc = homeOf(ctx.state, ctx.content, npc);
  if (loc && t.of.at && t.of.by !== undefined) markCamp(loc, t.of.by, t.of.at);
}

/** Word for a traveller that someone has been here about them, given unasked by the first of the place's folk they pass (each tells it once). */
export function warnOf(ctx: SimContext, npc: Entity, p: Entity): string | null {
  const t = npc.npc ? placeNews(ctx, npc, 0, p, npc.npc.told) : null;
  if (!t || t.of.whom === undefined || t.of.whom !== p.player?.name || npc.npc?.told?.includes(`h:${t.text}`)) return null;
  const known = p.player.rivals?.[t.of.who ?? -1]?.word.some((w) => w.text === t.text);
  if (known) return null;
  (npc.npc!.told ??= []).push(`h:${t.text}`);
  tookIn(ctx, npc, p, t);
  journal(ctx, `Heard from ${npc.npc!.name}: ${t.text}`);
  return `${p.player.name}! ${t.text}`;
}

/** A word on how the speaker's place stands: afraid after trouble, what it thinks of you, or how its times are ('' when nothing stands out). */
export function placeMood(ctx: SimContext, npc: Entity, pl: Entity): string {
  const { state, content } = ctx;
  const b = homeBook(state, content, npc);
  const T = content.talk.town;
  if (!b) return '';
  const pick = (l: readonly string[]): string => l[npc.id % l.length] ?? '';
  const st = standingOf(b, pl.player?.name);
  if (st <= T.bad) return ` ${pick(T.hated)}`;
  if (b.safety < T.afraid) return ` ${pick(T.uneasy)}`;
  if (st >= T.good) return ` ${pick(T.liked)}`;
  const w = npc.npc && homeRealm(content, npc) === state.realm ? wealthRound(state, content, npc) : 1;
  if (w < T.lean) return ` ${pick(T.poor)}`;
  if (w >= T.rich) return ` ${pick(T.flush)}`;
  return '';
}
