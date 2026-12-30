// Folk seeing to trouble in their own place (ai.tend, set by sim/places/aftermath.ts): fires put out, noises looked into, their dead buried, burnt walls mended
import type { BehaviourDef, SimContext } from '../../types';
import { GROUND_Z, addItem, countItem, removeItem } from '../../types';
import { fillText, handTaken, thingDef } from '../../content';
import { strikeBell } from '../bells';
import { storeNear } from '../stores';
import { act, embrace } from '../acting';
import { mournersTo } from '../gathering';
import { graveGoods, graveOf, layFlowers, layGrave } from '../graves';
import { bookHere } from '../homes';
import { helpUp } from '../rescue';
import { emptyHand, takeInHand } from './chores';
import { drawWater, dampen } from './bucketLine';
import { openStore, takeTool } from './storeHands';
import { type Senses, go, goVia } from './senses';
import { seize } from './captive';

/**
 * A job past its time is dropped whatever they are doing (checked at every think, not only when seeing to it comes first:
 * while one is on they neither eat from the store, sleep nor work, and a pressing need comes before it for good).
 */
export function lapse(s: Senses): void {
  const { me, ctx } = s;
  const t = me.ai.tend;
  if (!t || (ctx.state.tick < t.until && (t.job === 'perform' || t.job === 'rescue' || me.npc?.locationId === t.place))) return;
  delete me.ai.tend;
  if ((t.got && !t.words) || t.job === 'douse') emptyHand(ctx, me);
}

/**
 * Goes to the spot and does the job there (rules.after):
 * - douse: with a bucket, fills it at the nearest well or water and flings it over the fire, again and again; without one,
 *   heaps earth on the nearest burning spot; moves on to the next within `douse.reach` cells until none is left (bucketLine.ts);
 * - look: stands and looks `look.ticks`;
 * - ring: strikes the bell `from` till `n` strokes are done, crying the alarm (or, telling the `hour`, saying nothing);
 * - bury: looks at the body first, then digs `bury.dig` ticks at the grave spot (a shovel in hand if they have one) and lays the grave (tile `bury.grave`) as the kin gather;
 * - mend: fetches what it takes (a plank) from the store (or the fallen piece) `from` in hand, works `mend.work` ticks, then puts back what stood
 *   there; sow is the same for a burnt or reaped field with seed grain in hand (the ground it puts back grows on by itself);
 * - gather: stolen goods lying about after a raid are picked up at `from` and carried back to the store;
 * - perform: a travelling player plays where they stand, turning to the crowd, now and then calling out;
 * - watch: stands at their own spot in the room round a show (sim/stage.ts), facing it, and cheers once;
 * - mourn: stands at their spot by a grave, facing it, now and then saying a word aloud;
 * - flowers: picks some in bloom (`x`, `y`) by hand, takes them to a grave (`gx`, `gy`), lays them there and stands by it a while;
 * - rescue: runs to a traveller struck down, kneels and gets them up (sim/rescue.ts);
 * - meet: two people go to each other and hold each other (a wedding, good news).
 * - shelter: a raid is on: indoors at a run, and down low till it is over;
 * - seize: the watch goes to someone who gave up, ties them and takes them to the post (captive.ts).
 * A fight comes first (hurt, or a foe close by); the job is dropped at `until` whatever came of it.
 */
