// Making things: recipes learned once every input has been in your bag, then worked from the bag over real seconds (sim/rpg)
import type { Effect, Entity, ItemStack, RecipeDef, SimContext } from '../../types';
import type { EnchantPlan } from '../../content';
import { giftOf, heartActs, thriftOf } from '../hearts';
import { claimHome, noteTheft } from './placing';
import { pulled } from './carrying';
import { foodIn, isFood, roomIn, storeNear } from '../stores';
import { wealthRound, wealthStep } from '../racks';
import { leaveRaising, raiseStep } from './raising';
import { patchHull, patchProblem } from '../hulls';
import { GROUND_Z, addItem, bagOf, removeItem, ungraded } from '../../types';
import { ticksPerHour, aName, craftName, fireIn, learnRecipe, craftAid, craftProblem, meanGrade, qualityWord, rankOdds, wouldTake, pieceOf, placesInWorld, enchantPlan, freeCraft, fillText, isDisabled, itemDef, keeperIn, madeCount, madeItem, mended, misfireChance, recipeAt, shortOf, takeInputs, thingDef, workTicks, workedOf, workplaceIn } from '../../content';

/** Everything in the bag and the hands is touched; a recipe whose every input has been touched is learned. */
export function touchBag(ctx: SimContext, e: Entity): void {
  const sh = e.actor?.sheet;
  if (!sh || !e.actor) return;
  const touched = (sh.touched ??= []);
  const known = (sh.known ??= []);
  // Looked up as sets: this runs twice a second for every traveller over every recipe.
  const had = new Set(touched);
  const ids = bagOf(e).map((s) => s.id);
  if (e.actor.weapon) ids.push(e.actor.weapon);
  const learned: string[] = [];
  for (const id of ids) {
    const notes = itemDef(ctx.content, id)?.recipe;
    if (notes && !known.includes(notes)) {
      learnRecipe(ctx.content, known, notes);
      learned.push(craftName(ctx.content, notes));
    }
    for (const k of [ungraded(id), ...(itemDef(ctx.content, id)?.tags ?? [])]) {
      if (had.has(k)) continue;
      had.add(k);
      touched.push(k);
    }
  }
  // Looked over every time, not only when something new was touched, so pieces added to the game later are learned from goods already handled.
  for (const [id, r] of Object.entries(ctx.content.recipes)) {
    if (r.discover === false || known.includes(id)) continue;
    if (!r.takes.every((t) => had.has(t.item ?? t.tag ?? ''))) continue;
    known.push(id);
    learned.push(r.name.toLowerCase());
  }
  if (e.player && learned.length) ctx.emit({ type: 'notice', player: e.id, text: `You could make ${learned.length > 4 ? `${learned.slice(0, 4).join(', ')} and more` : learned.join(', ')} (K).`, moment: 'learned' });
}

/** A fire close by: a burning spot of ground or floor, or a thing that burns what touches it (a campfire, a forge). */
function nearFire(ctx: SimContext, e: Entity): boolean {
  const reach = ctx.content.rules.crafting.heatReach;
  if (nearThing(ctx, e, (o) => fireIn(ctx.content, [o], e))) return true;
  const z = ctx.matter.cellAt(e.pos.x, e.pos.y, e.z - 0.2)?.z ?? GROUND_Z;
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if (ctx.matter.get('fire', Math.floor(e.pos.x) + dx, Math.floor(e.pos.y) + dy, z) > 0) return true;
  return false;
}

/** Something within reach on the same floor (a workplace upstairs does not count). */
function nearThing(ctx: SimContext, e: Entity, test: (o: Entity) => boolean): boolean {
  return ctx.query.near(e.pos.x, e.pos.y, ctx.content.rules.crafting.heatReach).some((o) => !o.dead && Math.abs(o.z - e.z) < 1.5 && test(o));
}

const stationNear = (ctx: SimContext, e: Entity, kind: string): Entity | undefined => workplaceIn(ctx.content, ctx.query.near(e.pos.x, e.pos.y, ctx.content.rules.crafting.heatReach), e, kind);

