// Firewood: a home's hearth burns the logs laid on it and goes cold without them; its people keep a stack of them outside that swells in autumn and sinks through the winter
import type { Entity, ItemId, SimContext } from '../types';
import { addItem, removeItem } from '../types';
import { washed } from './surf';
import { hash3, itemDef, rainAt, skyOver, sway, thingDef, ticksPerHour, yearPhase } from '../content';

const EVERY = 200;

/** Something this fire would burn. */
export const feedsOn = (ctx: SimContext, e: Entity, item: ItemId): boolean => {
  const f = thingDef(ctx.content, e.def).feeds;
  return !!f && !!itemDef(ctx.content, item)?.tags?.includes(f.tag);
};

/** Logs in a store. */
export const woodIn = (ctx: SimContext, e: Entity): number => (e.stored ?? []).reduce((n, s) => n + (itemDef(ctx.content, s.id)?.tags?.includes('wood') && itemDef(ctx.content, s.id)?.category !== 'weapon' ? s.count : 0), 0);

/** Logs a household means to have by now: the thrifty go into winter with enough to see it out, others do not. */
export function woodDue(ctx: SimContext, stack: Entity): number {
  const W = ctx.content.rules.firewood;
  const p = yearPhase(ctx.state.weather);
  const all = W.winter * (W.thrift[0] + hash3(Math.floor(stack.pos.x), Math.floor(stack.pos.y), 57, ctx.state.seed) * (W.thrift[1] - W.thrift[0]));
  if (p >= 0.75) return Math.max(0, Math.round(all - ((p - 0.75) / 0.25) * W.winter));
  return p < 0.5 ? W.least : Math.round(W.least + ((p - 0.5) / 0.25) * (all - W.least));
}

/** The stack by a house and the hearth it feeds, about `at`. */
export function woodOf(ctx: SimContext, at: { x: number; y: number }): { stack?: Entity; hearth?: Entity } {
  const R = ctx.content.rules.firewood.reach;
  const out: { stack?: Entity; hearth?: Entity } = {};
  let [sd, hd] = [Infinity, Infinity];
  for (const e of ctx.query.near(at.x, at.y, R)) {
    if (e.dead) continue;
    const def = thingDef(ctx.content, e.def);
    const d = Math.hypot(e.pos.x - at.x, e.pos.y - at.y);
    if (def.store?.holds === 'wood' && d < sd) [out.stack, sd] = [e, d];
    if (def.feeds && d < hd) [out.hearth, hd] = [e, d];
  }
  return out;
}

/** How a store looks for what is in it (`store.shows`). */
export function showStore(ctx: SimContext, e: Entity): void {
  const shows = thingDef(ctx.content, e.def).store?.shows;
  if (!shows) return;
  const n = woodIn(ctx, e);
  const as = [...shows].reverse().find((s) => n >= s.from)?.as;
  if (as && as !== e.def) e.def = as;
}

/** An open fire burns high or low by what is on it. */
function burnAs(ctx: SimContext, e: Entity): void {
  const as = thingDef(ctx.content, e.def).feeds?.as;
  if (as) e.def = woodIn(ctx, e) > 1 ? as.full : as.low;
}

/** A fire just made has the wood it was built with on it. */
export function kindled(ctx: SimContext, e: Entity): Entity {
  const n = thingDef(ctx.content, e.def).feeds?.start;
  if (n) e.stored = [{ id: ctx.content.rules.firewood.log, count: n }];
  return e;
}

/** No wood left, or water flung on it: cold and dark till it is laid and lit again. */
export function goOut(ctx: SimContext, e: Entity): void {
  const out = thingDef(ctx.content, e.def).feeds?.out;
  if (!out || !e.stored) return;
  e.stored = [];
  e.def = out;
  ctx.emit({ type: 'fireOut', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z });
}

/** Wood laid on: it burns up, or a dead fire is lit again. */
export function lay(ctx: SimContext, hearth: Entity, item: ItemId, n: number): void {
  addItem((hearth.stored ??= []), item, n);
  const f = thingDef(ctx.content, hearth.def).feeds;
  if (f?.lit) hearth.def = f.lit;
  burnAs(ctx, hearth);
  ctx.emit({ type: 'stoked', entity: hearth.id, x: hearth.pos.x, y: hearth.pos.y, z: hearth.z });
}

