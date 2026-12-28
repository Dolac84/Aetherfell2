// Every effect's particles (blows, fire, splashes, spells, rain splashes) from events and emitters, into the one particle system
import { type BurstDef, type CastGather, GROUND_Z, type MoteLook, type ParticleKind, type ReadonlyTiles, type ReadonlyVolume, type SimEvent, type SimState, type SpellLook, type Vec2 } from '../../types';
import { CONTENT, composeSpell, heldLight, itemDef, spellFor, thingDef } from '../../content';
import type { Env } from '../lighting';
import { emitFire, type FireSink } from './fireEmitter';
import { emitThings, type MoteSink } from './thingEmitters';
import { emitGlideTrails } from './glideTrails';
import { emitKitGhosts } from './kitGhost';
import { BeatMotes } from './beatMotes';
import { WorkDust } from './workDust';
import { footfall } from './footfalls';
import { eventPuffs } from './eventPuffs';
import { emitRapids, emitSplash } from './splashEmitter';
import { dropLeaves, shakeLeaves } from './leafFall';
import { mown } from './mown';
import { spellBeam, spellBurst, spellCone, spellGlow, spellGather, spellHand, spellLoose, spellNova, spellTrail, spellWard, type SpellSink } from './spellEmitters';
import { type KindMote, fx } from './particleKinds';
import { Motes } from './motes';
import type { Gusts } from './moteGusts';
import { PARTICLE_RULES } from '../../content/particles';


export type { ParticleKind };

/**
 * Render-side effects. Purely visual: they read sim state and events and never feed back.
 * Flames and smoke rise from burning tiles, sparks fly from hits, water splashes, and rain falls
 * past the eye slanted by the wind.
 *
 * Spells have no fixed effects here. Each spell carries a `look` blended from its runes
 * (content/spellcraft.ts composeLook), and the emitters below turn that look plus the spell's
 * delivery (bolt, cone, nova, ward) and power into motes. A new rune needs no code here.
 */
export class Particles implements FireSink, MoteSink, SpellSink {
  /** The one particle system: every particle, the crumble's pixels included (gpu/gpuMotes.ts draws them). */
  readonly motes = new Motes();
  private time = 0;
  private work = new WorkDust();
  private beats = new BeatMotes();
  /** The ground and the eye as of the last frame, for events that read what is underfoot. */
  private tiles: ReadonlyTiles | null = null;
  private camX = 0;
  private camY = 0;
  opacity = 1;
  get clock(): number {
    return this.time;
  }
  spellTrail(look: SpellLook, id: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, dt: number): void {
    spellTrail(this, look, id, x, y, z, vx, vy, vz, dt);
  }

  spellGlow(look: SpellLook, x: number, y: number, z: number, radius: number, height: number, dt: number): void {
    spellGlow(this, look, x, y, z, radius, height, dt);
  }

  spellGather(look: SpellLook, g: CastGather, x: number, y: number, z: number, angle: number, ready: number, lit: number, dt: number): void {
    spellGather(this, look, g, x, y, z, angle, ready, lit, dt);
  }

  /** A world mote of one of the fixed kinds. */
  spawn(p: KindMote): void {
    const dim = CONTENT.particles[p.kind].dim;
    this.put(p.kind, p.x, p.y, p.z, p.vx, p.vy, p.vz, p.life, p.size, p.r, p.g, p.b, p.r * dim[0], p.g * dim[1], p.b * dim[2], p.glow ? 1 : 0, null, p.opacity === undefined ? undefined : { opacity: p.opacity });
  }

  /** Every effect's particle goes in here: its size made whole pixels (as many as its kind allows), colours 0..255. */
  private put(kind: ParticleKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number, r2: number, g2: number, b2: number, glow: number, pal: readonly number[] | null = null, own?: { lift?: number; drag?: number; swirl?: number; jitter?: number; opacity?: number }): void {
    const px = PARTICLE_RULES.pixel;
    const n = Math.max(1, Math.min(CONTENT.particles[kind].pixels, Math.round(size / px)));
    this.motes.add({ kind, x, y, z, vx, vy, vz, life, size: n * px, r: r / 255, g: g / 255, b: b / 255, r2: r2 / 255, g2: g2 / 255, b2: b2 / 255, glow, pal, ...own });
  }

