/**
 * The GPU pipeline (stage 1: terrain, sky, air motes, post). One WebGL2 canvas at the same low resolution as the CPU
 * view, one shared depth buffer, passes in this order: sky, terrain (LOD clipmap), air motes, post (dither, tints).
 * Read-only on sim state; the CPU renderer stays alongside until the last stage is verified (docs/GPU-RENDER.md).
 */
import type { MossRings } from './gpuMoss';
import type { JobPool } from '../../jobs/jobPool';
import { CONTENT } from '../../content';
import type { AirDef, WorldSampler } from '../../types';
import type { Env } from '../lighting';
import type { TerrainLod } from '../raycaster/terrainLod';
import type { ReadonlyTiles, ReadonlyVolume, VolumeFrame, WeatherState } from '../../types';
import type { Billboard } from '../entities/spriteRenderer';
import type { LightMap } from '../lighting';
import type { Surface } from '../vfx/glow';
import { GpuAir } from './gpuAir';
import { GpuRuneCircle } from './gpuRuneCircle';
import type { GroundCircle } from '../vfx/runeCircles';
import { GpuSpeedLines } from './gpuSpeedLines';
import { GpuMiniMap } from './gpuMiniMap';
import type { HeldMap, PagePlace } from '../bookMap';
import type { MiniLabel, MiniMapFrame } from '../miniMap';
import { GpuClouds } from './gpuClouds';
import { GpuGodRays, sunOnScreen } from './gpuGodRays';
import { GpuBloom } from './gpuBloom';
import { GpuEyes } from './gpuEyes';
import { GpuOverlay } from './gpuOverlay';
import { GpuRain } from './gpuRain';
import { GpuMotes, type MoteData } from './gpuMotes';
import { GpuLight, type LightQuality } from './gpuLight';
import { GpuReflect } from './gpuReflect';
import { GpuHiZ } from './gpuHiZ';
import { GpuSolid, sendDoors } from './gpuSolid';
import { GpuSurfaceFog } from './gpuSurfaceFog';
import type { DoorSwings } from '../doorSwings';
import type { FogStirs } from '../vfx/fogStirs';
import type { WarpData } from './gpuWarp';
import { GpuCasters } from './gpuCasters';
import { GpuFarShade } from './gpuFarShade';
import { GpuSprites } from './gpuSprites';
import { WindSway } from './gpuSway';
import { GpuPost } from './gpuPost';
import type { PostParams } from './gpuPost';
import { GpuSky } from './gpuSky';
import type { FallingStar } from '../fallingStars';
import { GpuSheets } from './gpuSheets';
import { makeSurfaceAtlas } from './gpuSurfaces';
import { GpuStructures } from './gpuStructures';
import { GpuFarLights } from './gpuFarLights';
import { GpuFarBuildings } from './gpuFarBuildings';
import type { HeartView } from '../heartView';
import { GpuYear } from './gpuYear';
import { GpuTerrain } from './gpuTerrain';
import { GpuTracks } from './gpuTracks';
import type { Tracks } from '../vfx/tracks';
import type { NearBody } from '../vfx/wakes';
import { GpuBlades } from './gpuBlades';
import { GpuTileBlocks } from './gpuTileBlocks';
import { camBasis, FAR, NEAR, viewProj } from './glUtil';
import type { GpuCard } from './gpuCard';
import { following, programReady, programsBuilt } from './gpuPrograms';
import type { Ripples } from './gpuWater';
import { GpuWaterField } from './gpuWaterWake';
import { GpuHullWater } from './gpuHullWater';

const ORIGIN = { x: 0, y: 0, z: 0 } as const;
const NONE: ReadonlySet<number> = new Set();

/** Seconds in which what follows the first picture (sun rays, glow, reflections) comes in. */
const GROW = 1.5;

/** No wind, where the air is still. */
const STILL = { x: 0, y: 0 } as const;

