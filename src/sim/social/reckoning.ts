// Having it out with someone who walks with you: a hand who has seen too much comes to your face, hears your word, silver, reasons or threats, and stays, or goes home with what they know
import type { AmendId, DialogueOption, DialogueView, Entity, SimContext } from '../../types';
import { addItem, bagOf, countItem, removeItem } from '../../types';
import { fillText, isFollower, isNight, thingDef } from '../../content';
import { odds } from '../odds';
import { know, markScore } from '../scoreMarks';
import { speakTo } from '../scenes';
import { feels, isHandOf, leaderOf, weigh, wordsFor } from '../stances';
import { handName, move, restage, sayTo, tellOf, tieUp } from './bonds';
import { dice } from './barks';
import { letGo, takeBack, wageOf } from './party';

const charm = (pl: Entity): number => (pl.actor?.sheet.skills.charisma.level ?? 1) - 1;
const pick = (ctx: SimContext, e: Entity, l: readonly string[]): string => l[Math.floor(dice(ctx.state.tick, e.id, 59) * l.length)] ?? '';
const silver = (ctx: SimContext, e: Entity): number => wageOf(ctx, e) * ctx.content.stances.hands.days;

/** Followers who can say what they think of you (a horse cannot). */
export const speaks = (ctx: SimContext, e: Entity): boolean => isFollower(ctx.content, e) && !!(e.npc || e.called);

/** What the traveller may still say to them. */
function answers(ctx: SimContext, e: Entity, pl: Entity): DialogueOption[] {
  const { stances: S, rules } = ctx.content;
  const b = e.bond;
  if (!b) return [];
  const can: Readonly<Record<AmendId, boolean>> = {
    vow: b.vow === undefined && !b.broke,
    amends: !!S.causes[b.why?.id ?? 'plain'].silver && countItem(bagOf(pl), rules.currency) >= silver(ctx, e),
    explain: b.stage !== 'cowed',
    obey: b.stage !== 'cowed',
    free: true,
  };
  return (Object.keys(can) as AmendId[]).filter((k) => can[k] && !b.tried?.includes(k)).map((k) => ({ label: fillText(S.hands.ask[k], { n: silver(ctx, e) }), action: 'scene', arg: k }));
}

/** Something is left unsaid between them and this traveller, whose hand they are. */
export const unsaid = (ctx: SimContext, e: Entity, pl: Entity): boolean => isHandOf(ctx, e, pl) && e.bond?.stage !== 'sworn' && answers(ctx, e, pl).length > 1;

/** What they have to say, and what can be said to it. */
export function reckoningView(ctx: SimContext, e: Entity, pl: Entity): DialogueView {
  const S = ctx.content.stances;
  const name = handName(ctx, e);
  const text = wordsFor(pick(ctx, e, S.causes[e.bond?.why?.id ?? 'plain'].doubt), pl, e.bond?.why);
  return { speaker: e.id, speakerName: name, role: e.npc?.role ?? thingDef(ctx.content, e.def).name, mood: S.rows[e.bond?.stage ?? 'torn'].mood, text, options: [...answers(ctx, e, pl), { label: S.hands.silence, action: 'farewell' }], log: [`${name}: ${text}`] };
}

export const whyNote = (ctx: SimContext, e: Entity): string => tellOf(ctx, e, '{why}', e.bond?.why);

/** They have had enough: back to where they came from, with all they saw to tell. */
export function walkOut(ctx: SimContext, e: Entity, pl: Entity, how: 'left' | 'slipped' = 'left', mark?: string): void {
  const H = ctx.content.stances.hands;
  const broke = e.bond?.broke ? H.marks.forsworn : undefined;
  const line = tellOf(ctx, e, H[how], e.bond?.why);
  if (how === 'left') sayTo(ctx, e, pl, H.goes);
  takeBack(ctx, e, pl, how === 'left' && Math.hypot(pl.pos.x - e.pos.x, pl.pos.y - e.pos.y) < ctx.content.rules.hire.reach);
  letGo(ctx, e, line);
  const what = mark ?? broke;
  if (what && markScore(ctx, e, pl, what)) know(ctx, pl, e);
}