  /** A flame, smoke puff or ember of a blaze: pixels stepping through the palette in the fire rules. */
  fire(kind: 'flame' | 'smoke' | 'ember', x: number, y: number, z: number, vx: number, vy: number, vz: number, heat: number, size: number): void {
    const v = CONTENT.rules.fire.vfx;
    if (kind === 'flame') this.put('flame', x, y, z, vx, vy, vz, 0.45 + Math.random() * 0.45 + heat * 0.2, size, 255, 160, 60, 255, 60, 20, 1, v.palette);
    else if (kind === 'smoke') this.put('smoke', x, y, z, vx, vy, vz, 2.5 + Math.random() * 1.5, size, 90, 84, 80, 60, 56, 54, 0, v.smoke);
    else this.put('spark', x, y, z, vx, vy, vz, 0.9 + Math.random() * 0.8, size, 255, 190, 90, 255, 90, 30, 1, null, { lift: -6 });
  }

  /** A spell mote in the given look (its own pull, drag, curl and flutter), with a random 0.6–1.2 variation of its life. */
  mote(m: MoteLook, x: number, y: number, z: number, vx: number, vy: number, vz: number, sizeMul = 1, lifeMul = 1): void {
    this.put('magic', x, y, z, vx, vy, vz, m.life * lifeMul * (0.6 + Math.random() * 0.6), m.size * sizeMul * (0.7 + Math.random() * 0.6), m.core.r, m.core.g, m.core.b, m.edge.r, m.edge.g, m.edge.b, m.glow, null, { lift: m.lift, drag: m.drag, swirl: m.swirl, jitter: m.jitter, opacity: this.opacity });
  }

  /** A burst from content/effects.ts, with the count, speed and size scaled for this moment. */
  play(d: BurstDef, x: number, y: number, z: number, countMul = 1, speedMul = 1, sizeMul = 1): void {
    const n = countMul >= 1 ? Math.max(1, Math.round(d.count * countMul * (0.75 + Math.random() * 0.5))) : Math.round(d.count * countMul);
    const speed = d.speed * speedMul * (0.85 + Math.random() * 0.3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.one(d, x, y, z, Math.cos(a) * s, Math.sin(a) * s, Math.random() * speed, 0.6 + Math.random() * 0.6, sizeMul * (0.7 + Math.random() * 0.6));
    }
  }

  /** One mote of a content/effects.ts burst, moving as given. */
  one(d: BurstDef, x: number, y: number, z: number, vx: number, vy: number, vz: number, lifeMul = 1, sizeMul = 1): void {
    const k = d.colourTo === undefined ? 0 : Math.random();
    const to = d.colourTo ?? d.colour;
    const ch = (sh: number): number => ((d.colour >> sh) & 255) * (1 - k) + ((to >> sh) & 255) * k;
    this.spawn({ kind: d.kind, x, y, z, vx, vy, vz, life: d.life * lifeMul, size: d.size * sizeMul, r: ch(16), g: ch(8), b: ch(0), glow: !!d.glow });
  }

