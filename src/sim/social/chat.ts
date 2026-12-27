// People talking to each other: one asks, the other answers through the same topics a traveller asks, aloud, each waiting for the other to finish, so news spreads where you can hear it
import type { Chat, Entity, News, SimContext } from '../../types';
import { dayPart, feelingOf, isFollower, isYoung, itemDef, knowsOf, sway } from '../../content';
import { beside, crowded, dice, lineFor, nameOf, utter } from './barks';
import { givenName } from '../kin';
import { talks } from './news';
import { folkBuy } from './trade';
import { nearness, talkedWell } from './familyTalk';
import { askable, lend, tellOf } from './chatTopics';

/**
 * Once a second a free talker (no foe, not busy with a traveller, doing one of `together.while`) may strike up talk with
 * someone beside them they do not dislike; more likely the more they want company. A conversation is a greeting, a few
 * exchanges and goodbyes. In an exchange one asks (`ask.<topic>`, or `back.<topic>` asking the same in return), the other
 * answers from what is true of them and the world (chatTopics.ts), and the asker replies to that very answer: by how it went
 * (`react.<topic>><kind>`), what deed was told (`heard><cue>`), or with an offer. A line may call for its own answer (`|cue`),
 * said before anything else. The next line comes once the last has been said at its speaker's pace and `gap` seconds have
 * passed; lines are only voiced near a traveller, but news, goods and feelings change hands either way. Overheard news goes
 * in the journal of a traveller standing close.
 */
export function chatStep(ctx: SimContext): void {
  const { state, content } = ctx;
  const C = content.talk.together;
  const busy = new Set<number>();
  for (const id of Object.values(state.players)) {
    const d = state.entities.get(id)?.player?.dialogue;
    if (d) busy.add(d.speaker);
  }
  for (const e of ctx.query.lively()) {
    const ch = e.ai?.chat;
    if (ch) {
      if (ch.lead) step(ctx, e, ch, busy);
      // The other was called away from it.
      else if (state.entities.get(ch.with)?.ai?.chat?.with !== e.id && e.ai) e.ai.chat = undefined;
      continue;
    }
    if ((state.tick + e.id) % 20 !== 0 || busy.has(e.id) || !free(ctx, e)) continue;
    const want = C.chance * knowsOf(content, e).talk * (1 + (e.actor?.sheet.needs?.company ?? 0) * C.company);
    if (dice(state.tick, e.id, 41) >= want) continue;
    const o = ctx.query.near(e.pos.x, e.pos.y, C.reach).find((o) => o !== e && !busy.has(o.id) && free(ctx, o) && !lately(ctx, e, o) && !lately(ctx, o, e) && feelingOf(state.factions, e, o) >= 0 && feelingOf(state.factions, o, e) >= 0);
    if (o && askable(ctx, e, o).length) begin(ctx, e, o);
  }
}

/** The two have only just talked. */
function lately(ctx: SimContext, e: Entity, o: Entity): boolean {
  const c = e.ai?.chatted;
  return c?.with === o.id && ctx.state.tick - c.at < ctx.content.talk.together.again / ctx.dt;
}

function free(ctx: SimContext, e: Entity): boolean {
  return !!e.ai && !e.ai.chat && !e.ai.tend && e.ai.target === null && talks(ctx, e) && !isYoung(e) && atEase(ctx, e) && ctx.content.talk.together.modes.includes(e.ai.mode);
}

/** Doing nothing that a talk would keep it from. Talkers keep their eyes and ears open: whatever makes one do something else ends the talk. */
function atEase(ctx: SimContext, e: Entity): boolean {
  if (underWay(ctx, e)) return false;
  return ctx.content.talk.together.while.includes(e.ai?.doing ?? '') || (e.ai?.doing === 'follow' && !isFollower(ctx.content, e));
}

/** One of a crew walking to their next post (they go whatever their mode says). */
function underWay(ctx: SimContext, e: Entity): boolean {
  if (!e.crew) return false;
  const v = ctx.state.entities.get(e.aboard ?? -1)?.vel;
  return Math.hypot(e.vel.x - (v?.x ?? 0), e.vel.y - (v?.y ?? 0)) > 0.8;
}

