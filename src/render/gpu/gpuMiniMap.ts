// The map's miniature on the graphics card: a knee-high clod of the land floating over runes, drawn from the far terrain's own textures.
import type { GpuYear } from './gpuYear';
import { CONTENT } from '../../content';
import type { Env } from '../lighting';
import type { PagePlace } from '../bookMap';
import { miniFront, miniSpan, type MiniLabel, type MiniMapFrame } from '../miniMap';
import type { MiniMapDef } from '../../types';
import { STREAM_FS, STREAM_VS } from './gpuMapStreamShader';
import { LEVEL_CELL } from '../raycaster/terrainLod';
import { compile, loc } from './glUtil';
import { GPU_TERRAIN, type GpuTerrain } from './gpuTerrain';
import type { GpuSkyMap } from './gpuSkyMap';
import { MINI_FS, MINI_MARKS, MINI_MOTES, MINI_VS } from './gpuMiniMapShader';

type TerrainLevel = NonNullable<ReturnType<GpuTerrain['heights']>>;

/** '#rrggbb' or '#rrggbbaa' as 0..1 colour (the alpha dims it). */
function rgbOf(hex: string): [number, number, number] {
  const v = (i: number): number => parseInt(hex.slice(i, i + 2), 16) / 255;
  const a = hex.length >= 9 ? v(7) : 1;
  return [v(1) * a, v(3) * a, v(5) * a];
}

/** The finest terrain level whose cells are no bigger than a block and that reaches past the rim wherever the eye stands. */
function levelFor(block: number, reach: number): number {
  let L = 0;
  while (L < LEVEL_CELL.length - 1 && (LEVEL_CELL[L + 1] ?? Infinity) <= block) L++;
  // A level is centred on the eye only to its snap step: it surely covers half its width less half a step.
  while (L < LEVEL_CELL.length - 1 && ((GPU_TERRAIN.cells - GPU_TERRAIN.snapCells) / 2) * (LEVEL_CELL[L] ?? 1) < reach) L++;
  return L;
}

