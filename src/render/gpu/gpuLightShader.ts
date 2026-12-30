// The light pass's settings, numbers and fragment shader (the class that runs it is gpuLight.ts).
import { SOLID_SHADER, SOLID_UNIFORMS } from './gpuSolid';
import { CASTER_SHADER } from './gpuCasters';
import { FAR_SHADE_SHADER } from './gpuFarShade';
import { GPU_SPRITE_LIGHT, SPRITE_LIGHT_SHADER } from './gpuSpriteLight';
import { CAUSTICS_SHADER, GPU_CAUSTICS } from './gpuCaustics';


/** The light pass's Video settings: `scale` 1/2/4 pixels per light sample, `sun` 0 off / 1 near shadows / 2 near and far, `sky` roofs block sky light, `ao` corner rays, `lights` per pixel, their shadows, reflections. */
export interface LightQuality {
  scale: number;
  sun: number;
  sky: boolean;
  ao: number;
  lights: number;
  lampShadows: boolean;
  reflections: 'off' | 'screen' | 'traced';
}
export const LIGHT_DEFAULT: Readonly<LightQuality> = { scale: 2, sun: 2, sky: true, ao: 4, lights: 4, lampShadows: true, reflections: 'screen' };

/**
 * All numbers live here: lights are sorted into `bin`-metre squares over `span` metres, at most `perBin` each; near sun
 * rays walk `sunSteps` cells of the solid field; `ao` rays of `aoLen` m; the sky ray `skyLen` m up; `indoor` = ambient
 * where the sky ray is blocked (x times ambient + y); near-field shadows fade out between `nearFade` m from the eye.
 */
export const GPU_LIGHT = { bin: 4, span: 96, perBin: 16, maxPerPixel: 8, steps: 24, sunSteps: 48, pick: 0.15, ao: 4, aoLen: 1.2, aoDark: 0.16, skyLen: 10, indoor: [0.4, 0.02], nearFade: [26, 38] } as const;
export const BINS = GPU_LIGHT.span / GPU_LIGHT.bin;
export const K = GPU_LIGHT.perBin;
/** GLSL `lightsAt(p)`: every lamp in p's square list, unshadowed (bind with `GpuLight.bindLights`). */
export const LIGHT_LIST = `
uniform sampler2D uLights; uniform vec2 uBin0;
vec3 lightsAt(vec3 p){
  ivec2 b = ivec2(floor((p.xy - uBin0) / ${GPU_LIGHT.bin.toFixed(1)}));
  if (b.x < 0 || b.y < 0 || b.x >= ${BINS} || b.y >= ${BINS}) return vec3(0.0);
  int row = b.y * ${BINS} + b.x; vec3 lit = vec3(0.0);
  for (int k = 0; k < ${K}; k++){
    vec4 L = texelFetch(uLights, ivec2(k * 2, row), 0); if (L.w <= 0.0) break;
    float d = length(L.xyz - p) / L.w; if (d < 1.0) lit += texelFetch(uLights, ivec2(k * 2 + 1, row), 0).rgb * (1.0 - d) * (1.0 - d);
  }
  return lit;
}
// As lightsAt, but each lamp lights a surface facing n more, wrapped by w (0 = hard, 1 = all round).
vec3 lightsFacing(vec3 p, vec3 n, float w){
  ivec2 b = ivec2(floor((p.xy - uBin0) / ${GPU_LIGHT.bin.toFixed(1)}));
  if (b.x < 0 || b.y < 0 || b.x >= ${BINS} || b.y >= ${BINS}) return vec3(0.0);
  int row = b.y * ${BINS} + b.x; vec3 lit = vec3(0.0);
  for (int k = 0; k < ${K}; k++){
    vec4 L = texelFetch(uLights, ivec2(k * 2, row), 0); if (L.w <= 0.0) break;
    vec3 t = L.xyz - p; float d = length(t) / L.w;
    if (d < 1.0) lit += texelFetch(uLights, ivec2(k * 2 + 1, row), 0).rgb * (1.0 - d) * (1.0 - d) * (w + (1.0 - w) * max(dot(n, t / max(length(t), 1e-3)), 0.0));
  }
  return lit;
}`;

