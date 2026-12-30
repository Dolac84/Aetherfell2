import { jamDoor, moveDoor } from '../doors';
import type { Effect, Entity, SimContext, SimSystem, ThingDef } from '../../types';
import { GROUND_Z, TICK_RATE, countItem, packKey, removeItem, unpackSpot } from '../../types';
import { aName, bearing, bodyOf, growthDry, handTaken, isNight, rainAt, rollLoot, seasonWarmth, soakAt, thingDef, weighs, yearIn } from '../../content';
import { strikeBell, swingBell } from '../bells';
import { SURFACES } from '../../content/surfaces';
import { settleFilms } from './films';
import { usePortal, walkWays } from './portal';
import { openWater, splash } from '../splash';
import { act } from '../acting';
import { handle, handleDoor, holdOf } from '../handling';
import { atGrave } from '../graves';
import { raiseUp } from '../rescue';
import { feedsOn, lay } from '../hearthwood';
import { lieDown } from '../rest';
import { hold } from './webs';

const HEAT: readonly Effect[] = [{ type: 'heat', amount: 1 }];
const PLUCK: readonly Effect[] = [{ type: 'damage', amount: 1, kind: 'cut' }];

/**
 * The world's own rules: fire grows, spreads (faster downwind and through oil), throws sparks on
 * the wind, chars walls and leaves ash; damp ground dries; rain soaks whoever is out in it; motes
 * drift and land; traps and campfires react to whatever touches them; doors open unless something
 * heavy is in the way; containers open (if you have the key) and spill their contents out.
 */
