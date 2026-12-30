// Motes things give off every frame: flames on what burns with firelight, smoke and trails, a held torch, burning and chilled bodies, bolts
import { TICK_RATE, type BurstDef, type CastGather, type Entity, type SimState, type SpellLook } from '../../types';
import { CONTENT, castBeats, gestureOf, heldLight, isDark, offHanded, spellFor, thingDef } from '../../content';
import { fx } from './particleKinds';
import { shipsAbout, thingsNear } from '../../nearby';

/** Where the motes go (the particle system). */
export interface MoteSink {
  one(d: BurstDef, x: number, y: number, z: number, vx: number, vy: number, vz: number, lifeMul?: number, sizeMul?: number): void;
  spellTrail(look: SpellLook, id: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, dt: number): void;
  spellGather(look: SpellLook, g: CastGather, x: number, y: number, z: number, angle: number, ready: number, lit: number, dt: number): void;
  spellGlow(look: SpellLook, x: number, y: number, z: number, radius: number, height: number, dt: number): void;
}

/** 1, or with a `pace` the share of it that the speed of the craft this thing is fitted to reaches (a propeller's trail). */
function pace(state: SimState, e: Entity, at: number | undefined): number {
  if (!at) return 1;
  const c = e.ride ? state.entities.get(e.ride.craft)?.craft : undefined;
  return c ? Math.min(1, Math.hypot(c.vel.x, c.vel.y) / at) : 0;
}

/** Flames about the eye, each with how far off eyes still catch it. */
function firesOf(state: SimState, camX: number, camY: number): { x: number; y: number; r: number }[] {
  const out: { x: number; y: number; r: number }[] = [];
  for (const o of thingsNear(state, camX, camY, 60)) {
    if (Math.abs(o.pos.x - camX) > 60 || Math.abs(o.pos.y - camY) > 60 || o.dead) continue;
    const L = thingDef(CONTENT, o.def).light ?? (o.actor || o.alight ? heldLight(CONTENT, o) : undefined);
    if (L) out.push({ x: o.pos.x, y: o.pos.y, r: L.radius * 1.8 });
  }
  return out;
}

/** Motes are given off this near the eye (m); a ship's smoke from as far as it says. */
const NEAR = 80;

