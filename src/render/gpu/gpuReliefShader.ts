// Shader text for the near ground's relief: painting the map of heights, stones and roots, and how a land pixel looks into it (gpuRelief.ts)
import { SURFACES } from '../../content/surfaces';
import { TEX } from '../materials';
import { SURFACE_MIX, SURFACE_SHADER } from './gpuSurfaces';

/**
 * All numbers live here. The map is `size` texels round (wrapping, `TEX` to the metre) and kept painted `reach` m each way
 * from the eye: `begin` m at once after a jump, then at most `grow` m more a side per frame (so nothing hitches). Heights run from `down` m under
 * the ground's own height to `up` m over it: feet, sprites and blocks stand on the middle. A pixel walks at most `steps`
 * texels into it; depth is gone by `far` m (fading from `near`) and where a pixel covers more than `coarse` texels; the
 * facing (light on the bumps) holds on longer. `shade` texels toward the sun or moon are looked at for the bumps' own
 * shadows, up to `shadeFar` m. `crease` darkens hollows. `snowFills`: how much of the relief full snow smooths over.
 * Stones: `size` texels of the squares that may hold one, its radius and height (cm), `gather` m patches they lie in.
 * Roots: `count` to a tree, half `wide` texels at the trunk and tip, `tall` cm at the trunk.
 */
export const GPU_RELIEF = {
  size: 1024, reach: 28, begin: 8, grow: 2, up: 0.09, down: 0.05, steps: 14, near: 14, far: 26, coarse: [1, 5], shade: 6, shadeFar: 16,
  crease: 0.32, snowFills: 0.7, slope: [0.5, 0.75],
  stones: [{ size: 7, radius: [0.9, 1.7], tall: 3, many: 0.8 }, { size: 19, radius: [2.2, 5.2], tall: 8, many: 1 }], gather: 7,
  roots: { count: 6, wide: [3.4, 0.7], tall: 8.5, reach: 3 },
} as const;
const G = GPU_RELIEF;
export const RELIEF_SPAN = G.up + G.down;
const SPAN = RELIEF_SPAN;
const f = (v: number): string => v.toFixed(4);

/** GLSL: `reliefAt(texel)` (r height, g what stands there: 0 ground, to 0.5 a stone, over it a root, each by its tone; ba facing) and `reliefUp` in metres. */
const READ = `
uniform sampler2D uRelief;
vec4 reliefAt(ivec2 t){ return texelFetch(uRelief, t & ${G.size - 1}, 0); }
float reliefUp(ivec2 t){ return reliefAt(t).r * ${f(SPAN)} - ${f(G.down)}; }`;

/**
 * GLSL for the terrain's fragment shader (after its uniforms and vPos, vRel, vCell, vA). `reliefLook` walks the view ray into the
 * map and sets what the rest of the shader draws: `gPos` (the spot really seen), `gCell` (its cell), `gUp` (its height, m),
 * `gStand` (its stone or root), `gSun` (0 = the bumps beside it keep the sun off) and returns the ground's facing there.
 */