export const interactionSystem: SimSystem = (ctx: SimContext) => {
  const { state, tiles, rng, content } = ctx;
  walkWays(ctx);
  const w = state.weather;
  const windSpeed = Math.hypot(w.wind.x, w.wind.y);
  const wux = windSpeed > 0 ? w.wind.x / windSpeed : 0;
  const wuy = windSpeed > 0 ? w.wind.y / windSpeed : 0;
  const heatSpot = (x: number, y: number, z: number, by?: number): void => {
    state.queues.effects.push({ target: z === GROUND_Z ? { kind: 'tile', x, y } : { kind: 'cell', x, y, z }, effects: HEAT, source: null, from: null, ...(by !== undefined ? { lit: by } : {}) });
  };

  // Burning stuff — ground tiles and cells of the 3D layer alike: the same fuel, the same spread.
  const { matter } = ctx;
  const step = state.tick;
  let sparks = -1;
  // What a big fire throws up on the wind (sparks), from the rules.
  const rule = ctx.content.rules.fire;
  const mote = rule.mote;
  // Fires far from every player burn out but sleep: they no longer spread, throw sparks or scorch.
  const eyes: { x: number; y: number }[] = [];
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id);
    if (p) eyes.push(p.pos);
  }
  const sleep2 = rule.sleep * rule.sleep;
  const burning = matter.burning();
  if (state.lit && state.lit.size > burning.length) {
    const on = new Set(burning);
    for (const k of state.lit.keys()) if (!on.has(k)) state.lit.delete(k);
  }
  for (const key of burning) {
    const { x, y, z } = unpackSpot(key);
    const ground = z === GROUND_Z;
    const inf = matter.info(x, y, z);
    const fire = matter.get('fire', x, y, z);
    if (!inf || fire <= 0) {
      if (fire > 0) matter.set('fire', x, y, z, 0);
      if (ground) state.burning.delete(packKey(x, y));
      continue;
    }
    const oil = matter.get('oil', x, y, z);
    const wet = matter.wetness(x, y, z);
    if (wet > 170 && rng.chance(0.08) && oil === 0) {
      matter.set('fire', x, y, z, 0);
      ctx.emit({ type: 'doused', x, y, z });
      continue;
    }
    // Oil burns first (fuel untouched), then the material's own fuel. Visible values only change on
    // the spot's spread beat so fires don't flood the network with tiny updates.
    const beat = (step + key) % rule.beat === 0;
    if (oil > 0) {
      if (beat) matter.set('oil', x, y, z, oil - 12);
    } else matter.set('fuel', x, y, z, matter.get('fuel', x, y, z) - 1);
    if (beat) matter.set('fire', x, y, z, Math.min(255, fire + (oil > 0 ? 24 : 12)));
    if (matter.get('fuel', x, y, z) <= 0 && matter.get('oil', x, y, z) <= 0) {
      matter.set('fire', x, y, z, 0);
      // Oil on bare stone burns off and leaves the stone alone (and sooty): only fuel is consumed.
      if (inf.flammability <= 0) {
        if (inf.shape === 'block') matter.set('soot', x, y, z, matter.get('soot', x, y, z) + 40);
        ctx.emit({ type: 'doused', x, y, z });
        continue;
      }
      matter.set('fuel', x, y, z, 0);
      const shape = matter.shapeAt(x, y, z);
      matter.setKind(x, y, z, inf.burnsInto);
      // What burned leaves its soot on the solid stuff around it.
      matter.forNeighbours(x, y, z, (nx, ny, nz, w) => {
        if (w < 0.9) return;
        if (matter.info(nx, ny, nz)?.shape === 'block') matter.set('soot', nx, ny, nz, matter.get('soot', nx, ny, nz) + 70);
      });
      ctx.emit({ type: 'burntOut', x, y, z, tile: inf.code, shape });
      continue;
    }
    // Spread every few ticks, staggered so fires do not pulse in lockstep.
    if (!beat) continue;
    const at = matter.place(x, y, z);
    if (eyes.length > 0 && !eyes.some((p) => (p.x - at.x) ** 2 + (p.y - at.y) ** 2 < sleep2)) continue;
    // A fire with little fuel left spreads less.
    const left = oil > 0 ? 1 : Math.max(rule.dying, Math.min(1, matter.get('fuel', x, y, z) / Math.max(1, inf.fuel)));
    const heat = Math.min(1, fire / 160) * (oil > 0 ? 2.2 : 1) * left;
    const tinder = growthDry(state.weather);
    matter.forNeighbours(x, y, z, (nx, ny, nz, w) => {
      const n = matter.info(nx, ny, nz);
      if (!n) return;
      const nOil = matter.get('oil', nx, ny, nz);
      if (n.flammability <= 0 && nOil === 0) return;
      if (matter.get('fire', nx, ny, nz) > 0) return;
      const dx = nx - x;
      const dy = ny - y;
      const flat = Math.hypot(dx, dy);
      const along = flat > 0 ? (dx * wux + dy * wuy) / flat : 0;
      const windF = Math.max(0.12, 1 + along * windSpeed * 0.28);
      const p = (n.flammability * (SURFACES[n.floor]?.turn ? tinder : 1) + (nOil > 0 ? 0.9 : 0)) * rule.spread * heat * windF * w;
      if (rng.chance(p)) heatSpot(nx, ny, nz, state.lit?.get(key));
    });
    // Strong wind lifts burning motes far ahead of the fire front.
    if (fire > 120 && rng.chance(rule.spark.chance + windSpeed * rule.spark.wind)) {
      if (sparks < 0) {
        sparks = 0;
        for (const e of state.entities.values()) if (e.def === mote) sparks++;
      }
      if (sparks < rule.spark.max) {
        sparks++;
        ctx.spawn(mote, at.x, at.y, {
          z: at.z + 1.2,
          vel: { x: w.wind.x * 0.9 + rng.range(-1, 1), y: w.wind.y * 0.9 + rng.range(-1, 1) },
          vz: rng.range(2, 4.5),
          ...(state.lit?.has(key) ? { litBy: state.lit.get(key) } : {}),
        });
      }
    }
  }

  // Damp stuff dries out over time (not while it rains on it; under a roof it dries even in a storm); water carries blood off.
  settleFilms(ctx);

  for (const e of ctx.query.reacting()) {
    if (e.dead) continue;
    const def = thingDef(content, e.def);
    // Motes ride the wind and do their thing where they land.
    const m = def.mote;
    if (m) {
      e.vel.x += (w.wind.x * m.wind - e.vel.x) * 0.05;
      e.vel.y += (w.wind.y * m.wind - e.vel.y) * 0.05;
      e.vz -= 3 * ctx.dt;
      const cell = e.vz <= 0 ? matter.cellAt(e.pos.x, e.pos.y, e.z) : null;
      if (cell) {
        e.dead = true;
        state.queues.effects.push({ target: { kind: 'cell', x: cell.x, y: cell.y, z: cell.z }, effects: m.onLand, source: null, from: null, ...(e.litBy !== undefined ? { lit: e.litBy } : {}) });
      } else if (e.z <= tiles.ground(e.pos.x, e.pos.y)) {
        e.dead = true;
        state.queues.effects.push({ target: { kind: 'tile', x: e.pos.x, y: e.pos.y }, effects: m.onLand, source: null, from: null, ...(e.litBy !== undefined ? { lit: e.litBy } : {}) });
      } else if (e.age > m.life) e.dead = true;
    }
    if (def.drips) drip(ctx, e, def.drips);
    if (def.rings) swingBell(e);
    else if ((def.use || def.linked) && e.cooldown > 0) e.cooldown--;
    // A plate is on while something heavy enough lies on it, and off again once it is lifted away.
    const press = def.linked?.press;
    if (press && e.heldBy === null && ctx.awake(e.pos.x, e.pos.y)) {
      const weighed = ctx.query.near(e.pos.x, e.pos.y, press.reach + 0.6).some((o) => {
        if (o === e || o.dead || o.heldBy !== null || thingDef(content, o.def).body.ghost) return false;
        return Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) <= press.reach && Math.abs(o.z - e.z) <= 0.6 && weighs(content, o) >= press.minMass;
      });
      if (weighed !== !!e.on) state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'signal', on: weighed }], source: null, from: null });
    }
    // Traps and campfires: something heavy enough touching it sets it off, then it rests.
    const c = def.contact;
    if (c && e.heldBy === null) {
      if (e.cooldown > 0) {
        e.cooldown--;
        continue;
      }
      let triggered: Entity | undefined;
      for (const o of ctx.query.near(e.pos.x, e.pos.y, c.reach + 0.6)) {
        if (o === e || o.dead || o.heldBy !== null) continue;
        const od = thingDef(content, o.def);
        if (od.body.ghost || od.body.mass < c.minMass || c.holds?.spares.includes(o.def)) continue;
        if (Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) > c.reach + bodyOf(ctx.content, ctx.state.tick, o, od).radius * 0.5) continue;
        // A web hangs as high as it is; anything laid on the floor only where feet come.
        if (o.z - e.z > (c.holds ? def.body.height * 0.8 : 0.6) || e.z - o.z > 0.6) continue;
        triggered = o;
        break;
      }
      if (triggered) {
        e.cooldown = c.cooldown;
        if (c.holds) hold(ctx, e, triggered, c.holds);
        else state.queues.effects.push({ target: { kind: 'area', x: e.pos.x, y: e.pos.y, z: e.z, radius: c.radius }, effects: c.effects, source: e.id, from: { x: e.pos.x, y: e.pos.y }, exclude: e.id });
        if ((c.holds || def.health === undefined) && c.cooldown >= 30) ctx.emit({ type: 'trapSprung', entity: e.id, x: e.pos.x, y: e.pos.y });
      }
    }
  }

  useThings(ctx);
};

