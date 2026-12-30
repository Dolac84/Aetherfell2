// Shader text for the near ground's relief: how a land pixel looks into the map of heights, stones and roots (painted by gpuGroundPaint.ts)

/**
 * All numbers live here. The maps are `size` texels round and wrap. `maps`: the near one holds every texel, the wide one every
 * other (`step`); each is kept painted `reach` m each way from the eye, `begin` m at once after a jump, then at most `grow` m
 * more a side per frame (so nothing hitches), and moves on every `stride` m. Heights run from `down` m under
 * the ground's own height to `up` m over it: feet, sprites and blocks stand on the middle. A pixel walks at most `steps`
 * texels into it; depth is gone by `far` m (fading from `near`) and where a pixel covers more than `coarse` texels; the
 * facing (light on the bumps) holds on longer. `shade` texels toward the sun or moon are looked at for the bumps' own
 * shadows, up to `shadeFar` m. `crease` darkens hollows. `snowFills`: how much of the relief full snow smooths over.
 * Stones: `size` texels of the squares that may hold one, its radius and height (cm), `gather` m patches they lie in.
 * Roots: `count` to a tree, half `wide` texels at the trunk and tip, `tall` cm at the trunk.
 */
export const GPU_RELIEF = {
  size: 1024, maps: { near: { step: 1, reach: 28, begin: 8, grow: 2, stride: 2 }, wide: { step: 2, reach: 48, begin: 16, grow: 4, stride: 4 } }, up: 0.09, down: 0.05, steps: 14, near: 14, far: 26, coarse: [1, 5], shade: 6, shadeFar: 16,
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
// The dark of the ground's hollows.
vec3 reliefColour(vec3 base){ return base * (1.0 - ${f(G.crease)} * smoothstep(0.0, -${f(G.down)}, gUp)); }`;
