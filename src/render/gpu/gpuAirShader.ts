// The air volume's GLSL: `airLookup` (the sampler other passes include) and the fragment shader that fills the levels.
import { GROUND_MAX } from '../../content';

/** A flat sheet is kept as a slab this tall (skyField's FLAT). */
export const FLAT = 30;

/** GLSL for a drawer of the air (`uW[k]` = window corner and 1 + the texture row the level sits in): `airAt(p, k, c)` = the cell holding p (drifting frame) at level k, or at the first coarser
 * level that holds it (density, brightness, shadow share; zero outside them all); `c` = that cell's size. Uniforms set by `bind`. */
export const airLookup = (nl: number, n: number, tall: number): string => `
uniform highp sampler2DArray uAir; uniform vec4 uW[${nl}]; uniform float uCell, uCapZ;
vec4 airAt(vec3 p, int k, out vec3 c){
  for (; k < ${nl}; k++){
    float w = uCell * exp2(float(k)); c = vec3(w, w, min(w, uCapZ));
    vec4 W = uW[k]; if (W.w < 0.5) continue;
    ivec3 r = ivec3(floor(p / c)) - ivec3(W.xyz);
    if (r.x < 0 || r.y < 0 || r.z < 0 || r.x >= ${n} || r.y >= ${n} || r.z >= ${tall}) continue;
    return texelFetch(uAir, ivec3(r.x, (int(W.w) - 1) * ${n} + r.y, r.z), 0);
  }
  float w = uCell * exp2(float(${nl - 1})); c = vec3(w, w, min(w, uCapZ)); return vec4(0.0, 1.0, 0.0, 0.0);
}
// The same, read smoothly between cell centres (the texture filters across; heights mixed by hand), so clump edges are
// soft curves rather than cell blocks. Twice the reads of airAt.
vec4 airSoft(vec3 p, int k, out vec3 c){
  const float N = ${n}.0; const float T = ${tall}.0;
  for (; k < ${nl}; k++){
    float w = uCell * exp2(float(k)); c = vec3(w, w, min(w, uCapZ));
    vec4 W = uW[k]; if (W.w < 0.5) continue;
    vec3 f = p / c - W.xyz;
    if (f.x < 0.0 || f.y < 0.0 || f.z < 0.0 || f.x >= N || f.y >= N || f.z >= T) continue;
    vec2 uv = vec2(clamp(f.x, 0.5, N - 0.5) / N, ((W.w - 1.0) * N + clamp(f.y, 0.5, N - 0.5)) / (N * ${nl + 1}.0));
    float z = clamp(f.z - 0.5, 0.0, T - 1.0); float z0 = floor(z);
    return mix(texture(uAir, vec3(uv, z0)), texture(uAir, vec3(uv, min(z0 + 1.0, T - 1.0))), z - z0);
  }
  float w = uCell * exp2(float(${nl - 1})); c = vec3(w, w, min(w, uCapZ)); return vec4(0.0, 1.0, 0.0, 0.0);
}`;

export const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

