import { isHandOf } from '../stances';
import { laidBy } from '../homes';
import { keeperOf } from '../steeds';
import type { Entity, SimContext, SimState, SimSystem, SiteDef } from '../../types';
import { CHUNK_SIZE, TICK_RATE, unpackKey } from '../../types';
import { biomeShare, biomeTop, feelingOf, hash3, isDark, isFollower, seasonOf, soakAt, sway as swayFeeling, thingDef } from '../../content';
import { liveNeeds } from './needs';
import { feedGround } from './afterDeath';
import { bowl } from './rolling';
import { startle } from './startle';
import { angle } from './angling';
import { shoalsNear, showShoals, waterAt } from '../shoals';
import { getAway } from '../rivalKeep';
import { giftAt, ripeOf } from '../hearts';
import { herdLeft, herdShare, herdTake, isHerd } from '../herds';

/**
 * Each person's own feelings (`ai.feels`, over what their side feels): whoever hurts them is liked less, and whoever
 * kills a foe of theirs close by is liked more. Senses read these first (sim/ai/senses.ts).
 */
function personalFeelings(ctx: SimContext): void {
  const { state } = ctx;
  const r = ctx.content.rules.people;
  const sway = (e: Entity, other: Entity, by: number): void => swayFeeling(state.factions, r.remember, e, other, by);
  for (const e of ctx.query.lively()) {
    if (!e.ai || !e.actor || e.actor.lastAttacker === null || e.invuln !== 1) continue;
    const att = state.entities.get(e.actor.lastAttacker);
    if (att) sway(e, att, -r.hurt);
  }
  for (const k of state.queues.kills) {
    const killer = state.entities.get(k.killer);
    const victim = state.entities.get(k.victim);
    if (!killer || !victim) continue;
    for (const o of ctx.query.near(victim.pos.x, victim.pos.y, r.witness)) {
      if (!o.ai || o.dead || o === killer) continue;
      // Someone already against a traveller judges them by their own dealings only, not by what befell another.
      if (killer.player && feelingOf(state.factions, o, killer) < ctx.content.stances.cold) continue;
      // Whoever walks with them makes up their own mind of it (sim/social/bonds.ts).
      if (killer.player && isHandOf(ctx, o, killer)) continue;
      const toVictim = feelingOf(state.factions, o, victim);
      if (toVictim < 0) sway(o, killer, r.saved);
      else if (toVictim > 0.5) sway(o, killer, -r.hurt);
    }
  }
}

const hunts = (ctx: SimContext, thing: string): boolean => !!ctx.content.brains[thingDef(ctx.content, thing).brain ?? '']?.behaviours.some((b) => b.do === 'charge' || (b.do === 'hunt' && !b.upTo));

/**
 * The living world: wildlife comes out of the herds of the land around the party (sim/herds.ts) by habitat and time of
 * day, and goes back to them out of everyone's way, and factions remember what the party did. (Daily routines are a brain behaviour: sim/ai.)
 */
