// How a person stands with a traveller, worked out in one place from their feeling, what they know, their town, their score and their bond: what everything else asks before it acts
import type { AskId, BarId, Cause, CauseId, Entity, News, RivalNote, Score, SimContext, StanceDef, StanceId } from '../types';
import { standingOf } from '../types';
import { feelingOf, fillText, isYoung, lookFeel, thingDef } from '../content';
import { fellowWarmth, guildOfRole } from './guilds';
import { homeBook } from './homes';
import { bondOf, related } from './kin';
import { knownTo } from './looks';
import { heatOf } from './scoreMarks';
import { dice } from './social/barks';

/** The traveller this person walks with, if they are about. */
export const leaderOf = (ctx: SimContext, e: Entity): Entity | undefined => (e.bond ? ctx.state.entities.get(ctx.state.players[e.bond.to] ?? -1) : undefined);

export const isHandOf = (ctx: SimContext, e: Entity, pl: Entity): boolean => !!e.bond && ctx.state.players[e.bond.to] === pl.id;

/** Their feeling for a traveller. Whoever walks with one of them still judges the others by the side they came from. */
export function feels(ctx: SimContext, e: Entity, pl: Entity): number {
  const own = e.ai?.feels?.[pl.id];
  if (own !== undefined || !e.bond || !pl.player) return own ?? feelingOf(ctx.state.factions, e, pl);
  return ctx.state.factions[e.bond.from]?.[pl.faction] ?? 0;
}

/** Each person's own reserve, fixed from their id within their kind's `mind.reserve`. */
export function reserveOf(ctx: SimContext, e: Entity): number {
  const [lo, hi] = thingDef(ctx.content, e.def).mind?.reserve ?? ctx.content.talk.charm.reserve;
  return lo + (hi - lo) * dice(0, e.id, 77);
}

/** How kindly `npc` takes `asker`: their feeling for them, how they look and the party's name in their town, lifted by the asker's charisma, less their own reserve. */
export function regard(ctx: SimContext, npc: Entity, asker: Entity): number {
  const C = ctx.content.talk.charm;
  const lvl = asker.actor?.sheet.skills.charisma.level ?? 1;
  const st = asker.player && npc.npc ? standingOf(homeBook(ctx.state, ctx.content, npc), asker.player.name) : 0;
  // A bad name sticks only to someone they know for its owner.
  const name = st < 0 && !knownTo(ctx, npc, asker) ? 0 : st * C.name;
  return feels(ctx, npc, asker) + name + (lvl - 1) * C.perLevel + fellowWarmth(ctx, npc, asker) + (asker.player ? lookFeel(ctx.content, npc, asker) : 0) - reserveOf(ctx, npc);
}

/** How much this person minds what happens to someone (-1..1): their own feeling for them, else their side's (someone who walks with a traveller keeps both). */
export function cares(ctx: SimContext, e: Entity, whom: number, side: string): number {
  if (whom === e.id) return 1;
  const own = e.ai?.feels?.[whom];
  if (own !== undefined) return own;
  const from = e.bond?.from ?? e.faction;
  if (side === from || side === e.faction) return 1;
  return ctx.state.factions[from]?.[side] ?? 0;
}

/** What a deed weighs with this person: how bad it is, by how much they mind who it was done to, and less when the other struck first. */
export function weigh(ctx: SimContext, e: Entity, n: News): number {
  return (ctx.content.barkRules.news.deeds[n.did] ?? 0) * cares(ctx, e, n.whom, n.whomSide) * (n.fair ? ctx.content.stances.hands.answered : 1);
}

const faded = (ctx: SimContext, n: News): number => Math.max(0, 1 - Math.max(0, ctx.state.weather.day - n.day) / ctx.content.stances.fades);

/** All they know of a traveller's deeds against people they care for, the old ones fading. */
function held(ctx: SimContext, e: Entity, pl: Entity): number {
  let sum = 0;
  for (const n of e.ai?.news ?? []) if (n.doer === pl.id) sum += Math.max(0, weigh(ctx, e, n)) * faded(ctx, n);
  return sum;
}

