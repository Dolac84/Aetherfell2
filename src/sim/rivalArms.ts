// Someone with a score readies themselves in a town: odd jobs for silver out of its stores, and armour, a weapon or a cure made from its real goods against how their traveller fights
import type { BodyRegionId, DamageKind, Entity, Group, ItemId, Location, SimContext } from '../types';
import { addItem, bagOf, countItem, removeItem } from '../types';
import { canHold, itemDef } from '../content';
import { personOf, topScore } from './rivals';
import { goodsOf, isFood, storeNear, takeFrom } from './stores';
import { lookOf } from './scoreMarks';

/** The harm they have most reason to fear from a traveller (nothing seen: none). */
export function fearOf(e: Entity, who: string): DamageKind | undefined {
  return (Object.entries(e.ai?.saw?.[who] ?? {}) as [DamageKind, number][]).sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** How much better a piece stands up to a kind of harm: its armour, more for turning that kind. */
function worthOf(ctx: SimContext, id: ItemId | undefined, fear: DamageKind | undefined): number {
  const a = id ? itemDef(ctx.content, id)?.armour : undefined;
  return a ? (a.armor + 1) / ((fear ? a.resist[fear] : undefined) ?? 1) : 0;
}

/** Works there, then has made what they can pay for and the stores have the stuff for: the best against what they fear first. */
export function readyUp(ctx: SimContext, g: Group, at: Location): void {
  const { state, content } = ctx;
  const e = personOf(state, g);
  const s = e ? topScore(ctx, e) : undefined;
  if (!e?.actor || !s) return;
  const coin = content.rules.currency;
  const bag = bagOf(e);
  const pay = takeFrom(state, content, at.id, coin, content.scores.wage);
  if (pay) addItem(bag, coin, pay);
  if ((g.needs.grudge ?? 0) < content.scores.cold) return;
  const store = storeNear(state, content, at.id, at.pos.x, at.pos.y);
  const fear = fearOf(e, s.with);
  const stock = goodsOf(state, content, at.id, true);
  const got: string[] = [];
  const buy = (id: ItemId, stuff: ItemId): boolean => {
    const cost = Math.max(1, Math.round(itemDef(content, id)?.value ?? 1));
    if (countItem(bag, coin) < cost || takeFrom(state, content, at.id, stuff, 1) < 1) return false;
    removeItem(bag, coin, cost);
    removeItem(stock, stuff, 1);
    if (store?.stored) addItem(store.stored, coin, cost);
    got.push(itemDef(content, id)?.name.toLowerCase() ?? '');
    return true;
  };
  // A cure for what they fear, if the stores have one.
  const cure = stock.find((x) => !isFood(content, x.id) && itemDef(content, x.id)?.use?.some((f) => (fear === 'poison' ? f.type === 'cure' : f.type === 'heal')) && countItem(bag, x.id) < 1);
  const made: { id: ItemId; stuff: ItemId; gain: number; region: BodyRegionId | null }[] = [];
  for (const [form, f] of Object.entries(content.gear.forms)) {
    for (const [mat, m] of Object.entries(content.gear.materials)) {
      if (!m.worked || !f.families.includes(m.family) || countItem(stock, m.worked.item) < 1 || m.worked.needs?.some((n) => countItem(stock, n.item) < n.count)) continue;
      const id = `gear:${form}:${mat}:common`;
      const def = itemDef(content, id);
      if (def?.armour && !e.severed?.[def.armour.region]) {
        const gain = worthOf(ctx, id, fear) - worthOf(ctx, e.worn?.[def.armour.region], fear);
        if (gain > 0) made.push({ id, stuff: m.worked.item, gain: gain / Math.sqrt(def.value || 1), region: def.armour.region });
      } else if (def?.weapon && !def.weapon.shoots && !e.actor.weapon && canHold(content, e, id)) made.push({ id, stuff: m.worked.item, gain: 100 + def.weapon.damage, region: null });
    }
  }
  made.sort((a, b) => b.gain - a.gain);
  const done = new Set<string>();
  for (const x of made) {
    if (done.has(x.region ?? '') || !buy(x.id, x.stuff)) continue;
    done.add(x.region ?? '');
    if (x.region === null) e.actor.weapon = x.id;
    else {
      const old = e.worn?.[x.region];
      (e.worn ??= {})[x.region] = x.id;
      if (old) addItem(bag, old, 1);
    }
  }
  if (cure && buy(cure.id, cure.id)) addItem(bag, cure.id, 1);
  // Better armed or not, they have done what the town allowed.
  if (fear) s.ready = fear;
  if (got.length) state.queues.places.push({ place: at.id, what: content.scores.armedNote, by: e.called ?? '', who: e.id, look: lookOf(ctx, e), whom: s.with, got: got.slice(0, 3).map((n) => (n.endsWith('s') ? n : `${/^[aeiou]/.test(n) ? 'an' : 'a'} ${n}`)).join(' and '), fear: (fear && content.scores.ways[fear]) ?? 'a bad end' });
}
