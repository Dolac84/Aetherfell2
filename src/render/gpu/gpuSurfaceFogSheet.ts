// The surface fog's sheet: a grid of vertices over the fog field lifted by its thickness and the water, drawn lit and wispy.
import { CONTENT } from '../../content';
import { LIGHT_LIST } from './gpuLight';
import { WATER_SHADER } from './gpuWater';
import { HEAD, NOISE, SHEET_STEP, SOLID, WET } from './gpuSurfaceFogShader';

const F = CONTENT.surfaceFog;
const f1 = (v: number): string => v.toFixed(4);

/** The sheet: a 1 m grid laid on the field's ground heights, `lift` over it. */
export const SHEET_VS = `#version 300 es
precision highp float; precision highp sampler3D;
layout(location = 0) in vec2 aAt;
${SOLID}
uniform mat4 uVP; uniform vec3 uEye0; uniform sampler2D uDen; uniform vec2 uWind, uFog0;
${WET}
${WATER_SHADER}
${NOISE}
float shownAt(vec2 uv){ vec2 t = texture(uDen, uv).rg; return t.x * (${f1(1 - F.dye.depth)} + ${f1(2 * F.dye.depth)} * t.y); }
out vec2 vLocal; out vec3 vRel;
void main(){
  vec2 p = uFog0 + aAt * ${f1(SHEET_STEP)}; vec2 uv = aAt * ${f1(SHEET_STEP / F.span)}, e = vec2(${f1(0.35 / F.span)}, 0.0);
  // The fog swells over its heaps and swirls and rolls with the wind; sampled wide so the 1 m grid's corners never show as peaks.
  float den = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) den += shownAt(uv + vec2(i, j) * e.x) * (i == 0 && j == 0 ? 0.2 : (i == 0 || j == 0 ? 0.125 : 0.075));
  vec2 nq = (p - uWind * uTime) / ${f1(F.heave.size)} + vec2(uTime * 0.05, -uTime * 0.04);
  float roll = vnoise(nq) * 0.65 + vnoise(nq * 2.1 + 3.3) * 0.35;
  // Thin fog lies flat on the ground; only where it gathers thick does it stand up.
  float body = smoothstep(${f1(F.heave.from)}, 1.2, den);
  // Over water it floats on the surface and rides its waves, splash rings and wakes, a little higher so the two never cross.
  float wd = wetAt(p);
  float wl = wd + smoothstep(0.0, 0.15, wd) * (waterLift(p, vec2(0.0), length(p - uEye0.xy)) + ${f1(F.overWater)});
  if (abs(groundAt(p) + wd) < 0.05) wl += swellLift(p) * smoothstep(0.4, 1.6, wd); // (the open sea's swell carries it too)
  // Over open water it lies as flat sea smoke, not dunes.
  body *= mix(1.0, ${f1(F.calmOnWater)}, smoothstep(0.01, 0.3, wd));
  vec3 w = vec3(p, groundAt(p) + wl + ${f1(F.lift)} + body * (${f1(F.heave.den)} + ${f1(F.heave.wind)} * roll));
  vLocal = aAt * ${f1(SHEET_STEP)}; vRel = w - uEye0;
  gl_Position = uVP * vec4(vRel, 1.0);
}`;

