// The GPU terrain's shaders: a fixed grid displaced by height textures, each cell's picture, water, states and fog.
import { BARED, FROST, STATE_SHADER } from './gpuStates';
import { CANOPY_SHADER, GPU_CANOPY } from './gpuCanopy';
import { GPU_WATER, WATER_SHADER } from './gpuWater';
import { GPU_SWELL } from './gpuSwell';
import { GRASS_DEEP, GRASS_SHADE } from './gpuBladeShade';
import { GPU_SURF } from './gpuSurf';
import { TERRAIN_PICTURE } from './gpuTerrainPicture';
import { TRACKS_SHADER } from './gpuTracks';
import { GROUND_PATCHES } from './gpuGroundShader';
import { GPU_RELIEF, RELIEF_SHADER } from './gpuReliefShader';
import { SURFACE_MIX, SURFACE_OUT, SURFACE_SHADER } from './gpuSurfaces';
import { MOSS_SHADER } from './gpuMoss';
import { HEARTS_DRAWN } from '../heartView';
import { YEAR_SHADER } from './gpuYear';
import { turnRow } from '../../content/yearClock';
import { TURNS, TURN_IDS, YEAR } from '../../content/year';

/** Kinds of growth that lose their leaves, a bit per row of the year's picture. */
const SHEDS = TURN_IDS.reduce((n, id) => n | (TURNS[id]?.some((k) => k.keep === 0) ? 1 << turnRow(id) : 0), 0);
/** Share of the ground's texels fallen leaves cover where they lie thickest. */
const LITTER = 0.6;

/** Vertex and fragment shaders for a grid of `v` x `v` vertices. */
export const terrainShaders = (v: number): { vs: string; fs: string } => ({ vs: VS(v), fs: FS });

