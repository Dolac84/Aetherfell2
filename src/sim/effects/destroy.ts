// What happens when something's health runs out: a traveller is downed; anything else dies, bursts and spills what it carried.
import { handOf } from '../graves';
import type { Effect, Entity, LooseStack, SimContext } from '../../types';
import { gather, itemDef, rollLoot, thingDef } from '../../content';
import { alight } from '../heldReact';
import { fellTale } from '../tales';

export const DOWNED_TICKS = 20 * 30;

export function destroy(ctx: SimContext, e: Entity, src: Entity | null): void {
  const { state, content } = ctx;
  const def = thingDef(content, e.def);
  if (e.player) {
    e.hp = 0;
    e.player.downed = DOWNED_TICKS;
    const by = (e.status.burning ?? 0) > 0 && !src ? 'fire' : handOf(ctx, src?.thrownBy ?? src?.id ?? e.actor?.lastAttacker);
    if (by) e.player.struck = by;
    else delete e.player.struck;
    e.player.gliding = false;
    if (e.actor && e.actor.holding !== null) {
      const held = state.entities.get(e.actor.holding);
      if (held) held.heldBy = null;
      e.actor.holding = null;
    }
    // Only a traveller in this world with you can come and get you up; alone, you wake in the nearest town you have found (or by the road).
    const friend = Object.values(state.players).some((id) => id !== e.id && state.entities.get(id)?.player);
    ctx.emit({ type: 'notice', player: e.id, text: friend ? 'You are down! A friend can revive you (E), and anyone near who thinks well of you may come.' : 'You are down! Anyone near who thinks well of you may come; if nobody does, you will wake somewhere safe.' });
    ctx.emit({ type: 'journal', text: `${e.player.name} was struck down.` });
    return;
  }
  e.dead = true;
  ctx.emit({ type: 'death', entity: e.id, def: e.def, x: e.pos.x, y: e.pos.y });
  if (!e.actor) ctx.emit({ type: 'propBroken', def: e.def, x: e.pos.x, y: e.pos.y });
  // Thrown things credit whoever threw them; one burning credits whoever lit that fire; any other death with no blow (bleeding out, poison) credits whoever last hurt it.
  const killer = src ? (src.thrownBy ?? src.id) : -1;
  const lit = !src && (e.status.burning ?? 0) > 0 && e.litBy !== e.id ? e.litBy : undefined;
  state.queues.kills.push({ killer: killer >= 0 ? killer : (lit ?? e.actor?.lastAttacker ?? -1), def: e.def, victim: e.id, ...(lit !== undefined ? { burnt: true as const } : {}) });
  const od = def.onDestroy;
  const area = (radius: number, effects: readonly Effect[]): void => {
    state.queues.effects.push({ target: { kind: 'area', x: e.pos.x, y: e.pos.y, z: e.z, radius }, effects, source: src?.id ?? null, from: { x: e.pos.x, y: e.pos.y }, exclude: e.id, ...(!src && e.litBy !== undefined ? { lit: e.litBy } : {}) });
  };
  if (od?.effects?.length) area(od.radius ?? 1, od.effects);
  // Whatever was burning leaves its fire behind (an oil barrel bursts into a pool of flame).
  if ((e.status.burning ?? 0) > 0) area(1.2, [{ type: 'heat', amount: 1 }]);
  // (Smashed open it gives what opening it would have, once; already emptied, nothing.)
  const holds = def.container && e.container ? (e.container.opened ? undefined : def.container.loot) : od?.loot;
  const drops: LooseStack[] = holds ? rollLoot(content, holds, ctx.rng, e.deep) : [];
  // Whatever it wore or held may be found on it.
  for (const id of [...Object.values(e.worn ?? {}), ...(e.actor?.weapon && !itemDef(content, e.actor.weapon)?.burns ? [e.actor.weapon] : []), ...(e.actor?.sheathed ? [e.actor.sheathed] : [])]) if (ctx.rng.chance(content.gear.rules.dropChance)) drops.push({ id, count: 1 });
  if (e.actor) fellTale(ctx, e, state.entities.get(state.queues.kills.at(-1)?.killer ?? -1), drops);
  // Broken or butchered, its stuff yields to whoever did it (hide to a knife, planks to an axe).
  const yd = def.material ? content.materials[def.material]?.yield : undefined;
  const by = killer >= 0 ? state.entities.get(killer) : undefined;
  if (yd && by) drops.push(...gather(content, yd, by, ctx.rng));
  // Everything in its bag (or its store) always spills out, on top of its own drops.
  if (e.actor) drops.push(...e.actor.inventory.splice(0));
  if (e.stored) drops.push(...e.stored.splice(0));
  // A flame in the hand always falls, still burning.
  const flame = e.actor?.weapon ? alight(ctx, e, e.actor.weapon) : {};
  if (flame.alight && e.actor?.weapon) drops.push({ id: e.actor.weapon, count: 1, ...flame });
  // Wrapped up and put by for later: what it had on it stays in there until someone cuts it open.
  const wraps = e.actor && by && by !== e ? thingDef(content, by.def).wraps : undefined;
  if (wraps) ctx.spawn(wraps, e.pos.x, e.pos.y, { z: e.z, stored: drops.map(({ alight: _, ...i }) => i) });
  else if (drops.length) ctx.dropItems(e.pos.x, e.pos.y, e.z + 0.5, drops, e.site);
}