/** What they still want settled with this traveller. */
export function openScore(ctx: SimContext, e: Entity, pl: Entity): Score | undefined {
  const s = e.scores?.find((x) => x.with === pl.player?.name);
  return s && heatOf(ctx, e, s) >= ctx.content.scores.cold ? s : undefined;
}

/** Their whole town wants nothing to do with this traveller, and they know them for who they are. */
export function townShuns(ctx: SimContext, e: Entity, pl: Entity): boolean {
  return !!e.npc && !!pl.player && standingOf(homeBook(ctx.state, ctx.content, e), pl.player.name) <= ctx.content.rules.law.shun && knownTo(ctx, e, pl);
}

const LADDER: readonly StanceId[] = ['cold', 'wary', 'civil', 'friendly', 'warm'];

const rung = (ctx: SimContext, r: number): StanceId => LADDER.find((id) => r < (ctx.content.stances.rows[id].upTo ?? 0)) ?? 'warm';

/** The one answer to how this person stands with a traveller. */
export function stanceOf(ctx: SimContext, e: Entity, pl: Entity): StanceId {
  const S = ctx.content.stances;
  if (e.bond && isHandOf(ctx, e, pl)) return e.bond.stage;
  if (openScore(ctx, e, pl)) return 'rival';
  const f = feels(ctx, e, pl);
  const deeds = f < S.forgive ? held(ctx, e, pl) : 0;
  if (f < S.shuns || deeds >= S.dread || townShuns(ctx, e, pl)) return 'shuns';
  if (f < S.cold || deeds >= S.grave) return 'cold';
  return rung(ctx, regard(ctx, e, pl));
}

/** What that stance means: the word for it, how far they would put themselves out, whether they talk, follow and fight. */
export function standing(ctx: SimContext, e: Entity, asker: Entity): StanceDef {
  return ctx.content.stances.rows[asker.player ? stanceOf(ctx, e, asker) : rung(ctx, regard(ctx, e, asker))];
}

/** The kind of grievance a deed makes. */
export function causeOf(ctx: SimContext, e: Entity, n: News): Cause {
  const own = n.whom === e.id;
  const rows = Object.entries(ctx.content.stances.causes).filter(([, d]) => d.did?.includes(n.did));
  const id = (rows.find(([, d]) => !!d.own === own) ?? rows[0])?.[0] as CauseId | undefined;
  return { id: id ?? 'plain', whom: n.whomName, place: n.place };
}

/** Why they hold back from this traveller: what is between the two of them, else the worst they know, else what the town says. */
export function whyOf(ctx: SimContext, e: Entity, pl: Entity): Cause {
  const s = openScore(ctx, e, pl);
  if (s) return { id: s.marks.at(-1)?.what === ctx.content.scores.unpaid ? 'unpaid' : 'score' };
  let worst: News | undefined;
  let most = 0;
  for (const n of e.ai?.news ?? []) {
    const w = n.doer === pl.id ? weigh(ctx, e, n) * faded(ctx, n) : 0;
    if (w > most) [worst, most] = [n, w];
  }
  const town = townShuns(ctx, e, pl);
  return worst && (!town || most >= ctx.content.stances.grave / 2) ? causeOf(ctx, e, worst) : { id: town ? 'town' : 'plain' };
}

/** A line about a grievance, in its particulars. */
export function wordsFor(line: string, pl: Entity | undefined, c: Cause | undefined, more: Record<string, string | number> = {}): string {
  return fillText(line, { who: pl?.player?.name ?? 'you', whom: c?.whom ?? 'them', place: c?.place ?? 'here', ...more });
}

const pick = (ctx: SimContext, e: Entity, l: readonly string[]): string => l[Math.floor(dice(ctx.state.tick, e.id, 91) * l.length)] ?? '';

