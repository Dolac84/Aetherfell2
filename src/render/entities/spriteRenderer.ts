import { PropRocks } from './propRocks';
import type { DrawnBody } from '../vfx/crumble';
import { HAND_DEEDS } from '../../content/handDeeds';
import type { Entity, ReadonlyTiles, SimEvent, SimState, ThingDef, SpellDef } from '../../types';
import { CONTENT, grownBy, isFloored, itemDef, mended, parseGear, thingDef } from '../../content';
import { lerp } from '../lighting';
import { sideFrom, type Projection } from '../raycaster/camera';
import { TileBillboards, type TileBillboard } from '../raycaster/tileBillboards';
import type { Still } from '../raycaster/stillness';
import { floraYear } from '../raycaster/floraYear';
import { CullFade, type CullKey } from './cullFade';
import { castReach } from '../gpu/gpuCasters';
import { lyingItem } from './itemLying';
import { itemSprite, missingSprite } from './sprites';
import type { Sprite } from './sprites';
import { flightStrip } from './flightStrip';
import { ArtSprites } from './artSprites';
import { NOT_YET, artPaintBudget, artPaintNear } from './assembler';
import { GPU_STRUCT } from '../gpu/gpuStructures';
import type { Hidden } from '../gpu/gpuHiZ';
import type { CueWorld } from './bodyCues';
import { stateArt, tieBetween } from './spriteState';
import { FarFleets } from './farFleets';

/** 0 where the 3D layer's cells are fully drawn, 1 where they have faded out (gpuStructShader's `away`). */
function farFade(d: number): number {
  const t = Math.min(1, Math.max(0, (d - (GPU_STRUCT.range - GPU_STRUCT.fade)) / GPU_STRUCT.fade));
  return t * t * (3 - 2 * t);
}

/** Time each frame may spend painting pictures it has not drawn before (creatures first, then trees). */
const PAINT_BUDGET_MS = 4;
/** Nearer than this (m) a thing is always drawn: the depth grid is a frame or two old. */
const HIDE_NEAR = 4;
/** How far round its foot (share of its height) must be out of sight too before it is left out, or a shadow you see would vanish with it. */
const SHADE_ROUND = 1.2;
/** Metres beyond the edges of the view a thing is still drawn (its picture's half width, with room to spare). */
const VIEW_MARGIN = 4;
/** Things dither out over the last `farFade` share of their `far` (culled ones fade by time: cullFade.ts). */
export const SPRITE_CULL = { farFade: 0.15 } as const;
/** The farthest any thing is drawn (m, squared, with a tick's travel spare): most of a city's folk are passed over before their def is looked up. */
const MAX_FAR2 = (Math.max(160, ...Object.values(CONTENT.things).map((d) => d.far ?? 0)) + 4) ** 2;

export interface Billboard {
  x: number;
  y: number;
  z: number;
  sprite: Sprite;
  flip: boolean;
  /** Extra tint for burning/hit. */
  heat: number;
  flash: number;
  scale: number;
  depth: number;
  /** Status colour cast (chilled, poisoned), 0..1 per channel; 1,1,1 = none. */
  tr: number;
  tg: number;
  tb: number;
  /** 0..1 opacity, drawn as a dither so distant trees hand over to the far canopy. */
  fade: number;
  /** 0..1 strength of its shadow, dithered over its picture. */
  shade: number;
  /** This one's colours for the picture's colour regions (null: the picture's own colours). */
  colours: Uint32Array | null;
  /** Share of its height its top bends in the wind (plants: gpu/gpuSway.ts); 0 or none stands still. */
  sway?: number;
  /** How far it leans just now at its top (m, east and south), or at its foot when it is `hung`. */
  leanX?: number;
  leanY?: number;
  hung?: boolean;
  /** It grows or stands on its tile and never moves: its shadow gives way to a creature's where many meet (gpuCasters.ts). */
  rooted?: boolean;
  /** Snow on what faces up of it, 0..1. */
  snow?: number;
  /** How it stands, when it keeps still as you walk round it (raycaster/stillness.ts). */
  still?: Still | null;
}

/**
 * Billboards: trees, rocks and other grown world objects near the eye (render/raycaster/tileBillboards.ts), and every
 * entity — creatures, people, props, items. Gathered each frame for the GPU to draw and light.
 */