export const LIGHT_VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
export const lightFs = (q: LightQuality): string => `#version 300 es
#define SCALE ${q.scale}
#define SUN ${q.sun}
#define SKY ${q.sky ? 1 : 0}
#define AO ${q.ao}
#define LAMP_SHADOWS ${q.lampShadows ? 1 : 0}
const int LAMPS = ${GPU_LIGHT.maxPerPixel}, RAY_SKY = LAMPS, RAY_SUN = RAY_SKY + 1 + AO, RAYS = RAY_SUN + 2;
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
uniform sampler2D uAlb, uNrm, uDepth, uLights;
uniform vec3 uEye, uFwd, uRight, uUp, uSunDir, uSun, uAmb; uniform vec2 uTan, uSize, uBin0; uniform float uNear, uFar, uFogDist, uSealed, uBolt; uniform int uCount;
${SOLID_UNIFORMS}
${CASTER_SHADER}
${SOLID_SHADER}
${FAR_SHADE_SHADER}
${SPRITE_LIGHT_SHADER}
${CAUSTICS_SHADER}
out vec4 o;
void main(){
  ivec2 px = min(ivec2(gl_FragCoord.xy) * SCALE + SCALE / 2, ivec2(uSize) - 1); // the pixel this light sample stands for
  vec4 al = texelFetch(uAlb, px, 0);
  if (al.a < 0.25) { o = vec4(0.0); return; }
  vec4 nr = texelFetch(uNrm, px, 0); vec3 n = normalize(nr.xyz * 2.0 - 1.0); bool sprite = al.a < 0.75;
  // A sprite with a painted facing is lit by it (gpuSpriteLight.ts); its openness rides in the albedo's kind byte.
  bool shaped = false; float open = 1.0, jit = 0.3 + fract(dot(vec2(px), vec2(0.7548777, 0.5698403)));
  if (sprite) { vec3 sn = spriteNormal(nr, shaped); if (shaped) { n = sn; open = clamp((al.a - 0.3) * 2.5, 0.0, 1.0); } }
  bool solid = sprite && nr.g > 0.5; int self = sprite ? int(nr.r * 255.0 + 0.5) + (int(nr.g * 255.0 + 0.5) & 127) * 256 - 1 : -1; // which sprite this pixel is on: it never shades itself
  vec2 nd = (vec2(px) + 0.5) / uSize * 2.0 - 1.0; vec3 r = uFwd + uRight * nd.x * uTan.x + uUp * nd.y * uTan.y;
  float zn = texelFetch(uDepth, px, 0).r * 2.0 - 1.0; float zv = 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear));
  vec3 p = uEye + r * zv; float dist = length(p - uEye);
  float keep = 1.0 - min(0.97, 1.0 - exp(-dist / uFogDist)); // the pass's own fog hides light the same way
  vec3 from = p + (sprite ? -normalize(r) * 0.2 : n * 0.08);
  // The near field (1 m cells, walls, sprites) only reaches so far: its shadows and corner shading fade out by distance
  // from the eye (never at the field's own stepped edge) into the far land walk, so nothing pops as you move.
  float nearW = 1.0 - smoothstep(${GPU_LIGHT.nearFade[0].toFixed(1)}, ${GPU_LIGHT.nearFade[1].toFixed(1)}, length(p.xy - uEye.xy));
  // The nearest lights whose radius reaches this point, from its square's short list.
  ivec2 b = ivec2(floor((p.xy - uBin0) / ${GPU_LIGHT.bin.toFixed(1)}));
  // Ranked by reach (distance over radius). The ones that only just made the cut fade out against the first one left out,
  // so where the chosen set changes across a wall there is no hard edge (that drew wedges over walls lit by many torches).
  int idx[${GPU_LIGHT.maxPerPixel}]; float dd[${GPU_LIGHT.maxPerPixel}]; int got = 0; int row = 0; float cut = 2.0;
  if (b.x >= 0 && b.y >= 0 && b.x < ${BINS} && b.y < ${BINS}) {
    row = b.y * ${BINS} + b.x;
    for (int k = 0; k < ${K}; k++){
      vec4 L = texelFetch(uLights, ivec2(k * 2, row), 0);
      if (L.w <= 0.0) break;
      float d = length(L.xyz - p) / L.w; if (d >= 1.0) continue;
      int at = got;
      if (got < uCount) got++; else { if (d >= dd[uCount - 1]) { cut = min(cut, d); continue; } cut = min(cut, dd[uCount - 1]); at = uCount - 1; }
      while (at > 0 && dd[at - 1] > d){ idx[at] = idx[at - 1]; dd[at] = dd[at - 1]; at--; }
      idx[at] = k; dd[at] = d;
    }
  }
  // The sun or moon: through the near field (walls, cells, every sprite), then over the land far off, then the clouds.
  // Under rock (uSealed) only down a skylight's shaft, so only the near field: none when sun shadows are off.
  vec3 sd = normalize(uSunDir); bool sealed = uSealed > 0.5;
  float ndl = sprite ? 0.25 + 0.55 * max(0.0, sd.z) : max(0.0, dot(n, sd));
  if (!sprite) ndl *= clamp((al.a - 0.76) / 0.24, 0.0, 1.0); // the ground's own bumps in the way (gpuReliefShader)
  if (shaped) ndl *= facingLit(dot(n, sd)) * mix(1.0, open, solid ? ${GPU_SPRITE_LIGHT.solidSun.toFixed(2)} : ${GPU_SPRITE_LIGHT.openSun.toFixed(2)});
  bool sunOn = ndl > 0.0 && (!sealed || (SUN > 0 && uSealed < 1.5 && sd.z > 0.0 && nearW > 0.0));
  bool sunRay = SUN > 0 && sunOn && sd.z > 0.0 && nearW > 0.0;
  // Sunlit water throws a moving net of light on its shallow bed and on the walls and banks beside it.
  vec2 netAt = vec2(0.0); vec4 netRay = vec4(0.0); float net = !sealed && !sprite && sd.z > 0.02 && nearW > 0.0 ? causticGain(p, n, sd, netAt, netRay) : 0.0;
  vec3 tA = normalize(abs(n.z) < 0.9 ? cross(n, vec3(0.0, 0.0, 1.0)) : cross(n, vec3(1.0, 0.0, 0.0))); vec3 tB = cross(n, tA);
  float spin = fract(sin(dot(vec2(px), vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
  vec3 lit = vec3(0.0); float sky = 1.0, ao = 1.0, sunNear = 1.0, sunSelf = 1.0, netLit = 1.0;
  // Every ray this pixel sends, one a turn: the lamps, then the sky, the corners, the sun, the water's net. The walk is a big
  // piece of code and compilers write it out at each call, so it must stay the only call here (it was most of the start's wait).
  for (int i = LAMPS - got; i < RAYS; i++){
    vec3 at = from, dir = sd; float len = 200.0; int steps = ${GPU_LIGHT.sunSteps}, who = self; bool cards = true, walk = true; float shade = 0.0;
    int lamp = i - (LAMPS - got); vec3 c = vec3(0.0); float k = 0.0;
    if (i < LAMPS) {
      vec4 L = texelFetch(uLights, ivec2(idx[lamp] * 2, row), 0); c = texelFetch(uLights, ivec2(idx[lamp] * 2 + 1, row), 0).rgb;
      vec3 to = L.xyz - from; float d = length(to); dir = to / max(d, 1e-4);
      float nl = shaped ? facingLit(dot(n, dir)) : sprite ? 1.0 : max(0.0, dot(n, dir)); if (nl <= 0.0) continue;
      float f = 1.0 - dd[lamp]; k = f * f * (sprite ? nl : 0.35 + 0.65 * nl) * clamp((cut - dd[lamp]) / ${GPU_LIGHT.pick.toFixed(2)}, 0.0, 1.0);
      walk = LAMP_SHADOWS == 1 && d > 0.7 && nearW > 0.0; len = d - 0.6; steps = ${GPU_LIGHT.steps};
      if (lamp == 0 && d > 0.3) shade = min(${GPU_SPRITE_LIGHT.len.toFixed(2)}, d - 0.25);
    } else if (i == RAY_SKY) { // open sky above or a roof
      if (SKY == 0) continue;
      dir = vec3(0.0, 0.0, 1.0); len = ${GPU_LIGHT.skyLen.toFixed(1)}; steps = ${GPU_LIGHT.skyLen + 2}; cards = false; who = -1;
    } else if (i < RAY_SUN) { // the corners and creases near the point (ambient occlusion)
      if (sprite || nearW <= 0.0) continue;
      float an = spin + float(i - RAY_SKY - 1) * ${(2 * Math.PI).toFixed(4)} / float(max(AO, 1)); dir = normalize(n + 0.9 * (cos(an) * tA + sin(an) * tB));
      len = ${GPU_LIGHT.aoLen.toFixed(2)}; steps = 5; cards = false; who = -1;
    } else if (i == RAY_SUN) {
      if (!sunOn) continue;
      // Under rock full length at every quality: the walk must climb the whole shaft, and most rays stop at the roof at once.
      if (SUN < 2 && !sealed) steps = ${GPU_LIGHT.sunSteps / 2};
      walk = sunRay; shade = ${GPU_SPRITE_LIGHT.len.toFixed(2)};
      if (walk && !skyReach(from, sd, steps, len)) { sunNear = 0.0; continue; }
    } else {
      if (net <= 0.0 || netRay.w < 0.5) continue;
      at = netRay.xyz; steps = ${GPU_CAUSTICS.steps}; who = -1;
    }
    float v = walk ? shadowRay(at, dir, len, steps, cards, who) : 1.0;
    float s = shaped && !solid && nearW > 0.0 && shade > 0.0 ? selfShade(p, dir, shade, jit) : 1.0;
    if (i < LAMPS) lit += c * k * mix(1.0, v, nearW) * s;
    else if (i == RAY_SKY) sky = v;
    else if (i < RAY_SUN) ao -= nearW * ${(GPU_LIGHT.aoDark * GPU_LIGHT.ao).toFixed(2)} / float(max(AO, 1)) * (1.0 - v);
    else if (i == RAY_SUN) { sunNear = v; sunSelf = s; }
    else netLit = v;
  }
  vec3 L = (sky > 0.5 ? uAmb : uAmb * ${GPU_LIGHT.indoor[0].toFixed(2)} + ${GPU_LIGHT.indoor[1].toFixed(2)}) * (shaped ? spriteSky(n, open) : ao) + lit;
  float sunVis = 0.0;
  if (sunOn) {
    float vis = sealed ? nearW * sunNear : sunRay ? mix(1.0, sunNear, nearW) : 1.0;
#if SUN > 1
    // Past the near field's reach the land walk does it all; in between the two blend.
    if (!sealed && sd.z > 0.0) {
      float sun[2] = float[2](1.0, sunRay ? sunNear : 1.0);
      for (int k = 0; k < 2; k++) if (k == 1 ? sunRay && sunNear > 0.0 : nearW < 1.0) sun[k] *= landSun(from, sd, k == 1);
      vis = mix(sun[0], sun[1], nearW);
    }
#endif
    sunVis = vis * sunSelf;
  }
  if (sunVis > 0.0 || net > 0.0) {
    float cloud = sealed ? 1.0 : cloudShade(p);
    L += uSun * ndl * sunVis * (sealed ? 1.0 : mix(cloud, 1.0, uBolt)); // a lightning flash comes from under the clouds
    if (net > 0.0) { float seen = netRay.w > 0.5 ? netLit : sunVis; if (seen > 0.0) L += uSun * nearW * cloud * net * seen * causticAt(p, netAt); }
  }
#if SCALE == 1
  o = vec4(al.rgb * L * keep, 1.0);
#else
  o = vec4(sqrt(clamp(L * 0.25, 0.0, 1.0)), 1.0); // light alone, kept fine in the dark; spread and applied per pixel
#endif
}`;