export function tend(s: Senses, _b: Extract<BehaviourDef, { do: 'tend' }>): boolean {
  const { me, ctx } = s;
  const t = me.ai.tend;
  if (!t) return false;
  const tick = ctx.state.tick;
  // Those who go for foes on sight (the watch) drop it for one further off than folk who would rather not.
  const wary = me.ai.likes?.hunt ? 25 : 6;
  if (s.seen.some((o) => !o.e.ai?.yielded && !o.e.ai?.bound && (o.provoked || (o.feeling < ctx.content.stances.cold && o.d < wary)))) return false;
  if (t.job === 'seize') return seize(s, t);
  if (t.job === 'shelter') return shelter(s, t);
  const A = ctx.content.rules.after;
  const W = ctx.content.talk.after;
  const digging = t.job === 'bury' && t.at !== undefined && tick - t.at >= A.look.ticks && t.gx !== undefined && t.gy !== undefined;
  const to = digging ? { x: (t.gx ?? 0) + 0.5, y: (t.gy ?? 0) + 0.5 } : { x: t.x + 0.5, y: t.y + 0.5 };
  if (t.job === 'perform' || t.job === 'watch') return show(s, t);
  if (t.job === 'mourn') return mourn(s, t);
  if (t.job === 'flowers') return flowers(s, t);
  if (t.job === 'meet') return meet(s, t);
  if (t.job === 'rescue') return rescue(s, t);
  if (t.job === 'douse') {
    const to = drawWater(s, t);
    if (to) return true;
  }
  if (t.job === 'gather' && t.got && t.item && me.actor.weapon !== t.item && countItem(me.actor.inventory, t.item) < 1) {
    delete me.ai.tend;
    return false;
  }
  // What the job takes (seed grain, a plank) is fetched from the store first and carried there in hand.
  if (t.item && t.from !== undefined && !t.got) {
    const st = ctx.state.entities.get(t.from);
    const has = st?.item?.id === t.item ? st.item.count : countItem(st?.stored ?? [], t.item);
    if (!st || st.dead || has < 1) {
      delete me.ai.tend;
      return false;
    }
    if (Math.hypot(st.pos.x - me.pos.x, st.pos.y - me.pos.y) > thingDef(ctx.content, st.def).body.radius + 1.1) return goVia(s, 'goto', { x: st.pos.x, y: st.pos.y });
    const n = t.job === 'gather' ? has : 1;
    if (!st.item) removeItem(st.stored ?? [], t.item, n);
    else if ((st.item.count -= n) < 1) st.dead = true;
    openStore(s, st);
    addItem(me.actor.inventory, t.item, n);
    t.n = n;
    takeInHand(ctx, me, t.item);
    t.got = true;
  }
  const near = t.job === 'douse' ? A.douse.near : A.look.near;
  const d = Math.hypot(to.x - me.pos.x, to.y - me.pos.y);
  if (d > near) return goVia(s, t.job === 'douse' ? 'run' : 'goto', to);
  me.angle = Math.atan2(to.y - me.pos.y, to.x - me.pos.x);
  const say = (lines: readonly string[]): void => {
    if (t.said || !lines.length) return;
    t.said = true;
    ctx.emit({ type: 'say', speaker: me.id, text: fillText(lines[me.id % lines.length] ?? '', { name: t.name ?? '' }) });
  };
  switch (t.job) {
    case 'douse': {
      const f = burningNear(ctx, t.x, t.y, t.z, A.douse.reach, me.pos.x, me.pos.y);
      if (!f) break;
      say(W.douse);
      [t.x, t.y, t.z] = [f.x, f.y, f.z];
      dampen(s, f);
      return go(s, 'idle', null);
    }
    case 'look':
      t.at ??= tick;
      say(W.look);
      if (tick - t.at < A.look.ticks) return go(s, 'idle', null);
      break;
    case 'ring': {
      const bell = ctx.state.entities.get(t.from ?? -1);
      if (!bell || bell.dead || (t.n ?? 0) <= 0) break;
      if (!t.hour) say(W.ring);
      if (t.at === undefined || tick - t.at >= A.ring.every) {
        t.at = tick;
        t.n = (t.n ?? 1) - 1;
        strikeBell(ctx, bell, me, !t.hour);
      }
      act(ctx.state, me, t.stance ?? 'haul', 1.5);
      return go(s, 'idle', null);
    }
    case 'bury': {
      t.at ??= tick;
      if (!digging) {
        say(W.body);
        if (tick - t.at > A.look.ticks / 2) graveGoods(ctx, me, ctx.state.locations[t.place] && bookHere(ctx.state, ctx.content, ctx.state.locations[t.place]!), t.name ?? '', t.x, t.y);
        return go(s, 'idle', null);
      }
      t.dug ??= tick;
      if (tick - t.dug < A.bury.dig) {
        takeTool(ctx, me, 'dig');
        act(ctx.state, me, 'dig', 2);
        if (!t.got && (t.got = true)) mournersTo(ctx, t.place, t.name ?? '', t.gx ?? 0, t.gy ?? 0);
        return go(s, 'idle', null);
      }
      emptyHand(ctx, me);
      const loc = ctx.state.locations[t.place];
      layGrave(ctx, t.gx ?? 0, t.gy ?? 0, loc && graveOf(ctx, bookHere(ctx.state, ctx.content, loc), t.name ?? ''));
      delete t.said;
      say(W.bury);
      ctx.state.queues.places.push({ place: t.place, what: 'buried', by: t.name ?? '' });
      break;
    }
    case 'gather': {
      const st = storeNear(ctx.state, ctx.content, t.place, t.x, t.y, true);
      if (!st?.stored || !t.item) break;
      const left = (t.n ?? 1) - (me.actor.weapon === t.item ? 1 : 0);
      const n = (removeItem(me.actor.inventory, t.item, left) ? left : 0) + ((t.n ?? 1) - left);
      if (me.actor.weapon === t.item) me.actor.weapon = null;
      emptyHand(ctx, me);
      openStore(s, st);
      addItem(st.stored, t.item, n);
      ctx.emit({ type: 'returned', entity: me.id, place: t.place, item: t.item, count: n, x: st.pos.x, y: st.pos.y, z: st.z });
      break;
    }
    case 'sow':
    case 'mend': {
      // Not where it would wall itself (or anyone) in.
      if (d < 0.9) return go(s, 'goto', { x: to.x + ((me.pos.x - to.x) / (d || 1)) * 1.5, y: to.y + ((me.pos.y - to.y) / (d || 1)) * 1.5 });
      t.at ??= tick;
      if (tick - t.at < A.mend.work) {
        act(ctx.state, me, t.job === 'sow' ? 'sow' : 'hammer', 1.5, t.job === 'sow' ? undefined : ctx.content.tiles[t.tile ?? 0]?.material);
        return go(s, 'idle', null);
      }
      if (ctx.query.near(to.x, to.y, 0.8).some((o) => o.actor && !o.dead && o.z < t.z + 1 && o.z + 1.6 > t.z)) return go(s, 'idle', null);
      if (ctx.matter.kind(t.x, t.y, t.z) === -1 || t.z === GROUND_Z) ctx.matter.restore(t.x, t.y, t.z, t.shape ?? 0, t.tile ?? 0);
      // Sown or built in: what was carried for it is used up.
      if (t.got && t.item && me.actor.weapon === t.item) {
        me.actor.weapon = null;
        emptyHand(ctx, me);
      }
      say(t.job === 'sow' ? W.sow : W.mend);
      break;
    }
  }
  if (t.job === 'douse') emptyHand(ctx, me);
  delete me.ai.tend;
  return go(s, 'idle', null);
}

