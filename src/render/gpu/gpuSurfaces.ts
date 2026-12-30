/** One shared texture atlas of every tile code's floor and wall surface (and the surfaces matter states cover things with), painted from material data (procedural textures from render/materials). */
import type { TileInfo } from '../../types';
import { TILES } from '../../content/tiles';
import { SURFACE_DRIFT, SURFACE_SOAK, SURFACES } from '../../content/surfaces';
import { surfaceTexture, TEX } from '../materials';
import { makeTexture } from './glUtil';
import { tileMoss } from './gpuMoss';
import { STATE_SURFACES } from '../stateLooks';
import { YEAR_SHADER } from './gpuYear';
import { cutTexel } from './gpuSheetCut';
import { turnRow } from '../../content/yearClock';

/**
 * How surfaces mix: `blend` texels to either side of a ground tile edge,
 * `lods` halvings of detail with distance,
 * soft `patchSize` m patches of `patchShade` brightness and `patchWarm` warmth, gone by `patchFade` m.
 */
export const SURFACE_MIX = { blend: 5, lods: 4, patchSize: 6, patchShade: 0.12, patchWarm: 0.06, patchFade: [60, 260] } as const;

/** Atlas slot of the first surface matter states cover things with (render/stateLooks.ts STATE_SURFACES), after every tile's two. */
export const STATE_SURFACE_BASE = 512;

/** Atlas rows of surface pictures; below them one texel per slot (16 * TEX per row) holds that surface's drift. */
const SLOT_ROWS = (32 + Math.ceil(STATE_SURFACES.length / 16)) * TEX;
const DRIFT_W = 16 * TEX;
const SLOTS = STATE_SURFACE_BASE + STATE_SURFACES.length;
/** Rows of drift texels; a second set of as many rows below holds each surface's gloss (1 - soak) in red, its grass `wave` in green, its tile's moss in blue, and in alpha how it turns with the year (16 x row) and how much snow it holds (0..15); a third set, from SHEET_ROW, how its sheet is cut (gpuSheetCut.ts). */
const DRIFT_ROWS = Math.ceil(SLOTS / DRIFT_W);
export const SHEET_ROW = SLOT_ROWS + 2 * DRIFT_ROWS;

/** How shiny the shiniest liquid tile's surface is (far water, which knows no tile of its own). */
export const LIQUID_SHINE = Math.min(1, Math.max(0, ...Object.values(TILES).filter((t) => t.liquid).map((t) => SURFACES[t.floor]?.shine ?? 0)));

/** How much of a film's shine (wet, oil, frost) shows on a surface: what does not soak in. */
export function surfaceGloss(id: string): number {
  return 1 - Math.min(1, Math.max(0, SURFACES[id]?.soak ?? SURFACE_SOAK));
}

/** A surface's drift packed in one texel: hue (degrees * 4), sat, light (shares * 255); alpha = may spin per cell (128) + shine (0..127). */
function driftTexel(id: string): number[] {
  const d = { ...SURFACE_DRIFT, ...SURFACES[id]?.drift };
  return [Math.min(255, d.hue * 4), Math.min(255, d.sat * 255), Math.min(255, d.light * 255), (SURFACES[id]?.spin ? 128 : 0) + Math.min(1, SURFACES[id]?.shine ?? 0) * 127].map(Math.round);
}

