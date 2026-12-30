// Reflections: shiny surfaces (shine from surface and matter-state data, written beside each pixel's normal) mirror the lit scene.
import type { Env } from '../lighting';
import type { CamBasis } from './glUtil';
import { programReady } from './gpuPrograms';
import { compile, loc, makeTexture } from './glUtil';
import { sceneFormat } from './gpuPost';
import { SOLID_SHADER, SOLID_UNIFORMS } from './gpuSolid';
import type { GpuSolid } from './gpuSolid';
import { CASTER_SHADER } from './gpuCasters';
import type { GpuCasters } from './gpuCasters';
import { SPRITE_COLOUR } from './gpuSprites';

/**
 * Runs after the light pass on a copy of the lit scene. Screen space walks the mirrored ray across the depth buffer and
 * takes the colour where it goes behind a surface. Ray traced walks it through the same solid field the shadow rays use
 * (`rayHit`), so it knows what it really hits: seen on screen, that pixel's colour; hidden or off screen, dim unseen
 * stuff; nothing, the sky. Strength = shine x Fresnel (`base` looking straight down, rising to full at grazing angles);
 * the shiniest surfaces (shine near 1: ice) are true mirrors, reflecting `mirror` even straight down. Less shiny means
 * rougher: the mirrored ray bends by `rough` x (1 - shine)^1.5 in a slow, smooth wobble (shapes stay recognisable,
 * never speckled) and what it finds is blurred over up to `blur` pixels, wider the farther the reflected thing stands
 * off the surface, so wet flagstones show soft but clear shapes, wet dirt only a dull smear, and ice a crisp image. The traced ray meets sprites too
 * (the shadow casters' cards): seen on screen, their pixel; hidden, their own picture lit by sky and sun. Two cheap extras
 * from the same ray: a mirrored ray that reaches open sky near the sun or moon makes a bright glint (`glint` sharpness,
 * `glintGain`), and hits fade into the sky over the last `fade` share of the ray, so the end of its reach never pops.
 * A traced hit on the land is narrowed (`refine` halvings) to where the ray meets the ground before the screen is asked.
 */