/** What the traveller said to them, done for real, and their answer. */
export function reckon(ctx: SimContext, e: Entity, pl: Entity, arg: string | undefined): string {
  const { state, content } = ctx;
  const S = content.stances;
  const H = S.hands;
  const b = e.bond;
  const what = arg as AmendId;
  if (!b || !e.ai || !isHandOf(ctx, e, pl) || !answers(ctx, e, pl).some((o) => o.arg === arg)) return '';
  const words = (l: readonly string[]): string => wordsFor(pick(ctx, e, l), pl, b.why);
  // Taken at all, it is enough to keep them walking.
  const ease = (by: number, least = S.rows.shaken.from ?? 0): void => {
    const f = feels(ctx, e, pl);
    move(ctx, e, pl, Math.max(f + by, least) - f);
    restage(ctx, e, pl, b.stage === 'cowed' && feels(ctx, e, pl) < (S.rows.sworn.from ?? 0) ? 'shaken' : undefined);
  };
  (b.tried ??= []).push(what);
  switch (what) {
    case 'vow':
      b.vow = state.weather.day;
      ease(H.mends.vow, H.mends.vow / 2);
      return words(H.yes.vow);
    case 'amends': {
      const n = silver(ctx, e);
      if (!removeItem(bagOf(pl), content.rules.currency, n)) return '';
      addItem(bagOf(e), content.rules.currency, n);
      ctx.emit({ type: 'dealt', a: pl.id, b: e.id, coin: true, x: e.pos.x, y: e.pos.y, z: e.z });
      ease(H.mends.amends);
      return words(H.yes.amends);
    }
    case 'explain': {
      const held = (e.ai.news ?? []).reduce((n, x) => n + (x.doer === pl.id ? Math.max(0, weigh(ctx, e, x)) : 0), 0);
      const E = H.explain;
      if (dice(state.tick, e.id, 60) < E.base + E.charm * charm(pl) + E.day * (state.weather.day - b.since) - E.weight * held) {
        ease(H.mends.explain);
        return words(H.yes.explain);
      }
      const said = words(H.no.explain);
      if (b.stage === 'torn') walkOut(ctx, e, pl);
      else {
        move(ctx, e, pl, -H.vexed);
        restage(ctx, e, pl);
      }
      return said;
    }
    case 'obey': {
      if (odds(ctx, pl, e) + H.obey.charm * charm(pl) >= H.obey.least) {
        restage(ctx, e, pl, 'cowed');
        return words(H.yes.obey);
      }
      const said = words(H.no.obey);
      walkOut(ctx, e, pl, 'left', H.marks.cowed);
      return said;
    }
    case 'free': {
      const said = words(H.yes.free);
      move(ctx, e, pl, H.mends.free);
      takeBack(ctx, e, pl);
      letGo(ctx, e, fillText(content.talk.party.parted, { name: handName(ctx, e) }));
      return said;
    }
  }
}

/** Someone with their hands full of a fight has no ear for it yet. */
const fighting = (ctx: SimContext, pl: Entity): boolean => ctx.query.near(pl.pos.x, pl.pos.y, 12).some((o) => !o.dead && o.ai?.target === pl.id && o.faction !== pl.faction);

/** Once a second: every follower knows whose hand they are; the torn ones come to have it out, and go when they are not answered; a cowed one is gone some night. */
export function handsStep(ctx: SimContext): void {
  const { state, content } = ctx;
  if (state.tick % 20 !== 0) return;
  const H = content.stances.hands;
  for (const e of state.entities.values()) {
    if (!e.ai || e.player || e.dead) continue;
    if (e.bond && !isFollower(content, e)) delete e.bond;
    if (!e.bond && speaks(ctx, e)) tieUp(ctx, e);
    const b = e.bond;
    const pl = b && leaderOf(ctx, e);
    if (!pl?.player || pl.dead || b?.torn === undefined) continue;
    const d = Math.hypot(pl.pos.x - e.pos.x, pl.pos.y - e.pos.y);
    const gone = state.tick - b.torn;
    if (b.stage === 'cowed') {
      if (gone > H.slips && isNight(content.rules.day, state.weather) && (pl.player.rest || d > H.near * 2)) walkOut(ctx, e, pl, 'slipped', H.marks.cowed);
      continue;
    }
    if (pl.player.scene?.speaker === e.id || pl.player.dialogue?.speaker === e.id) continue;
    if (gone > H.waits || feels(ctx, e, pl) < content.stances.shuns) walkOut(ctx, e, pl);
    else if (!b.said && d < H.near + 1 && !fighting(ctx, pl)) {
      b.said = true;
      b.torn = state.tick;
      speakTo(e, 'reckoning', pl.id);
    }
  }
}