function begin(ctx: SimContext, e: Entity, o: Entity): void {
  // One conversation at a time is voiced where folk stand close; the others talk on unheard.
  const hushed = crowded(ctx, e) || beside(ctx, e) || undefined;
  const chat = (who: Entity, lead: boolean): Chat => ({ with: who.id, lead, part: 'hello', next: ctx.state.tick, topics: [], hushed });
  if (e.ai) e.ai.chat = chat(o, true);
  if (o.ai) o.ai.chat = chat(e, false);
}

function end(ctx: SimContext, e: Entity, o: Entity | undefined): void {
  const at = ctx.state.tick;
  if (e.ai) {
    if (o) e.ai.chatted = { with: o.id, at };
    e.ai.chat = undefined;
  }
  if (o?.ai?.chat?.with !== e.id) return;
  o.ai.chatted = { with: e.id, at };
  o.ai.chat = undefined;
}

/** Something else calls one of them: they say so, if it is nothing worse than their day going on, and the talk is over. */
function breakOff(ctx: SimContext, e: Entity, o: Entity, ch: Chat): void {
  const off = [e, o].find((p) => !atEase(ctx, p));
  if (off && ch.part !== 'hello' && ch.part !== 'over' && !off.ai?.asleep && ctx.content.talk.together.leave.includes(off.ai?.doing ?? '')) {
    utter(ctx, off, lineFor(ctx, off, 'chat.leave', off === e ? o : e) ?? '');
  }
  end(ctx, e, o);
}

/** Holds both still facing each other and says the next line when its time comes; a part nobody has words for is passed over at once. */
function step(ctx: SimContext, e: Entity, ch: Chat, busy: Set<number>): void {
  const { state } = ctx;
  const C = ctx.content.talk.together;
  const o = state.entities.get(ch.with);
  const apart = o ? Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) : Infinity;
  if (!o || o.dead || e.dead || apart > C.reach + 2 || busy.has(e.id) || busy.has(o.id) || e.ai?.target !== null || o.ai?.target !== null || o.ai?.chat?.with !== e.id) return end(ctx, e, o);
  if (e.ai.tend || o.ai.tend || !atEase(ctx, e) || !atEase(ctx, o)) return breakOff(ctx, e, o, ch);
  for (const [a, b] of [[e, o], [o, e]] as const) {
    if (!a.ai) continue;
    a.ai.mode = 'idle';
    a.ai.goal = null;
    a.angle = Math.atan2(b.pos.y - a.pos.y, b.pos.x - a.pos.x);
  }
  if (state.tick < ch.next) return;
  for (let k = 0; k < 8; k++) {
    if (ch.part === 'over') return end(ctx, e, o);
    const secs = part(ctx, ch, e, o);
    if (secs > 0) {
      ch.next = state.tick + Math.round((secs + C.gap) / ctx.dt);
      return;
    }
  }
}