/** The fragment shader that draws one layer's window of cells for `nl` sky layers. */
export const fs = (nl: number): string => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2DArray uPat; uniform sampler2D uMoist, uWater, uGround;
uniform vec4 uA[${nl}], uB[${nl}], uC[${nl}], uD[${nl}], uV[${nl}]; uniform int uSeed[${nl}];
uniform vec3 uWin; uniform vec2 uCellSz, uDrift, uEye, uGrid; uniform float uZ, uRow, uWaterSpan;
uniform vec4 uRainF; // rain: where a cloud starts to rain (this air's wetness), veil density, veil brightness, strength (0: dry air)
out vec4 o;
float pat(float u, float v, int l){ return texture(uPat, vec3((u + 0.5) / 256.0, (v + 0.5) / 256.0, float(l))).r; }
float mixed(float u, float v, int l){ return pat(u, v, l) * 0.62 + pat(u * 0.577 + 17.3, v * 0.577 + 5.1, l) * 0.38; }
float colDens(int l, float t, vec2 pd){
  vec4 A = uA[l]; float k = (mixed(pd.x / (A.z * A.w) * 64.0, pd.y / A.z * 64.0, l) - t) / uB[l].x;
  return k <= 0.0 ? 0.0 : k >= 1.0 ? 1.0 : k * k * (3.0 - 2.0 * k);
}
// Round lumps in 3D, the same size up as across (skyField lumps; hash3 matches skyField's bit for bit).
float hash3(ivec3 p, int seed){
  uint h = (uint(p.x) * 0x8da6b343u) ^ (uint(p.y) * 0xd8163841u) ^ (uint(p.z) * 0xcb1ab31fu) ^ (uint(seed) * 0x165667b1u);
  h = (h ^ (h >> 13u)) * 0x5bd1e995u; h ^= h >> 15u; return float(h >> 8u) / 16777216.0;
}
float noise3(vec3 q, int seed){
  vec3 i = floor(q), f = q - i; f = f * f * (3.0 - 2.0 * f); ivec3 n = ivec3(i);
  return mix(mix(mix(hash3(n, seed), hash3(n + ivec3(1, 0, 0), seed), f.x), mix(hash3(n + ivec3(0, 1, 0), seed), hash3(n + ivec3(1, 1, 0), seed), f.x), f.y),
             mix(mix(hash3(n + ivec3(0, 0, 1), seed), hash3(n + ivec3(1, 0, 1), seed), f.x), mix(hash3(n + ivec3(0, 1, 1), seed), hash3(n + ivec3(1, 1, 1), seed), f.x), f.y), f.z);
}
float lumps(int l, vec2 pd, float z){
  vec4 A = uA[l]; vec3 q = vec3(pd.x / (A.z * A.w), pd.y / A.z, z / A.z); int s = uSeed[l];
  return noise3(q * 6.0, s) * 0.65 + noise3(q * 14.0 + vec3(17.5, 3.25, 0.0), s + 1) * 0.35;
}
// A heap: flat base, a rounded top rising toward the thick middle (skyField shape), round lumps, tops leaning a little with height.
float shape(int l, float t, vec2 pd, float hf, float z){
  vec4 A = uA[l]; vec4 B = uB[l]; vec2 sp = pd + vec2(hf * A.z * 0.05, 0.0);
  float m = mixed(sp.x / (A.z * A.w) * 64.0, sp.y / A.z * 64.0, l);
  float k = (m - t) / B.x; if (k <= 0.0) return 0.0;
  float d = k >= 1.0 ? 1.0 : k * k * (3.0 - 2.0 * k);
  float r = min(1.0, (m - t) / (B.x + 0.25));
  float e = (1.0 - B.y + B.y * r * (2.0 - r) - hf) / 0.22 + (lumps(l, pd, z) - 0.5) * B.z; if (e <= 0.0) return 0.0;
  return min(1.0, d * 1.15) * (e >= 1.0 ? 1.0 : e * e * (3.0 - 2.0 * e)) * min(1.0, hf / 0.05);
}
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec3 g = uWin + vec3(float(px.x), float(px.y) - uRow, uZ);
  float cell = uCellSz.x, cz = uCellSz.y; float z0 = g.z * cz, z1 = z0 + cz;
  vec2 c = (g.xy + 0.5) * cell;
  float dens = 0.0, lite = 0.0, shad = 0.0;
  for (int l = 0; l < ${nl}; l++){
    vec4 A = uA[l]; vec4 B = uB[l]; vec4 C = uC[l]; vec4 D = uD[l]; vec4 V = uV[l];
    // The lowest base and highest top any cloud of the layer reaches (the land's lift: dry, ground, grow).
    float LO = A.x - V.x, HI = A.x + V.x + V.y * ${GROUND_MAX}.0 + A.y * (1.0 + V.z);
    // A rain layer also reaches the cells below its base (the rain falling from it).
    bool rains = D.w > 0.5 && uRainF.w > 0.0 && z0 < A.x + V.x + V.y * ${GROUND_MAX}.0;
    if (C.x > 1e8 || HI <= z0 || (LO >= z1 && !rains)) continue;
    // A cell wider than a quarter of the shapes averages 2 x 2 spots, so far clouds thin out instead of flickering.
    int sub = cell * 4.0 > A.z ? 2 : 1; float fsub = float(sub);
    for (int sy = 0; sy < sub; sy++) for (int sx = 0; sx < sub; sx++){
      vec2 pd = c + ((vec2(float(sx), float(sy)) + 0.5) / fsub - 0.5) * cell; vec2 wp = pd + uDrift;
      float wat = C.z > 0.0 ? texture(uWater, wp / uWaterSpan).r * (1.0 - smoothstep(0.35, 0.45, length(wp - uEye) / uWaterSpan)) : 0.0;
      float mo = texture(uMoist, wp / uGrid.x).r, gr = texture(uGround, wp / uGrid.x).r * ${GROUND_MAX}.0;
      float t = C.x - C.y * (mo - 0.5) - C.z * wat - V.w * gr / 1000.0;
      // This cloud's own base and thickness, as the land under it sets them (skyField slab): dry land lifts the base, hills raise it and feed it.
      float lo = A.x + V.x * (0.5 - mo) * 2.0 + V.y * gr, th = A.y * (1.0 + V.z * clamp((mo - 0.5) * 2.0 + gr / 600.0, -1.0, 1.0));
      float a = max(lo, z0), b = min(lo + th, z1); float share = max(0.0, b - a) / cz;
      // A tall cell averages its height through the layer (up to 4 heights), so far levels' flat cells keep the heaps' shape on average.
      int nh = b <= a ? 0 : D.z > 0.5 ? 1 : clamp(int(ceil((b - a) / (th * 0.12))), 1, 4); float fh = float(nh);
      for (int h = 0; h < nh; h++){
        float hf = (a + (b - a) * (float(h) + 0.5) / fh - lo) / th;
        float d = (D.z > 0.5 ? colDens(l, t, pd) : shape(l, t, pd, hf, lo + hf * th)) * B.w * share / (fsub * fsub * fh);
        dens += d; lite += d * C.w * (1.0 - D.x * (1.0 - hf)); shad += d * D.y;
      }
      // Rain from a cloud wet enough (skyField rainFrom): a grey veil from its base down, casting no shadow.
      if (rains && z0 < lo){
        float r = clamp((colDens(l, t, pd) - uRainF.x) / (1.0 - uRainF.x), 0.0, 1.0) * uRainF.w;
        float v = uRainF.y * r * (min(lo, z1) - z0) / cz / (fsub * fsub);
        dens += v; lite += v * uRainF.z;
      }
    }
  }
  o = vec4(min(dens, 1.0), dens > 0.0 ? min(1.0, lite / dens) : 1.0, min(shad, 1.0), 1.0);
}`;
