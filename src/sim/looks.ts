// How bodies come to look and pass: blood that gets on them and washes off, a side's colours worn as a guise, and who a town knows by sight
import type { Entity, LookNote, PlaceBook, SimContext } from '../types';
import { TICK_RATE } from '../types';
import { bloodOf, coloursOf, looksLike, looksOf, lookWords, marksOf, stainOn, sway, swimming, thingDef } from '../content';
import { homeBook } from './homes';
import { sees } from './witness';

/** Once a tick: blood from this tick's blows; every half second what water, rain and time take off, and whose colours are worn. */
export function looksStep(ctx: SimContext): void {
  const { state, content } = ctx;
  const B = content.seen.blood;
  for (const ev of ctx.heard) {
    if (ev.type !== 'hit' || ev.blocked || ev.parried || ev.damage <= 0) continue;
    const t = state.entities.get(ev.target);
    if (!t || !thingDef(content, t.def).bleeds) continue;
    const n = B.blow + ev.damage * B.harm + (ev.killed ? B.kill : 0);
    stain(ctx, t, ev.region ?? 'torso', n);
    const s = state.entities.get(ev.source);
    if (!s?.actor || s === t || !ev.dir || Math.hypot(s.pos.x - t.pos.x, s.pos.y - t.pos.y) > B.reach) continue;
    stain(ctx, s, 'arms', n);
    stain(ctx, s, 'torso', n * B.chest);
  }
  const every = TICK_RATE / 2;
  for (const e of ctx.query.lively()) {
    if (!e.actor || (state.tick + e.id) % every !== 0) continue;
    if (e.actor.stains) wash(ctx, e);
    if (e.worn || e.guise) dressAs(ctx, e);
  }
}

function stain(ctx: SimContext, e: Entity, region: string, n: number): void {
  if (!e.actor || !thingDef(ctx.content, e.def).wears?.includes(region)) return;
  const s = (e.actor.stains ??= {});
  const k = stainOn(e, region);
  s[k] = Math.min(1, Math.round(((s[k] ?? 0) + n) * 100) / 100);
  const keys = Object.keys(s);
  if (keys.length > 12) delete s[keys.find((x) => x !== k) ?? ''];
}

/** Water takes the blood off what is on the body, and carries it away. */
function wash(ctx: SimContext, e: Entity): void {
  const { state, content } = ctx;
  const s = e.actor?.stains;
  if (!s || !e.actor) return;
  const B = content.seen.blood;
  const surf = ctx.tiles.waterLevel(e.pos.x, e.pos.y);
  const water = e.aboard === undefined && (swimming(ctx.tiles, e.pos.x, e.pos.y, e.z) || (e.z < surf - 0.2 && ctx.tiles.ground(e.pos.x, e.pos.y) < surf));
  const rate = water ? B.water : (e.status.wet ?? 0) > 0 ? B.wet : 0;
  const had = bloodOf(content, e);
  // Time wears every stain; only what is on them is washed. Small steps are saved up, so friends are not sent a change each look.
  if (!rate && (state.tick + e.id) % (TICK_RATE * 60) !== 0) return;
  const on = new Set(Object.keys(content.gear.regions).map((r) => stainOn(e, r)));
  for (const k of Object.keys(s)) {
    s[k] = Math.round(((s[k] ?? 0) - (rate ? (on.has(k) ? rate / 2 : 0) : B.fade * 60)) * 1000) / 1000;
    if ((s[k] ?? 0) <= 0.01) delete s[k];
  }
  if (!Object.keys(s).length) delete e.actor.stains;
  if (!rate || had <= 0) return;
  if (water) state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'coat', liquid: 'blood', amount: had * B.tint }], source: null, from: null });
  ctx.emit({ type: 'rinsed', entity: e.id, clean: bloodOf(content, e) <= 0, x: e.pos.x, y: e.pos.y, z: e.z });
}

/** A side's colours put on make them one of it to its own, unless those who knew them watched it done. */
function dressAs(ctx: SimContext, e: Entity): void {
  const side = coloursOf(ctx.content, e);
  if (side === e.guise) return;
  if (side === undefined) delete e.guise;
  else {
    for (const o of ctx.query.near(e.pos.x, e.pos.y, ctx.content.seen.guise.cry)) if (o.faction === side && o.ai?.target === e.id) foundOut(ctx, o, e);
    e.guise = side;
  }
}

/** This one, and those of its side who see it, know them for no one of theirs. */
export function foundOut(ctx: SimContext, e: Entity, o: Entity): void {
  for (const f of ctx.query.near(e.pos.x, e.pos.y, ctx.content.seen.guise.cry)) {
    if (!f.ai || f.dead || f.faction !== e.faction || (f !== e && !sees(ctx, f, o.pos.x, o.pos.y, o.z + 1.2))) continue;
    sway(ctx.state.factions, ctx.content.rules.people.remember, f, o, -2);
    f.ai.think = 0;
  }
}

/** What a place's folk were told to look for: how the doer looked to whoever saw them. */
export function noteLook(ctx: SimContext, b: PlaceBook, e: Entity): LookNote {
  const n = { marks: marksOf(e), words: lookWords(ctx.content, e) };
  if (e.player) (b.looks ??= {})[e.player.name] = n;
  return n;
}

/** This one has seen that face up close, whatever it wears next. */
export function knowFace(npc: Entity, o: Entity): void {
  if (!npc.ai || npc.ai.faces?.includes(o.id)) return;
  (npc.ai.faces ??= []).push(o.id);
  if (npc.ai.faces.length > 8) npc.ai.faces.shift();
}

/** Does this person know the traveller for the one their town has a grievance with: by face, or by how they look? */
export function knownTo(ctx: SimContext, npc: Entity, pl: Entity): boolean {
  const n = homeBook(ctx.state, ctx.content, npc)?.looks?.[pl.player?.name ?? ''];
  return !n || !!npc.ai?.faces?.includes(pl.id) || (npc.ai?.feels?.[pl.id] ?? 0) < ctx.content.stances.shuns || looksLike(ctx.content, n.marks, pl);
}

/** Someone else this place is after whom `pl` looks like (their coat, their missing hand). */
export function takenFor(ctx: SimContext, b: PlaceBook | undefined, pl: Entity): string | undefined {
  for (const [name, n] of Object.entries(b?.looks ?? {})) if (name !== pl.player?.name && b?.wanted?.[name] && n.marks.length && looksLike(ctx.content, n.marks, pl)) return name;
  return undefined;
}

/** What sellers add to their price for how the buyer looks. */
export const asksFor = (ctx: SimContext, pl: Entity): number => looksOf(ctx.content, pl).reduce((n, k) => n + (ctx.content.seen.rows[k]?.asks ?? 0), 0);
