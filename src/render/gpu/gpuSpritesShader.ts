// The GPU billboards' shaders: an upright card facing the eye (bent by the wind for plants), its picture, depth and colour regions
import { SHADE_ONE } from '../palette';
import { INK, INK_SHADER } from '../spriteInk';
import { SURFACE_OUT } from './gpuSurfaces';
import { SWAY_VERTEX } from './gpuSway';

/** All numbers live here. `palW` colours per palette row (spriteInk.ts `INK`), `palRows` rows (more than `max`, so one frame always fits). */
export const GPU_SPRITES = { atlas: 2048, bands: 8, band: 512, max: 4096, palW: 64, palRows: 8192 } as const;
export const PAL_PER_LINE = GPU_SPRITES.atlas / GPU_SPRITES.palW;
/** GLSL (needs \`uPal\`): an atlas texel's colour, a coded one (alpha under 1: region, brightness, patch pattern, grime) filled from palette row \`pal\` (-1: as painted). */
export const SPRITE_COLOUR = `${INK_SHADER}
vec3 spriteColour(vec4 c, int pal){
  if (c.a >= ${254.5 / 255} || pal < 0) return c.rgb;
  ivec2 at = ivec2((pal % ${PAL_PER_LINE}) * ${GPU_SPRITES.palW} + int(c.r * 255.0 + 0.5), pal / ${PAL_PER_LINE});
  return inked(texelFetch(uPal, at, 0), texelFetch(uPal, at + ivec2(${INK.regions}, 0), 0), texelFetch(uPal, at + ivec2(${INK.regions * 2}, 0), 0), c.g * 255.0 / ${SHADE_ONE}.0, c.b, (c.a * 255.0 - 128.0) / 126.0);
}`;

/** GLSL: the order in which the pixels of a picture (or of a solid set, gpuBodyPoints.ts) give way as one thing melts into another, 0..1. */
export const MELT = `
float melts(ivec2 t){ uint h = uint(t.x) * 73856093u ^ uint(t.y) * 19349663u; h ^= h >> 13; h *= 0x5bd1e995u; h ^= h >> 15; return (float(h & 1023u) + 0.5) / 1024.0; }`;

/** GLSL: the glow of a sprite pixel of colour `alb` as it burns or is hit (`emit`). */
export const SPRITE_GLOW = `
vec3 glowOf(vec3 alb, vec4 fx){ return alb * (vec3(fx.x, fx.x * 0.45, fx.x * 0.1) + vec3(fx.y * 2.0, fx.y * 0.4, fx.y * 0.4)); }`;

/** GLSL (fragment): whether this screen pixel is among those a thing `fade` whole has lost. */
export const SPRITE_FADE = `
const float BAYER[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
bool faded(float fade){ ivec2 px = ivec2(gl_FragCoord.xy); return fade < 1.0 && BAYER[(px.y & 3) * 4 + (px.x & 3)] >= floor(fade * 16.0 + 0.5); }`;

