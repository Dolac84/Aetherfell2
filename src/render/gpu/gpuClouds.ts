// GPU clouds, mist and smoke: the air cells walked nearest first per pixel, each clump one solid shape, cut at the scene depth.
/**
 * The air cells (gpuAirFill.ts: levels of cubic cells round the eye, each twice as wide) are walked cell by cell per
 * pixel, nearest first, cut at the nearest surface. Each level blends smoothly into the next over the last 70% of
 * each doubling, and nothing a cloud looks like depends on the cells' size (how much it hides follows the cells'
 * average density; its light follows the cloud's surface and a sun walk of blended reach), so no line marks a switch.
 * Each clump is one solid shape: its look is set where the ray enters and holds through it, so no inside faces.
 * Clouds are lit like the overcast sky (`Env.cloudLit`) and fade into the horizon colour over the fog distance ×
 * `sky.haze`. Smoke and fog are their own live boxes of cells in the same walk.
 */
import { CONTENT, layerCover } from '../../content';
import type { ReadonlyTiles, ReadonlyVolume, WeatherState } from '../../types';
import { smokeFeed } from '../airSmoke';
import { fogFeed } from '../airFog';
import { GpuLiveAir } from './gpuLiveAir';
import type { Env } from '../lighting';
import { GpuAirFill } from './gpuAirFill';
import { GpuCloudShade } from './gpuCloudShade';
import { compile, loc, makeTexture } from './glUtil';
import type { CamBasis } from './glUtil';

