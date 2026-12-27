// What two people can talk of: which topics there is something true to say about between them now, and what the one asked says
import type { Chat, DialogueOption, Entity, SimContext } from '../../types';
import { airChill, fillText, isNight, itemDef, pressing, rainAt, seasonOf, skyOver, snowShare } from '../../content';
import { dice, fresh, landOf, lineFor, traitsOf } from './barks';
import { isCold, regard, reply, type Said } from './answers';
import { folkDeal } from './trade';
import { larderAt } from '../stores';
import { homeNews } from './familyTalk';

export interface Topic {
  topic: string;
  /** Whom it is about, the goods it is about, its own words for the ask, or another moment to ask it by than `ask.<topic>`. */
  about?: number;
  deal?: Chat['deal'];
  lines?: readonly string[];
  moment?: string;
}

/** Topics (rows of `talk.together.topics`) there is something to ask `other` about, that `asker` has words for. */
export function askable(ctx: SimContext, asker: Entity, other: Entity): Topic[] {
  const out: Topic[] = [];
  for (const topic of Object.keys(ctx.content.talk.together.topics)) {
    const t = there(ctx, topic, asker, other);
    if (t && (t.lines?.length || lineFor(ctx, asker, t.moment ?? `ask.${topic}`, other) !== null)) out.push({ topic, ...t });
  }
  return out;
}

function there(ctx: SimContext, topic: string, asker: Entity, other: Entity): Omit<Topic, 'topic'> | undefined {
  const { state, content } = ctx;
  switch (topic) {
    case 'work': {
      const role = other.npc?.role;
      // Two of one trade know how it is.
      return role && content.roles[role]?.about && role !== asker.npc?.role ? {} : undefined;
    }
    case 'family':
      return homeNews(ctx, other, asker, 0) ? {} : undefined;
    case 'free':
      return keenOf(ctx, other) ? {} : undefined;
    case 'opinion': {
      // Someone they have feelings about, known by name; best one the other has feelings about too.
      const known = Object.keys(asker.ai?.feels ?? {}).map(Number).filter((id) => {
        const w = state.entities.get(id);
        return id !== other.id && id !== asker.id && !!(w?.npc ?? w?.player);
      });
      const about = known.find((id) => other.ai?.feels?.[id] !== undefined) ?? known[0];
      return about === undefined ? undefined : { about };
    }
    case 'trade': {
      const deal = folkDeal(ctx, asker, other);
      return deal && { deal };
    }
    case 'larder':
      return larderAt(state, content, other) === undefined ? undefined : { lines: larderTalk(ctx, other)?.ask };
    case 'sky': {
      const kind = skyWord(ctx, asker);
      return kind ? { moment: `ask.sky>${kind}` } : undefined;
    }
    default:
      return {};
  }
}

/** What the asked one says to it: the same `reply` a traveller gets where there is one, else from their own life, their store or the sky. */
export function tellOf(ctx: SimContext, ch: Chat, topic: string, asker: Entity, other: Entity, about: Entity | undefined): Said {
  const { state, content } = ctx;
  const T = content.talk;
  const roll = dice(state.tick, other.id, 61);
  const pick = (l: readonly string[]): string => (l.length ? fresh(ctx, l, roll) : '');
  const own = topic === 'work' || topic === 'family' || topic === 'free';
  if (own && isCold(ctx, regard(ctx, other, asker))) return { text: pick(T.tone.no), kinds: ['no'] };
  switch (topic) {
    case 'work':
      return { text: content.roles[other.npc?.role ?? '']?.about ?? '' };
    case 'family': {
      const h = homeNews(ctx, other, asker, roll);
      return { text: h?.text ?? '', kinds: h && [h.kind] };
    }
    case 'free': {
      const keen = keenOf(ctx, other) ?? '';
      return { text: pick(T.likes[keen] ?? []), kinds: keenOf(ctx, asker) === keen ? ['same'] : [] };
    }
    case 'trade': {
      const d = folkDeal(ctx, asker, other);
      const sells = !!d && d.id === ch.deal?.id;
      if (d && sells) ch.deal = d;
      const item = (itemDef(content, ch.deal?.id ?? '')?.name ?? '').toLowerCase();
      return { text: fillText(pick(sells ? T.trade.folk.price : T.trade.folk.none), { item, price: String(ch.deal?.price ?? 0) }), kinds: [sells ? 'price' : 'no'] };
    }
    case 'larder': {
      const kind = (larderAt(state, content, other) ?? 0) >= T.together.fed ? 'good' : 'bad';
      return { text: pick(larderTalk(ctx, other)?.[kind] ?? []), kinds: [kind] };
    }
    case 'sky': {
      const kind = skyWord(ctx, asker);
      return { text: (kind && lineFor(ctx, other, `say.sky>${kind}`, asker)) ?? '' };
    }
    default:
      return reply(ctx, other, asker, { label: topic, action: topic as DialogueOption['action'], arg: about ? String(about.id) : undefined }, roll);
  }
}

/** Something the asker has on them that would ease what presses on the other, at their price. */
export function lend(ctx: SimContext, asker: Entity, other: Entity): Chat['deal'] {
  return folkDeal(ctx, other, asker);
}

/** What they are keenest on, if there are words for it. */
function keenOf(ctx: SimContext, e: Entity): string | undefined {
  const needs = new Set(pressing(e.actor?.sheet.needs, ctx.content.barkRules.pressing).map(([id]) => id));
  return traitsOf(ctx, e).find((t) => !needs.has(t) && ctx.content.talk.likes[t]);
}

/** How the larder is spoken of here, now. */
function larderTalk(ctx: SimContext, e: Entity): SimContext['content']['talk']['larder'][number] | undefined {
  const season = seasonOf(ctx.state.weather).id;
  const land = landOf(ctx, e) ?? 'plain';
  return ctx.content.talk.larder.find((s) => (!s.season || s.season === season) && (!s.land || s.land === land));
}

/** What there is to say of the sky here: what is falling from it, the dark, the far country's own weather, else the season. */
function skyWord(ctx: SimContext, e: Entity): string | undefined {
  const { state, content, tiles } = ctx;
  if (!skyOver(content, state.realm)) return undefined;
  const w = state.weather;
  const night = isNight(content.rules.day, w);
  if (rainAt(content.sky, w, e.pos.x, e.pos.y, e.z) > 0.2) return snowShare(airChill(tiles.heat(e.pos.x, e.pos.y), night ? 1 : 0)) > 0.5 ? 'snow' : 'rain';
  return night ? 'night' : (landOf(ctx, e) ?? seasonOf(w).id);
}
