// Crafts: stations taken, fed and worked, and each craft moved through air (flying.ts) or water (floating.ts) by what they say
import { handle, holdOf } from '../handling';
import type { CraftDef, Entity, InputSnapshot, SimContext, SimSystem, StationAxis, StationDef } from '../../types';
import { bagOf, countItem, removeItem } from '../../types';
import { aName, itemDef, thingDef } from '../../content';
import { craftMotion } from './craftMotion';
import { fitOut, warmHulls } from './craftBuild';
import { haulIn, holdChains, letGo } from './tether';
import { answer } from './calls';
import { fly } from './flying';
import { floatOn } from './floating';
import { useMooring } from './mooring';
import { mend } from './craftMend';
import { bump, rammed } from './bumping';
import { derelicts } from './derelict';
import { drawNets } from './netting';
import { crewSail } from './seaHelm';

/**
 * A craft (an airship, a boat) goes by whatever its stations say: each station writes one named channel, the craft's
 * definition says what each channel does. A manned lever follows its worker's movement keys and eases back to the
 * middle when they let go; left alone it stays where it was set. Fuel burns only while the craft flies under its own power.
 */
export const craftSystem: SimSystem = (ctx: SimContext) => {
  const { state, content } = ctx;
  warmHulls(ctx);
  for (const u of state.queues.use) {
    const pl = state.entities.get(u.player);
    const p = pl?.player;
    if (!pl || !p) continue;
    if (p.station != null) {
      leaveStation(ctx, pl);
      continue;
    }
    const t = u.entity !== null ? state.entities.get(u.entity) : undefined;
    if (t && thingDef(content, t.def).moors) {
      useMooring(ctx, pl, t);
      continue;
    }
    const st = t ? thingDef(content, t.def).station : undefined;
    if (!t || !st || !t.control) continue;
    if (st.feed) feed(ctx, pl, t, st);
    else if (st.mends) mend(ctx, pl, t, st);
    else if (st.lets) letGo(ctx, pl, t, st.lets);
    else if (t.control.by !== null && state.entities.get(t.control.by)?.player?.station === t.id) ctx.emit({ type: 'notice', player: pl.id, text: 'Someone is already there.' });
    else {
      handle(ctx, pl, 'grip', holdOf(pl, t, thingDef(content, t.def).body, 0.8), { thing: t.id });
      t.control.by = pl.id;
      p.station = t.id;
      ctx.emit({ type: 'station', entity: pl.id, station: t.id, act: 'take' });
      if (state.entities.get(t.ride?.craft ?? -1)?.craft?.moor && st.channel !== 'bail') ctx.emit({ type: 'notice', player: pl.id, text: 'She is tied up. Cast off at the mooring post first.' });
    }
  }
  for (const call of state.queues.calls) answer(ctx, call);
  // Struck down, you let go of what you worked: or you would wake "somewhere safe" and be drawn straight back to the helm.
  for (const id of Object.values(state.players)) {
    const pl = state.entities.get(id);
    if ((pl?.player?.downed ?? 0) > 0) leaveStation(ctx, pl as Entity);
  }
  // Every station aboard each craft, found in one walk over everything (not one walk per craft).
  // (One that went to sleep with its harbour this very tick is no longer here to fit out.)
  const crafts = ctx.query.lively().filter((e) => e.craft && !e.dead && state.entities.has(e.id));
  for (const e of crafts) {
    const cd = e.craft?.bare ? thingDef(content, e.def).craft : undefined;
    if (cd) fitOut(ctx, e, cd);
  }
  const posts = new Map<number, Entity[]>();
  if (crafts.length > 0) {
    for (const o of state.entities.values()) {
      if (!o.ride || !o.control) continue;
      const l = posts.get(o.ride.craft);
      if (l) l.push(o);
      else posts.set(o.ride.craft, [o]);
    }
  }
  for (const e of crafts) {
    const cd = thingDef(content, e.def).craft;
    if (cd) step(ctx, e, cd, posts.get(e.id) ?? []);
  }
  derelicts(ctx);
  bump(ctx, crafts);
  rammed(ctx, crafts);
  drawNets(ctx, crafts);
  holdChains(ctx);
  craftMotion(ctx);
};