/** Home at a run, then crouched and quiet with the walls round them. */
function shelter(s: Senses, t: NonNullable<Senses['me']['ai']['tend']>): boolean {
  const { me, ctx } = s;
  if (!t.said) {
    t.said = true;
    const lines = ctx.content.talk.after.shelter;
    if (me.id % 3 === 0) ctx.emit({ type: 'say', speaker: me.id, text: lines[ctx.rng.int(lines.length)] ?? '' });
  }
  if (Math.hypot(t.x - me.pos.x, t.y - me.pos.y) > 1.2 && !(me.ai.balk && Math.hypot(t.x - me.pos.x, t.y - me.pos.y) < 3)) return goVia(s, 'run', { x: t.x, y: t.y });
  me.actor.crouch = true;
  return go(s, 'idle', null);
}

/** Playing to a crowd, or watching one: to their own spot in the room, then facing the show. */
function show(s: Senses, t: NonNullable<Senses['me']['ai']['tend']>): boolean {
  const { me, ctx } = s;
  const W = ctx.content.talk.after;
  // Round a pair just wed they stand in a loose ring; at a show each has a spot of their own.
  const mid = { x: t.gx ?? t.x, y: t.gy ?? t.y };
  const a = (me.id * 2.39996) % (Math.PI * 2);
  const r = 2.2 + (((me.id * 7) % 10) / 10) * 3;
  const own = t.job === 'perform' || t.gx !== undefined;
  const to = own ? { x: t.x, y: t.y } : { x: t.x + Math.cos(a) * r, y: t.y + Math.sin(a) * r };
  if (Math.hypot(to.x - me.pos.x, to.y - me.pos.y) > (own ? 1.2 : 2.2)) return goVia(s, 'goto', to, own ? t.z : undefined);
  // Performers turn among the crowd; watchers face the players.
  me.angle = t.job === 'watch' ? Math.atan2(mid.y - me.pos.y, mid.x - me.pos.x) : (ctx.state.tick / 60 + me.id) % (Math.PI * 2);
  // Clapping comes and goes round the room; a player with no instrument dances.
  if (t.job === 'perform' ? !me.actor.playing : (ctx.state.tick + me.id * 37) % 240 < 150) act(ctx.state, me, t.stance ?? (t.job === 'perform' ? 'jig' : 'clap'), 1.5);
  const lines = t.words ? W[t.words] : t.job === 'watch' ? W.cheer : W.perform;
  if (t.words) stoodBy(s, t, t.words);
  if (t.job === 'perform' ? ctx.state.tick % 400 === me.id % 400 : !t.said) {
    t.said = true;
    if (lines.length) ctx.emit({ type: 'say', speaker: me.id, text: lines[(me.id + Math.floor(ctx.state.tick / 400)) % lines.length] ?? '' });
  }
  return go(s, 'idle', null);
}

