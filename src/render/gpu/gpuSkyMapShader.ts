// GLSL for the cloud maps: the fill (content/skyField.ts `column` per texel) and the reads every cloud drawer shares.
import { GROUND_MAX } from '../../content';

/** Lump noise texture size (skyField LUMP_WRAP). */
export const LUMP_N = 64;

export const MAP_VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

/**
 * Fill: one texel of one layer's map = the layer's column over that spot of the drifting frame (skyField `column`):
 * how far past its edge (r, +0.5), its base (g, share of the layer's span), its thickness (b, share of the most) and
 * how wet the air is there (a). The texel's slot is its cell index mod the map size, so the map wraps round the eye.
 */
export const MAP_FS = (nl: number): string => `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2DArray uPat; uniform sampler2D uMoist, uWater, uGround, uLevels;
uniform ivec2 uO, uOm; uniform int uN, uL; uniform float uCell, uWaterSpan, uMoistSpan, uTime;
uniform vec2 uDrift, uEye;
uniform vec4 uP0, uP1, uP2, uCov; // height, thickness, scale, stretch | soft, wet shift, water shift, hills | dry, ground, grow, flat | base, perCloud, perRain, -
uniform vec3 uSpan; // lowest base, span to highest top, most thickness
uniform vec4 uMass; // scale, change, contrast, bias
uniform vec2 uMassS; // storm, seed
uniform float uHold; // >= 0: the air's wetness pinned everywhere (debug)
out vec4 o;
uint hsh(ivec3 p, int seed){
  uint h = (uint(p.x) * 0x8da6b343u) ^ (uint(p.y) * 0xd8163841u) ^ (uint(p.z) * 0xcb1ab31fu) ^ (uint(seed) * 0x165667b1u);
  h = (h ^ (h >> 13u)) * 0x5bd1e995u; h ^= h >> 15u; return h >> 8u;
}
float hash3(ivec3 p, int seed){ return float(hsh(p, seed)) / 16777216.0; }
float noise3(vec3 q, int seed){
  vec3 i = floor(q), f = q - i; f = f * f * (3.0 - 2.0 * f); ivec3 n = ivec3(i);
  return mix(mix(mix(hash3(n, seed), hash3(n + ivec3(1, 0, 0), seed), f.x), mix(hash3(n + ivec3(0, 1, 0), seed), hash3(n + ivec3(1, 1, 0), seed), f.x), f.y),
             mix(mix(hash3(n + ivec3(0, 0, 1), seed), hash3(n + ivec3(1, 0, 1), seed), f.x), mix(hash3(n + ivec3(0, 1, 1), seed), hash3(n + ivec3(1, 1, 1), seed), f.x), f.y), f.z);
}
float pat(float u, float v){ return texture(uPat, vec3((u + 0.5) / 256.0, (v + 0.5) / 256.0, float(uL))).r; }
float mixed(float u, float v){ return pat(u, v) * 0.62 + pat(u * 0.577 + 17.3, v * 0.577 + 5.1) * 0.38; }
void main(){
  ivec2 s = ivec2(gl_FragCoord.xy);
  ivec2 k = s - uOm; k += ivec2(k.x < 0 ? uN : 0, k.y < 0 ? uN : 0);
  ivec2 I = uO + k;
  vec2 pd = (vec2(I) + 0.5) * uCell; vec2 wp = pd + uDrift;
  // The air mass (skyWeather wetAt): wet and dry air in the drifting frame, slowly changing shape.
  float wet = uHold;
  if (wet < 0.0){
    vec2 m = pd / uMass.x; float ts = uTime * uMass.y; int sd = int(uMassS.y);
    float n = noise3(vec3(m, ts), sd) * 0.6 + noise3(vec3(m * 2.7 + vec2(3.1, 7.7), ts * 1.6), sd + 1) * 0.4;
    wet = clamp((n - 0.5) * uMass.z + 0.5 + uMass.w, 0.0, 1.0);
  }
  float st = smoothstep(0.0, 1.0, clamp((wet - uMassS.x) / (1.0 - uMassS.x), 0.0, 1.0));
  float cover = clamp(uCov.x + uCov.y * wet + uCov.z * st, 0.0, 1.0);
  float mo = texture(uMoist, wp / uMoistSpan).r, gr = texture(uGround, wp / uMoistSpan).r * ${GROUND_MAX}.0;
  float wat = uP1.z > 0.0 ? texture(uWater, wp / uWaterSpan).r * (1.0 - smoothstep(0.35, 0.45, length(wp - uEye) / uWaterSpan)) : 0.0;
  float lo = uP0.x + uP2.x * (0.5 - mo) * 2.0 + uP2.y * gr;
  float th = uP0.y * (1.0 + uP2.z * clamp((mo - 0.5) * 2.0 + gr / 600.0, -1.0, 1.0));
  float e = -0.5;
  if (cover > 0.0){
    float q = (1.0 - cover) * 100.0;
    float edge = texture(uLevels, vec2((q + 0.5) / 101.0, (float(uL) + 0.5) / ${nl}.0)).r - uP1.x * 0.5;
    float t = edge - uP1.w * gr / 1000.0 - uP1.y * (mo - 0.5) - uP1.z * wat;
    e = mixed(pd.x / (uP0.z * uP0.w) * 64.0, pd.y / uP0.z * 64.0) - t;
  }
  o = vec4(clamp(e + 0.5, 0.0, 1.0), clamp((lo - uSpan.x) / uSpan.y, 0.0, 1.0), clamp(th / uSpan.z, 0.0, 1.0), wet);
}`;