/** What hands asked for this tick, aimed at things and tiles (a guest's foresight runs this part alone). */
export function useThings(ctx: SimContext): void {
  const { state, tiles, rng, content } = ctx;
  for (const u of state.queues.use) {
    const pl = state.entities.get(u.player);
    if (u.entity !== null) {
      const t = state.entities.get(u.entity);
      if (!t || !pl) continue;
      // Reviving a downed friend.
      if (t.player && t.player.downed > 0) {
        raiseUp(ctx, t, content.rules.after.rescue.hp);
        if (pl.player) act(state, pl, 'uplift', 1);
        handle(ctx, pl, 'raise', holdOf(pl, t, bodyOf(content, state.tick, t), 0.35));
        ctx.emit({ type: 'notice', player: t.id, text: `${pl.player?.name ?? 'A friend'} pulled you back to your feet.` });
        ctx.emit({ type: 'journal', text: `${pl.player?.name ?? 'Someone'} revived ${t.player.name}.` });
        continue;
      }
      const tdef = thingDef(content, t.def);
      const at = (up: number): { x: number; y: number; z: number } => holdOf(pl, t, tdef.body, up);
      if (tdef.saddle && pl.actor && !t.dead) {
        pl.actor.wantRide = t.id;
        continue;
      }
      if (tdef.linked?.pull !== undefined) {
        handle(ctx, pl, 'pull', at(0.75), { thing: t.id });
        state.queues.effects.push({ target: { kind: 'entity', id: t.id }, effects: [{ type: 'signal' }], source: pl.id, from: { x: pl.pos.x, y: pl.pos.y } });
        continue;
      }
      if (tdef.rings) {
        if (t.cooldown <= 0) handle(ctx, pl, 'ring', at(0.6), { thing: t.id });
        strikeBell(ctx, t, pl, true);
        continue;
      }
      if (tdef.turns) {
        handle(ctx, pl, 'turn', at(0.6), { thing: t.id });
        t.def = tdef.turns.to;
        if (tdef.turns.aims) t.angle = pl.angle;
        ctx.emit(tdef.turns.sound ? { type: 'living', act: tdef.turns.sound, entity: t.id, x: t.pos.x, y: t.pos.y, z: t.z } : { type: 'latch', x: t.pos.x, y: t.pos.y, z: t.z });
        continue;
      }
      if (tdef.feeds && t.stored && pl.actor) {
        const wood = pl.actor.inventory.find((s) => feedsOn(ctx, t, s.id));
        if (!wood) ctx.emit({ type: 'notice', player: pl.id, text: 'You have no wood to lay on it.' });
        else if (removeItem(pl.actor.inventory, wood.id, 1)) {
          act(state, pl, 'reach', 0.8);
          handle(ctx, pl, 'lay', at(0.6), { item: wood.id, thing: t.id });
          lay(ctx, t, wood.id, 1);
          if (t.site !== undefined) ctx.emit({ type: 'returned', entity: pl.id, place: t.site, item: wood.id, count: 1, x: t.pos.x, y: t.pos.y, z: t.z });
        }
        continue;
      }
      if (tdef.store && t.stored) {
        handle(ctx, pl, 'lid', at(0.85), { thing: t.id });
        ctx.emit({ type: 'storeOpened', player: pl.id, entity: t.id });
        continue;
      }
      if (tdef.sleep) {
        if (lieDown(ctx, pl, t.id)) {
          handle(ctx, pl, 'touch', at(0.8), { thing: t.id });
          if (t.site !== undefined) ctx.emit({ type: 'used', entity: pl.id, place: t.site, x: t.pos.x, y: t.pos.y, z: t.z });
        }
        continue;
      }
      if (tdef.use) {
        if (t.cooldown > 0) {
          ctx.emit({ type: 'notice', player: pl.id, text: `You are not tired enough to use the ${tdef.name} again yet.` });
        } else {
          handle(ctx, pl, 'touch', at(0.8), { thing: t.id });
          t.cooldown = tdef.use.cooldown;
          state.queues.effects.push({ target: { kind: 'entity', id: pl.id }, effects: tdef.use.effects, source: t.id, from: { x: t.pos.x, y: t.pos.y } });
          ctx.emit({ type: 'notice', player: pl.id, text: t.label ?? tdef.use.text });
          if (tdef.claims && t.site !== undefined) ctx.emit({ type: 'used', entity: pl.id, place: t.site, x: t.pos.x, y: t.pos.y, z: t.z });
        }
        continue;
      }
      if (tdef.portal) {
        if (!tdef.portal.walk) {
          handle(ctx, pl, 'grip', at(0.6), { thing: t.id });
          usePortal(ctx, pl, t, tdef.portal);
        }
        continue;
      }
      const cdef = tdef.container;
      if (!cdef || !t.container || t.container.opened) continue;
      if (t.container.locked && cdef.lock) {
        const inv = pl.actor?.inventory;
        if (!inv || countItem(inv, cdef.lock) === 0) {
          handle(ctx, pl, 'rattle', at(0.8), { thing: t.id });
          ctx.emit({ type: 'locked', entity: t.id, x: t.pos.x, y: t.pos.y });
          const keyName = content.items[cdef.lock]?.name.toLowerCase() ?? 'key';
          ctx.emit({ type: 'notice', player: pl.id, text: `It's locked. You need ${aName(keyName)} — or something heavy enough to break it open.` });
          continue;
        }
        removeItem(inv, cdef.lock, 1);
        t.container.locked = false;
        handle(ctx, pl, 'unlock', at(0.7), { item: cdef.lock, thing: t.id });
        ctx.emit({ type: 'unlocked', entity: t.id, x: t.pos.x, y: t.pos.y });
      }
      t.container.opened = true;
      act(state, pl, 'reach', 1.2);
      handle(ctx, pl, 'lid', at(0.85), { thing: t.id });
      ctx.emit({ type: 'containerOpened', entity: t.id, x: t.pos.x, y: t.pos.y });
      ctx.dropItems(t.pos.x, t.pos.y, t.z + 0.6, [...rollLoot(content, cdef.loot, rng, t.deep), ...(t.stored?.splice(0) ?? [])], t.site);
      continue;
    }
    // A door, on the ground or in a wall of the 3D layer: one rule for both.
    const uz = u.z ?? GROUND_Z;
    const open = ctx.matter.doorOpen(u.tileX, u.tileY, uz);
    if (open === null) {
      const inf = pl?.actor ? ctx.matter.info(u.tileX, u.tileY, uz) : null;
      if (pl?.player && inf?.epitaph) {
        atGrave(ctx, pl, u.tileX, u.tileY);
        continue;
      }
      if (!pl || !inf || !handTaken(inf)) continue;
      const land = tiles.heat(u.tileX, u.tileY) - seasonWarmth(state.weather);
      if (bearing(inf.yield?.turn, state.weather, land, yearIn(content.realms, state.realm)) < 0.1) {
        if (pl.player) ctx.emit({ type: 'notice', player: pl.id, text: `There is nothing to pick on the ${inf.name} at this time of year.` });
        continue;
      }
      const grown = uz === GROUND_Z ? { x: u.tileX, y: u.tileY, z: tiles.ground(u.tileX + 0.5, u.tileY + 0.5) } : ctx.matter.place(u.tileX, u.tileY, uz);
      handle(ctx, pl, 'pluck', { x: grown.x + 0.5, y: grown.y + 0.5, z: grown.z + Math.min(1.2, inf.height * 0.7) });
      state.queues.effects.push({ target: uz === GROUND_Z ? { kind: 'tile', x: u.tileX, y: u.tileY } : { kind: 'cell', x: u.tileX, y: u.tileY, z: uz }, effects: PLUCK, source: pl.id, from: null, hand: true });
      continue;
    }
    // A door worked from elsewhere (a lever, a plate) does not move for a hand; a hidden one only feels like the wall.
    const stuck = ctx.matter.info(u.tileX, u.tileY, uz)?.linked?.stuck;
    if (stuck !== undefined) {
      if (stuck) handleDoor(ctx, pl, 'rattle', u.tileX, u.tileY, uz);
      if (stuck && pl?.player) ctx.emit({ type: 'notice', player: u.player, text: stuck });
      continue;
    }
    // A door the watch keeps (tile `watch`) is barred at night: only its keepers open it (ask one to let you through).
    const keeper = open ? undefined : ctx.matter.info(u.tileX, u.tileY, uz)?.watch;
    if (keeper && pl?.npc?.role !== keeper && isNight(content.rules.day, state.weather)) {
      handleDoor(ctx, pl, 'rattle', u.tileX, u.tileY, uz);
      if (pl?.player) ctx.emit({ type: 'notice', player: u.player, text: content.talk.watch.barred });
      continue;
    }
    // A locked door: its key opens it for good (and is used up); or break it down, or burn it.
    const lock = open ? undefined : ctx.matter.info(u.tileX, u.tileY, uz)?.lock;
    if (lock) {
      const inv = pl?.actor?.inventory;
      if (!inv || countItem(inv, lock.key) === 0) {
        handleDoor(ctx, pl, 'rattle', u.tileX, u.tileY, uz);
        ctx.emit({ type: 'locked', entity: u.player, x: u.tileX + 0.5, y: u.tileY + 0.5 });
        const keyName = content.items[lock.key]?.name.toLowerCase() ?? 'key';
        ctx.emit({ type: 'notice', player: u.player, text: `It's locked. You need ${aName(keyName)}, or break it down, or burn it.` });
        continue;
      }
      removeItem(inv, lock.key, 1);
      handleDoor(ctx, pl, 'unlock', u.tileX, u.tileY, uz, lock.key);
      for (const [cx, cy, z] of ctx.matter.leaf(u.tileX, u.tileY, uz)) ctx.matter.setKind(cx, cy, z, lock.into);
      ctx.emit({ type: 'unlocked', entity: u.player, x: u.tileX + 0.5, y: u.tileY + 0.5 });
    }
    handleDoor(ctx, pl, open ? 'shut' : 'door', u.tileX, u.tileY, uz);
    if (open) {
      const blocker = ctx.query.near(u.tileX + 0.5, u.tileY + 0.5, 1.2).find((o) => {
        const od = thingDef(content, o.def);
        if (!(od.body.solid || od.carry) || od.body.ghost) return false;
        return Math.abs(o.pos.x - (u.tileX + 0.5)) < 0.5 + od.body.radius && Math.abs(o.pos.y - (u.tileY + 0.5)) < 0.5 + od.body.radius;
      });
      if (blocker) {
        jamDoor(ctx, u.tileX, u.tileY, uz);
        continue;
      }
    }
    moveDoor(ctx, u.tileX, u.tileY, uz, !open);
    // A keeper who opens a kept door holds it a moment, so the other keepers leave it be while they pass through.
    if (!open && keeper && pl?.npc) pl.npc.letThrough = Math.max(pl.npc.letThrough ?? 0, state.tick + content.talk.watch.pass * TICK_RATE);
  }
}

