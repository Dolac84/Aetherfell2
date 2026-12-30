// frame orchestration: camera, env, lights, billboards, particles, then the GPU frame
import type { JobPool } from '../jobs/jobPool';
import { artPaintOn } from './entities/assembler';
import type { BagPlace, BagView, Entity, ReadonlyTiles, RuneDrawView, SimEvent, SimState, SpellPagesView, VolumeFrame, WorldSampler } from '../types';
import { computeEnv, LightMap, lerp, poseBetween } from './lighting';
import { MossRings } from './gpu/gpuMoss';
import { realmEase } from './env';
import { FlashLight } from './flashLight';
import { FallingStars } from './fallingStars';
import type { Env } from './lighting';
import { Viewport } from './viewport';
import { LEVEL_CELL, TerrainLod } from './raycaster/terrainLod';
import { farColours } from './raycaster/lodLooks';
import { project } from './raycaster/camera';
import { loadOf, placer } from './handPlace';
import { HandLag, Later } from '../handLag';
import { still } from './entities/viewLunge';
import { camBasis } from './gpu/glUtil';
import { MapMotes } from './vfx/mapMotes';
import { BookMap, pagePlace } from './bookMap';
import { MiniMap, type MiniLabel } from './miniMap';
import { screened, standBefore } from './mapStand';
import type { Camera, Projection } from './raycaster/camera';
import { SpriteRenderer } from './entities/spriteRenderer';
import { ViewModel, type ViewFrame } from './entities/viewModel';
import { CameraJolt } from './cameraJolt';
import { CameraEye } from './cameraEye';
import { ScreenFeel } from './screenFeel';
import { CONTENT, airChill, snowShare, swimming, unsteady, isFloored, spellFor, hasTool } from '../content';
import type { Surface } from './vfx/glow';
import { ViewGlider } from './entities/viewGlider';
import { Particles } from './vfx/particles';
import { Breaks } from './vfx/breaks';
import { AirDust } from './vfx/airDust';
import { heartViews } from './heartView';
import type { GpuCard } from './gpu/gpuCard';
import { GpuRenderer } from './gpu/gpuRenderer';
import { Ripples } from './gpu/gpuWater';
import { Tracks } from './vfx/tracks';
import { Wakes } from './vfx/wakes';
import { SeaSurface } from './vfx/seaSurface';
import { DoorSwings } from './doorSwings';
import { FogStirs } from './vfx/fogStirs';
import { AirWarps } from './vfx/airWarps';
import { RuneCircles } from './vfx/runeCircles';
import { RuneSheet } from './vfx/runeSheet';
import { BagSheet } from './vfx/bagSheet';
import { LIGHT_DEFAULT, type LightQuality } from './gpu/gpuLight';
import { POST_FX_DEFAULT, type PostFx } from './gpu/gpuPost';
import { breathe } from './vfx/breath';

export interface FrameInput {
  state: SimState;
  tiles: ReadonlyTiles;
  localId: number | null;
  /** 0..1 between the previous and the current sim tick. */
  alpha: number;
  /** The same for your own traveller when it moves on its own clock (a guest's foreseen movement). */
  selfAlpha?: number;
  /** Look direction straight from the mouse — never waits for the sim. */
  yaw: number;
  pitch: number;
  dt: number;
  /** Times the view is magnified (sceneLook.ts). */
  zoom?: number;
  /** Your runebook raised and the runes being drawn in it (local, like the look). */
  runes?: RuneDrawView | null;
  /** Your bag held open (local too). */
  bag?: BagView | null;
  /** Your runebook held open on the spells you cast lately. */
  pages?: SpellPagesView | null;
  /** Your runebook held open under the small map. */
  bookMap?: boolean;
}

/** Strafe lean (Quake-like, gentle): at most `max` radians, reached at `full` m/s sideways, easing at `rate` per second. */
const LEAN = { max: 0.03, full: 4, rate: 7 } as const;

/**
 * Read-only renderer: turns sim state into a frame. Holds only visual memory (caches, particles,
 * camera bob, flashes) — nothing here ever writes to the simulation.
 */