/** What the place lacks for this recipe (a fire, a workplace, the leave of the crafter whose it is), or null. */
function placeProblem(ctx: SimContext, e: Entity, id: string): string | null {
  const r = ctx.content.recipes[id];
  if (r?.makes.hull) return patchProblem(ctx, e, r.makes.hull);
  if (r && freeCraft(e, r)) return null;
  if (r?.heat && !nearFire(ctx, e)) return 'You need a fire close by.';
  const at = r ? recipeAt(ctx.content, r, e) : undefined;
  if (!at) return null;
  const o = stationNear(ctx, e, at);
  if (!o) return `You need to be at ${aName(stationName(ctx, at))}.`;
  const keeper = e.npc ? undefined : keeperIn(ctx.content, ctx.query.near(o.pos.x, o.pos.y, ctx.content.rules.crafting.heatReach), o);
  const rent = keeper?.npc && ctx.content.roles[keeper.npc.role]?.trade?.rent;
  const paid = e.actor?.sheet.rent;
  if (!keeper || !rent || (paid?.by === keeper.id && paid.until > ctx.state.tick)) return null;
  return fillText(rent.theirs, { who: keeper.npc?.name ?? 'someone', what: stationName(ctx, at).toLowerCase() });
}

const stationName = (ctx: SimContext, kind: string): string => Object.values(ctx.content.things).find((d) => d.workplace === kind)?.name ?? kind;

/** A traveller near someone making a thing picks up, second by second, how it is done; harder work takes longer to follow. */
export function watchCrafters(ctx: SimContext, e: Entity): void {
  const sh = e.actor?.sheet;
  if (!sh) return;
  const known = (sh.known ??= []);
  for (const o of ctx.query.near(e.pos.x, e.pos.y, ctx.content.rules.crafting.heatReach * 2)) {
    const id = o.npc && !o.dead ? o.actor?.working?.recipe : undefined;
    const r = id ? ctx.content.recipes[id] : undefined;
    if (!id || !r || known.includes(id)) continue;
    const w = (sh.watched ??= {});
    const of = r.lore ?? id;
    w[of] = (w[of] ?? 0) + 10 * ctx.dt;
    if ((w[of] ?? 0) < ctx.content.rules.crafting.watch * (r.level ?? 1)) return;
    delete w[of];
    learnRecipe(ctx.content, known, id);
    if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `Watching ${o.npc?.name ?? 'them'} work, you see how to make ${craftName(ctx.content, id)} (K).`, moment: 'learned' });
    return;
  }
}

/** Begins working a recipe (or stops, for ''): told why not when it cannot be done. */
export function startWork(ctx: SimContext, e: Entity, id: string): void {
  const a = e.actor;
  if (!a) return;
  const [rid = '', choice] = id.split('?');
  // A kit's frame is not dropped for other work: stopping leaves it half raised.
  if (a.raising && rid !== a.working?.recipe) {
    if (id === '') leaveRaising(ctx, e);
    else if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `Finish raising your ${a.raising.name} first.` });
    return;
  }
  if (id === '') {
    delete a.working;
    return;
  }
  // Asking again for the work under way (P mid-work) keeps its progress, unless you have walked away from it.
  const cur = a.working;
  if (cur?.recipe === rid && Math.hypot(e.pos.x - cur.x, e.pos.y - cur.y) <= ctx.content.rules.crafting.reach) return;
  if (choice !== undefined) a.sheet.make = Object.fromEntries(choice.split('&').filter(Boolean).map((kv) => [kv.split('=')[0] ?? '', kv.split('=')[1] ?? '']));
  // Walls, floors, kits and things are made as pieces to hold and place (sim/rpg/pieces), so where they go is chosen when you place them.
  const why = craftProblem(ctx.content, e, rid, pulled(ctx, e)?.stored, thriftOf(ctx.state, ctx.content, e, rid)) ?? placeProblem(ctx, e, rid);
  if (why) {
    if (e.player) ctx.emit({ type: 'notice', player: e.id, text: why });
    return;
  }
  a.working = { recipe: rid, t: 0, x: e.pos.x, y: e.pos.y, hp: e.hp };
  const r = ctx.content.recipes[rid];
  if (!e.player || !r?.grade || freeCraft(e, r)) return;
  const best = rankOdds(ctx.content, aidFor(ctx, e, r, meanGrade(ctx.content, wouldTake(ctx.content, bagOf(e), r, pulled(ctx, e)?.stored, thriftOf(ctx.state, ctx.content, e, rid)))).at)[0];
  if (best) ctx.emit({ type: 'notice', player: e.id, text: `As you go about it, it should come out ${qualityWord(ctx.content, best.quality)} (about ${Math.max(1, Math.round(best.share * 10))} in 10).` });
}