/** Feeds the motes of every thing near the eye. */
export function emitThings(out: MoteSink, state: SimState, camX: number, camY: number, dt: number): void {
  const wind = state.weather.wind;
  let fires: { x: number; y: number; r: number }[] | undefined;
  const give = (e: Entity): void => {
    const dx = e.pos.x - camX;
    const dy = e.pos.y - camY;
    const d = thingDef(CONTENT, e.def);
    // Most motes are only given off within NEAR of the eye; smoke that says how far it is seen (a propeller's trail) is given off from there.
    const seen = d.smoke?.seen ?? 45;
    if (dx * dx + dy * dy > Math.max(NEAR, seen) ** 2) return;
    // Anything that gives off firelight (torches, campfires) has a flame on top.
    if (d.light && d.light.flame !== false && !d.body.ghost && Math.random() < dt * (d.body.radius > 0.3 ? 5 * Math.min(8, d.light.radius) : 20)) {
      const w = d.body.radius > 0.3 ? 0.5 : 0.12;
      // A flame in a wall bracket leans out into the room a little.
      const lean = d.mount ? 0.1 : 0;
      out.one(fx('torchFlame'), e.pos.x + Math.cos(e.angle) * lean + (Math.random() - 0.5) * w, e.pos.y + Math.sin(e.angle) * lean + (Math.random() - 0.5) * w, e.z + d.body.height * (d.body.radius > 0.3 ? 0.3 : 1) + 0.05, wind.x * 0.05, wind.y * 0.05, 0.8 + Math.random() * 0.6, 1, d.body.radius > 0.3 ? 1.7 : 1);
    }
    // Eyes in the dark give a flame's light back to whoever they look towards.
    if (d.eyes && dx * dx + dy * dy < 1600 && Math.random() < dt * 40 && Math.cos(e.angle) * dx + Math.sin(e.angle) * dy < 0 && isDark(CONTENT, state.realm, state.weather)) {
      fires ??= firesOf(state, camX, camY);
      if (fires.some((f) => (f.x - e.pos.x) ** 2 + (f.y - e.pos.y) ** 2 < f.r * f.r)) {
        const [ahead, side, up] = d.eyes.at;
        const [c, sn] = [Math.cos(e.angle), Math.sin(e.angle)];
        for (const k of [-side, side]) out.one(fx(d.eyes.fx), e.pos.x + c * ahead - sn * k, e.pos.y + sn * ahead + c * k, e.z + up, 0, 0, 0);
      }
    }
    // Fires that smoke (hearths, campfires) send it up from their vent, when near enough to see.
    if (d.smoke && dx * dx + dy * dy < seen * seen && Math.random() < dt * d.smoke.rate * pace(state, e, d.smoke.pace)) {
      const r = d.smoke.spread ?? 0.15;
      // Smoke never goes through a roof: under one it leaves from the top of what stands over it (a hearth's chimney).
      const rise = e.z + d.smoke.rise;
      const z = e.ride || state.volume.openSky(e.pos.x, e.pos.y, rise) ? rise : state.volume.worldTop(e.pos.x, e.pos.y) + 0.2;
      out.one(fx(d.smoke.fx ?? 'tileSmoke'), e.pos.x + (Math.random() - 0.5) * 2 * r, e.pos.y + (Math.random() - 0.5) * 2 * r, z + (Math.random() - 0.5) * 2 * r, wind.x * 0.4, wind.y * 0.4, 1.0, 0.75 + Math.random() * 0.5);
    }
    // A torch in someone's hand burns at the end of their arm (your own is drawn with the view model).
    const held = d.actor || e.alight ? heldLight(CONTENT, e) : undefined;
    if (e.alight && Math.random() < dt * 22) out.one(fx('torchFlame'), e.pos.x + (Math.random() - 0.5) * 0.15, e.pos.y + (Math.random() - 0.5) * 0.15, e.z + 0.15, wind.x * 0.05, wind.y * 0.05, 0.8 + Math.random() * 0.6);
    else if (held?.flame && dx * dx + dy * dy > 0.5 && Math.random() < dt * 22) {
      const c = Math.cos(e.angle);
      const sn = Math.sin(e.angle);
      const arm = offHanded(CONTENT, e) ? -0.2 : 0.2;
      out.one(fx('torchFlame'), e.pos.x + c * 0.5 - sn * arm + (Math.random() - 0.5) * 0.1, e.pos.y + sn * 0.5 + c * arm + (Math.random() - 0.5) * 0.1, e.z + d.body.height * 0.75, wind.x * 0.05, wind.y * 0.05, 0.8 + Math.random() * 0.6);
    }
    // Whatever its statuses shed (flames, drips, frost glints), from anywhere on the body.
    for (const id in e.status) {
      const m = (e.status[id] ?? 0) > 0 ? CONTENT.statuses[id]?.motes : undefined;
      if (m && Math.random() < dt * m.rate) {
        out.one(fx(m.fx), e.pos.x + (Math.random() - 0.5) * d.body.radius * 2, e.pos.y + (Math.random() - 0.5) * d.body.radius * 2, e.z + (m.top ? 0.9 + Math.random() * 0.2 : Math.random()) * d.body.height, 0, 0, m.rise, 0.7 + Math.random() * 0.6, 0.7 + Math.random() * 0.6);
      }
    }
    if (e.projectile) {
      const sd = spellFor(CONTENT, e.projectile.spell);
      if (sd) out.spellTrail(sd.look, e.id, e.pos.x, e.pos.y, e.z, e.vel.x, e.vel.y, e.vz, dt);
    }
    // A spell soaked into the body rises off it; one soaked into the hand rises off the hand; one being channelled gathers there.
    const aura = e.actor?.aura ? spellFor(CONTENT, e.actor.aura.spell) : null;
    if (aura) out.spellGlow(aura.look, e.pos.x, e.pos.y, e.z, d.body.radius + 0.1, d.body.height, dt);
    // Your own brand is drawn on the weapon in your hand (entities/viewFx.ts).
    const hand = dx * dx + dy * dy > 0.5 ? e.actor?.brand : undefined;
    const hs = hand ? spellFor(CONTENT, hand.spell) : null;
    if (hs) out.spellGlow(hs.look, e.pos.x + Math.cos(e.angle) * 0.5, e.pos.y + Math.sin(e.angle) * 0.5, e.z + d.body.height * 0.7, 0.08, 0.25, dt * 0.6);
    const ch = e.actor?.sheet.channel;
    const cs = ch ? spellFor(CONTENT, ch.spell) : null;
    if (ch && cs) {
      const at = ch.t / TICK_RATE;
      let lit = 0;
      for (const b of castBeats(CONTENT, cs)) if (at >= b.at) lit = Math.max(0, 1 - (at - b.at) / 0.15);
      out.spellGather(cs.look, gestureOf(cs).motes, e.pos.x, e.pos.y, e.z, e.angle, Math.min(1, ch.t / cs.channel), lit, dt);
    }
    if (d.mote) {
      out.one(fx('ember'), e.pos.x, e.pos.y, e.z, 0, 0, 0);
    }
  };
  const off = (e: Entity): number => Math.hypot(e.pos.x - camX, e.pos.y - camY);
  for (const e of thingsNear(state, camX, camY, NEAR)) if (off(e) <= NEAR) give(e);
  for (const e of shipsAbout(state, camX, camY)) if (off(e) > NEAR) give(e);
}