/**
 * A seep lets a drop go from the roof over it now and then (oftener while rain soaks the land above), only near someone.
 * `cooldown` holds the tick of what comes next (so the seep does not change, nor go out to friends, every tick): the next
 * drop, or negated, the landing of the one falling; landing, it soaks what it hits or rings on water.
 */
function drip(ctx: SimContext, e: Entity, d: NonNullable<ThingDef['drips']>): void {
  const now = ctx.state.tick;
  if (Math.abs(e.cooldown) > now) return;
  const { x, y } = e.pos;
  const pool = openWater(ctx.tiles, x, y);
  const to = pool !== null && pool > e.z ? pool : e.z;
  const roof = ctx.state.volume.ceilingAbove(x, y, e.z + 0.5);
  if (e.cooldown < 0) {
    splash(ctx, x, y, to, d.drop, 0.03, 0, 0, -Math.sqrt(2 * 9.8 * Math.max(0.5, Number.isFinite(roof) ? roof - to : 0)));
    if (to === e.z) {
      const cell = ctx.matter.cellAt(x, y, e.z - 0.1);
      ctx.state.queues.effects.push({ target: cell ? { kind: 'cell', x: cell.x, y: cell.y, z: cell.z } : { kind: 'tile', x: Math.floor(x), y: Math.floor(y) }, effects: [{ type: 'soak', amount: d.soak }], source: null, from: null });
    }
    const w = ctx.state.weather;
    const wet = Math.max(rainAt(ctx.content.sky, w, x, y), soakAt(w, x, y));
    e.cooldown = now + Math.max(1, Math.round((ctx.rng.range(d.every[0], d.every[1]) * TICK_RATE) / (1 + d.rain * wet)));
    return;
  }
  if (!ctx.awake(x, y) || !Number.isFinite(roof)) {
    e.cooldown = now + TICK_RATE * 5;
    return;
  }
  ctx.emit({ type: 'drip', x, y, z: roof - 0.05, to });
  e.cooldown = -(now + Math.max(1, Math.round(Math.sqrt((2 * (roof - to)) / 9.8) * TICK_RATE)));
}
