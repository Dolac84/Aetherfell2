/**
 * What shades the sun beyond the near solid field, for the one light pass: cloud shadows (gpuCloudShade.ts) and the
 * land itself, walked toward the sun over two of the terrain's own height levels (ground + canopy + far buildings), so
 * hills, forests and towns throw shadows at any distance for the same cost per pixel.
 */
import { CLOUD_SHADE_SHADER } from './gpuCloudShade';
import type { GpuCloudShade } from './gpuCloudShade';
import { loc, makeTexture } from './glUtil';
import type { GpuTerrain } from './gpuTerrain';
import { GPU_SOLID } from './gpuSolid';

/** Terrain levels walked (cell 4 m over 512 m, then 64 m over 8 km), the march: `steps` growing by `grow` from `start` m, and `bias` m of clearance (ground never shades itself). */
export const GPU_FAR_SHADE = { levels: [2, 6], start: 1.5, grow: 1.55, steps: 16, bias: 0.2 } as const;

/** GLSL (after SOLID_UNIFORMS): `cloudShade(p)`, `landSun(p, sunDir, nearDone)`. */
export const FAR_SHADE_SHADER = `
uniform highp sampler2D uFarH0, uFarH1; uniform vec3 uFar0, uFar1;
${CLOUD_SHADE_SHADER}
float landTop(highp sampler2D tex, vec3 o, vec2 p, bool tall, out bool ok){
  vec2 g = (p - o.xy) / o.z; ivec2 i = ivec2(floor(g)); vec2 t = g - vec2(i);
  ok = o.z > 0.0 && i.x >= 0 && i.y >= 0 && i.x < 128 && i.y < 128; if (!ok) return 0.0;
  vec3 a = texelFetch(tex, i, 0).rgb, b = texelFetch(tex, i + ivec2(1, 0), 0).rgb, c = texelFetch(tex, i + ivec2(0, 1), 0).rgb, d = texelFetch(tex, i + ivec2(1, 1), 0).rgb;
  vec3 h = mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
  return h.r + (tall ? h.g + h.b : 0.0);
}
/** 0..1 sun reaching p past the land (soft at a distance). nearDone: the near solid field already walked its part. */
float landSun(vec3 p, vec3 s, bool nearDone){
  // Where a smoothed level lies above p itself (p sits on finer ground), lift the ray by that much, so flat or hollow
  // ground never shades itself on a coarse level: open land is fully lit at any distance, near or far.
  bool ok0, ok1; float lift0 = max(0.0, landTop(uFarH0, uFar0, p.xy, false, ok0) - p.z), lift1 = max(0.0, landTop(uFarH1, uFar1, p.xy, false, ok1) - p.z);
  float vis = 1.0; float t = ${GPU_FAR_SHADE.start.toFixed(2)};
  for (int i = 0; i < ${GPU_FAR_SHADE.steps}; i++){
    vec3 q = p + s * t; bool ok; bool tall = t > 6.0;
    t *= ${GPU_FAR_SHADE.grow.toFixed(2)};
    vec2 f = q.xy - vec2(uSolid0.xy); if (nearDone && f.x > 1.0 && f.y > 1.0 && f.x < ${GPU_SOLID.size - 1}.0 && f.y < ${GPU_SOLID.size - 1}.0) continue; // the near field already walked this
    float cs = uFar0.z; float lift = lift0; float h = landTop(uFarH0, uFar0, q.xy, tall, ok);
    if (!ok) { cs = uFar1.z; lift = lift1; h = landTop(uFarH1, uFar1, q.xy, tall, ok); if (!ok) break; }
    // Clear of the land: lit. Below it: shade deepens over a soft band that widens with distance and coarseness.
    float d = length(q - p);
    vis = min(vis, clamp(1.0 + (q.z + lift - h + ${GPU_FAR_SHADE.bias.toFixed(2)}) / (0.4 + d * 0.05 + cs * 0.3), 0.0, 1.0));
    if (vis <= 0.0) return 0.0;
  }
  return vis;
}`;

export class GpuFarShade {
  /** Stand-in for a height level not built yet. */
  private readonly none: WebGLTexture;
  private clouds: GpuCloudShade | null = null;

  constructor(private readonly gl: WebGL2RenderingContext, private readonly terrain: GpuTerrain) {
    this.none = makeTexture(gl, gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE);
  }

  /** The cloud shadow maps the light pass reads. */
  setClouds(c: GpuCloudShade): void {
    this.clouds = c;
  }

  /** Binds three units for a program that includes FAR_SHADE_SHADER. */
  bind(p: WebGLProgram, unit: number): void {
    const gl = this.gl;
    if (this.clouds) this.clouds.bind(p, unit);
    else gl.uniform3f(loc(gl, p, 'uShadeS'), 0, 0, 0);
    GPU_FAR_SHADE.levels.forEach((L, i) => {
      const h = this.terrain.heights(L);
      gl.activeTexture(gl.TEXTURE0 + unit + 1 + i);
      gl.bindTexture(gl.TEXTURE_2D, h ? h.tex : this.none);
      gl.uniform1i(loc(gl, p, `uFarH${i}`), unit + 1 + i);
      gl.uniform3f(loc(gl, p, `uFar${i}`), h ? h.ox : 0, h ? h.oy : 0, h ? h.cs : 0);
    });
  }
}