/** Where this maker's graded work stands, from what it is made of (`from`) and the workplaces round them. */
const aidFor = (ctx: SimContext, e: Entity, r: RecipeDef, from: number) =>
  craftAid(ctx.content, r, e, ctx.query.near(e.pos.x, e.pos.y, ctx.content.rules.crafting.heatReach), recipeAt(ctx.content, r, e), from, e.actor?.sheet.make);

/** Inputs come out of the bag first, then out of the cart you pull; taking from someone's guarded cart is theft as from any store. */
function takeFor(ctx: SimContext, e: Entity, r: RecipeDef, share: number): ItemStack[] {
  const cart = pulled(ctx, e);
  const goods = cart?.stored ?? [];
  const before = goods.reduce((n, s) => n + s.count, 0);
  const taken = takeInputs(ctx.content, bagOf(e), r, goods, share);
  if (!cart || goods.reduce((n, s) => n + s.count, 0) === before) return taken;
  noteTheft(ctx, e, cart);
  if (e.player) ctx.emit({ type: 'notice', player: e.id, text: `You take what you lack from the ${thingDef(ctx.content, cart.def).name}.` });
  return taken;
}

/** Whether their hands are on it now: work left half done elsewhere (they were called away) keeps, and holds them from nothing. */
export function atWork(ctx: SimContext, e: Entity): boolean {
  const w = e.actor?.working;
  return !!w && Math.hypot(e.pos.x - w.x, e.pos.y - w.y) <= ctx.content.rules.crafting.reach;
}

/** A crafter dead at a paid order: the silver paid for it lies where they fell, free for whoever paid to take up, and they are told. */
export function ordersDie(ctx: SimContext, e: Entity): void {
  const w = e.actor?.working;
  if (!e.actor || !w) return;
  delete e.actor.working;
  if (w.for === undefined || !w.paid) return;
  ctx.dropItems(e.pos.x, e.pos.y, e.z + 0.5, [{ id: ctx.content.rules.currency, count: w.paid }]);
  if (ctx.state.entities.get(w.for)?.player) ctx.emit({ type: 'notice', player: w.for, text: `${e.npc?.name ?? 'The crafter'} is dead, and your order with them. The ${w.paid} silver you paid lies where they fell.` });
}