/** Most cells a ray walks. */
const MAXS = 320;

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const fs = (air: string, nl: number, sn: number, st: number, fn: number, ft: number): string => `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
${air}
out vec4 o;
uniform sampler2D uDepth; uniform sampler3D uSmokeTex, uFogTex;
uniform vec3 uFwd, uRight, uUp, uEye, uHaze, uLit, uSky, uSunCol, uSunDir, uSmoke, uFog; uniform vec2 uTan, uSize, uDrift;
uniform float uRange, uHazeDist, uNear, uFar, uRain, uFlash, uLod, uExt, uSelf, uLo, uHi, uSCell, uSExt;
uniform vec4 uSW; // smoke box corner in whole cells (x, y, z), on (w)
uniform vec4 uFW; uniform float uFCell, uFExt; // the fog level's corner, on; cell; extinction
const float CUT = 0.08; const float DK = 1.25; const int SN = ${sn}; const int ST = ${st};
float smokeAt(vec3 p){
  ivec3 g = ivec3(floor(p / uSCell)); ivec3 r = g - ivec3(uSW.xyz);
  if (uSW.w < 0.5 || r.x < 0 || r.y < 0 || r.z < 0 || r.x >= SN || r.y >= SN || r.z >= ST) return 0.0;
  return texelFetch(uSmokeTex, ivec3(((g.x % SN) + SN) % SN, ((g.y % SN) + SN) % SN, ((g.z % ST) + ST) % ST), 0).r;
}
// Fog, read smoothly (the grid is stored wrapped and read with repeat), fading out toward the edges of its box.
float fogAt(vec3 p){
  vec3 g = p / uFCell; vec3 r = g - uFW.xyz; vec3 dim = vec3(float(${fn}), float(${fn}), float(${ft}));
  vec3 e = min(r, dim - r); float edge = min(min(e.x, e.y) / 6.0, e.z / 2.0);
  if (uFW.w < 0.5 || edge <= 0.0) return 0.0;
  return texture(uFogTex, (g - 0.5) / dim).r * min(1.0, edge);
}
// The air at p seen from distance t: the level for that distance, blended into the next over the last 70% of the doubling (b = how far).
// pr = how much of a clump is here: each level's own "is there cloud" blended, never a cut on the blended density, so a
// clump only one level holds fades in or out over the band instead of snapping along a line of fixed distance.
vec4 airView(vec3 p, float t, out vec3 c, out int k, out float b, out float pr){
  float lk = log2(max(1.0, t) / (uCell * uLod)); k = int(max(0.0, floor(lk)));
  vec4 a = airAt(p, k, c); pr = step(CUT, a.r);
  b = lk < 0.0 || k + 1 >= ${nl} ? 0.0 : smoothstep(0.3, 1.0, fract(lk));
  if (b > 0.0){ vec3 c2; vec4 a2 = airAt(p, k + 1, c2); a = mix(a, a2, b); pr = mix(pr, step(CUT, a2.r), b); }
  return a;
}
// Cloud density at p (drifting frame) for level k blended into k + 1 by b, as the walk sees it.
float densAt(vec3 p, int k, float b){ vec3 c; float a = airAt(p, k, c).r; return b > 0.0 ? mix(a, airAt(p, k + 1, c).r, b) : a; }
vec3 exitT(vec3 lo, vec3 c, vec3 p, vec3 d){
  return vec3(d.x > 0.0 ? (lo.x + c.x - p.x) / d.x : d.x < 0.0 ? (lo.x - p.x) / d.x : 1e9,
              d.y > 0.0 ? (lo.y + c.y - p.y) / d.y : d.y < 0.0 ? (lo.y - p.y) / d.y : 1e9,
              d.z > 0.0 ? (lo.z + c.z - p.z) / d.z : d.z < 0.0 ? (lo.z - p.z) / d.z : 1e9);
}
void main(){
  vec2 nd = (gl_FragCoord.xy / uSize) * 2.0 - 1.0;
  vec3 r = uFwd + uRight * nd.x * uTan.x + uUp * nd.y * uTan.y; vec3 d = normalize(r);
  float dep = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  float t1 = uRange;
  if (dep < 0.99999){ float zn = dep * 2.0 - 1.0; float zv = 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear)); t1 = zv * length(r); }
  // Only the band of heights that holds air worth drawing (every layer, and the smoke box).
  float t0 = 0.0; float cz = uEye.z;
  if (abs(d.z) > 1e-5){
    float a = (uLo - cz) / d.z, b = (uHi - cz) / d.z;
    t0 = max(0.0, min(a, b)); t1 = min(t1, max(a, b));
  } else if (cz < uLo || cz > uHi) t1 = 0.0;
  if (t1 <= t0){ o = vec4(0.0); return; }
  vec3 q0 = vec3(uEye.xy - uDrift, cz);
  vec3 sd = normalize(uSunDir);
  // Light scattered forward through thin cloud toward the eye: a silver edge round clouds in front of the sun.
  float silver = pow(max(0.0, dot(d, sd)), 8.0);
  vec3 sc = vec3(uSCell); vec3 sLo = uSW.xyz * uSCell; vec3 sHi = sLo + vec3(float(SN), float(SN), float(ST)) * uSCell;
  vec3 fLo = uFW.xyz * uFCell; vec3 fHi = fLo + vec3(float(${fn}), float(${fn}), float(${ft})) * uFCell;
  float trans = 1.0; vec3 acc = vec3(0.0); float t = t0;
  bool inC = false; float cd = 0.0; vec3 col = vec3(0.0); float gap = 0.0;
  for (int i = 0; i < ${MAXS}; i++){
    if (t >= t1) break;
    float tp = t + max(0.01, t * 2e-5);
    vec3 p = q0 + d * tp;
    vec3 c; int k; float b, pr; vec4 a = airView(p, t, c, k, b, pr);
    vec3 lo = floor(p / c) * c;
    vec3 tt = exitT(lo, c, p, d);
    float tc = min(tt.x, min(tt.y, tt.z));
    // Inside the smoke box the walk also stops at every smoke cell, so smoke is drawn cell by cell.
    float sm = 0.0; float ts = 1e9;
    if (uSW.w > 0.5 && all(greaterThanEqual(p, sLo)) && all(lessThan(p, sHi))){
      sm = smokeAt(p);
      vec3 st = exitT(floor(p / sc) * sc, sc, p, d);
      ts = min(st.x, min(st.y, st.z));
    }
    // In the fog box the walk takes steps no longer than half a fog cell, so the fog reads smooth.
    float fg = 0.0;
    if (uFW.w > 0.5){ fg = fogAt(p); if (fg > 0.0 || all(greaterThanEqual(p, fLo)) && all(lessThan(p, fHi))) ts = min(ts, uFCell * 0.5); }
    float tn = min(tp + min(tc, ts), t1);
    float seg = tn - t; t = tn;
    float fade = smoothstep(0.0, 2.0, t) * (1.0 - smoothstep(uRange * 0.7, uRange, t));
    float haze = 1.0 - exp(-t / uHazeDist);
    if (fg > 0.004){
      float alf = (1.0 - exp(-uFExt * fg * seg)) * fade;
      acc += mix(uFog * uLit, uHaze, haze) * trans * alf; trans *= 1.0 - alf;
    }
    if (sm > 0.004){
      float als = (1.0 - exp(-uSExt * sm * seg)) * fade;
      acc += mix(uSmoke * uLit, uHaze, haze) * trans * als; trans *= 1.0 - als;
    }
    // A clump is one solid shape: its look is fixed where the ray enters it from clear air and stays the same right
    // through it, so cells inside a clump never show as faces or seams. A sliver of clear air (a ray slipping along
    // the edge where two cells meet) does not end the clump.
    if (pr <= 0.0){
      gap += seg; if (gap > 0.5 * min(c.x, c.z)) inC = false;
      // Thin air (a rain veil, a fading wisp) is not a clump: it hides by its density with a plain sky-lit look.
      float at = (1.0 - exp(-uExt * DK * a.r * seg)) * fade;
      if (at > 0.002){ acc += mix(uLit * a.g * 0.8 * (1.0 - 0.25 * uRain) + uSky * 0.1, uHaze, haze) * trans * at; trans *= 1.0 - at; if (trans < 0.03) break; }
      continue;
    }
    gap = 0.0;
    if (!inC){
      inC = true; cd = clamp(a.r * 2.5, 0.3, 1.0);
      // Its look: lit top, dark base, sides by the sun, from which way the cloud's surface faces (the slope of the
      // density a cell either side, both levels blended in a blend band). Not from the face of the cell the ray came
      // in by: that changes with the cells' size, so every level switch drew a line across the clouds.
      float fs = 0.86;
      if (t0 > 0.0 || i > 0){
        vec3 h = mix(c, vec3(c.x * 2.0, c.x * 2.0, min(c.x * 2.0, uCapZ)), b);
        vec3 g = vec3(densAt(p + vec3(h.x, 0, 0), k, b) - densAt(p - vec3(h.x, 0, 0), k, b),
                      densAt(p + vec3(0, h.y, 0), k, b) - densAt(p - vec3(0, h.y, 0), k, b),
                      densAt(p + vec3(0, 0, h.z), k, b) - densAt(p - vec3(0, 0, h.z), k, b));
        vec3 n = normalize(-g - d * 0.05);
        fs = 0.8 + n.z * (n.z > 0.0 ? 0.26 : 0.18) + 0.16 * dot(n.xy, sd.xy);
      }
      // Self-shadow: the cloud between this cell and the sun, a few cells out (1, 2, 4, 8 cells). In a level's blend
      // band the reach and the cells grow smoothly into the next level's, so the light has no step at the switch.
      float block = 0.0; vec3 cs; float cw = mix(min(c.x, c.z), min(c.x * 2.0, uCapZ), b);
      for (int j = 0; j < 4; j++){
        float u = exp2(float(j)); vec3 ps = p + sd * (u * cw); float s = airAt(ps, k, cs).r;
        if (b > 0.0) s = mix(s, airAt(ps, k + 1, cs).r, b);
        block += s * max(1.0, u * 0.5);
      }
      float sunT = sd.z > -0.1 ? exp(-uSelf * block) : 0.0;
      col = uLit * a.g * fs * mix(0.5, 1.0, sunT) * (1.0 - 0.2 * uRain) + uSky * 0.16 * (1.0 - sunT) + uSunCol * silver * sunT * (1.2 - cd) * 0.5 + vec3(uFlash);
    }
    // How much it hides follows each cell's own density (blended between levels), never the entry look: a coarse
    // cell holds the average of the fine cells it covers, so the same cloud hides the same sky at every level.
    float al = (1.0 - exp(-uExt * DK * a.r * seg)) * fade;
    if (al < 0.002) continue;
    acc += mix(col, uHaze, haze) * trans * al; trans *= 1.0 - al; if (trans < 0.03) break;
  }
  o = vec4(acc, 1.0 - trans);
}`;
const COMP_FS = `#version 300 es
precision highp float; uniform sampler2D uCl; out vec4 o;
void main(){ o = texelFetch(uCl, ivec2(gl_FragCoord.xy), 0); }`;