export class Renderer {
  readonly viewport: Viewport;
  /** Cached far land (LOD pyramid) the GPU terrain reads. */
  readonly lod: TerrainLod;
  /** Where clouds keep the sun off the land. */
  private realm = 'overworld';
  private sprites = new SpriteRenderer();
  readonly particles = new Particles();
  private readonly doors = new DoorSwings();
  /** Dying bodies falling apart into their pixels. */
  private readonly breaks = new Breaks();
  private readonly dust = new AirDust();
  private readonly hearts = heartViews();
  private readonly world: ReadonlyTiles;
  private lightmap = new LightMap();
  private viewModel = new ViewModel();
  private viewGlider = new ViewGlider();
  private gpu: GpuRenderer | null = null;
  /** The graphics could not start here: nothing can be drawn (the title page says so). */
  failed = false;
  /** How far the first picture is: its shaders built, then its parts drawn (total 0: not asked for yet). */
  built = { done: 0, total: 0 };
  /** Frames drawn with a traveller's own eyes. */
  private seen = 0;
  private readonly sampler: WorldSampler;
  private time = 0;
  private readonly ripples = new Ripples();
  private readonly tracks = new Tracks();
  private readonly moss = new MossRings();
  private readonly wakes = new Wakes();
  private readonly sea = new SeaSurface(this.ripples.swell);
  private readonly fogStirs = new FogStirs();
  private readonly airWarps = new AirWarps();
  private readonly runeCircles = new RuneCircles();
  private readonly runeSheet: RuneSheet;
  private readonly bagSheet: BagSheet;
  private readonly flashLight = new FlashLight();
  private readonly fallingStars = new FallingStars();
  private hurt = 0;
  private readonly feel = new ScreenFeel();
  private readonly jolt = new CameraJolt();
  private readonly eye = new CameraEye();
  /** The walk's phase (a footfall each half turn) and strength, for your hands. */
  /** The view's width now, drawn in or not (degrees). */
  private fov = 60;
  private bob = 0;
  private bobAmp = 0;
  private readonly steadyEye = { x: 0, y: 0, z: 0 };
  /** How far the view leans into a sideways step (radians, right +). */
  private lean = 0;
  private downRoll = 0;
  private afloat = false;
  private hitFlash = new Map<number, number>();
  lastProjection: Projection | null = null;
  /** The map (M): the knee-high miniature of the land round you; `open` is set from the interface. */
  readonly miniMap = new MiniMap();
  private readonly bookMap = new BookMap();
  private readonly mapMotes = new MapMotes();
  lastEnv: Env | null = null;
  stats = { gpuMs: 0, totalMs: 0 };
  /** Look options from the settings menu (main.ts keeps these up to date). */
  options: { shake: boolean; bob: boolean; tilt: boolean; fovDegrees: number; colourLevels: number; viewDistance: number; light: LightQuality; fx: PostFx} = { shake: true, bob: true, tilt: true, fovDegrees: 60, colourLevels: 24, viewDistance: 256, light: { ...LIGHT_DEFAULT }, fx: { ...POST_FX_DEFAULT } };

  /** `card` and `jobs` (background work on other cores: the far land and towns) are shared by every view of this page. */
  constructor(canvas: HTMLCanvasElement, private readonly card: GpuCard, sampler: WorldSampler, tiles: ReadonlyTiles, private readonly jobs: JobPool) {
    this.viewport = new Viewport(canvas, 200);
    this.runeSheet = new RuneSheet(canvas);
    this.bagSheet = new BagSheet(canvas);
    this.lod = new TerrainLod(sampler, tiles, jobs);
    artPaintOn(jobs);
    this.world = tiles;
    this.sampler = sampler;
    this.sprites.fleets.use(sampler);
    farColours(); // paints the tiles' pictures once while loading, not in the first frame that paints far land
  }

  /** The place round the traveller is there to be seen: land and buildings built, and a few frames drawn (a pass's first draw can stall). */
  get settled(): boolean {
    return this.seen >= 3 && (this.gpu?.settled ?? false);
  }

  /** Lets go of all this world put on the graphics card (a world swap makes a fresh Renderer; the card and its shaders stay). */
  dispose(): void {
    this.jobs.forget();
    this.gpu?.dispose();
    this.runeSheet.dispose();
    this.bagSheet.dispose();
    this.gpu = null;
  }

  onEvent(e: SimEvent, state: SimState, localId: number | null): void {
    // What a hand brings about is seen when it gets there: the hand and the body behind it set off now, the rest waits for them.
    const lag = this.reaches.of(e, this.time);
    this.viewModel.onEvent(e, state, localId, lag);
    this.jolt.onEvent(e, state, localId !== null ? state.entities.get(localId) : undefined, CONTENT.viewFeel);
    const eye = this.lastProjection?.cam;
    if (eye) this.doors.onEvent(e, this.world, eye.x, eye.y, this.time + lag);
    if (e.type === 'handled') this.sprites.await(e, this.time + lag);
    if (lag > 0) this.late.add(this.time + lag, e);
    else this.show(e, state, localId);
  }
  private readonly reaches = new HandLag();
  private readonly late = new Later<SimEvent>();

