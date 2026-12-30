import type { Entity, SimContext, SimSystem } from '../../types';
import { bodyOf, castManner, handsOf, isDisabled, isMute, rememberSpell, spellFor, spellKey } from '../../content';
import { cast } from './magicCast';
import { stepFlight } from './magicFlight';

/**
 * Casting, the same for everyone with a sheet. The prepared spell is composed from runes (content/spellcraft.ts).
 * Pressing cast (a player's key, or a brain's `wantCast` after it prepared a spell from its own) starts channelling
 * it; when its channel time is up the aether is spent and it is let go in its form (magicCast.ts). Spells out in the
 * world move in magicFlight.ts; auras pulse here.
 */
export const magicSystem: SimSystem = (ctx: SimContext) => {
  const { dt, content } = ctx;
  for (const e of ctx.query.lively()) {
    const a = e.actor;
    if (!a || e.dead) continue;
    const s = a.sheet;
    s.mana = Math.min(s.maxMana, s.mana + (2.5 + s.stats.will * 0.25) * dt);
    if ((a.castCooldown ?? 0) > 0) a.castCooldown = (a.castCooldown ?? 0) - 1;
    const press = e.player ? e.player.input.cast : !!a.wantCast;
    a.wantCast = false;
    if ((e.player?.downed ?? 0) > 0 || isDisabled(content, e.status)) {
      // A spell knocked out of the hand (staggered, frozen, felled) fizzles where everyone sees and hears it.
      if (s.channel || (s.drawing && !e.player)) ctx.emit({ type: 'fizzle', entity: e.id });
      delete s.channel;
      if (!e.player) delete s.drawing;
      continue;
    }
    // Silenced, the words will not come out, a spell half spoken least of all; without a hand left there is nothing to shape one with.
    if ((s.channel || press || (s.drawing && !e.player)) && (isMute(content, e.status) || handsOf(content, e) === 0)) {
      ctx.emit({ type: 'fizzle', entity: e.id });
      if (!e.player) delete s.drawing;
      delete s.channel;
      continue;
    }
    if (s.channel) {
      const def = spellFor(content, s.channel.spell);
      if (!def) delete s.channel;
      else if (++s.channel.t >= def.channel) {
        delete s.channel;
        if (s.mana < def.cost) ctx.emit({ type: 'fizzle', entity: e.id });
        else {
          s.mana -= def.cost;
          cast(ctx, e, def, e.player ? e.player.input.pitch * 0.9 : aimPitch(ctx, e), 1 + (s.skills.evocation.level - 1) * 0.08);
          if (e.player) rememberSpell(content, s, def.runes);
        }
      }
      continue;
    }
    if (!press) continue;
    const def = spellFor(content, spellKey(s.prepared));
    if (!def) {
      if (e.player) ctx.emit({ type: 'notice', player: e.id, text: 'No spell prepared. Hold B to raise your runebook and draw one, or tap B for one you cast before.' });
    } else if (s.mana < def.cost) ctx.emit({ type: 'fizzle', entity: e.id });
    else {
      s.channel = { spell: def.id, t: 0 };
      s.skills.evocation.xp += 2;
      ctx.emit({ type: 'chant', entity: e.id, spell: def.id, loud: castManner(content, def).voice.level, x: e.pos.x, y: e.pos.y });
    }
  }

  for (const e of ctx.query.lively()) {
    if (e.dead) continue;
    if (e.projectile) stepFlight(ctx, e);
    else if (e.actor?.aura || e.actor?.brand) soaked(ctx, e);
  }
};

/** Up or down to the chest of what a brain is fighting. */
function aimPitch(ctx: SimContext, e: Entity): number {
  const target = e.ai?.target != null ? ctx.state.entities.get(e.ai.target) : undefined;
  if (!target) return 0;
  const dist = Math.hypot(target.pos.x - e.pos.x, target.pos.y - e.pos.y) || 1;
  return Math.atan2(target.z + bodyOf(ctx.content, ctx.state.tick, target).height * 0.6 - (e.z + 1.45), dist);
}

/** An aura pulses its spell on the body every so often; an aura or brand fades when its time is up. */
function soaked(ctx: SimContext, e: Entity): void {
  const a = e.actor;
  if (!a) return;
  const b = a.brand;
  if (b && (--b.ticks <= 0 || b.left <= 0)) delete a.brand;
  const aura = a.aura;
  if (!aura) return;
  const def = spellFor(ctx.content, aura.spell);
  if (!def || def.delivery.type !== 'body' || --aura.ticks < 0) {
    delete a.aura;
    return;
  }
  if (--aura.left > 0) return;
  aura.left = def.delivery.every;
  ctx.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: def.hit, source: e.id, from: { x: e.pos.x, y: e.pos.y }, scale: aura.power });
}
