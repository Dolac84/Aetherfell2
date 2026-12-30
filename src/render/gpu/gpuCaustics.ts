// Water caustics in the light pass: the moving net of light that sunlit water throws on a shallow bed and on walls beside it.
import { GPU_SOLID } from './gpuSolid';

const f = (x: number): string => x.toFixed(3);
/**
 * `scale`/`scale2` net cells per metre (two layers), `width` how wide a bright line is, `speed` how fast it moves, `warp` m
 * of wobble, `mean` the net's average; on the water: `bed` light at the shallowest, gone by `shallow[1]` m deep; beside it:
 * `wall` light up to `up` m above the water (out to `WATER_REACH` m from it), `steps` of the ray that checks the sun reaches
 * that water; past `fade` m from the eye the lines blur into their average (finer than the light samples).
 */
export const GPU_CAUSTICS = {
  scale: 1.6, scale2: 1.9, width: 0.3, speed: 1, warp: 0.15, mean: 0.3,
  bed: 0.8, shallow: [0.3, 1.6], wall: 0.5, up: 2.5, steps: 16, fade: [14, 30],
} as const;
const C = GPU_CAUSTICS;
const S = GPU_SOLID.size;

/** GLSL (needs SOLID_UNIFORMS, SOLID_SHADER and `uEye`): `causticGain` and `causticAt`; the light pass walks the ray between them. */
export const CAUSTICS_SHADER = `
uniform float uCTime;
vec2 cHash(ivec2 c){ uvec2 q = uvec2(c) * uvec2(1597334673u, 3812015801u); uint h = (q.x ^ q.y) * 1597334673u; return vec2(uvec2(h, h * 3812015801u) >> 8u) / 16777216.0; }
float cEdge(vec2 q, float t){
  ivec2 c = ivec2(floor(q)); vec2 fq = fract(q); float f1 = 9.0, f2 = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec2 o = vec2(float(i), float(j)), h = cHash(c + ivec2(i, j));
    vec2 d = o + 0.5 + 0.38 * sin(t * (0.6 + h * 0.5) + h * 6.283 + vec2(0.0, 1.7)) - fq;
    float e = dot(d, d); if (e < f1) { f2 = f1; f1 = e; } else if (e < f2) f2 = e;
  }
  return sqrt(f2) - sqrt(f1);
}
float causticNet(vec2 p, float t){
  vec2 w = p + ${f(C.warp)} * sin(vec2(p.y * 2.7 + t * 1.3, p.x * 2.3 - t * 1.1));
  float a = max(0.0, 1.0 - cEdge(w * ${f(C.scale)}, t) / ${f(C.width)});
  float b = max(0.0, 1.0 - cEdge(vec2(w.y, -w.x) * ${f(C.scale2)} + vec2(3.1, 1.7), t * 1.3) / ${f(C.width)});
  return min(1.6, a * a * a + b * b * b * 0.35 + a * b * 0.6);
}
// The nearest open water: x its surface height, y how near (1 in it, 0 past reach), z the ground (gpuSolidWater.ts).
vec3 waterNear(vec2 p){
  vec2 g = p - vec2(uSolid0.xy); if (g.x < 0.0 || g.y < 0.0 || g.x >= ${S}.0 || g.y >= ${S}.0) return vec3(0.0);
  vec4 t = textureLod(uGround, (g + 0.5) / ${S + 1}.0, 0.0); return vec3(t.g, t.b, t.r) + vec3(float(uSolid0.z), 0.0, float(uSolid0.z));
}
// How much of the net falls here (0: none), times the sun's colour. q: this spot on the net. ray.w 1: lit off water beside
// it, if the sun reaches that water at ray.xyz; else the net lies on the water's own bed, as lit as this spot itself.
float causticGain(vec3 p, vec3 n, vec3 sd, out vec2 q, out vec4 ray){
  q = p.xy; ray = vec4(0.0);
  vec3 w = waterNear(p.xy); if (w.y < 0.01) return 0.0;
  float h = p.z - w.x;
  if (w.y > 0.9 && abs(h) < 0.25 && n.z > 0.5) return ${f(C.bed)} * sd.z * (1.0 - smoothstep(${f(C.shallow[0])}, ${f(C.shallow[1])}, w.x - w.z));
  if (h < 0.02 || h > ${f(C.up)}) return 0.0; // beside it: sunlight thrown up off the water, strongest low and on walls
  float k = w.y * w.y * (1.0 - h / ${f(C.up)}) * (1.0 - h / ${f(C.up)}) * (1.0 - 0.7 * max(n.z, 0.0));
  if (k < 0.02) return 0.0;
  if (n.z <= 0.7) q = vec2(dot(p.xy, normalize(vec2(-n.y, n.x) + 1e-4)), p.z * 1.4);
  ray = vec4(p.xy + n.xy * 0.8, w.x + 0.05, 1.0);
  return ${f(C.wall)} * k * sqrt(sd.z);
}
float causticAt(vec3 p, vec2 q){
  return mix(${f(C.mean)}, causticNet(q, uCTime * ${f(C.speed)}), 1.0 - smoothstep(${f(C.fade[0])}, ${f(C.fade[1])}, length(p.xy - uEye.xy)));
}`;