  private show(e: SimEvent, state: SimState, localId: number | null): void {
    this.particles.onEvent(e, state, localId);
    this.moss.onEvent(e, state, this.time, this.lastProjection?.cam, this.world);
    // A splash with no downward speed is a body wading: its rings and white water come from the wake trail (vfx/wakes).
    if (e.type === 'splash' && e.vz < 0) this.ripples.add(e.x, e.y, e.force, e.r, e.vx, e.vy, this.time);
    else if (e.type === 'footstep' && e.surface !== 'water') this.ripples.add(e.x, e.y, 0, 0.2, 0, 0, this.time, true); // rings in puddles only
    this.fogStirs.onEvent(e, state, this.time);
    this.airWarps.onEvent(e, state, this.time);
    const cam = this.lastProjection?.cam;
    if (cam) this.breaks.onEvent(e, state, this.sprites, this.particles.motes, cam.x, cam.y, this.time, this.world, state.volume);
    this.sprites.rocks.onEvent(e, state, this.time);
    if (e.type === 'thunder') {
      // A bolt anywhere in sight is drawn; only a near one lights up everything.
      this.gpu?.strike(e.x, e.y, this.time);
      if (cam) this.flashLight.strike(e.x, e.y, this.time, cam.x, cam.y);
    }
    if (e.type === 'fallingStar') this.fallingStars.add(e, this.time);
    const by = e.type === 'thrown' ? state.entities.get(e.entity)?.thrownBy : null;
    if (by != null) this.sprites.thrown(by);
    const spell = e.type === 'spellCast' ? spellFor(CONTENT, e.spell) : null;
    if (spell && e.type === 'spellCast') this.sprites.castOff(e.entity, spell);
    if (e.type === 'hit') {
      this.hitFlash.set(e.target, 0.6);
      if (e.target === localId && e.damage > 0) this.hurt = Math.min(1, this.hurt + e.damage / 30);
    }
    if (e.type === 'footstep' && e.entity === localId) this.eye.footstep();
  }