export const RELIEF_SHADER = `${READ}
uniform vec4 uReliefBox; uniform vec3 uSunDir; // the painted part (m): low corner, high corner
vec2 gPos; ivec2 gCell; float gUp = 0.0, gStand = 0.0, gSun = 1.0;
vec3 reliefLook(vec3 n, float d, float texels, float snow){
  gPos = vPos.xy; gCell = vCell;
  vec2 rim = min(vPos.xy - uReliefBox.xy, uReliefBox.zw - vPos.xy);
  float k = (1.0 - smoothstep(${f(G.near)}, ${f(G.far)}, d)) * smoothstep(1.0, 3.0, min(rim.x, rim.y)) * smoothstep(${f(G.slope[0])}, ${f(G.slope[1])}, n.z) * (1.0 - ${f(G.snowFills)} * snow);
  if (k <= 0.004 || uTexOn < 0.5 || uCell > 1.5 || vA > 0.99) return n;
  float drop = -dot(n, vRel) / n.z; if (drop <= 1e-4) return n;
  vec2 run = vRel.xy / drop * 16.0; // texels crossed for each metre the ray sinks toward the ground
  float deep = k * (1.0 - smoothstep(${f(G.coarse[0])}, ${f(G.coarse[1])}, texels));
  deep *= min(1.0, ${f(G.steps - 2)} / ((abs(run.x) + abs(run.y)) * ${f(SPAN)} + 1e-4)); // a flat glance sees shallower bumps, never a cut-off one
  ivec2 c = ivec2(floor(vPos.xy * 16.0));
  if (deep > 0.02) {
    float top = ${f(G.up)} * deep, t = 0.0; vec2 q = vPos.xy * 16.0 - run * top;
    c = ivec2(floor(q)); ivec2 st = ivec2(sign(run)); vec2 td = 1.0 / max(abs(run), vec2(1e-4));
    vec2 tm = vec2(st.x > 0 ? 1.0 - fract(q.x) : fract(q.x), st.y > 0 ? 1.0 - fract(q.y) : fract(q.y)) * td;
    for (int i = 0; i < ${G.steps}; i++){
      float leave = min(tm.x, tm.y);
      if (reliefUp(c) * deep >= top - leave) break; // the ray meets this texel's side or top before it is past it
      if (tm.x < tm.y) { c.x += st.x; tm.x += td.x; } else { c.y += st.y; tm.y += td.y; }
    }
    vec2 p = (vec2(c) + 0.5) / 16.0; ivec2 cell = ivec2(floor((p - uOrigin) / uCell));
    if (texelFetch(uC, cell, 0).a > 0.99) c = ivec2(floor(vPos.xy * 16.0)); else { gPos = p; gCell = cell; }
  }
  vec4 r = reliefAt(c); gStand = r.g;
  float show = k / (1.0 + 0.25 * texels * texels); // past a texel a pixel the facings average out
  gUp = (r.r * ${f(SPAN)} - ${f(G.down)}) * k;
  float low = dot(n, uSunDir) / n.z, flat_ = length(uSunDir.xy); // the light's climb over the ground's own slope
  if (deep > 0.02 && d < ${f(G.shadeFar)} && low > 0.0 && flat_ > 0.02) {
    float rise = low / flat_ / 16.0, over = 0.0; vec2 to = uSunDir.xy / flat_, from = vec2(c) + 0.5; float h = reliefUp(c);
    for (int i = 1; i <= ${G.shade}; i++) over = max(over, reliefUp(ivec2(floor(from + to * float(i)))) - h - rise * float(i));
    gSun = 1.0 - smoothstep(0.002, 0.016, over) * min(1.0, 2.0 * deep) * (1.0 - smoothstep(${f(G.shadeFar * 0.6)}, ${f(G.shadeFar)}, d));
  }
  return normalize(n / n.z + vec3((r.ba * 2.0 - 254.0 / 255.0) * 2.0 * show, 0.0));
}
// Stones and roots over the ground's own colour, and the dark of its hollows.
vec3 reliefColour(vec3 base, float k){
  base *= 1.0 - ${f(G.crease)} * smoothstep(0.0, -${f(G.down)}, gUp);
  if (gStand <= 0.0) return base;
  float speck = surfRand(ivec3(ivec2(floor(gPos * 16.0)), 47)).x - 0.5;
  bool root = gStand > 0.5; float tone = fract(gStand * 2.0) - 0.5;
  vec3 own = (root ? ROOT_COL : STONE_COL) * (1.0 + 0.45 * tone + 0.22 * speck);
  return mix(base, mix(own, base, 0.22), k); // a little of the land it lies in
}`
  .replace('STONE_COL', rgb(SURFACES.rock?.base ?? [118, 114, 108], 1.65))
  .replace('ROOT_COL', rgb(SURFACES.wood?.base ?? [116, 78, 46], 1.1));

function rgb(c: readonly number[], k = 1): string {
  return `vec3(${c.map((v) => ((v * k) / 255).toFixed(3)).join(', ')})`;
}

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const stones = G.stones.map((s, i) => `
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    ivec2 g = ivec2(floor(t / ${f(s.size)})) + ivec2(i, j); vec3 r = surfRand(ivec3(g, ${60 + i * 2})), s = surfRand(ivec3(g, ${61 + i * 2}));
    vec2 at = (vec2(g) + 0.2 + 0.6 * r.xy) * ${f(s.size)}; float many = howAt(ivec2(floor(at / 16.0))).g;
    if (r.z >= many * ${f(s.many)} * (0.12 + 1.6 * smoothstep(0.42, 0.68, surfNoise(at / ${f(G.gather * 16)}, 66)))) continue;
    float big = mix(${f(s.radius[0])}, ${f(s.radius[1])}, s.x * s.x), an = s.y * 3.1416; vec2 q = t - at;
    q = vec2(q.x * cos(an) + q.y * sin(an), (q.y * cos(an) - q.x * sin(an)) * (1.15 + 0.6 * s.z)) / big; float e = dot(q, q);
    if (e < 1.0) { float up = ${f(s.tall / 100)} * (0.45 + 0.55 * s.x) * sqrt(1.0 - e) ; if (up > h) { h = up; stand = 0.02 + 0.46 * s.z; } }
    else if (e < 2.2) sunk = max(sunk, (2.2 - e) * 0.008 * step(${f(1.5)}, big)); // it has settled into the ground round it
  }`).join('');