export const SHEET_FS = `${HEAD}
in vec2 vLocal; in vec3 vRel;
uniform sampler2D uDen, uVel; uniform vec3 uEye0, uCol, uAmb, uSun, uSunDir; uniform float uTime, uFade, uPixel; uniform vec2 uFog0;
${LIGHT_LIST}
float shownAt(vec2 uv){ vec2 t = texture(uDen, uv).rg; return t.x * (${f1(1 - F.dye.depth)} + ${f1(2 * F.dye.depth)} * t.y); }
float wisps(vec2 p){ return vnoise(p) * 0.68 + vnoise(p * 2.3 + 7.1) * 0.32; }
// Smeared along the flow (taps down the velocity), so moving fog shows fine streaks that follow its swirls.
float streaks(vec2 p, vec2 a){ return (wisps(p - a) + wisps(p) + wisps(p + a)) / 3.0; }
void main(){
  // Pixel look: read everything at the ground textures' own pixel (16 per metre).
  vec2 loc = uPixel > 0.5 ? (floor(vLocal * 16.0) + 0.5) / 16.0 : vLocal;
  vec2 uv = loc / ${f1(F.span)}; float den = shownAt(uv);
  float edge = 1.0 - smoothstep(2.0, uFade, length(vRel.xy));
  if (den * edge < 0.01) discard;
  // Wisps ride the flow: two copies drifting with it, half a cycle apart, each faded in as the other resets.
  // Flow averaged over a metre: round an eddy's core the turning vectors cancel, so wisps there stay put instead of pinching.
  float h = 0.5 / ${f1(F.span)};
  vec2 v = 0.25 * (texture(uVel, uv + vec2(h, 0)).xy + texture(uVel, uv - vec2(h, 0)).xy + texture(uVel, uv + vec2(0, h)).xy + texture(uVel, uv - vec2(0, h)).xy);
  v *= min(1.0, 2.0 / (length(v) + 1e-4)); vec2 wp = uFog0 + loc; vec2 w = (wp - floor(wp / 512.0) * 512.0) / ${f1(F.wisp)};
  float t0 = fract(uTime * 0.25), t1 = fract(uTime * 0.25 + 0.5);
  vec2 sa = v * ${f1(F.streak / F.wisp)};
  float a0 = streaks(w - v * t0 * 1.5 / ${f1(F.wisp)}, sa), a1 = streaks(w + 31.7 - v * t1 * 1.5 / ${f1(F.wisp)}, sa);
  float wisp = smoothstep(0.15, 0.85, mix(a0, a1, abs(t0 * 2.0 - 1.0)));
  // Thin fog frays into wisps, thick fog keeps its body.
  // Piles look full, never blown out: a soft cap on how much fog shows.
  float raw = den; den = ${f1(F.cap)} * (1.0 - exp(-raw / ${f1(F.cap)}));
  float thick = den * (1.0 - ${f1(F.wispy)} * (1.0 - wisp) * (1.0 - 0.5 * min(den, 1.0)));
  if (thick * edge < 0.005) discard;
  // The fog's top as a surface (its depth is the density) so heaps and hollows catch the light.
  float e = 1.0 / N; vec2 gr = vec2(shownAt(uv + vec2(e, 0)) - shownAt(uv - vec2(e, 0)), shownAt(uv + vec2(0, e)) - shownAt(uv - vec2(0, e)));
  gr *= exp(-raw / ${f1(F.cap)});
  vec3 n = normalize(vec3(-gr * ${f1(F.relief / (2 * F.cell))}, 1.0));
  float s = max(abs(normalize(vRel).z), ${f1(1 / F.grazing)});
  float a = (1.0 - exp(-${f1(F.thick)} * thick * (0.35 + 0.65 * min(thick, 1.5)) / s)) * edge * ${f1(F.veil)};
  vec3 sun = uSun * smoothstep(-0.05, 0.15, uSunDir.z) * (0.35 + 0.65 * max(dot(n, uSunDir), 0.0));
  vec3 lamps = lightsFacing(vRel + uEye0 + vec3(0.0, 0.0, 0.2 + 0.3 * min(thick, 1.5)), n, 0.35) * ${f1(F.glow)};
  // Thick fog scatters more and looks whiter; thin fog lets the ground's dark through.
  // Swirls get a faint pale rim where the fog's edge is steep, so their shapes read.
  float body = 0.45 + 0.65 * smoothstep(0.05, 1.0, thick) + ${f1(F.rim)} * smoothstep(0.05, 0.3, length(gr));
  vec3 col = uCol * (uAmb * (0.55 + 0.45 * n.z) + sun + lamps + ${f1(F.shine)}) * body;
  float lum = max(dot(col, vec3(0.3, 0.55, 0.15)), 1e-4); col *= ${f1(F.bright)} * (1.0 - exp(-lum / ${f1(F.bright)})) / lum;
  if (uPixel > 0.5) { a = floor(a * 16.0 + 0.5) / 16.0; col = floor(col * 24.0 + 0.5) / 24.0; }
  o = vec4(col, a);
}`;
