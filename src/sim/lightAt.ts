// How lit a spot is right now (0 dark .. 1 daylight), from the same light data the picture is lit by: sky, held torches, lamps, spells, anything burning
import type { Entity, LightDef, SimContext } from '../types';
import { unpackSpot } from '../types';
import { bodyOf, heldLight, isDark, isNight, spellFor, thingDef } from '../content';
import { skylightsNear } from './world/skylights';

const cache = new WeakMap<object, { tick: number; at: Map<number, number> }>();

/** The strongest light's share at (x, y, z): full at the light, nothing past its radius. Daylight under the sky is 1. */
export function lightAt(ctx: SimContext, x: number, y: number, z: number): number {
  const { content, state, tiles } = ctx;
  if (!isDark(content, state.realm, state.weather)) return 1;
  let lit = 0;
  const add = (L: LightDef | undefined, k: number, lx: number, ly: number, lz: number): void => {
    if (!L || k <= 0) return;
    const d = Math.hypot(lx - x, ly - y, lz - z);
    if (d < L.radius) lit = Math.max(lit, k * Math.min(1, Math.max(L.r, L.g, L.b)) * (1 - d / L.radius));
  };
  // Under rock, daylight or the moon's comes down through a broken roof (render/env.ts hangs the same lamp there).
  const S = content.realms[state.realm]?.lattice?.skylights;
  if (S) {
    const k = isNight(content.rules.day, state.weather) ? S.light.fill.moon : 1;
    for (const s of skylightsNear(state.seed, x, y, S.light.fill.radius)) add({ r: 1, g: 1, b: 1, radius: S.light.fill.radius, flicker: 0 }, k, s.cx, s.cy, z);
  }
  const fire = content.matterStates.fire?.light;
  const glow = content.realms[state.realm]?.glow;
  for (const e of ctx.query.near(x, y, content.rules.senses.lightReach)) {
    if (e.dead) continue;
    const d = thingDef(content, e.def);
    const L = e.projectile ? spellFor(content, e.projectile.spell)?.light : d.light ?? heldLight(content, e);
    add(L, 1, e.pos.x, e.pos.y, e.z + (L?.at ?? 1));
    if ((e.status.burning ?? 0) > 0) add(fire, 1, e.pos.x, e.pos.y, e.z + 1);
    // Where the sky is rock, every traveller carries a lamp (render/lighting.ts draws the same one).
    if (e.player) add(glow, 1, e.pos.x, e.pos.y, e.z + 1.4);
  }
  if (fire && (state.burning.size || state.volume.burningCells.size)) {
    const r = Math.ceil(fire.radius);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const f = tiles.fire(x + i, y + j);
      if (f > 0) add(fire, f / 255, Math.floor(x + i) + 0.5, Math.floor(y + j) + 0.5, tiles.ground(x + i, y + j) + 1);
    }
    for (const key of state.volume.burningCells) {
      const c = unpackSpot(key);
      const at = state.volume.placeOf(c.x, c.y, c.z);
      if (Math.abs(at.x - x) > r || Math.abs(at.y - y) > r) continue;
      add(fire, state.volume.cellGet('fire', c.x, c.y, c.z) / 255, at.x, at.y, at.z + 0.5);
    }
  }
  return lit;
}

/** How plainly a craft is lit after dark by what burns aboard her (1 by day, or with a lamp, a torch or a fire on deck; 0 all dark). */
export function hullLight(ctx: SimContext, craft: Entity): number {
  if (!isDark(ctx.content, ctx.state.realm, ctx.state.weather)) return 1;
  const size = thingDef(ctx.content, craft.def).craft?.size ?? [8, 8];
  for (const o of ctx.query.near(craft.pos.x, craft.pos.y, Math.hypot(size[0], size[1]))) {
    if (o.dead || (o.ride?.craft !== craft.id && o.aboard !== craft.id)) continue;
    if ((o.status.burning ?? 0) > 0 || thingDef(ctx.content, o.def).light || heldLight(ctx.content, o)) return 1;
  }
  return 0;
}

/** How lit a body stands this tick (worked out once a tick per body: many eyes may ask about the same one). */
export function lightOn(ctx: SimContext, e: Entity): number {
  let c = cache.get(ctx.state);
  if (!c || c.tick !== ctx.state.tick) cache.set(ctx.state, (c = { tick: ctx.state.tick, at: new Map() }));
  let v = c.at.get(e.id);
  if (v === undefined) c.at.set(e.id, (v = lightAt(ctx, e.pos.x, e.pos.y, e.z + bodyOf(ctx.content, ctx.state.tick, e).height * 0.6)));
  return v;
}

/** Share of full sight that reaches a spot lit `lit`: `dark` of it in the black, all of it in full light (eyes made for the night lose nothing). */
export function litSight(dark: number, lit: number): number {
  return dark + Math.max(0, 1 - dark) * lit;
}
