// Shader text for sheets: how a wall, floor or any 3D cell's face finds its texels (never the same twice in a row) and how a look sinks into their depth
import { RECIPE } from './gpuGroundRecipe';
import { SHEET } from './gpuGroundShader';
import { CUT } from './gpuSheetCut';
import { SHEET_ROW } from './gpuSurfaces';

/**
 * All numbers live here. `span`: metres from the highest to the lowest a sheet can hold. A look walks at most `steps` texels into it;
 * depth fades out between `near` and `far` m and where a pixel covers more than `coarse` texels; the facing (light on the bumps) holds on longer.
 * `shade` texels toward the sun or moon are looked at for the bumps' own shadows, up to `shadeFar` m. `crease` darkens hollows `creaseAt` m deep.
 * `ragged`: texels a loose surface creeps over its loose neighbour. `block`: texels (a power of two) before a surface with no courses takes another part of its sheet.
 * `lods`: halvings of detail. `noise`: size of the noise picture (its red a plain grain, its green soft blots `blot` of its texels wide, for the patches).
 */
export const GPU_SHEET = { span: 0.1, steps: 9, near: 12, far: 24, coarse: [0.8, 3], shade: 4, shadeFar: 11, crease: 0.3, creaseAt: 0.05, ragged: 3, block: 128, lods: 6, noise: 512, blot: 8 } as const;
const G = GPU_SHEET;
const R = RECIPE;
const S = SHEET;
const RUN = Math.log2(S.run);
const f = (v: number): string => v.toFixed(4);

/**
 * GLSL (after SURFACE_SHADER). `sheetFace` measures a face in texels along two ways of its own, `T` (level) and `B` (down it, or south on the flat):
 * whole ones (`at`) apart from the rest (`uv`), since a ship's cells lie 60 km out; `key` differs from face to face, the same all over one flat face.
 * `sheetBegin` picks the sheet, `sheet` gives its colour there and sets what the pixel shows: `shN` its facing, `shSun` (0 = its own bumps keep the sun off),
 * `shAt` the texel really seen.
 */
