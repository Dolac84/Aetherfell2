// The near ground's own picture: each tile's surface, neighbours blended at their edges, water's drifting with its flow.
import { SURFACE_MIX } from './gpuSurfaces';
import { SWAY_GROUND } from './gpuSway';

/**
 * GLSL for the terrain fragment shader, after its uniforms (uCode, uOrigin, uCell, uTexFade) and inputs (vPos, vFlow,
 * vA: the triangle's own cell) and the relief's (gPos, gCell: the spot seen) and the surface, state and water shaders. `terrainPicture` mixes the tiles' picture into the far colour by distance.
 */
export const TERRAIN_PICTURE = `${SWAY_GROUND}
// A cell's floor at this texel, drifted for that cell (this tile's surface if the cell is colour only).
vec3 floorAt(ivec2 c, uint own, vec2 uv){ uint k = texelFetch(uCode, clamp(c, ivec2(0), textureSize(uCode, 0) - 1), 0).r;
  return surf(int(k == 255u ? own : k), false, uv, ivec3(ivec2(floor(uOrigin / uCell + 0.5)) + c, 0)); }
// The ground's picture at texture spot tuv in cell ci: every two neighbour tiles meet by the one edge rule (edgeLean),
// same kind too, so each tile's colour drift fades into the next.
vec3 groundTex(vec2 tuv, ivec2 ci, uint code, vec2 f){
  vec3 t = floorAt(ci, code, tuv);
  vec2 w = edgeLean(f, vec2(uCell * 16.0), ${SURFACE_MIX.blend.toFixed(1)});
  if (w.x + w.y > 0.0) {
    ivec2 s = ivec2(f.x < 0.5 ? -1 : 1, f.y < 0.5 ? -1 : 1);
    t = mix(mix(t, floorAt(ci + ivec2(s.x, 0), code, tuv), w.x), mix(floorAt(ci + ivec2(0, s.y), code, tuv), floorAt(ci + s, code, tuv), w.x), w.y);
  }
  return t;
}
vec3 terrainPicture(vec3 base, float d){
  // The triangle's own cell (gCell, unless the relief moved the spot), so a steep face over a cell edge never takes its neighbour's picture.
  vec2 uv = gPos * 16.0, cf = ((floor(uv) + 0.5) / 16.0 - uOrigin) / uCell, f = clamp(cf - vec2(gCell), 0.0, 1.0);
  ivec2 ci = gCell; uint code = texelFetch(uCode, ci, 0).r;
  if (code != 255u) {
    // Water's picture drifts with the flow in two phases (gpuWater), so it never smears into streaks (still water too:
    // the phases' jump is the same everywhere, so lakes and rivers meet without a seam).
    vec3 t;
    if (vA > 0.99) {
      vec2 sw = waterSway(vPos.xy); float fw = flowWeight();
      t = groundTex(uv - (flowShift(vFlow, 0.0) + sw) * 16.0, ci, code, f) * fw + groundTex(uv - (flowShift(vFlow, 0.5) + sw) * 16.0, ci, code, f) * (1.0 - fw);
    } else t = groundTex(uv, ci, code, f) * (1.0 + grassWave(vPos.xy) * surfWaveOf(int(code)) * (1.0 - trackAt(gPos).y)); // trodden blades lie still
    base = mix(t, base, smoothstep(uTexFade.x, uTexFade.y, d));
  }
  return base;
}`;
