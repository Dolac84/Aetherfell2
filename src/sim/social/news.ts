// News: people remember deeds they see (who hurt or killed whom, where), pass them on when they meet, and are swayed by what they hear
import type { Entity, News, SimContext, SimSystem } from '../../types';
import { feelingOf, fillText, isCreature, keepNews, sway, thingDef } from '../../content';
import { sees, sightRange } from '../witness';
import { nameOf, sentences } from './barks';
import { chatStep } from './chat';
import { goodStep } from './goodDeeds';
import { judge } from './bonds';
import { answered, crimeOf, lawStep } from './law';
import { isHandOf } from '../stances';
import { placeBy } from '../scoreMarks';
import { homeOf, noteHome } from '../homes';

/**
 * A deed (`NewsRules.deeds`) is remembered by every talker within `rules.people.witness` of it (`rules.law.dark` times that
 * when it is dark) who has a clear line to it, victim included (their own side's feelings come from ecology). It is passed on in conversation (chat.ts: asked for news, they tell the
 * freshest piece the asker lacks, aloud). News lives on the person (`ai.news`), so it goes wherever they go.
 */
export const newsSystem: SimSystem = (ctx: SimContext) => {
  const { state } = ctx;
  const seen = (did: string, doer: Entity | undefined, whom: Entity | undefined, at = whom?.pos): void => witness(ctx, did, doer, whom, at);
  // Nobody can tell who lit a fire once they are far from it.
  for (const k of state.queues.kills) if (!k.burnt || byIt(ctx, k)) {
    const v = state.entities.get(k.victim);
    seen(crimeOf(ctx.content, 'kill', v) ?? 'killed', state.entities.get(k.killer), v);
  }
  for (const ev of ctx.heard) {
    // A home's owner may be away: their kept character stands in for them.
    if (ev.type === 'stole') seen('stole', state.entities.get(ev.entity), state.entities.get(state.players[ev.owner] ?? -1) ?? state.absent[ev.owner], ev);
    if (ev.type !== 'hit' || ev.blocked || ev.parried) continue;
    const t = state.entities.get(ev.target);
    if (t?.actor && !t.dead) seen(crimeOf(ctx.content, 'hurt', t) ?? 'hurt', state.entities.get(ev.source), t);
  }
  lawStep(ctx);
  goodStep(ctx);
  chatStep(ctx);
};

/** Whether whoever lit the fire one burned in is still near enough to it to be blamed. */
export function byIt(ctx: SimContext, k: { killer: number; victim: number }): boolean {
  const a = ctx.state.entities.get(k.killer)?.pos;
  const b = ctx.state.entities.get(k.victim)?.pos;
  return !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y) <= ctx.content.rules.law.see;
}

/** Takes in a piece of news told by someone: keeps it, and feels differently about the doer by how they feel about the one it was done to. */
export function hear(ctx: SimContext, o: Entity, n: News): void {
  const { state, content } = ctx;
  const doer = state.entities.get(n.doer);
  if (ownDealings(ctx, o, doer, n.whom)) return;
  remember(ctx, o, n, ctx.content.stances.hands.hearsay);
  if (!doer || doer === o || n.whom === o.id || isHandOf(ctx, o, doer)) return;
  const toWhom = o.ai?.feels?.[n.whom] ?? (n.whomSide === o.faction ? 1 : (state.factions[o.faction]?.[n.whomSide] ?? 0));
  sway(state.factions, content.rules.people.remember, o, doer, -(content.barkRules.news.deeds[n.did] ?? 0) * toWhom);
  // A place hears of a traveller's deed against folk elsewhere and thinks less of them (rules.law.heard), once.
  const row = content.rules.law.heard[n.did];
  const loc = homeOf(state, content, o);
  if (row && doer.player && n.whomSide === content.rules.factions.folk && loc && loc.name !== n.place) noteHome(ctx, o, { what: row, by: n.doerName, of: n.whom });
}

/** Everyone who talks and has a clear line to `at` (the one it was done to included) keeps `did` as news. */
export function witness(ctx: SimContext, did: string, doer: Entity | undefined, whom: Entity | undefined, at = whom?.pos): void {
  const { content } = ctx;
  if (!doer || !whom || !at || doer === whom || content.barkRules.news.deeds[did] === undefined) return;
  const n = deed(ctx, did, doer, whom);
  const z = whom.z + 0.6;
  for (const o of ctx.query.near(at.x, at.y, sightRange(ctx, content.rules.people.witness, at.x, at.y, z))) if (o !== doer && talks(ctx, o) && !ownDealings(ctx, o, doer, whom.id) && (o === whom || sees(ctx, o, at.x, at.y, z))) remember(ctx, o, n);
}

/** Someone already against a traveller goes by their own dealings with them alone: what was done to another is nothing to them. */
const ownDealings = (ctx: SimContext, o: Entity, doer: Entity | undefined, whom: number): boolean => !!doer?.player && o.id !== whom && feelingOf(ctx.state.factions, o, doer) < ctx.content.stances.cold;

/** Someone who keeps and tells news: a living person with bark lines, not a traveller. */
export function talks(ctx: SimContext, e: Entity): boolean {
  return !e.player && !e.dead && isCreature(e) && !!thingDef(ctx.content, e.def).speech?.barks;
}

/** A deed as news: who did what to whom, near which place, on which day. */
export function deed(ctx: SimContext, did: string, doer: Entity, whom: Entity): News {
  const { state, content } = ctx;
  return { did, doer: doer.id, doerName: nameOf(content, doer), whom: whom.id, whomName: nameOf(content, whom), whomSide: whom.faction, place: placeBy(ctx, whom.pos), day: state.weather.day, ...(answered(ctx, doer, whom) ? { fair: true as const } : {}) };
}

/** Keeps it; whoever walks with the doer takes them to task for it (`share`: how much of it, only told). */
export function remember(ctx: SimContext, o: Entity, n: News, share = 1): void {
  if (keepNews(ctx.content, o, n)) judge(ctx, o, n, share);
}

/** What a person would say of a deed when asked for news ({when} from its day). */
export function gossip(ctx: SimContext, n: News, pick: number, teller?: Entity): string {
  const g = ctx.content.talk.gossip;
  const lines = (teller?.id === n.doer ? g.mine[n.did] : undefined) ?? g.lines[n.did] ?? [];
  const ago = ctx.state.weather.day - n.day;
  return sentences(fillText(lines[Math.floor(pick * lines.length)] ?? '', { doer: n.doerName, whom: n.whomName, place: n.place, when: g.when[Math.min(2, Math.max(0, ago))] ?? '' }));
}