export function makeSurfaceAtlas(gl: WebGL2RenderingContext): WebGLTexture {
  // Height padded to whole slots: an odd height makes some GPUs (Windows) resample each halving, so slots bleed into the
  // rows above and below them at a distance and the ground shows a line along every tile edge.
  const atlas = makeTexture(gl, gl.RGBA8, DRIFT_W, SLOT_ROWS + Math.ceil((3 * DRIFT_ROWS) / TEX) * TEX, gl.RGBA, gl.UNSIGNED_BYTE);
  const drift = new Uint8Array(3 * DRIFT_ROWS * DRIFT_W * 4);
  const gloss = (id: string, i: number): void => {
    const at = (DRIFT_ROWS * DRIFT_W + i) * 4;
    drift[at] = Math.round(surfaceGloss(id) * 255);
    drift[at + 1] = Math.round(Math.min(1, Math.max(0, SURFACES[id]?.wave ?? 0)) * 255);
    drift[at + 3] = turnRow(SURFACES[id]?.turn) * 16 + Math.round((SURFACES[id]?.holds ?? 1) * 15);
  };
  const fallback = surfaceTexture('grass');
  for (let code = 0; code < 256; code++) {
    const info: TileInfo | undefined = TILES[code];
    for (let wall = 0; wall < 2; wall++) {
      const id = info ? (wall ? info.wall : info.floor) : 'grass';
      const tex = info ? surfaceTexture(id) : fallback;
      const i = code * 2 + wall;
      drift.set(driftTexel(id), i * 4);
      gloss(id, i);
      drift.set(cutTexel(id), (2 * DRIFT_ROWS * DRIFT_W + i) * 4);
      drift[(DRIFT_ROWS * DRIFT_W + i) * 4 + 2] = Math.round(tileMoss(code) * 255);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, (i % 16) * TEX, Math.floor(i / 16) * TEX, TEX, TEX, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(tex.px.buffer, tex.px.byteOffset, tex.px.byteLength));
    }
  }
  STATE_SURFACES.forEach((id, k) => {
    const tex = surfaceTexture(id);
    const i = STATE_SURFACE_BASE + k;
    drift.set(driftTexel(id), i * 4);
    gloss(id, i);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (i % 16) * TEX, Math.floor(i / 16) * TEX, TEX, TEX, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(tex.px.buffer, tex.px.byteOffset, tex.px.byteLength));
  });
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, SLOT_ROWS, DRIFT_W, drift.length / 4 / DRIFT_W, gl.RGBA, gl.UNSIGNED_BYTE, drift);
  // Detail levels: slots are TEX-aligned, so each halving stays inside its own slot down to one texel.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, SURFACE_MIX.lods);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
  gl.generateMipmap(gl.TEXTURE_2D);
  return atlas;
}

/** GLSL: what `spriteFacing` (below) writes, for a pass that works it out per vertex. */
export const FACING_BYTES = `
void facingBytes(vec3 albedo, int id, vec3 n, float open, out vec4 alb, out vec4 nrm){
  n /= abs(n.x) + abs(n.y) + abs(n.z) + 1e-6; vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  alb = vec4(clamp(albedo, 0.0, 1.0), 0.3 + 0.4 * open);
  nrm = vec4(float((id + 1) & 255) / 255.0, float((id + 1) >> 8) / 255.0, (e * 0.5 + 0.5) * (254.0 / 255.0) + 1.0 / 255.0);
}`;

/**
 * GLSL for solid passes. They do no lighting: each writes what its pixel is (`surfaceOut(albedo, normal, kind)`, kind 1 =
 * surface, down to 0.76 where its own bumps keep the sun off (gpuReliefShader); sprites use `spriteOut(albedo, instance)`, lit from all sides and known by number to their own shadow, or
 * `spriteFacing(albedo, instance, n, open)` with the painted facing and openness, which the light pass lights by and
 * `spriteNormal` reads back) and puts only what glows plus the fog in the colour. The one light pass (`gpuLight.ts`) lights every pixel.
 * An `instance` of `SOLID` more is a solid set of pixels (gpuBodyPoints.ts): what shuts its pixels in is painted on them, so none looks for it.
 * A sprite's normal bytes (b, a) are 0 when it has none; with one they are its facing folded onto a square (1..255).
 */
export const SURFACE_OUT = `${FACING_BYTES}
layout(location = 1) out vec4 oAlb; layout(location = 2) out vec4 oNrm;
void surfaceOut(vec3 albedo, vec3 n, float kind, float shine){ oAlb = vec4(clamp(albedo, 0.0, 1.0), kind); oNrm = vec4(n * 0.5 + 0.5, shine); }
void spriteOut(vec3 albedo, int id){ oAlb = vec4(clamp(albedo, 0.0, 1.0), 0.5); oNrm = vec4(float((id + 1) & 255) / 255.0, float((id + 1) >> 8) / 255.0, 0.0, 0.0); }
void spriteFacing(vec3 albedo, int id, vec3 n, float open){ facingBytes(albedo, id, n, open, oAlb, oNrm); }`;

/** Added to a sprite's number in `spriteFacing`: see there. */
export const SOLID = 32768;