/** Below this speed (m/s) an unlodged flier is drawn lying like any item. */
const FLIGHT_SHOWN = 3;
/** How deep a lodged point goes in (m). */
const BURIED = 0.1;
/** How brightly a shot carrying magic (its own or its bow's) shines. */
const SHOT_GLOW = 0.5;

/** The colours of the magic a shot carries, the shaft's and the bow's mixed: none, no tint. */
function shotTint(e: Entity): { r: number; g: number; b: number } | null {
  const glows: number[] = [];
  for (const id of [e.item?.id, e.sentBy]) {
    const g = id ? parseGear(CONTENT.gear, mended(id)) : null;
    const c = g?.enchant ? CONTENT.gear.enchants[g.enchant]?.glow : undefined;
    if (c !== undefined) glows.push(c);
  }
  if (!glows.length) return null;
  const mix = (sh: number): number => Math.round(glows.reduce((n, c) => n + ((c >> sh) & 255), 0) / glows.length);
  return { r: mix(16), g: mix(8), b: mix(0) };
}

export class SpriteRenderer {
  readonly flora = new TileBillboards();
  /** Turn so far of each spinning fitting (a propeller) and when it was last drawn. */
  private spins = new Map<number, { turn: number; at: number }>();
  private list: Billboard[] = [];
  private cull = new CullFade();
  private pool: Billboard[] = [];
  private art = Object.assign(new ArtSprites(), { light: this.flora.light });

  private add(x: number, y: number, z: number, sprite: Sprite, p: Projection, flip = false, heat = 0, flash = 0, scale = 1, tint: { r: number; g: number; b: number } | null = null, fade = 1, colours: Uint32Array | null = null, still: Still | null = null): Billboard | null {
    const dx = x - p.cam.x;
    const dy = y - p.cam.y;
    const fwd = dx * p.FX + dy * p.FY;
    // Its near side may be before you when its middle is not; a flat picture there is not seen.
    if (fwd < (still?.points ? -still.points.reach * scale : 0.25)) return null;
    const right = dx * p.RX + dy * p.RY;
    if (Math.abs(right) > fwd * 2 + 4) return null;
    const b = this.make(x, y, z, sprite, fwd, flip, heat, flash, scale, tint, fade, colours);
    b.still = still;
    return b;
  }

  private make(x: number, y: number, z: number, sprite: Sprite, depth: number, flip: boolean, heat: number, flash: number, scale: number, tint: { r: number; g: number; b: number } | null, fade: number, colours: Uint32Array | null): Billboard {
    const b = this.pool.pop() ?? { x: 0, y: 0, z: 0, sprite, flip, heat, flash, scale, depth: 0, tr: 1, tg: 1, tb: 1, fade, shade: fade, colours };
    b.fade = fade;
    b.shade = fade;
    b.colours = colours;
    b.tr = tint ? 0.4 + (tint.r / 255) * 0.6 : 1;
    b.tg = tint ? 0.4 + (tint.g / 255) * 0.6 : 1;
    b.tb = tint ? 0.4 + (tint.b / 255) * 0.6 : 1;
    b.x = x;
    b.y = y;
    b.z = z;
    b.sprite = sprite;
    b.flip = flip;
    b.heat = heat;
    b.flash = flash;
    b.scale = scale;
    b.depth = depth;
    b.sway = 0;
    b.leanX = 0;
    b.leanY = 0;
    b.hung = false;
    b.snow = 0;
    b.rooted = false;
    b.still = null;
    this.list.push(b);
    return b;
  }