/**
 * Reads for a drawer of the clouds (bound by GpuSkyMap.bind): `mapAt(l, pd)` the column of layer l at a point of the
 * drifting frame (from the finest map that holds it, blended into the next near its edge), `colOf`, `densOf`, `lumpN`
 * (the repeating lump noise, smooth), `shapeAt` (skyField `shape`), and `cloudShade(p)`: the share of sunlight reaching
 * world point p past every layer that casts shade, straight from the maps (sharp, no shadow map).
 */
export const SKY_READ = (nl: number, nr: number): string => `
uniform highp sampler2DArray uMap; uniform highp sampler3D uLump;
uniform vec4 uRing[${nr}]; // centre x, y (drifting frame), half span held, metres per map
uniform vec4 uLA[${nl}], uLB[${nl}], uLC[${nl}], uLE[${nl}]; // lowest base, span, most thickness, scale | soft, tower, billow, opacity | brightness, belly, shadow, rain | lump shift, stretch
uniform vec2 uDrift; uniform vec4 uShadeS; // light slant x, y, on, ext
uniform float uShadeFloor;
vec4 mapAt(int l, vec2 pd){
  for (int r = 0; r < ${nr}; r++){
    vec4 R = uRing[r]; vec2 o = abs(pd - R.xy); float e = max(o.x, o.y);
    if (e >= R.z) continue;
    vec4 a = texture(uMap, vec3(pd / R.w, float(r * ${nl} + l)));
    float b = r + 1 < ${nr} ? smoothstep(R.z * 0.75, R.z, e) : 0.0;
    if (b > 0.0) a = mix(a, texture(uMap, vec3(pd / uRing[r + 1].w, float((r + 1) * ${nl} + l))), b);
    return a;
  }
  return vec4(0.0);
}
struct Col { float e; float lo; float th; float wet; };
Col colOf(int l, vec4 m){ vec4 A = uLA[l]; return Col(m.r - 0.5, A.x + m.g * A.y, max(1.0, m.b * A.z), m.a); }
float densOf(int l, float e){ float k = clamp(e / uLB[l].x, 0.0, 1.0); return k * k * (3.0 - 2.0 * k); }
float lumpN(vec3 q){ vec3 i = floor(q), f = q - i; f = f * f * (3.0 - 2.0 * f); return texture(uLump, (i + 0.5 + f) / ${LUMP_N}.0).r; }
// A heap (skyField shape): flat base, a dome top rising toward the thick middle, round 3D lumps. hf = height through it.
float shapeAt(int l, Col c, vec3 pd, out float hf){
  hf = (pd.z - c.lo) / c.th;
  if (hf < 0.0 || hf > 1.0 || c.e <= 0.0) return 0.0;
  float d = densOf(l, c.e); vec4 B = uLB[l]; vec4 A = uLA[l]; vec4 E = uLE[l];
  if (B.y < 0.0) return d;
  float r = min(1.0, c.e / (B.x + 0.25));
  float top = 1.0 - B.y + B.y * r * (2.0 - r);
  vec3 q = vec3(pd.x / (A.w * E.w), pd.y / A.w, pd.z / A.w);
  float edge = (top - hf) / 0.22;
  if (edge <= -0.5 * B.z) return 0.0;
  // Deep inside, no lump reaches: they are only read near the skin.
  if (edge < 1.0 + 0.5 * B.z){
    edge += (lumpN(q * 6.0 + E.xyz) * 0.65 + lumpN(q * 14.0 + E.yzx) * 0.35 - 0.5) * B.z;
    if (edge <= 0.0) return 0.0;
  }
  float body = edge >= 1.0 ? 1.0 : edge * edge * (3.0 - 2.0 * edge);
  return min(1.0, d * 1.15) * body * min(1.0, hf / 0.05);
}
// Sunlight past the clouds at world point p: each shading layer's cloud where the light ray crosses its middle.
float cloudShade(vec3 p){
  if (uShadeS.z < 0.5) return 1.0;
  float od = 0.0;
  for (int l = 0; l < ${nl}; l++){
    vec4 C = uLC[l]; if (C.z <= 0.0) continue;
    vec4 A = uLA[l]; vec4 B = uLB[l];
    float zm = A.x + A.y * 0.3;
    if (zm < p.z) continue;
    Col c = colOf(l, mapAt(l, p.xy + uShadeS.xy * (zm - p.z) - uDrift));
    if (c.e <= 0.0) continue;
    float r = min(1.0, c.e / (B.x + 0.25)); float top = B.y < 0.0 ? 1.0 : 1.0 - B.y + B.y * r * (2.0 - r);
    od += densOf(l, c.e) * c.th * top * C.z * B.w;
  }
  return max(uShadeFloor, exp(-od * uShadeS.w));
}`;
