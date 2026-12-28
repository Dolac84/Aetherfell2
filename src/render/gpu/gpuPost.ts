/**
 * GPU scene target and finishing pass: everything is drawn into a low-res colour+depth target, then this pass does the
 * retro finish. Solid passes also write each pixel's surface (albedo + kind, normal + sun share) beside the colour, so
 * the per-pixel light pass (`gpuLight.ts`) can light what every primary ray hit. The finish adds the screen effects (colour fringe,
 * bloom from `gpuBloom.ts`, sun lens flare, colour grade, vignette, grain; Video settings), pain/water/downed tints and the
 * ordered dither into fewer colours, and writes the canvas.
 */
import { compile, loc, makeTexture } from './glUtil';
import { TONEMAP_SHADER, TONEMAPS } from './gpuTonemap';
import type { EyesOut } from './gpuEyes';
import type { ScreenFeelOut } from '../screenFeel';
import { sendWarps, WARP_SHADER, type WarpData } from './gpuWarp';

/** The scene colour target's format: half floats where the card can draw them, so light past white survives to the tonemapper. */
export function sceneFormat(gl: WebGL2RenderingContext): { internal: number; type: number } {
  return gl.getExtension('EXT_color_buffer_float') ? { internal: gl.RGBA16F, type: gl.HALF_FLOAT } : { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE };
}

