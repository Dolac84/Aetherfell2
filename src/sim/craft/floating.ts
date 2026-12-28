// Boats: how a hull rides on the water, is driven by oars and sail, touches bottom, ships water and goes down
import type { CraftDef, Entity, FloatDef, SimContext } from '../../types';
import { bagOf, swellAt, swellHeight, swellShare, swellWaves, waterCurrent } from '../../types';
import { stackWeight, thingDef } from '../../content';
import { aboard, touch, type Touch } from '../hullRoom';
import { breakers, broach, surfDrag } from '../surf';
import { crash, liftLeft, stormOn } from './craftWreck';
import { holdMoored, warp } from './mooring';
import { netOut } from './netting';
import { driveOf, sailStep } from './sail';
import { douse, lean, openTo, plunge } from './sinking';

const cur = { x: 0, y: 0, rush: 0, drop: 0 };
/** Ticks between weighings of what is aboard. */
const WEIGH = 20;
/** The share of her way a craft keeps with a net out astern. */
const DRAG = 0.6;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** The bottom out there (m down), read as this deep. */
const FATHOMS = 20;

/** Whether the ground all round her hull is loaded, to be felt with her keel. */
function readable(ctx: SimContext, e: Entity, f: FloatDef): boolean {
  const r = (f.keel[2] - f.keel[0]) / 2 + 2;
  return [-r, r].every((x) => [-r, r].every((y) => ctx.tiles.loaded(e.pos.x + x, e.pos.y + y)));
}

/** How deep the keel sits with what is aboard and the water in it. */
export function sits(e: Entity, f: FloatDef): number {
  const dry = f.draught + (f.rim - f.draught) * Math.min(1, (e.craft?.load ?? 0) / f.bears);
  return dry + (f.rim + 0.05 - dry) * (e.craft?.flood ?? 0);
}

/** Everything aboard, in kilograms: folk and loose goods with what they carry, and what is stowed in the fittings. */
function weigh(ctx: SimContext, e: Entity, cd: CraftDef): number {
  let kg = 0;
  for (const o of ctx.query.near(e.pos.x, e.pos.y, Math.hypot(cd.size[0], cd.size[1]))) {
    if (o.dead || (o.aboard !== e.id && o.ride?.craft !== e.id)) continue;
    kg += stackWeight(bagOf(o)) + stackWeight(o.stored ?? []) + (o.ride ? 0 : thingDef(ctx.content, o.def).body.mass);
  }
  return kg;
}

/** Tells everyone aboard. */
export function tellAboard(ctx: SimContext, e: Entity, text: string): void {
  for (const id of Object.values(ctx.state.players)) if (ctx.state.entities.get(id)?.aboard === e.id) ctx.emit({ type: 'notice', player: id, text });
}

/**
 * One tick of a boat's speed, turn and rise. It moves with the water it is in; oars and canvas push it along its keel,
 * the keel holds it from sliding sideways, and its rudder bites the harder the faster it goes. It rests on whatever
 * bottom it reaches, stops against what it cannot ride over, and fills through its holes and over its sides.
 */
