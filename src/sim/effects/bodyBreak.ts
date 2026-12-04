// What a body loses: the armour a blow wears through, and what is left behind when a body is destroyed.
import { type ArmourStats, type Effect, type ItemDef, type Entity, type SimContext } from '../../types';
import { itemDef, rollLoot, takeBlows, thingDef } from '../../content';

/** How long a downed player lies before waking (ticks). */
export const DOWNED_TICKS = 20 * 30;

/** The piece of armour a blow landed on. */
export interface Guard {
  region: string;
  id: string;
  armour: ArmourStats;
  def: ItemDef;
}

/** A piece that turned a blow wears: heavy blows wear it more; at nothing left it breaks. Returns the piece as it is now (null if gone). */
export function wearDown(ctx: SimContext, e: Entity, g: Guard, harm: number): Guard | null {
  const { content } = ctx;
  if (!e.worn) return null;
  const id = takeBlows(content, g.id, 1 + Math.floor(harm / content.gear.rules.heavyBlow));
  if (!id) {
    delete e.worn[g.region];
    ctx.emit({ type: 'armour', entity: e.id, region: g.region, item: null, broke: true });
    ctx.breakItem(g.id, e.pos.x, e.pos.y, e.z + 1, e.id);
    return null;
  }
  e.worn[g.region] = id;
  const item = itemDef(content, id);
  return item?.armour ? { region: g.region, id, armour: item.armour, def: item } : null;
}

/** A body is destroyed: a player goes down for a friend to revive, anything else dies and leaves what it drops behind. */
export function destroy(ctx: SimContext, e: Entity, src: Entity | null): void {
  const { state, content } = ctx;
  const def = thingDef(content, e.def);
  if (e.player) {
    e.hp = 0;
    e.player.downed = DOWNED_TICKS;
    e.player.gliding = false;
    if (e.actor && e.actor.holding !== null) {
      const held = state.entities.get(e.actor.holding);
      if (held) held.heldBy = null;
      e.actor.holding = null;
    }
    ctx.emit({ type: 'notice', player: e.id, text: 'You are down! A friend can revive you (E), or you will wake at the road.' });
    ctx.emit({ type: 'journal', text: `${e.player.name} was struck down.` });
    return;
  }
  e.dead = true;
  ctx.emit({ type: 'death', entity: e.id, def: e.def, x: e.pos.x, y: e.pos.y });
  if (!e.actor) ctx.emit({ type: 'propBroken', def: e.def, x: e.pos.x, y: e.pos.y });
  // Thrown things credit whoever threw them.
  const killer = src ? (src.thrownBy ?? src.id) : -1;
  state.queues.kills.push({ killer, def: e.def });
  const od = def.onDestroy;
  const area = (radius: number, effects: readonly Effect[]): void => {
    state.queues.effects.push({ target: { kind: 'area', x: e.pos.x, y: e.pos.y, z: e.z, radius }, effects, source: src?.id ?? null, from: { x: e.pos.x, y: e.pos.y }, exclude: e.id });
  };
  if (od?.effects?.length) area(od.radius ?? 1, od.effects);
  // Whatever was burning leaves its fire behind (an oil barrel bursts into a pool of flame).
  if ((e.status.burning ?? 0) > 0) area(1.2, [{ type: 'heat', amount: 1 }]);
  const drops = od?.loot ? rollLoot(content, od.loot, ctx.rng) : [];
  if (def.container && e.container && !e.container.opened) drops.push(...rollLoot(content, def.container.loot, ctx.rng));
  // Whatever it wore or held may be found on it.
  for (const id of [...Object.values(e.worn ?? {}), ...(e.actor?.weapon ? [e.actor.weapon] : []), ...(e.actor?.sheathed ? [e.actor.sheathed] : [])]) if (ctx.rng.chance(content.gear.rules.dropChance)) drops.push({ id, count: 1 });
  // Everything in its bag always spills out, on top of its own drops.
  if (e.actor) drops.push(...e.actor.inventory.splice(0));
  if (drops.length) ctx.dropItems(e.pos.x, e.pos.y, e.z + 0.5, drops);
}
