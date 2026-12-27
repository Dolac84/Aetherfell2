// What anyone answers in conversation, asked by a traveller or by another person: one set of topics, tone and charisma for both
import { fellowWarmth } from '../guilds';
import { countriesRound } from '../world/countries';
import type { DialogueOption, Entity, News, PlaceEventDef, SimContext } from '../../types';
import { standingOf } from '../../types';
import { feelingOf, fillText, lookFeel, knowsOf, pressing, siteBaseName, thingDef } from '../../content';
import { dice, lineFor, nameOf, traitsOf, landOf, sentences } from './barks';
import { gossip, hear } from './news';
import { answer, direction, distanceWords } from './topics';
import { groupRumour } from './groupTalk';
import { placeNews, tookIn } from './placeTalk';
import { learn } from '../scoreMarks';
import { homeBook } from '../homes';
import { knownTo } from '../looks';
import { familyWords } from './familyTalk';

/** An answer, and the news it passed on if it told some. */
export interface Said {
  text: string;
  news?: News;
  /** How it went, for the asker's reaction (`react.<topic>><kind>`), best word for it first: no, none, good, bad, fair, content, a need's id, a place event's id, foe, trade, far... */
  kinds?: string[];
}

/** Each person's own reserve, fixed from their id within their kind's `mind.reserve`. */
export function reserveOf(ctx: SimContext, e: Entity): number {
  const [lo, hi] = thingDef(ctx.content, e.def).mind?.reserve ?? ctx.content.talk.charm.reserve;
  return lo + (hi - lo) * dice(0, e.id, 77);
}

/** How kindly `npc` answers `asker`: their feeling for them, how they look and the party's name in their town, lifted by the asker's charisma, less their own reserve. */
export function regard(ctx: SimContext, npc: Entity, asker: Entity): number {
  const C = ctx.content.talk.charm;
  const lvl = asker.actor?.sheet.skills.charisma.level ?? 1;
  const st = asker.player && npc.npc ? standingOf(homeBook(ctx.state, ctx.content, npc), asker.player.name) : 0;
  // A bad name sticks only to someone they know for its owner.
  const name = st < 0 && !knownTo(ctx, npc, asker) ? 0 : st * C.name;
  return feelingOf(ctx.state.factions, npc, asker) + name + (lvl - 1) * C.perLevel + fellowWarmth(ctx, npc, asker) + (asker.player ? lookFeel(ctx.content, npc, asker) : 0) - reserveOf(ctx, npc);
}

/** Too cool towards the asker to speak of themselves. */
export function isCold(ctx: SimContext, r: number): boolean {
  return r < ctx.content.talk.charm.cold;
}

/** The word for how someone takes you ('guarded', 'friendly'...). */
export function moodWord(ctx: SimContext, r: number): string {
  const rows = ctx.content.talk.moods;
  return (rows.find(([m]) => r < m) ?? rows[rows.length - 1])?.[1] ?? '';
}

/** Their answer to a topic; `roll` (0..1) picks among lines, so a person's own dice can answer another person. */
export function reply(ctx: SimContext, npc: Entity, asker: Entity, opt: DialogueOption, roll: number): Said {
  const { state, content } = ctx;
  const T = content.talk;
  const r = regard(ctx, npc, asker);
  const cold = isCold(ctx, r);
  const warm = r > T.charm.warm;
  const pick = (l: readonly string[], k = 0): string => l[Math.floor(((roll + k * 0.618) % 1) * l.length)] ?? '';
  const toned = (t: string): string => (cold ? pick(T.tone.cold, 1) : warm && asker.player ? pick(T.tone.warm, 1) : '') + t;
  const grow = (xp: number): void => {
    if (asker.actor) asker.actor.sheet.skills.charisma.xp += xp;
  };
  const personal = cold && opt.action !== 'rumour' && opt.action !== 'place' && opt.action !== 'person';
  if (personal) return { text: pick(T.tone.no), kinds: ['no'] };
  switch (opt.action) {
    case 'self': {
      const role = npc.npc?.role ?? thingDef(content, npc.def).name;
      const about = content.roles[role]?.about ?? fillText(T.self, { role });
      const keen = traitsOf(ctx, npc).find((t) => T.likes[t]);
      const need = warm ? pressing(npc.actor?.sheet.needs, content.barkRules.pressing)[0]?.[0] : undefined;
      return { text: [about, familyWords(ctx, npc), keen ? pick(T.likes[keen] ?? [], 2) : '', need ? pick(T.needs[need] ?? [], 3) : ''].filter(Boolean).join(' ') };
    }
    case 'need': {
      const need = pressing(npc.actor?.sheet.needs, content.barkRules.pressing)[0]?.[0];
      grow(1);
      return { text: toned(pick(need ? (T.needs[need] ?? T.content) : T.content)), kinds: [need ?? 'content'] };
    }
    case 'me':
    case 'opinion': {
      const who = opt.action === 'me' ? asker : state.entities.get(Number(opt.arg));
      if (!who) return { text: pick(T.noNews), kinds: ['none'] };
      const f = feelingOf(state.factions, npc, who);
      const L = opt.action === 'me' ? T.ofYou : T.opinion;
      const kind = f > 0.3 ? 'good' : f < -0.1 ? 'bad' : 'fair';
      let text = fillText(pick(L[kind]), { name: nameOf(content, who) });
      const known = [...(npc.ai?.news ?? [])].reverse().find((n) => n.doer === who.id);
      if (known && (opt.action === 'opinion' || !cold)) text += ` ${opt.action === 'me' ? pick(T.ofYou.known, 2) : ''} ${tell(ctx, npc, asker, known, roll)}`;
      grow(1);
      return { text: text.replace(/\s+/g, ' ').trim(), kinds: known ? ['known'] : [kind] };
    }
    case 'rumour':
      return rumour(ctx, npc, asker, roll, toned);
    case 'place':
    case 'person':
      grow(1);
      return { text: toned(answer(ctx, npc, opt, r)) };
    default:
      return { text: '' };
  }
}