/** By a grave: to their spot (`x`, `y`), then facing it (`gx`, `gy`), saying a word aloud now and then. */
function mourn(s: Senses, t: NonNullable<Senses['me']['ai']['tend']>): boolean {
  const { me, ctx } = s;
  const d = Math.hypot(t.x - me.pos.x, t.y - me.pos.y);
  // Held short of it a step away (rubble, a fallen stone): it stands where it is.
  if (d > 1 && !(d < 3 && me.ai.balk)) return goVia(s, 'goto', { x: t.x, y: t.y });
  me.angle = Math.atan2((t.gy ?? t.y) - me.pos.y, (t.gx ?? t.x) - me.pos.x);
  act(ctx.state, me, t.stance ?? 'mourn', 2);
  const lines = ctx.content.talk.after[t.words ?? 'mourn'];
  if (t.words) stoodBy(s, t, t.words);
  // A brain thinks only now and then: the last word's tick is kept (`at`), each speaking in their own time.
  const tick = ctx.state.tick;
  if (lines.length && (t.at === undefined ? (tick + me.id * 97) % 120 < 10 : tick - t.at >= 500 + (me.id % 7) * 40)) {
    t.at = tick;
    ctx.emit({ type: 'say', speaker: me.id, text: lines[(me.id + Math.floor(tick / 500)) % lines.length] ?? '' });
  }
  return go(s, 'idle', null);
}

/** Flowers for one of theirs: picked where they grow, carried in hand, laid by the stone. */
function flowers(s: Senses, t: NonNullable<Senses['me']['ai']['tend']>): boolean {
  const { me, ctx } = s;
  const F = ctx.content.rules.graves.flowers;
  const grave = { x: (t.gx ?? t.x) + 0.5, y: (t.gy ?? t.y) + 0.5 };
  if (me.actor.weapon !== F && countItem(me.actor.inventory, F) < 1) {
    if (Math.hypot(t.x + 0.5 - me.pos.x, t.y + 0.5 - me.pos.y) > 1.2) return goVia(s, 'goto', { x: t.x + 0.5, y: t.y + 0.5 });
    // Somebody was there first.
    if (!handTaken(ctx.tiles.info(t.x, t.y)) || t.got) {
      delete me.ai.tend;
      return false;
    }
    t.got = true;
    act(ctx.state, me, 'layDown', 1.6);
    ctx.state.queues.use.push({ player: me.id, tileX: t.x, tileY: t.y, z: GROUND_Z, entity: null });
    return go(s, 'idle', null);
  }
  takeInHand(ctx, me, F);
  if (Math.hypot(grave.x - me.pos.x, grave.y - me.pos.y) > 1.7) return goVia(s, 'goto', { x: grave.x + (me.pos.x > grave.x ? 1.2 : -1.2), y: grave.y });
  me.angle = Math.atan2(grave.y - me.pos.y, grave.x - me.pos.x);
  layFlowers(ctx, me, Math.floor(grave.x), Math.floor(grave.y));
  emptyHand(ctx, me);
  me.ai.tend = { job: 'mourn', stance: 'mourn', words: 'mourn', place: t.place, x: me.pos.x, y: me.pos.y, z: t.z, gx: grave.x, gy: grave.y, until: ctx.state.tick + 25 * 20 };
  return go(s, 'idle', null);
}

