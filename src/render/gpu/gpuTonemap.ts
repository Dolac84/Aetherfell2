// Tonemappers as data rows (Video setting 'tonemap'): how light brighter than white is folded back into the screen, read by one GLSL curve switch.
/** One tonemapper: which curve, the exposure that keeps mid grey where it was, and the white point (curves that use one). */
export interface Tonemap {
  curve: number;
  exposure: number;
  white: number;
}
export const TONEMAPS: Readonly<Record<string, Tonemap>> = {
  off: { curve: 0, exposure: 1, white: 1 },
  uncharted: { curve: 1, exposure: 3.0, white: 11.2 },
  aces: { curve: 2, exposure: 0.7, white: 1 },
  agx: { curve: 3, exposure: 0.84, white: 1 },
  neutral: { curve: 4, exposure: 1.18, white: 1 },
  granTurismo: { curve: 5, exposure: 1.0, white: 1 },
  reinhard: { curve: 6, exposure: 1.25, white: 4 },
};

/** GLSL `tonemap(c, t)`: c is the scene's own (gamma) colour, any brightness; t = (curve, exposure, white). Off only clamps. */
export const TONEMAP_SHADER = `
vec3 hable_(vec3 x){ const float A = 0.15, B = 0.5, C = 0.1, D = 0.2, E = 0.02, F = 0.3; return (x * (A * x + C * B) + D * E) / (x * (A * x + B) + D * F) - E / F; }
vec3 agx_(vec3 x){
  const mat3 M = mat3(0.842479, 0.0423282, 0.0423757, 0.0784336, 0.878469, 0.0784336, 0.0792237, 0.0791661, 0.879143);
  const mat3 MI = mat3(1.19688, -0.0528969, -0.0529716, -0.0980209, 1.1519, -0.0980435, -0.0990297, -0.0989612, 1.15107);
  vec3 v = clamp((log2(max(M * x, vec3(1e-10))) + 12.47393) / 16.500999, 0.0, 1.0);
  vec3 v2 = v * v, v4 = v2 * v2;
  v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232;
  return pow(max(MI * v, vec3(0.0)), vec3(2.2));
}
vec3 neutral_(vec3 c){
  const float S = 0.76, D = 0.15;
  float x = min(c.r, min(c.g, c.b)); c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float pk = max(c.r, max(c.g, c.b)); if (pk < S) return c;
  float d = 1.0 - S; float np = 1.0 - d * d / (pk + d - S); c *= np / pk;
  float g = 1.0 - 1.0 / (D * (pk - np) + 1.0); return mix(c, vec3(np), g);
}
vec3 gt_(vec3 x){
  const float P = 1.0, a = 1.0, m = 0.22, l = 0.4, c = 1.33;
  float l0 = (P - m) * l / a, S0 = m + l0, S1 = m + a * l0, CP = -(a * P / (P - S1)) / P;
  vec3 w0 = 1.0 - smoothstep(0.0, m, x), w2 = step(m + l0, x), w1 = 1.0 - w0 - w2;
  return m * pow(x / m, vec3(c)) * w0 + (m + a * (x - m)) * w1 + (P - (P - S1) * exp(CP * (x - S0))) * w2;
}
vec3 tonemap(vec3 c, vec3 t){
  int k = int(t.x + 0.5);
  if (k == 0) return min(c, vec3(1.0));
  vec3 x = pow(max(c, vec3(0.0)), vec3(2.2)) * t.y; // the scene is lit in gamma space: curves work on linear light
  vec3 y = k == 1 ? hable_(x) / hable_(vec3(t.z)) : k == 2 ? (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)
    : k == 3 ? agx_(x) : k == 4 ? neutral_(x) : k == 5 ? gt_(x) : x * (1.0 + x / (t.z * t.z)) / (1.0 + x);
  return pow(clamp(y, 0.0, 1.0), vec3(1.0 / 2.2));
}`;
