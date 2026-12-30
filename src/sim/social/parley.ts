// Old scores talked out: someone with a score heard out face to face (give back, pay, fight it out, walk away, come along), and townsfolk asked to cover a traveller's tracks
import type { DialogueOption, DialogueView, Entity, Score, ScoreMark, SimContext } from '../../types';
import { addItem, bagOf, countItem, removeItem } from '../../types';
import { postOptions } from './party';
import { feelingOf, fillText, isFollower, itemDef, thingDef } from '../../content';
import { heatOf, journal, know, placeBy, travellerNamed, sumOf } from '../scoreMarks';
import { homeBook, landRealm } from '../homes';
import { asked } from '../stances';
import { bindTo, unbind } from './bonds';

const same = (a: string, b: string): boolean => a.split('@')[0] === b.split('@')[0];

/** The score this talk is about: the traveller's own, else the worst they hold against a friend. */
function about(ctx: SimContext, e: Entity, pl: Entity): Score | undefined {
  const own = e.scores?.find((s) => s.with === pl.player?.name && s.marks.length);
  if (own) return own;
  return [...(e.scores ?? [])].filter((s) => s.marks.length).sort((a, b) => heatOf(ctx, e, b) - heatOf(ctx, e, a))[0];
}

/** Whether they will be spoken to: at home and not at your throat, standing off to hear it, on their knees, at peace with this traveller, or walking with them. */
export function parleys(ctx: SimContext, e: Entity, pl: Entity): boolean {
  if (!e.scores?.some((s) => s.marks.length) || e.dead || !e.ai || e.scores.some((s) => s.duel)) return false;
  return isFollower(ctx.content, e) || (!!e.npc && e.ai.target == null) || !!e.ai.yielded || e.scores.some((s) => (s.stand ?? 0) > ctx.state.tick) || feelingOf(ctx.state.factions, e, pl) >= 0;
}


/** What letting it go is worth to them in silver: all they stand in and hold, by how badly they want it settled. */
function price(ctx: SimContext, e: Entity, s: Score): number {
  const worth = [...Object.values(e.worn ?? {}), ...(e.actor?.weapon ? [e.actor.weapon] : [])].reduce((n, id) => n + (itemDef(ctx.content, id)?.value ?? 0), 0);
  return Math.max(1, Math.ceil(worth * heatOf(ctx, e, s)));
}

/** The traveller's words to choose from; someone with a trade of their own gets these beside their usual talk. */
export function scoreOptions(ctx: SimContext, e: Entity, pl: Entity): DialogueOption[] {
  const P = ctx.content.scores.parley;
  const s = about(ctx, e, pl);
  if (!s || !parleys(ctx, e, pl)) return [];
  const mine = s.with === pl.player?.name;
  const heat = heatOf(ctx, e, s);
  const opt = (arg: keyof typeof P.ask, w: Record<string, string | number> = {}): DialogueOption => ({ label: `${mine ? '' : fillText(P.friend, { who: s.with })}${fillText(P.ask[arg], w)}`, action: 'score', arg });
  if (isFollower(ctx.content, e)) return e.npc ? [] : [...postOptions(ctx, e, pl), opt('part')];
  const out: DialogueOption[] = [];
  const lost = e.ai?.lost;
  if (lost && bagOf(pl).some((x) => same(x.id, lost))) out.push(opt('give', { item: itemDef(ctx.content, lost)?.name.toLowerCase() ?? '' }));
  if (heat > 0) {
    const n = Math.min(price(ctx, e, s), countItem(bagOf(pl), ctx.content.rules.currency));
    if (n > 0) out.push(opt('pay', { n }));
    if (mine && !e.ai?.yielded) out.push(opt('duel'));
    out.push(opt('truce'));
  } else if (mine && !e.npc && sumOf(ctx, s) <= P.owes) out.push(opt('join'));
  return out;
}

/** The window for someone who has nothing else to talk about. */
export function parleyView(ctx: SimContext, e: Entity, pl: Entity, text?: string): DialogueView {
  const P = ctx.content.scores.parley;
  const s = about(ctx, e, pl);
  const heat = s ? heatOf(ctx, e, s) : 0;
  const how = isFollower(ctx.content, e) ? 'with' : heat > 0 ? 'wants' : s && sumOf(ctx, s) <= P.owes ? 'owes' : 'even';
  const said = text ?? fillText(P.greet[how], { who: pl.player?.name ?? '' });
  return {
    speaker: e.id, speakerName: e.called ?? '', role: e.npc?.role ?? thingDef(ctx.content, e.def).name, mood: heat > 0 ? 'hostile' : 'guarded',
    text: said, options: [...scoreOptions(ctx, e, pl), { label: s?.stand !== undefined && heat > 0 ? ctx.content.scenes.rival.ask.fight : P.ask.leave, action: 'farewell' }], log: [`${e.called ?? ''}: ${said}`],
  };
}

/** A way of making it good leaves its own mark; once nothing is left to want, they are at peace with that traveller. */
export function makeGood(ctx: SimContext, e: Entity, s: Score, mark: Pick<ScoreMark, 'what' | 'item' | 'heat' | 'by'>): void {
  const { state, content } = ctx;
  s.marks.push({ tick: state.tick, day: state.weather.day, place: placeBy(ctx, e.pos), ...mark });
  const p = travellerNamed(state, s.with);
  const heat = heatOf(ctx, e, s);
  if (heat < content.scores.cold) {
    s.settled = true;
    delete s.stand;
    if (p && e.ai) (e.ai.feels ??= {})[p.id] = content.scores.parley.peace;
    if (e.actor) e.actor.lastAttacker = null;
  }
  const g = state.groups?.list.find((x) => x.id === e.ai?.band && content.groups[x.kind]?.lone);
  if (g) g.needs.grudge = Math.max(0, ...(e.scores ?? []).map((x) => heatOf(ctx, e, x)));
  if (p) know(ctx, p, e);
}