  /** How each thing was last drawn, so its breaking can crumble that very picture (vfx/crumble.ts). */
  /** Sky companies far from everyone, as one picture each (Renderer gives it the far ground). */
  readonly fleets = new FarFleets();
  private drawn = new Map<number, DrawnBody & CullKey & { at: number }>();
  private pruned = 0;
  readonly rocks = new PropRocks();
  private remember(e: Entity, x: number, y: number, z: number, sprite: Sprite, scale: number, flip: boolean, colours: Uint32Array | null, time: number): void {
    const b = this.drawn.get(e.id);
    const vx = e.vel.x + (e.kb?.x ?? 0);
    const vy = e.vel.y + (e.kb?.y ?? 0);
    // Kept and refilled: thousands of things in view made a heap of fresh objects every frame.
    if (b) {
      b.x = x;
      b.y = y;
      b.z = z;
      b.sprite = sprite;
      b.scale = scale;
      b.flip = flip;
      b.colours = colours;
      b.at = time;
      b.vx = vx;
      b.vy = vy;
      b.vz = e.vz;
    } else this.drawn.set(e.id, { x, y, z, sprite, scale, flip, colours, at: time, vx, vy, vz: e.vz });
    if (this.drawn.size > 400 && time - this.pruned > 1) {
      this.pruned = time;
      for (const [k, o] of this.drawn) if (time - o.at > 2) this.drawn.delete(k);
    }
  }
  /** Things a hand is on its way to, looking as they did until it is there; gone from the world or not. */
  private readonly awaited = new Map<number, { until: number; b: DrawnBody }>();
  await(e: Extract<SimEvent, { type: 'handled' }>, until: number): void {
    if (HAND_DEEDS[e.how].both) return;
    const b = e.thing !== undefined ? this.drawn.get(e.thing) : e.how === 'pluck' ? this.flora.at(Math.floor(e.x), Math.floor(e.y)) : null;
    if (b) this.awaited.set(e.thing ?? -1 - this.awaited.size, { until, b: { ...b } });
  }
  private linger(p: Projection, state: SimState, time: number): void {
    for (const [id, w] of this.awaited) {
      if (time >= w.until) this.awaited.delete(id);
      else if (id < 0 || !state.entities.has(id)) this.add(w.b.x, w.b.y, w.b.z, w.b.sprite, p, w.b.flip ?? false, 0, 0, w.b.scale, null, 1, w.b.colours);
    }
  }
  /** The thing as drawn in the last moment it was seen (null if not lately); handed over once, as it breaks. */
  takeDrawn(id: number, time: number): DrawnBody | null {
    const b = this.drawn.get(id);
    this.drawn.delete(id);
    return b && time - b.at < 0.5 ? b : null;
  }
  /** Limb `k` of `region` of `e` alone, where `e` was last drawn: its crumble as it is cut off. */
  limbDrawn(e: Entity, region: string, k: number, time: number): DrawnBody | null {
    const b = this.drawn.get(e.id);
    const c = b && time - b.at < 0.5 ? this.art.limb(e, region, k) : null;
    return b && c ? { ...b, sprite: c.sprite, scale: c.scale, colours: c.colours } : null;
  }
  /** A tile's picture as last drawn (a fence, a haystack…), for its crumble. */
  tileDrawn(x: number, y: number): DrawnBody | null {
    return this.flora.at(x, y);
  }

  /** Someone threw an item: their body plays the throw. */
  castOff(id: number, spell: SpellDef): void {
    this.art.castOff(id, spell);
  }
  thrown(id: number): void {
    this.art.thrown(id);
  }