const VS = (V: number): string => `#version 300 es
precision highp usampler2D;
uniform usampler2D uCode; uniform float uTexOn;
uniform mat4 uVP; uniform sampler2D uH; uniform sampler2D uC; uniform vec3 uEye; uniform vec2 uCanopy; uniform vec2 uLift; uniform vec2 uOrigin; uniform float uCell; uniform float uSink;
${YEAR_SHADER}
${WATER_SHADER}
${GRASS_DEEP}
out float vGrass; out float vLand; out float vWood; out vec3 vPos; out vec3 vRel; out vec3 vCol; out float vCov; out vec2 vFlow; out float vRush; out float vHold; out float vSwell; out vec4 vShore; flat out ivec2 vCell;
void main(){
  int i = gl_VertexID % ${V}; int j = gl_VertexID / ${V};
  vec4 hc = texelFetch(uH, ivec2(i, j), 0);
  vec2 xy = uOrigin + vec2(i, j) * uCell;
  // Treetops rise in with distance while the tree pictures fade out, so forests never pop.
  float dd = length(xy - uEye.xy);
  // Building and wall blocks rise exactly where the real structures dissolve (gpuStructures fade).
  float rise = smoothstep(uCanopy.x, uCanopy.y, dd);
  vCov = clamp(hc.g * rise / ${GPU_CANOPY.fullAt.toFixed(2)}, 0.0, 1.0); // far woods (gpuCanopy)
  float h = hc.r + hc.g * rise + (abs(hc.b) < 64.0 ? hc.b : 0.0) * smoothstep(uLift.x, uLift.y, dd) - uSink;
  vec4 cc = texelFetch(uC, ivec2(i, j), 0); 
  // The far picture turns with the year: the ground as its biome's, the woods as their trees'.
  int turn = int(floor(hc.a)); vLand = fract(hc.a); vec4 tt = yrTurn(turn >> 4, vLand);
  vWood = min(hc.g / ${GPU_CANOPY.fullAt.toFixed(2)}, 1.0) * float((${SHEDS} >> (turn >> 4)) & 1);
  vCol = mix(min(cc.rgb * yrTurn(turn & 15, vLand).rgb, vec3(1.0)), yrCrown(cc.rgb, tt), min(hc.g / ${GPU_CANOPY.fullAt.toFixed(2)}, 1.0)); // alpha (water, fire glow) is the triangle's own cell's (FS)
  // Both triangles of cell (i, j) end on its corner (i, j + 1), the provoking vertex whose flat values they take, so
  // every pixel knows its triangle's cell exactly, even on a steep bank face standing over a cell edge.
  vCell = ivec2(i, max(j - 1, 0));
  vec3 fl = waterFlow(uH, uC, ivec2(i, j), uCell); vHold = 1.0;
  float froze = 0.0;
  float felt = vLand + uYear.y;
  if (cc.a > 0.99 && felt < ${(YEAR.ice.from + YEAR.ice.ragged).toFixed(3)}) { vHold = yrHold(waterBank(uC, ivec2(i, j), uCell, ${YEAR.ice.reach.toFixed(1)}), length(fl.xy)); froze = smoothstep(0.0, 0.1, yrIce(xy, vLand, vHold)); }
  else if (felt < ${(YEAR.ice.from + YEAR.ice.ragged).toFixed(3)}) vHold = yrHold(0.0, 0.0);
  float melt = yrFlood(); vFlow = fl.xy * melt; vRush = min(1.0, fl.z * melt);
  // Only a corner with water on all four cells heaves with waves and ripples: one on the shore stays put with its bank.
  ivec2 w0 = max(ivec2(i, j) - 1, ivec2(0));
  bool inner = cc.a > 0.99 && texelFetch(uC, ivec2(w0.x, j), 0).a > 0.99 && texelFetch(uC, ivec2(i, w0.y), 0).a > 0.99 && texelFetch(uC, w0, 0).a > 0.99;
  // The open sea (level 0) heaves with the swell the boats ride, dying away toward its shores.
  vSwell = inner && abs(hc.r) < 0.02 ? smoothstep(0.0, SEA_SHORE, waterBank(uC, ivec2(i, j), uCell, SEA_SHORE)) * (1.0 - froze) : 0.0;
  if (vSwell > 0.0 && dd < ${GPU_SWELL.far[1].toFixed(1)}) h += swellLift(xy) * vSwell * swellFar(dd);
  // Surf by an open shore (gpuSurf): how far off it, how open, and which way is out to sea.
  vShore = vec4(0.0);
  if (uBreakers.y > 0.0 && abs(hc.b) >= 64.0) {
    vShore.xy = shoreOf(hc.b);
    if (vShore.y > 0.0) {
      if (cc.a <= 0.99 && felt < ${(YEAR.ice.from + YEAR.ice.ragged).toFixed(3)}) froze = smoothstep(0.0, 0.1, yrIce(xy, vLand, vHold));
      vShore.y *= 1.0 - froze;
      ivec2 a0 = max(ivec2(i, j) - 1, ivec2(0)), a1 = min(ivec2(i, j) + 1, ivec2(${V - 1}));
      vec2 g = vec2(shoreOf(texelFetch(uH, ivec2(a1.x, j), 0).b).x - shoreOf(texelFetch(uH, ivec2(a0.x, j), 0).b).x, shoreOf(texelFetch(uH, ivec2(i, a1.y), 0).b).x - shoreOf(texelFetch(uH, ivec2(i, a0.y), 0).b).x);
      vShore.zw = g / max(0.01, length(g));
      if (inner) h += surfWave(xy, vShore.x) * vShore.y * (1.0 - smoothstep(${GPU_SURF.geom[0].toFixed(1)}, ${GPU_SURF.geom[1].toFixed(1)}, dd));
    }
  }
  if (inner) h += waterLift(xy, vFlow, dd) * (1.0 - froze); // rivers run downhill, steep water rushes; waves (gpuWater)
  vGrass = uTexOn > 0.5 ? grassDeep(ivec2(i, j)) : 0.0;
  vec3 p = vec3(xy, h);
  vPos = p; vRel = p - uEye; gl_Position = uVP * vec4(p, 1.0);
}`;
const FS = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
${SURFACE_SHADER}
${STATE_SHADER}
${SURFACE_OUT}
${MOSS_SHADER}
${CANOPY_SHADER}
${WATER_SHADER}
${TRACKS_SHADER}
${GRASS_SHADE}
uniform vec3 uEye; uniform vec3 uFog; uniform float uFogDist;
uniform vec4 uHole; uniform usampler2D uCode; uniform vec2 uOrigin; uniform float uCell; uniform float uTexOn; uniform vec2 uTexFade;
uniform vec3 uHearts[${HEARTS_DRAWN}]; uniform vec3 uHeartCol[${HEARTS_DRAWN}];
uniform float uRainWet; uniform vec3 uHorizon; uniform float uDay; uniform vec2 uFarFilm;
uniform sampler2D uC;
in float vGrass; in float vLand; in float vWood; in vec3 vPos; in vec3 vRel; in vec3 vCol; in float vCov; in vec2 vFlow; in float vRush; in float vHold; in float vSwell; in vec4 vShore; flat in ivec2 vCell; layout(location = 0) out vec4 o;
float vA; // this pixel's cell: water (1) or glow, set first in main (terrainPicture reads it)
${GROUND_PATCHES}
${RELIEF_SHADER}
${TERRAIN_PICTURE}
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  vec2 tpp = fwidth(vPos.xy * 16.0); surfLodFrom(tpp); // before any branch: screen derivatives
  float px = length(fwidth(vPos.xy)); // metres per pixel here: water detail finer than a few pixels fades out
  if (vPos.x > uHole.x && vPos.x < uHole.z && vPos.y > uHole.y && vPos.y < uHole.w) discard;
  vec3 n = normalize(cross(dFdx(vRel), dFdy(vRel))); if (n.z < 0.0) n = -n;
  // Water or glow is the triangle's own cell's (never blended, or water edges glow like fire). Read from the pixel's
  // position it was ambiguous on steep faces over a cell edge: water climbed banks and walls and edges drew dark lines.
  vA = texelFetch(uC, vCell, 0).a;
  float d = length(vRel);
  surfLand = vLand;
  // The season's snow: less on steep faces, and what a trodden or paved surface holds of it.
  float lie = vA > 0.99 ? 0.0 : yrLie(vPos.xy, vLand) * smoothstep(0.45, 0.75, n.z);
  // The spot really seen, down in the ground's bumps or up on a stone (gpuReliefShader): from here on the land is drawn there.
  vec3 lay = n; n = reliefLook(n, d, max(tpp.x, tpp.y), lie);
  float near = 1.0 - smoothstep(${GPU_RELIEF.near.toFixed(1)}, ${GPU_RELIEF.far.toFixed(1)}, d);
  vec3 base = vCol;
  if (uTexOn > 0.5) base = terrainPicture(base, d);
  // Past the pictures the land keeps its lights and darks for as long as they are bigger than a pixel, so no line shows where they end.
  float broad = vA > 0.01 ? 0.0 : smoothstep(uTexFade.x, uTexFade.y, d) * (1.0 - smoothstep(0.6, 2.2, px));
  if (broad > 0.0) base *= 1.0 + broad * 0.4 * (0.6 * shNoise(gPos * 0.42, 34) + 0.4 * shNoise(gPos * 1.1, 35) - 0.5);
  // How much a film shines on this ground: its own surface's, fading to far land's (no surface known there) with the detail.
  surfGloss = mix(surfGloss < 0.0 ? uFarFilm.x : surfGloss, uFarFilm.x, uTexOn > 0.5 ? smoothstep(uTexFade.x, uTexFade.y, d) : 1.0);
  if (uTexOn > 0.5 && vA <= 0.99) base = reliefColour(base); // dark hollows
  // Soft patches across the land (the near ground never looks flat).
  base = landPatches(base, vPos.xy, d);
  // Fallen leaves under the woods that shed them: loose texels near, their mean far off; thinned where feet have pressed them.
  if (vWood > 0.02 && vA < 0.01) {
    vec4 lt = yrTurn(${turnRow('litter')}, vLand); float am = lt.a * smoothstep(0.02, 0.6, vWood) * ${LITTER};
    if (am > 0.0) {
      vec2 tx = floor(gPos * 16.0); float r = h2(tx * 0.37 + 3.1), k = smoothstep(uTexFade.x * 0.6, uTexFade.y, d);
      float on = r < am * (0.45 + 1.1 * shNoise(vPos.xy * 0.7, 23)) ? 1.0 : 0.0;
      base = mix(base, lt.rgb * mix(0.65 + 0.7 * h2(tx * 0.71), 1.0, k), mix(on, am, k));
    }
  }
  if (lie > 0.0 && uTexOn > 0.5) { uint hk = texelFetch(uCode, gCell, 0).r; if (hk != 255u) lie *= mix(surfHolds(int(hk), false), 1.0, smoothstep(uTexFade.x, uTexFade.y, d)); }
  lie = clamp(lie - (1.0 - lie * lie) * gUp * 14.0 * step(0.001, lie), 0.0, 1.0); // thin snow fills the hollows and leaves stones bare
  // A wave run up the beach: no snow lies where it reaches.
  vec3 wash = vShore.y > 0.01 && vA <= 0.99 && uTexOn > 0.5 ? surfWash(vPos.xy, vPos.z, length(lay.xy) / max(0.1, lay.z), vShore.y, px) : vec3(0.0);
  lie *= 1.0 - wash.z;
  if (vCov > 0.0) base = canopyShade(base, vCol, vCov), lie *= 1.0 - 0.45 * vCov;
  // Lit later, per pixel, by the one light pass (gpuLight.ts): here only what it is, what glows, and the fog.
  vec3 glow = vec3(0.0);
  float foam = 0.0, frozen = 0.0;
  if (vA > 0.99 && keptOut(vPos)) discard; // dry inside a boat
  if (vA > 0.99) { // far water mirrors like near water; waves, ripples, rain rings; rushing water churns white and dull
    foam = max(waterFoam(vPos.xy, vFlow, vRush, px), splashFoam(vPos.xy, px));
    if (vSwell > 0.0) foam = max(foam, whitecaps(vPos.xy, px) * vSwell);
    float rise = 0.0;
    if (vShore.y > 0.0) {
      foam = max(foam, surfFoam(vPos.xy, vShore.x, vShore.y, px));
      rise = surfSlope(vPos.xy, vShore.x, px) * vShore.y;
    }
    base *= waterTint(vPos.xy, vFlow, px);
    base = mix(base, vec3(0.2, 0.46, 0.44), 0.55 * smoothstep(0.08, 0.7, -rise)); // light through the wave's face
    base = lapTint(base, vPos.xy, uEye.xy);
    if (uTexOn > 0.5) base = waterStains(base, (vPos.xy + waterSway(vPos.xy) * 6.0 - uOrigin) / uCell); // blood clouding the water
    surfShine = max(surfShine, uFarFilm.y) * (1.0 - foam * 0.85);
    n = normalize(mix(waterNormal(vPos.xy, vFlow, d, uRainWet, px, vSwell), vec3(0.0, 0.0, 1.0), foam * 0.6));
    if (rise != 0.0) n = normalize(n - vec3(vShore.zw * rise * n.z, 0.0));
    // The season's ice: thin is dark and clear with the water moving under it, thick is pale; where weight has strained it, white cracks run.
    vec2 tx = (floor(vPos.xy * 16.0) + 0.5) / 16.0;
    float full = yrIce(tx, vLand, vHold), worn = uTexOn > 0.5 ? texelFetch(uState, ivec3(vCell, ${BARED >> 2}), 0)[${BARED & 3}] : 0.0;
    frozen = smoothstep(0.0, 0.04, full - worn);
    if (frozen > 0.0) {
      float k = full - worn;
      vec3 sheet = base; float was = surfShine; surfShine = 0.0; vec3 none = vec3(0.0);
      sheet = stBlend(sheet, ${FROST}, 1.0, vPos.xy * 16.0, 0.0, 0.0, none);
      base = mix(base, sheet, frozen * mix(0.4, 1.0, smoothstep(0.1, 0.8, k)));
      surfShine = mix(was, surfShine, frozen);
      float vein = min(abs(yrNoise(tx * 1.7, 71) - 0.5), abs(yrNoise(tx * 3.9, 72) - 0.5) * 1.6);
      base = mix(base, vec3(0.86, 0.93, 0.98), frozen * 0.8 * (1.0 - smoothstep(0.0, 0.02 + 0.09 * worn, vein)) * smoothstep(0.0, 0.15, worn));
      n = normalize(mix(n, vec3(0.0, 0.0, 1.0), frozen)); foam *= 1.0 - frozen;
    }
  }
  else if (uTexOn < 0.5) base = rainStates(base, vPos.xy * 16.0, uRainWet, lie); // far land gets wet in the rain too
  // Near a cell edge a texel takes the neighbour's states (fire, soot, wet) by the picture's edge rule, dithered, so a
  // burning or wet tile has a ragged rim instead of a hard square.
  ivec2 sc = gCell;
  {
    vec2 tu = floor(gPos * 16.0), f = clamp(((tu + 0.5) / 16.0 - uOrigin) / uCell - vec2(gCell), 0.0, 1.0);
    vec2 w = edgeLean(f, vec2(uCell * 16.0), ${SURFACE_MIX.blend.toFixed(1)});
    if (stHash(tu) < w.x) sc.x += f.x < 0.5 ? -1 : 1;
    if (stHash(tu + 31.7) < w.y) sc.y += f.y < 0.5 ? -1 : 1;
    sc = clamp(sc, ivec2(0), textureSize(uC, 0) - 1);
  }
  vec3 moss = vec3(0.0);
  if (uTexOn > 0.5 && vA <= 0.99) {
    float trod = 1.0;
    // Footprints in snow, sand and mud: the foot has pressed the bumps flat, but not a stone or a root.
    if (gStand <= 0.0) { n = normalize(mix(n, lay, min(1.0, 1.4 * trackAt(gPos).x))); n = trackDent(gPos, n, trod); }
    // Standing water fills the hollows first: what it covers is level, what stands out of it stays dry.
    float pool = stateRipple(gCell, uRainWet), brim = mix(-0.03, 0.025, pool), under = smoothstep(0.35, 0.8, pool) * smoothstep(brim + 0.004, brim - 0.004, gUp);
    n = normalize(mix(n, lay, under));
    uint mc = texelFetch(uCode, gCell, 0).r;
    if (mc != 255u) { moss = mossOn(int(mc), false, vPos, d, base); if (moss != vec3(0.0)) moss *= mossAlive(sc); } // glowing moss underground
    float dry = surfShine; base = blendStates(base, sc, gPos * 16.0, uRainWet, lie, 0.7 + 0.3 * sin(uTime * 20.0 + vPos.x * 3.0), glow);
    base *= mix(trod, 1.0, under); // over what the weather laid on it too: prints show in fallen snow
    if (gStand > 0.0 && pool > 0.35) surfShine = mix(surfShine, dry, 0.7 * (1.0 - under) * smoothstep(0.35, 0.8, pool));
    if (wash.z > 0.0) {
      base *= mix(vec3(1.0), vec3(0.56, 0.54, 0.55), wash.z);
      surfShine = max(surfShine, wash.z * 0.45 + wash.x * 0.3);
      n = normalize(mix(n, vec3(0.0, 0.0, 1.0), 0.35 * wash.z + 0.3 * wash.x));
      base = mix(base, vec3(0.17, 0.33, 0.41), wash.x * mix(0.92, 0.55, smoothstep(0.0, 0.2, vPos.z)));
      if (wash.x > 0.0) n = normalize(n - vec3(waterWaves(vPos.xy, vShore.zw * 0.6, px).yz * wash.x, 0.0));
      base = mix(base, vec3(${GPU_WATER.foam.join(', ')}), wash.y); surfShine *= 1.0 - 0.85 * wash.y;
    }
    // Puddles (films that ripple, as wet): fine rings from steps, splashes and rain; no heave, no white water.
    float pw = smoothstep(0.55, 1.0, pool) * mix(1.0, under, near) * (1.0 - smoothstep(${GPU_WATER.fine[0]}.0, ${GPU_WATER.fine[1]}.0, d));
    if (pw > 0.01) n = normalize(n + vec3(-puddleRings(vPos.xy, px, uRainWet) * pw, 0.0));
  }
  vec3 emit = base * glow + moss;
  if (vA > 0.99) {
    float glint = d < 900.0 && h2(floor(vPos.xy * exp2(clamp(floor(6.5 - log2(max(d, 4.0))), -1.0, 4.0)) + vec2(floor(uTime * 2.0), 0.0))) > 0.992 ? (1.4 * uDay + 0.3) * 0.31 : 0.0;
    float sky = 0.25 * (1.0 - 0.7 * frozen); base = mix(base * (1.0 - sky) + uHorizon * sky + glint * (1.0 - frozen), vec3(${GPU_WATER.foam.join(', ')}), foam); // a quarter sky, lit like the ground; glints stay small on screen near by; foam white
  } else {
    float g = texelFetch(uC, sc, 0).a; // a water neighbour lends no glow
    if (g > 0.0 && g <= 0.99) emit += vec3(0.9, 0.38, 0.09) * g * 2.0 * (0.75 + 0.25 * sin(uTime * 9.0 + vPos.x * 0.7 + vPos.y * 0.3));
  }
  // Where a wonder's heart stops reaching: a line of its own light over the land, never thinner than two pixels.
  for (int i = 0; i < ${HEARTS_DRAWN}; i++) { vec3 h = uHearts[i]; if (h.z <= 0.0) break; float off = abs(distance(vPos.xy, h.xy) - h.z), wide = max(0.45, px * 2.0); emit += uHeartCol[i] * (0.75 * smoothstep(wide, wide * 0.4, off) + 0.12 * smoothstep(wide * 5.0, 0.0, off)) * (0.85 + 0.15 * sin(uTime * 2.0)); }
  if (vGrass > 0.0 && vA <= 0.99) base = underGrass(base, vGrass, d); // under standing grass
  surfaceOut(base, n, 0.76 + 0.24 * gSun, surfShine);
  float f = min(0.97, 1.0 - exp(-d / uFogDist));
  o = vec4(emit * (1.0 - f) + uFog * f, 1.0);
}`;