/** One tick of work: paused while you are away from where you began, broken off if you are hurt, done when the time is up. */
export function work(ctx: SimContext, e: Entity): void {
  const a = e.actor;
  const w = a?.working;
  if (!a || !w) return;
  const { content } = ctx;
  if (a.raising) {
    raiseStep(ctx, e, (o) => claimHome(ctx, e, o));
    return;
  }
  const r = content.recipes[w.recipe];
  const ordered = w.for !== undefined;
  const tell = (text: string): void => {
    if (e.player) ctx.emit({ type: 'notice', player: e.id, text });
  };
  if (!r || e.dead || e.hp < w.hp || (e.player?.downed ?? 0) > 0 || isDisabled(content, e.status)) {
    // An order is not forgotten for a fright: they begin it again.
    if (r && ordered && !e.dead) {
      if (w.t > 20) ctx.emit({ type: 'say', speaker: e.id, text: content.talk.order.again });
      [w.t, w.hp] = [0, e.hp];
      return;
    }
    delete a.working;
    tell('The work is broken off.');
    return;
  }
  // Healed while working: the next hurt still breaks it off.
  w.hp = Math.max(w.hp, e.hp);
  if (Math.hypot(e.pos.x - w.x, e.pos.y - w.y) > content.rules.crafting.reach) {
    // Back at a workplace of theirs, if not on the same spot, they take the order up there.
    if (ordered && r.at && stationNear(ctx, e, r.at)) [w.x, w.y] = [e.pos.x, e.pos.y];
    return;
  }
  const whole = e.player?.cheats?.quickCraft ? 1 : workTicks(content, r, e, ctx.dt);
  if (++w.t < whole) return;
  const buyer = w.for !== undefined ? ctx.state.entities.get(w.for) : undefined;
  // Done while its buyer is away: it waits for them a day, then goes on the rack.
  if (ordered && (!buyer || buyer.dead) && w.t < whole + 24 * ticksPerHour(content)) return;
  delete a.working;
  // A crafter took the goods off their rack when they began (orders in sim/social, crafterWork).
  const crafter = !!e.npc;
  const share = thriftOf(ctx.state, content, e, w.recipe);
  const why = (crafter ? null : craftProblem(content, e, w.recipe, pulled(ctx, e)?.stored, share)) ?? placeProblem(ctx, e, w.recipe);
  if (why) {
    tell(why);
    if (buyer && w.paid) {
      addItem(bagOf(buyer), content.rules.currency, w.paid);
      ctx.emit({ type: 'say', speaker: e.id, text: content.talk.order.back });
      if (buyer.player) ctx.emit({ type: 'notice', player: buyer.id, text: `${e.npc?.name ?? 'The crafter'} hands back your ${w.paid} silver.` });
    }
    return;
  }
  const bag = bagOf(e);
  const plan = r.enchant ? enchantPlan(content, e) : undefined;
  const taken = !crafter && !freeCraft(e, r) ? takeFor(ctx, e, r, share) : [];
  const ember = share < 1 && taken.length ? giftOf(ctx, e, 'thrift')?.of : undefined;
  if (ember) heartActs(ctx, ember, { x: e.pos.x + Math.cos(e.angle) * 0.6, y: e.pos.y + Math.sin(e.angle) * 0.6, z: e.z + 1 }, e.id);
  const worked = r.mend ? workedOf(content, a.weapon) : undefined;
  const bar = worked ? bag.find((s) => ungraded(s.id) === worked.item)?.id : undefined;
  if (bar && a.weapon && removeItem(bag, bar, 1)) a.weapon = mended(a.weapon);
  if (plan && typeof plan !== 'string' && bind(ctx, e, plan, misfireChance(content, r, e, plan.strength))) return;
  if (r.makes.hull) {
    const left = patchHull(ctx, e, r.makes.hull);
    a.sheet.skills[r.skill].xp += r.seconds * content.rules.crafting.xp;
    ctx.emit({ type: 'crafted', entity: e.id, recipe: w.recipe, x: e.pos.x, y: e.pos.y });
    // On with the next load while there is more to mend and something to mend it with.
    if (left && !craftProblem(content, e, w.recipe, pulled(ctx, e)?.stored, share)) a.working = { ...w, t: 0 };
    else tell(left ? 'There is more to mend, but you have nothing left to mend it with.' : 'That is the last of it. She is sound again.');
    return;
  }
  const piece = placesInWorld(r);
  const made = piece ? pieceOf(w.recipe) : madeItem(content, r, e, ctx.rng, r.grade ? aidFor(ctx, e, r, w.inputs ?? meanGrade(content, taken)).at + (e.npc ? wealthStep(content, wealthRound(ctx.state, content, e)) : 0) : 0);
  // Bread baked for a short larder goes in the bag: food past their own is carried to the store by hand (sim/ai/chores.ts).
  if (made) addItem(buyer && !buyer.dead ? bagOf(buyer) : e.npc && !(isFood(content, made) && larderShort(ctx, e)) ? e.npc.stock : bag, made, r.makes.count ?? 1);
  if (buyer?.player && made) ctx.emit({ type: 'notice', player: buyer.id, text: `${e.npc?.name ?? 'The crafter'} has finished your ${(itemDef(content, made)?.name ?? r.name).toLowerCase()}; it is in your pack.`, moment: 'ready' });
  a.sheet.skills[r.skill].xp += r.seconds * content.rules.crafting.xp;
  ctx.emit({ type: 'crafted', entity: e.id, recipe: w.recipe, x: e.pos.x, y: e.pos.y });
  const done = piece ? `Your ${r.name.toLowerCase()} is ready. Hold it, look where it goes and click to place it.` : `You made ${made ? (itemDef(content, made)?.name ?? r.name).toLowerCase() : r.name.toLowerCase()}.`;
  tell(r.mend ? 'You mend it.' : plan ? 'It sinks into the piece and glows.' : done);
}

