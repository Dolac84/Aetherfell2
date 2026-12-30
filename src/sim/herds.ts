// Wild herds as real numbers: each stretch of land keeps how many of each wild kind live there; kills and hunts thin it, it grows back over days
import type { HabitatDef, RealmId, SimContext, ThingId } from '../types';
import { TICK_RATE } from '../types';
import { hash3 } from '../content';

/** The row of a kind so rare that few stretches hold any, if it has one. */
const SURFACE: readonly RealmId[] = ['overworld'];

const rowOf = (ctx: SimContext, thing: ThingId, realm: RealmId): HabitatDef | undefined => ctx.content.habitats.find((h) => h.haunts && h.thing === thing && (h.realm ?? 'overworld') === realm);

function keyOf(ctx: SimContext, thing: ThingId, x: number, y: number, realm: RealmId): string {
  const S = rowOf(ctx, thing, realm)?.haunts?.size ?? ctx.content.rules.herds.size;
  return `${realm}|${thing}|${Math.floor(x / S)}|${Math.floor(y / S)}`;
}

/** How many a full stretch holds: the most that ever hang about a traveller at once, `per` times over. */
function fullOf(ctx: SimContext, thing: ThingId, realm: RealmId, x: number, y: number): number {
  const school = ctx.content.fish[thing];
  if (school) return (school.realms ?? SURFACE).includes(realm) ? school.stock : 0;
  const rare = rowOf(ctx, thing, realm)?.haunts;
  if (rare) return hash3(ctx.state.seed + 661, Math.floor(x / rare.size), Math.floor(y / rare.size), thing.length * 31 + thing.charCodeAt(0)) < rare.share ? rare.stock : 0;
  let most = 0;
  for (const h of ctx.content.habitats as readonly HabitatDef[]) if (h.thing === thing && (h.realm ?? 'overworld') === realm) most = Math.max(most, h.day, h.night);
  return most * ctx.content.rules.herds.per;
}

/** What a count set down a while ago has come to since, towards `full`. */
function regrown(ctx: SimContext, thing: ThingId, realm: RealmId, was: readonly [number, number], full: number): number {
  const day = ctx.content.rules.day.minutes * 60 * TICK_RATE;
  return was[0] + ((ctx.state.tick - was[1]) / (day * (rowOf(ctx, thing, realm)?.haunts?.regrow ?? ctx.content.rules.herds.regrow))) * full;
}

/** 0..1 how full of `thing` the stretch round (x, y) is, on its own account (1 where none ever live there to count). */
function plenty(ctx: SimContext, thing: ThingId, realm: RealmId, x: number, y: number): number {
  const full = fullOf(ctx, thing, realm, x, y);
  const was = ctx.state.herds?.[keyOf(ctx, thing, x, y, realm)];
  return full > 0 && was ? Math.min(1, regrown(ctx, thing, realm, was, full) / full) : 1;
}

/** Many kinds live on others, or are held down by them (`needs`, `hunted`): how much of its usual number a stretch can hold as things stand, 0.25..1.5. */
function room(ctx: SimContext, thing: ThingId, realm: RealmId, x: number, y: number): number {
  const mean = (of: readonly ThingId[]): number => of.reduce((a, t) => a + plenty(ctx, t, realm, x, y), 0) / of.length;
  let k = 1;
  for (const h of ctx.content.habitats) {
    if (h.thing !== thing || (h.realm ?? 'overworld') !== realm) continue;
    if (h.needs?.length) k *= 0.25 + 0.75 * mean(h.needs);
    if (h.hunted?.length) k *= 1.5 - 0.5 * mean(h.hunted);
    if (k !== 1) break;
  }
  return k;
}

/** How many live there now against how many usually do (over 1: nothing keeps them down). */
export function herdShare(ctx: SimContext, thing: ThingId, x: number, y: number, realm: RealmId = ctx.state.realm): number {
  const usual = fullOf(ctx, thing, realm, x, y);
  return usual > 0 ? herdLeft(ctx, thing, x, y, realm) / usual : 0;
}

/** The count of `thing` living in the stretch round (x, y), grown back for the time since it was last counted. */
export function herdLeft(ctx: SimContext, thing: ThingId, x: number, y: number, realm: RealmId = ctx.state.realm): number {
  const full = fullOf(ctx, thing, realm, x, y) * room(ctx, thing, realm, x, y);
  if (full <= 0) return 0;
  const herds = (ctx.state.herds ??= {});
  const k = keyOf(ctx, thing, x, y, realm);
  const was = herds[k];
  const tick = ctx.state.tick;
  if (!was) return full;
  const n = Math.min(full, regrown(ctx, thing, realm, was, full));
  // A full stretch is what the seed gives anyway: no need to keep it.
  if (n >= full) delete herds[k];
  else herds[k] = [n, tick];
  return n;
}

/** `n` of them leave the stretch's count (come out into the live world, or are taken by a hunter far away); negative gives back. */
export function herdTake(ctx: SimContext, thing: ThingId, x: number, y: number, n: number, realm: RealmId = ctx.state.realm): void {
  const left = herdLeft(ctx, thing, x, y, realm);
  const full = fullOf(ctx, thing, realm, x, y) * room(ctx, thing, realm, x, y);
  if (full <= 0) return;
  const herds = (ctx.state.herds ??= {});
  const k = keyOf(ctx, thing, x, y, realm);
  herds[k] = [Math.max(0, Math.min(full, left - n)), ctx.state.tick];
  if (herds[k][0] >= full) delete herds[k];
}

/** Whether `thing` is a wild kind that lives in herds in this realm. */
export function isHerd(ctx: SimContext, thing: ThingId, realm: RealmId = ctx.state.realm): boolean {
  return !!ctx.content.fish[thing] || ctx.content.habitats.some((h) => h.thing === thing && (h.realm ?? 'overworld') === realm);
}