/** Whether what happened to a place was to its good or not, by what it did to its record. */
function eventMood(d: PlaceEventDef | undefined): string {
  const by = Math.sign(d?.safety ?? 0) || Math.sign(d?.standing ?? 0) || Math.sign(d?.coin ?? 0);
  return by > 0 ? 'good' : by < 0 ? 'bad' : 'news';
}

/** A deed told aloud: the speaker's own words for it (bark moment `tell.<deed>`, `>me` when it was done to them), else the plain gossip line. */
function tell(ctx: SimContext, npc: Entity, asker: Entity, n: News, roll: number): string {
  const doer = ctx.state.entities.get(n.doer);
  const g = ctx.content.talk.gossip;
  const when = g.when[Math.min(2, Math.max(0, ctx.state.weather.day - n.day))] ?? '';
  const words = { doer: n.doerName, whom: n.whomName, place: n.place, when };
  return (n.whom === npc.id ? lineFor(ctx, npc, `tell.${n.did}>me`, doer ?? asker, words) : null) ?? lineFor(ctx, npc, `tell.${n.did}`, doer ?? asker, words) ?? gossip(ctx, n, roll, npc);
}

/** What someone says of the nearest far country they are not in now (the old ones know of them all), if the asker has neither seen nor heard of it. */
function farTalk(ctx: SimContext, npc: Entity, asker: Entity, told: readonly string[], roll: number, wide: boolean): { id: string; text: string; note: string } | undefined {
  const { state, content } = ctx;
  if (content.realms[state.realm]?.ground !== 'surface') return undefined;
  const here = landOf(ctx, npc);
  const far = countriesRound(state.seed, npc.pos.x, npc.pos.y, 1)
    .map((k) => ({ ...k, d: Math.hypot(k.x - npc.pos.x, k.y - npc.pos.y) }))
    .sort((a, b) => a.d - b.d)
    .filter((k, i, l) => k.id !== here && l.findIndex((o) => o.id === k.id) === i)
    .slice(0, wide ? undefined : 1)
    .find((k) => !told.includes(`c:${k.id}`) && !asker.player?.lands?.includes(k.id));
  const def = far && content.countries[far.id];
  if (!far || !def) return undefined;
  const dir = direction(npc.pos, far);
  const dist = distanceWords(ctx, far.d);
  const tell = def.tell[Math.floor(((roll * 29) % 1) * def.tell.length)] ?? '';
  const line = content.talk.lands[Math.floor(((roll * 31) % 1) * content.talk.lands.length)] ?? '';
  return { id: far.id, text: sentences(fillText(line, { tell, dir, dist })), note: `${def.name.charAt(0).toUpperCase()}${def.name.slice(1)} lies ${dir}, ${dist}. ${tell}` };
}