export const ecologySystem: SimSystem = (ctx: SimContext) => {
  const { state, tiles } = ctx;
  // Under rock it is always dark: no sun to keep the dangerous things away.
  const night = isDark(ctx.content, state.realm, state.weather);
  // On the land a place's villagers live in it; below the land only its fallen houses' folk do.
  const land = ctx.content.realms[state.realm]?.ground === 'surface';
  const livedIn = (d: SiteDef | undefined): boolean => (land ? !!d?.villagers?.length : !!d?.under?.folk);
  if (state.tick % 20 === 0) changeOverTime(ctx);

  // Faction memory: a faction resents whoever kills its own, and warms to whoever kills its enemies. A traveller's
  // deeds against town folk are judged by that town alone (its record: sim/social/law.ts), not by every town.
  const folk = ctx.content.rules.factions.folk;
  for (const k of state.queues.kills) {
    const killer = state.entities.get(k.killer);
    const victim = thingDef(ctx.content, k.def);
    if (!killer || !victim.faction || killer.faction === victim.faction || (killer.player && victim.faction === folk)) continue;
    for (const [f, feels] of Object.entries(state.factions)) {
      if (f === killer.faction || (killer.player && f !== folk && (feels[killer.faction] ?? 0) < ctx.content.stances.cold)) continue;
      const toVictim = f === victim.faction ? 1 : (feels[victim.faction] ?? 0);
      const before = feels[killer.faction] ?? 0;
      if (f === victim.faction) feels[killer.faction] = Math.max(-1, before - 0.6);
      else if (toVictim < -0.5) feels[killer.faction] = Math.min(1, before + 0.03);
    }
  }
  personalFeelings(ctx);
  feedGround(ctx);
  bowl(ctx);
  startle(ctx);
  angle(ctx);
  showShoals(ctx);
  liveNeeds(ctx);
  // Hitting someone who can talk sours their whole faction a little.
  for (const e of ctx.query.lively()) {
    if (!e.npc || !e.actor || e.actor.lastAttacker === null || e.invuln !== 1) continue;
    const att = state.entities.get(e.actor.lastAttacker);
    const feels = state.factions[e.faction];
    if (att && feels && att.faction !== e.faction && !(att.player && e.faction === folk)) feels[att.faction] = Math.max(-1, (feels[att.faction] ?? 0) - 0.08);
  }

  if (state.tick % 40 !== 0) return;
  const players = Object.values(state.players)
    .map((id) => state.entities.get(id))
    .filter((e): e is Entity => !!e);
  if (!players.length) return;

  // Things that wander off when nobody is around. What belongs to a place never does: it sleeps with its place
  // (sim/world/placeSleep.ts) and is back when someone comes near. Nor does a thief with what it picked up (`took`), nor a ship's crew,
  // nor a raider whose raid is still on (sim/world/raids.ts), nor one of a band on the ground (folded into its record: sim/places/bandLive.ts).
  for (const e of state.entities.values()) {
    const own = thingDef(ctx.content, e.def).despawn;
    if (own === undefined || e.heldBy !== null || e.site !== undefined || e.took || e.crew || isFollower(ctx.content, e) || (e.ai?.raid && state.tick < e.ai.raid.until) || kept(state, e) || (e.item && laidBy(state, e))) continue;
    // Someone a traveller has a score with is gone as soon as they are well out of everyone's sight.
    const slips = !!e.scores?.length && !e.ai?.yielded && !e.ai?.bound && e.ai?.target == null && !players.some((p) => ctx.matter.clearLine(p.pos.x, p.pos.y, p.z + 1.6, e.pos.x, e.pos.y, e.z + 1.2));
    const reach = slips ? Math.min(own, ctx.content.scores.slip) : own;
    if (players.some((p) => Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) < reach)) continue;
    if (!isFollower(ctx.content, e) && getAway(ctx, e)) continue;
    e.dead = true;
    // What it carried stays where it was last seen, never gone with it.
    const load = state.entities.get(e.actor?.holding ?? -1);
    if (load?.heldBy === e.id) load.heldBy = null;
    // A wild beast that wanders off is still out there: it goes back into its stretch's count, not out of the world.
    if (e.actor && !e.npc && isHerd(ctx, e.def)) herdTake(ctx, e.def, e.pos.x, e.pos.y, -1);
  }

  const H = ctx.content.rules.herds;
  const season = seasonOf(state.weather).id;
  // Wild spawns roll their own dice from the tick, the habitat row and the traveller, so a new beast row in the
  // tables never shifts the luck of anything else in the world.
  for (const [pi, p] of players.entries()) {
    for (const [hi, h] of ctx.content.habitats.entries()) {
      if ((h.realm ?? 'overworld') !== state.realm) continue;
      let k = 0;
      const roll = (): number => hash3(state.tick, hi * 64 + k++, pi, state.seed);
      const range = (lo: number, top: number): number => lo + roll() * (top - lo);
      const cap = (night ? h.night : h.day) * (h.seasons?.[season] ?? 1) * (h.needs || h.hunted ? herdShare(ctx, h.thing, p.pos.x, p.pos.y) : 1);
      if (cap < 0.1) continue;
      let count = 0;
      for (const o of ctx.query.near(p.pos.x, p.pos.y, H.far[1])) if (o.def === h.thing) count++;
      if (count >= cap * biomeTop(h.biomes)) continue;
      const a = range(0, Math.PI * 2);
      let d = range(H.ring[0], H.ring[1]);
      let x = p.pos.x + Math.cos(a) * d;
      let y = p.pos.y + Math.sin(a) * d;
      // Never out of thin air in front of someone: a spot a traveller could see is pushed out to where a beast is a speck.
      if (players.some((o) => ctx.matter.clearLine(o.pos.x, o.pos.y, o.z + 1.6, x, y, tiles.ground(x, y) + 0.8))) {
        d = range(H.far[0], H.far[1]);
        x = p.pos.x + Math.cos(a) * d;
        y = p.pos.y + Math.sin(a) * d;
      }
      if (h.water?.shoal) {
        const s = shoalsNear(ctx, p.pos.x, p.pos.y, H.far[1])[0];
        if (!s) continue;
        [x, y] = [s.x + range(-s.r, s.r), s.y + range(-s.r, s.r)];
      }
      const sea = h.water ? waterAt(ctx, x, y) : null;
      if (h.water && (!sea || sea.sea === !!h.water.fresh || sea.deep < h.water.depth[0] || sea.deep > h.water.depth[1])) continue;
      const left = Math.floor(herdLeft(ctx, h.thing, x, y));
      if (left <= 0) continue;
      const kind = tiles.kind(x, y);
      if (!sea && (!h.tiles.includes(kind) || tiles.ground(x, y) < 0.5)) continue;
      const deep = tiles.depth(x, y);
      if ((h.deep !== undefined && deep < h.deep) || (h.shallow !== undefined && deep >= h.shallow)) continue;
      if (h.biomes) {
        // Fewer where the land suits them less (and none where it does not suit them at all), more where it suits them best.
        const w = biomeShare(h.biomes, tiles.biome(x, y));
        if (count >= cap * w || roll() > w) continue;
      }
      if (h.clear !== undefined && state.locations.some((l) => livedIn(ctx.content.sites[l.kind]) && Math.hypot(l.pos.x - x, l.pos.y - y) < l.radius + (h.clear ?? 0))) continue;
      // Nobody's first steps in the world are among beasts that would eat them.
      if (hunts(ctx, h.thing) && players.some((o) => o.player && Math.hypot(o.player.respawn.x - x, o.player.respawn.y - y) < H.camp)) continue;
      const [lo, most] = night ? h.nightGroup : h.group;
      const pack = Math.min(left, lo + Math.floor(roll() * (most - lo + 1)));
      const body = thingDef(ctx.content, h.thing);
      let out = 0;
      for (let i = 0; i < pack; i++) {
        const sx = x + range(-2, 2);
        const sy = y + range(-2, 2);
        if (tiles.blocked(sx, sy)) continue;
        // Out of the deep, or down out of the sky over it.
        const z = sea ? (body.actor?.swim ? Math.max(tiles.ground(sx, sy), sea.level - body.body.height - 3) : sea.level + 8) : tiles.ground(sx, sy);
        ctx.spawn(h.thing, sx, sy, { z, prevZ: z, ...(deep > 0 ? { deep } : {}) });
        out++;
      }
      herdTake(ctx, h.thing, x, y, out);
    }
  }
};

