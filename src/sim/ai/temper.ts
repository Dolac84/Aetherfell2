// A creature's change of mind let out for all to hear: uneasy, set on a foe (several who talk raise a war cry), a foe lost, running for its life
import type { Creature, Entity, SimContext, Temper } from '../../types';
import { TICK_RATE } from '../../types';
import { isFollower, looksDangerous, thingDef } from '../../content';
import { mouthOf } from '../rally';

/** Whoever it is set on, if that one may fight back (nothing growls at a hare it stalks). */
function foeOf(ctx: SimContext, e: Creature): Entity | undefined {
  const id = e.ai.mode === 'rush' ? e.ai.rush?.on : e.ai.target;
  const o = id == null ? undefined : ctx.state.entities.get(id);
  if (!o || o.dead || o.faction === e.faction) return undefined;
  return e.actor.lastAttacker === o.id || looksDangerous(ctx.content, o) ? o : undefined;
}

function moodOf(e: Creature, foe: Entity | undefined): Temper | 'calm' {
  const ai = e.ai;
  if (ai.yielded || ai.bound || ai.asleep) return 'calm';
  if (ai.mode === 'flee') return 'afraid';
  if (ai.demand) return ai.demand.lead ? 'hail' : 'calm';
  if (foe) return 'roused';
  return ai.doing === 'heed' || ai.doing === 'track' ? 'wary' : 'calm';
}

/** Called each time it has made up its mind (sim/ai/aiSystem.ts). */
export function temper(ctx: SimContext, e: Creature): void {
  const T = ctx.content.rules.temper;
  const { tick } = ctx.state;
  const ai = e.ai;
  const foe = foeOf(ctx, e);
  const now = moodOf(e, foe);
  if (!ai.temper && now === 'calm') return;
  const t = (ai.temper ??= { now: 'calm', said: {} });
  const fresh = (m: Temper): boolean => tick - (t.said[m] ?? -1e9) > T.again * TICK_RATE;
  if (now !== t.now) {
    const was = t.now === 'roused' && t.foe !== undefined ? ctx.state.entities.get(t.foe) : undefined;
    t.now = now;
    delete t.due;
    if (now === 'calm' || now === 'wary') {
      // Only one still about and on their feet has been lost.
      if (was && !was.dead && !was.ai?.yielded && !(was.player && was.player.downed > 0)) t.due = { mood: 'lost', at: tick + T.lost };
      else if (now === 'wary' && fresh('wary')) t.due = { mood: 'wary', at: tick };
    } else if (fresh(now)) t.due = { mood: now, at: tick + (now === 'roused' ? T.breath : 0) };
  }
  if (foe) t.foe = foe.id;
  if (!t.due || tick < t.due.at) return;
  const { mood, answer } = t.due;
  delete t.due;
  t.said[mood] = tick;
  if (mood === 'roused') ai.cry = tick;
  const cry = mood !== 'roused' ? undefined : answer ? 'answer' : rallies(ctx, e) ? 'call' : undefined;
  ctx.emit({ type: 'mood', entity: e.id, mood, ...(mood === 'roused' && foe ? { at: foe.id } : {}), ...(cry ? { cry } : {}), ...mouthOf(ctx, e) });
}

/** One of several who talk, and nobody of theirs has raised the cry already. */
function rallies(ctx: SimContext, e: Creature): boolean {
  const own: Entity = e;
  if (!thingDef(ctx.content, e.def).speech || isFollower(ctx.content, own)) return false;
  const { tick } = ctx.state;
  let mates = 0;
  for (const o of ctx.query.near(e.pos.x, e.pos.y, ctx.content.rules.temper.cry.call)) {
    if (o === e || !o.ai || o.dead || o.faction !== e.faction || !thingDef(ctx.content, o.def).speech) continue;
    if (tick - (o.ai.temper?.said.roused ?? -1e9) < ctx.content.rules.temper.again * TICK_RATE) return false;
    mates++;
  }
  return mates > 0;
}