export const GPU_REFLECT = { ssrSteps: 20, ssrStart: 0.3, ssrGrow: 1.28, rayLen: 48, raySteps: 48, max: 0.85, unseen: 0.45, edge: 0.08, glint: 900, glintGain: 3, fade: 0.35, base: 0.15, mirror: 0.8, mirrorMax: 0.93, rough: 0.3, blur: 9, refine: 6, water: [0.35, 0.7], waterBase: 0.3 } as const;

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const fs = (traced: boolean): string => `#version 300 es
#define TRACED ${traced ? 1 : 0}
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
uniform sampler2D uAlb, uNrm, uDepth, uScene; uniform mat4 uVP;
uniform vec3 uEye, uFwd, uRight, uUp, uZenith, uHorizon, uAmb, uSunDir, uSun; uniform vec2 uTan, uSize; uniform float uNear, uFar, uOpen;
${traced ? `${SOLID_UNIFORMS}\n${CASTER_SHADER}\n${SOLID_SHADER}\nuniform sampler2D uPal;\n${SPRITE_COLOUR}` : ''}
out vec4 o;
float lin(ivec2 q){ float zn = texelFetch(uDepth, q, 0).r * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear)); }
vec3 skyCol(vec3 d){ return uOpen > 0.5 ? mix(uHorizon, uZenith, clamp(d.z * 1.5, 0.0, 1.0)) : uAmb * ${GPU_REFLECT.unseen.toFixed(2)}; }
// Where a world point lands on screen (false: off it or behind the eye); w = its view depth.
// The lit scene around sp, blurred over rad pixels (a rough mirror's soft image).
vec3 sceneAt(ivec2 sp, float rad){
  ivec2 hi = ivec2(uSize) - 1; vec3 c = texelFetch(uScene, sp, 0).rgb;
  if (rad < 0.7) return c;
  int r = int(rad), h = int(rad * 0.5);
  c += texelFetch(uScene, clamp(sp + ivec2(r, h), ivec2(0), hi), 0).rgb + texelFetch(uScene, clamp(sp + ivec2(-h, r), ivec2(0), hi), 0).rgb;
  c += texelFetch(uScene, clamp(sp + ivec2(-r, -h), ivec2(0), hi), 0).rgb + texelFetch(uScene, clamp(sp + ivec2(h, -r), ivec2(0), hi), 0).rgb;
  return c * 0.2;
}
// A shiny pixel found by a reflection is shown as plain water: its own colour under the sky its wavy normal mirrors.
// One bounce only: a second ray would cost a whole pass, and the shiny pixel's own colour there holds no reflection.
vec3 seenAt(ivec2 sp, float rad, vec3 R){
  vec3 c = sceneAt(sp, rad); vec4 m = texelFetch(uNrm, sp, 0);
  if (texelFetch(uAlb, sp, 0).a < 0.75) return c; // a sprite: its normal bytes hold its id and facing, not a shine
  float s = smoothstep(${GPU_REFLECT.water[0].toFixed(2)}, ${GPU_REFLECT.water[1].toFixed(2)}, m.a); if (s <= 0.0) return c;
  vec3 n2 = normalize(m.xyz * 2.0 - 1.0); vec3 R2 = reflect(R, n2); R2.z = abs(R2.z);
  float f = ${GPU_REFLECT.waterBase.toFixed(2)} + (1.0 - ${GPU_REFLECT.waterBase.toFixed(2)}) * pow(1.0 - abs(dot(R, n2)), 5.0);
  return mix(c, skyCol(R2), s * m.a * min(${GPU_REFLECT.max.toFixed(2)}, f));
}
bool onScreen(vec3 q, out ivec2 sp, out float w, out float edge){
  vec4 c = uVP * vec4(q, 1.0); w = c.w; if (w <= uNear) return false;
  vec2 uv = c.xy / w * 0.5 + 0.5; if (any(lessThan(uv, vec2(0.0))) || any(greaterThanEqual(uv, vec2(1.0)))) return false;
  sp = ivec2(uv * uSize); vec2 e = min(uv, 1.0 - uv) / ${GPU_REFLECT.edge.toFixed(2)}; edge = clamp(min(e.x, e.y), 0.0, 1.0); return true;
}
uniform float uAmount;
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec4 nr = texelFetch(uNrm, px, 0); vec4 al = texelFetch(uAlb, px, 0);
  if (nr.a < 0.02 || al.a < 0.75) discard;
  vec3 n = normalize(nr.xyz * 2.0 - 1.0);
  vec2 nd = (vec2(px) + 0.5) / uSize * 2.0 - 1.0; vec3 r = uFwd + uRight * nd.x * uTan.x + uUp * nd.y * uTan.y;
  vec3 p = uEye + r * lin(px); vec3 v = normalize(r); vec3 R = reflect(v, n);
  float rough = pow(1.0 - nr.a, 1.5) * ${GPU_REFLECT.rough.toFixed(2)}, mirror = smoothstep(0.88, 1.0, nr.a);
  vec3 jit = sin(p * vec3(1.9, 1.7, 2.1) + 1.5 * sin(p.yzx * vec3(1.1, 1.3, 0.9))); // slow and smooth: a rough mirror warps, it never speckles
  R = normalize(R + jit * rough); if (dot(R, n) < 0.02) R = normalize(R - n * (dot(R, n) - 0.02));
  float fres = pow(1.0 - max(0.0, dot(-v, n)), 5.0);
  float b0 = mix(${GPU_REFLECT.base.toFixed(2)}, ${GPU_REFLECT.mirror.toFixed(2)}, mirror);
  float k = min(mix(${GPU_REFLECT.max.toFixed(2)}, ${GPU_REFLECT.mirrorMax.toFixed(2)}, mirror), nr.a * (b0 + (1.0 - b0) * fres * (1.0 - rough)));
  // Blur: pixels per metre the reflected thing stands off the surface, over its view depth.
  float blurK = rough / ${GPU_REFLECT.rough.toFixed(2)} * uSize.y * 0.25 / uTan.y;
  vec3 from = p + n * 0.08; vec3 col = skyCol(R); ivec2 sp; float w, edge;
  // Sun or moon glint: the mirrored ray points at it (open sky only). Screen space can't trace it, so it asks the lit
  // scene whether this pixel stands in the sun (its light over its albedo, past the ambient).
  vec3 sd = normalize(uSunDir); vec3 sc = texelFetch(uScene, px, 0).rgb;
  float glint = sd.z > 0.0 ? uOpen * pow(max(0.0, dot(R, sd)), ${GPU_REFLECT.glint.toFixed(1)}) : 0.0;
#if TRACED == 1
  float t = rayHit(from, R, ${GPU_REFLECT.rayLen.toFixed(1)}, ${GPU_REFLECT.raySteps}, true, -1);
  if (t >= 0.0) {
    vec3 miss = R.z < 0.0 ? uHorizon : col;
    col = uAmb * ${GPU_REFLECT.unseen.toFixed(2)};
    // A sprite: its own picture, lit by sky and sun the way the light pass lights sprites (no shadow).
    if (gCastK >= 0) col = spriteColour(texelFetch(uAtlas, gCastTx, 0), castPal(gCastK)) * (uAmb + uSun * uOpen * (0.25 + 0.55 * max(0.0, sd.z)));
    // The field steps a cell at a time and reports the cell where the ray went under the land, up to a metre before the
    // ground: find where it really meets it, so the point asked of the screen lies on the surface (a point in the air
    // failed the depth test and drew dim grey noise over every mirrored bank).
    float lo = max(0.0, t - 1.0), hi = t + 1.0; vec3 qa = from + R * lo, qb = from + R * hi;
    if (gCastK < 0 && qb.z < groundAt(qb.xy) && qa.z >= groundAt(qa.xy)) {
      for (int i = 0; i < ${GPU_REFLECT.refine}; i++) { float mt = (lo + hi) * 0.5; vec3 m = from + R * mt; if (m.z < groundAt(m.xy)) hi = mt; else lo = mt; }
      t = hi;
    }
    vec3 h = from + R * t;
    // Seen on screen: its colour, fading out (not flickering) as the screen's depth there drifts from the hit's.
    // A shiny surface in front of the hit there (the ray dived under water to its bed): mirror that surface as water.
    if (onScreen(h, sp, w, edge)) {
      float tol = 0.4 + 0.04 * w, ds = lin(sp), seen = 1.0 - smoothstep(tol, tol * 2.5, abs(ds - w));
      if (ds < w && texelFetch(uNrm, sp, 0).a > ${GPU_REFLECT.water[0].toFixed(2)} && texelFetch(uAlb, sp, 0).a >= 0.75) seen = 1.0;
      col = mix(col, seenAt(sp, min(${GPU_REFLECT.blur.toFixed(1)}, blurK * t / max(w, 1.0)), R), edge * seen);
    }
    col = mix(col, miss, smoothstep(${(GPU_REFLECT.rayLen * (1 - GPU_REFLECT.fade)).toFixed(1)}, ${GPU_REFLECT.rayLen.toFixed(1)}, t));
    glint = 0.0;
  } else if (R.z < 0.0) { col = uHorizon; glint = 0.0; } // down past the near field: the far land, faded into the horizon
#else
  float t = ${GPU_REFLECT.ssrStart.toFixed(2)}; bool hit = false;
  for (int i = 0; i < ${GPU_REFLECT.ssrSteps}; i++){
    if (!onScreen(from + R * t, sp, w, edge)) break;
    float dz = w - lin(sp);
    if (dz > 0.0 && dz < 0.5 + t * 0.25) { col = mix(col, seenAt(sp, min(${GPU_REFLECT.blur.toFixed(1)}, blurK * t / max(w, 1.0)), R), edge); hit = true; break; }
    t = t * ${GPU_REFLECT.ssrGrow.toFixed(2)} + 0.1;
  }
  if (!hit && R.z < 0.05) k = 0.0; // a ray down that left the screen: nothing known to mirror
  if (hit) glint = 0.0;
#endif
  // Hidden like the sun itself: behind hills, far land or cloud, this spot stands in their shadow (the light pass's own
  // sun ray, far shade and cloud shade), so its light over its albedo shows no sun past the ambient and the glint goes.
  vec3 lt = sc / max(al.rgb, vec3(0.04)); float sunLum = max(0.05, dot(uSun, vec3(0.33))) * max(0.2, dot(n, sd));
  glint *= clamp((dot(lt - uAmb, vec3(0.33))) / sunLum, 0.0, 1.0);
  if (glint > 0.004) { col += uSun * glint * ${GPU_REFLECT.glintGain.toFixed(1)}; k = max(k, min(1.0, glint * nr.a * 4.0)); }
  if (k <= 0.0) discard;
  o = vec4(col, k * uAmount);
}`;