export class GpuMiniMap {
  private readonly prog: WebGLProgram;
  private readonly flying: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly marks = new Float32Array(MINI_MARKS * 4);
  private readonly motes = new Float32Array(MINI_MOTES * 4);
  /** Names over the marks, worked out with this frame's view. */
  readonly labels: MiniLabel[] = [];
  private clouds: GpuSkyMap | null = null;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly terrain: GpuTerrain, private readonly year: GpuYear) {
    this.prog = compile(gl, MINI_VS, MINI_FS);
    this.flying = compile(gl, STREAM_VS, STREAM_FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
  }

  /** The world's cloud maps, read for the sky over the model. */
  setClouds(c: GpuSkyMap): void {
    this.clouds = c;
  }

  draw(vp0: Float32Array, eye: { x: number; y: number; z: number }, env: Env, f: MiniMapFrame | null, time: number, labels = this.labels): void {
    labels.length = 0;
    const d = f?.def ?? CONTENT.miniMap;
    const lv = f ? this.terrain.heights(levelFor(d.block, d.reach)) : null;
    if (!f || !lv) return;
    const gl = this.gl;
    const p = this.prog;
    const k = d.radius / d.reach;
    const s = this.block(d, lv);
    const L = d.look;
    const isl = d.island;
    const landLo = -(isl.rim + isl.depth * (1 + isl.rough * 0.5)) - d.tier * s * 2;
    const landHi = d.up + 0.35;
    const floor = f.feet - f.base;
    const half = d.radius * Math.max(1.12, d.runes.radius + 0.05);
    const lo = Math.min(landLo, floor) - 0.02;
    const skyLo = d.up + d.sky.gap;
    const hi = Math.max(landHi, d.marks.beamHeight + d.marks.orb * 3, d.motes.height, skyLo + d.sky.depth) + 0.05;
    const cx = f.x - eye.x;
    const cy = f.y - eye.y;
    const cz = f.base - eye.z;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(loc(gl, p, 'uVP0'), false, vp0);
    gl.uniform3f(loc(gl, p, 'uC'), cx, cy, cz);
    gl.uniform3f(loc(gl, p, 'uLo'), -half, -half, lo);
    gl.uniform3f(loc(gl, p, 'uHi'), half, half, hi);
    gl.uniform2f(loc(gl, p, 'uLand'), landLo, landHi);
    gl.uniform1f(loc(gl, p, 'uFloor'), floor);
    this.land(p, f, lv, env);
    gl.uniform1f(loc(gl, p, 'uStill'), 0);
    gl.uniform1f(loc(gl, p, 'uOpenGlow'), d.open.glow);
    gl.uniform1f(loc(gl, p, 'uShown'), f.shown);
    gl.uniform1f(loc(gl, p, 'uDrawn'), f.ring);
    gl.uniform1f(loc(gl, p, 'uTime'), time);
    gl.uniform1i(loc(gl, p, 'uSteps'), d.steps);
    gl.uniform1f(loc(gl, p, 'uPatch'), L.patch);
    gl.uniform1f(loc(gl, p, 'uLeaves'), L.leaves);
    gl.uniform1f(loc(gl, p, 'uSoilDepth'), L.soilDepth);
    gl.uniform3f(loc(gl, p, 'uSoil'), L.soil[0] / 255, L.soil[1] / 255, L.soil[2] / 255);
    gl.uniform2f(loc(gl, p, 'uWater'), L.water.glint, L.water.speed);
    const night = 1 - (env.open ? env.day : 0);
    gl.uniform3f(loc(gl, p, 'uEdge'), L.edgeGlow * (0.6 + 0.4 * night), L.edgeWidth, L.underGlow);
    gl.uniform3f(loc(gl, p, 'uRock'), isl.rock[0] / 255, isl.rock[1] / 255, isl.rock[2] / 255);
    const ru = d.runes;
    gl.uniform4f(loc(gl, p, 'uRune'), d.radius * ru.radius, ru.width, ru.glyphs, ru.spin);
    gl.uniform2f(loc(gl, p, 'uRuneLook'), ru.glow * (0.6 + 0.4 * night), 0);
    this.sparks(f, time, floor);
    gl.uniform4fv(loc(gl, p, 'uMote'), this.motes);
    gl.uniform1i(loc(gl, p, 'uMotes'), Math.min(MINI_MOTES, d.motes.count));
    gl.uniform2f(loc(gl, p, 'uMoteLook'), d.motes.size, d.motes.glow * (0.6 + 0.4 * night));
    const hud = CONTENT.hud;
    const cols = [rgbOf(hud.mapFound), rgbOf(hud.mapUnknown), rgbOf(hud.mapFriend), rgbOf(hud.mapFoe), rgbOf(hud.mapHeart)].flat();
    gl.uniform3fv(loc(gl, p, 'uMarkCol'), cols);
    const n = Math.min(MINI_MARKS, f.marks.length);
    for (let i = 0; i < n; i++) {
      const mk = f.marks[i];
      if (!mk) continue;
      this.marks.set([(mk.x - f.x) * k, (mk.y - f.y) * k, mk.kind, mk.bright ?? (mk.kind === 1 ? 0.5 : 1)], i * 4);
    }
    gl.uniform4fv(loc(gl, p, 'uMark'), this.marks);
    gl.uniform1i(loc(gl, p, 'uMarks'), n);
    gl.uniform4f(loc(gl, p, 'uBeam'), d.marks.beam, d.marks.beamHeight, d.marks.beamGlow, d.marks.pulse);
    gl.uniform1f(loc(gl, p, 'uOrb'), d.marks.orb);
    gl.uniform4f(loc(gl, p, 'uYou'), Math.cos(f.angle), Math.sin(f.angle), d.marks.you, 0);
    this.sky(f, env, skyLo, night);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    // The land is solid; the runes, sparks and pillars add their light over what lies behind (premultiplied).
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (d.overWorld) gl.depthFunc(gl.ALWAYS);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
    this.label(vp0, f, cx, cy, cz, k, labels);
  }

  /** How wide one block of the land stands in the model (m). */
  private block(d: MiniMapDef, lv: TerrainLevel): number {
    return (d.radius * Math.max(d.block, lv.cs)) / d.reach;
  }

  /** The land itself and the light on it, the same for the standing model and for its blocks on their way. */
  private land(p: WebGLProgram, f: MiniMapFrame, lv: TerrainLevel, env: Env): void {
    const gl = this.gl;
    const d = f.def;
    const L = d.look;
    const isl = d.island;
    const vox = Math.max(d.block, lv.cs);
    const m = Math.max(1, Math.round(vox / lv.cs));
    const s = (d.radius * vox) / d.reach;
    const k = d.radius / d.reach;
    const cx0 = Math.floor(f.x / vox);
    const cy0 = Math.floor(f.y / vox);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, lv.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, lv.col);
    this.year.bind(p);
    gl.uniform1i(loc(gl, p, 'uH'), 0);
    gl.uniform1i(loc(gl, p, 'uCol'), 1);
    gl.uniform2i(loc(gl, p, 'uTex0'), cx0 * m + (m >> 1) - Math.round(lv.ox / lv.cs), cy0 * m + (m >> 1) - Math.round(lv.oy / lv.cs));
    gl.uniform1i(loc(gl, p, 'uM'), m);
    gl.uniform2i(loc(gl, p, 'uCell0'), cx0, cy0);
    gl.uniform2f(loc(gl, p, 'uF'), f.x / vox - cx0, f.y / vox - cy0);
    gl.uniform1f(loc(gl, p, 'uS'), s);
    gl.uniform1f(loc(gl, p, 'uR'), d.radius);
    gl.uniform1f(loc(gl, p, 'uRef'), f.ground);
    gl.uniform1f(loc(gl, p, 'uVk'), k * d.relief.land);
    gl.uniform1f(loc(gl, p, 'uUp'), d.up);
    gl.uniform1f(loc(gl, p, 'uDown'), d.down);
    gl.uniform1f(loc(gl, p, 'uTier'), d.tier);
    gl.uniform1f(loc(gl, p, 'uTrees'), d.relief.trees / d.relief.land);
    gl.uniform1f(loc(gl, p, 'uHouses'), d.relief.houses / d.relief.land);
    gl.uniform1f(loc(gl, p, 'uFront'), f.front);
    gl.uniform1f(loc(gl, p, 'uBand'), d.open.band);
    // Carried in the book it only grows from its middle.
    gl.uniform2f(loc(gl, p, 'uLate'), d.stream.spread, d.stream.arms);
    const lz = env.lz > 0.05 ? 1 : 0;
    const ll = Math.hypot(env.lx * lz, env.ly * lz, lz ? env.lz : 1);
    gl.uniform3f(loc(gl, p, 'uL'), (env.lx * lz) / ll, (env.ly * lz) / ll, (lz ? env.lz : 1) / ll);
    gl.uniform3f(loc(gl, p, 'uSun'), env.sunR, env.sunG, env.sunB);
    gl.uniform1f(loc(gl, p, 'uDay'), env.open ? env.day : 0);
    gl.uniform1f(loc(gl, p, 'uGlow'), L.glow + L.nightGlow * (1 - (env.open ? env.day : 0)));
    gl.uniform1f(loc(gl, p, 'uShade'), L.sunShade);
    gl.uniform1f(loc(gl, p, 'uSides'), L.sides);
    gl.uniform1f(loc(gl, p, 'uSat'), L.saturation);
    gl.uniform3f(loc(gl, p, 'uArc'), L.arcane[0] / 255, L.arcane[1] / 255, L.arcane[2] / 255);
    gl.uniform4f(loc(gl, p, 'uIsl'), isl.depth, isl.rim, isl.rough, 0);
    gl.uniform1f(loc(gl, p, 'uOver'), d.open.overshoot);
    gl.uniform2f(loc(gl, p, 'uAt'), f.x, f.y);
    gl.uniform1f(loc(gl, p, 'uWk'), d.reach / d.radius);
  }

  /** The blocks on their way between the open book's pages and the model, over everything near, sorted among themselves. */
  stream(vp0: Float32Array, eye: { x: number; y: number; z: number }, env: Env, f: MiniMapFrame | null, page: PagePlace, time: number): void {
    const d = f?.def;
    const lv = d ? this.terrain.heights(levelFor(d.block, d.reach)) : null;
    if (!f || !d || !lv || f.clock === null || f.clock >= miniSpan(d)) return;
    const gl = this.gl;
    const p = this.flying;
    const S = d.stream;
    const half = Math.ceil(d.radius / this.block(d, lv)) + 1;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(loc(gl, p, 'uVP0'), false, vp0);
    gl.uniform3f(loc(gl, p, 'uC'), f.x - eye.x, f.y - eye.y, f.base - eye.z);
    this.land(p, f, lv, env);
    gl.uniform1f(loc(gl, p, 'uStill'), 1);
    gl.uniform1i(loc(gl, p, 'uHalf'), half);
    gl.uniform1f(loc(gl, p, 'uClock'), f.clock);
    gl.uniform1f(loc(gl, p, 'uBack'), f.back);
    gl.uniform1f(loc(gl, p, 'uTime'), time);
    gl.uniform3f(loc(gl, p, 'uStream'), S.delay, S.fly, d.open.seconds);
    gl.uniform1f(loc(gl, p, 'uSpan'), miniFront(1, d));
    gl.uniform4f(loc(gl, p, 'uFly'), S.over, S.twist, S.turns, S.tumble);
    gl.uniform3fv(loc(gl, p, 'uPage'), page.at);
    gl.uniform3fv(loc(gl, p, 'uPageR'), page.across);
    gl.uniform3fv(loc(gl, p, 'uPageU'), page.along);
    gl.uniform3fv(loc(gl, p, 'uOut'), page.out);
    gl.uniform3fv(loc(gl, p, 'uRight'), page.right);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
    // The nearest sliver of the depth range is theirs alone.
    gl.depthRange(0, 0.5);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, (2 * half + 1) ** 2);
    gl.depthRange(0, 1);
  }

  /** The real sky over it (units 2 and 3: the cloud maps), rain, lightning and lit windows. */
  private sky(f: MiniMapFrame, env: Env, skyLo: number, night: number): void {
    const gl = this.gl;
    const p = this.prog;
    const d = f.def;
    if (this.clouds) this.clouds.bind(p, 2);
    else {
      gl.uniform1i(loc(gl, p, 'uMap'), 2);
      gl.uniform1i(loc(gl, p, 'uLump'), 3);
      gl.uniform4f(loc(gl, p, 'uShadeS'), 0, 0, 0, 0);
    }
    const S = d.sky;
    const R = d.rain;
    const W = d.lights;
    const on = this.clouds && f.sky ? 1 : 0;
    gl.uniform4f(loc(gl, p, 'uSky'), S.from, S.to, skyLo, S.depth);
    gl.uniform4f(loc(gl, p, 'uSkyLook'), on * S.opacity, on * S.shadow, 0, 0);
    gl.uniform1i(loc(gl, p, 'uSlices'), Math.max(1, Math.min(4, Math.round(S.slices))));
    gl.uniform4f(loc(gl, p, 'uRain'), on * R.veil, R.fall, on * R.wet, CONTENT.sky.rain.from);
    gl.uniform3f(loc(gl, p, 'uRainCol'), R.colour[0] / 255, R.colour[1] / 255, R.colour[2] / 255);
    gl.uniform4f(loc(gl, p, 'uLamp'), W.colour[0] / 255, W.colour[1] / 255, W.colour[2] / 255, W.glow * night);
    gl.uniform1f(loc(gl, p, 'uLampShare'), W.share);
    gl.uniform1f(loc(gl, p, 'uFlash'), env.flash * S.flash);
  }

  /** The sparks' places this frame (round its middle, metres over its base) and how bright each is: each drifts up from the
   * ground on a slow turn, brightest midway, then starts again. */
  private sparks(f: MiniMapFrame, time: number, floor: number): void {
    const m = f.def.motes;
    const R = f.def.radius;
    const n = Math.min(MINI_MOTES, m.count);
    for (let i = 0; i < n; i++) {
      const h1 = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const h2 = (Math.sin(i * 78.233) * 12543.123) % 1;
      const h3 = (Math.sin(i * 37.719) * 24634.6345) % 1;
      const r = R * (0.55 + 0.55 * Math.abs(h2));
      const ang = i * 2.39996 + (time * Math.PI * 2 * (0.6 + 0.8 * Math.abs(h1))) / m.spin;
      const span = m.height - floor;
      const life = (Math.abs(h3) + (time * m.rise) / span) % 1;
      const bright = Math.sin(Math.PI * life) * Math.min(1, f.shown * 1.5);
      this.motes.set([Math.cos(ang) * r, Math.sin(ang) * r, floor + life * span, bright], i * 4);
    }
  }

  /** Each named mark's name, just over its beam's top, placed by this frame's view. */
  private label(vp0: Float32Array, f: MiniMapFrame, cx: number, cy: number, cz: number, k: number, labels: MiniLabel[]): void {
    const d = f.def;
    for (const mk of f.marks) {
      if (!mk.name) continue;
      const mx = (mk.x - f.x) * k;
      const my = (mk.y - f.y) * k;
      const rise = Math.max(0, Math.min(1, (f.front - Math.hypot(mx, my)) / d.open.band));
      if (rise < 0.5) continue;
      const x = cx + mx;
      const y = cy + my;
      const z = cz + d.marks.beamHeight * rise + d.marks.orb * 3.5;
      const w = (vp0[3] ?? 0) * x + (vp0[7] ?? 0) * y + (vp0[11] ?? 0) * z + (vp0[15] ?? 0);
      if (w < 0.1) continue;
      const sx = ((vp0[0] ?? 0) * x + (vp0[4] ?? 0) * y + (vp0[8] ?? 0) * z + (vp0[12] ?? 0)) / w;
      const sy = ((vp0[1] ?? 0) * x + (vp0[5] ?? 0) * y + (vp0[9] ?? 0) * z + (vp0[13] ?? 0)) / w;
      if (Math.abs(sx) > 1.1 || Math.abs(sy) > 1.1) continue;
      labels.push({ text: mk.name, x: sx * 0.5 + 0.5, y: 0.5 - sy * 0.5, kind: mk.kind, alpha: (rise - 0.5) * 2 * Math.min(1, f.shown * 2) });
    }
  }
}