  /** Everything to draw this frame (trees, props, creatures, items) as billboards; the GPU path draws them itself. */
  collect(p: Projection, state: SimState, tiles: ReadonlyTiles, localId: number | null, alphaOf: (e: Entity) => number, time: number, hitFlash: Map<number, number>, hidden: Hidden | null = null): readonly Billboard[] {
    for (const b of this.list) this.pool.push(b);
    this.list.length = 0;
    this.cull.begin(time);
    const world = { tiles, wind: state.weather.wind, things: state.entities, tick: state.tick };
    // One painting budget for the whole frame, opened before anything picks a picture: opened later,
    // creatures always found it spent and kept one picture per side (no walking, no swings).
    artPaintBudget(PAINT_BUDGET_MS);
    for (const e of state.entities.values()) {
      if (e.id === localId || (e.pos.x - p.cam.x) ** 2 + (e.pos.y - p.cam.y) ** 2 > MAX_FAR2) continue;
      const alpha = alphaOf(e);
      const x = lerp(e.prev.x, e.pos.x, alpha);
      const y = lerp(e.prev.y, e.pos.y, alpha);
      const z = lerp(e.prevZ, e.z, alpha);
      const dx = x - p.cam.x;
      const dy = y - p.cam.y;
      const def = thingDef(CONTENT, e.def);
      const far = def.far ?? 160;
      if (dx * dx + dy * dy > far * far) continue;
      // Out of view (behind, or off either side by more than a big thing's width): no picture is picked or painted.
      const ahead = dx * p.FX + dy * p.FY;
      if (!def.craft && !e.tether && (ahead < -VIEW_MARGIN || Math.abs(dx * p.RX + dy * p.RY) > ((ahead + VIEW_MARGIN) * p.W) / (2 * p.F) + VIEW_MARGIN)) continue;
      // Wholly behind walls (a dense city hides most of its folk): a box a little bigger than the body, for what it holds.
      if (hidden && !def.craft && !e.tether && dx * dx + dy * dy > HIDE_NEAR * HIDE_NEAR && hidden(x, y, z, Math.max(def.body.radius, def.body.height * SHADE_ROUND) + 0.5, def.body.height * 1.3 + 0.5)) continue;
      // Held by a blow (hitstop), a body trembles side to side.
      const fz = (e.freeze ?? 0) > 0 ? Math.sin(time * CONTENT.viewmodel.bite.body.hz * 2 * Math.PI) * CONTENT.viewmodel.bite.body.shake : 0;
      this.entity(e, def, x + p.RX * fz, y + p.RY * fz, z, Math.hypot(dx, dy), p, state, alphaOf, time, hitFlash, world);
    }
    this.linger(p, state, time);
    // Sky companies far from everyone: one picture of their ship each, where their unit flies.
    this.fleets.each(state, alphaOf, p.cam.x, p.cam.y, (e, def, x, y, z, d) => this.entity(e, def, x, y, z, d, p, state, alphaOf, time, hitFlash, world, true));
    // Flora after: when a dense forest passes the GPU's billboard cap, trees drop out, never creatures or items.
    this.flora.each(tiles, p.cam.x, p.cam.y, p.cam.z, p.FX, p.FY, p.RX, p.RY, floraYear(state.weather, state.realm), (t, fade, burning) => {
      const b = this.add(t.x, t.y, t.z, t.sprite, p, false, burning ? 0.3 : 0, 0, t.scale, t.tint, fade, t.colours, t.still);
      if (b) {
        b.sway = t.sway;
        b.snow = t.snow;
        b.rooted = true;
        b.shade = this.cull.drawn(t, -1, fade);
      }
    });
    // Just culled (left the view, behind a wall): dissolves, picture and shadow, last in the list so a full cap drops it first.
    this.cull.end((key, id) => this.stillThere(key, id, state, alphaOf) && castReach(key.x - p.cam.x, key.y - p.cam.y) > 0, (k, fade, shade, id) => {
      const b = this.make(k.x, k.y, k.z, k.sprite, 0, k.flip ?? false, 0, 0, k.scale, k.tint ?? null, fade, k.colours);
      b.snow = k.snow ?? 0;
      b.shade = shade;
      b.rooted = id < 0;
      b.still = k.still ?? null;
    });
    for (const b of this.list) b.shade *= castReach(b.x - p.cam.x, b.y - p.cam.y);
    return this.list;
  }

  /** A culled thing is faded only while it still stands (a broken one crumbles instead); an entity's copy follows it. */
  private stillThere(key: CullKey, id: number, state: SimState, alphaOf: (e: Entity) => number): boolean {
    if (id < 0) {
      const t = key as TileBillboard;
      return t.chunk.kind[t.idx] === t.kind;
    }
    const e = state.entities.get(id);
    if (!e || this.drawn.get(id) !== key) return false;
    const a = alphaOf(e);
    key.x = lerp(e.prev.x, e.pos.x, a);
    key.y = lerp(e.prev.y, e.pos.y, a);
    key.z = lerp(e.prevZ, e.z, a) - (e.player && (isFloored(CONTENT, e) || e.player.rest) ? 0.6 : 0);
    return true;
  }