export class GpuClouds {
  private readonly fill: GpuAirFill;
  /** Cloud shadows on the land, for the light pass. */
  readonly shade: GpuCloudShade;
  private readonly smokeAir: GpuLiveAir;
  private readonly fogAir: GpuLiveAir;
  private fogFeed: ReturnType<typeof fogFeed> | null = null;
  private get smoke(): GpuLiveAir['live'] {
    return this.smokeAir.live;
  }
  private get fog(): GpuLiveAir['live'] {
    return this.fogAir.live;
  }
  private lastTime = 0;
  private readonly prog: WebGLProgram;
  private readonly comp: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer;
  private tex: WebGLTexture;
  private w = 0;
  private h = 0;
  private cloudy = false;
  private drawn = false;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.fill = new GpuAirFill(gl);
    this.shade = new GpuCloudShade(gl, this.fill);
    this.smokeAir = new GpuLiveAir(gl, CONTENT.sky.smoke, false);
    this.fogAir = new GpuLiveAir(gl, CONTENT.sky.fog, true);
    this.prog = compile(gl, VS, fs(this.fill.glsl, this.fill.levels.levels.length, this.smoke.n, this.smoke.tall, this.fog.n, this.fog.tall));
    this.comp = compile(gl, VS, COMP_FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    this.tex = makeTexture(gl, gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE);
  }

