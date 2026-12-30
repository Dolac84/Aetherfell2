// Wind on plants and grass for the GPU: the frame's lean and grass-wave uniforms, and the GLSL that bends billboards and lightens grass
import type { Vec2 } from '../../types';
import { SWAY } from '../../content/sway';
import { SURFACE_FOG } from '../../content/surfaceFog';

const f = (n: number): string => n.toFixed(4);

/** A billboard's flip and sway share one float: the sign flips it, the size past 1 is its sway (gpuSprites, gpuCasters). */
export function packFlip(flip: boolean, sway: number): number {
  return (flip ? -1 : 1) * (1 + Math.max(0, sway));
}

/** The frame's wind as the shaders read it: `lean` (direction x strength, time) for pictures, `wave` (direction, strength, run) for grass. */
export class WindSway {
  readonly lean = new Float32Array(4);
  readonly wave = new Float32Array(4);
  private run = 0;
  private last = Number.NaN;

  update(wind: Vec2, time: number): void {
    const s = Math.hypot(wind.x, wind.y);
    const k = Math.min(1, s / SWAY.full);
    const dx = s > 1e-3 ? wind.x / s : 1;
    const dy = s > 1e-3 ? wind.y / s : 0;
    const dt = Number.isNaN(this.last) ? 0 : Math.max(0, Math.min(0.25, time - this.last));
    this.last = time;
    // Whole band lengths come off the run, so the bands never jump.
    this.run = (this.run + s * SWAY.wave.speed * dt) % (SWAY.wave.length * 64);
    this.lean.set([dx * k, dy * k, time, 0]);
    this.wave.set([dx, dy, k, this.run]);
  }
}

/** Vertex GLSL: `swayed(p, foot, sway, height, up)` bends a picture's corner `p` (`up` 0 at its foot, 1 at its top). */
export const SWAY_VERTEX = `
uniform vec4 uSway;
vec3 swayed(vec3 p, vec3 foot, float sw, float h, float up){
  if (sw <= 0.0) return p;
  float ph = foot.x * 0.37 + foot.y * 0.61;
  float t = uSway.z * mix(${f(SWAY.beat[1])}, ${f(SWAY.beat[0])}, clamp(h / ${f(SWAY.tall)}, 0.0, 1.0)) * 6.2832 + ph;
  vec2 lean = uSway.xy * (0.7 + 0.3 * sin(t)) + vec2(sin(t * 1.31), cos(t * 0.87 + ph)) * (${f(SWAY.still)} + length(uSway.xy) * ${f(SWAY.flutter)});
  return p + vec3(lean * sw * h * up * up, 0.0);
}`;

/** The same lean (m, at its top) as `swayed` gives a thing of `height` m standing at (x, y), for one that bends as a whole. */
export function swayOf(wind: Float32Array, x: number, y: number, sway: number, height: number): [number, number] {
  if (sway <= 0) return [0, 0];
  const ph = x * 0.37 + y * 0.61;
  const [wx, wy, time] = wind as unknown as [number, number, number];
  const t = time * (SWAY.beat[1] + (SWAY.beat[0] - SWAY.beat[1]) * Math.min(1, height / SWAY.tall)) * 6.2832 + ph;
  const own = SWAY.still + Math.hypot(wx, wy) * SWAY.flutter;
  const k = 0.7 + 0.3 * Math.sin(t);
  return [(wx * k + Math.sin(t * 1.31) * own) * sway * height, (wy * k + Math.cos(t * 0.87 + ph) * own) * sway * height];
}

/** GLSL: the soft noise gusts are made of. */
export const WIND_NOISE = `
// The lattice repeats every 64 cells and each octave rolls a whole number of cells per band, so the run's wrap never jumps.
float windHash(ivec2 c){
  uvec2 u = uvec2(c & 63);
  uint h = (u.x * 1597334677u) ^ (u.y * 3812015801u);
  h = (h ^ (h >> 15u)) * 2246822519u;
  return float((h ^ (h >> 13u)) & 65535u) / 65535.0;
}
float windNoise(vec2 q){
  vec2 i = floor(q), f = q - i; f = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  return mix(mix(windHash(c), windHash(c + ivec2(1, 0)), f.x), mix(windHash(c + ivec2(0, 1)), windHash(c + ivec2(1, 1)), f.x), f.y);
}`;

/**
 * Fragment GLSL: `grassWave(p)`, the lightening (or slight darkening) of wavy ground at world spot p. Near the eye blades
 * lie over with the surface fog's own air (gpuSurfaceFog `bindAir`: its eddies, wind, and every body, swing and spell
 * that pushes it); past that field, gust patches of noise rolling downwind stand in for it.
 */
export const SWAY_GROUND = `
uniform vec4 uWave;
uniform sampler2D uAir; uniform vec4 uAirW; // the air field's corner (m), z: 1 while it runs
${WIND_NOISE}
float grassGust(vec2 p){
  if (uWave.z <= 0.0) return 0.0;
  vec2 d = uWave.xy;
  vec2 q = vec2(dot(p, d), dot(p, vec2(-d.y, d.x)) * ${f(SWAY.wave.across)}) / ${f(SWAY.wave.length)};
  q += (vec2(windNoise(q * 0.5 + 7.0), windNoise(q * 0.5 + 23.0)) - 0.5) * 1.4;
  float r = uWave.w / ${f(SWAY.wave.length)};
  float n = 0.55 * windNoise(q - vec2(r, 0.0)) + 0.3 * windNoise(q * 2.3 + vec2(-2.0 * r, 17.0)) + 0.15 * windNoise(q * 4.7 + vec2(-5.0 * r, 41.0));
  return (smoothstep(0.42, 0.8, n) - 0.3) * uWave.z;
}
float grassWave(vec2 p){
  float far = grassGust(p);
  if (uAirW.z <= 0.0) return far * ${f(SWAY.wave.gain)};
  const float H = ${f(SURFACE_FOG.span / 2)};
  vec2 d = p - uAirW.xy - H; float r = max(abs(d.x), abs(d.y));
  if (r >= H) return far * ${f(SWAY.wave.gain)};
  float s = length(textureLod(uAir, (p - uAirW.xy) / ${f(SURFACE_FOG.span)}, 0.0).xy);
  float near = smoothstep(${f(SWAY.wave.air * 0.25)}, ${f(SWAY.wave.air)}, s) - 0.3;
  return mix(near, far, smoothstep(H * 0.7, H, r)) * ${f(SWAY.wave.gain)};
}`;