const FS = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
${SURFACE_SHADER}
uniform usampler2D uCode; uniform sampler2D uRise, uHow; uniform ivec2 uAt, uBox; // uAt: the level's first cell; uBox: the painted square's first texel, so world texel = uBox + pixel
layout(location = 0) out vec4 o;
int codeAt(ivec2 cell){ return int(texelFetch(uCode, clamp(cell - uAt, ivec2(0), textureSize(uCode, 0) - 1), 0).r); }
// A cell's ground: spins (r), how many stones (g) and how much of a root (b) show in it, the reach of its own tree's roots (a).
vec4 howAt(ivec2 cell){ return texelFetch(uHow, ivec2(codeAt(cell), 0), 0); }
float riseAt(ivec2 cell, ivec2 p){
  int k = codeAt(cell); if (k == 255) return 0.0;
  if (texelFetch(uHow, ivec2(k, 0), 0).r > 0.5) p = surfSpin(p, ivec3(cell, 0));
  return texelFetch(uRise, ivec2(k % 16, k / 16) * ${TEX} + p, 0).r * ${f(SPAN)} - ${f(G.down)};
}
float groundRise(ivec2 tx, out float stand){
  ivec2 c = tx >> 4, p = tx & ${TEX - 1}; vec2 t = vec2(tx) + 0.5, fr = (vec2(p) + 0.5) / ${f(TEX)};
  float g = riseAt(c, p); vec2 w = edgeLean(fr, vec2(${f(TEX)}), ${SURFACE_MIX.blend.toFixed(1)}); // neighbours meet as their pictures do
  if (w.x + w.y > 0.0) {
    ivec2 s = ivec2(fr.x < 0.5 ? -1 : 1, fr.y < 0.5 ? -1 : 1);
    g = mix(mix(g, riseAt(c + ivec2(s.x, 0), p), w.x), mix(riseAt(c + ivec2(0, s.y), p), riseAt(c + s, p), w.x), w.y);
  }
  float h = 0.0, sunk = 0.0; stand = 0.0;${stones}
  // Roots run out from the trees that stand near, winding, thinning, dipping under and out again.
  float bare = howAt(c).b;
  if (bare > 0.0) for (int j = -${G.roots.reach}; j <= ${G.roots.reach}; j++) for (int i = -${G.roots.reach}; i <= ${G.roots.reach}; i++){
    ivec2 tree = c + ivec2(i, j); float far = howAt(tree).a * ${f(G.roots.reach * 16)}; if (far <= 0.0) continue;
    vec2 q = t - (vec2(tree) + 0.5) * 16.0; float r = length(q); if (r >= far) continue;
    float an = atan(q.y, q.x);
    for (int k = 0; k < ${G.roots.count}; k++){
      vec3 s = surfRand(ivec3(tree, 70 + k)); float len = far * (0.45 + 0.55 * s.y), a = r / len; if (a >= 1.0) continue;
      float at = 6.2832 * (float(k) + 0.8 * s.x) / ${f(G.roots.count)} + 0.3 * sin(r * 0.13 + s.z * 6.3) + 0.16 * sin(r * 0.31 + s.x * 6.3);
      float off = abs(fract((an - at) / 6.2832 + 0.5) - 0.5) * 6.2832 * r / mix(${f(G.roots.wide[0])}, ${f(G.roots.wide[1])}, sqrt(a));
      if (off >= 1.0) continue;
      float up = bare * ${f(G.roots.tall / 100)} * sqrt(1.0 - off * off) * (1.0 - 0.7 * a) * (0.72 + 0.28 * sin(r * 0.21 + s.z * 9.0)) - 0.012;
      if (up > h) { h = up; stand = 0.53 + 0.44 * s.z; }
    }
  }
  if (h <= max(g, 0.0) * 0.5) { stand = 0.0; return g - sunk; }
  return max(g * 0.4, 0.0) + h;
}
void main(){
  ivec2 tx = uBox + ivec2(gl_FragCoord.xy) - (uBox & ${G.size - 1}); // the wrapping map's own pixel back to the world's
  float h[5], stand = 0.0, st;
  for (int i = 0; i < 5; i++){ h[i] = groundRise(tx + ivec2(i == 1 ? 1 : i == 2 ? -1 : 0, i == 3 ? 1 : i == 4 ? -1 : 0), st); if (i == 0) stand = st; }
  vec2 lean = vec2(h[2] - h[1], h[4] - h[3]) * ${f(TEX / 2)}; // metres risen a metre, falling away
  o = vec4((h[0] + ${f(G.down)}) / ${f(SPAN)}, stand, clamp(lean / 2.0, -1.0, 1.0) * (127.0 / 255.0) + 127.0 / 255.0);
}`;

/** The painting of the map (the shader lab draws with it too). */
export const RELIEF_PAINT = { vs: VS, fs: FS };
