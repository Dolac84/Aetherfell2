// Old scores: notes what passes between a person and a traveller, names them, says it aloud, and keeps what the traveller learns of them
import type { Entity, Moment, Score, ScoreMark, SimContext, SimState, Vec2 } from '../types';
import { bagOf } from '../types';
import { fillText, isCreature, isFollower, itemDef, lookWords, thingDef } from '../content';
import { makeRng } from './rng';

/** The nearest named place to a spot, in words ("the wilds" when none is near). */
export function placeBy(ctx: SimContext, at: Vec2): string {
  const N = ctx.content.barkRules.news;
  let place = N.wilds;
  let best = N.placeReach * N.placeReach;
  for (const l of ctx.state.locations) {
    const d = (l.pos.x - at.x) ** 2 + (l.pos.y - at.y) ** 2;
    if (d < best) [best, place] = [d, l.name];
  }
  return place;
}

/** The traveller of this name, if they are about. */
export function travellerNamed(state: SimState, name: string): Entity | undefined {
  for (const id of Object.values(state.players)) {
    const e = state.entities.get(id);
    if (e?.player?.name === name) return e;
  }
  return undefined;
}

/** Who can hold a score: anyone who speaks and goes their own way, wanderer or townsperson (not a traveller, not a hired hand). */
export function holds(ctx: SimContext, e: Entity): boolean {
  const def = thingDef(ctx.content, e.def);
  return !e.player && !def.cherished && isCreature(e) && !!def.speech?.barks && (def.despawn !== undefined || e.npc?.seat !== undefined) && !isFollower(ctx.content, e);
}

/** All that lies between them since it was last settled, for (below 0) or against the traveller. */
export function sumOf(ctx: SimContext, s: Score): number {
  return s.marks.slice(s.from ?? 0).reduce((n, m) => n + (m.heat ?? ctx.content.scores.marks[m.what]?.heat ?? 0), 0);
}

/** How steady they are for one of their kind: 1 at most, 0 like most, below 0 someone who panics easily. */
export function nerveOf(ctx: SimContext, e: Entity): number {
  const usual = thingDef(ctx.content, e.def).mind?.likes.panic ?? 0;
  const own = e.ai?.likes?.panic ?? usual;
  return usual > 0 ? Math.max(-1, 1 - own / usual) : 0;
}

/** How much this person wants it settled with one traveller (0 none, 1 above all else). */
export function heatOf(ctx: SimContext, e: Entity, s: Score): number {
  if (s.settled) return 0;
  const R = ctx.content.scores;
  return Math.max(0, Math.min(1, sumOf(ctx, s))) * (nerveOf(ctx, e) < 1 - R.steady ? R.timid : 1);
}

/** The words of a mark, for its lines. */
function wordsOf(ctx: SimContext, e: Entity, s: Score, m: ScoreMark): Record<string, string> {
  return {
    who: s.with, name: e.called ?? '', place: m.place, by: m.by ?? 'Someone',
    part: ctx.content.scores.parts[m.part ?? '']?.word ?? 'hand',
    item: (m.item && itemDef(ctx.content, m.item)?.name.toLowerCase()) || 'gear',
  };
}

export const noteOf = (ctx: SimContext, e: Entity, s: Score, m: ScoreMark, key: 'note' | 'writes'): string => fillText(ctx.content.scores.marks[m.what]?.[key] ?? '', wordsOf(ctx, e, s, m));

/** How folk who saw them would put it: a limb short, what they are and have on, whose thing they carry. */
export function lookOf(ctx: SimContext, e: Entity): string {
  let carrying = '';
  for (const s of e.scores ?? []) {
    for (const m of s.marks) {
      if (m.item && (e.actor?.weapon === m.item || bagOf(e).some((x) => x.id === m.item))) carrying = ` with the ${itemDef(ctx.content, m.item)?.name.toLowerCase() ?? 'gear'} of ${s.with}`;
    }
  }
  return lookWords(ctx.content, e) + carrying;
}

/** Their own name, given the first time a traveller has reason to know it; a lost limb is added to it. */
function callThem(ctx: SimContext, e: Entity): void {
  const { state, content } = ctx;
  const R = content.scores;
  if (!e.called && e.npc) e.called = e.npc.name;
  if (!e.called) {
    const style = content.nameStyles[R.names];
    const r = makeRng({ rng: (state.seed ^ Math.imul(e.id + 1, 0x9e3779b1)) | 0 });
    const one = (l: readonly string[]): string => l[r.int(l.length)] ?? '';
    e.called = (style?.patterns[0] ?? '').replace(/\{(\w+)\}/g, (_m, k: string) => one(style?.parts[k] ?? []));
  }
  const lost = Object.keys(e.severed ?? {}).map((k) => R.parts[k]?.called).find((w) => w !== undefined);
  if (lost && !e.called.includes(' ')) e.called = `${e.called} ${lost}`;
}

