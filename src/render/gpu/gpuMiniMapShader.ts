// GLSL for the map's miniature: a clod of the land floating over a ring of runes, each pixel's ray marched through its blocks.
import { YEAR_SHADER } from './gpuYear';
/**
 * The land is the far terrain's own level textures (heights, canopy, buildings, colour, water), so the model matches the
 * world and costs no work on the CPU. Blocks stand from a rocky underside (deepest in the middle) up to the land's top, and
 * rise out of it as `uFront` passes them, flaring with magic as they are conjured. Light shines up from the stone and round
 * its edge; runes turn on the ground beneath; sparks drift up round it; soft pillars of light stand over places and friends;
 * your arrow lies on the block in the middle. Glows add onto the scene (premultiplied), the land itself is solid.
 * Over it hangs the real sky, read from the world's own cloud maps: clouds drift with the wind and shade the land, storm
 * cores rain onto it and wet it, lightning lights them; by night its towns' windows are lit.
 */
import { CONTENT } from '../../content';
import { SKY_READ } from './gpuSkyMapShader';

/** Most marks and sparks the shader takes. */
export const MINI_MARKS = 40;
export const MINI_MOTES = 32;

/** What tells a block of the land from another, for every shader that draws them. */
export const MINI_LAND = `uniform sampler2D uH; uniform sampler2D uCol;
uniform ivec2 uTex0; uniform int uM; uniform ivec2 uCell0; uniform vec2 uF;
uniform float uS, uR, uRef, uVk, uUp, uDown, uTier, uTrees, uHouses;
uniform float uFront, uBand, uOver, uStill; uniform vec2 uLate; uniform int uClod;
uniform vec4 uIsl; uniform vec2 uAt; uniform float uWk;`;

/** After MINI_LAND and YEAR_SHADER. `uStill`: a column not yet begun is still told of. */
export const MINI_CELL = `struct Cell { float top; float bot; float q; vec4 col; vec3 h; float d; float r; };

float hash(ivec2 c){ uint h = uint(c.x) * 1664525u ^ uint(c.y) * 22695477u; h ^= h >> 13; h *= 1274126177u; h ^= h >> 16; return float(h & 65535u) / 65535.0; }
// Rise with an overshoot (back-out): 0 at q 0, 1 at q 1.
float grow(float q){ float t = q - 1.0; return 1.0 + (uOver + 1.0) * t * t * t + uOver * t * t; }
// How far out the growing edge must be to reach a column: later in the arms of a spiral, and each a little its own.
float lateAt(vec2 mc, float r){ float d = min(length(mc), uR); return d + uLate.x * (0.45 * r + 0.55 * fract(atan(mc.y, mc.x) / 6.2832 * uLate.y + d * 0.45)); }
// The clod a block belongs to (a square of blocks 2^uClod wide, fixed to the world), its middle, and when it is due: all of it at once.
ivec2 clodOf(ivec2 c){ return (c + uCell0) >> uClod; }
vec2 clodMid(ivec2 g){ return (vec2((g << uClod) - uCell0) + 0.5 * float(1 << uClod) - uF) * uS; }
float lateOf(ivec2 c, vec2 mc){ ivec2 g = clodOf(c); return lateAt(uClod > 0 ? clodMid(g) : mc, hash(g)); }
// One block's column (from its rocky foot to its top, in blocks over the base) and its look; none when not standing yet.
Cell cellAt(ivec2 c){
  Cell k;
  vec2 mc = (vec2(c) + 0.5 - uF) * uS;
  k.d = length(mc);
  k.q = clamp((uFront - lateOf(c, mc)) / uBand, 0.0, 1.0);
  k.top = -1e9; k.bot = 0.0; k.col = vec4(0.0); k.h = vec3(0.0); k.r = hash(c + uCell0);
  if (k.d > uR || (k.q <= 0.0 && uStill < 0.5)) return k;
  ivec2 t = clamp(uTex0 + c * uM, ivec2(0), textureSize(uH, 0) - 1);
  vec4 ha = texelFetch(uH, t, 0); k.h = vec3(ha.rg, abs(ha.b) < 64.0 ? ha.b : 0.0); // (64 on: gpuShore)
  k.col = texelFetch(uCol, t, 0);
  if (k.col.a < 0.99) {
    int tn = int(floor(ha.a)); float ld = fract(ha.a);
    k.col.rgb = mix(min(k.col.rgb * yrTurn(tn & 15, ld).rgb, vec3(1.0)), yrCrown(k.col.rgb, yrTurn(tn >> 4, ld)), min(ha.g / 2.5, 1.0));
    k.col.rgb = mix(k.col.rgb, YR_SNOW, 0.9 * yrLie(uAt + mc * uWk, ld) * (1.0 - 0.45 * min(ha.g / 2.5, 1.0)));
  }
  else k.col.rgb = mix(k.col.rgb, vec3(0.72, 0.82, 0.88), 0.85 * smoothstep(0.0, 0.5, yrIce(uAt + mc * uWk, fract(ha.a), yrHold(3.0, 0.0))));
  float dh = (k.h.r - uRef) * uVk;
  float land = dh > 0.0 ? uUp * tanh(dh / uUp) : -uDown * tanh(-dh / uDown);
  if (k.col.a < 0.99) land += (k.h.g * uTrees + k.h.b * uHouses) * uVk;
  float e = k.d / uR;
  float under = uIsl.y + uIsl.x * sqrt(max(0.0, 1.0 - e * e)) * (1.0 - uIsl.z * 0.5 + uIsl.z * k.r);
  float bot = floor(-under / uS / uTier) * uTier;
  float full = max(land / uS, bot + uTier);
  // Land that comes in clods is whole as it lands.
  float top = uClod > 0 ? full : bot + (full - bot) * grow(k.q);
  k.top = max(bot + uTier, floor(top / uTier + 0.5) * uTier);
  k.bot = bot;
  return k;
}`;

