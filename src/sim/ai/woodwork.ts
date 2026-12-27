// A household's firewood by hand: logs from the stack laid on the hearth, and trees near home felled with the axe left in it to fill it up again
import type { Creature, Entity, SimContext } from '../../types';
import { addItem, countItem, removeItem, splitWear } from '../../types';
import { itemDef, seasonWarmth, spotYield, thingDef } from '../../content';
import { feedsOn, lay, showStore, woodDue, woodIn, woodOf } from '../hearthwood';
import { emptyHand, takeInHand } from './chores';
import { openStore } from './storeHands';
import { type Senses, goVia } from './senses';

type Chore = NonNullable<NonNullable<Entity['ai']>['chore']>;

const TICKS = { stoke: 20 * 90, chop: 20 * 240 };

/** What the fire at home wants of them now, if anything: wood on it first, then wood in the stack. */
export function woodChore(ctx: SimContext, me: Creature, night: boolean): Chore | undefined {
  const n = me.npc;
  const W = ctx.content.rules.firewood;
  if (!n || Math.hypot(n.home.x - me.pos.x, n.home.y - me.pos.y) > W.near) return undefined;
  const { stack, hearth } = woodOf(ctx, n.home);
  if (!stack?.stored || !hearth?.stored) return undefined;
  const wood = woodIn(ctx, stack);
  const cold = seasonWarmth(ctx.state.weather) < 0;
  if (wood > 0 && woodIn(ctx, hearth) < (cold ? W.fire / 2 : 1)) return { job: 'stoke', x: hearth.pos.x, y: hearth.pos.y, store: stack.id, to: hearth.id, until: ctx.state.tick + TICKS.stoke };
  if (night || wood >= woodDue(ctx, stack) || !axeOf(ctx, stack, me)) return undefined;
  const t = treeNear(ctx, n.home.x, n.home.y, W.fell);
  return t && { job: 'chop', x: t.x, y: t.y, store: stack.id, until: ctx.state.tick + TICKS.chop };
}

const isAxe = (ctx: SimContext, id: string): boolean => itemDef(ctx.content, id)?.tool === 'chop';
const axeOf = (ctx: SimContext, stack: Entity, me: Entity): string | undefined => [...(me.actor?.weapon ? [me.actor.weapon] : []), ...(me.actor?.inventory ?? []).map((s) => s.id), ...(stack.stored ?? []).map((s) => s.id)].find((id) => isAxe(ctx, id));
export const isTimber = (ctx: SimContext, x: number, y: number): boolean => {
  const inf = ctx.tiles.info(x + 0.5, y + 0.5);
  return inf.solid === true && spotYield(ctx.content, inf)?.tool === 'chop';
};

/** The nearest standing tree within `r` m. */
function treeNear(ctx: SimContext, x: number, y: number, r: number): { x: number; y: number } | undefined {
  if (!ctx.tiles.loaded(x, y)) return undefined;
  let best: { x: number; y: number } | undefined;
  let bd = r * r;
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    const d = i * i + j * j;
    if (d >= bd || !ctx.tiles.loaded(x + i, y + j) || !isTimber(ctx, Math.floor(x) + i, Math.floor(y) + j)) continue;
    [best, bd] = [{ x: Math.floor(x) + i, y: Math.floor(y) + j }, d];
  }
  return best;
}

const by = (ctx: SimContext, me: Creature, o: Entity): boolean => Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y) <= thingDef(ctx.content, o.def).body.radius + 1.1;

/** To the stack for an armful, and onto the fire with it. */
export function stoke(s: Senses, c: Chore): boolean {
  const { me, ctx } = s;
  const W = ctx.content.rules.firewood;
  const stack = ctx.state.entities.get(c.store ?? -1);
  const hearth = ctx.state.entities.get(c.to ?? -1);
  if (!stack?.stored || !hearth || hearth.dead) return false;
  if (!c.got) {
    if (!by(ctx, me, stack)) return goVia(s, 'goto', { x: stack.pos.x, y: stack.pos.y });
    const st = stack.stored.find((x) => feedsOn(ctx, hearth, x.id) && !isAxe(ctx, x.id));
    if (!st) return false;
    c.item = st.id;
    c.n = Math.min(st.count, W.fire);
    openStore(s, stack);
    removeItem(stack.stored, st.id, c.n);
    showStore(ctx, stack);
    addItem(me.actor.inventory, c.item, c.n);
    takeInHand(ctx, me, c.item);
    c.got = true;
  }
  if (!by(ctx, me, hearth)) return goVia(s, 'goto', { x: hearth.pos.x, y: hearth.pos.y });
  me.angle = Math.atan2(hearth.pos.y - me.pos.y, hearth.pos.x - me.pos.x);
  lay(ctx, hearth, c.item ?? W.log, unload(ctx, me, c.item ?? W.log));
  return false;
}

/** Every one of these they carry, out of bag and hand. */
function unload(ctx: SimContext, me: Creature, id: string): number {
  let n = countItem(me.actor.inventory, id);
  if (n > 0) removeItem(me.actor.inventory, id, n);
  if (me.actor.weapon === id) {
    me.actor.weapon = null;
    n++;
    ctx.emit({ type: 'equip', entity: me.id, item: null });
  }
  return n;
}

/** Wood they felled (and the axe they borrowed) back to the stack. `down`: the tree is down and nothing of it is left lying. */
export function chop(s: Senses, c: Chore, fell: (s: Senses, c: Chore) => boolean): boolean {
  const { me, ctx } = s;
  const W = ctx.content.rules.firewood;
  const stack = ctx.state.entities.get(c.store ?? -1);
  if (!stack?.stored) return false;
  if (!c.got) {
    const axe = axeOf(ctx, stack, me);
    if (!axe) return false;
    if (countItem(stack.stored, axe) > 0 && me.actor.weapon !== axe && countItem(me.actor.inventory, axe) < 1) {
      if (!by(ctx, me, stack)) return goVia(s, 'goto', { x: stack.pos.x, y: stack.pos.y });
      openStore(s, stack);
      removeItem(stack.stored, axe, 1);
      addItem(me.actor.inventory, axe, 1);
      c.item = axe;
    }
    c.got = true;
  }
  if (!c.home && fell(s, c)) return true;
  c.home = true;
  const logs = countItem(me.actor.inventory, W.log);
  if (logs > 0) takeInHand(ctx, me, W.log);
  if (!by(ctx, me, stack)) return goVia(s, 'goto', { x: stack.pos.x, y: stack.pos.y });
  openStore(s, stack);
  const n = unload(ctx, me, W.log);
  if (n > 0) addItem(stack.stored, W.log, n);
  emptyHand(ctx, me);
  // Chopping wears it, and a worn axe goes by another id.
  const kind = c.item && splitWear(c.item).base;
  const axe = kind && [me.actor.weapon, ...me.actor.inventory.map((q) => q.id)].find((id) => id && splitWear(id).base === kind);
  if (axe) addItem(stack.stored, axe, unload(ctx, me, axe));
  showStore(ctx, stack);
  return false;
}