/** One of a mark's lines, in their words. */
export function lineOf(ctx: SimContext, e: Entity, s: Score, m: ScoreMark, key: 'vows' | 'meets'): string {
  const lines = ctx.content.scores.marks[m.what]?.[key] ?? [];
  return fillText(lines[(e.id + m.tick) % Math.max(1, lines.length)] ?? '', wordsOf(ctx, e, s, m));
}

/** Says one of these lines aloud at once (whatever else they were muttering). */
export function sayOf(ctx: SimContext, e: Entity, s: Score, m: ScoreMark, key: 'vows' | 'meets'): void {
  const text = lineOf(ctx, e, s, m, key);
  if (!text) return;
  if (e.ai?.bark) e.ai.bark.at = ctx.state.tick;
  ctx.emit({ type: 'say', speaker: e.id, text });
}

/** Something passed between `e` and a traveller: remembered by `e` alone (once a fight), said aloud (unless `quiet`), and written in the traveller's own notes if they know of them. Whether it was news. */
export function markScore(ctx: SimContext, e: Entity, by: Entity, what: string, extra: Pick<ScoreMark, 'part' | 'item' | 'harm' | 'by'> = {}, quiet = false): boolean {
  const { state, content } = ctx;
  const name = by.player?.name;
  if (name === undefined || !holds(ctx, e) || !content.scores.marks[what]) return false;
  const list = (e.scores ??= []);
  let s = list.find((x) => x.with === name);
  // Wounds given in a fight they agreed to are no new grievance.
  if (s?.duel && (content.scores.marks[what]?.heat ?? 0) > 0) return false;
  if (s?.marks.some((m) => m.what === what && m.part === extra.part && state.tick - m.tick < content.scores.again)) return false;
  if (!s) list.push((s = { with: name, marks: [] }));
  callThem(ctx, e);
  const m: ScoreMark = { what, tick: state.tick, day: state.weather.day, place: placeBy(ctx, e.pos), ...extra };
  s.marks.push(m);
  s.met = state.tick;
  const heat = content.scores.marks[what]?.heat ?? 0;
  // A wrong after it was settled starts a new count: what settled it is spent.
  if (heat > 0 && s.settled) s.from = s.marks.length - 1;
  if (heat > 0) for (const k of ['settled', 'stand', 'duel'] as const) delete s[k];
  // Whatever they tried this time, they try something else next.
  if (heat > 0 && s.way) {
    s.tried = s.way;
    delete s.way;
  }
  if (heat > 0 && e.ai) (e.ai.feels ??= {})[by.id] = -1;
  if (heat < 0 && e.ai && heatOf(ctx, e, s) <= 0) (e.ai.feels ??= {})[by.id] = content.scores.parley.peace;
  if (!quiet) sayOf(ctx, e, s, m, 'vows');
  const g = state.groups?.list.find((x) => x.id === e.ai?.band && x.person === undefined && content.groups[x.kind]?.lone);
  if (g) Object.assign(g.needs, { grudge: heatOf(ctx, e, s), ready: 1 });
  if (by.player?.rivals?.[e.id]) know(ctx, by, e);
  return true;
}

/** The traveller's own page on someone, brought up to date with what the two of them went through. */
export function know(ctx: SimContext, by: Entity, e: Entity): void {
  const p = by.player;
  const s = e.scores?.find((x) => x.with === p?.name);
  if (!p || !s) return;
  const n = ((p.rivals ??= {})[e.id] ??= { name: '', look: '', marks: [], word: [] });
  n.name = e.called ?? '';
  n.look = lookOf(ctx, e);
  delete n.over;
  n.marks = s.marks.map((m) => noteOf(ctx, e, s, m, 'note'));
  const home = e.npc?.realm ? undefined : ctx.state.locations[e.npc?.locationId ?? -1];
  if (home && e.npc?.seat !== undefined) learn(ctx, by, e.id, fillText(ctx.content.stances.word.knows, { place: home.name }));
}

/** A trace of someone the traveller has a score with (what folk said, a paper read, a meeting): kept on their page. */
export function learn(ctx: SimContext, by: Entity, who: number | undefined, text: string, look?: string): void {
  const n = who === undefined ? undefined : by.player?.rivals?.[who];
  if (!n || n.word.some((w) => w.text === text)) return;
  n.word.push({ day: ctx.state.weather.day, text });
  if (n.word.length > ctx.content.scores.keep) n.word.shift();
  if (look) n.look = look;
}

/** One line for the shared journal, shown as it is written. */
export function journal(ctx: SimContext, text: string, moment?: Moment): void {
  ctx.state.journal.push({ tick: ctx.state.tick, day: ctx.state.weather.day, text });
  ctx.emit({ type: 'journal', text, moment });
}