const VS = `#version 300 es
uniform highp sampler2D uEyes; uniform float uEyesK;
out vec2 vUv; flat out float vEye;
void main(){ vEye = uEyesK > 0.0 ? mix(1.0, texelFetch(uEyes, ivec2(0), 0).b, uEyesK) : 1.0;
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uScene, uBloom, uDepth, uCl; uniform vec2 uSize; uniform float uLevels, uHurt, uUnder, uDown;
uniform float uBloomK, uVig, uGrain, uFringe, uTime, uHasCl; uniform vec3 uSun, uSunCol, uTint, uLift, uTone; uniform vec2 uGrade;
uniform vec3 uWound, uWoundCol, uFrost, uFrostCol;
in vec2 vUv; flat in float vEye; out vec4 o;
const float BAYER[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
const vec3 LUM = vec3(0.3, 0.59, 0.11);
${TONEMAP_SHADER}
${WARP_SHADER}
// Frost on the view: value noise fixed to the screen, chunky at the game's pixel size.
float fh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + 1.0), f.x), f.y); }
// Lens flare: a glow and a flat streak on the sun, a faint ring, and ghosts strung along the line through the middle of
// the view, all as much as the sun's disc is open sky (not hidden by land, walls or cloud).
float open_(vec2 t){
  if (t.x < 0.0 || t.y < 0.0 || t.x > 1.0 || t.y > 1.0) return 0.0;
  ivec2 p = ivec2(t * uSize);
  return (texelFetch(uDepth, p, 0).r >= 0.99999 ? 1.0 : 0.0) * (1.0 - uHasCl * texture(uCl, t).a);
}
vec3 flare(vec2 uv){
  vec2 s = uSun.xy; vec2 px = 2.0 / uSize;
  float vis = (open_(s) + open_(s + vec2(px.x, 0.0)) + open_(s - vec2(px.x, 0.0)) + open_(s + vec2(0.0, px.y)) + open_(s - vec2(0.0, px.y))) / 5.0;
  if (vis <= 0.0) return vec3(0.0);
  vec2 asp = vec2(uSize.x / uSize.y, 1.0); vec2 dd = (uv - s) * asp; float ds = length(dd);
  vec3 f = vec3(1.0, 0.85, 0.6) * exp(-ds * 12.0) * 0.1 + vec3(1.0, 0.9, 0.75) * exp(-abs(dd.y) * 90.0) * exp(-abs(dd.x) * 3.5) * 0.12;
  f += vec3(0.5, 0.65, 1.0) * exp(-pow((ds - 0.42) / 0.025, 2.0)) * 0.05;
  vec2 toC = (vec2(0.5) - s) * 2.0;
  const vec4 G[5] = vec4[5](vec4(0.3, 0.03, 1.0, 0.0), vec4(0.55, 0.06, 0.6, 1.0), vec4(0.8, 0.02, 0.2, 2.0), vec4(1.15, 0.09, 0.5, 3.0), vec4(1.45, 0.045, 0.8, 4.0));
  const vec3 GC[5] = vec3[5](vec3(1.0, 0.7, 0.3), vec3(0.4, 1.0, 0.6), vec3(0.6, 0.7, 1.0), vec3(0.8, 0.5, 1.0), vec3(1.0, 0.9, 0.6));
  for (int i = 0; i < 5; i++){
    float d = length((uv - (s + toC * G[i].x)) * asp);
    f += GC[i] * smoothstep(G[i].y, G[i].y * 0.5, d) * 0.06 * G[i].z;
  }
  return f * uSunCol * vis * uSun.z;
}
void main(){
  ivec2 px = warpPx(ivec2(gl_FragCoord.xy));
  vec2 q = gl_FragCoord.xy - uSize * 0.5; float r2 = dot(q, q) / dot(uSize * 0.5, uSize * 0.5);
  vec3 c = texelFetch(uScene, px, 0).rgb;
  // Colour fringe: red and blue drift apart toward the edges, like a cheap lens.
  if (uFringe > 0.0){
    ivec2 sh = ivec2(round(q / (uSize * 0.5) * r2 * uFringe * 3.0)); ivec2 mx = ivec2(uSize) - 1;
    c.r = texelFetch(uScene, clamp(px + sh, ivec2(0), mx), 0).r; c.b = texelFetch(uScene, clamp(px - sh, ivec2(0), mx), 0).b;
  }
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  if (uTone.x < 0.5) c = min(c, vec3(1.0));
  // As bright as it looks to eyes used to more or less light (gpuEyes.ts); the glow already is.
  c *= vEye;
  if (uBloomK > 0.0) c += texture(uBloom, vUv).rgb * uBloomK;
  if (uSun.z > 0.0) c += flare(vUv) * vEye;
  if (uTone.x > 0.5) c = tonemap(c, uTone);
  // Colour grading: saturation, contrast round mid grey, a lift for the shadows and a tint.
  float l = dot(c, LUM); c = mix(vec3(l), c, uGrade.x); c = max(vec3(0.0), ((c - 0.5) * uGrade.y + 0.5 + uLift) * uTint);
  c *= 255.0 * (1.0 - r2 * uVig);
  c.r += (200.0 - c.r) * uHurt * r2; c.gb *= 1.0 - uHurt * r2 * 0.6;
  c = vec3(c.r * (1.0 - uUnder * 0.6), c.g * (1.0 - uUnder * 0.3) + 20.0 * uUnder, c.b * (1.0 - uUnder * 0.1) + 40.0 * uUnder);
  l = dot(c, LUM); c += (vec3(l) - c) * uDown;
  // Badly hurt: colour drains toward grey and the edges beat red (render/screenFeel.ts).
  if (uWound.x + uWound.y > 0.0){
    l = dot(c, LUM); c += (vec3(l) - c) * uWound.x;
    c = mix(c, uWoundCol, smoothstep(uWound.z, 1.0, r2) * uWound.y);
  }
  // Freezing: frost grows in from the edges and corners, crystals first, then a pale sheet.
  if (uFrost.x > 0.0){
    vec2 fu = gl_FragCoord.xy / uSize.y * uFrost.y; float n = fn(fu) * 0.65 + fn(fu * 3.7) * 0.35;
    vec2 ed = abs(vUv - 0.5) * 2.0; float e = mix(max(ed.x, ed.y), sqrt(r2), 0.5);
    float m = smoothstep(1.05 - uFrost.x, 1.25 - uFrost.x, e + (n - 0.5) * 0.45);
    c = mix(c, uFrostCol * (0.82 + 0.3 * n), m * uFrost.z);
  }
  float step_ = 255.0 / (uLevels - 1.0);
  float d = (BAYER[(px.y & 3) * 4 + (px.x & 3)] / 16.0 - 0.5) * step_;
  c = floor((c + d) / step_ + 0.5) * step_;
  // Film grain, after the colour steps so it never flips a pixel into the next step (that strobed the sky in rings).
  if (uGrain > 0.0) c += (fract(sin(dot(vec2(px) + fract(uTime * 7.13) * vec2(113.0, 71.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * uGrain * 40.0;
  c = clamp(c, 0.0, 255.0) / 255.0;
  o = vec4(c, 1.0);
}`;

