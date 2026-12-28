// Wading on the graphics card: each body's bow wave and V of waves this frame, and the trail it leaves (rings and white water laid every few cm of its drawn path).
const f = (x: number): string => x.toFixed(4);

/**
 * `wakes` bodies at most, `wake` their wave height. The trail: a point every `spacing` m a wading body moves, at its
 * drawn place (not the sim tick), born at the very moment it passed there; `trail` points shared by all, oldest reused.
 * Each grows a soft ring (`ring` m/s, `height` m) and leaves white water that spreads and fizzes away over `foam` of
 * its `life` (s); close points overlap, so a steady walk draws one steady churned wake instead of a ring per step.
 */
export const GPU_WAKE = { wakes: 8, wake: 0.07, trail: 40, spacing: 0.3, life: 2.4, ring: 0.8, height: 0.03, foam: 0.45, bow: 0.8 } as const;

const W = GPU_WAKE.wakes;
const T = GPU_WAKE.trail;

export const WAKE_SHADER = `
uniform vec4 uWake[${W}]; uniform vec2 uWakeB[${W}]; uniform vec4 uTrail[${T}];
// Bodies wading right now (uWake: where and how fast, this frame; uWakeB: size and how deep in): a bow wave pushed ahead,
// a trough behind, and a V of waves trailing at the ship-wake angle with the wavelength the speed sets. It follows their
// smooth motion every frame, so a steady walk draws a steady wake.
float wakeAt(vec2 p){
  float h = 0.0;
  for (int i = 0; i < ${W}; i++) {
    vec4 w = uWake[i]; vec2 b = uWakeB[i];
    if (b.y <= 0.0) continue;
    vec2 q = p - w.xy; float s = length(w.zw), r = max(0.2, b.x);
    if (dot(q, q) > r * r * 196.0) continue;
    vec2 u = s > 0.05 ? w.zw / s : vec2(1.0, 0.0), v = vec2(-u.y, u.x);
    float a = dot(q, u), c = abs(dot(q, v)), back = max(0.0, -a), front = max(0.0, a), go = min(1.0, s / 2.0), A = ${f(GPU_WAKE.wake)} * b.y * (0.6 + r);
    float body = exp(-dot(q, q) / (r * r * 2.0));
    float bow = exp(-((a - r) * (a - r) + c * c * 0.7) / (r * r * 1.4)) - 0.8 * exp(-((a + r * 1.3) * (a + r * 1.3) + c * c) / (r * r * 1.6));
    // Sized by the body: a wader's waves are short and die within a few body widths, not a ship's long Kelvin wake.
    float k = max(9.8 / max(0.3, s * s), 6.2832 / (1.6 * r)), arm = c - back * 0.45, tail = exp(-back / (r * (2.0 + 3.0 * go)) - front * front / (r * r * 0.5)); // (the V starts at the body: nothing of it runs ahead)
    float vee = exp(-arm * arm / (r * r * 0.35 + back * r * 0.12)) * cos(k * (back + c) * 0.9) * tail;
    float trans = smoothstep(0.0, r * 0.5, -arm) * sin(k * back) * tail * 0.5;
    h += A * (body * 0.3 * sin(uTime * 3.0) * (1.0 - go) + (bow + vee + trans) * go);
  }
  return h;
}
vec3 waterWake(vec2 p){
  float h = wakeAt(p), e = 0.06;
  return vec3(h, (wakeAt(p + vec2(e, 0.0)) - h) / e, (wakeAt(p + vec2(0.0, e)) - h) / e);
}
// The trail's rings: height and its slope (h, dh/dx, dh/dy), one soft widening wave packet per point.
vec3 trailWave(vec2 p){
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${T}; i++) {
    vec4 t = uTrail[i]; float age = uTime - t.z;
    if (t.w <= 0.0 || age < 0.0 || age > ${f(GPU_WAKE.life)}) continue;
    vec2 dv = p - t.xy; float d2 = dot(dv, dv);
    if (d2 > 49.0) continue;
    float d = sqrt(d2) + 1e-3, x = d - t.w * 0.6 - age * ${f(GPU_WAKE.ring)}, sz = 0.15 + t.w, w2 = sz * sz * (0.4 + age), k = 6.2832 / (sz * (1.2 + age * 0.8));
    float fade = 1.0 - age / ${f(GPU_WAKE.life)}, env = exp(-x * x / w2) * fade * fade * ${f(GPU_WAKE.height)} * (0.3 + t.w) / (1.0 + d * 0.8);
    float cs = cos(k * x);
    s += vec3(env * cs, (env * (-2.0 * x / w2 * cs - k * sin(k * x))) * dv / d);
  }
  return s;
}
// White water a wading body churns: a crest at its bow now, and a patch at each trail point that spreads and fizzes away.
float wakeFoam(vec2 p){
  float s = 0.0;
  for (int i = 0; i < ${W}; i++) {
    vec4 w = uWake[i]; vec2 b = uWakeB[i];
    if (b.y <= 0.0) continue;
    vec2 q = p - w.xy; float sp = length(w.zw), r = max(0.2, b.x);
    if (dot(q, q) > max(9.0, r * r * 9.0) || sp < 0.1) continue;
    vec2 u = w.zw / sp; float a = dot(q, u) - r * 0.8, c = dot(q, vec2(-u.y, u.x));
    s += exp(-(a * a * 4.0 + c * c) / (r * r * 1.2)) * min(1.0, sp / 2.0) * b.y * ${f(GPU_WAKE.bow)};
  }
  for (int i = 0; i < ${T}; i++) {
    vec4 t = uTrail[i]; float age = uTime - t.z, life = 1.0 - age / ${f(GPU_WAKE.life * GPU_WAKE.foam)};
    if (t.w <= 0.0 || age < 0.0 || life <= 0.0) continue;
    vec2 dv = p - t.xy; float sz = 0.15 + t.w * 0.7, sp = sz * sz * (1.0 + age * 2.5);
    s += exp(-dot(dv, dv) / sp) * life * life * 0.5;
  }
  return s;
}
`;