/** Spends the rune and the shards (one went with the inputs) and binds them; a misfire bursts the rune's element around you instead, and the other shards stay whole. */
function bind(ctx: SimContext, e: Entity, plan: EnchantPlan, misfire: number): boolean {
  const bag = bagOf(e);
  removeItem(bag, plan.rune, 1);
  if (!ctx.rng.chance(misfire)) {
    for (let n = plan.shards - 1; n > 0; n--) {
      const s = bag.find((x) => itemDef(ctx.content, x.id)?.tags?.includes('shard'));
      if (s) removeItem(bag, s.id, 1);
    }
    if (e.actor) e.actor.weapon = plan.id;
    const more = Math.min(plan.bunch - 1, bag.find((s) => s.id === plan.held)?.count ?? 0);
    if (more > 0 && removeItem(bag, plan.held, more)) addItem(bag, plan.id, more);
    return false;
  }
  const en = ctx.content.gear.enchants[plan.enchant];
  const radius = ctx.content.rules.crafting.misfire.radius;
  const grow = 1 + ctx.content.rules.crafting.misfire.burst * plan.shards;
  const burst = (en?.hit ?? []).map((f) => ('amount' in f ? { ...f, amount: f.amount * grow } : f)) as Effect[];
  ctx.state.queues.effects.push({ target: { kind: 'area', x: e.pos.x, y: e.pos.y, z: e.z, radius }, effects: burst.length ? burst : [{ type: 'damage', amount: 8, kind: 'magic' }], source: e.id, from: null });
  if (e.player) ctx.emit({ type: 'notice', player: e.id, text: plan.shards > 1 ? 'The binding slips: it bursts in your hands, but the other crystals are whole.' : 'The binding slips: it bursts in your hands.' });
  return true;
}

/** A crafter at their workplace keeps `make.keep` of each thing they make on the rack, worked from the goods there; out of goods, they stop. */
export function crafterWork(ctx: SimContext, e: Entity): void {
  const mk = e.npc && e.actor && !e.actor.working ? ctx.content.roles[e.npc.role]?.trade?.make : undefined;
  if (!mk || !e.npc || !e.actor) return;
  // What the rack lacks they fetch from their place's store by hand first (sim/ai/chores.ts).
  const rack = e.npc.stock;
  for (const id of mk.recipes) {
    const r = ctx.content.recipes[id];
    const o = r?.at ? stationNear(ctx, e, r.at) : undefined;
    if (!r || (r.at && !o) || (r.heat && !nearFire(ctx, e)) || (madeCount(ctx.content, rack, r, id) >= mk.keep && !(r.makes.item && isFood(ctx.content, r.makes.item) && larderShort(ctx, e)))) continue;
    if (shortOf(ctx.content, rack, r)) continue;
    const inputs = meanGrade(ctx.content, takeInputs(ctx.content, rack, r));
    if (o) e.angle = Math.atan2(o.pos.y - e.pos.y, o.pos.x - e.pos.x);
    e.actor.working = { recipe: id, t: 0, x: e.pos.x, y: e.pos.y, hp: e.hp, inputs };
    return;
  }
}

/** Their place's nearest store has room for more food. */
function larderShort(ctx: SimContext, e: Entity): boolean {
  const { state, content } = ctx;
  if (!e.npc || e.npc.realm) return false;
  const s = storeNear(state, content, e.npc.locationId, e.pos.x, e.pos.y, true);
  return !!s && foodIn(content, s.stored ?? []) < roomIn(content, s);
}