  render(f: FrameInput): void {
    const t0 = performance.now();
    this.time += f.dt;
    this.hurt = Math.max(0, this.hurt - f.dt * 1.2);
    for (const [k, v] of this.hitFlash) {
      if (v <= f.dt * 3) this.hitFlash.delete(k);
      else this.hitFlash.set(k, v - f.dt * 3);
    }
    const vp = this.viewport;
    const { state, tiles } = f;
    for (const e of this.late.due(this.time)) this.show(e, state, f.localId);
    if (state.realm !== this.realm) {
      this.realm = state.realm;
      this.lod.forgetAll();
      this.gpu?.forget();
    }
    const me: Entity | undefined = f.localId !== null ? state.entities.get(f.localId) : undefined;
    // A fully wound-up blow makes the view tremble a little.
    if (me?.actor?.charge?.full) this.jolt.hold(CONTENT.viewFeel.jolt.charged);
    this.jolt.follow(me, CONTENT.viewFeel);
    const jolt = this.jolt.step(f.dt, CONTENT.viewFeel, this.options.shake ? 1 : 0);
    let cx = 0;
    let cy = 0;
    let cz = Math.max(0, tiles.ground(0, 0)) + 28;
    const sa = f.selfAlpha ?? f.alpha;
    if (me) {
      cx = lerp(me.prev.x, me.pos.x, sa);
      cy = lerp(me.prev.y, me.pos.y, sa);
      const body = { x: cx, y: cy, z: lerp(me.prevZ, me.z, sa), onGround: !!me.actor?.onGround, vz: me.vz, speed: Math.hypot(me.vel.x, me.vel.y), carried: me.aboard !== undefined || me.ride !== undefined || me.seat !== undefined, downed: isFloored(CONTENT, me) || !!me.player?.rest, swim: swimming(tiles, cx, cy, me.z), low: me.seat !== undefined ? CONTENT.rules.riding.eye : me.actor?.crouch ? CONTENT.rules.crouch.height : 1 };
      const eye = this.eye.step(body, f.dt, CONTENT.viewFeel.eye, this.options.bob ? 1 : 0);
      cz = eye.z;
      this.steadyEye.x = cx;
      this.steadyEye.y = cy;
      this.steadyEye.z = eye.steady;
      // The sway of each step moves the eye along the view's right.
      cx -= Math.sin(f.yaw) * eye.side;
      cy += Math.cos(f.yaw) * eye.side;
      this.bob = eye.phase;
      this.bobAmp = eye.amp;
      this.downRoll = eye.roll;
      this.afloat = body.swim;
    }
    // Stepping sideways leans the view a little into the step (eases in and out).
    const side = me && this.options.tilt && !((me.player?.downed ?? 0) > 0) ? me.vel.y * Math.cos(f.yaw) - me.vel.x * Math.sin(f.yaw) : 0;
    const want = Math.max(-1, Math.min(1, side / LEAN.full)) * LEAN.max;
    this.lean += (want - this.lean) * (1 - Math.exp(-f.dt * LEAN.rate));
    // A dazed or giddy body cannot hold its head still: the view wanders where the blows will really go.
    const sway = me ? unsteady(CONTENT, me, state.tick + sa) : 0;
    // Drawn in on a face (sceneLook.ts): the same slope up or down looks steeper, as the look allows for.
    this.fov = (Math.atan(Math.tan((this.options.fovDegrees * Math.PI) / 360) / (f.zoom ?? 1)) * 360) / Math.PI;
    // The body behind the hands: leaning in to a reach, tugged back by the hold (viewLunge.ts).
    const by = this.options.shake ? this.viewModel.lunge : still();
    const cam: Camera = {
      x: cx + Math.cos(f.yaw) * by.ahead,
      y: cy + Math.sin(f.yaw) * by.ahead,
      z: cz + by.up,
      yaw: f.yaw + jolt.yaw + by.yaw + sway,
      // The look's up/down is a slope on screen (camBasis), not an angle: near level, a radian is 1 / (1.24 tan(fov/2)) of it.
      pitch: f.pitch * (f.zoom ?? 1) + (jolt.pitch + by.pitch) / (1.24 * Math.tan((this.fov * Math.PI) / 360)),
      roll: this.lean + jolt.roll + by.roll + this.downRoll + sway * 0.8,
    };
    const p = project(cam, vp.width, vp.height, 0.5 / Math.tan((this.fov * Math.PI) / 360));
    this.lastProjection = p;
    // View distance: the coarsest far ground drawn (128 m cells reach about 8 km), and the clear air widens with it.
    const reach = LEVEL_CELL.indexOf(this.options.viewDistance as (typeof LEVEL_CELL)[number]);
    this.lod.reach = reach < 0 ? LEVEL_CELL.indexOf(256) : reach;
    const lit = realmEase.step(state.realm, computeEnv(state, this.flashLight.level(this.time), cx, cy, (LEVEL_CELL[this.lod.reach] ?? 128) / 128, cz), performance.now() / 1000, this.options.fx.eyes ? CONTENT.eyes.crossing : undefined);
    const env = this.fallingStars.light(this.flashLight.light(lit, this.time, { x: cx, y: cy, z: cz }, tiles), this.time);
    // Under a roof no rain falls on you (the streaks and splashes stop). Under rock it still splashes where a skylight lets it in.
    env.snow = snowShare(airChill(tiles.heat(cx, cy), env.night));
    if (!env.open) env.splash = env.rain;
    if (env.rain > 0 && !state.volume.openSky(cx, cy, cz + 0.3)) env.rain = 0;
    this.lastEnv = env;
    if (!this.renderGpu(f, p, cam, env, cx, cy, cz, me)) return;
    this.stats.totalMs = this.stats.totalMs * 0.9 + (performance.now() - t0) * 0.1;
    this.stats.gpuMs = this.gpu?.gpuMs ?? 0;
  }

