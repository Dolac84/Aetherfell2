// Shader text that lays a ground out over the world: any texel's colour, height and growth from its tile's recipe, never a repeating picture
import { TEX } from '../materials';
import { RECIPE } from './gpuGroundRecipe';

const R = RECIPE;

/** GLSL for painter and land alike (after SURFACE_SHADER): the recipes, whose ground a texel is, and the wide patches every distance shows the same. */
export const GROUND_PATCHES = `
uniform highp sampler2D uRecipe;
vec4 rcp(int code, int row){ return texelFetch(uRecipe, ivec2(code, row), 0); }
float tnoise(ivec2 t, float size, int salt){ return surfNoise((vec2(t) + 0.5) / size, salt); }
int codeAt(ivec2 cell); // the tile of a world cell, as the program at hand knows it
bool loose(int code){ return code != 255 && rcp(code, 3).w == 0.0; }
// Whose ground a texel is: where two kinds meet, the loose one creeps over the other in tongues, never along the cell's edge. Water and paving keep their line.
int whose(ivec2 t){
  ivec2 c = t >> 4, p = t & 15, s = ivec2(p.x < 8 ? -1 : 1, p.y < 8 ? -1 : 1); int own = codeAt(c), kind = int(rcp(own, 3).w);
  if (kind == 2) { // the bank runs on a little under the water's edge (terrainPicture lets it through)
    int x = codeAt(c + ivec2(s.x, 0)), y = codeAt(c + ivec2(0, s.y)), z = codeAt(c + s); bool byX = min(p.x, 15 - p.x) < min(p.y, 15 - p.y);
    int k = byX && loose(x) ? x : loose(y) ? y : loose(x) ? x : z; return loose(k) ? k : own;
  }
  if ((codeAt(c + ivec2(s.x, 0)) == own && codeAt(c + ivec2(0, s.y)) == own && codeAt(c + s) == own)) return own;
  vec2 w = (vec2(tnoise(t, 13.0, 31), tnoise(t, 13.0, 32)) - 0.5) * 15.0 + (vec2(tnoise(t, 4.0, 33), tnoise(t, 4.0, 34)) - 0.5) * 6.0;
  ivec2 o = (t + ivec2(floor(w + 0.5))) >> 4; if (o == c) return own;
  int k = codeAt(o); return loose(k) ? k : own;
}
// The land's soft noise at p (in patch sizes): its two broad octaves, and its fine one near by.
float patchBroad(vec2 p, int salt){ return 0.55 * surfNoise(p, salt) + 0.3 * surfNoise(p * 2.3 + 17.3, salt + 1); }
float patchFine(vec2 p, int salt){ return 0.15 * surfNoise(p * 6.1 + 5.7, salt + 2); }
// A tile's ground at p past the painted map: its mean colour with its broad patches and its lights and darks (a: its leaf share), less of the fine ones the farther off (lod).
vec4 groundFar(int code, vec2 p, vec3 mean, float lod){
  vec3 base = rcp(code, 0).rgb, c = mean; int n = int(rcp(code, 5).w); float fine = surfNoise(p * 2.7 + 5.7, 35), leaf = rcp(code, 2).w;
  for (int i = 0; i < n; i++){
    vec4 a = rcp(code, ${R.patchAt} + i * 3), b = rcp(code, ${R.patchAt + 1} + i * 3), w = rcp(code, ${R.patchAt + 2} + i * 3);
    float k = smoothstep(a.y - a.z, a.y + a.z, patchBroad(p / a.x, int(a.w)) + 0.15 * fine);
    c += (b.rgb - base) * k * (w.z == 1.0 ? 0.2 : 0.8); leaf *= 1.0 - k * w.y;
  }
  float grain = surfRand(ivec3(floor(p * 8.0), 36)).x - 0.5;
  return vec4(max(c * (1.0 + rcp(code, 8).w * ((surfNoise(p * 1.1, 34) - 0.5) * 0.9 + (fine - 0.5) * 0.9 + grain * 0.7 * clamp(3.0 - lod, 0.0, 1.0))), vec3(0.0)), leaf);
}`;

/**
 * GLSL for the painter. `ground(code, t)` lays texel t (world texels) of a tile's floor: sets gCol, gRise (m), gLeaf (share that
 * grows and turns with the year). Layers run in the surface's order (types/worldgen SurfaceLayer), then its look (types/ground).
 */