/** Says the line of the part the talk is at, sets the next one, and returns the seconds it takes (0: nothing was said). */
function part(ctx: SimContext, ch: Chat, e: Entity, o: Entity): number {
  const { state, content } = ctx;
  const C = content.talk.together;
  const [asker, other] = ch.asks === o.id ? [o, e] : [e, o];
  const topic = ch.topics[ch.topics.length - 1] ?? '';
  /** The first of these moments the speaker has words for, said; its cue is what the next one answers. */
  const say = (a: Entity, moments: readonly string[], who: Entity, vars?: Record<string, string>, lead = ''): number => {
    for (const m of moments) {
      const line = lineFor(ctx, a, m, who, vars, (cue) => (ch.cue = cue));
      if (!line) continue;
      ch.last = a.id;
      return utter(ctx, a, lead ? `${lead} ${line}` : line);
    }
    ch.cue = undefined;
    return 0;
  };
  const roll = (salt: number): number => dice(state.tick, e.id, salt);
  const after = (m: string): string[] => (ch.cue ? [`${m}>${ch.cue}`, m] : [m]);
  switch (ch.part) {
    case 'hello': {
      ch.part = 'helloBack';
      const hour = roll(47) < C.hour && !nearness(ctx, e, o) ? [`chat.hello.${dayWord(ctx)}`] : [];
      return say(e, [...hour, 'chat.hello'], o);
    }
    case 'helloBack':
      ch.part = 'ask';
      return say(o, after('chat.helloBack'), e);
    case 'ask': {
      // Whoever spoke last has had their turn.
      const [next, answerer] = ch.last === e.id ? [o, e] : [e, o];
      const close = nearness(ctx, e, o) || feelingOf(state.factions, e, o) > content.barkRules.friend;
      const choice = ch.sour || ch.topics.length >= C.turns + (close ? C.close : 0) ? undefined : choose(ctx, ch, next, answerer, roll(51), roll(52));
      if (!choice) {
        ch.part = 'bye';
        return 0;
      }
      ch.kinds = ch.told = ch.deal = undefined;
      ch.part = 'answer';
      ch.topics.push(choice.topic);
      ch.asks = next.id;
      ch.about = choice.about;
      ch.deal = choice.deal;
      const about = ch.about !== undefined ? state.entities.get(ch.about) : undefined;
      const lead = ch.topics.length > 1 && !choice.back && roll(53) < C.bridge ? (lineFor(ctx, next, 'chat.bridge', answerer) ?? '') : '';
      if (choice.lines) {
        ch.cue = undefined;
        ch.last = next.id;
        return utter(ctx, next, `${lead ? `${lead} ` : ''}${choice.lines[Math.floor(roll(54) * choice.lines.length)] ?? ''}`);
      }
      return say(next, choice.back ? [`back.${choice.topic}`] : choice.moment ? [choice.moment] : [`ask.${choice.topic}`], about ?? answerer, { item: itemName(ctx, ch) }, lead);
    }
    case 'answer': {
      ch.part = 'react';
      const about = ch.about !== undefined ? state.entities.get(ch.about) : undefined;
      const said = tellOf(ctx, ch, topic, asker, other, about);
      ch.kinds = said.kinds;
      if (said.kinds?.[0] === 'no' && topic !== 'trade') ch.sour = true;
      ch.told = said.news;
      ch.cue = undefined;
      // Some have their own way of saying it (raiders), whatever the shared words are.
      const own = said.kinds?.[0] ? lineFor(ctx, other, `say.${topic}>${said.kinds[0]}`, asker) : null;
      const text = own ?? said.text;
      ch.last = other.id;
      const secs = utter(ctx, other, text);
      if (said.news && !ch.hushed) overheard(ctx, asker, other, text);
      return secs;
    }
    case 'react': {
      ch.part = 'then';
      if (ch.told) {
        const n = ch.told;
        const words = { whom: n.whomSide === asker.faction && /^[A-Z]/.test(n.whomName) ? givenName(n.whomName) : n.whomName, from: n.from ?? '' };
        // A doer dead or gone has no name left to be spoken of by.
        const doer = state.entities.get(n.doer);
        return say(asker, [...(doer ? takes(ctx, n, asker, other).map((c) => `heard>${c}`) : []), 'heard'], doer ?? other, words);
      }
      const offer = topic === 'need' && ch.kinds?.[0] !== 'content' ? lend(ctx, asker, other) : undefined;
      if (offer) {
        ch.deal = offer;
        const secs = say(asker, ['offer.trade'], other, { item: itemName(ctx, ch), price: String(offer.price) });
        if (secs) return secs;
      }
      const secs = say(asker, [...(ch.kinds ?? []).flatMap((k) => (k === 'no' ? [`react.${topic}>no`, 'react>no'] : [`react.${topic}>${k}`])), `react.${topic}`], (ch.about !== undefined ? state.entities.get(ch.about) : undefined) ?? other);
      if (topic === 'trade' && ch.deal && ch.kinds?.[0] === 'price') folkBuy(ctx, asker, other, ch.deal);
      return secs;
    }
    case 'then': {
      ch.part = 'ask';
      if (!ch.cue) return 0;
      const cue = ch.cue === 'source' ? (ch.told?.from ? 'told' : 'saw') : ch.cue;
      const secs = say(other, [`then>${cue}`], asker, { from: ch.told?.from ?? '' });
      if (cue === 'offer' && secs && ch.deal) folkBuy(ctx, other, asker, ch.deal);
      return secs;
    }
    case 'bye': {
      ch.part = 'byeBack';
      const [first, second] = ch.last === e.id ? [o, e] : [e, o];
      const felt = ch.sour ? -C.loss : C.gain;
      sway(state.factions, content.rules.people.remember, e, o, felt);
      sway(state.factions, content.rules.people.remember, o, e, felt);
      talkedWell(ctx, e, o, !ch.sour);
      return say(first, ch.sour ? ['chat.bye>sour', 'chat.bye'] : ['chat.bye'], second);
    }
    case 'byeBack':
      ch.part = 'over';
      return ch.last === e.id ? say(o, after('chat.byeBack'), e) : say(e, after('chat.byeBack'), o);
    default:
      return 0;
  }
}

