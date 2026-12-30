// A light in the dark: whoever has a torch in the bag and nobody of their side lit near by takes it in hand, puts it away by day or when hiding, and lets it fall lit to fight
import type { BehaviourDef, Entity, ItemId, SimContext } from '../../types';
import { addItem, splitWear } from '../../types';
import { heldLight, isDark, itemDef, rainAt } from '../../content';
import { lightOn } from '../lightAt';
import { type Senses, goVia, isEnemy } from './senses';
import { takeInHand } from './chores';
import { dropLit } from '../heldReact';

type Def<K extends BehaviourDef['do']> = Extract<BehaviourDef, { do: K }>;

const isFlame = (ctx: SimContext, id: ItemId | null | undefined): boolean => !!id && !!itemDef(ctx.content, id)?.light?.flame;

/** Out of the hand and into the bag, with what was put away for it drawn again. */
function stow(ctx: SimContext, e: Entity): void {
  const a = e.actor;
  if (!a) return;
  if (a.weapon) addItem(a.inventory, a.weapon, 1);
  a.weapon = a.sheathed ?? null;
  a.sheathed = null;
  delete e.ai?.bears;
  ctx.emit({ type: 'equip', entity: e.id, item: a.weapon });
}

/** One look at whether to carry a light now. Only fetching a lit one lying about takes charge; else the next behaviour goes on with it in hand. */
export function bearLight(s: Senses, b: Def<'light'>): boolean {
  const { me, ctx } = s;
  const { content, state } = ctx;
  const a = me.actor;
  const ai = me.ai;
  if (ai.yielded) return false;
  const lit = isFlame(ctx, a.weapon);
  const foe = s.seen.some((o) => o.d < b.foe && isEnemy(s, o));
  if (ai.bears && !lit) {
    const was = itemDef(content, ai.bears);
    const left = a.weapon ? splitWear(a.weapon).base : null;
    // It was put out or burnt down: away with what is left of it, and a while of fumbling before the next one catches.
    if (left && (left === was?.quench?.into || left === was?.burns?.into)) {
      stow(ctx, me);
      ai.unlit = state.tick + b.fumble[0] + ctx.rng.int(b.fumble[1] - b.fumble[0] + 1);
    } else delete ai.bears;
  }
  const dark = isDark(content, state.realm, state.weather);
  if (lit) {
    if (!ai.bears) return false;
    if (foe && a.sheathed) {
      const id = a.weapon;
      a.weapon = a.sheathed;
      a.sheathed = null;
      delete ai.bears;
      ctx.emit({ type: 'equip', entity: me.id, item: a.weapon });
      if (id) dropLit(ctx, me, id);
    } else if (!dark || s.quiet || mate(ctx, me, b.spread / 2, true)) stow(ctx, me);
    return false;
  }
  // At work: a tool or what the job takes is in hand, the weapon put away for it.
  if (a.sheathed || (a.weapon && itemDef(content, a.weapon)?.category !== 'weapon')) return false;
  if (!dark || s.quiet || foe || ai.chore || a.swing || a.charge || me.crew || a.holding !== null || state.tick < (ai.unlit ?? 0)) return false;
  const open = state.volume.openSky(me.pos.x, me.pos.y, me.z + 1);
  // Under a roof there are hearths; a downpour would only put it out again.
  if (content.realms[state.realm]?.ground === 'surface' && (!open || rainAt(content.sky, state.weather, me.pos.x, me.pos.y, me.z) >= 0.3)) return false;
  if (mate(ctx, me, b.spread, false)) return false;
  // One lying lit close by (let fall for a fight) is taken up again.
  const down = ctx.query.near(me.pos.x, me.pos.y, b.spread).find((o) => o.alight && o.item && !o.dead && o.heldBy === null && o.site === undefined);
  if (down?.item) {
    if (Math.hypot(down.pos.x - me.pos.x, down.pos.y - me.pos.y) > 1.2) return goVia(s, 'goto', { x: down.pos.x, y: down.pos.y });
    addItem(a.inventory, down.item.id, 1);
    down.dead = true;
    hold(ctx, me, down.item.id);
    return false;
  }
  if (lightOn(ctx, me) > b.below) return false;
  const id = a.inventory.find((x) => isFlame(ctx, x.id))?.id;
  if (id) hold(ctx, me, id);
  return false;
}

function hold(ctx: SimContext, e: Entity, id: ItemId): void {
  takeInHand(ctx, e, id);
  if (e.ai) e.ai.bears = id;
}

/** Somebody else of their side within `reach` m carries a flame (`before`: and has the better claim to, so only one of two puts theirs away). */
function mate(ctx: SimContext, me: Entity, reach: number, before: boolean): boolean {
  return ctx.query.near(me.pos.x, me.pos.y, reach).some((o) => o !== me && !o.dead && o.faction === me.faction && !!o.actor && (!before || o.id < me.id || !!o.player) && !!heldLight(ctx.content, o)?.flame);
}