  /** One thing's billboard at its drawn place, `d` m from the eye. */
  private entity(e: Entity, def: ThingDef, x: number, y: number, z: number, d: number, p: Projection, state: SimState, alphaOf: (e: Entity) => number, time: number, hitFlash: Map<number, number>, world: CueWorld, stand = false): void {
    // A craft is drawn as its cells up close; its picture dithers in over the same band its cells dither out.
    // Anything else dithers out over the last part of its range instead of stopping dead there. A far fleet's stand-in
    // has no cells to take over up close (no ship built yet, or a friend's not in their feed): its picture stays.
    const far = def.far ?? 160;
    const fade = def.craft && !stand ? farFade(d) : Math.min(1, (far - d) / (far * SPRITE_CULL.farFade));
    if (fade <= 0) return;
    // Creatures, people and props are built from their art recipe: an opened container shows its `…Open` recipe if it has one.
    // A chain or rope ladder hangs from its tie aboard a craft, drawn where the craft is drawn (even with no picture of its own).
    const tie = e.tether ? tieBetween(state, e.tether, alphaOf) : undefined;
    if (tie) this.chain(tie, x, y, z, p, def.links);
    // A prisoner's rope, from the hand that leads them (or the post) to their wrists.
    const keeper = e.ai?.bound ? state.entities.get(e.ai.bound.by) : undefined;
    if (keeper && !keeper.dead) {
      const a = alphaOf(keeper);
      const kx = lerp(keeper.prev.x, keeper.pos.x, a);
      const ky = lerp(keeper.prev.y, keeper.pos.y, a);
      const k = Math.min(1, 0.35 / (Math.hypot(x - kx, y - ky) || 1));
      this.chain({ x: kx + (x - kx) * k, y: ky + (y - ky) * k, z: lerp(keeper.prevZ, keeper.z, a) + (keeper.actor ? 0.95 : 1.3) }, x, y, z + 0.5, p, { art: 'ropeTwist', every: 0.12 });
    }
    if (e.item && this.flight(e, x, y, z, p, state, fade)) return;
    let s: Sprite | null;
    let facing = false;
    let scale = 1;
    let sink = 0;
    let colours: Uint32Array | null = null;
    let still: Still | null = null;
    const lying = (e.item && def.sprite === 'item' && lyingItem(e.item.id)) || undefined;
    const artId = lying ? lying.key : def.sprite === null ? undefined : stateArt(def, e, def.sprite, this.spun(state, e, def, time));
    const art = lying ? lying.def : artId !== undefined ? CONTENT.art[artId] : undefined;
    if (art && artId !== undefined) {
      artPaintNear(d);
      const c = this.art.pick(e, artId, art, p, time, world, lying);
      s = c.sprite;
      scale = c.scale * grownBy(CONTENT, state.tick, e);
      colours = c.colours;
      still = c.still ?? null;
    } else {
      s = this.spriteFor(e);
      // Face the way it moves, as seen from where the camera stands.
      const { rx, ry } = sideFrom(p, e.pos.x, e.pos.y);
      const vr = e.vel.x * rx + e.vel.y * ry;
      facing = !e.item && (Math.abs(vr) > 0.1 ? vr < 0 : Math.cos(e.angle) * rx + Math.sin(e.angle) * ry < 0);
      if (e.player && (isFloored(CONTENT, e) || e.player.rest)) sink = 0.6;
    }
    if (!s || s === NOT_YET) return;
    const as = this.awaited.size && !e.actor ? this.awaited.get(e.id)?.b : undefined;
    if (as) (s = as.sprite), (scale = as.scale), (colours = as.colours), (still = null);
    const flash = hitFlash.get(e.id) ?? 0;
    // Glowing statuses (burning) make the sprite glow; the others tint it.
    let tint: { r: number; g: number; b: number } | null = null;
    let glow = 0;
    for (const id in e.status) {
      const st = CONTENT.statuses[id];
      if (!st || !((e.status[id] ?? 0) > 0)) continue;
      if (st.light) glow = 0.4;
      else if (st.tint) tint = st.tint;
    }
    // Asleep in a bed: laid on the bed's own picture, as that is painted (looked down on by its `lean`), just before it.
    const bed = state.entities.get((e.player?.rest ?? e.ai?.asleep)?.bed ?? -1);
    if (bed) {
      const a = alphaOf(bed);
      const [bx, by, bz] = [lerp(bed.prev.x, bed.pos.x, a), lerp(bed.prev.y, bed.pos.y, a), lerp(bed.prevZ, bed.z, a)];
      this.art.lieIn(bed.id, time);
      const lean = this.art.leanOn(bed.id);
      const [deep, right] = [(x - bx) * p.FX + (y - by) * p.FY, (x - bx) * p.RX + (y - by) * p.RY];
      const off = deep * 0.05 - 0.05;
      x = bx + p.RX * right + p.FX * off;
      y = by + p.RY * right + p.FY * off;
      z = bz + (z - bz) * Math.cos(lean) + deep * Math.sin(lean);
    }
    const b = this.add(x, y, z - sink, s, p, facing, glow, flash, scale, tint, fade, colours, still);
    this.remember(e, x, y, z - sink, s, scale, facing, colours, time);
    if (b && !def.actor && !e.item) {
      const l = this.rocks.lean(e, def, state.weather.wind, () => state.volume.openSky(e.pos.x, e.pos.y, e.z + def.body.height), time);
      if (l) (b.leanX = l.x), (b.leanY = l.y), (b.hung = l.hung);
    }
    const rec = this.drawn.get(e.id);
    if (b && rec) (rec.still = still), (b.shade = this.cull.drawn(rec, e.id, fade));
  }