  /** The frame on the graphics card (docs/GPU-RENDER.md). Returns false when WebGL2 is unavailable or its shaders are still building. */
  private renderGpu(f: FrameInput, p: Projection, cam: Camera, env: Env, cx: number, cy: number, cz: number, me: Entity | undefined): boolean {
    const { state, tiles } = f;
    if (this.failed) return false;
    try {
      this.gpu ??= new GpuRenderer(this.card, this.lod, this.sampler, tiles, this.options.light, this.jobs);
      this.built = this.gpu.built();
      // Nothing is drawn while the shaders still build, so the menu shows at once instead of after them; the land round
      // the traveller is made ready meanwhile.
      const shaders = this.built;
      const worn = this.gpu.worn;
      this.built = { done: shaders.done + worn.done, total: shaders.total + worn.total };
      if (shaders.done < shaders.total) {
        if (!me) return false;
        this.lod.beginFrame(4, cx, cy);
        this.jobs.pump(4);
        this.gpu.prepare(cx, cy);
        return false;
      }
      if (me && worn.done === worn.total) this.seen++;
      this.gpu.hiz.collect();
    } catch (e) {
      console.error('The graphics could not start.', e);
      this.failed = true;
      return false;
    }
    this.lod.beginFrame(4, cx, cy);
    this.jobs.pump(4);
    // What a guest foresees itself (its own traveller, the craft it is on and all aboard it) moves every tick, so it is drawn
    // by the time since that tick, like the view; a guest's view places the rest each frame (prev = pos). One on the host.
    const craft = me?.aboard ?? me?.ride?.craft;
    const alphaOf = (e: Entity): number => (e.id === f.localId || (craft !== undefined && (e.id === craft || e.ride?.craft === craft || e.aboard === craft)) || (me?.actor?.holding ?? null) === e.id ? (f.selfAlpha ?? f.alpha) : f.alpha);
    this.lightmap.build(state, tiles, cx, cy, this.time, alphaOf, env);
    this.dust.emit(this.particles, tiles, state.volume, env, { x: cx, y: cy, z: cz }, f.dt);
    const [lx, ly] = env.sunDir[2] > 0 ? env.sunDir : env.moonDir;
    const level = Math.hypot(lx, ly);
    if (level > 0.01) Object.assign(this.sprites.flora.light, { x: lx / level, y: ly / level });
    const billboards = this.sprites.collect(p, state, tiles, f.localId, alphaOf, this.time, this.hitFlash, this.gpu.hiz.tester(cam));
    this.sea.step(state, cx, cy, f.alpha, alphaOf);
    const hull = me?.aboard == null ? undefined : state.entities.get(me.aboard);
    const still = tiles.waterLevel(cx, cy);
    const wl = still === 0 ? this.sea.lift(tiles, cx, cy) : still;
    const underwater = me && !(hull && (hull.craft?.flood ?? 0) < 1) && cz < wl && tiles.ground(cx, cy) < wl ? Math.min(1, (wl - cz) * 2) : 0;
    this.particles.emit(state, tiles, cx, cy, f.dt, env);
    this.wakes.collect(state, tiles, cx, cy, alphaOf, f.dt, this.time, this.ripples, this.particles, this.sea);
    if (env.open) this.sea.spray(this.particles, tiles, cx, cy, f.dt);
    breathe(this.particles, state, tiles, env, this.wakes.bodies, cx, cy, this.time, f.dt);
    this.fogStirs.collect(this.wakes.bodies, tiles, env.open ? state.weather.wind : null, this.time);
    this.moss.brush(this.fogStirs.gusts);
    this.moss.walk(this.wakes.bodies, state, cam, this.time);
    this.runeCircles.collect(state, me?.id ?? null, f.runes?.links ?? (f.pages || f.bookMap ? [] : null), cam, (e) => {
      const k = alphaOf(e);
      return { x: lerp(e.prev.x, e.pos.x, k), y: lerp(e.prev.y, e.pos.y, k), z: lerp(e.prevZ, e.z, k) };
    }, f.dt);
    this.airWarps.collect(state, tiles, cx, cy, this.time);
    const wind = state.weather.wind;
    this.doors.step(this.time, this.particles);
    this.particles.update(f.dt, wind, tiles, state.volume, this.fogStirs.gusts);
    this.tracks.step(this.wakes.bodies, tiles, state.volume, cx, cy, f.dt, () => this.sea.wash(tiles, cx, cy));
    const mx = me ? lerp(me.prev.x, me.pos.x, f.selfAlpha ?? f.alpha) : cx;
    const my = me ? lerp(me.prev.y, me.pos.y, f.selfAlpha ?? f.alpha) : cy;
    const feet = me ? lerp(me.prevZ, me.z, f.selfAlpha ?? f.alpha) : cz;
    const miniMap = this.miniMap.step(f.dt, state, me, mx, my, feet, tiles.ground(mx, my), (d) => standBefore(tiles, state.volume, d, mx, my, feet, f.yaw));
    this.mapMotes.step(this.particles, this.miniMap.pour, f.dt);
    // The hand that casts has no book in it, and without one the blocks go by themselves.
    const pour = this.miniMap.streaming && me?.actor && !me.actor.sheet.channel && hasTool(CONTENT, me, 'runebook') ? { flow: this.miniMap.flow, back: !this.miniMap.open } : null;
    this.miniMap.aim(miniMap, cam, camBasis(cam.yaw, cam.pitch, this.fov, 1).fwd);
    const feel = this.feel.step(f.dt, state, tiles, env, me ?? undefined);
    this.gpu.draw({
      eye: { x: cam.x, y: cam.y, z: cam.z }, yaw: cam.yaw, pitch: cam.pitch, roll: cam.roll, fovDegrees: this.fov,
      env, weather: state.weather, fallingStars: this.fallingStars.list, hearts: this.hearts(state, cam.x, cam.y), volume: state.volume, frames: framesBetween(state, alphaOf), doors: this.doors, lightmap: this.lightmap, light: this.options.light, tiles, burning: state.burning, billboards, motes: this.particles.motes, windSide: wind.x * p.RX + wind.y * p.RY, paintHand: me ? (s) => this.paintView(s, me, env, { yaw: f.yaw, pitch: f.pitch, bob: this.bob, bobAmp: this.bobAmp, eye: this.steadyEye, alpha: f.selfAlpha ?? f.alpha, dt: f.dt, time: this.time, wind, swim: this.afloat, tick: state.tick, place: placer(p), load: loadOf(state, me, alphaOf), bag: f.bag ?? null, runes: f.runes || f.pages || f.bookMap || pour ? { view: f.runes ?? null, pages: f.pages ?? null, map: !!f.bookMap, pour, fov: this.fov, aspect: s.width / s.height } : null }) : null, realm: state.realm, time: this.time, ripples: this.ripples, tracks: this.tracks, bodies: this.wakes.bodies, moss: this.moss, fogStirs: this.fogStirs, airWarps: this.airWarps, runeCircles: this.runeCircles.list, miniMap,
      mapPage: () => pagePlace(this.viewModel.runeLayout?.open ?? null, camBasis(cam.yaw, cam.pitch, this.fov, 1, cam.roll)),
      heldMap: () => this.bookMap.step(f.dt, state, me ?? undefined, mx, my, tiles.ground(mx, my), f.yaw, this.viewModel.runeLayout?.map ?? null),
      post: { hurt: this.hurt, underwater, downed: me?.player && me.player.downed > 0 ? 0.8 : me?.player?.rest ? 0.45 : 0, asleep: !!me?.player?.rest, feel, levels: this.options.colourLevels, fx: this.options.fx },
    });
    for (const l of this.gpu.mapLabels) if (screened(tiles, state.volume, cam, l.at)) l.alpha = 0;
    const drawn = me ? this.viewModel.runeLayout : null;
    if (drawn?.map && this.gpu) drawn.map.labels = this.gpu.heldLabels;
    this.runeSheet.draw(drawn, f.dt);
    this.bagSheet.draw(me ? this.viewModel.bagLayout : null);
    return true;
  }

  /** Where the inside of the held bag is drawn. */
  get bagPlace(): BagPlace | null {
    return this.viewModel.bagPlace;
  }

  /** Names over the map's marks, placed on screen this frame (0..1 of the view across and down). */
  get mapLabels(): readonly MiniLabel[] {
    return this.gpu?.mapLabels ?? [];
  }

  /** Your own hands in the view: the held item, and over it the glider while it is open. */
  private paintView(s: Surface, me: Entity, env: Env, v: ViewFrame): void {
    this.viewModel.draw(s, me, env, this.lightmap, v);
    this.viewGlider.draw(s, me, env, this.lightmap, v);
  }
}

/** Moving frames (airships) where they are between two ticks, from their owners' last two places. */
function framesBetween(state: SimState, alphaOf: (e: Entity) => number): VolumeFrame[] {
  const out: VolumeFrame[] = [];
  for (const f of state.volume.frames.values()) {
    const e = state.entities.get(f.id);
    if (!e?.craft) {
      out.push(f);
      continue;
    }
    const at = poseBetween(e, alphaOf(e));
    out.push({ ...f, wx: at.x, wy: at.y, wz: at.z, yaw: at.yaw, bow: at.bow, side: at.side });
  }
  return out;
}
