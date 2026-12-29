// The near ground's own picture: land from the maps laid out over the world (gpuGroundPaint), water's from its surface, drifting with its flow
import { GPU_RELIEF } from './gpuReliefShader';
import { SURFACE_MIX } from './gpuSurfaces';
import { SWAY_GROUND } from './gpuSway';

/** Halvings of detail the ground's maps keep: down to one texel a metre near, and as far out. */
export const GROUND_LODS = 4;

/** GLSL, after NOISE_SHADER. */
export const LAND_PATCHES = `// Soft patches across the world (lighter/darker, warmer/cooler) so one surface never repeats the same; gone far away.
vec3 landPatches(vec3 col, vec2 p, float dist){
  float k = 1.0 - smoothstep(${SURFACE_MIX.patchFade[0].toFixed(1)}, ${SURFACE_MIX.patchFade[1].toFixed(1)}, dist); if (k <= 0.0) return col; p /= ${SURFACE_MIX.patchSize.toFixed(1)};
  float s = shNoise(p, 1) * 0.65 + shNoise(p * 2.7, 2) * 0.35, w = shNoise(p * 0.6, 3);
  return col * (1.0 + (s - 0.5) * ${(2 * SURFACE_MIX.patchShade).toFixed(3)} * k) * (1.0 + (w - 0.5) * ${(2 * SURFACE_MIX.patchWarm).toFixed(3)} * k * vec3(1.0, 0.3, -1.0));
}
`;

/**
 * GLSL for the terrain fragment shader, after its uniforms (uCode, uOrigin, uCell, uTexFade) and inputs (vPos, vFlow,
 * vA: the triangle's own cell) and the relief's (gPos, gCell: the spot seen) and the surface, state and water shaders. `terrainPicture` mixes the tiles' picture into the far colour by distance.
 */
