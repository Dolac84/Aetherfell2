// GLSL of the night sky (numbers: content/nightSky.ts): the belt and nebulae painted once into a cube, then stars, aurora and falling stars per pixel
import { CONTENT } from '../../content';
import { FALLING_MAX } from '../fallingStars';

const f = (v: number): string => v.toFixed(5);
const v3 = (v: readonly number[]): string => `vec3(${v.map(f).join(', ')})`;
const rgb = (v: readonly number[]): string => v3(v.map((c) => c / 255));
const unit = (v: readonly number[]): number[] => v.map((c) => c / Math.hypot(...v));

const HASH = `
uvec3 pcg(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 h33(ivec3 p){ return vec3(pcg(uvec3(p)) >> 8u) / 16777216.0; }`;

/** One face of the cube: rgb = the square root of the glow (finer steps in the dark), a = how thickly stars crowd there. */
export function nightCubeFs(): string {
  const N = CONTENT.sky.nightSky;
  const B = N.belt;
  return `#version 300 es
precision highp float; precision highp int;
in vec2 vNdc; out vec4 o; uniform vec3 uFace, uFaceU, uFaceV;
${HASH}
float n3(vec3 p){ ivec3 i = ivec3(floor(p)); vec3 t = fract(p); t = t * t * (3.0 - 2.0 * t);
  #define C(a,b,c) h33(i + ivec3(a,b,c)).x
  return mix(mix(mix(C(0,0,0), C(1,0,0), t.x), mix(C(0,1,0), C(1,1,0), t.x), t.y), mix(mix(C(0,0,1), C(1,0,1), t.x), mix(C(0,1,1), C(1,1,1), t.x), t.y), t.z); }
float fbm(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * n3(p); p = p.yzx * 2.03 + 17.3; a *= 0.5; } return s / 0.96875; }
float ridge(vec3 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * (1.0 - abs(2.0 * n3(p) - 1.0)); p = p.yzx * 2.1 + 9.7; a *= 0.5; } return s / 0.9375; }
void nebula(inout vec3 c, inout float stars, vec3 q, vec3 at, float size, vec3 core, vec3 rim, float glow, float seed){
  float r = distance(q, at) / size; if (r > 1.7) return;
  vec3 p = (q - at) / size + seed * 7.0;
  vec3 w = vec3(fbm(p * 1.3), fbm(p * 1.3 + 31.0), fbm(p * 1.3 + 57.0)) - 0.5;
  float gas = fbm(p * 1.5 + w * 2.4);
  float body = smoothstep(0.34, 0.8, gas + 0.42 * (1.0 - r)) * smoothstep(1.6, 0.35, r + (gas - 0.5));
  float threads = pow(ridge(p * 2.2 + w * 2.0), 5.0);
  float dark = smoothstep(0.5, 0.68, fbm(p * 2.6 + w * 3.0 + 80.0));
  float heat = clamp(1.25 - r * 1.3 + (gas - 0.5) * 1.6, 0.0, 1.0);
  c = c * (1.0 - 0.5 * dark * body) + mix(rim, core, heat * heat) * glow * body * (0.4 + 1.5 * threads + 0.5 * heat * heat) * (1.0 - 0.75 * dark);
  stars += 0.2 * body * (1.0 - dark);
}
void main(){
  vec3 q = normalize(uFace + uFaceU * vNdc.x + uFaceV * vNdc.y);
  vec3 K = ${v3(unit(B.core))}, P = normalize(cross(K, ${v3(unit(B.through))})), T = cross(P, K);
  float broad = fbm(q * 2.3 + 5.0) - 0.5, fine = fbm(q * 9.0 + 2.0);
  float b = asin(clamp(dot(q, P), -1.0, 1.0)) + 0.16 * broad, l = atan(dot(q, T), dot(q, K));
  float heart = exp(-l * l / 0.5), W = ${f(B.width)} * (1.0 + 0.7 * heart), bw = b / W;
  float glow = exp(-bw * bw * 0.5) * (0.42 + 0.58 * exp(-l * l / 1.6)) * (0.55 + 0.9 * fine) + 0.22 * exp(-abs(bw) * 0.7);
  float bulge = exp(-(l * l / 0.09 + b * b / 0.022)) * (0.6 + 0.6 * fine);
  // Dust: ragged dark lanes along the middle, splitting the light in two and feathering out over it.
  vec3 dq = q - P * dot(q, P) * -1.4;
  float dn = fbm(dq * 6.0 + 3.0 * vec3(broad, fine - 0.5, broad) + 40.0) * 0.65 + ridge(dq * 5.0 + 1.6 * broad + 70.0) * 0.35;
  float lane = exp(-pow((b - 0.03 * sin(l * 4.0)) / (W * 0.32), 2.0));
  float dust = smoothstep(0.46, 0.8, dn * (1.0 - 0.12 * heart) + 0.24 * lane) * exp(-bw * bw * 0.5);
  vec3 light = mix(${rgb(B.arm)}, ${rgb(B.heart)}, clamp(heart * 1.1 + 0.12 * fine, 0.0, 1.0));
  vec3 c = light * (glow + 1.1 * bulge) * mix(vec3(1.0), vec3(0.6, 0.34, 0.26) * ${f(1 - B.dust)} * 2.0, dust);
  float knots = smoothstep(0.6, 0.78, fbm(q * 15.0 + 11.0)) * exp(-bw * bw * 1.4) * (1.0 - 0.6 * dust);
  c = (c + ${rgb(B.knots)} * knots * 0.75) * ${f(B.glow)};
  float wash = fbm(q * 1.3 + 90.0), deep = fbm(q * 2.1 + 120.0);
  c += mix(${rgb(N.wash.a)}, ${rgb(N.wash.b)}, smoothstep(0.35, 0.65, wash)) * ${f(N.wash.glow)} * smoothstep(0.25, 0.75, deep) * 2.0;
  float clusters = smoothstep(0.66, 0.8, fbm(q * 7.0 + 140.0));
  float stars = 0.035 + (0.95 * exp(-bw * bw * 0.4) * (0.4 + fine)) * (1.0 - 0.8 * dust) + 0.6 * clusters;
${N.nebulae.map((n) => `  nebula(c, stars, q, ${v3(unit(n.at))}, ${f(n.size)}, ${rgb(n.core)}, ${rgb(n.rim)}, ${f(n.glow)}, ${f(n.seed)});`).join('\n')}
  o = vec4(sqrt(clamp(c, 0.0, 1.0)), clamp(stars, 0.0, 1.0));
}`;
}