/** GLSL: a sprite pixel's facing from its normal bytes (`spriteFacing`), and whether it has one (`has`). */
export const SPRITE_NORMAL = `
vec3 spriteNormal(vec4 nr, out bool has){
  has = nr.b > 0.5 / 255.0; vec2 e = (nr.ba * 255.0 - 1.0) / 254.0 * 2.0 - 1.0;
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); float t = max(-n.z, 0.0); n.xy += vec2(n.x >= 0.0 ? -t : t, n.y >= 0.0 ? -t : t);
  return normalize(n);
}`;

/** Atlas slot of a tile code's surface: code*2 (floor) or code*2+1 (wall); 16 per row, TEX pixels each. */
export const SURFACE_SHADER = `${YEAR_SHADER}
uniform sampler2D uSurf;
// The land's own warmth at this pixel (a pass sets it first): when what grows there turns.
float surfLand = 0.5;
// Detail level for the surfaces this pixel draws: 0 = full 16x16, each level up halves (mips of the atlas), so far
// surfaces show their average instead of shimmering. A pass sets it once per pixel from its texel footprint. Near each
// switch the next level fades in over a band (surfLodT), so levels never meet in a hard line.
int surfLod = 0; float surfLodT = 0.0;
// How shiny what this pixel shows is (the most of any surface or state blended into it); written beside its normal.
float surfShine = 0.0;
// How much of a film's shine (wet, oil, frost) shows on this pixel's own surface (SurfaceDef.soak): set by its first
// surf() (neighbour blends after it keep it), or by the pass itself where it has no surface (far land); -1 = not known.
float surfGloss = -1.0;
float surfGlossOf(int mat, bool wall){ int idx = mat * 2 + (wall ? 1 : 0); return texelFetch(uSurf, ivec2(idx % ${DRIFT_W}, ${SLOT_ROWS} + ${DRIFT_ROWS} + idx / ${DRIFT_W}), 0).r; }
// Its gloss, wave, moss and (in one byte) turn with the year and hold on snow.
vec4 surfMore(int idx){ return texelFetch(uSurf, ivec2(idx % ${DRIFT_W}, ${SLOT_ROWS} + ${DRIFT_ROWS} + idx / ${DRIFT_W}), 0); }
float surfShineOf(int idx){ return mod(floor(texelFetch(uSurf, ivec2(idx % ${DRIFT_W}, ${SLOT_ROWS} + idx / ${DRIFT_W}), 0).a * 255.0 + 0.5), 128.0) / 127.0; }
int surfTurnOf(int idx){ return int(texelFetch(uSurf, ivec2(idx % ${DRIFT_W}, ${SLOT_ROWS} + ${DRIFT_ROWS} + idx / ${DRIFT_W}), 0).a * 255.0 + 0.5) >> 4; }
float surfMossOf(int mat){ int idx = mat * 2; return texelFetch(uSurf, ivec2(idx % ${DRIFT_W}, ${SLOT_ROWS} + ${DRIFT_ROWS} + idx / ${DRIFT_W}), 0).b; }
float surfWaveOf(int mat){ int idx = mat * 2; return texelFetch(uSurf, ivec2(idx % ${DRIFT_W}, ${SLOT_ROWS} + ${DRIFT_ROWS} + idx / ${DRIFT_W}), 0).g; }
// Share of the season's snow this surface holds.
float surfHolds(int mat, bool wall){ int idx = mat * 2 + (wall ? 1 : 0); return mod(floor(texelFetch(uSurf, ivec2(idx % ${DRIFT_W}, ${SLOT_ROWS} + ${DRIFT_ROWS} + idx / ${DRIFT_W}), 0).a * 255.0 + 0.5), 16.0) / 15.0; }
void surfLodFrom(vec2 texelsPerPixel){
  float y = log2(max(max(texelsPerPixel.x, texelsPerPixel.y), 1.0)) + 0.2;
  surfLod = min(int(floor(y)), ${SURFACE_MIX.lods}); surfLodT = surfLod < ${SURFACE_MIX.lods} ? smoothstep(0.6, 1.0, fract(y)) : 0.0;
}
uvec3 surfPcg(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
/** Three steady randoms 0..1 for an integer spot (no sin, so far from the origin they never band). */
vec3 surfRand(ivec3 k){ return vec3(surfPcg(uvec3(k)) >> 8u) / 16777216.0; }
/** Where texel p of a surface that may spin lands at the spot 'key': turned and mirrored by its cell. */
ivec2 surfSpin(ivec2 p, ivec3 key){ uint b = surfPcg(uvec3(key + 7)).x; if ((b & 4u) != 0u) p.x = ${TEX - 1} - p.x; for (uint q = 0u; q < (b & 3u); q++) p = ivec2(${TEX - 1} - p.y, p.x); return p; }
vec4 surfAt(int idx, ivec2 p, int lod){ int n = ${TEX} >> lod; return texelFetch(uSurf, ivec2(idx % 16, idx / 16) * n + ((p >> lod) & (n - 1)), lod); }
vec4 surfMip(int idx, ivec2 p){ vec4 a = surfAt(idx, p, surfLod); return surfLodT > 0.0 ? mix(a, surfAt(idx, p, surfLod + 1), surfLodT) : a; }
vec3 surfIdx(int idx, vec2 uv){ return surfMip(idx, ivec2(floor(uv))).rgb; }
// A crust's picture (snow, ice) broken up so it never repeats: every patch shows another part of it.
vec3 surfLoose(int idx, vec2 uv){ ivec2 t = ivec2(floor(uv)); vec3 r = surfRand(ivec3((t + ivec2(surfRand(ivec3(t >> 1, 8)).xy * 7.0)) >> 4, 9)); return surfMip(idx, t + ivec2(r.xy * ${TEX}.0)).rgb; }
// How a floor drawn from the ground's map shines (surf() does this for the rest).
void surfKind(int mat){ surfGloss = surfGlossOf(mat, false); surfShine = surfShineOf(mat * 2); }
int surfTurn(int mat){ return surfTurnOf(mat * 2); }
// A placed surface at texel uv of the spot 'key' (a cell). A surface that may spin is turned and mirrored per cell; every
// component (region in alpha) drifts in hue, richness and lightness on its own, by up to the surface's drift, so like
// cells differ but read as one kind.
vec3 surf(int mat, bool wall, vec2 uv, ivec3 key){
  int idx = mat * 2 + (wall ? 1 : 0);
  vec4 d = texelFetch(uSurf, ivec2(idx % ${DRIFT_W}, ${SLOT_ROWS} + idx / ${DRIFT_W}), 0) * vec4(255.0 / 4.0, 1.0, 1.0, 1.0);
  ivec2 p = ivec2(floor(uv)) & ${TEX - 1};
  if (surfGloss < 0.0) surfGloss = surfGlossOf(mat, wall);
  float sa = floor(d.a * 255.0 + 0.5); surfShine = max(surfShine, mod(sa, 128.0) / 127.0);
  if (sa >= 128.0) p = surfSpin(p, key);
  vec4 t = surfMip(idx, p); float region = surfLod > 0 ? 0.0 : floor(surfAt(idx, p, 0).a * 255.0 + 0.5);
  vec3 r = surfRand(ivec3(key.xy, key.z * 64 + int(region))) - 0.5;
  if (region > 0.0 && surfLodT > 0.0) r = mix(r, surfRand(ivec3(key.xy, key.z * 64)) - 0.5, surfLodT); // regions merge as detail fades
  float a = radians(r.x * 2.0 * d.x); vec3 k = vec3(0.57735), c = t.rgb * cos(a) + cross(k, t.rgb) * sin(a) + k * dot(k, t.rgb) * (1.0 - cos(a));
  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.0 + r.y * 2.0 * d.y);
  int turn = surfTurnOf(idx);
  if (turn > 0) c *= yrTurn(turn, surfLand).rgb;
  return c * (1.0 + r.z * 2.0 * d.z);
}
// The one edge rule (ground tiles and 3D cells): at fraction f of a cell that is 'texels' texels across on each axis, how much this
// texel leans to its x and y neighbour. Half and half on the edge, 'width' texels to either side (SURFACE_MIX), centres stay pure.
vec2 edgeLean(vec2 f, vec2 texels, float width){ return max(vec2(0.0), 0.5 - 0.5 * min(f, 1.0 - f) * texels / width); }
float surfNoise(vec2 p, int salt){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(surfRand(ivec3(i, salt)).x, surfRand(ivec3(i + ivec2(1, 0), salt)).x, f.x), mix(surfRand(ivec3(i + ivec2(0, 1), salt)).x, surfRand(ivec3(i + 1, salt)).x, f.x), f.y); }`;
