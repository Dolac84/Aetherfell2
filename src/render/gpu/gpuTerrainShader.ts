// The terrain clipmap's GLSL: the vertex shader that displaces a fixed grid, and the per-pixel surface fragment shader.
import { CANOPY_SHADER, GPU_CANOPY } from './gpuCanopy';
import { SURFACE_MIX, SURFACE_OUT, SURFACE_SHADER } from './gpuSurfaces';
import { STATE_SHADER } from './gpuStates';
import { WATER_SHADER } from './gpuWater';

/** Vertex shader for an (V-1)×(V-1) grid, V = cells + 1. */
export const terrainVS = (V: number): string => `#version 300 es
uniform mat4 uVP; uniform sampler2D uH; uniform sampler2D uC; uniform vec3 uEye; uniform vec2 uCanopy; uniform vec2 uLift; uniform vec2 uOrigin; uniform float uCell; uniform float uSink;
${WATER_SHADER}
out vec3 vPos; out vec3 vCol; out float vCov; out vec2 vFlow; flat out float vA;
void main(){
  int i = gl_VertexID % ${V}; int j = gl_VertexID / ${V};
  vec3 hc = texelFetch(uH, ivec2(i, j), 0).rgb;
  vec2 xy = uOrigin + vec2(i, j) * uCell;
  // Treetops rise in with distance while the tree pictures fade out, so forests never pop.
  float dd = length(xy - uEye.xy);
  // Building and wall blocks rise exactly where the real structures dissolve (gpuStructures fade).
  float rise = smoothstep(uCanopy.x, uCanopy.y, dd);
  vCov = clamp(hc.g * rise / ${GPU_CANOPY.fullAt.toFixed(2)}, 0.0, 1.0); // far woods (gpuCanopy)
  float h = hc.r + hc.g * rise + hc.b * smoothstep(uLift.x, uLift.y, dd) - uSink;
  vec4 cc = texelFetch(uC, ivec2(i, j), 0); vCol = cc.rgb; vA = cc.a; // alpha (water, fire glow) is per triangle: it must never blend, or water edges glow like fire
  vFlow = waterFlow(uH, uC, ivec2(i, j), uCell); if (cc.a > 0.99) h += waterLift(xy, vFlow, dd); // rivers run downhill; water waves (gpuWater)
  vec3 p = vec3(xy, h);
  vPos = p; gl_Position = uVP * vec4(p, 1.0);
}`;

export const terrainFS = `#version 300 es
precision highp float; precision highp usampler2D;
${SURFACE_SHADER}
${SURFACE_OUT}
${STATE_SHADER}
${CANOPY_SHADER}
${WATER_SHADER}
uniform vec3 uEye; uniform vec3 uFog; uniform float uFogDist;
uniform vec4 uHole; uniform usampler2D uCode; uniform vec2 uOrigin; uniform float uCell; uniform float uTexOn; uniform vec2 uTexFade;
uniform float uRainWet; uniform vec3 uHorizon; uniform float uDay; uniform vec2 uFarFilm;
in vec3 vPos; in vec3 vCol; in float vCov; in vec2 vFlow; flat in float vA; layout(location = 0) out vec4 o;
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// A cell's floor at this texel, drifted for that cell (this tile's surface if the cell is colour only).
vec3 floorAt(ivec2 c, uint own, vec2 uv){ uint k = texelFetch(uCode, clamp(c, ivec2(0), textureSize(uCode, 0) - 1), 0).r;
  return surf(int(k == 255u ? own : k), false, uv, ivec3(ivec2(floor(uOrigin / uCell + 0.5)) + c, 0)); }
void main(){
  surfLodFrom(fwidth(vPos.xy * 16.0)); // before any branch: screen derivatives
  if (vPos.x > uHole.x && vPos.x < uHole.z && vPos.y > uHole.y && vPos.y < uHole.w) discard;
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos))); if (n.z < 0.0) n = -n;
  float d = length(vPos - uEye);
  vec3 base = vCol;
  if (uTexOn > 0.5) {
    // Every two neighbour tiles meet by the one edge rule (edgeLean), same kind too, so each tile's colour drift fades into the next.
    vec2 uv = vPos.xy * 16.0, tuv = vA > 0.99 ? uv - waterDrift(vPos.xy, vFlow) * 16.0 : uv, cf = ((floor(uv) + 0.5) / 16.0 - uOrigin) / uCell, f = fract(cf);
    ivec2 ci = ivec2(floor(cf)); uint code = texelFetch(uCode, ci, 0).r;
    if (code != 255u) {
      vec3 t = floorAt(ci, code, tuv);
      vec2 w = edgeLean(f, vec2(uCell * 16.0), ${SURFACE_MIX.blend.toFixed(1)});
      if (w.x + w.y > 0.0) {
        ivec2 s = ivec2(f.x < 0.5 ? -1 : 1, f.y < 0.5 ? -1 : 1);
        t = mix(mix(t, floorAt(ci + ivec2(s.x, 0), code, tuv), w.x), mix(floorAt(ci + ivec2(0, s.y), code, tuv), floorAt(ci + s, code, tuv), w.x), w.y);
      }
      base = mix(t, base, smoothstep(uTexFade.x, uTexFade.y, d));
    }
  }
  // How much a film shines on this ground: its own surface's, fading to far land's (no surface known there) with the detail.
  surfGloss = mix(surfGloss < 0.0 ? uFarFilm.x : surfGloss, uFarFilm.x, uTexOn > 0.5 ? smoothstep(uTexFade.x, uTexFade.y, d) : 1.0);
  // Soft patches across the land (the near ground never looks flat).
  base = surfPatches(base, vPos.xy, d);
  if (vCov > 0.0) base = canopyShade(base, vCol, vCov);
  // Lit later, per pixel, by the one light pass (gpuLight.ts): here only what it is, what glows, and the fog.
  vec3 glow = vec3(0.0);
  if (vA > 0.99) { surfShine = max(surfShine, uFarFilm.y); n = waterNormal(vPos.xy, vFlow, d, uRainWet); } // far water mirrors like near water; waves, ripples, rain rings
  else if (uTexOn < 0.5) base = rainStates(base, vPos.xy * 16.0, uRainWet); // far land gets wet in the rain too
  if (uTexOn > 0.5 && vA <= 0.99) base = blendStates(base, ivec2(floor((vPos.xy - uOrigin) / uCell)), vPos.xy * 16.0, uRainWet, 0.7 + 0.3 * sin(uTime * 20.0 + vPos.x * 3.0), glow);
  vec3 emit = base * glow;
  if (vA > 0.99) {
    float glint = d < 900.0 && h2(floor(vPos.xy * 0.5 + vec2(floor(uTime * 2.0), 0.0))) > 0.992 ? (1.4 * uDay + 0.3) * 0.31 : 0.0;
    base = base * 0.75 + uHorizon * 0.25 + glint; // a quarter sky, lit like the ground
  } else if (vA > 0.0) emit += vec3(0.9, 0.38, 0.09) * vA * 2.0 * (0.75 + 0.25 * sin(uTime * 9.0 + vPos.x * 0.7 + vPos.y * 0.3));
  surfaceOut(base, n, 1.0, surfShine);
  float f = min(0.97, 1.0 - exp(-d / uFogDist));
  o = vec4(emit * (1.0 - f) + uFog * f, 1.0);
}`;

export { GPU_STRUCT } from './gpuStructures';