export interface GpuFrame {
  fallingStars: readonly FallingStar[];
  eye: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  /** Lean of the view to the right (radians). */
  roll?: number;
  fovDegrees: number;
  env: Env;
  weather: WeatherState;
  volume: ReadonlyVolume;
  /** What the wonders' hearts do to the view. */
  hearts?: HeartView;
  /** Moving frames (airships) where they are drawn this frame (between ticks). */
  frames?: readonly VolumeFrame[];
  lightmap: LightMap;
  /** How the light pass works (Video settings). */
  light: LightQuality;
  tiles: ReadonlyTiles;
  /** Doors on the move. */
  doors: DoorSwings;
  /** Burning ground spots (smoke sources; the 3D layer's are in `volume`). */
  burning: ReadonlySet<number>;
  billboards: readonly Billboard[];
  /** Every particle (vfx/motes.ts): lit ones drawn in the surface pass, shining ones added over the lit scene. */
  motes: MoteData;
  /** Wind across your view (for the rain slant). */
  windSide: number;
  /** Paints the held item into the overlay buffer. */
  paintHand: ((s: Surface) => void) | null;
  realm: string;
  time: number;
  /** Rings on the water from things that fell or waded in. */
  ripples: Ripples;
  tracks: Tracks;
  /** The nearest bodies: they part the standing grass (gpuBlades). */
  bodies?: readonly NearBody[];
  /** Rings of light running out through glowing moss from steps. */
  moss: MossRings;
  /** What stirs the surface fog this frame. */
  fogStirs: FogStirs;
  /** The map's miniature round you, while it is open or closing (null: none). */
  miniMap: MiniMapFrame | null;
  /** The small one over your open runebook, asked for once the book under it is painted. */
  heldMap?: () => HeldMap | null;
  /** Where the open book's pages are, for the blocks that stream between them and the map; asked for likewise. */
  mapPage?: () => PagePlace;
  /** Air bent by heat and blasts (post pass). */
  airWarps?: WarpData;
  runeCircles?: readonly GroundCircle[];
  post: PostParams;
}

interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

const NONE_NEAR: readonly NearBody[] = [];

/** Parts the first picture of the page is drawn in, one more each frame (`pause`). */
const PARTS = 10;

/** A pass the first picture can do without: skipped until its programs are built, then grown in. */
class Follower<T> {
  readonly pass: T;
  private readonly programs: readonly WebGLProgram[];
  private since: number | null = null;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly card: GpuCard, make: () => T) {
    ({ pass: this.pass, programs: this.programs } = following(gl, make));
  }

  /** 0 (not ready: do not draw it) .. 1 at `time` (s). */
  grown(time: number): number {
    if (this.since === null) {
      // One new pass at a time, none before the first picture stands: a first draw can hold the page.
      if (this.card.worn < PARTS || this.card.busy || !this.programs.every((p) => programReady(this.gl, p))) return 0;
      this.since = time;
      this.card.begun = true;
    }
    return Math.max(0.001, Math.min(1, (time - this.since) / GROW));
  }
}