/** What someone who will not talk says instead. */
export function shunning(ctx: SimContext, e: Entity, pl: Entity): string {
  const c = whyOf(ctx, e, pl);
  return wordsFor(pick(ctx, e, ctx.content.stances.causes[c.id].shun), pl, c);
}

/** Someone they would have to leave: a child of theirs at home with nobody else to mind it. */
function nursing(ctx: SimContext, e: Entity): boolean {
  const seat = e.npc?.seat;
  const b = homeBook(ctx.state, ctx.content, e);
  const mine = seat === undefined ? undefined : b?.kin?.[seat];
  if (seat === undefined || !b?.kin || mine?.fond?.wed) return false;
  return Object.values(b.kin).some((k) => k.of?.includes(seat) && k.born !== undefined);
}

/** The person a page of the traveller's is about, wherever they are now. */
export function rivalNamed(ctx: SimContext, id: number): Entity | undefined {
  const { state } = ctx;
  const here = state.entities.get(id);
  if (here) return here.dead ? undefined : here;
  for (const l of state.asleep.values()) for (const e of l) if (e.id === id) return e;
  return state.groups?.list.find((g) => g.person?.id === id)?.person;
}

const pagesOf = (pl: Entity): [number, RivalNote][] => Object.entries(pl.player?.rivals ?? {}).filter(([, r]) => !r.over).map(([id, r]) => [Number(id), r]);

/** Those with something to settle with this traveller whom this person is close to, and how close (0..1). */
export function tiesTo(ctx: SimContext, e: Entity, pl: Entity): { rival: Entity; score: Score; near: number; kin: boolean }[] {
  const T = ctx.content.stances.word.ties;
  const out: { rival: Entity; score: Score; near: number; kin: boolean }[] = [];
  for (const [id] of pagesOf(pl)) {
    const rival = id === e.id ? undefined : rivalNamed(ctx, id);
    const score = rival && openScore(ctx, rival, pl);
    if (!rival || !score) continue;
    const home = !!e.npc && !!rival.npc && e.npc.locationId === rival.npc.locationId && !e.npc.realm && !rival.npc.realm;
    const [a, z] = [e.npc?.seat, rival.npc?.seat];
    const b = home ? homeBook(ctx.state, ctx.content, e) : undefined;
    const kin = !!b && a !== undefined && z !== undefined && (related(b, a, z) || !!bondOf(b, a, z)?.wed);
    const guild = guildOfRole(ctx, e.npc?.role);
    const near = kin ? T.kin : home ? T.home : guild && guild === guildOfRole(ctx, rival.npc?.role) ? T.guild : (e.bond?.from ?? e.faction) === rival.faction && !e.npc === !rival.npc ? T.side : 0;
    if (near > 0) out.push({ rival, score, near, kin });
  }
  return out;
}

const BARS: Readonly<Record<BarId, (ctx: SimContext, e: Entity, pl: Entity) => boolean>> = {
  watch: (ctx, e, pl) => ctx.content.rules.law.watch.includes(e.npc?.role ?? '') && standingOf(homeBook(ctx.state, ctx.content, e), pl.player?.name) < ctx.content.talk.town.good,
  old: (ctx, e) => !!ctx.content.roles[e.npc?.role ?? '']?.old || isYoung(e),
  nursing,
  feud: (ctx, e, pl) => tiesTo(ctx, e, pl).some((t) => t.kin),
};

/** Something asked of them: null when they will, else why not, in their words, and what would change their mind. */
export function asked(ctx: SimContext, e: Entity, pl: Entity, ask: AskId): string | null {
  const S = ctx.content.stances;
  const row = S.asks[ask];
  if (standing(ctx, e, pl).trust < row.trust) {
    const c = whyOf(ctx, e, pl);
    const d = S.causes[c.id];
    return `${wordsFor(pick(ctx, e, d.refuse), pl, c)} ${d.mend}`;
  }
  const bar = row.bars?.find((b) => BARS[b](ctx, e, pl));
  return bar ? pick(ctx, e, S.bars[bar]) : null;
}