/** News the asker lacks (another person keeps it; a traveller writes it down), else, for a traveller, a place they have not found. */
function rumour(ctx: SimContext, npc: Entity, asker: Entity, roll: number, toned: (t: string) => string): Said {
  const { state, content } = ctx;
  const T = content.talk;
  const who = npc.npc?.name ?? nameOf(content, npc);
  const K = knowsOf(content, npc);
  // A person remembers what they told the party, and tells it once (no second journal line, no practice for it).
  const told = asker.player ? (npc.npc?.told ?? []) : [];
  const tell1 = (key: string): void => {
    if (!asker.player || !npc.npc) return;
    (npc.npc.told ??= []).push(key);
    if (npc.npc.told.length > 16 * K.keep) npc.npc.told.shift();
  };
  const newsKey = (x: News): string => `n:${x.did}:${x.doer}:${x.whom}`;
  const fresh = [...(npc.ai?.news ?? [])].reverse().filter((n) => n.doer !== asker.id && n.whom !== asker.id && !told.includes(newsKey(n)) && !asker.ai?.news?.some((x) => x.did === n.did && x.doer === n.doer && x.whom === n.whom));
  const n = fresh[Math.floor(roll * Math.min(3 * K.keep, fresh.length))];
  const unknown = asker.player ? state.locations.filter((l) => !l.discovered).sort((a, b) => Math.hypot(a.pos.x - npc.pos.x, a.pos.y - npc.pos.y) - Math.hypot(b.pos.x - npc.pos.x, b.pos.y - npc.pos.y)) : [];
  // The nearest few, and the wonder on the skyline: everyone for miles has something to say of that.
  const skyline = unknown.slice(K.places).find((q) => content.sites[q.kind]?.rare);
  const near = [...unknown.slice(0, K.places), ...(skyline ? [skyline] : [])].filter((q) => !told.includes(`p:${q.id}`));
  const l = near[Math.floor(((roll * 7) % 1) * near.length)];
  const xp = (k: number): void => {
    if (asker.actor) asker.actor.sheet.skills.charisma.xp += k;
  };
  if (n && (!l || roll < 0.5)) {
    const text = tell(ctx, npc, asker, n, roll);
    if (asker.player) state.journal.push({ tick: state.tick, day: state.weather.day, text: `Heard from ${who}: ${text}` });
    else hear(ctx, asker, { ...n, from: who });
    tell1(newsKey(n));
    xp(2);
    return { text, news: n };
  }
  // Talk of a far country: what it is known for and which way it lies, once to each traveller.
  const c = (asker.player && !l) || (roll * 17) % 1 < T.together.far ? farTalk(ctx, npc, asker, told, roll, K.keep > 1) : undefined;
  if (c) {
    if (asker.player) state.journal.push({ tick: state.tick, day: state.weather.day, text: `Rumour from ${who}: ${c.note}` });
    tell1(`c:${c.id}`);
    xp(3);
    return { text: toned(c.text), kinds: ['far'] };
  }
  // What happened here lately, when there is no fresh deed to tell (or half the time, if there is no far place to tell of either).
  const home0 = n ? null : placeNews(ctx, npc, (roll * 5) % 1, asker, told);
  const home = home0 && !told.includes(`h:${home0.text}`) ? home0.text : null;
  if (home && (!l || roll < 0.6)) {
    if (asker.player) state.journal.push({ tick: state.tick, day: state.weather.day, text: `Heard from ${who}: ${home}` });
    if (asker.player && home0) tookIn(ctx, npc, asker, home0);
    tell1(`h:${home}`);
    xp(2);
    return { text: toned(home), kinds: home0 ? [home0.of.what, eventMood(content.places[home0.of.what])] : [] };
  }
  // Talk of the travelling groups about (who flies or goes where), as often as of a place, when there is no fresh news.
  const r2 = (roll * 13) % 1;
  const sky0 = n ? null : groupRumour(ctx, npc, r2);
  const sky = sky0 && !told.includes(`s:${sky0.text}`) ? sky0.text : null;
  if (sky && (!l || (roll * 3) % 1 < 0.5)) {
    if (asker.player) state.journal.push({ tick: state.tick, day: state.weather.day, text: `Rumour from ${who}: ${sky}` });
    if (asker.player) learn(ctx, asker, sky0?.who, sky);
    tell1(`s:${sky}`);
    xp(2);
    return { text: toned(sky), kinds: sky0 ? [sky0.mood] : [] };
  }
  if (!l) return { text: toned(asker.player ? (told.length ? `I have told you all I know. ${K.keep > 1 ? 'Ask me again when something has happened.' : 'Ask the old folk, they forget nothing.'}` : 'Nothing new. You seem to know these parts better than me.') : T.noNews[Math.floor(roll * T.noNews.length)] ?? ''), kinds: ['none'] };
  const d = Math.hypot(l.pos.x - npc.pos.x, l.pos.y - npc.pos.y);
  const what = fillText(content.sites[l.kind]?.rumour ?? 'a place called {name}', { name: l.name, base: siteBaseName(content, l.kind, l.name) });
  const dist = distanceWords(ctx, d);
  state.journal.push({ tick: state.tick, day: state.weather.day, text: `Rumour from ${who}: ${what} lies ${direction(npc.pos, l.pos)}.` });
  tell1(`p:${l.id}`);
  xp(3);
  return { text: toned(`They say there's ${what} to the ${direction(npc.pos, l.pos)}. ${dist.charAt(0).toUpperCase()}${dist.slice(1)}.`) };
}