/** Two going to each other, then in each other's arms until it is time. */
function meet(s: Senses, t: NonNullable<Senses['me']['ai']['tend']>): boolean {
  const { me, ctx } = s;
  const o = ctx.state.entities.get(t.who ?? -1);
  if (!o || o.dead || o.ai?.asleep) {
    delete me.ai.tend;
    return false;
  }
  const d = Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y);
  if (d > 1.1) return goVia(s, 'goto', { x: o.pos.x, y: o.pos.y });
  embrace(ctx, me, o, 2);
  return go(s, 'idle', null);
}

/** To a traveller on the ground, and up with them. */
function rescue(s: Senses, t: NonNullable<Senses['me']['ai']['tend']>): boolean {
  const { me, ctx } = s;
  const o = ctx.state.entities.get(t.who ?? -1);
  if (o && !o.dead) {
    if (Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y) > 1.3) return goVia(s, o.player?.downed ? 'run' : 'goto', { x: o.pos.x, y: o.pos.y }, o.z);
    if (!helpUp(ctx, me, o)) return go(s, 'idle', null);
  }
  delete me.ai.tend;
  return go(s, 'idle', null);
}

/** A traveller who comes and stands with them at a grave or a wedding is thanked, and liked a little better for it by each who saw. */
function stoodBy(s: Senses, t: NonNullable<Senses['me']['ai']['tend']>, words: 'mourn' | 'wedding'): void {
  const { me, ctx } = s;
  if (t.got) return;
  const by = s.seen.find((o) => o.e.player && o.feeling >= ctx.content.stances.cold && Math.hypot(o.e.pos.x - (t.gx ?? t.x), o.e.pos.y - (t.gy ?? t.y)) < 6);
  if (!by) return;
  t.got = true;
  (me.ai.feels ??= {})[by.e.id] = Math.min(1, by.feeling + ctx.content.rules.after.rites.warms);
  const lines = ctx.content.talk.after.came[words];
  if (me.id % 3 === 0) ctx.emit({ type: 'say', speaker: me.id, text: lines[me.id % lines.length] ?? '' });
}

/** The burning spot (ground or cell) within `reach` cells of (x, y, z) nearest the one putting it out, if any. */
export function burningNear(ctx: SimContext, x: number, y: number, z: number, reach: number, fx: number, fy: number): { x: number; y: number; z: number } | undefined {
  const m = ctx.matter;
  let best: { x: number; y: number; z: number } | undefined;
  let bd = Infinity;
  const take = (cx: number, cy: number, cz: number): void => {
    if (m.get('fire', cx, cy, cz) <= 0) return;
    const dd = (cx + 0.5 - fx) ** 2 + (cy + 0.5 - fy) ** 2;
    if (dd < bd) [best, bd] = [{ x: cx, y: cy, z: cz }, dd];
  };
  const base = z === GROUND_Z ? Math.floor(ctx.tiles.ground(x + 0.5, y + 0.5)) : z;
  for (let j = -reach; j <= reach; j++) {
    for (let i = -reach; i <= reach; i++) {
      take(x + i, y + j, GROUND_Z);
      for (let k = base - 1; k <= base + 4; k++) take(x + i, y + j, k);
    }
  }
  return best;
}
