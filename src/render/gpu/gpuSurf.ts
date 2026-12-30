// The surf on the graphics card: the waves types/surf.ts reckons, standing up, breaking white and running in; the sheet of water they send up the beach, its lace, and the dark shining sand it leaves
import { CONTENT } from '../../content';
import { SHORE_CODE } from './gpuShore';

const f = (x: number): string => x.toFixed(4);
const S = CONTENT.rules.sea.surf;

/** `geom`: metres over which the drawn water stops standing up in waves (its cells grow too wide); their light and foam go on. */
export const GPU_SURF = { geom: [36, 60] } as const;

export const SURF_SHADER = `
uniform vec4 uBreakers; // the beat, how high waves stand, how high up the shore they run, how far out they break
const float SURF_L = ${f(S.length)};
// A grid corner's code (gpuShore): metres off the shore (below 0: over the land), and how open it lies.
vec2 shoreOf(float code){ float v = abs(code) - ${f(SHORE_CODE)}; return v < 0.0 ? vec2(0.0) : vec2((code < 0.0 ? -1.0 : 1.0) * floor(v) / 64.0, fract(v)); }
float surfWander(vec2 p){ return 0.3 * sin(p.x * 0.071 + p.y * 0.053) + 0.2 * sin(p.y * 0.097 - p.x * 0.039); }
float surfSize(float k){ return 0.72 + 0.16 * sin(k * 2.35619449) + 0.12 * sin(k * 0.78539816 + 1.0); }
float surfWave(vec2 p, float d){
  if (d <= 0.0 || d >= ${f(S.reach)}) return 0.0;
  float q = uBreakers.x - surfWander(p) + d / SURF_L, k = floor(q), b = (q - k) * SURF_L, a = (SURF_L - b) / ${f(S.steep)};
  float shoal = (1.0 - smoothstep(uBreakers.w, ${f(S.reach)}, d)) * (0.45 + 0.55 * min(1.0, d / uBreakers.w)) * smoothstep(0.0, 1.5, d);
  return uBreakers.y * shoal * max(surfSize(k) * exp(-b / ${f(S.tail)}), surfSize(k + 1.0) * exp(-a * a));
}
// How steeply the water climbs away from the shore.
float surfSlope(vec2 p, float d, float px){ float e = max(0.12, px); return (surfWave(p, d + e) - surfWave(p, d - e)) / (2.0 * e); }
// Foam's own weave: threads round holes, coarse and fine (0..1, threads high).
float surfLace(vec2 p, float px){
  p += 0.35 * vec2(wNoise(p * 0.9), wNoise(p.yx * 0.9 + 7.0));
  float a = 1.0 - abs(2.0 * wNoise(p * 1.7) - 1.0), b = 1.0 - abs(2.0 * wNoise(p * 4.3 + 3.0) - 1.0), c = wNoise(p * 9.0);
  float fine = 1.0 - smoothstep(0.05, 0.3, px);
  return a * 0.45 + mix(0.6, b, fine) * 0.35 + mix(0.5, c, fine) * 0.2;
}
float surfCut(float cover, vec2 p, float px){
  if (cover <= 0.01) return 0.0;
  float t = 1.02 - cover * 0.95;
  float n = surfLace(p, px);
  return mix(smoothstep(t - 0.03, t + 0.05, n) * (0.72 + 0.28 * smoothstep(t, t + 0.35, n)), cover * cover, smoothstep(0.25, 1.0, px));
}
// Near the eye the foam is drawn in the ground's own texels.
vec2 surfTexel(vec2 p, float px){ return px < 0.05 ? (floor(p * 16.0) + 0.5) / 16.0 : p; }
float surfFoam(vec2 p, float d, float open, float px){
  if (d <= 0.0 || d > uBreakers.w * 2.2) return 0.0;
  vec2 t = surfTexel(p, px);
  float at = d + (wNoise(t * 0.4) - 0.5) * 1.4 * smoothstep(0.0, 2.0, d);
  float q = uBreakers.x - surfWander(t) + at / SURF_L, k = floor(q), b = (q - k) * SURF_L, a = SURF_L - b;
  float z0 = surfSize(k), z1 = surfSize(k + 1.0);
  float br0 = 1.0 - smoothstep(uBreakers.w * 0.9, uBreakers.w * 1.25, d / z0), br1 = 1.0 - smoothstep(uBreakers.w * 0.9, uBreakers.w * 1.25, d / z1);
  float hard = 0.6 + 0.4 * smoothstep(0.1, 0.8, uBreakers.y);
  float roll = max(br1 * (1.0 - smoothstep(0.35, 1.0, a)), br0 * (1.0 - smoothstep(0.5, 1.5 + uBreakers.y, b)));
  float lace = br0 * exp(-b / (${f(S.tail)} * (0.8 + uBreakers.y))) * 0.8;
  float lap = (1.0 - smoothstep(0.0, 1.4, d)) * 0.4;
  return surfCut(max(roll, max(lace, lap)) * hard * smoothstep(0.0, 0.3, open), t, px) * 0.95;
}
// The wave on the beach at p, ground z over the sea, sloping by slope: how much water stands on it (0..1), foam, how damp the sand is.
vec3 surfWash(vec2 p, float z, float slope, float open, float px){
  float run = uBreakers.z * open;
  if (z >= run * 1.15) return vec3(0.0);
  vec2 t = surfTexel(p, px);
  float s = uBreakers.x - surfWander(t), k = floor(s), u = s - k;
  // Every wave's edge has lobes of its own.
  float lobe0 = 1.0 + (wNoise(t * 0.33 + mod(k, 64.0) * 5.3) - 0.5) * 0.5 + (wNoise(t * 1.6) - 0.5) * 0.12, lobe1 = 1.0 + (wNoise(t * 0.33 + mod(k + 63.0, 64.0) * 5.3) - 0.5) * 0.5 + (wNoise(t * 1.6) - 0.5) * 0.12;
  float peak = run * surfSize(k) * lobe0, last = run * surfSize(k - 1.0) * lobe1;
  float back = max(0.0, (u - ${f(S.rise)}) / ${f(1 - S.rise)});
  float top = peak * (back > 0.0 ? 1.0 - pow(back, 1.6) : sin(u * ${f(Math.PI / 2 / S.rise)}));
  float steep = clamp(slope, 0.05, 0.6), on = (top - z) / steep, reach = (peak - z) / steep;
  float sheet = smoothstep(-px, 0.04 + px, on) * (0.55 + 0.45 * smoothstep(0.0, 0.25, top - z));
  // White along its edge as it runs up; torn to lace as it slides back; a line of froth left at its highest.
  float lip = (1.0 - smoothstep(0.08, 0.3 + run * 0.35, on)) * (1.0 - 0.75 * smoothstep(0.0, 0.35, back));
  float torn = mix(0.34 + 0.3 * smoothstep(0.1, 0.9, run), 0.3, smoothstep(0.0, 0.8, back)) * (1.0 - 0.35 * smoothstep(0.3, 3.0, on));
  float foam = on > 0.0 ? surfCut(max(lip, torn), t, px) : 0.0;
  if (back > 0.0 && reach > 0.0) foam = max(foam, surfCut((1.0 - smoothstep(0.02, 0.16, reach)) * 0.7 * (1.0 - back), t, px));
  float damp = max(smoothstep(0.0, 0.1, back > 0.0 ? reach : on), smoothstep(0.0, 0.1, (last - z) / steep) * (1.0 - 0.45 * u));
  damp = max(damp, 0.4 * (1.0 - smoothstep(run * 0.8, run * 1.1, z)));
  return vec3(sheet, foam, damp);
}
`;