/** Wood put by for a household by a traveller: whoever of it is near sees it, says so, and thinks the better of them. */
export function gaveWood(ctx: SimContext, ev: { entity: number; item: ItemId; count: number; x: number; y: number }): void {
  const W = ctx.content.rules.firewood;
  const pl = ctx.state.entities.get(ev.entity);
  if (!pl?.player || !itemDef(ctx.content, ev.item)?.tags?.includes('wood')) return;
  if (!ctx.query.near(ev.x, ev.y, 1).some((e) => thingDef(ctx.content, e.def).store?.holds === 'wood' || thingDef(ctx.content, e.def).feeds)) return;
  let told = false;
  for (const o of ctx.query.near(ev.x, ev.y, W.near)) {
    if (!o.npc || !o.ai || o.dead || o.ai.asleep || Math.hypot(o.npc.home.x - ev.x, o.npc.home.y - ev.y) > W.reach) continue;
    sway(ctx.state.factions, ctx.content.rules.people.remember, o, pl, Math.min(W.warms * 5, W.warms * ev.count));
    const lines = ctx.content.talk.after.wood;
    if (!told) ctx.emit({ type: 'say', speaker: o.id, text: lines[(o.id + ctx.state.tick) % lines.length] ?? '' });
    told = true;
  }
}

/** The stack a house with a hearth keeps, as high as the day of the year has it, an axe left in it. */
export function stackFor(ctx: SimContext, hearth: Entity, stack: Entity): void {
  const W = ctx.content.rules.firewood;
  stack.stored = [{ id: W.axe, count: 1 }];
  const n = woodDue(ctx, stack);
  if (n > 0) addItem(stack.stored, W.log, n);
  showStore(ctx, stack);
  hearth.stored = n > 0 ? [{ id: W.log, count: W.fire }] : [];
}

/**
 * Fires eat their wood by the hour, faster in the cold; one out of wood goes cold. Only a fire someone feeds (`stored`)
 * can: a place's great hearths are kept by it. Stacks whose place slept are as high as their people would have them.
 */
export function burnWood(ctx: SimContext): void {
  const { state, content } = ctx;
  if (state.tick % EVERY !== 0) return;
  const W = content.rules.firewood;
  const tph = ticksPerHour(content);
  for (const e of state.entities.values()) {
    const def = thingDef(content, e.def);
    if (def.store?.shows) {
      const gone = (state.tick - (e.seen ?? state.tick)) / tph;
      e.seen = state.tick;
      if (gone > 6 && e.site !== undefined && e.stored) {
        const by = woodDue(ctx, e) - woodIn(ctx, e);
        if (by > 0) addItem(e.stored, W.log, by);
        else if (by < 0) removeItem(e.stored, W.log, -by);
      }
      showStore(ctx, e);
    }
    if (!def.feeds?.out || !e.stored) continue;
    // One laid on the beach below the tide's reach is put out by the next big wave.
    if (def.feeds.as && e.stored.length && e.z < 3 && washed(ctx, e.pos.x, e.pos.y)) {
      goOut(ctx, e);
      continue;
    }
    // An open fire burns by its own hours, faster with rain on it.
    const wet = !!def.feeds.as && skyOver(content, state.realm) && state.volume.openSky(e.pos.x, e.pos.y, e.z + 1) && rainAt(content.sky, state.weather, e.pos.x, e.pos.y, e.z) > 0.3;
    const every = Math.round(tph * (def.feeds.hours ? def.feeds.hours / (wet ? content.rules.camp.rain : 1) : yearPhase(state.weather) >= 0.75 ? W.hours[0] : W.hours[1]));
    const at = state.tick + e.id * 977;
    if (Math.floor(at / every) === Math.floor((at - EVERY) / every)) continue;
    const s = e.stored[0];
    if (s && --s.count <= 0) e.stored.shift();
    if (e.stored.length) burnAs(ctx, e);
    else goOut(ctx, e);
  }
}