export const MINI_VS = `#version 300 es
uniform mat4 uVP0; uniform vec3 uC; uniform vec3 uLo; uniform vec3 uHi;
out vec3 vRel;
const int IDX[36] = int[36](0,2,6, 0,6,4, 1,5,7, 1,7,3, 0,4,5, 0,5,1, 2,3,7, 2,7,6, 0,1,3, 0,3,2, 4,6,7, 4,7,5);
void main(){
  int c = IDX[gl_VertexID];
  vec3 k = vec3(float(c & 1), float((c >> 1) & 1), float((c >> 2) & 1));
  vRel = uC + mix(uLo, uHi, k);
  gl_Position = uVP0 * vec4(vRel, 1.0);
}`;

export const MINI_FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 uVP0; uniform vec3 uC; uniform vec3 uLo; uniform vec3 uHi; uniform vec2 uLand;
${MINI_LAND}
uniform float uShown, uDrawn, uTime, uFloor; uniform vec2 uLean; uniform int uSteps;
uniform sampler2D uScene; uniform vec3 uSceneZ;
uniform vec3 uL; uniform vec3 uSun; uniform float uDay;
uniform float uGlow, uShade, uSides, uPatch, uLeaves, uSat, uSoilDepth;
uniform vec3 uSoil; uniform vec2 uWater;
uniform vec3 uArc; uniform vec3 uEdge; uniform float uOpenGlow;
uniform vec3 uRock;
uniform vec4 uRune; uniform vec2 uRuneLook;
uniform vec4 uMote[${MINI_MOTES}]; uniform int uMotes; uniform vec2 uMoteLook;
uniform vec4 uMark[${MINI_MARKS}]; uniform vec3 uMarkCol[5]; uniform int uMarks;
uniform vec4 uBeam; uniform float uOrb; uniform vec4 uYou;
uniform vec4 uSky; uniform vec4 uSkyLook; uniform int uSlices;
uniform vec4 uRain; uniform vec3 uRainCol; uniform vec4 uLamp; uniform float uLampShare; uniform float uFlash;
${SKY_READ(CONTENT.sky.layers.length, CONTENT.sky.look.map.length)}
in vec3 vRel; out vec4 o;

${YEAR_SHADER}
${MINI_CELL}
float hash1(float x){ return fract(sin(x * 12.9898) * 43758.5453); }
float band(float x, float at, float w){ return 1.0 - smoothstep(0.0, w, abs(x - at)); }
// World spot under a point of the model (metres from its middle), and the model height of a world height in the cloud slab.
vec2 worldOf(vec2 mp){ return uAt + mp * uWk; }
float slabZ(float w){ return uSky.z + (w - uSky.x) / (uSky.y - uSky.x) * uSky.w; }
// skyWeather rainFrom: how hard the thickest rain layer over world spot w rains (0..1).
float rainOver(vec2 w){
  float r = 0.0;
  for (int l = 0; l < ${CONTENT.sky.layers.length}; l++){
    if (uLC[l].w < 0.5) continue;
    Col c = colOf(l, mapAt(l, w - uDrift));
    if (c.e <= 0.0 || c.wet <= 0.01) continue;
    float from = uRain.w * (1.0 - 0.4 * c.wet);
    r = max(r, clamp((densOf(l, c.e) - from) / (1.0 - from), 0.0, 1.0) * (0.4 + 0.6 * c.wet));
  }
  return r;
}

