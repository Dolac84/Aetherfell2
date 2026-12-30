// Giving up a fight: weapon and some silver thrown down, on their knees before `foe`, out of the fight for good
import type { Entity, SimContext } from '../types';
import { bagOf, countItem, removeItem } from '../types';
import { dropSwag } from './captives';
import { alight } from './heldReact';
import { beaten } from './routed';
import { speakTo } from './scenes';

export function surrender(ctx: SimContext, me: Entity, foe: Entity, purse: number): void {
  const { ai, actor: a } = me;
  if (!ai || !a) return;
  const tick = ctx.state.tick;
  const drop = [];
  if (a.weapon) drop.push({ id: a.weapon, count: 1, ...alight(ctx, me, a.weapon) });
  if (a.weapon) ai.lost = a.weapon;
  a.weapon = null;
  // The torch was in hand and the weapon away: that goes down too.
  if (ai.bears && a.sheathed) {
    drop.push({ id: a.sheathed, count: 1 });
    ai.lost = a.sheathed;
    a.sheathed = null;
  }
  delete ai.bears;
  const coin = ctx.content.rules.currency;
  const n = Math.floor(countItem(bagOf(me), coin) * purse);
  if (n > 0 && removeItem(bagOf(me), coin, n)) drop.push({ id: coin, count: n });
  if (drop.length) ctx.dropItems(me.pos.x + Math.cos(me.angle) * 0.5, me.pos.y + Math.sin(me.angle) * 0.5, me.z + 0.4, drop);
  dropSwag(ctx, me);
  a.charge = null;
  a.wantGuard = false;
  a.crouch = true;
  ai.yielded = { at: tick, to: foe.id, last: tick };
  beaten(ctx, me, foe.id, 'yielded');
  if (foe.player) speakTo(me, 'mercy', foe.id);
}