/** What the traveller chose to say, done for real; the answer, or null when the talk is over. */
export function parleyChoice(ctx: SimContext, e: Entity, pl: Entity, arg: string | undefined): string | null {
  const { state, content } = ctx;
  const P = content.scores.parley;
  const s = about(ctx, e, pl);
  if (!s || !e.ai || !e.actor || !parleys(ctx, e, pl)) return null;
  const words = { who: s.with, item: itemDef(content, e.ai.lost ?? '')?.name.toLowerCase() ?? 'gear' };
  const heat = heatOf(ctx, e, s);
  switch (arg) {
    case 'give': {
      const it = bagOf(pl).find((x) => same(x.id, e.ai?.lost ?? ' '));
      if (!it || !removeItem(bagOf(pl), it.id, 1)) return '';
      if (e.actor.weapon) addItem(bagOf(e), it.id, 1);
      else e.actor.weapon = it.id;
      delete e.ai.lost;
      makeGood(ctx, e, s, { what: P.marks.give, item: it.id });
      return fillText(P.yes.give, words);
    }
    case 'pay': {
      const coin = content.rules.currency;
      const all = price(ctx, e, s);
      const n = Math.min(all, countItem(bagOf(pl), coin));
      if (n <= 0 || !removeItem(bagOf(pl), coin, n)) return '';
      addItem(bagOf(e), coin, n);
      makeGood(ctx, e, s, { what: P.marks.pay, heat: -Math.max(0, sumOf(ctx, s)) * (n / all) });
      return fillText(s.settled ? P.yes.pay : P.yes.half, words);
    }
    case 'duel':
      s.duel = { until: state.tick + P.duel, mine: e.hp, theirs: pl.hp };
      delete s.stand;
      (e.ai.feels ??= {})[pl.id] = -1;
      e.ai.think = 0;
      ctx.emit({ type: 'say', speaker: e.id, text: P.yes.duel });
      return null;
    case 'truce': {
      const charm = ((pl.actor?.sheet.skills.charisma.level ?? 1) - 1) * P.charm;
      if (heat > P.truce + charm && !e.ai.yielded && e.hp > e.maxHp * content.scores.hurt) return P.no;
      makeGood(ctx, e, s, { what: P.marks.truce, heat: -Math.max(0, sumOf(ctx, s)) });
      return fillText(P.yes.truce, words);
    }
    case 'join': {
      if (e.npc || heat > 0 || sumOf(ctx, s) > P.owes) return P.no;
      const g = state.groups?.list.find((x) => x.id === e.ai?.band);
      if (g && content.groups[g.kind]?.lone) g.lost = true;
      delete e.ai.band;
      delete e.ai.trek;
      delete e.ai.yielded;
      makeGood(ctx, e, s, { what: P.marks.join });
      bindTo(ctx, e, pl);
      journal(ctx, fillText(P.joined, { name: e.called ?? '' }), 'joined');
      return P.yes.join;
    }
    case 'part':
      unbind(ctx, e);
      for (const id of Object.values(state.players)) (e.ai.feels ??= {})[id] = P.peace;
      journal(ctx, fillText(P.parted, { name: e.called ?? '' }), 'left');
      ctx.emit({ type: 'say', speaker: e.id, text: P.yes.part });
      return null;
    default:
      return null;
  }
}

/** Asking a person of a place to keep quiet of you, or to name another place you know: only while somebody is out there looking. */
export function coverOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  const { state, content } = ctx;
  const C = content.scores.parley.cover;
  if (!npc.npc || isFollower(content, npc) || !Object.values(pl.player?.rivals ?? {}).some((r) => !r.over) || npc.npc.realm || state.realm !== landRealm(content)) return [];
  const c = state.ledger?.books[npc.npc.locationId]?.cover?.[pl.player?.name ?? ''];
  if (c && c.until > state.tick) return [];
  const here = state.locations[npc.npc.locationId];
  const far = state.locations.filter((l) => l !== here && l.discovered && content.sites[l.kind]?.villagers?.length).sort((a, b) => Math.hypot(b.pos.x - npc.pos.x, b.pos.y - npc.pos.y) - Math.hypot(a.pos.x - npc.pos.x, a.pos.y - npc.pos.y))[0];
  return [{ label: C.hush, action: 'cover' }, ...(far ? [{ label: fillText(C.lie, { place: far.name }), action: 'cover' as const, arg: String(far.id) }] : [])];
}

/** Their answer; agreed, whoever asks here is told so. */
export function coverFor(ctx: SimContext, npc: Entity, pl: Entity, arg: string | undefined): string {
  const { state, content } = ctx;
  const C = content.scores.parley.cover;
  const b = npc.npc?.realm ? undefined : homeBook(state, content, npc);
  const name = pl.player?.name;
  if (!b || name === undefined) return C.no;
  const no = asked(ctx, npc, pl, 'cover');
  if (no) return no;
  (b.cover ??= {})[name] = { until: state.tick + content.scores.hush, ...(arg === undefined ? {} : { place: Number(arg) }) };
  delete b.seen?.[name];
  return C.yes;
}