/** A colour grade: saturation, contrast, lift (added) and tint (multiplied). The Video setting `grade` picks one by name. */
export interface Grade {
  sat: number;
  contrast: number;
  lift: readonly [number, number, number];
  tint: readonly [number, number, number];
}
export const GRADES: Readonly<Record<string, Grade>> = {
  natural: { sat: 1, contrast: 1, lift: [0, 0, 0], tint: [1, 1, 1] },
  vivid: { sat: 1.18, contrast: 1.06, lift: [0, 0, 0], tint: [1, 1, 1] },
  warm: { sat: 1.06, contrast: 1.04, lift: [0.01, 0.005, -0.01], tint: [1.06, 1.0, 0.9] },
  cool: { sat: 0.96, contrast: 1.05, lift: [-0.005, 0.0, 0.015], tint: [0.93, 0.99, 1.08] },
  faded: { sat: 0.8, contrast: 0.86, lift: [0.04, 0.04, 0.05], tint: [1.02, 1.0, 0.96] },
  bleak: { sat: 0.55, contrast: 1.1, lift: [0, 0, 0.01], tint: [0.97, 1.0, 1.02] },
};

/** Screen effects (Video settings): bloom, flare on/off, vignette, grain and fringe 0..1, and a grade by name. */
export interface PostFx {
  bloom: number;
  flare: boolean;
  vignette: number;
  grain: number;
  fringe: number;
  grade: string;
  /** A row of TONEMAPS by name. */
  tonemap: string;
  /** Light shafts through the air (0 off .. 1). */
  shafts: number;
  /** Surface fog drawn in the ground textures' own pixels, in a few steps of thickness. */
  pixelFog: boolean;
  /** Heat shimmer and blast rings bending the air (0 off .. 1). */
  warp: number;
  /** Eyes get used to light and dark (gpuEyes.ts). */
  eyes: boolean;
}
export const POST_FX_DEFAULT: Readonly<PostFx> = { bloom: 0.4, flare: true, vignette: 0.4, grain: 0.15, fringe: 0, grade: 'vivid', tonemap: 'off', shafts: 0.7, pixelFog: false, warp: 1, eyes: true };

export interface PostParams {
  hurt: number;
  underwater: number;
  downed: number;
  /** Badly hurt and freezing (render/screenFeel.ts); absent = neither. */
  feel?: ScreenFeelOut;
  /** Eyes shut. */
  asleep?: boolean;
  levels: number;
  fx: PostFx;
}

/** What the finishing pass reads beside the scene: the glow (null: bloom off), the cloud cover (null: none drawn), the sun on the screen (uv) and its flare strength, the time (grain). */
export interface PostInputs {
  bloom: WebGLTexture | null;
  /** Null: eyes do not adjust. */
  eyes?: EyesOut | null;
  clouds: WebGLTexture | null;
  sun: readonly [number, number, number];
  sunCol: readonly [number, number, number];
  time: number;
  /** Bent air this frame (vfx/airWarps.ts) and the view-projection to put it on the screen. */
  warps?: WarpData;
  vp?: Float32Array;
}