export class GpuReflect {
  private readonly progs: WebGLProgram[] = [];
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer;
  private copy: WebGLTexture;
  private w = 0;
  private h = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    this.copy = makeTexture(gl, gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE);
  }

  /** Asks for this kind of reflection's program (the renderer asks ahead for the chosen one). */
  warm(traced: boolean): WebGLProgram {
    return (this.progs[traced ? 1 : 0] ??= compile(this.gl, VS, fs(traced)));
  }

  /** The kind to draw now: the chosen one once it is built, until then the other if that is; null while neither is. */
  kind(traced: boolean): boolean | null {
    if (programReady(this.gl, this.warm(traced))) return traced;
    const other = this.progs[traced ? 0 : 1];
    return other && programReady(this.gl, other) ? !traced : null;
  }

  /** Copies the lit scene, then blends each shiny pixel's reflection over it in `target` (the scene colour without depth), `amount` of it. */
  draw(traced: boolean, amount: number, cam: CamBasis, vp: Float32Array, eye: { x: number; y: number; z: number }, env: Env, alb: WebGLTexture, nrm: WebGLTexture, depth: WebGLTexture, scene: WebGLFramebuffer, target: WebGLFramebuffer, solid: GpuSolid, casters: GpuCasters, w: number, h: number, near: number, far: number): void {
    const gl = this.gl;
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      gl.deleteTexture(this.copy);
      const f = sceneFormat(gl); // a blit needs the scene's own format
      this.copy = makeTexture(gl, f.internal, w, h, gl.RGBA, f.type);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.copy, 0);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    const p = this.warm(traced);
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    const texs: [string, WebGLTexture][] = [['uAlb', alb], ['uNrm', nrm], ['uDepth', depth], ['uScene', this.copy]];
    texs.forEach(([name, t], u) => {
      gl.activeTexture(gl.TEXTURE0 + u);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(loc(gl, p, name), u);
    });
    if (traced) {
      solid.bind(p, 4);
      const fl = Math.hypot(cam.fwd[0], cam.fwd[1]) || 1;
      casters.bind(p, 8, [cam.fwd[0] / fl || 1, cam.fwd[1] / fl]);
      solid.bindFrames(p, 11);
      casters.bindPalette(p, 14);
    }
    const v3 = (n: string, v: readonly number[], k = 1): void => gl.uniform3f(loc(gl, p, n), (v[0] ?? 0) * k, (v[1] ?? 0) * k, (v[2] ?? 0) * k);
    v3('uEye', [eye.x, eye.y, eye.z]);
    v3('uFwd', cam.fwd);
    v3('uRight', cam.right);
    v3('uUp', cam.up);
    v3('uZenith', env.zenith, 1 / 255);
    v3('uHorizon', env.horizon, 1 / 255);
    v3('uAmb', [env.ambR, env.ambG, env.ambB]);
    v3('uSunDir', [env.lx, env.ly, env.lz]);
    v3('uSun', [env.sunR, env.sunG, env.sunB]);
    gl.uniformMatrix4fv(loc(gl, p, 'uVP'), false, vp);
    gl.uniform2f(loc(gl, p, 'uTan'), cam.tanY * cam.aspect, cam.tanY);
    gl.uniform2f(loc(gl, p, 'uSize'), w, h);
    gl.uniform1f(loc(gl, p, 'uAmount'), amount);
    gl.uniform1f(loc(gl, p, 'uNear'), near);
    gl.uniform1f(loc(gl, p, 'uFar'), far);
    gl.uniform1f(loc(gl, p, 'uOpen'), env.open ? 1 : 0);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
  }
}