/** For the sky pass: `nightLight(d, toStars, px, fwd axes)` = everything beyond the air, `auroraLight(d)`, `fallingLight(d, px)`. */
export function nightReadGlsl(): string {
  const N = CONTENT.sky.nightSky;
  const A = N.aurora;
  const F = N.falling;
  const tints = N.tints.map(rgb);
  return `
uniform samplerCube uCube; uniform vec4 uFallFrom[${FALLING_MAX}], uFallWay[${FALLING_MAX}], uFallHow[${FALLING_MAX}];
${HASH}
const vec3 TINTS[${tints.length}] = vec3[${tints.length}](${tints.join(', ')});
float hash2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float soft(vec2 p){ vec2 i = floor(p), t = fract(p); t = t * t * (3.0 - 2.0 * t);
  return mix(mix(hash2(i), hash2(i + vec2(1,0)), t.x), mix(hash2(i + vec2(0,1)), hash2(i + vec2(1,1)), t.x), t.y); }
// One grid of stars on a cube round the eye: at most one star a cell, kept off the cell's edge so a single look finds it.
vec3 starsOf(vec3 q, vec3 rx, vec3 ry, float n, float share, float from, float to, float belt, bool halo, float crowd, float px, float flick, int seed){
  vec3 a = abs(q); int ax = a.x > a.y ? (a.x > a.z ? 0 : 2) : (a.y > a.z ? 1 : 2);
  float m = ax == 0 ? q.x : ax == 1 ? q.y : q.z; vec2 uv = (ax == 0 ? q.yz : ax == 1 ? q.zx : q.xy) / abs(m);
  vec2 g = (atan(uv) * 1.2732395 * 0.5 + 0.5) * n; ivec2 c = ivec2(floor(g)); int face = ax * 2 + (m > 0.0 ? 1 : 0);
  vec3 h = h33(ivec3(c, face + seed * 8)); if (h.x > share * mix(1.0, crowd, belt)) return vec3(0.0);
  vec3 k = h33(ivec3(c, face + seed * 8 + 4096));
  vec2 su = tan(((vec2(c) + 0.25 + 0.5 * h.yz) / n * 2.0 - 1.0) * 0.7853982); float sg = sign(m);
  vec3 s = normalize(ax == 0 ? vec3(sg, su) : ax == 1 ? vec3(su.y, sg, su.x) : vec3(su, sg));
  vec3 off = q - s; float r = length(off), mag = pow(k.x, 5.0), bright = mix(from, to, mag);
  float rad = max(px * 1.05, 0.0011); float v = exp(-r * r / (rad * rad) * 1.6);
  vec3 tint = TINTS[int(k.y * ${f(tints.length - 0.001)})];
  float t = uTime * (2.0 + 5.0 * k.z), ph = k.z * 40.0; float w = 1.0 + flick * sin(t + ph) * sin(t * 1.7 + ph * 2.3);
  vec3 hue = mix(tint, vec3(1.0), 0.35 * v * mag) * (1.0 + flick * 0.5 * vec3(sin(t * 1.3 + ph), 0.0, -sin(t * 1.3 + ph)));
  if (halo){
    float x = abs(dot(off, rx)), y = abs(dot(off, ry)), arm = max(px, 0.0011) * (2.0 + 5.0 * mag);
    v += (0.10 + 0.22 * mag) * exp(-r / 0.0065) + (0.2 + 0.5 * mag) * (exp(-x / arm - y * y / (px * px) * 3.0) + exp(-y / arm - x * x / (px * px) * 3.0));
  }
  return hue * v * bright * w;
}
vec3 nightLight(vec3 d, vec3 q, vec3 rx, vec3 ry, float px, float dark, float moonGlare){
  // Low light crosses more air: it fades, reddens and flickers.
  float clear = smoothstep(0.0, 0.32, d.z); vec3 air = mix(vec3(0.75, 0.5, 0.32), vec3(1.0), clear) * smoothstep(0.0, 0.14, d.z);
  float flick = mix(${f(N.twinkle.low)}, ${f(N.twinkle.high)}, clear);
  vec4 g = texture(uCube, q); vec3 c = g.rgb * g.rgb * dark * dark * (0.35 + 0.65 * clear) * moonGlare;
${N.layers.map((L, i) => `  c += starsOf(q, rx, ry, ${f(L.cells)}, ${f(L.share)}, ${f(L.from)}, ${f(L.to)}, ${f(L.belt)}, ${L.halo ? 'true' : 'false'}, g.a, px, flick, ${i + 1}) * dark${L.halo ? '' : ' * mix(moonGlare, 1.0, 0.3)'};`).join('\n')}
  return c * air;
}
// Curtains hang from folds drawn on a flat map far overhead: each step up a ray looks at the same folds a little higher, so they stand upright and lean together overhead.
vec3 auroraLight(vec3 d){
  float air = smoothstep(0.03, 0.26, d.z); if (air <= 0.0) return vec3(0.0);
  const int STEPS = 26; vec3 sum = vec3(0.0); vec2 slope = d.xy / (d.z + 0.07) * ${f(A.scale)}; float foot = length(slope) / float(STEPS);
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < STEPS; i++){
    float u = (float(i) + jit) / float(STEPS); vec2 p = slope * (1.0 + 0.85 * u);
    vec2 w = p + 1.7 * vec2(soft(p * 0.55 + uTime * 0.021), soft(p * 0.55 + vec2(37.0, 11.0) - uTime * 0.017));
    // Folds run across the sun's path, one a unit apart, bent by the drifting warp and rippled along their length.
    float run = w.y * 1.05 + 0.22 * sin(w.x * 3.1 + 5.0 * soft(w * 0.9) + uTime * 0.09), band = floor(run);
    float off = fract(run) - 0.5, fold = abs(off), wide = 0.03 + foot * 0.8;
    float sheet = exp(-fold * fold / (wide * wide)) * 0.03 / wide + 0.07 * exp(-fold / 0.13);
    if (sheet < 0.004) continue;
    float lively = smoothstep(0.34, 0.66, soft(vec2(w.x * 0.55 - uTime * 0.05, band * 7.3 + uTime * 0.03)));
    float rays = 0.12 + 1.5 * pow(soft(vec2(w.x * 11.0 + uTime * 0.5, band * 3.7 + uTime * 0.15)), 2.2) + 0.35 * mix(soft(vec2(w.x * 27.0 - uTime * 0.9, band)), 0.5, smoothstep(0.04, 0.12, foot));
    float rise = smoothstep(0.0, 0.05, u) * exp(-u * (4.2 - 1.8 * lively));
    vec3 hue = mix(${rgb(A.fringe)}, ${rgb(A.low)}, smoothstep(0.02, 0.1, u)); hue = mix(hue, ${rgb(A.mid)}, smoothstep(0.18, 0.5, u)); hue = mix(hue, ${rgb(A.top)}, smoothstep(0.4, 0.8, u));
    sum += hue * sheet * rays * (0.06 + lively) * rise;
  }
  sum *= ${f(A.glow)} * 8.0 / float(STEPS) * air;
  return 0.85 * (1.0 - exp(-sum * 1.3));
}
vec3 fallingLight(vec3 d, float px){
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${FALLING_MAX}; i++){
    vec4 A = uFallFrom[i], W = uFallWay[i], H = uFallHow[i]; float bright = W.w; if (bright <= 0.0) continue;
    // H: age (1 = burnt out), radians it flies, seconds since it burnt out.
    float across = dot(d, cross(A.xyz, W.xyz)), along = atan(dot(d, W.xyz), dot(d, A.xyz)), age = min(H.x, 1.0);
    float head = H.y * age, len = H.y * 0.55, x = (head - along) / len; if (abs(across) > 0.09 || along < -0.05) continue;
    float burn = smoothstep(0.0, 0.2, H.x) * (0.55 + 0.75 * exp(-pow((H.x - 0.78) / 0.12, 2.0))) * (1.0 - smoothstep(0.9, 1.25, H.x));
    float thin = max(px * 0.9, 0.0012) * (0.95 + 1.0 * bright * exp(-max(x, 0.0) * 6.0));
    float tail = x > 0.0 && x < 1.0 && along > 0.0 ? pow(1.0 - x, 2.2) : 0.0;
    sum += mix(${rgb(F.tail)}, ${rgb(F.colour)}, exp(-max(x, 0.0) * 5.0)) * exp(-across * across / (thin * thin)) * tail * burn * (0.85 + 0.9 * bright);
    float r = length(vec2(across, along - head)); sum += ${rgb(F.colour)} * burn * bright * (1.3 * exp(-r * r / (thin * thin * 2.5)) + 0.35 * bright * exp(-r / (0.004 + 0.012 * bright)));
    // What a fireball leaves behind hangs, drifts apart on the high winds and fades.
    if (bright > ${f(F.fireball)} && along > 0.0 && along < head){
      float late = H.z, gone = 1.0 - late / ${f(F.trail)}; float bend = (soft(vec2(along * 26.0, 3.0 + float(i))) - 0.5) * 0.02 * late / ${f(F.trail)} * 2.0;
      float w = thin * (1.0 + late * 0.9); float v = (across - bend) / w;
      sum += vec3(0.45, 0.85, 0.75) * exp(-v * v) * 0.3 * gone * gone * smoothstep(0.0, 0.3, along / H.y) * smoothstep(0.0, 0.08, head - along);
    }
  }
  return sum;
}`;
}