export class GpuPost {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private fbo: WebGLFramebuffer;
  private tex: WebGLTexture;
  private depthTex: WebGLTexture;
  private alb: WebGLTexture;
  private nrm: WebGLTexture;
  /** The colour target alone (no depth), so a pass can read the depth while adding to the colour. */
  private readonly litFbo: WebGLFramebuffer;
  private w = 0;
  private h = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    this.tex = makeTexture(gl, gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE);
    this.depthTex = makeTexture(gl, gl.DEPTH_COMPONENT24, 1, 1, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT);
    this.alb = makeTexture(gl, gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE);
    this.nrm = makeTexture(gl, gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE);
    this.litFbo = gl.createFramebuffer() as WebGLFramebuffer;
  }

  private resize(w: number, h: number): void {
    const gl = this.gl;
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    gl.deleteTexture(this.tex);
    const f = sceneFormat(gl);
    this.tex = makeTexture(gl, f.internal, w, h, gl.RGBA, f.type);
    gl.deleteTexture(this.depthTex);
    this.depthTex = makeTexture(gl, gl.DEPTH_COMPONENT24, w, h, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthTex, 0);
    gl.deleteTexture(this.alb);
    this.alb = makeTexture(gl, gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.deleteTexture(this.nrm);
    this.nrm = makeTexture(gl, gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.alb, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, this.nrm, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.litFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
  }

  /** Surface albedo (rgb) + kind (a: 0 sky, 0.5 sprite, 1 surface) and normal (rgb) + share of sun in its light (a). */
  get surfaceTextures(): { alb: WebGLTexture; nrm: WebGLTexture } {
    return { alb: this.alb, nrm: this.nrm };
  }

  /** Colour only, for the light pass (it reads `depthTexture`). */
  get litTarget(): WebGLFramebuffer {
    return this.litFbo;
  }

  /** Solid passes write the surface targets too (their shaders include SURFACE_OUT); every other pass writes colour only. */
  surfaces(on: boolean): void {
    const gl = this.gl;
    gl.drawBuffers(on ? [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2] : [gl.COLOR_ATTACHMENT0, gl.NONE, gl.NONE]);
  }

  /** The scene's depth, for passes (clouds) that need to know how far the nearest surface is. Only sample it while drawing into another target. */
  get depthTexture(): WebGLTexture {
    return this.depthTex;
  }

  /** Back to drawing into the scene target (after a pass that drew elsewhere). */
  get sceneTarget(): WebGLFramebuffer {
    return this.fbo;
  }

  /** Binds the low-res target and clears it. */
  begin(w: number, h: number): void {
    const gl = this.gl;
    this.resize(w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, w, h);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    this.surfaces(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.surfaces(false);
  }

  /** The finished scene colour (for bloom). Only sample it while drawing into another target. */
  get colourTexture(): WebGLTexture {
    return this.tex;
  }

  /** Finishes the frame onto the canvas. */
  finish(p: PostParams, x: PostInputs): void {
    const gl = this.gl;
    const pr = this.prog;
    const fx = p.fx;
    const g = GRADES[fx.grade] ?? GRADES.natural ?? { sat: 1, contrast: 1, lift: [0, 0, 0], tint: [1, 1, 1] };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.w, this.h);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(pr);
    gl.bindVertexArray(this.vao);
    const tex = (unit: number, name: string, t: WebGLTexture): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc(gl, pr, name), unit);
    };
    tex(0, 'uScene', this.tex);
    tex(1, 'uBloom', x.bloom ?? this.tex);
    tex(2, 'uDepth', this.depthTex);
    tex(3, 'uCl', x.clouds ?? this.tex);
    tex(4, 'uEyes', x.eyes?.state ?? this.tex);
    gl.uniform1f(loc(gl, pr, 'uEyesK'), x.eyes?.k ?? 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(loc(gl, pr, 'uSize'), this.w, this.h);
    gl.uniform1f(loc(gl, pr, 'uLevels'), p.levels);
    gl.uniform1f(loc(gl, pr, 'uHurt'), p.hurt);
    gl.uniform1f(loc(gl, pr, 'uUnder'), p.underwater);
    gl.uniform1f(loc(gl, pr, 'uDown'), p.downed);
    const fe = p.feel;
    gl.uniform3f(loc(gl, pr, 'uWound'), fe ? fe.wound[0] : 0, fe ? fe.wound[1] : 0, fe ? fe.wound[2] : 0);
    gl.uniform3f(loc(gl, pr, 'uFrost'), fe ? fe.frost[0] : 0, fe ? fe.frost[1] : 1, fe ? fe.frost[2] : 0);
    if (fe) {
      gl.uniform3fv(loc(gl, pr, 'uWoundCol'), fe.woundCol);
      gl.uniform3fv(loc(gl, pr, 'uFrostCol'), fe.frostCol);
    }
    gl.uniform1f(loc(gl, pr, 'uBloomK'), x.bloom ? fx.bloom * 0.8 : 0);
    gl.uniform1f(loc(gl, pr, 'uVig'), fx.vignette);
    gl.uniform1f(loc(gl, pr, 'uGrain'), fx.grain);
    gl.uniform1f(loc(gl, pr, 'uFringe'), fx.fringe);
    gl.uniform1f(loc(gl, pr, 'uTime'), x.time);
    sendWarps(gl, pr, x.warps, x.vp, this.w, this.h, fx.warp);
    gl.uniform1f(loc(gl, pr, 'uHasCl'), x.clouds ? 1 : 0);
    gl.uniform3f(loc(gl, pr, 'uSun'), x.sun[0], x.sun[1], fx.flare ? x.sun[2] : 0);
    gl.uniform3f(loc(gl, pr, 'uSunCol'), x.sunCol[0], x.sunCol[1], x.sunCol[2]);
    const t = TONEMAPS[fx.tonemap] ?? TONEMAPS.off ?? { curve: 0, exposure: 1, white: 1 };
    gl.uniform3f(loc(gl, pr, 'uTone'), t.curve, t.exposure, t.white);
    gl.uniform2f(loc(gl, pr, 'uGrade'), g.sat, g.contrast);
    gl.uniform3f(loc(gl, pr, 'uLift'), g.lift[0], g.lift[1], g.lift[2]);
    gl.uniform3f(loc(gl, pr, 'uTint'), g.tint[0], g.tint[1], g.tint[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
