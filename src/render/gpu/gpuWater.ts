// Water in motion on the graphics card: rivers flow downhill, waves stir the surface (normals and vertices), rain rings, and ripples from things that fall or wade in.
import { loc } from './glUtil';

/**
 * Shared by the terrain's vertex and fragment shaders (one function set, so lifted vertices and lit normals agree).
 * Flow: the slope of the water surface itself (river levels lean downhill along their course, lakes are level), read
 * from the neighbouring water vertices only, so banks slow it and still water never drifts. Waves ride that flow.
 * Ripples: rings from `splash` and wading `footstep` events (`Ripples`, a small ring buffer of uniforms), spreading at
 * `speed` m/s for `life` s. Rain on open water draws little rings per half-metre cell. Everything fades with distance
 * so far water stays calm (and never shimmers). The flow also drifts the water surface's own picture (`drift`).
 */
export const GPU_WATER = { ripples: 16, life: 3.2, speed: 1.4, flow: 1.1, lift: 1.2, ringLift: 0.07, slope: 1.6, ring: 0.05, rain: 0.0035, near: [25, 140], fine: [10, 45] } as const;

const N = GPU_WATER.ripples;
const f = (x: number): string => x.toFixed(4);

export const WATER_SHADER = `
uniform vec4 uRip[${N}]; uniform float uTime;
float wHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
// Downhill along the water surface at this grid vertex (unit direction x strength 0..1).
vec2 waterFlow(sampler2D H, sampler2D C, ivec2 ij, float cell){
  ivec2 hi = textureSize(H, 0) - 1; const int K = 2;
  ivec2 e = min(ij + ivec2(K, 0), hi), w = max(ij - ivec2(K, 0), ivec2(0)), n = min(ij + ivec2(0, K), hi), s = max(ij - ivec2(0, K), ivec2(0));
  bool we = texelFetch(C, e, 0).a > 0.99, ww = texelFetch(C, w, 0).a > 0.99, wn = texelFetch(C, n, 0).a > 0.99, ws = texelFetch(C, s, 0).a > 0.99, wo = texelFetch(C, ij, 0).a > 0.99;
  float h0 = texelFetch(H, ij, 0).r, hE = texelFetch(H, e, 0).r, hW = texelFetch(H, w, 0).r, hN = texelFetch(H, n, 0).r, hS = texelFetch(H, s, 0).r;
  float k = float(K) * cell;
  float dx = we && ww ? (hE - hW) / (2.0 * k) : !wo ? 0.0 : we ? (hE - h0) / k : ww ? (h0 - hW) / k : 0.0;
  float dy = wn && ws ? (hN - hS) / (2.0 * k) : !wo ? 0.0 : wn ? (hN - h0) / k : ws ? (h0 - hS) / k : 0.0;
  vec2 g = vec2(dx, dy); float m = length(g);
  return m < 1e-5 ? vec2(0.0) : -g / m * smoothstep(0.001, 0.015, m);
}
// Waves riding the flow: height (x) and slope (yz). Crests lean across a river's course; still water just stirs.
vec3 waterWaves(vec2 p, vec2 flow){
  float fl = length(flow); vec2 a = fl > 0.0 ? flow / fl : vec2(0.8, 0.6), b = vec2(-a.y, a.x);
  vec2 q = p - flow * uTime * ${f(GPU_WATER.flow)}; q += 0.3 * sin(q.yx * 0.83 + uTime * 0.5);
  vec3 s = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float t = float(i); vec2 dd = normalize(mix(a, b, 0.35 + 0.3 * mod(t, 2.0)) * (i < 2 ? 1.0 : -1.0) + a * (t - 1.5) * 0.4);
    float k = 1.1 + t * 1.35, amp = 0.016 / (1.0 + t * 0.8), ph = dot(q, dd) * k + uTime * sqrt(9.8 * k) * 0.45 + t * 1.7;
    s += vec3(sin(ph), dd * k * cos(ph)) * amp;
  }
  return s * (1.0 + fl * 0.6);
}
// Rings from things that fell or waded in: height (x) and slope (yz), ring wave number kw.
vec3 waterRipples(vec2 p, float kw){
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${N}; i++) {
    vec4 r = uRip[i]; float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > ${f(GPU_WATER.life)}) continue;
    vec2 dv = p - r.xy; float d = length(dv) + 1e-3, x = d - age * ${f(GPU_WATER.speed)};
    float env = exp(-x * x * 1.5) * (1.0 - age / ${f(GPU_WATER.life)}) * r.w / (1.0 + d * 0.7);
    s += vec3(sin(x * kw), (dv / d) * kw * cos(x * kw)) * env;
  }
  return s;
}
// How far a water vertex rises or falls now (d: distance from the eye).
float waterLift(vec2 p, vec2 flow, float d){
  return (waterWaves(p, flow).x * ${f(GPU_WATER.lift)} + waterRipples(p, 2.5).x * ${f(GPU_WATER.ringLift)}) * (1.0 - smoothstep(30.0, 80.0, d));
}
// Rain rings: one drop per half-metre cell (two offset grids), each ring grows and fades, then the next drop falls.
vec2 rainRings(vec2 p){
  vec2 g = vec2(0.0);
  for (int l = 0; l < 2; l++) {
    vec2 o = vec2(float(l) * 0.5), c = floor(p * 2.0 + o); float h = wHash(c + o * 7.0);
    vec2 dv = p - (c - o + 0.3 + 0.4 * vec2(h, fract(h * 7.13))) * 0.5; float d = length(dv) + 1e-3;
    float ph = fract(uTime * 0.85 + fract(h * 13.7)), x = d - ph * 0.2;
    g += dv / d * cos(x * 90.0) * exp(-x * x * 2500.0) * (1.0 - ph) * 90.0;
  }
  return g;
}
// The water surface's normal at p: waves, ripples and (in rain) rings, fading with distance.
vec3 waterNormal(vec2 p, vec2 flow, float d, float rain){
  float near = 1.0 - smoothstep(${f(GPU_WATER.near[0])}, ${f(GPU_WATER.near[1])}, d), fine = 1.0 - smoothstep(${f(GPU_WATER.fine[0])}, ${f(GPU_WATER.fine[1])}, d);
  vec2 g = waterWaves(p, flow).yz * ${f(GPU_WATER.slope)} * near + waterRipples(p, 6.0).yz * ${f(GPU_WATER.ring)} * fine;
  if (rain > 0.0) g += rainRings(p) * ${f(GPU_WATER.rain)} * fine;
  return normalize(vec3(-g, 1.0));
}
// How far the water's picture has drifted (metres): along the flow, with a slow sway.
vec2 waterDrift(vec2 p, vec2 flow){ return flow * uTime * ${f(GPU_WATER.flow)} + 0.06 * sin(uTime * vec2(0.7, 0.53) + p.yx * 0.4); }
`;

/** Recent ripples (x, y, start time, size), newest overwriting the oldest; read by the terrain shaders as `uRip`. */
export class Ripples {
  private readonly data = new Float32Array(N * 4);
  private next = 0;

  add(x: number, y: number, size: number, time: number): void {
    this.data.set([x, y, time, size], (this.next++ % N) * 4);
  }

  bind(gl: WebGL2RenderingContext, p: WebGLProgram): void {
    gl.uniform4fv(loc(gl, p, 'uRip'), this.data);
  }
}
