// The open sea's swell on the graphics card: the very waves the sim floats boats on (types/water.ts swellWaves), whitecaps where it runs high, and the sea kept out of the hulls riding on it
import { CONTENT } from '../../content';
import type { Lie, Surf, SwellWave } from '../../types';
import { loc } from './glUtil';

const f = (x: number): string => x.toFixed(4);

/**
 * `far`: metres over which the grid stops heaving (its cells grow too wide for the waves), `slope` where the light on
 * them flattens out; `caps`: the swell's height (m) where the first crests break white and where most do. `hulls` nearest
 * hulls keep the sea out, each by its half width at `ribs` places along it.
 */
export const GPU_SWELL = { waves: 8, hulls: 4, ribs: 8, far: [240, 480], slope: [300, 1500], caps: [0.3, 1.3] } as const;
const W = GPU_SWELL.waves;
const H = GPU_SWELL.hulls;

export const SWELL_SHADER = `
uniform vec4 uSwell[${W}]; uniform vec2 uSea; // each wave: height, wave numbers, phase; the whole swell's height and how much of it breaks
uniform vec4 uHull[${H}]; uniform mat3 uHullT[${H}]; uniform vec4 uHullB[${H}]; uniform vec3 uHullC[${H}]; uniform vec4 uRibs[${H * 2}];
const float SEA_SHORE = ${f(CONTENT.rules.sea.swell.shore)};
float swellLift(vec2 p){
  float h = 0.0;
  for (int i = 0; i < ${W}; i++) h += uSwell[i].x * sin(dot(p, uSwell[i].yz) + uSwell[i].w);
  return h;
}
vec2 swellSlope(vec2 p){
  vec2 g = vec2(0.0);
  for (int i = 0; i < ${W}; i++) g += uSwell[i].yz * uSwell[i].x * cos(dot(p, uSwell[i].yz) + uSwell[i].w);
  return g;
}
// How much of the swell the drawn grid shows this far off, and how much of its light.
float swellFar(float d){ return 1.0 - smoothstep(${f(GPU_SWELL.far[0])}, ${f(GPU_SWELL.far[1])}, d); }
float swellShine(float d){ return 1.0 - smoothstep(${f(GPU_SWELL.slope[0])}, ${f(GPU_SWELL.slope[1])}, d); }
// Crests breaking white in a hard wind, torn into streaks; far off, their share.
float whitecaps(vec2 p, float px){
  if (uSea.y <= 0.0) return 0.0;
  float crest = smoothstep(0.25, 0.8, swellLift(p) / uSea.x) * uSea.y;
  if (crest < 0.02) return 0.0;
  float fine = 1.0 - smoothstep(0.05, 0.4, px);
  float n = wNoise(p * 0.45 + uTime * 0.21) * 0.6 + mix(0.5, wNoise(p * 1.9 - uTime * 0.13), fine) * 0.27 + mix(0.5, wNoise(p * 7.3), fine) * 0.13;
  return mix(smoothstep(0.86 - crest * 0.45, 0.94 - crest * 0.42 + px * 0.3, n), crest * 0.22, smoothstep(0.4, 1.6, px)) * 0.9;
}
// Whether a spot between a hull's ends and her planks lies inside her, under her rim (q: from her pivot, as she lies).
bool within(int i, vec3 q){
  vec4 b = uHullB[i];
  float u = (q.x + b.x - b.z) / b.w * ${f(GPU_SWELL.ribs - 1)};
  if (q.z > uHull[i].w || u < 0.0 || u > ${f(GPU_SWELL.ribs - 1)}) return false;
  int k = min(int(u), ${GPU_SWELL.ribs - 2}); int k1 = k + 1;
  return abs(q.y + b.y) < mix(uRibs[i * 2 + (k >> 2)][k & 3], uRibs[i * 2 + (k1 >> 2)][k1 & 3], u - float(k));
}
// Whether water at p (its height z) stands inside a boat, over what has leaked into her: none is drawn there. Over her
// rim it runs in, and one that has filled and gone down keeps nothing out.
bool keptOut(vec3 p){
  for (int i = 0; i < ${H}; i++) {
    vec3 q = p - uHull[i].xyz;
    if (uHullB[i].w <= 0.0 || dot(q, q) > uHullC[i].y || p.z < uHullC[i].x) continue;
    if (within(i, q * uHullT[i])) return true;
  }
  return false;
}
`;

/** A hull as the water sees it: its place and how it lies, how high over its keel the sea comes in, its pivot and middle line in its own box, where its inside begins and how long it is, half widths along it, and how high water stands inside. */
export interface HullShape {
  x: number;
  y: number;
  z: number;
  yaw: number;
  lie: Lie;
  /** Its floorboards over its keel. */
  floor: number;
  rim: number;
  pivot: readonly [number, number];
  yc: number;
  x0: number;
  length: number;
  ribs: readonly number[];
  wet: number;
  /** How full she is, 0..1. */
  flood: number;
}

/** This frame's swell, surf and hulls, bound with the water's ripples. */
export class Swell {
  private readonly waves = new Float32Array(W * 4);
  private readonly surf = new Float32Array([0, 0, 0, 1]);
  private readonly sea = new Float32Array(2);
  private readonly a = new Float32Array(H * 4);
  private readonly t = new Float32Array(H * 9);
  private readonly b = new Float32Array(H * 4);
  private readonly c = new Float32Array(H * 3);
  private readonly ribs = new Float32Array(H * 8);

  /** The hulls sent this frame. */
  hulls: readonly HullShape[] = [];

  set(waves: readonly SwellWave[], height: number, hulls: readonly HullShape[], surf: Surf | null = null): void {
    this.surf.set(surf ? [surf.beat, surf.lift, surf.run, surf.breaks] : [0, 0, 0, 1]);
    this.waves.fill(0);
    waves.slice(0, W).forEach((s, i) => this.waves.set([s.amp, s.kx, s.ky, s.ph], i * 4));
    const [c0, c1] = GPU_SWELL.caps;
    this.sea[0] = Math.max(height, 0.01);
    this.sea[1] = Math.min(1, Math.max(0, (height - c0) / (c1 - c0)));
    this.hulls = hulls.slice(0, H);
    this.b.fill(0);
    hulls.slice(0, H).forEach((h, i) => {
      this.a.set([h.x, h.y, h.z, h.rim], i * 4);
      this.t.set(h.lie, i * 9);
      this.b.set([h.pivot[0], h.pivot[1] - h.yc, h.x0, h.length], i * 4);
      this.c.set([h.wet, (h.length + 2) ** 2, h.floor], i * 3);
      this.ribs.set(h.ribs, i * 8);
    });
  }

  bind(gl: WebGL2RenderingContext, p: WebGLProgram): void {
    gl.uniform4fv(loc(gl, p, 'uSwell'), this.waves);
    gl.uniform2fv(loc(gl, p, 'uSea'), this.sea);
    gl.uniform4fv(loc(gl, p, 'uBreakers'), this.surf);
    gl.uniform4fv(loc(gl, p, 'uHull'), this.a);
    gl.uniformMatrix3fv(loc(gl, p, 'uHullT'), false, this.t);
    gl.uniform4fv(loc(gl, p, 'uHullB'), this.b);
    gl.uniform3fv(loc(gl, p, 'uHullC'), this.c);
    gl.uniform4fv(loc(gl, p, 'uRibs'), this.ribs);
  }
}