export const SHEET_SHADER = `
uniform highp sampler2DArray uSheet, uSheetUp; uniform highp sampler2D uRecipe; uniform sampler2D uNoise; uniform vec3 uSunDir;
vec4 rcp(int layer, int row){ return texelFetch(uRecipe, ivec2(layer, row), 0); }
// Soft noise with a value at every whole number, one fetch.
float shNoise(vec2 p, int salt){ vec2 i = floor(p), k = p - i; k = k * k * (3.0 - 2.0 * k); return textureLod(uNoise, (i + vec2(salt * 37, salt * 71) + k + 0.5) / ${G.noise}.0, 0.0).r; }
vec3 shN; float shSun = 1.0; ivec2 shAt;
int shLayer = 0, shHb = 0, shUnit = 0, shFlags = 0, shKey = 0, shRow, shRun, shShift, shPick; float shUneven = 0.0; ivec2 shOff;
void sheetFace(vec3 n, ivec3 o, vec3 p, out ivec2 at, out vec2 uv, out vec3 T, out vec3 B, out int key){
  vec3 w = vec3(o) + p; float s = length(n.xy);
  if (abs(n.z) > 0.6 && s < 0.17) { T = vec3(1.0, 0.0, 0.0); B = vec3(0.0, 1.0, 0.0); at = o.xy * 16; uv = p.xy * 16.0; key = int(floor(w.z * 16.0 + 0.5)) * 2 + (n.z > 0.0 ? 1 : 0); return; }
  if (abs(n.z) > 0.6) { vec2 h = n.xy / s; T = vec3(-h.y, h.x, 0.0); B = vec3(h * n.z, -s); at = ivec2(0); uv = vec2(dot(T.xy, w.xy), dot(h, w.xy) / n.z) * 16.0; key = 11; return; }
  bool x = abs(n.x) > abs(n.y); T = vec3(-n.y, n.x, 0.0) * (x ? n.x : -n.y) / (s * s); B = vec3(n.xy * n.z / s, -s);
  at = ivec2((x ? o.y : o.x) * 16, 0); uv = vec2((x ? p.y : p.x) * 16.0, -w.z * 16.0 / s); vec2 a = abs(n.xy);
  key = max(a.x, a.y) > 0.999 ? int(floor((x ? w.x : w.y) * 16.0 + 0.5)) * 4 + (x ? 2 : 0) + (n.x + n.y > 0.0 ? 1 : 0) : 13;
}
// Where a face lies in the world's patches (m): on round a corner, never drawn out thin.
vec2 sheetPatch(vec3 n, vec3 T, vec3 w){ return abs(n.z) > 0.6 ? w.xy : vec2(dot(T, w) + dot(n.xy, w.xy), w.z); }
ivec4 sheetCut(int mat, bool wall){ int idx = mat * 2 + (wall ? 1 : 0); return ivec4(texelFetch(uSurf, ivec2(idx & 255, ${SHEET_ROW} + (idx >> 8)), 0) * 255.0 + 0.5); }
bool sheetLoose(ivec4 cut){ return (cut.g & 15) == 0 && (cut.b & ${CUT.whole}) == 0; }
void sheetBegin(int mat, bool wall, int key, vec2 uv){
  ivec4 c = sheetCut(mat, wall); shLayer = c.r; shHb = c.g & 15; shUnit = c.g >> 4; shFlags = c.b; shUneven = float(c.a) / 255.0; shKey = key; shRow = shRun = 1 << 30;
  if (shHb > 0) return;
  ivec2 b = ivec2(0); if ((shFlags & ${CUT.whole}) == 0) { uv = floor(uv); b = ivec2(floor((uv + (vec2(shNoise(uv / 5.0, 1), shNoise(uv / 5.0, 2)) - 0.5) * 22.0) / ${f(G.block)})); }
  shOff = ivec2(surfRand(ivec3(b, key)).xy * ${S.size}.0);
}
// The sheet's texel for texel t of the face. Each course (or board, or storey of a frame) takes any other of its kind, every ${S.run} texels a new one, slid along by whole stones.
ivec2 sheetTexel(ivec2 t, int hb){
  if (hb == 0) return (t + shOff) & ${S.size - 1};
  bool up = (shFlags & ${CUT.upright}) != 0; if (up) t = t.yx;
  int row = t.y >> hb;
  if (row != shRow) { shRow = row; shRun = 1 << 30; shShift = (int(surfRand(ivec3(row, shKey, 3)).x * 64.0) << shUnit) + ((shFlags & ${CUT.bond}) != 0 && (row & 1) != 0 ? (1 << shUnit) >> 1 : 0); }
  int x = t.x + shShift, run = x >> ${RUN};
  if (run != shRun) { shRun = run; vec3 r = surfRand(ivec3(run, row, shKey)); shPick = ((int(r.x * ${S.size}.0) >> hb) << hb) | (int(r.y * ${S.size / S.run}.0) << 12); }
  ivec2 q = ivec2((x & ${S.run - 1}) | ((shPick >> 12) << ${RUN}), (shPick & 4095) | (t.y & ((1 << hb) - 1)));
  return up ? q.yx : q;
}
vec4 shUp(ivec2 t){ return texelFetch(uSheetUp, ivec3(sheetTexel(t, shHb), shLayer), 0); }
// Its colour (after sheetBegin). 'w0': where in the world, 'd' the look, 'far' m away, 'texels' to a pixel, 'sun' the way it stands (0 = none here).
vec3 sheet(int mat, bool wall, ivec2 at, vec2 uv, vec3 w0, vec3 T, vec3 B, vec3 n, vec3 d, float far, float texels, vec3 sun){
  int idx = mat * 2 + (wall ? 1 : 0), layer = shLayer; bool upright = (shFlags & ${CUT.upright}) != 0;
  if (shUneven > 0.0) { vec2 q = (vec2(at) + floor(uv)) / 13.0; float w = (shNoise(q, 5) - 0.5) * 3.4 * shUneven; if (upright) uv.x += floor(w + 0.5); else uv.y += floor(w + 0.5); }
  ivec2 c = at + ivec2(floor(uv)); shN = n; shSun = 1.0;
  float k = 1.0 - smoothstep(${f(G.near)}, ${f(G.far)}, far), deep = 0.0; vec4 up = vec4(1.0, 1.0, 0.5, 0.5);
  if (k > 0.004 && texels < 4.0) {
    float drop = max(-dot(n, d), 1e-3); vec2 run = vec2(dot(T, d), dot(B, d)) / drop * 16.0; // texels crossed for each metre sunk
    deep = ${f(G.span)} * k * (1.0 - smoothstep(${f(G.coarse[0])}, ${f(G.coarse[1])}, texels));
    deep *= min(1.0, ${f(G.steps - 1.5)} / ((abs(run.x) + abs(run.y)) * ${f(G.span)} + 1e-4)); // a flat glance sees shallower bumps, never a cut-off one
    up = shUp(c);
    if (deep > 0.004) {
      ivec2 st = ivec2(sign(run)); vec2 fr = fract(uv), td = 1.0 / max(abs(run), vec2(1e-4)), tm = vec2(st.x > 0 ? 1.0 - fr.x : fr.x, st.y > 0 ? 1.0 - fr.y : fr.y) * td;
      for (int i = 0; i < ${G.steps}; i++){
        if ((1.0 - up.r) * deep <= min(tm.x, tm.y)) break; // the look meets this texel's side or top before it is past it
        if (tm.x < tm.y) { c.x += st.x; tm.x += td.x; } else { c.y += st.y; tm.y += td.y; }
        up = shUp(c);
      }
    }
    float show = k / (1.0 + 0.25 * texels * texels); vec2 lean = (up.ba * 2.0 - 254.0 / 255.0) * 2.0 * show; // past a texel a pixel the facings average out
    lean *= min(1.0, 1.3 / (length(lean) + 1e-3)); shN = normalize(n + T * lean.x + B * lean.y);
    float low = dot(n, sun); vec2 to = vec2(dot(T, sun), dot(B, sun)); float flat_ = length(to);
    if (deep > 0.004 && far < ${f(G.shadeFar)} && low > 0.02 && flat_ > 0.05) {
      float rise = low / flat_ / 16.0, over = 0.0; to /= flat_; vec2 from = vec2(c) + 0.5;
      for (int i = 1; i <= ${G.shade}; i++) over = max(over, (shUp(ivec2(floor(from + to * float(i)))).r - up.r) * ${f(G.span)} - rise * float(i));
      shSun = 1.0 - smoothstep(0.002, 0.014, over) * min(1.0, 25.0 * deep) * (1.0 - smoothstep(${f(G.shadeFar * 0.6)}, ${f(G.shadeFar)}, far));
    }
  }
  shAt = c;
  int lod = surfLod; if (lod > shHb) shRow = 1 << 30;
  ivec2 s = sheetTexel(c, shHb == 0 ? 0 : max(shHb, lod)); vec4 t = texelFetch(uSheet, ivec3(s >> lod, layer), lod);
  if (surfLodT > 0.0) t = mix(t, texelFetch(uSheet, ivec3(s >> (lod + 1), layer), lod + 1), surfLodT);
  vec4 bd = rcp(layer, 0), l5 = rcp(layer, 5); vec3 col = t.rgb, base = bd.rgb; float joint = mix(0.25, step(up.g, 0.002), k);
  // The surface's patches, laid over the world itself: the same from any distance.
  vec2 p = (vec2(c - at) + 0.5 - uv) / 16.0; p = sheetPatch(n, T, w0 + T * p.x + B * p.y); int many = int(l5.w); float speck = texelFetch(uNoise, c & ${G.noise - 1}, 0).r - 0.5;
  for (int i = 0; i < many; i++){
    vec4 a = rcp(layer, ${R.patchAt} + i * 3); vec2 m = p / a.x; int salt = int(a.w); float v = textureLod(uNoise, m * ${f(G.blot / G.noise)} + vec2(salt * 37, salt * 71) / 128.0, 0.0).g;
    v = smoothstep(a.y - a.z, a.y + a.z, v + speck * a.z * 1.1); if (v <= 0.0) continue;
    vec4 b = rcp(layer, ${R.patchAt + 1} + i * 3), w = rcp(layer, ${R.patchAt + 2} + i * 3);
    v *= (w.z == 1.0 ? joint : w.z == 2.0 ? 1.0 - joint : 1.0 - 0.75 * joint);
    col = mix(col, b.rgb + (col - base) * b.a + (b.a < 0.7 ? base * 0.2 * speck : vec3(0.0)), v);
  }
  col = max(col, vec3(0.0)) * (1.0 - ${f(G.crease)} * min(1.0, (1.0 - up.r) * ${f(G.span / G.creaseAt)}) * k);
  if (surfGloss < 0.0) surfGloss = surfGlossOf(mat, wall);
  surfShine = max(surfShine, surfShineOf(idx));
  int turn = surfTurnOf(idx); if (turn > 0) col *= mix(vec3(1.0), yrTurn(turn, surfLand).rgb, t.a);
  return col;
}`;