export function floatOn(ctx: SimContext, e: Entity, cd: CraftDef, f: FloatDef, get: (channel: string) => number, near: boolean): void {
  const { state, tiles, dt } = ctx;
  const c = e.craft;
  if (!c) return;
  // Under a crew out past the ground that is loaded there is only deep sea under her: the ways of ships keep to it.
  const offing = !!c.course && !readable(ctx, e, f);
  if (!offing && (!near || !tiles.loaded(e.pos.x, e.pos.y))) {
    c.vel.x = c.vel.y = c.vz = c.spin = 0;
    return;
  }
  if (c.load === undefined || (state.tick + e.id) % WEIGH === 0) {
    c.load = weigh(ctx, e, cd);
    c.tows = !!netOut(ctx, e);
  }
  const sea = ctx.content.rules.sea;
  const wind = state.weather.wind;
  const storm = stormOn(ctx, e);
  const gust = 1 + (cd.storm?.push ?? 0) * storm;
  const lvl = offing ? 0 : tiles.waterLevel(e.pos.x, e.pos.y);
  const tied = c.moor ? holdMoored(ctx, e, cd) : false;
  // Lying quiet at her post she needs no feeling of the way: the bottom under her is known.
  const here: Touch = offing ? { g: -FATHOMS, hard: false, ice: false, x: 0, y: 0 } : tied && c.moor?.g !== undefined ? { g: c.moor.g, hard: false, ice: false, x: 0, y: 0 } : touch(ctx, cd, f, e.pos.x, e.pos.y, e.angle, e.z);
  const rest = here.g + cd.clearance;
  const wet = offing || tiles.ground(e.pos.x, e.pos.y) < lvl && !here.ice;
  const share = offing ? 1 : wet ? swellShare(tiles, sea.swell, e.pos.x, e.pos.y) : 0;
  const down = (c.flood ?? 0) >= 1;

  // Up and down: with the swell, as deep as its weight presses it, never into the bottom.
  if (down) c.vz = plunge(ctx, e, cd, f, rest, lvl);
  else if (!wet) c.vz = e.z > rest + 0.02 ? -Math.min(3, (e.z - rest) / dt) : (rest - e.z) * 4;
  else {
    const waves = share > 0 ? swellWaves(sea.swell, wind, storm, state.tick * dt) : [];
    const half = (f.keel[2] - f.keel[0]) * 0.35;
    const [cx, cy] = [Math.cos(e.angle) * half, Math.sin(e.angle) * half];
    const heave = share * (swellAt(waves, e.pos.x, e.pos.y) + swellAt(waves, e.pos.x + cx, e.pos.y + cy) + swellAt(waves, e.pos.x - cx, e.pos.y - cy)) / 3;
    const surf = lvl === 0 && !offing ? breakers(ctx, e.pos.x, e.pos.y) : 0;
    c.vz = clamp((Math.max(lvl + heave + surf - sits(e, f), rest) - e.z) * 8, -3, 3);
  }

  lean(ctx, e, f, rest);
  douse(ctx, e, cd, f, lvl);
  const aground = e.z <= rest + 0.03;
  if (tied) {
    warp(e, dt, here.g);
    if (c.moor?.g === undefined) feelWay(ctx, e, cd, f, here, rest, false);
    if (!down) fill(ctx, e, cd, f, get, 0, 0);
    return;
  }
  sailStep(ctx, e, cd, get, Math.hypot(wind.x, wind.y) * gust, down);
  if (offing || !waterCurrent(tiles, ctx.content.rules.current, e.pos.x, e.pos.y, cur)) cur.x = cur.y = 0;
  const inSurf = !offing && wet && lvl === 0 ? broach(ctx, e.pos.x, e.pos.y, e.angle) : null;
  if (inSurf) surfDrag(ctx, e.pos.x, e.pos.y, cur);
  const [cos, sin] = [Math.cos(e.angle), Math.sin(e.angle)];
  const along = (x: number, y: number): number => x * cos + y * sin;
  const across = (x: number, y: number): number => y * cos - x * sin;
  let u = along(c.vel.x - cur.x, c.vel.y - cur.y);
  let v = across(c.vel.x - cur.x, c.vel.y - cur.y);
  // The deeper it is pressed the more water it has to shove aside.
  const heavy = (1 - 0.5 * clamp((sits(e, f) - f.draught) / (f.rim - f.draught), 0, 1)) * (aground ? 0.25 : 1) * (c.tows ? DRAG : 1);
  const [ahead, side] = [along(wind.x, wind.y) * gust, across(wind.x, wind.y) * gust];
  const canvas = cd.sail && !down ? (c.sail?.share ?? 0) * cd.sail.power : 0;
  const want = down ? 0 : heavy * (get(cd.thrust.channel) * cd.thrust.speed + canvas * Math.hypot(ahead, side) * driveOf(sea.drive, ahead, side)) + ahead * f.wind;
  u += (want - u) * Math.min(1, (aground ? 3 : 1) * cd.thrust.accel * dt);
  v += (side * f.wind * (1 + 2 * canvas) - v) * Math.min(1, (aground ? 4 : 1) * f.grip * dt);
  const bite = f.still + (1 - f.still) * Math.min(1, Math.abs(u) / f.way);
  const turn = down ? 0 : get(cd.turn.channel) * cd.turn.rate * bite * (aground ? 0.3 : 1);
  c.spin += (turn - c.spin) * Math.min(1, 3 * dt);
  c.vel.x = u * cos - v * sin + (aground ? 0 : cur.x);
  c.vel.y = u * sin + v * cos + (aground ? 0 : cur.y);
  if (here.ice || (down && aground)) c.vel.x = c.vel.y = c.spin = 0;
  // Run well up out of the water she can only be got back down, never rowed on over the land.
  if (!offing) feelWay(ctx, e, cd, f, here, rest, aground && rest > lvl - f.draught + 0.45);
  const beam = Math.abs(side) / (Math.hypot(ahead, side) || 1);
  if (!down) fill(ctx, e, cd, f, get, Math.max(wet ? share * swellHeight(sea.swell, wind, storm) : 0, inSurf?.height ?? 0), inSurf ? inSurf.beam : beam);
}