void main(){
  vec3 dir = normalize(vRel);
  vec3 ds = vec3(abs(dir.x) < 1e-6 ? 1e-6 : dir.x, abs(dir.y) < 1e-6 ? 1e-6 : dir.y, abs(dir.z) < 1e-6 ? 1e-6 : dir.z);
  vec3 ro = -uC;
  vec3 ta = (uLo - ro) / ds, tb = (uHi - ro) / ds;
  vec3 tmn = min(ta, tb), tmx = max(ta, tb);
  float t0 = max(max(tmn.x, tmn.y), tmn.z), t1 = min(min(tmx.x, tmx.y), tmx.z);
  // Only the box's far faces draw (the near ones would do the same work twice).
  if (t1 <= max(t0, 0.0) || abs(length(vRel) - t1) > 0.01 + 0.01 * t1) discard;
  t0 = max(t0, 0.0);
  // Whatever of the world stands nearer hides it.
  if (uSceneZ.x > 0.5) {
    float dep = texelFetch(uScene, ivec2(gl_FragCoord.xy), 0).r * 2.0 - 1.0;
    float zv = 2.0 * uSceneZ.y * uSceneZ.z / (uSceneZ.z + uSceneZ.y - dep * (uSceneZ.z - uSceneZ.y));
    t1 = min(t1, zv / max(1e-4, (uVP0 * vec4(dir, 0.0)).w));
    if (t1 <= t0) discard;
  }
  // March only where the land can be: inside its round edge (and a block more) and between its lowest and highest blocks.
  float rc = uR + uS;
  float A = dot(ds.xy, ds.xy), B = dot(ro.xy, ds.xy), C = dot(ro.xy, ro.xy) - rc * rc, D = B * B - A * C;
  float mt0 = 1e9, mt1 = -1e9;
  if (D > 0.0 && A > 1e-10) { float sq = sqrt(D); mt0 = (-B - sq) / A; mt1 = (-B + sq) / A; }
  float za = (uLand.x - ro.z) / ds.z, zb = (uLand.y - ro.z) / ds.z;
  mt0 = max(max(mt0, min(za, zb)), t0); mt1 = min(min(mt1, max(za, zb)), t1);
  vec3 ov = vec3(ro.xy / uS + uF, ro.z / uS);
  vec3 dv = ds / uS;
  float tHit = -1.0;
  vec3 n = vec3(0.0, 0.0, 1.0);
  Cell hit; hit.top = -1e9; hit.bot = 0.0; hit.q = 0.0; hit.d = 0.0; hit.r = 0.0; hit.col = vec4(0.0); hit.h = vec3(0.0);
  ivec2 c = ivec2(0);
  ivec2 hc = c;
  if (mt1 > mt0) {
    vec3 p0 = ov + dv * mt0;
    c = ivec2(floor(p0.xy));
    ivec2 st = ivec2(dv.x > 0.0 ? 1 : -1, dv.y > 0.0 ? 1 : -1);
    vec2 tD = abs(1.0 / dv.xy);
    vec2 tM = (vec2(c) + max(vec2(st), 0.0) - ov.xy) / dv.xy;
    vec2 tE = (vec2(c) + max(vec2(-st), 0.0) - ov.xy) / dv.xy;
    int axis = tE.x > tE.y ? 0 : 1;
    float tIn = mt0;
    for (int i = 0; i < uSteps; i++) {
      float tOut = min(min(tM.x, tM.y), mt1);
      Cell k = cellAt(c);
      if (k.top > -1e8) {
        float zIn = ov.z + dv.z * tIn, zOut = ov.z + dv.z * tOut, th = -1.0;
        vec3 nn = vec3(0.0, 0.0, 1.0);
        if (zIn <= k.top && zIn >= k.bot) { th = tIn; nn = axis == 0 ? vec3(-float(st.x), 0.0, 0.0) : vec3(0.0, -float(st.y), 0.0); }
        else if (zIn > k.top && zOut <= k.top) th = (k.top - ov.z) / dv.z;
        else if (zIn < k.bot && zOut >= k.bot) { th = (k.bot - ov.z) / dv.z; nn = vec3(0.0, 0.0, -1.0); }
        if (th >= 0.0) { tHit = th; n = nn; hit = k; hc = c; break; }
      }
      if (tOut >= mt1) break;
      if (tM.x < tM.y) { c.x += st.x; tIn = tM.x; tM.x += tD.x; axis = 0; } else { c.y += st.y; tIn = tM.y; tM.y += tD.y; axis = 1; }
    }
  }
  float tEnd = tHit >= 0.0 ? tHit : t1;
  vec3 col = vec3(0.0);
  float a = 0.0;
  if (tHit >= 0.0) {
    a = 1.0;
    vec3 p = ov + dv * tHit;
    vec2 mp = (p.xy - uF) * uS;
    float dpt = length(mp);
    bool water = hit.col.a > 0.99;
    float r2 = hash(hc * 7 + uCell0 + ivec2(int(floor(p.z / uTier)), 3));
    vec3 base = hit.col.rgb * (1.0 + (hit.r - 0.5) * 2.0 * uPatch);
    base = mix(vec3(dot(base, vec3(0.299, 0.587, 0.114))), base, uSat);
    if (n.z > 0.5 && !water && hit.h.g > 0.5) base *= uLeaves;
    float below = hit.top - p.z;
    vec3 rock = uRock * (0.8 + 0.4 * r2);
    float stone = 0.0;
    if (n.z < -0.5) stone = 1.0;
    else if (n.z < 0.5) {
      base = mix(base * uSides, uSoil * (0.85 + 0.3 * r2), clamp((below - 0.5) / uSoilDepth, 0.0, 1.0));
      stone = clamp((below - uSoilDepth - 0.5) / 2.0, 0.0, 1.0);
    }
    base = mix(base, rock, stone);
    if (water && n.z > 0.5) base += uWater.x * pow(max(0.0, sin(mp.x * 31.0 + mp.y * 17.0 + uTime * uWater.y * 6.2832)), 12.0);
    vec2 wp = worldOf(mp);
    if (n.z > 0.5 && !water) base *= 1.0 - uRain.z * rainOver(wp);
    float lam = max(0.0, dot(n, uL));
    float sh = mix(1.0, cloudShade(vec3(wp, hit.h.r)), uSkyLook.y);
    vec3 light = mix(vec3(1.0), mix(vec3(0.55), uSun, 0.7) * (0.45 + 0.75 * lam * sh), uShade);
    col = base * light * (0.35 + 0.65 * uDay * sh) + base * (uGlow + uFlash * 0.4);
    // Lit windows in its towns by night.
    if (!water && hit.h.b > 1.0 && n.z < 0.5 && r2 > 1.0 - uLampShare) col += uLamp.rgb * uLamp.w * (0.85 + 0.15 * sin(uTime * 3.0 + r2 * 40.0));
    // Magic in the stone: light rising from underneath, brightest deep down, and a few glowing seams.
    float deep = clamp(-p.z * uS / (uIsl.x + uIsl.y), 0.0, 1.0);
    float pulse = 0.7 + 0.3 * sin(uTime * 1.3 + hit.r * 6.2832);
    col += uArc * uEdge.z * stone * deep * deep * pulse;
    col += uArc * uEdge.z * 3.0 * stone * step(0.94, r2) * pulse;
    // The outer edge glows softly, as if the land were cut out of the world with light.
    float out1 = smoothstep(uR - uEdge.y, uR + uS * 0.5, dpt) * step(0.0, dot(n.xy, mp));
    col += uArc * uEdge.x * out1 * (n.z > 0.5 ? 0.35 : 1.0);
    // Land that has only just risen flares with the magic that called it up.
    col += uArc * uOpenGlow * 4.0 * hit.q * (1.0 - hit.q);
  }
  vec3 glow = vec3(0.0);
  float tGlow = t1;
  float fade = smoothstep(0.0, 0.3, uDrawn);
  // Runes on the ground beneath: two rings and a band of glyphs, turning slowly, drawn round as it opens.
  float down = dir.z - dot(uLean, dir.xy);
  if (down < -1e-4) {
    float tf = (uFloor + dot(uLean, ro.xy) - ro.z) / down;
    // Lying on ground that is never quite even: a little of it over them does not hide them.
    if (tf > 0.0 && tf < tEnd + (tHit < 0.0 ? 0.08 / max(0.15, -down) : 0.0)) {
      vec2 pf = ro.xy + dir.xy * tf;
      float r = length(pf);
      float ang = atan(pf.y, pf.x) / 6.2832 + 0.5;
      float R1 = uRune.x, w = uRune.y;
      float g = band(r, R1, w) + 0.8 * band(r, R1 - 6.0 * w, w * 0.7) + 0.5 * band(r, R1 + 2.5 * w, w * 0.5);
      float spun = ang + uTime / uRune.w;
      float gi = floor(spun * uRune.z);
      float u = fract(spun * uRune.z), v = (r - (R1 - 5.0 * w)) / (4.0 * w);
      if (v > 0.0 && v < 1.0) {
        float hb = hash1(gi + 17.0);
        float sw = 0.12;
        float s1 = step(0.3, hb) * band(u, 0.5, sw);
        float s2 = step(0.5, fract(hb * 7.0)) * band(v, 0.5, sw * 1.5) * step(0.2, u) * step(u, 0.8);
        float s3 = step(0.6, fract(hb * 13.0)) * band(u - 0.5, (v - 0.5) * 0.8, sw);
        float s4 = step(0.7, fract(hb * 29.0)) * band(length(vec2(u - 0.5, (v - 0.5) * 0.6)), 0.28, sw);
        g += max(max(s1, s2), max(s3, s4)) * smoothstep(0.0, 0.15, v) * smoothstep(1.0, 0.85, v);
      }
      float drawn = smoothstep(0.0, 0.02, uDrawn * 1.3 - fract(ang + 0.25));
      float k = uRuneLook.x * g * drawn * (0.8 + 0.2 * sin(uTime * 2.0 + ang * 25.0));
      glow += uArc * k;
      if (k > 0.05) tGlow = min(tGlow, tf);
    }
  }
  // Soft pillars of light over places and friends, an orb bobbing on each, rising with the land under them.
  for (int i = 0; i < uMarks; i++) {
    vec4 m = uMark[i];
    vec2 q2 = ro.xy - m.xy;
    float Ad = dot(dir.xy, dir.xy);
    if (Ad < 1e-8) continue;
    float rise = clamp((uFront - length(m.xy)) / uBand, 0.0, 1.0);
    if (rise <= 0.0) continue;
    float pul = 0.8 + 0.2 * sin(uTime * uBeam.w + float(i) * 1.7);
    vec3 mc = uMarkCol[int(m.z)];
    float top = uBeam.y * rise;
    float tq = -dot(q2, dir.xy) / Ad;
    if (tq > 0.0 && tq < tEnd) {
      float dist = length(q2 + dir.xy * tq);
      float z = ro.z + dir.z * tq;
      float k = uBeam.z * exp(-dist * dist / (uBeam.x * uBeam.x)) * (1.0 - smoothstep(top * 0.35, top, z)) * step(-0.05, z) * pul * m.w;
      glow += mc * k;
      if (k > 0.1) tGlow = min(tGlow, tq);
    }
    vec3 P = vec3(m.xy, top + uOrb * (1.5 + 0.5 * sin(uTime * 1.7 + float(i))));
    float to = dot(P - ro, dir);
    if (to > 0.0 && to < tEnd) {
      float d3 = length(ro + dir * to - P);
      float k = uBeam.z * m.w * pul * (2.5 * exp(-d3 * d3 / (uOrb * uOrb * 0.2)) + 0.4 * exp(-d3 * d3 / (uOrb * uOrb * 2.0)));
      glow += mc * k * rise;
      if (k > 0.1) tGlow = min(tGlow, to);
    }
  }
  // Sparks drifting up round it.
  for (int i = 0; i < uMotes; i++) {
    vec4 m = uMote[i];
    float tq = dot(m.xyz - ro, dir);
    if (tq <= 0.0 || tq >= tEnd) continue;
    float d = length(ro + dir * tq - m.xyz);
    float s = uMoteLook.x;
    glow += uArc * uMoteLook.y * m.w * (exp(-d * d / (s * s)) + 0.12 * exp(-d * d / (s * s * 16.0)));
  }
  glow *= fade;
  // The sky over it: each cloud layer's real heaps cut in slices across the slab, then rain from storm cores to the land.
  vec3 cc = vec3(0.0); float ca = 0.0; float tCloud = 1e9;
  if (abs(dir.z) > 1e-4) {
    vec3 skyLit = mix(vec3(0.55), uSun, 0.7) * (0.3 + 0.7 * uDay) + uGlow + uFlash;
    int nl = ${CONTENT.sky.layers.length};
    for (int i = 0; i < nl * uSlices; i++) {
      int j = dir.z < 0.0 ? i : nl * uSlices - 1 - i;
      int l = j / uSlices; int sl = uSlices - 1 - (j - l * uSlices);
      vec4 A = uLA[l];
      if (A.x < uSky.x) continue;
      float w = A.x + (A.y + A.z) * (float(sl) + 0.5) / float(uSlices);
      float tz = (slabZ(w) - ro.z) / dir.z;
      if (tz <= t0 || tz >= tEnd) continue;
      vec2 pm = ro.xy + dir.xy * tz;
      float dm = length(pm);
      float edge = (1.0 - smoothstep(uR * 0.8, uR, dm)) * clamp((uFront - dm) / uBand, 0.0, 1.0);
      if (edge <= 0.0) continue;
      vec2 pd = worldOf(pm) - uDrift;
      float hf; Col c = colOf(l, mapAt(l, pd));
      float k = shapeAt(l, c, vec3(pd, w), hf) * uLB[l].w * edge;
      if (k <= 0.01) continue;
      float sa = clamp(k * uSkyLook.x * 2.0 / float(uSlices), 0.0, 1.0) * (1.0 - ca);
      cc += uLC[l].x * mix(1.0 - uLC[l].y, 1.0, hf) * skyLit * sa;
      ca += sa;
      tCloud = min(tCloud, tz);
    }
    float zb = slabZ(uSky.x);
    float rv = 0.0;
    for (int i = 0; i < 4; i++) {
      float tz = (zb * (float(i) + 0.5) / 4.0 - ro.z) / dir.z;
      if (tz <= t0 || tz >= tEnd) continue;
      vec3 pr = ro + dir * tz;
      float dm = length(pr.xy);
      if (dm > uR) continue;
      float r = rainOver(worldOf(pr.xy));
      if (r <= 0.0) continue;
      float h = hash(ivec2(floor(pr.xy / 0.01)) + ivec2(i * 37, 11));
      float dash = step(0.6, fract(pr.z * 9.0 + uTime * uRain.y * 9.0 + h * 7.0));
      rv += r * (0.35 + 0.65 * dash * step(0.5, h)) * clamp((uFront - dm) / uBand, 0.0, 1.0) * 0.25;
    }
    float ra = clamp(rv * uRain.x, 0.0, 0.6) * (1.0 - ca);
    cc += uRainCol * (0.3 + 0.7 * uDay + uFlash) * ra;
    ca += ra;
    ca *= fade; cc *= fade;
  }
  col = cc + col * a * (1.0 - ca);
  a = ca + a * (1.0 - ca);
  if (ca > 0.1) tGlow = min(tGlow, tCloud);
  // Your arrow, lying on the block in the middle, pointing the way you face.
  Cell me = cellAt(ivec2(floor(uF)));
  if (me.top > -1e8 && abs(dir.z) > 1e-4) {
    float ty = (me.top * uS + 0.012 - ro.z) / dir.z;
    if (ty > 0.0 && ty < tEnd + 0.05) {
      vec2 xy = ro.xy + dir.xy * ty;
      float u = dot(xy, uYou.xy), v = abs(xy.x * -uYou.y + xy.y * uYou.x), s = uYou.z;
      if (u <= s && u >= -0.5 * s + v * 0.9 && v <= (s - u) * 0.55) { col = uMarkCol[3] * (1.6 + 0.4 * sin(uTime * 4.0)); a = 1.0; tEnd = ty; }
    }
  }
  float ga = clamp(max(glow.r, max(glow.g, glow.b)) * 0.25, 0.0, 0.6);
  if (a <= 0.0 && ga < 0.002) discard;
  o = vec4(col + glow, max(a, ga));
  vec4 cp = uVP0 * vec4(dir * min(tEnd, a > 0.0 && tHit >= 0.0 ? tEnd : tGlow), 1.0);
  gl_FragDepth = clamp((cp.z / cp.w) * 0.5 + 0.5, 0.0, 1.0);
}`;