type Choice = ReturnType<typeof askable>[number] & { back?: true };

/** What to ask next: often the same back again, where that makes sense, else something new there is to ask about, by its weight. */
function choose(ctx: SimContext, ch: Chat, asker: Entity, other: Entity, r1: number, r2: number): Choice | undefined {
  const { content } = ctx;
  const C = content.talk.together;
  const last = ch.topics[ch.topics.length - 1];
  const all = askable(ctx, asker, other);
  // Asked back once and no more.
  const again = last !== undefined && ch.asks === other.id && ch.topics[ch.topics.length - 2] !== last ? all.find((c) => c.topic === last && lineFor(ctx, asker, `back.${last}`, other) !== null) : undefined;
  if (again && r1 < C.back) return { ...again, back: true };
  const fresh = all.filter((c) => !ch.topics.includes(c.topic));
  const weight = (c: Choice): number => (C.topics[c.topic] ?? 0) * (c.topic === 'rumour' ? knowsOf(content, asker).gossip : 1);
  let r = r2 * fresh.reduce((s, c) => s + weight(c), 0);
  return fresh.find((c) => (r -= weight(c)) < 0) ?? (again ? { ...again, back: true } : undefined);
}

/** How the asker takes the deed just told, best word first: done to the teller, to someone they care for or would see harmed, wrong all the same, else the deed itself. */
function takes(ctx: SimContext, n: News, asker: Entity, teller: Entity): string[] {
  const { content, state } = ctx;
  if (n.whom === teller.id) return ['me'];
  if (!((content.barkRules.news.deeds[n.did] ?? 0) > 0)) return n.doer === teller.id ? [`${n.did}Mine`, n.did] : [n.did];
  if (!['kill', 'hurt'].includes(content.rules.law.crimes[n.did]?.on ?? '')) return ['harm'];
  const forThem = asker.ai?.feels?.[n.whom] ?? (n.whomSide === asker.faction ? 1 : (state.factions[asker.faction]?.[n.whomSide] ?? 0));
  return forThem > content.barkRules.friend ? ['wrong', 'harm'] : forThem < -content.barkRules.friend ? ['right', 'harm'] : ['harm'];
}

const dayWord = (ctx: SimContext): string => dayPart(ctx.content.rules.day, ctx.state.weather);

const itemName = (ctx: SimContext, ch: Chat): string => (ch.deal ? (itemDef(ctx.content, ch.deal.id)?.name ?? ch.deal.id).toLowerCase() : '');

/** A traveller standing close writes down the news they overheard. */
function overheard(ctx: SimContext, asker: Entity, teller: Entity, text: string): void {
  const { state, content } = ctx;
  const r = content.talk.together.overhear;
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id);
    if (!p || p.dead || (p.pos.x - teller.pos.x) ** 2 + (p.pos.y - teller.pos.y) ** 2 > r * r) continue;
    state.journal.push({ tick: state.tick, day: state.weather.day, text: `Overheard ${nameOf(content, teller)} tell ${nameOf(content, asker)}: ${text}` });
    return;
  }
}