  /** The clouds drawn this frame (premultiplied colour, alpha = how much they hide), or null when none were. */
  get cover(): WebGLTexture | null {
    return this.drawn ? this.tex : null;
  }

  /**
   * Before the light pass: moves the smoke on (fires keep smoking under a roof), rebuilds the air levels that are due
   * and the cloud shadows. Nothing is built under a roof or when the sky holds no cloud.
   */
  prepare(eye: { x: number; y: number; z: number }, env: Env, weather: WeatherState, time: number, src: { tiles: ReadonlyTiles; burning: ReadonlySet<number>; volume: ReadonlyVolume }): void {
    const dt = Math.max(0, Math.min(0.5, time - this.lastTime));
    this.lastTime = time;
    this.drawn = false;
    this.smoke.update(dt, weather, eye.x, eye.y, eye.z, smokeFeed(src.tiles, src.burning, src.volume));
    this.fogFeed ??= fogFeed(src.tiles);
    const fogFed = this.fogFeed;
    this.fog.update(dt, weather, eye.x, eye.y, eye.z, env.open ? fogFed : () => false);
    this.cloudy = env.open && CONTENT.sky.layers.some((l) => layerCover(l, weather) > 0);
    if (this.cloudy) this.fill.update(weather, eye.x, eye.y, eye.z, time);
    this.shade.update(env, weather, eye, this.cloudy);
    this.smokeAir.upload();
    this.fogAir.upload();
  }