/**
 * Tiles that change by themselves (content/tiles.ts `later`): ash greens over, a charred trunk
 * falls. A tile waits while it burns, while the ground is not as dry or wet as it needs, and while
 * nobody is near enough to have its patch of world loaded.
 */
function changeOverTime(ctx: SimContext): void {
  const { state, tiles } = ctx;
  if (state.later.size === 0) return;
  const retry = state.tick + 60 * TICK_RATE;
  let done = 0;
  for (const [key, at] of state.later) {
    if (at > state.tick) continue;
    const { x, y } = unpackKey(key);
    if (!tiles.peekChunk(Math.floor(x / CHUNK_SIZE), Math.floor(y / CHUNK_SIZE))) continue;
    const later = tiles.info(x, y).later;
    // In a green heart's reach nothing waits for its season: what is due is ripe, and what is ripe stays so.
    const ripe = state.hearts?.length && giftAt(state, ctx.content, x, y, 'regrow') ? ripeOf(ctx.content, tiles.kind(x, y)) : null;
    if (ripe !== null && tiles.fire(x, y) === 0) {
      if (ripe === tiles.kind(x, y)) state.later.set(key, retry);
      else tiles.setKind(x, y, ripe);
      done++;
      continue;
    }
    if (!later) {
      state.later.delete(key);
      continue;
    }
    const wet = tiles.wet(x, y) > 40 || soakAt(state.weather, x, y) > 0.5;
    const air = later.air ? tiles.heat(x, y) : 0;
    const cold = later.air?.above !== undefined && air < later.air.above;
    const warm = later.air?.below !== undefined && air > later.air.below;
    if (cold || warm || tiles.fire(x, y) > 0 || (later.needs === 'dry' && wet) || (later.needs === 'wet' && !wet)) {
      state.later.set(key, retry);
      continue;
    }
    tiles.setKind(x, y, later.into);
    if (++done >= 200) break;
  }
}

/** One of a band on the ground that the band still keeps (an orphan of one long gone wanders off like anyone). */
function kept(state: SimState, e: Entity): boolean {
  if (keeperOf(state, e)) return true;
  const id = e.ai?.band;
  return id !== undefined && !!state.groups?.list.some((b) => b.id === id && !!b.live?.includes(e.id));
}
