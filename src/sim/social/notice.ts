// Noticing how a traveller looks: heads turn, hands go to mouths and hilts, a word is said once a meeting; the watch has colours off them, and a side's own find out a guise
import type { Entity, SimContext } from '../../types';
import { TICK_RATE } from '../../types';
import { forWho, isYoung, looksOf } from '../../content';
import { act } from '../acting';
import { foundOut } from '../looks';
import { sees } from '../witness';
import { turnOut } from './law';
import { dice, lineFor, speak, utter } from './barks';

/** Asked once a second of a talker with a traveller near and nothing else on; true when it took their mind. */
export function noticed(ctx: SimContext, e: Entity, p: Entity): boolean {
  const { state, content } = ctx;
  const S = content.seen;
  const ai = e.ai;
  const b = ai?.bark;
  if (!ai || !b || !sees(ctx, e, p.pos.x, p.pos.y, p.z + 1.2)) return false;
  const own = p.guise !== undefined && p.guise === e.faction;
  if (own && (ai.feels?.[p.id] ?? 0) >= 0 && unmasked(ctx, e, p)) return true;
  if (p.player?.ward?.barred && turnOut(ctx, e, p) && !content.rules.law.watch.includes(e.npc?.role ?? '')) return speak(ctx, e, 'ward.barred', p);
  const shows = looksOf(content, p);
  const met = b.looks?.[p.id];
  const anew = !met || state.tick - met.at > S.again * TICK_RATE;
  const was = anew ? [] : met.shows;
  (b.looks ??= {})[p.id] = { at: state.tick, shows };
  if (shows.includes('colours') && !own) orderOff(ctx, e, p);
  const word = own ? (anew ? 'ours' : undefined) : shows.find((k) => !was.includes(k) && !(k === 'colours' && p.guise === undefined));
  if (word === undefined) {
    const mended = was.some((k) => S.rows[k]?.bad && !shows.includes(k));
    return mended && speak(ctx, e, 'look.better', p);
  }
  const idle = ai.mode === 'idle' || ai.mode === 'wander' || ai.mode === 'graze';
  if (idle && !e.actor?.act && !e.actor?.swing) {
    const stance = forWho(content, S.rows[word]?.act, e);
    e.angle = Math.atan2(p.pos.y - e.pos.y, p.pos.x - e.pos.x);
    if (stance && !(isYoung(e) && stance === 'hilt')) act(state, e, stance, S.secs);
  }
  return speak(ctx, e, `look.${word}`, p);
}

/** One of the side whose colours they wear, close enough to see the face over them. */
function unmasked(ctx: SimContext, e: Entity, p: Entity): boolean {
  const G = ctx.content.seen.guise;
  if (Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) > G.near) return false;
  const lvl = p.actor?.sheet.skills.charisma.level ?? 1;
  if (dice(ctx.state.tick, e.id, 83) >= G.chance / (1 + (lvl - 1) * G.perLevel)) return false;
  foundOut(ctx, e, p);
  utter(ctx, e, lineFor(ctx, e, 'look.unmasked', p) ?? '');
  return true;
}

/** A guard has the colours of its town's foes off whoever walks in wearing them (ai/watch.ts `arrest`). */
function orderOff(ctx: SimContext, e: Entity, p: Entity): void {
  const L = ctx.content.rules.law;
  if (!e.ai || !e.npc || !p.guise || !L.watch.includes(e.npc.role) || e.ai.arrest || (e.ai.feels?.[p.id] ?? 0) < ctx.content.stances.shuns) return;
  if ((ctx.state.factions[e.faction]?.[p.guise] ?? 0) >= 0) return;
  e.ai.arrest = { who: p.id, fine: ctx.content.seen.guise.fine, until: ctx.state.tick + Math.round(L.wait * TICK_RATE), order: 'colours' };
  e.ai.think = 0;
}
