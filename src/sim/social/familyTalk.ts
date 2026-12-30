// Families in talk: what kind of close two people are (it colours their lines), what a good talk does for two single ones, and what someone says of their own
import type { Entity, SimContext } from '../../types';
import { fillText, isYoung } from '../../content';
import { BORN, bondOf, givenName, kinOf, related, seatName } from '../kin';
import { homeBook, homeOf } from '../homes';
import { court } from '../families';
import { dice } from './barks';
import { embrace } from '../acting';

/** Two single grown people who talked: a spark may take, and one that has grows (or cools, if it went sour). */
export function talkedWell(ctx: SimContext, e: Entity, o: Entity, well: boolean): void {
  const { state, content } = ctx;
  const [a, z] = [e.npc?.seat, o.npc?.seat];
  if (a === undefined || z === undefined || e.npc?.realm !== o.npc?.realm || e.npc?.locationId !== o.npc?.locationId || isYoung(e) || isYoung(o) || e.site === undefined || o.site === undefined) return;
  const b = homeBook(state, content, e);
  if (!b) return;
  // A couple who part on good terms hold each other a moment.
  if (well && bondOf(b, a, z)?.wed) embrace(ctx, e, o, 3);
  if (related(b, a, z)) return;
  const F = content.rules.family;
  const [mine, theirs] = [b.kin?.[a]?.fond, b.kin?.[z]?.fond];
  if (mine && theirs && mine.seat === z && theirs.seat === a) {
    if (!mine.wed) court(ctx, b, e, o, well ? F.talk : -F.sour);
  } else if (!mine && !theirs && well && dice(state.tick, e.id, 71) < F.take) court(ctx, b, e, o, F.spark);
}

type FactKind = 'wed' | 'court' | 'sweet' | 'due' | 'children' | 'raised' | 'of' | 'orphan';
interface Fact {
  kind: FactKind;
  /** The people it is about. */
  seats: readonly number[];
}

/** What there is to tell of their family: the other half, a birth on the way, the little ones and the grown, their parents. */
function familyFacts(ctx: SimContext, e: Entity): Fact[] {
  const { state, content } = ctx;
  const seat = e.npc?.seat;
  const k = kinOf(state, content, e);
  const b = homeBook(state, content, e);
  if (!k || seat === undefined || !b) return [];
  const out: Fact[] = [];
  if (k.fond) out.push({ kind: k.fond.wed ? 'wed' : k.fond.n >= content.rules.family.court ? 'court' : 'sweet', seats: [k.fond.seat] });
  if (k.due !== undefined || (k.fond && b.kin?.[k.fond.seat]?.due !== undefined)) out.push({ kind: 'due', seats: k.fond ? [k.fond.seat] : [] });
  const mine = Object.entries(b.kin ?? {}).filter(([, c]) => c.of?.includes(seat));
  const small = mine.filter(([, c]) => c.born !== undefined).map(([s]) => Number(s));
  const big = mine.filter(([, c]) => c.born === undefined).map(([s]) => Number(s));
  if (small.length) out.push({ kind: 'children', seats: small });
  if (big.length) out.push({ kind: 'raised', seats: big });
  if (k.of) {
    const left = [...new Set(k.of)].filter((s) => (s < BORN ? !b.empty.includes(s) : !!b.kin?.[s]));
    out.push(left.length ? { kind: 'of', seats: left } : { kind: 'orphan', seats: [] });
  }
  return out;
}

/** Their seats' names as a list ('Tom, Ann and Will'), or '' where they have no home here. */
function namesOf(ctx: SimContext, e: Entity, seats: readonly number[], full = false): string {
  const loc = homeOf(ctx.state, ctx.content, e);
  const b = homeBook(ctx.state, ctx.content, e);
  if (!loc || !b) return '';
  const n = seats.map((s) => seatName(ctx.content, loc, b, s)).map((s) => (full ? s : givenName(s)));
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : (n[0] ?? '');
}

/** Their family, in their own words, to a stranger: all of it. */
export function familyWords(ctx: SimContext, e: Entity): string {
  const T = ctx.content.talk.family;
  const was = kinOf(ctx.state, ctx.content, e)?.was;
  const out = was ? [fillText(T.was, { role: was })] : [];
  for (const f of familyFacts(ctx, e)) {
    const line = f.kind === 'children' && f.seats.length === 1 ? T.child : T[f.kind];
    out.push(fillText(line, { who: namesOf(ctx, e, f.seats, f.kind !== 'wed'), list: namesOf(ctx, e, f.seats) }));
  }
  return out.join(' ');
}

/** One thing of their family to tell a neighbour (never of the neighbour themself), or undefined when there is none, or they are close kin and know it all. */
export function homeNews(ctx: SimContext, e: Entity, asker: Entity, roll: number): { text: string; kind: string } | undefined {
  if (nearness(ctx, e, asker)) return undefined;
  const T = ctx.content.talk.family.chat;
  const here = asker.npc?.locationId === e.npc?.locationId ? asker.npc?.seat : undefined;
  const facts = familyFacts(ctx, e).filter((f) => T[f.kind]?.length && (f.kind !== 'due' || f.seats.length) && !f.seats.some((s) => s === here));
  // A birth on the way is what anyone would tell first.
  const f = facts.find((x) => x.kind === 'due') ?? facts[Math.floor(roll * facts.length)];
  if (!f) return undefined;
  const lines = T[f.kind] ?? [];
  const names = namesOf(ctx, e, f.seats);
  return { text: fillText(lines[Math.floor(((roll * 7) % 1) * lines.length)] ?? '', { who: names, list: names }), kind: f.kind };
}

/** How `who` stands to `e`, for the lines kept for it: `.wed`, `.love`, `.sweet`, `.parent`, `.child`. */
export function nearness(ctx: SimContext, e: Entity, who: Entity): string | undefined {
  const [a, z] = [e.npc?.seat, who.npc?.seat];
  if (a === undefined || z === undefined || e.npc?.locationId !== who.npc?.locationId || e.npc?.realm !== who.npc?.realm) return undefined;
  const b = homeBook(ctx.state, ctx.content, e);
  const f = bondOf(b, a, z);
  if (f) return f.wed ? 'wed' : f.n >= ctx.content.rules.family.court ? 'love' : 'sweet';
  if (b?.kin?.[a]?.of?.includes(z)) return 'parent';
  return b?.kin?.[z]?.of?.includes(a) ? 'child' : undefined;
}
