// Words carried to someone with a score to settle by those close to them: asked of townsfolk they are tied to, or spoken by one who walks with you when you meet
import type { DialogueOption, Entity, Score, SimContext } from '../../types';
import { fillText, isCreature } from '../../content';
import { journal, sumOf } from '../scoreMarks';
import { asked, isHandOf, rivalNamed, tiesTo } from '../stances';
import { handName } from './bonds';
import { makeGood } from './parley';

/** They have been spoken for already, and nothing was done to them since. */
function spokenFor(ctx: SimContext, s: Score): boolean {
  const M = ctx.content.scores.marks;
  const at = s.marks.map((m) => m.what).lastIndexOf(ctx.content.stances.word.mark);
  return at >= 0 && !s.marks.slice(at + 1).some((m) => (m.heat ?? M[m.what]?.heat ?? 0) > 0);
}

/** Takes some of the heat out of it, in the go-between's name. */
function speakFor(ctx: SimContext, by: Entity, rival: Entity, s: Score, much: number): void {
  const W = ctx.content.stances.word;
  makeGood(ctx, rival, s, { what: W.mark, heat: -Math.max(0, sumOf(ctx, s)) * much, by: handName(ctx, by) });
  journal(ctx, fillText(s.settled ? W.ended : W.carried, { by: handName(ctx, by), name: handName(ctx, rival) }));
}

export function wordOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  if (!Object.keys(pl.player?.rivals ?? {}).length) return [];
  return tiesTo(ctx, npc, pl).filter((t) => !spokenFor(ctx, t.score)).sort((a, b) => b.near - a.near).slice(0, 2)
    .map((t) => ({ label: fillText(ctx.content.stances.word.ask, { name: handName(ctx, t.rival) }), action: 'word', arg: String(t.rival.id) }));
}

export function wordChoice(ctx: SimContext, npc: Entity, pl: Entity, arg: string | undefined): string {
  const W = ctx.content.stances.word;
  const t = tiesTo(ctx, npc, pl).find((x) => String(x.rival.id) === arg);
  if (!t || spokenFor(ctx, t.score)) return '';
  const no = asked(ctx, npc, pl, 'word');
  if (no) return no;
  speakFor(ctx, npc, t.rival, t.score, W.eases * t.near);
  return fillText(W.yes[ctx.rng.int(W.yes.length)] ?? '', { name: handName(ctx, t.rival) });
}

/** One of yours, easy with you and at your side, who could speak for you to someone standing off with a score. */
export function voucher(ctx: SimContext, rival: Entity, s: Score, pl: Entity): Entity | undefined {
  if (spokenFor(ctx, s) || !rivalNamed(ctx, rival.id)) return undefined;
  return ctx.query.near(pl.pos.x, pl.pos.y, ctx.content.scenes.part).find((o) => !o.dead && isCreature(o) && isHandOf(ctx, o, pl) && o.bond?.stage === 'sworn' && !o.ai?.asleep);
}

export function vouch(ctx: SimContext, rival: Entity, s: Score, pl: Entity): string {
  const by = voucher(ctx, rival, s, pl);
  if (!by) return '';
  const W = ctx.content.stances.word;
  ctx.emit({ type: 'say', speaker: by.id, text: fillText(W.vouches[ctx.rng.int(W.vouches.length)] ?? '', { who: pl.player?.name ?? '' }) });
  speakFor(ctx, by, rival, s, W.hand);
  return fillText(s.settled ? W.swayed : W.unmoved, { by: handName(ctx, by), who: pl.player?.name ?? '' });
}