  /** Draws the clouds, mist and smoke over the scene in `sceneFbo`, which `depth` belongs to. */
  draw(cam: CamBasis, eye: { x: number; y: number; z: number }, env: Env, weather: WeatherState, w: number, h: number, depth: WebGLTexture, sceneFbo: WebGLFramebuffer, near: number, far: number): void {
    if (!env.open || (!this.cloudy && !this.smoke.active && !this.fog.active)) return;
    const gl = this.gl;
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      gl.deleteTexture(this.tex);
      this.tex = makeTexture(gl, gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    }
    const p = this.prog;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.uniform1i(loc(gl, p, 'uDepth'), 1);
    this.fill.bind(p, 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_3D, this.smokeAir.tex);
    gl.uniform1i(loc(gl, p, 'uSmokeTex'), 3);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_3D, this.fogAir.tex);
    gl.uniform1i(loc(gl, p, 'uFogTex'), 4);
    gl.activeTexture(gl.TEXTURE0);
    const v3 = (nm: string, a: ArrayLike<number>, k = 1): void => gl.uniform3f(loc(gl, p, nm), (a[0] ?? 0) * k, (a[1] ?? 0) * k, (a[2] ?? 0) * k);
    v3('uFwd', cam.fwd); v3('uRight', cam.right); v3('uUp', cam.up); v3('uEye', [eye.x, eye.y, eye.z]);
    v3('uHaze', env.horizon, 1 / 255);
    v3('uSky', env.zenith, 1 / 255);
    v3('uLit', env.cloudLit);
    v3('uSunCol', [env.sunR, env.sunG, env.sunB]);
    v3('uSunDir', [env.lx, env.ly, env.lz]);
    const S = CONTENT.sky;
    v3('uSmoke', S.smoke.colour, 1 / 255);
    v3('uFog', S.fog.colour, 1 / 255);
    gl.uniform2f(loc(gl, p, 'uTan'), cam.tanY * cam.aspect, cam.tanY);
    gl.uniform2f(loc(gl, p, 'uSize'), w, h);
    gl.uniform2f(loc(gl, p, 'uDrift'), weather.drift?.x ?? 0, weather.drift?.y ?? 0);
    gl.uniform1f(loc(gl, p, 'uRange'), S.cloudRange);
    gl.uniform1f(loc(gl, p, 'uLod'), S.air.lod);
    gl.uniform1f(loc(gl, p, 'uExt'), S.air.ext);
    gl.uniform1f(loc(gl, p, 'uSelf'), S.air.self);
    const sm = this.smoke;
    const L = this.fill.levels;
    const fo = this.fog;
    const [sl, sh] = this.smokeAir.span();
    const [fl, fh] = this.fogAir.span();
    gl.uniform1f(loc(gl, p, 'uLo'), Math.min(L.lo, sl, fl));
    gl.uniform1f(loc(gl, p, 'uHi'), Math.max(L.hi, sh, fh));
    gl.uniform1f(loc(gl, p, 'uHazeDist'), env.fogDist * S.haze);
    gl.uniform1f(loc(gl, p, 'uNear'), near);
    gl.uniform1f(loc(gl, p, 'uFar'), far);
    gl.uniform1f(loc(gl, p, 'uRain'), env.rain);
    gl.uniform1f(loc(gl, p, 'uFlash'), env.flash * 0.45);
    gl.uniform4f(loc(gl, p, 'uSW'), sm.ox, sm.oy, sm.oz, sm.active ? 1 : 0);
    gl.uniform1f(loc(gl, p, 'uSCell'), sm.cell);
    gl.uniform1f(loc(gl, p, 'uSExt'), S.smoke.ext);
    gl.uniform4f(loc(gl, p, 'uFW'), fo.ox, fo.oy, fo.oz, fo.active ? 1 : 0);
    gl.uniform1f(loc(gl, p, 'uFCell'), fo.cell);
    gl.uniform1f(loc(gl, p, 'uFExt'), S.fog.ext);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.drawn = true;
    // Lay them over the scene (premultiplied), under the hand and the near motes.
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFbo);
    gl.useProgram(this.comp);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(loc(gl, this.comp, 'uCl'), 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  }
}