export const TERRAIN_PICTURE = `${SWAY_GROUND}
int codeNear(ivec2 c){ return int(texelFetch(uCode, clamp(c, ivec2(0), textureSize(uCode, 0) - 1), 0).r); }
// A water cell's picture at this texel, drifted for that cell (this one's own where the cell is land).
vec3 floorAt(ivec2 c, uint own, vec2 uv){ int k = codeNear(c);
  return surf(k == 255 || rcp(k, 3).w != 2.0 ? int(own) : k, false, uv, ivec3(ivec2(floor(uOrigin / uCell + 0.5)) + c, 0)); }
// Water's picture at texture spot tuv in cell ci: every two water cells meet by the one edge rule (edgeLean),
// so each one's colour drift fades into the next.
vec3 groundTex(vec2 tuv, ivec2 ci, uint code, vec2 f){
  vec3 t = floorAt(ci, code, tuv);
  vec2 w = edgeLean(f, vec2(uCell * 16.0), ${SURFACE_MIX.blend.toFixed(1)});
  if (w.x + w.y > 0.0) {
    ivec2 s = ivec2(f.x < 0.5 ? -1 : 1, f.y < 0.5 ? -1 : 1);
    t = mix(mix(t, floorAt(ci + ivec2(s.x, 0), code, tuv), w.x), mix(floorAt(ci + ivec2(0, s.y), code, tuv), floorAt(ci + s, code, tuv), w.x), w.y);
  }
  return t;
}
uniform sampler2D uSheet, uWide; uniform vec4 uWideBox; // the ground laid out over the world: every texel near, every other farther out (gpuGround)
vec4 sheetAt(sampler2D s, ivec2 t, int lod){ t &= ${GPU_RELIEF.size - 1}; vec4 a = texelFetch(s, t >> lod, lod); return surfLodT > 0.0 && lod < ${GROUND_LODS} ? mix(a, texelFetch(s, t >> (lod + 1), lod + 1), surfLodT) : a; }
float inBox(vec4 box, float over){ vec2 r = min(gPos - box.xy, box.zw - gPos); return smoothstep(0.5, over, min(r.x, r.y)); }
int codeAt(ivec2 cell){ return int(texelFetch(uCode, clamp(cell - ivec2(uOrigin), ivec2(0), textureSize(uCode, 0) - 1), 0).r); }
// How much of the bank shows through the water's edge at place f in cell ci: ragged, a hand wide.
float bankAt(ivec2 ci, vec2 f){
  vec2 w = edgeLean(f, vec2(uCell * 16.0), ${SURFACE_MIX.blend.toFixed(1)}); if (w.x + w.y <= 0.0) return 0.0;
  ivec2 s = ivec2(f.x < 0.5 ? -1 : 1, f.y < 0.5 ? -1 : 1);
  float k = mix(loose(codeNear(ci + ivec2(s.x, 0))) ? w.x : 0.0, mix(loose(codeNear(ci + ivec2(0, s.y))) ? 1.0 : 0.0, loose(codeNear(ci + s)) ? 1.0 : 0.0, w.x), w.y);
  return k <= 0.0 ? 0.0 : smoothstep(0.3, 0.75, k * 2.0 + (tnoise(ivec2(floor(gPos * 16.0)), 5.0, 39) - 0.5) * 1.2 * min(1.0, k * 8.0));
}
// The land's colour here, of its own place in the world: from the near map, the wide one, or its patches alone past both.
vec3 landPicture(int code){
  float a = inBox(uReliefBox, 3.0), b = a < 1.0 ? inBox(uWideBox, 5.0) : 0.0; vec4 c = vec4(0.0); ivec2 t = ivec2(floor(gPos * 16.0));
  if (a > 0.0) c = sheetAt(uSheet, t, surfLod);
  if (b > 0.0) { vec4 w = surfLod > 0 ? sheetAt(uWide, t >> 1, surfLod - 1) : texelFetch(uWide, (t >> 1) & ${GPU_RELIEF.size - 1}, 0); c = a > 0.0 ? mix(w, c, a) : w; }
  if (a <= 0.0 && b < 1.0) {
    ivec2 n = ivec2(floor((gPos + (vec2(shNoise(gPos * 1.3, 31), shNoise(gPos * 1.3, 32)) - 0.5) * 1.6 - uOrigin) / uCell)); int k = n == gCell ? code : codeNear(n);
    if (k == 255 || rcp(k, 3).w == 2.0) k = code;
    vec4 far = groundFar(k, gPos, surfAt(k * 2, ivec2(0), ${SURFACE_MIX.lods}).rgb, float(surfLod) + surfLodT); c = mix(far, c, b);
  }
  // What grows turns with the year, by its own kind: this tile's, or that of the one it crept in from
  if (c.a > 0.01) {
    int row = surfTurn(uCell == 1.0 ? whose(t) : code); if (row > 0) c.rgb *= mix(vec3(1.0), yrTurn(row, surfLand).rgb, c.a);
  }
  surfKind(code);
  vec3 tr = trackAt(gPos);
  return c.rgb * (1.0 + grassWave(vPos.xy) * surfWaveOf(code) * c.a * (1.0 - max(tr.y, tr.z))); // trodden blades lie still
}
${LAND_PATCHES}vec3 terrainPicture(vec3 base, float d){
  // The triangle's own cell (gCell, unless the relief moved the spot), so a steep face over a cell edge never takes its neighbour's picture.
  vec2 uv = gPos * 16.0, cf = ((floor(uv) + 0.5) / 16.0 - uOrigin) / uCell, f = clamp(cf - vec2(gCell), 0.0, 1.0);
  ivec2 ci = gCell; uint code = texelFetch(uCode, ci, 0).r;
  if (code != 255u) {
    // Water's picture drifts with the flow in two phases (gpuWater), so it never smears into streaks (still water too:
    // the phases' jump is the same everywhere, so lakes and rivers meet without a seam).
    vec3 t;
    if (vA > 0.99) {
      vec2 sw = waterSway(vPos.xy); float fw = flowWeight();
      float bank = uCell == 1.0 ? bankAt(ci, f) : 0.0; vec3 land = bank > 0.0 ? landPicture(whose(ivec2(floor(gPos * 16.0)))) : vec3(0.0);
      t = groundTex(uv - (flowShift(vFlow, 0.0) + sw) * 16.0, ci, code, f) * fw + groundTex(uv - (flowShift(vFlow, 0.5) + sw) * 16.0, ci, code, f) * (1.0 - fw); t = mix(t, land, bank);
    } else t = landPicture(int(code));
    base = mix(t, base, smoothstep(uTexFade.x, uTexFade.y, d));
  }
  return base;
}`;