/** One craft for one tick: hands on its levers first (a helm reaches the levers it works), then what its channels say moves it through air or water. */
function step(ctx: SimContext, e: Entity, cd: CraftDef, posts: readonly Entity[]): void {
  const { state, content } = ctx;
  const c = e.craft;
  if (!c) return;
  for (const o of posts) {
    const st = thingDef(content, o.def).station;
    if (st?.axis && o.control) work(ctx, state.entities.get(o.control.by ?? -1), o, st, ctx.dt, c, posts);
  }
  // A crew setting down on ground that is loaded reads it too, and one at sea its water (else it hangs, held where it was, just past a traveller's reach).
  const near = (!!c.course && (!!cd.float || (c.course.land && ctx.tiles.loaded(e.pos.x, e.pos.y)))) || Object.values(state.players).some((id) => {
    const p = state.entities.get(id);
    return !!p && Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) < content.rules.awake;
  });
  const get = (channel: string): number => {
    let v = 0;
    for (const o of posts) if (o.control && thingDef(content, o.def).station?.channel === channel) v += o.control.v;
    return Math.max(-1, Math.min(1, v));
  };
  if (cd.flight) fly(ctx, e, cd, cd.flight, posts, near, get);
  else if (cd.float) {
    crewSail(ctx, e, cd, cd.float, posts);
    floatOn(ctx, e, cd, cd.float, get, near);
  }
  if (cd.weigh && get(cd.weigh) > 0.95) haulIn(ctx, e);
}

function leaveStation(ctx: SimContext, pl: Entity): void {
  const p = pl.player;
  if (!p || p.station == null) return;
  const t = ctx.state.entities.get(p.station);
  if (t?.control && t.control.by === pl.id) t.control.by = null;
  ctx.emit({ type: 'station', entity: pl.id, station: p.station, act: 'leave' });
  p.station = null;
}

function feed(ctx: SimContext, pl: Entity, t: Entity, st: StationDef): void {
  const f = st.feed;
  if (!f || !t.control) return;
  const name = itemDef(ctx.content, f.item)?.name.toLowerCase() ?? f.item;
  if (countItem(bagOf(pl), f.item) === 0) ctx.emit({ type: 'notice', player: pl.id, text: `It needs ${aName(name)}, and you have none.` });
  else if (t.control.v > f.max - f.amount / 2) ctx.emit({ type: 'notice', player: pl.id, text: `The ${thingDef(ctx.content, t.def).name} is full.` });
  else {
    handle(ctx, pl, 'lay', holdOf(pl, t, thingDef(ctx.content, t.def).body, 0.7), { item: f.item, thing: t.id });
    removeItem(bagOf(pl), f.item, 1);
    t.control.v = Math.min(f.max, t.control.v + f.amount);
    ctx.emit({ type: 'station', entity: pl.id, station: t.id, act: 'feed' });
    ctx.emit({ type: 'notice', player: pl.id, text: `The ${name} melts into the ${thingDef(ctx.content, t.def).name}.` });
  }
}

/** How hard the keys of one axis are pushed: W/S, A/D, or Space (up) and Shift (down). */
function pushOf(input: InputSnapshot, axis: StationAxis): number {
  if (axis === 'forward') return input.forward;
  if (axis === 'strafe') return input.strafe;
  return input.jumpHeld ? 1 : input.sprint ? -1 : 0;
}

/** A lever's value moved by a push (or eased back toward the middle when let be); any push ends a call. */
function nudge(ctl: { v: number }, push: number, rate: number, decay: number, low: number, dt: number, c: { goal: unknown }): void {
  if (Math.abs(push) > 0.1) {
    ctl.v += push * rate * dt;
    c.goal = null;
  } else ctl.v -= Math.sign(ctl.v) * Math.min(Math.abs(ctl.v), decay * dt);
  ctl.v = Math.max(low, Math.min(1, ctl.v));
}

/**
 * A manned lever follows its worker's keys and eases back to the middle when they let go; taking it over ends a call.
 * A station that `works` others (the helm) moves their levers too, by other keys, unless someone stands at them.
 */
function work(ctx: SimContext, pl: Entity | undefined, o: Entity, st: StationDef, dt: number, c: { goal: unknown }, posts: readonly Entity[]): void {
  const ctl = o.control;
  if (!ctl || !st.axis) return;
  // A crew member keeps it: their helm (crewHelm) sets the levers.
  if (pl?.crew && !pl.player && !pl.dead) return;
  if (!pl || pl.dead || pl.player?.station !== o.id) {
    ctl.by = null;
    return;
  }
  const input = pl.player.input;
  const push = pushOf(input, st.axis);
  // Heavy work (oars, a bailer) takes it out of them; spent, they can only half pull.
  const sheet = pl.actor?.sheet;
  if (st.toil && sheet) {
    sheet.stamina = Math.max(0, sheet.stamina - Math.abs(ctl.v) * st.toil * dt);
    if (sheet.stamina <= 1) ctl.v = Math.max(-0.4, Math.min(0.4, ctl.v));
  }
  nudge(ctl, push, st.rate ?? 1, st.decay ?? 1, st.low ?? -1, dt, c);
  for (const w of st.works ?? []) {
    const t = posts.find((q) => q !== o && q.control && thingDef(ctx.content, q.def).station?.channel === w.channel);
    const tc = t?.control;
    if (!tc || (tc.by !== null && tc.by !== pl.id && ctx.state.entities.get(tc.by)?.player?.station === t?.id)) continue;
    nudge(tc, pushOf(input, w.axis), w.rate, w.decay ?? 0, w.low ?? -1, dt, c);
  }
}