  /** A chain from its tie aboard down to the ring of the thing at (x, y, z): links every 0.15 m, sagging a little when slack. */
  private chain(top: { x: number; y: number; z: number }, x: number, y: number, z: number, p: Projection, look?: { art: string; every: number }): void {
    const link = this.art.still(look?.art ?? 'chainLink');
    if (!link) return;
    const bz = z + 0.5;
    const len = Math.hypot(x - top.x, y - top.y, bz - top.z);
    const n = Math.min(400, Math.ceil(len / (look?.every ?? 0.15)));
    const sag = Math.min(1.5, Math.hypot(x - top.x, y - top.y) * 0.04);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.add(top.x + (x - top.x) * t, top.y + (y - top.y) * t, top.z + (bz - top.z) * t - sag * 4 * t * (1 - t) - 0.08, link.sprite, p, false, 0, 0, 1, null, 1, link.colours);
    }
  }

  /**
   * Something flying point-first (an arrow): drawn along the way it flies, or the way it went in where it is lodged
   * (turned with the body it is in), its point a little buried. False when it is neither, and so drawn as any item.
   */
  private flight(e: Entity, x: number, y: number, z: number, p: Projection, state: SimState, fade: number): boolean {
    if (!e.item || !itemDef(CONTENT, e.item.id)?.flies) return false;
    const st = e.stuck;
    let dx: number;
    let dy: number;
    let dz: number;
    if (st) {
      const h = st.in !== undefined ? state.entities.get(st.in) : undefined;
      const c = h ? Math.cos(h.angle) : 1;
      const sn = h ? Math.sin(h.angle) : 0;
      dx = st.d.x * c - st.d.y * sn;
      dy = st.d.x * sn + st.d.y * c;
      dz = st.d.z;
    } else {
      const v = Math.hypot(e.vel.x, e.vel.y, e.vz);
      if (v < FLIGHT_SHOWN) return false;
      dx = e.vel.x / v;
      dy = e.vel.y / v;
      dz = e.vz / v;
    }
    const strip = flightStrip(e.item.id);
    if (!strip) return false;
    const tip = st ? BURIED : strip.length * 0.5;
    const tint = shotTint(e);
    for (const dot of strip.dots) {
      const k = tip - (1 - dot.at) * strip.length;
      this.add(x + dx * k, y + dy * k, z + dz * k - dot.sprite.worldH * 0.5, dot.sprite, p, false, tint ? SHOT_GLOW : 0, 0, 1, tint, fade);
    }
    return true;
  }

  /** A spinning fitting's turn so far (frames), run on by the speed of the craft it is fitted to since the last picture. */
  private spun(state: SimState, e: Entity, def: ThingDef, time: number): number {
    const strokes = def.station?.strokes && e.control ? Math.abs(e.control.v) * 7 : 0;
    if (!def.spin && !def.station?.strokes) return 0;
    const c = e.ride ? state.entities.get(e.ride.craft)?.craft : undefined;
    const s = this.spins.get(e.id) ?? { turn: 0, at: time };
    s.turn += (def.spin ? Math.hypot(c?.vel.x ?? 0, c?.vel.y ?? 0) * def.spin.turn : strokes) * Math.max(0, Math.min(0.25, time - s.at));
    s.at = time;
    this.spins.set(e.id, s);
    if (this.spins.size > 400) for (const [k, o] of this.spins) if (time - o.at > 2) this.spins.delete(k);
    return Math.floor(s.turn);
  }

  /** The missing-picture checks for an unknown item or sprite name. */
  private spriteFor(e: Entity): Sprite | null {
    const name = thingDef(CONTENT, e.def).sprite;
    if (name === null) return null;
    if (name === 'item') return e.item ? itemSprite(e.item.id) : null;
    return missingSprite();
  }
}