  private burst(kind: ParticleKind, x: number, y: number, z: number, n: number, speed: number, r: number, g: number, b: number, glow: boolean, life = 0.6, size = 0.12): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.spawn({ kind, x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: Math.random() * speed, life: life * (0.6 + Math.random() * 0.6), size, r, g, b, glow });
    }
  }

  // ── Spell emitters: all driven by the spell's look and delivery ─────────


  onEvent(e: SimEvent, state: SimState, localId: number | null): void {
    this.work.onEvent(this, e, state, localId);
    eventPuffs(this, e, state, this.tiles, this.camX, this.camY);
    switch (e.type) {
      case 'tileBroken':
        if (this.tiles) mown(e, state, this.tiles, this);
        break;
      case 'hit': {
        if (e.parried) this.play(fx('parry'), e.x, e.y, e.z);
        else if (e.blocked) this.play(fx('block'), e.x, e.y, e.z);
        else {
          const t = state.entities.get(e.target);
          const bloody = t ? !!thingDef(CONTENT, t.def).bleeds : false;
          // Heavier, better-aimed blows throw more, and farther.
          const pw = e.power ?? 0;
          const more = 1 + (pw * 14 + Math.min(10, e.damage * 0.4)) / 8;
          // Turned by hard plate: an edge or point skids off in sparks and less blood gets out.
          const am = e.armour ? CONTENT.materials[e.armour] : undefined;
          const plate = !!am && am.hardness >= CONTENT.rules.combat.surface.spark;
          if (plate && e.kind !== 'blunt') this.play(fx('strikeSpark'), e.x, e.y, e.z, 1 + pw * 1.5, 1 + pw * 0.6);
          if (bloody) this.play(fx('blood'), e.x, e.y, e.z, plate ? more * 0.5 : more, 1 + pw * 0.8);
          else this.play(fx('hitDust'), e.x, e.y, e.z, more, 1 + pw * 0.75);
          // A brand scatters embers whatever it hits.
          const src = state.entities.get(e.source);
          const br = src?.actor?.brand ? spellFor(CONTENT, src.actor.brand.spell) : null;
          if (br) spellBurst(this, br.look, e.x, e.y, e.z, 0.3);
          if (src && heldLight(CONTENT, src)?.flame) { const em = fx('ember').colour; this.burst('spark', e.x, e.y, e.z, Math.round(6 + pw * 8), 2.5, (em >> 16) & 255, (em >> 8) & 255, em & 255, true, 0.7, 0.05); }
        }
        break;
      }
      case 'strike': {
        // What flies off comes from what was struck (material data), what the weapon is, and how hard.
        const m = CONTENT.materials[e.material];
        const hard = m?.hardness ?? 0.2;
        const deb = m?.debris;
        const scale = 0.6 + e.power * 1.2;
        if (deb) {
          const r = (deb.colour >> 16) & 255;
          const g = (deb.colour >> 8) & 255;
          const b = deb.colour & 255;
          this.burst(deb.kind, e.x, e.y, e.z, Math.round(deb.amount * scale), 2 + e.power * 2.5, r, g, b, false, 0.7, deb.size);
        }
        if (hard >= CONTENT.rules.combat.surface.spark && e.weapon !== 'blunt') this.play(fx('strikeSpark'), e.x, e.y, e.z, 1 + e.power * 1.5, 1 + e.power * 0.6);
        else if (hard >= 0.5) this.play(fx('strikeDust'), e.x, e.y, e.z, 1 + e.power * 1.6);
        if (e.recoil) this.play(fx('recoil'), e.x, e.y, e.z);
        if (this.tiles) shakeLeaves(this, e, this.tiles, state.weather);
        break;
      }
      case 'charge': {
        const c = state.entities.get(e.entity);
        if (!c) break;
        if (e.stage === 'full') this.play(fx('chargeGleam'), e.x + Math.cos(c.angle) * 0.6, e.y + Math.sin(c.angle) * 0.6, c.z + 1.2);
        break;
      }
      case 'chant': {
        const c = state.entities.get(e.entity);
        const sp = spellFor(CONTENT, e.spell);
        if (c && sp) spellHand(this, sp.look, c.pos.x, c.pos.y, c.z, c.angle);
        break;
      }
      case 'runeLinked': {
        // Each rune drawn in a raised runebook flares at the hand in the colours of the spell it makes so far.
        const c = state.entities.get(e.entity);
        const drawn = c?.actor?.sheet.drawing;
        const made = drawn?.length ? composeSpell(CONTENT, drawn) : null;
        if (c && made?.ok) spellHand(this, made.spell.look, c.pos.x, c.pos.y, c.z, c.angle);
        else if (c) this.play(fx('chargeGleam'), c.pos.x + Math.cos(c.angle) * 0.5, c.pos.y + Math.sin(c.angle) * 0.5, c.z + 1.3);
        break;
      }
      case 'spellBurst': {
        const d = spellFor(CONTENT, e.spell);
        if (d) spellBurst(this, d.look, e.x, e.y, e.z, d.burst.radius);
        break;
      }
      case 'spellBeam': {
        const d = spellFor(CONTENT, e.spell);
        if (d) spellBeam(this, d.look, e.x, e.y, e.z, e.tx, e.ty, e.tz);
        break;
      }
      case 'spellCast': {
        const d = spellFor(CONTENT, e.spell);
        const c = state.entities.get(e.entity);
        if (!d || !c) break;
        const del = d.delivery;
        if (del.type === 'nova') spellNova(this, d.look, c.pos.x, c.pos.y, c.z, del.radius);
        else if (del.type === 'body' || del.type === 'brand') spellWard(this, d.look, c.pos.x, c.pos.y, c.z);
        else if (del.type === 'cone') spellCone(this, d.look, c.pos.x, c.pos.y, c.z + 1.3, c.angle, del.range, del.width);
        // A sprite's shot leaves the sprite itself, not a hand.
        if (c.projectile) spellBurst(this, d.look, c.pos.x, c.pos.y, c.z, 0.3);
        else spellLoose(this, d.look, del.type, c.pos.x, c.pos.y, c.z, c.angle);
        break;
      }
      case 'footstep':
      case 'land':
        if (this.tiles) footfall(this, e, state, this.tiles, this.camX, this.camY);
        break;
      case 'trapSprung':
        // The floor breathes fire: a ring of flame rolling outwards.
        {
          const d = fx('trapFire');
          const z = state.entities.get(e.entity)?.z ?? 0;
          for (let i = 0; i < d.count; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = d.speed * (0.4 + Math.random() * 0.6);
            this.one(d, e.x, e.y, z, Math.cos(a) * sp, Math.sin(a) * sp, 1 + Math.random() * 3);
          }
        }
        break;
      case 'froze':
        this.play(fx('frostCreep'), e.x + 0.5, e.y + 0.5, e.z !== undefined && e.z !== GROUND_Z ? e.z + 0.5 : (this.tiles?.ground(e.x + 0.5, e.y + 0.5) ?? 0) + 0.1);
        break;
      case 'drip': {
        const d = fx('wetDrip');
        this.one(d, e.x, e.y, e.z, 0, 0, 0, (Math.sqrt((2 * Math.max(0.1, e.z - e.to)) / 9.8) + 0.1) / d.life);
        break;
      }
      case 'splash':
        if (e.vz < 0) emitSplash(this, e); // a wade's drops come along its drawn path (vfx/wakes)
        break;
      case 'ignited':
        this.play(fx('ignite'), e.x + 0.5, e.y + 0.5, e.z !== undefined && e.z !== GROUND_Z ? e.z + 0.5 : 0.3);
        break;
      case 'doused':
        this.play(fx('douse'), e.x + 0.5, e.y + 0.5, e.z !== undefined && e.z !== GROUND_Z ? e.z + 0.5 : 0.4);
        break;
      case 'impact':
        this.play(fx('impact'), e.x, e.y, e.z, 1 + e.strength * 3);
        break;
      case 'stoked':
        this.play(fx('stoked'), e.x, e.y, e.z + 0.35);
        break;
      case 'fireOut':
        this.play(fx('fireOut'), e.x, e.y, e.z + 0.35);
        break;
      case 'death':
        this.play(fx('death'), e.x, e.y, (state.entities.get(e.entity)?.z ?? this.tiles?.ground(e.x, e.y) ?? 0) + 0.5);
        break;
      case 'consumed': {
        const it = itemDef(CONTENT, e.item);
        const d = it ? CONTENT.effects[it.category] : undefined;
        const who = state.entities.get(e.entity);
        if (!it || !d || !who) break;
        const tinted: BurstDef = { ...d, colourTo: it.tint };
        // Motes at your own eye are faded out, so yours rise a little way ahead of you instead of at your mouth.
        const own = e.entity === localId;
        const dist = own ? 2.2 : 0.25;
        const arc = own ? 0.6 : Math.PI;
        for (let i = 0; i < d.count; i++) {
          const a = who.angle + (Math.random() * 2 - 1) * arc;
          const r = dist * (0.8 + Math.random() * 0.4);
          const s = d.speed * (0.3 + Math.random() * 0.7);
          const b = Math.random() * Math.PI * 2;
          this.one(tinted, e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, e.z - (own ? 0.5 : 0) + Math.random() * 0.3, Math.cos(b) * s, Math.sin(b) * s, d.speed * Math.random(), 0.6 + Math.random() * 0.6);
        }
        break;
      }
      default:
        break;
    }
  }

  /** Feed continuous emitters (burning tiles, burning bodies, torches, projectiles, rapids, kit ghosts, rain splashes). */
  emit(state: SimState, tiles: ReadonlyTiles, camX: number, camY: number, dt: number, env: Env): void {
    this.tiles = tiles;
    this.camX = camX;
    this.camY = camY;
    emitFire(this, state, tiles, camX, camY, dt);
    emitThings(this, state, camX, camY, dt);
    emitGlideTrails(this, state, camX, camY);
    emitKitGhosts(this, state, camX, camY, dt);
    this.work.emit(this, state, camX, camY);
    this.beats.emit(this, state, camX, camY);
    emitRapids(this, tiles, camX, camY, dt);
    if (env.open) dropLeaves(this, tiles, state.weather, camX, camY, dt);
    // Rain splashes on the ground around the eye.
    // Under rock only where a skylight lets it in (env.splash), so the rain shows falling through the hole from beside it.
    const rain = (env.open ? env.rain : env.splash) * (1 - env.snow);
    if (rain > 0.05) {
      const count = rain * 60 * dt * 20;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 1 + Math.random() * 14;
        const x = camX + Math.cos(a) * d;
        const y = camY + Math.sin(a) * d;
        const g = Math.max(0, tiles.ground(x, y));
        if (!env.open && !state.volume.openSky(x, y, g + 0.3)) continue;
        this.one(fx('rainSplash'), x, y, g + 0.02, 0, 0, 0.6);
      }
    }
  }

  /** Moves every particle one frame on (the wind in m/s; the ground and the 3D layer to land on; blades, spells and bodies pushing the air). */
  update(dt: number, wind: Vec2, tiles: ReadonlyTiles, volume: ReadonlyVolume, gusts?: Gusts): void {
    this.time += dt;
    this.motes.update(dt, wind, tiles, volume, gusts);
  }
}
