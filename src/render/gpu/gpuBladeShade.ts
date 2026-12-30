// Shader text for where standing grass meets the ground: the ground's own colour at a blade's foot, and how dark both lie in the grass's shade
import { BLADES as B, bladeShade } from '../../content/tallGrass';
import { TILES } from '../../content/tiles';
import { MATTER_STATES } from '../../content/matterStates';
import { SHOWN_STATES } from '../../types';
import { LOOKS, STATE_LAYERS } from '../stateLooks';
import { NOISE_SHADER } from './gpuNoise';
import { BARED } from './gpuStates';
import { GPU_RELIEF } from './gpuReliefShader';
import { GROUND_LODS, LAND_PATCHES } from './gpuTerrainPicture';

const f = (v: number): string => v.toFixed(4);

/** GLSL: ground of colour `c` this deep in standing grass (0..1), `d` m from the eye. Pale ground throws light back in under it. */
export const GRASS_SHADE = `
vec3 underGrass(vec3 c, float deep, float d){ float l = dot(c, vec3(0.3, 0.6, 0.1)); return c * (1.0 - ${f(B.shade.most)} * deep * pow(min(1.0, ${f(B.full)} / max(d, 0.01)), ${f(B.shade.fall)}) * clamp((${f(B.range)} - d) / ${f(B.rim)}, 0.0, 1.0) * (1.0 - ${f(B.shade.pale)} * l * l)); }`;

/** GLSL for the land's vertex shader: how deep in standing grass a corner of its cells is (needs uCode). */
export const GRASS_DEEP = `
float standsOn(ivec2 c){ int k = int(texelFetch(uCode, clamp(c, ivec2(0), textureSize(uCode, 0) - 1), 0).r); return ${Object.values(TILES).filter((t) => t.blades !== undefined).map((t) => `k == ${t.code} ? ${f(bladeShade(t.code))} : `).join('')}0.0; }
float grassDeep(ivec2 v){ return 0.25 * (standsOn(v - 1) + standsOn(v - ivec2(1, 0)) + standsOn(v - ivec2(0, 1)) + standsOn(v)); }`;

/** What each state does to the colour under it, written out (a state that only glows does nothing). */
const STATES = SHOWN_STATES.map((id, i) => {
  const vec = (a: ArrayLike<number>, from: number): string => `vec3(${[0, 1, 2].map((k) => f(a[from + k] ?? 1)).join(', ')})`;
  const cover = LOOKS.cover[i * 4 + 3] ?? 0;
  const does = [cover > 0 ? `c = mix(c, ${vec(LOOKS.cover, i * 4)}, w * ${f(cover)});` : '', MATTER_STATES[id].shade ? `c *= mix(vec3(1.0), ${vec(LOOKS.shade, i * 3)}, w);` : ''].join(' ').trim();
  if (!does) return '';
  return `  w = min(1.0, s${i >> 2}[${i & 3}] + uRainWet * ${f(LOOKS.rain[i] ?? 0)}${MATTER_STATES[id].season ? ' + lie' : ''}); ${does}\n`;
}).join('');

/**
 * GLSL for a vertex shader, after YEAR_SHADER (GpuTerrain.bindUnder): the ground's colour at a texel of it as the land's own
 * shader draws it there: painted map, year, soft patches, and what lies on it. `far` where no map reaches; `wide`: texels to a screen pixel.
 */
export const GROUND_UNDER = `
precision highp sampler2DArray;
${NOISE_SHADER}
${LAND_PATCHES}
uniform sampler2D uSheet, uWide; uniform vec4 uReliefBox, uWideBox; uniform sampler2DArray uState; uniform vec2 uStateAt; uniform float uRainWet;
bool within(vec4 box, vec2 p){ return all(greaterThan(p, box.xy + 0.5)) && all(lessThan(p, box.zw - 0.5)); }
vec3 groundUnder(vec2 p, vec3 far, vec3 year, float lie, float d, float wide){
  ivec2 t = ivec2(floor(p * 16.0)); int lod = clamp(int(log2(max(wide, 1.0)) + 0.7), 0, ${GROUND_LODS}); vec4 g = vec4(far, 1.0);
  if (within(uReliefBox, p)) g = texelFetch(uSheet, (t & ${GPU_RELIEF.size - 1}) >> lod, lod);
  else if (within(uWideBox, p)) { lod = max(lod - 1, 0); g = texelFetch(uWide, ((t >> 1) & ${GPU_RELIEF.size - 1}) >> lod, lod); }
  vec3 c = landPatches(g.rgb * mix(vec3(1.0), year, g.a), p, d);
  ivec2 at = ivec2(floor(p) - uStateAt); float w; vec4 ${Array.from({ length: STATE_LAYERS }, (_, i) => `s${i} = vec4(0.0)`).join(', ')};
  if (all(greaterThanEqual(at, ivec2(0))) && all(lessThan(at, textureSize(uState, 0).xy))) { ${Array.from({ length: STATE_LAYERS }, (_, i) => `s${i} = texelFetch(uState, ivec3(at, ${i}), 0);`).join(' ')} }
  lie = max(0.0, lie - s${BARED >> 2}[${BARED & 3}]);
${STATES}  return c;
}`;