/** Lets it make only the moves that keep it off the bottom and out of piers and ice: all of its move, or without its turn, or its turn alone. Met fast, what stops it staves its planks in. */
function feelWay(ctx: SimContext, e: Entity, cd: CraftDef, f: FloatDef, here: Touch, rest: number, high: boolean): void {
  const c = e.craft;
  if (!c) return;
  const { dt } = ctx;
  const speed = Math.hypot(c.vel.x, c.vel.y);
  if (speed < 0.01 && Math.abs(c.spin) < 0.002) return;
  const keel = Math.max(e.z, rest) + (high ? 0.001 : 0.04);
  let met: Touch | null = null;
  const free = (move: number, spin: number): boolean => {
    const t = touch(ctx, cd, f, e.pos.x + c.vel.x * dt * move, e.pos.y + c.vel.y * dt * move, e.angle + c.spin * dt * spin, e.z);
    const ok = (!t.hard || (here.hard && speed < 0.6)) && t.g + cd.clearance <= keel;
    if (!ok) met ??= t;
    return ok;
  };
  if (free(1, 1)) return;
  if (free(1, 0)) {
    c.spin = 0;
    return;
  }
  const hit = met as Touch | null;
  if (hit) crash(ctx, e, cd, speed, hit.x, hit.y, e.z + 0.3);
  c.vel.x = c.vel.y = 0;
  if (!free(0, 1)) c.spin = 0;
}

/** Water coming in through what is gone of its planks and over its sides (worst with the waves on its beam), and going out again by the bailer. */
function fill(ctx: SimContext, e: Entity, cd: CraftDef, f: FloatDef, get: (channel: string) => number, waves: number, beam: number): void {
  const c = e.craft;
  if (!c) return;
  const { dt, state } = ctx;
  liftLeft(ctx, e, cd);
  const was = c.flood ?? 0;
  const over = waves * (0.45 + 0.75 * beam) - (f.rim - sits(e, f));
  const slop = Math.max(0, over) * 0.06;
  if (slop > 0 && (state.tick + e.id) % 12 === 0) {
    const p = aboard(e, cd, f.keel[0] + ((state.tick * 7) % 10) * 0.1 * (f.keel[2] - f.keel[0]), beam > 0.5 ? f.keel[1] : cd.pivot[1]);
    ctx.emit({ type: 'splash', x: p.x, y: p.y, z: e.z + f.rim, force: Math.min(1, 0.4 + over), r: 0.8, vx: 0, vy: 0, vz: -2 });
  }
  const holed = openTo(ctx.content.rules.sea.sinking, e, f, sits(e, f));
  const now = clamp(was + (Math.min(ctx.content.rules.sea.sinking.fill, holed * f.leak) + slop - Math.max(0, get(f.bail.channel)) * f.bail.rate) * dt, 0, 1);
  c.flood = now;
  if (was < 0.08 && now >= 0.08) tellAboard(ctx, e, holed > 0 ? 'Water is coming in through the planks.' : 'The sea is coming over the side.');
  else if (was < 0.55 && now >= 0.55) tellAboard(ctx, e, 'She is half full and settling. Bail, or lighten her.');
  else if (was < 1 && now >= 1) goDown(ctx, e);
}

/** Full to the rim she goes down, and what was stowed aboard comes up to the surface behind her. */
function goDown(ctx: SimContext, e: Entity): void {
  if (e.craft) e.craft.sunk = 0;
  tellAboard(ctx, e, 'She fills and goes down under you. Swim clear of her!');
  for (const o of ctx.state.entities.values()) {
    if (o.ride?.craft !== e.id || !o.stored?.length) continue;
    ctx.dropItems(o.pos.x, o.pos.y, o.z + 1, o.stored, e.site);
    o.stored = [];
  }
  ctx.emit({ type: 'splash', x: e.pos.x, y: e.pos.y, z: e.z + 1, force: 1, r: 2.5, vx: 0, vy: 0, vz: -4 });
}