export const SPRITE_VS = `#version 300 es
uniform mat4 uVP; uniform vec3 uRight, uEye;
in vec4 aPos; in vec4 aRect; in vec4 aTint; in vec4 aFx; in vec4 aSize; in vec4 aLean; in vec4 aNext;
out vec2 vUv; flat out int fId, fPal; flat out float fSnow; flat out vec4 fRect; flat out vec4 fTint; flat out vec4 fFx; flat out vec3 fBase; flat out vec3 fNear; out vec3 vWorld;
flat out vec3 fRight, fUp, fFace; flat out vec4 fNext;${SWAY_VERTEX}
void main(){
  if (aNext.w >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } // near, it is a solid set of pixels instead (gpuBodyPoints.ts)
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  // Each sprite turns to face the camera's POSITION (upright), so turning or tilting the view never swings it round.
  vec2 to = aPos.xy - uEye.xy; float tl = length(to);
  vec3 right = tl > 1e-3 ? vec3(-to.y / tl, to.x / tl, 0.0) : uRight;
  // A picture painted looking down (Sprite.lean) leans back as much about its foot, so it faces such a view; rows under
  // the foot (its near edge) come toward the eye. Level pictures: lean 0, an upright quad from aPos up.
  float ca = cos(aTint.w), sa = sin(aTint.w), foot = aSize.w;
  vec3 base = vec3(aPos.xy, aPos.z + foot * ca);
  vec3 up = vec3(vec2(right.y, -right.x) * sa, ca);
  vec3 p = swayed(base + right * (q.x - 0.5) * aSize.x + up * (q.y * aSize.y - foot), aPos.xyz, abs(aFx.w) - 1.0, aSize.y, q.y);
  // Rocked on its foot, or swinging from its top; upright things tip more toward the end that is free.
  float free = aLean.z > 0.5 ? 1.0 - q.y : q.y; p.xy += aLean.xy * free * mix(1.0, free, 0.4);
  // The picture's axes in the world, for its painted facing: right (mirrored when flipped), up, and toward the eye.
  fRight = aFx.w < 0.0 ? -right : right; fUp = up; fFace = vec3(vec2(-right.y, right.x) * ca, sa);
  fId = gl_InstanceID; fPal = int(aPos.w); fSnow = fract(max(aPos.w, 0.0)); vUv = vec2(aFx.w < 0.0 ? 1.0 - q.x : q.x, 1.0 - q.y); fRect = aRect; fTint = aTint; fFx = aFx; fBase = aPos.xyz; fNear = vec3(aSize.x * 0.5 + aSize.y, base.z, aSize.x * 0.5); fNext = aNext; vWorld = p;
  gl_Position = uVP * vec4(p, 1.0);
}`;
export const SPRITE_FS = `#version 300 es
precision highp float;
uniform sampler2D uAtlas, uPal, uShape; uniform mat4 uVP; uniform vec3 uEye, uFog; uniform float uFogDist;
${SURFACE_OUT}
${SPRITE_COLOUR}
in vec2 vUv; flat in int fId, fPal; flat in float fSnow; flat in vec4 fRect; flat in vec4 fTint; flat in vec4 fFx; flat in vec3 fBase; flat in vec3 fNear; in vec3 vWorld;
flat in vec3 fRight, fUp, fFace; flat in vec4 fNext; layout(location = 0) out vec4 o;
${MELT}${SPRITE_GLOW}${SPRITE_FADE}
// Far off, where one screen pixel covers several of the picture's, their light and dark are averaged: fine grain would sparkle as you walk.
float farShade(vec4 c, ivec2 t, float span, vec4 rect){
  vec2 s = vec2(c.g, 1.0); int r = int(span * 0.5 + 0.5);
  for (int i = 0; i < 4; i++) {
    ivec2 q = clamp(t + (i < 2 ? ivec2(i * 2 - 1, 0) : ivec2(0, i * 2 - 5)) * r, ivec2(rect.xy), ivec2(rect.xy + rect.zw) - 1);
    vec4 n = texelFetch(uAtlas, q, 0);
    if (n.a >= 0.5 && n.a < ${254.5 / 255}) s += vec2(n.g, 1.0);
  }
  return mix(c.g, s.x / s.y, smoothstep(1.1, 2.0, span));
}
void main(){
  vec2 cells = fwidth(vUv * fRect.zw);
  float span = max(cells.x, cells.y);
  if (faded(fFx.z)) discard;
  ivec2 t = clamp(ivec2(vUv * fRect.zw), ivec2(0), ivec2(fRect.zw) - 1);
  // One that keeps still melts pixel by pixel: into its next side as you go round it far off, and out as its solid self comes near.
  vec4 rect = fRect;
  if (fNext.z != 0.0 || fNext.w > 0.0) {
    float m = melts(t);
    if (m < fNext.w) discard;
    if (fNext.z > 0.0 ? m < fNext.z : m > 1.0 + fNext.z) rect.xy = fNext.xy;
  }
  t += ivec2(rect.xy);
  vec4 c = texelFetch(uAtlas, t, 0);
  if (c.a < 0.5) discard;
  // Depth sprite: the pixel is set toward the eye to where its surface really stands (Sprite.near), so near legs win
  // over the floor in front and things meet other things part by part. Rows below the foot (a thing seen from above)
  // are kept over the ground they would sink into, never pulled past the thing's own half width.
  vec3 toEye = uEye - vWorld; float len = max(length(toEye), 1e-3);
  vec4 sh = texelFetch(uShape, t, 0);
  float pull = sh.r * fNear.x;
  if (vWorld.z < fNear.y && toEye.z > 1e-3) pull = max(pull, min(fNear.z, (fNear.y - vWorld.z) / toEye.z * len + 0.02));
  pull = min(pull, len * 0.75);
  if (pull > 0.0){ vec4 cp = uVP * vec4(vWorld + toEye * (pull / len), 1.0); gl_FragDepth = clamp(cp.z / cp.w * 0.5 + 0.5, 0.0, 1.0); }
  else gl_FragDepth = gl_FragCoord.z;
  if (span > 1.1 && fPal >= 0 && c.a < ${254.5 / 255}) c.g = farShade(c, t, span, rect);
  // A colour-region pixel: this individual's colour for the region, at the picture's shade there.
  c.rgb = spriteColour(c, fPal);
  // Snow on what faces up of it.
  if (fSnow > 0.0 && sh.g > 0.0) c.rgb = mix(c.rgb, vec3(0.88, 0.91, 0.96), fSnow * smoothstep(0.15, 0.55, sh.b * 255.0 / 127.0 - 1.0));
  // Burning and hit flashes glow on their own; the light pass lights the rest.
  vec3 alb = c.rgb * fTint.rgb;
  vec3 emit = glowOf(alb, fFx);
  // A painted facing: the light pass lights it from where the lights are (Sprite.shape); flat pictures from all sides.
  if (sh.g > 0.0) {
    vec2 e = (sh.gb * 255.0 - 1.0) / 254.0 * 2.0 - 1.0;
    spriteFacing(alb, fId, fRight * e.x + fUp * e.y + fFace * sqrt(max(0.0, 1.0 - dot(e, e))), sh.a);
  } else spriteOut(alb, fId);
  float f = min(0.97, 1.0 - exp(-length(vWorld - uEye) / uFogDist));
  o = vec4(emit * (1.0 - f) + uFog * f, 1.0);
}`;