export const GROUND_SHADER = `${GROUND_PATCHES}
vec3 gCol; float gRise, gLeaf;
int fdiv(int a, int b){ return (a >= 0 ? a : a - b + 1) / b; }
ivec2 fdiv2(ivec2 a, ivec2 b){ return ivec2(fdiv(a.x, b.x), fdiv(a.y, b.y)); }
float r1(ivec2 p, int salt){ return surfRand(ivec3(p, salt)).x; }
// Grain at five sizes, a metre and more down to a texel.
float grainAt(ivec2 t, int s){ return tnoise(t, 21.0, s) * 0.2 + tnoise(t, 9.0, s + 1) * 0.24 + tnoise(t, 4.0, s + 2) * 0.28 + tnoise(t, 2.0, s + 3) * 0.16 + r1(t, s + 4) * 0.12; }
vec3 drifted(vec3 c, vec3 r, vec3 d){ // r -1..1: hue, richness, light
  float a = r.x * d.x; vec3 k = vec3(0.57735); c = c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a));
  return mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.0 + r.y * d.y) * (1.0 + r.z * d.z);
}
// Laid stones. Each finds the texel's stone: its number, how far in from its rim (0 at the joint, 1 in the middle), and whether the texel is joint.
void scattered(ivec2 t, float size, float jitter, int salt, out ivec2 id, out float inside, out bool joint){
  int s = int(size); ivec2 g = fdiv2(t, ivec2(s)); float d1 = 1e3, d2 = 1e3, r0 = 1.0; id = g;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    ivec2 c = g + ivec2(i, j); vec3 r = surfRand(ivec3(c, salt)); float big = surfRand(ivec3(c, salt + 1)).x;
    vec2 q = vec2(t - c * s) + 0.5 - (vec2((c.y & 1) == 0 ? 0.32 : 0.68, 0.5) + (r.xy - 0.5) * 0.8 * jitter) * size;
    float an = (r.z - 0.5) * 2.4; q = vec2(q.x * cos(an) + q.y * sin(an), q.y * cos(an) - q.x * sin(an)) * vec2(0.86, 1.12);
    float d = mix(length(q), max(abs(q.x), abs(q.y)), 0.45) - big * big * 0.32 * size * jitter;
    if (d < d1) { d2 = d1; d1 = d; id = c; r0 = big; } else d2 = min(d2, d);
  }
  float in_ = (d2 - d1) * 0.5; joint = in_ < 0.34 + 0.4 * tnoise(t, 11.0, salt + 2); inside = clamp(in_ / (0.38 * size), 0.0, 1.0);
}
void coursed(ivec2 t, ivec2 wh, float jitter, int salt, out ivec2 id, out float inside, out bool joint){
  if (jitter > 0.0) { t.y += int(floor((tnoise(t, 13.0, salt + 5) - 0.5) * 3.4 * jitter + 0.5)); }
  int row = fdiv(t.y, wh.y), x = t.x + ((row & 1) != 0 ? wh.x / 2 : 0) + (jitter > 0.0 ? int(r1(ivec2(row, 3), salt + 6) * float(wh.x)) : 0);
  int i = fdiv(x, wh.x); float slack = jitter * float(wh.x) * 0.55;
  int a = i * wh.x + int(floor(r1(ivec2(i, row), salt + 7) * slack)), b = (i + 1) * wh.x + int(floor(r1(ivec2(i + 1, row), salt + 7) * slack));
  if (x < a) { b = a; i--; a = i * wh.x + int(floor(r1(ivec2(i, row), salt + 7) * slack)); }
  ivec2 p = ivec2(x - a, t.y - row * wh.y), n = ivec2(b - a, wh.y); id = ivec2(i, row); joint = p.x == 0 || p.y == 0;
  vec2 e = min(vec2(p) - 0.0, vec2(n - p)) / (0.5 * float(min(n.x, n.y))); inside = clamp(min(e.x, e.y), 0.0, 1.0);
  if (jitter > 0.0 && !joint) { ivec2 m = min(p - 1, n - 1 - p); joint = wh.y > 4 && m.x + m.y == 0 && r1(id * 5 + ivec2(p.x > 1, p.y > 1), salt + 8) < 0.75 * jitter + 0.1; }
}
void mixedSlabs(ivec2 t, ivec2 u, float jitter, int salt, out ivec2 id, out float inside, out bool joint){
  t += ivec2(floor((vec2(tnoise(t, 15.0, salt + 5), tnoise(t, 15.0, salt + 6)) - 0.5) * 3.0 * jitter + 0.5));
  ivec2 B = u * 2; int row = fdiv(t.y, B.y); t.x += int(r1(ivec2(row, 9), salt) * 4.0) * u.x / 2;
  ivec2 b = fdiv2(t, B), p = t - b * B, lo = ivec2(0), hi = B; vec3 r = surfRand(ivec3(b, salt + 1)), q = surfRand(ivec3(b, salt + 2));
  bool acrossFirst = r.y < 0.5; ivec2 cut = u + ivec2(floor((q.xy - 0.5) * vec2(u) * 0.7)); // cuts fall off the middle
  if (r.x > 0.16) {
    if (acrossFirst) { if (p.x < cut.x) hi.x = cut.x; else lo.x = cut.x; } else { if (p.y < cut.y) hi.y = cut.y; else lo.y = cut.y; }
    if (surfRand(ivec3(b * 2 + (lo.x + lo.y > 0 ? 1 : 0), salt + 3)).x < 0.62) { if (acrossFirst) { if (p.y < cut.y) hi.y = cut.y; else lo.y = cut.y; } else { if (p.x < cut.x) hi.x = cut.x; else lo.x = cut.x; } }
  }
  id = b * 64 + lo; ivec2 m = p - lo, n = hi - lo; joint = m.x == 0 || m.y == 0;
  vec2 e = min(vec2(m), vec2(n - m)) / 4.0; inside = clamp(min(e.x, e.y), 0.0, 1.0);
  ivec2 k = min(m - 1, n - 1 - m); if (!joint && k.x + k.y == 0) joint = r1(id + ivec2(m.x > 1, m.y > 1) * 7, salt + 4) < 0.6;
}
// Blades lying over each other: the topmost at this texel (0 none, else its place from root to tip), and how high it stands.
vec2 bladeAt(ivec2 t, float len, float loose, float dense){
  ivec2 g = fdiv2(t, ivec2(4)); vec2 best = vec2(0.0); float top = -1.0;
  float lay = 6.2832 * 1.3 * tnoise(t, 74.0, 90) + 1.1 * tnoise(t, 19.0, 91), tuft = tnoise(t, 11.0, 92) * 0.6 + tnoise(t, 5.0, 93) * 0.4;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    ivec2 c = g + ivec2(i, j); vec3 r = surfRand(ivec3(c, 94)); if (r.z > dense * (0.3 + 1.3 * tuft)) continue;
    vec3 s = surfRand(ivec3(c, 96)); float an = lay + (s.x - 0.5) * 6.2832 * loose + (s.x - 0.5) * 0.9, l = len * (0.6 + 0.4 * s.y);
    vec2 q = vec2(t - c * 4) + 0.5 - r.xy * 4.0, d = vec2(cos(an), sin(an)); float along = dot(q, d) / l + 0.5;
    if (along < 0.0 || along > 1.0 || abs(dot(q, vec2(-d.y, d.x))) > 0.55) continue;
    if (s.z + along * 0.4 > top) { top = s.z + along * 0.4; best = vec2(0.05 + along * 0.95, (0.3 + 0.7 * along) * (0.5 + 0.5 * s.z) * (0.4 + tuft)); }
  }
  return best;
}
void ground(int code, ivec2 t){
  vec4 head = rcp(code, 0), up = rcp(code, 1), d = rcp(code, 2), lay = rcp(code, 4), l5 = rcp(code, 5);
  vec3 base = head.rgb, c = base; float h = 0.0, leaf = d.w, inside = 1.0; bool joint = false, stop = false; ivec2 stone = ivec2(0); float own = 0.0;
  int n = int(head.w);
  for (int i = 0; i < n && !stop; i++){
    vec4 a = rcp(code, ${R.layerAt} + i * 3), b = rcp(code, ${R.layerAt + 1} + i * 3), e = rcp(code, ${R.layerAt + 2} + i * 3);
    int kind = int(a.x), s = int(a.y); ivec2 q = (int(e.w) & 1) == 1 ? t.yx : t; float fleck = sign(b.r + b.g + b.b) * up.z;
    // What lies in a joint takes no more layers but its own fine dirt.
    if (kind == 1) { float g = grainAt(own > 0.0 ? q + stone * 37 : q, s); g = clamp((g - 0.5) * 1.5 + 0.5, 0.0, 1.0); c += b.rgb * g; h += (g - 0.5) * up.x * 1.6; }
    else if (kind == 2) { float g = tnoise(q, a.z, s) * 0.6 + tnoise(q, a.z * 3.7, s + 1) * 0.4; g = clamp((g - 0.5) * 1.3 + 0.5, 0.0, 1.0); c += b.rgb * g; h += (g - 0.5) * up.x; }
    else if (kind == 3) { if (r1(q, s) > 1.0 - a.z * 2.0 * smoothstep(0.2, 0.8, tnoise(q, 13.0, s + 1))) { c += b.rgb; h += fleck; } }
    else if (kind == 4) {
      float warp = (tnoise(q, e.x * 3.5, s) * 0.8 + tnoise(q, e.x * 11.0, s + 1) * 3.0) * e.y; ivec2 w = q & 1023;
      float v = sin(((float(w.x) + warp) * a.z + float(w.y) * a.w) * ${((2 * Math.PI) / TEX).toFixed(6)});
      if (b.a >= 0.0) { if (abs(v) < b.a * 1.4 && tnoise(q, 23.0, s + 2) > 0.42) { c += b.rgb; h += fleck; } }
      else { c += b.rgb * (v * 0.5 + 0.5); h += v * 0.5 * up.x; }
    } else if (kind == 5) {
      int v = s == 0 ? q.x : q.y, m = int(a.z); vec2 along = s == 0 ? vec2(q.x, q.y) : vec2(q.y, q.x);
      if (b.a < 0.5) v += int(floor((surfNoise(along / vec2(40.0, 31.0), 7) - 0.5) * float(m) * 0.9 + (surfNoise(along / vec2(9.0, 7.0), 8) - 0.5) * 2.0));
      int at = v - fdiv(v, m) * m;
      if (((int(a.w) >> at) & 1) != 0) {
        if (b.a > 0.5) { c = b.rgb; h = -up.y; joint = stop = true; }
        else { float k = smoothstep(0.4, 0.62, surfNoise(along / vec2(11.0, 26.0), 9)); c += b.rgb * k; h += fleck * k; }
      }
    } else if (kind == 6) {
      if (lay.x < 0.5) coursed(q, ivec2(a.zw), lay.z, s, stone, inside, joint); else if (lay.x < 1.5) scattered(q, lay.y, lay.z, s, stone, inside, joint); else mixedSlabs(q, ivec2(a.zw), lay.z, s, stone, inside, joint);
      vec3 r = surfRand(ivec3(stone, s + 11)), r2 = surfRand(ivec3(stone, s + 12)); own = 1.0;
      if (r.x < lay.w * 3.0 * smoothstep(0.35, 0.75, tnoise(t, 40.0, s + 13))) { joint = true; inside = 0.0; }
      if (joint) { c = b.rgb * (0.82 + 0.36 * grainAt(q, s + 14)); h = -up.y * (0.75 + 0.4 * tnoise(q, 3.0, s + 15)); stop = true; }
      else {
        c += b.a * (r.y * 1.3 - 0.15); c = drifted(c, r2 * 2.0 - 1.0, d.xyz * vec3(1.6, 1.0, 0.5));
        float rim = 1.0 - inside; h += (r.y - 0.5) * up.x + up.w * (1.0 - rim * rim) - l5.x * r.z * r.z; c *= 1.0 - 0.16 * rim * rim * rim;
      }
    } else if (kind == 7) {
      int size = int(a.y); bool upright = a.z > 0.5; ivec2 p = upright ? q.yx : q; int row = fdiv(p.y, size), every = max(16, int(a.w)) * 2;
      int x = p.x + int(r1(ivec2(row, 5), 21) * float(every)), k = fdiv(x, every); stone = ivec2(k, row); own = 1.0;
      if (p.y - row * size == 0 || (a.w > 0.0 && x - k * every == 0)) { c = b.rgb; h = -up.y; joint = stop = true; }
      else { vec3 r = surfRand(ivec3(stone, 22)); float grainy = surfNoise(vec2(float(p.x) / 13.0, float(p.y) * 0.9 + r.x * 91.0), 23) * 0.6 + surfNoise(vec2(float(p.x) / 4.0, float(p.y) + r.x * 57.0), 24) * 0.4;
        c = drifted(c, r * 2.0 - 1.0, d.xyz * vec3(1.0, 1.0, 1.0)); c *= 0.9 + 0.2 * grainy; h += (r.y - 0.5) * 0.3 * up.x; }
    } else if (kind == 8) { ivec2 p = q; int board = fdiv(p.x, max(1, int(a.z))); c += b.rgb * surfNoise(vec2(float(p.x) * 0.8, float(p.y) / 9.0 + r1(ivec2(board, 1), s) * 50.0), s + 1); }
    else if (kind == 9) {
      if (tnoise(q, a.z, s) * 0.55 + tnoise(q, a.z * 4.3, s + 1) * 0.45 > a.w - 0.06) { c = b.rgb + (c - base) * e.rgb; h += up.z; leaf *= 0.0; }
    }
  }
  if (own < 0.5) c = drifted(c, vec3(tnoise(t, 37.0, 101), tnoise(t, 23.0, 102), tnoise(t, 51.0, 103)) * 2.0 - 1.0, d.xyz * vec3(0.4, 0.8, 0.6));
  // The look: patches, then what grows or ripples where they left it.
  float bare = 0.0; vec2 m = (vec2(t) + 0.5) / ${TEX.toFixed(1)}; int patches = int(l5.w); float speck = r1(t, 104) - 0.5;
  for (int i = 0; i < patches; i++){
    vec4 a = rcp(code, ${R.patchAt} + i * 3), b = rcp(code, ${R.patchAt + 1} + i * 3), w = rcp(code, ${R.patchAt + 2} + i * 3);
    if ((w.z == 1.0 && !joint) || (w.z == 2.0 && joint)) continue;
    float k = patchBroad(m / a.x, int(a.w)) + patchFine(m / a.x, int(a.w)); if (k < a.y - a.z * 1.6) continue;
    k = smoothstep(a.y - a.z, a.y + a.z, k + speck * a.z * 1.1);
    vec3 fine = w.z == 1.0 || own > 0.5 && b.a < 0.7 ? base * (0.36 * (grainAt(t, 105) - 0.5) + 0.12 * speck) : vec3(0.0);
    c = mix(c, b.rgb + (c - (joint ? c : base)) * b.a + fine, k); h += w.x * k; bare = max(bare, w.y * k);
  }
  vec4 bl = rcp(code, 6);
  if (bl.a > 0.0 && bare < 0.95) {
    float dense = mod(bl.a, 2.0); vec2 b = bladeAt(t, floor(bl.a * 0.5), l5.z, dense * (1.0 - bare));
    if (b.x > 0.0) { c += bl.rgb * (b.x * 1.6 - 0.45) * (1.0 - bare); h += b.y * l5.y; }
    float clump = tnoise(t, 10.0, 98) * 0.55 + tnoise(t, 5.0, 99) * 0.45; clump = smoothstep(0.25, 0.75, clump); // tussocks, dark between
    c += bl.rgb * (clump * 1.3 - 0.75) * (1.0 - bare); h += (clump - 0.5) * 0.7 * l5.y * (1.0 - bare);
  }
  vec4 rp = rcp(code, 7);
  if (rp.x > 0.0) {
    float k = smoothstep(rp.z - 0.12, rp.z + 0.12, patchBroad(m / 5.3, 111) + 0.075);
    if (k > 0.0) {
      int wave = int(rp.x); ivec2 q = t - fdiv2(t, ivec2(wave)) * wave;
      float at = (float(q.x) + 0.5) / rp.x + tnoise(t, 88.0, 112) * 9.0 + tnoise(t, 27.0, 113) * 1.5 + tnoise(t, 9.0, 114) * 0.25, v = fract(at);
      v = v < 0.68 ? v / 0.68 : (1.0 - v) / 0.32; v = smoothstep(0.0, 1.0, v); c += rcp(code, 8).rgb * (v * 2.0 - 1.0) * k; h += (v - 0.5) * rp.y * k;
    }
  }
  gCol = c * (1.0 + clamp(h * 2.6, -0.14, 0.14)); gRise = h; gLeaf = leaf * (1.0 - bare);
}`;