export class GpuRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly host: HTMLCanvasElement;
  /** Where the page laid the host out, read just after it did (never in the middle of a frame, when it would have to lay out on the spot). */
  private spot = { left: 0, top: 0 };
  private readonly laid: ResizeObserver;
  private readonly gl: WebGL2RenderingContext;
  private readonly terrain: GpuTerrain;
  private readonly year: GpuYear;
  private readonly sheets: GpuSheets;
  private readonly structures: GpuStructures;
  private readonly farBuildings: GpuFarBuildings;
  private readonly farLights: GpuFarLights;
  private readonly blocks: GpuTileBlocks;
  private readonly light: GpuLight;
  private readonly reflect: GpuReflect;
  /** Last frames' world depth in coarse tiles: things wholly behind it are not picked or painted. */
  readonly hiz: GpuHiZ;
  private readonly solid: GpuSolid;
  private readonly casters: GpuCasters;
  private readonly farShade: GpuFarShade;
  private readonly sprites: GpuSprites;
  private readonly sway = new WindSway();
  private readonly fx: GpuRain;
  private readonly motes: GpuMotes;
  private readonly blades: Follower<GpuBlades>;
  private readonly overlay: GpuOverlay;
  private readonly sky: GpuSky;
  private readonly clouds: GpuClouds;
  private readonly surfaceFog: Follower<GpuSurfaceFog>;
  private readonly rays: Follower<GpuGodRays>;
  private readonly air: GpuAir;
  private readonly waterField: Follower<GpuWaterField>;
  private readonly hullWater: Follower<GpuHullWater>;
  private readonly runeCircle: Follower<GpuRuneCircle>;
  private readonly speedLines: Follower<GpuSpeedLines>;
  private readonly miniMap: Follower<GpuMiniMap>;
  private readonly post: GpuPost;
  private readonly bloom: Follower<GpuBloom>;
  /** Null: the card cannot keep their state (no float targets). */
  private readonly eyes: Follower<GpuEyes> | null;
  private reflectSince: number | null = null;
  private readonly timer: TimerExt | null;
  private query: WebGLQuery | null = null;
  private frames = 0;
  private biomeAir: AirDef | undefined;
  /** GPU time of a frame in ms (0 when the browser cannot measure it). */
  gpuMs = 0;

  constructor(private readonly card: GpuCard, lod: TerrainLod, private readonly sampler: WorldSampler, tiles: ReadonlyTiles, quality: LightQuality, jobs: JobPool) {
    // Every pass's shaders build side by side while the menu stays live; `built` says how far they are. Nothing in a
    // constructor may ask a program anything (places, uniforms): that waits until it is built.
    const gl = (this.gl = card.open());
    this.canvas = card.canvas;
    this.host = card.host;
    const look = (): void => void (this.spot = { left: this.host.offsetLeft, top: this.host.offsetTop });
    look();
    this.laid = new ResizeObserver(look);
    this.laid.observe(this.host);
    if (this.host.parentElement) this.laid.observe(this.host.parentElement);
    const later = <T>(make: () => T): Follower<T> => new Follower(gl, card, make);
    const surf = makeSurfaceAtlas(gl);
    this.year = new GpuYear(gl);
    this.sheets = new GpuSheets(gl);
    this.light = new GpuLight(gl);
    this.reflect = new GpuReflect(gl);
    this.hiz = new GpuHiZ(gl);
    this.solid = new GpuSolid(gl);
    this.terrain = new GpuTerrain(gl, lod, tiles, surf, this.year);
    this.terrain.tracks = new GpuTracks(gl);
    this.casters = new GpuCasters(gl);
    this.farShade = new GpuFarShade(gl, this.terrain);
    this.structures = new GpuStructures(gl, surf, this.year, this.sheets);
    this.farBuildings = new GpuFarBuildings(gl, surf, sampler, lod, jobs, this.year, this.sheets);
    this.farLights = new GpuFarLights(gl, this.farBuildings);
    this.farShade.setWonders(this.farBuildings.wonders);
    this.blocks = new GpuTileBlocks(gl, surf, this.year, this.sheets);
    this.sprites = new GpuSprites(gl);
    this.fx = new GpuRain(gl);
    this.motes = new GpuMotes(gl);
    this.blades = later(() => new GpuBlades(gl));
    this.overlay = new GpuOverlay(gl);
    this.sky = new GpuSky(gl);
    this.clouds = new GpuClouds(gl);
    this.surfaceFog = later(() => new GpuSurfaceFog(gl, this.clouds));
    this.terrain.air = this.surfaceFog.pass;
    this.clouds.map.useJobs(jobs, () => sampler.source?.()?.seed ?? null);
    this.farShade.setClouds(this.clouds.map);
    this.rays = later(() => new GpuGodRays(gl));
    this.air = new GpuAir(gl);
    this.post = new GpuPost(gl);
    this.bloom = later(() => new GpuBloom(gl));
    this.eyes = gl.getExtension('EXT_color_buffer_float') ? later(() => new GpuEyes(gl)) : null;
    this.light.program(quality);
    if (quality.reflections !== 'off') following(gl, () => this.reflect.warm(quality.reflections === 'traced'));
    this.waterField = later(() => new GpuWaterField(gl));
    this.hullWater = later(() => new GpuHullWater(gl));
    this.runeCircle = later(() => new GpuRuneCircle(gl));
    this.speedLines = later(() => new GpuSpeedLines(gl));
    this.miniMap = later(() => new GpuMiniMap(gl, this.terrain, this.year, lod));
    this.miniMap.pass.setClouds(this.clouds.map);
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
  }

  /** The names over the small map in your book. */
  readonly heldLabels: MiniLabel[] = [];

  /** Names over the map's marks, placed on screen this frame. */
  get mapLabels(): readonly MiniLabel[] {
    return this.miniMap.pass.labels;
  }

  /** How many of the shaders a picture needs are built (a broken one throws); drawing waits for all of them. */
  built(): { done: number; total: number } {
    return programsBuilt(this.gl, this.card.worn >= PARTS);
  }

  /** How much of the page's first picture has been drawn. */
  get worn(): { done: number; total: number } {
    return { done: this.card.worn, total: PARTS };
  }

  /**
   * The page's first picture is drawn a part more each frame, under the cover: the driver finishes a shader at its first
   * draw, and all of them in one frame froze the page. True: this frame ends here (part `n` had not been drawn before).
   */
  private pause(n: number): boolean {
    if (this.card.worn >= n) return false;
    this.card.worn = n;
    this.card.mark();
    if (this.query && this.timer) {
      this.gl.endQuery(this.timer.TIME_ELAPSED_EXT);
      this.gl.deleteQuery(this.query);
      this.query = null;
    }
    return true;
  }

  /** Readies the land round the eye while the shaders still build. */
  prepare(x: number, y: number): void {
    this.terrain.update(x, y);
  }

  /** The land and buildings near the eye are all there. */
  get settled(): boolean {
    return this.terrain.settled && this.structures.settled && this.sheets.settled;
  }

  /** A lightning strike at (x, y), drawn as a bolt from its cloud. */
  strike(x: number, y: number, time: number): void {
    this.clouds.strike(x, y, time);
  }

  forget(): void {
    this.terrain.forget();
    this.structures.forget();
  }

  dispose(): void {
    this.laid.disconnect();
    this.card.clear();
  }

  private fit(): void {
    const { width, height, style } = this.host;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const own = this.canvas.style;
    const [left, top] = [`${this.spot.left}px`, `${this.spot.top}px`];
    if (own.width !== style.width) own.width = style.width;
    if (own.height !== style.height) own.height = style.height;
    if (own.left !== left) own.left = left;
    if (own.top !== top) own.top = top;
  }

  draw(f: GpuFrame): void {
    const gl = this.gl;
    if (this.card.worn < PARTS && this.card.busy) return;
    this.fit();
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.frames++;
    this.readTimer();
    const timing = this.timer && !this.query;
    if (timing && this.timer) {
      this.query = gl.createQuery();
      if (this.query) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, this.query);
    }
    const cam = camBasis(f.yaw, f.pitch, f.fovDegrees, w / h, f.roll ?? 0);
    const vp = viewProj(f.eye, cam, NEAR, FAR);
    this.year.update(f.weather, f.realm, this.sampler.source?.()?.seed ?? 0, f.eye.x, f.eye.y);
    this.terrain.update(f.eye.x, f.eye.y);
    this.sheets.step();
    if (this.pause(1)) return;
    this.terrain.carve(f.eye.x, f.eye.y);
    this.terrain.tracks?.upload(f.tracks);
    this.light.upload(f.lightmap.lights, f.eye.x, f.eye.y);
    sendDoors(this.gl, f.doors);
    this.solid.update(f.eye, f.tiles, f.volume, f.frames ?? [], f.doors, f.time);
    if (this.pause(2)) return;
    // The air and its cloud shadows are built before the light pass reads them.
    this.clouds.prepare(f.eye, f.env, f.weather, f.time, { tiles: f.tiles, burning: f.burning, volume: f.volume });
    const fog = this.surfaceFog.grown(f.time) > 0;
    if (fog) this.surfaceFog.pass.step(f.time, f.realm, f.env, f.weather, f.eye, this.solid, this.clouds, f.fogStirs, f.tiles);
    if (this.waterField.grown(f.time) > 0) this.waterField.pass.step(f.time, f.realm, f.eye, f.tiles, f.ripples.waders, f.ripples.drops, f.ripples.field);
    if (this.pause(3)) return;
    this.sky.paint();
    this.post.begin(w, h);
    this.sky.draw(cam, f.eye, f.env, f.time, f.fallingStars);
    if (this.pause(4)) return;
    this.post.surfaces(true);
    this.sway.update(f.env.open ? f.weather.wind : STILL, f.time);
    // Walls near the eye first, then the land, then what lies farther: little is painted that something nearer hides.
    this.blocks.draw(vp, f.eye, f.env, f.tiles, f.time, f.moss, f.doors);
    if (this.pause(5)) return;
    this.sprites.drawSolid(vp, cam, f.eye, f.env, f.billboards, this.sway, { depth: this.post.depthTexture, w, h, back: this.post.sceneTarget });
    this.structures.scene = this.post.sceneTarget;
    const land = (): void => {
      // Standing grass before the ground it hides.
      if (this.blades.grown(f.time) > 0) this.blades.pass.draw(vp, cam, h, f.eye, f.env, f.tiles, f.bodies ?? NONE_NEAR, f.time, this.sway, this.year, this.terrain, this.surfaceFog.pass);
      this.terrain.draw(vp, f.eye, f.env, f.time, f.ripples, this.sway, f.moss, f.hearts);
    };
    this.structures.draw(vp, cam, w, h, f.time, f.eye, f.env, f.volume, NEAR, FAR, f.frames ?? [], f.moss, f.doors, land);
    if (this.pause(6)) return;
    if (this.hullWater.grown(f.time) > 0) this.hullWater.pass.draw(vp, f.eye, f.env, f.time, f.ripples);
    this.farBuildings.draw(vp, cam, f.eye, f.env, f.volume, f.hearts?.spent ?? NONE);
    this.hiz.capture(this.post.depthTexture, w, h, vp, f.eye, NEAR, FAR, this.post.sceneTarget);
    this.sprites.draw(vp, cam, f.eye, f.env, this.sway);
    this.motes.drawLit(vp, cam, f.env, h, f.motes);
    this.post.surfaces(false);
    if (this.pause(7)) return;
    this.casters.update(this.sprites.casters, this.solid.origin.x, this.solid.origin.y);
    // Every pixel's surface is known now: light all of them in one pass (sky, sun, lights, each with its shadow rays).
    const s = this.post.surfaceTextures;
    this.light.draw(cam, f.eye, f.env, f.light, s.alb, s.nrm, this.post.depthTexture, this.post.litTarget, this.solid, this.casters, this.farShade, w, h, NEAR, FAR, f.time);
    if (this.pause(8)) return;
    // Shiny surfaces (wet, ice, polished stuff) mirror the lit scene: from the screen or by a ray through the solid field.
    let mirror = f.light.reflections === 'off' ? null : this.reflect.kind(f.light.reflections === 'traced');
    if (mirror !== null && this.reflectSince === null) {
      if (this.card.worn < PARTS || this.card.busy) mirror = null;
      else this.card.begun = true;
    }
    if (mirror !== null) this.reflect.draw(mirror, Math.min(1, (f.time - (this.reflectSince ??= f.time)) / GROW), cam, vp, f.eye, f.env, s.alb, s.nrm, this.post.depthTexture, this.post.sceneTarget, this.post.litTarget, this.solid, this.casters, w, h, NEAR, FAR);
    if (f.runeCircles?.length && this.runeCircle.grown(f.time) > 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.post.litTarget);
      gl.viewport(0, 0, w, h);
      this.runeCircle.pass.draw(f.runeCircles, cam, f.eye, this.post.depthTexture, w, h, NEAR, FAR);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.post.sceneTarget);
    gl.viewport(0, 0, w, h);
    this.farLights.draw(vp, cam, f.eye, f.env, h, f.lightmap.far, f.lightmap.farCount, f.hearts);
    this.clouds.draw(cam, f.eye, f.env, f.weather, w, h, this.post.depthTexture, this.post.litTarget, this.post.sceneTarget, NEAR, FAR, f.time);
    if (this.pause(9)) return;
    const rays = this.rays.grown(f.time);
    if (rays > 0) this.rays.pass.draw(cam, f.env, w, h, this.post.depthTexture, this.clouds.cover, this.post.sceneTarget, { eye: f.eye, solid: this.solid, casters: this.casters, farShade: this.farShade, near: NEAR, far: FAR, amount: f.post.fx.shafts, grown: rays });
    gl.viewport(0, 0, w, h);
    const vp0 = viewProj(ORIGIN, cam, NEAR, FAR);
    if (fog) this.surfaceFog.pass.draw(vp0, f.eye, f.env, f.time, this.solid, this.light, f.post.fx.pixelFog, f.ripples);
    if (this.frames % 30 === 1) this.biomeAir = CONTENT.biomes[this.sampler.sample(f.eye.x, f.eye.y, 1).biome]?.air;
    const air = CONTENT.realms[f.realm]?.air ?? this.biomeAir;
    this.air.draw(vp, f.eye, air, f.time, 0.35 + 0.65 * f.env.day, f.env.open ? f.weather.wind : STILL);
    if (this.speedLines.grown(f.time) > 0) this.speedLines.pass.draw(vp, f.eye, f.time, 0.35 + 0.65 * f.env.day);
    if (this.miniMap.grown(f.time) > 0) this.miniMap.pass.draw(vp0, f.eye, f.env, f.miniMap, f.time, undefined, { target: this.post.sceneTarget, w, h, near: NEAR, far: FAR });
    this.motes.drawShine(vp, cam, f.env, h, f.motes);
    this.fx.drawRain(f.env, w, h, f.windSide, f.time);
    if (this.pause(10)) return;
    // Before the hand: a torch held up close is not what you look at.
    const open = f.post.fx.eyes ? (this.eyes?.grown(f.time) ?? 0) : 0;
    const eyes = open > 0 && this.eyes ? { state: this.eyes.pass.look(this.post.colourTexture, w, h, f.time, f.env.flash > 0, f.post.asleep ?? false), k: open } : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.post.sceneTarget);
    gl.viewport(0, 0, w, h);
    f.paintHand?.(this.overlay.begin(w, h));
    const page = f.miniMap && this.miniMap.grown(f.time) > 0 ? f.mapPage?.() : undefined;
    if (page) this.miniMap.pass.stream(vp0, f.eye, f.env, f.miniMap, page, f.time);
    if (f.paintHand) this.overlay.draw();
    if (page?.book) this.miniMap.pass.stream(vp0, f.eye, f.env, f.miniMap, page, f.time, true);
    const held = f.heldMap?.() ?? null;
    this.heldLabels.length = 0;
    if (held && this.miniMap.grown(f.time) > 0) this.miniMap.pass.draw(viewProj(ORIGIN, held.view, NEAR, FAR), held.eye, f.env, held.frame, f.time, this.heldLabels);
    // Screen effects: the glow of the brightest pixels, and the sun's place for the lens flare.
    const glow = f.post.fx.bloom > 0 ? this.bloom.grown(f.time) : 0;
    const bloom = glow > 0 ? this.bloom.pass.run(this.post.colourTexture, w, h, f.post.fx.tonemap === 'off' ? 1 : 8, eyes) : null;
    const sun = sunOnScreen(cam, f.env);
    const edge = 1 - Math.max(0, Math.min(1, (Math.max(Math.abs(sun.sx), Math.abs(sun.sy)) - 1) / 0.3));
    const e = f.env;
    const look = glow > 0 && glow < 1 ? { ...f.post, fx: { ...f.post.fx, bloom: f.post.fx.bloom * glow } } : f.post;
    this.post.finish(look, { bloom, eyes, clouds: this.clouds.cover, sun: [sun.sx * 0.5 + 0.5, sun.sy * 0.5 + 0.5, sun.seen * edge], sunCol: [e.sunR, e.sunG, e.sunB], time: f.time, warps: f.airWarps, vp });
    if (timing && this.timer && this.query) gl.endQuery(this.timer.TIME_ELAPSED_EXT);
    if (this.card.begun) this.card.mark();
  }

  private readTimer(): void {
    const gl = this.gl;
    if (!this.timer || !this.query) return;
    if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return;
    if (!gl.getParameter(this.timer.GPU_DISJOINT_EXT)) {
      const ns = gl.getQueryParameter(this.query, gl.QUERY_RESULT) as number;
      this.gpuMs = this.gpuMs * 0.9 + (ns / 1e6) * 0.1;
    }
    gl.deleteQuery(this.query);
    this.query = null;
  }
}
