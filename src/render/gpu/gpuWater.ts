// Water in motion on the graphics card: rivers flow downhill and rush white where steep, waves stir the surface (normals and vertices), rain rings, and ripples from things that fall or wade in.
import { CONTENT } from '../../content';
import { loc } from './glUtil';
import { SWELL_SHADER, Swell } from './gpuSwell';
import { SURF_SHADER } from './gpuSurf';
import { type Wader, type WakeView, WAKE_SHADER } from './gpuWaterWake';

/**
 * Shared by the terrain's vertex and fragment shaders (one function set, so lifted vertices and lit normals agree).
 * Flow: the lean of the water surface itself, read from the neighbouring water vertices 2 m either way, run through the
 * same `rules.current` as physics (types/water.ts), so the water looks as fast as it carries you: lakes still, rivers
 * at `speed`, steep stretches (rapids, falls) up to `rushSpeed` times faster and white (`foam`), all one rule.
 * Waves are fixed directions the flow only weights (crests across a river's course): a direction turned by the flow
 * would slip the phase by metres far from the world's middle, which drew the old zigzag lines and noise. Each wave and
 * ring fades out once it is finer than a few pixels (`px`: metres per pixel), so far water never turns to noise.
 * Waves, foam and the water's picture ride the flow in two phases half a `period` apart that crossfade, so places of
 * different speed never pull them into streaks however long you watch.
 * Ripples: every `splash` event (falls, wading, blows) leaves rings built from its own data: force (`least`..1) sets
 * their height and how long they last, size their wavelength, speed and the hole punched at the middle, velocity which
 * way they run strongest. They lift and drop the near water's vertices (`ringLift` m at force 1), so the surface heaves.
 * A splash also churns white water (`splashFoam`, over the first `churn` share of its life). The water's picture is
 * tinted by drifting world-space patches and flow streaks (`tint`), never a repeating tile. Puddles (wet ground) take
 * only fine rings (`puddle`: wave number, ring speed, slope), from splashes, steps (film-only, negative force) and rain.
 * Rain on open water draws little rings per half-metre cell. Everything fades with distance so far water stays calm.
 */
export const GPU_WATER = { ripples: 32, life: [2.2, 5.5], least: 0.3, speed: 1.4, period: 2.2, lift: 1.2, ringLift: 0.7, slope: 1.6, ring: 0.06, rain: 0.0035, near: [25, 140], fine: [10, 45], foam: [0.86, 0.91, 0.95], tint: [0.2, 0.3], churn: 0.6, puddle: [28, 0.45, 0.025] } as const;

const N = GPU_WATER.ripples;
/** The texture unit the water's own waves are read from. */
const FIELD = 13;
const C = CONTENT.rules.current;
const f = (x: number): string => x.toFixed(4);

export const WATER_SHADER = `
uniform vec4 uRip[${N}]; uniform vec4 uRipB[${N}]; uniform float uTime;
float wHash(vec2 p){ vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wNoise(vec2 p){ vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + 1.0), u.x), u.y); }
// About how far (m) the bank is from grid vertex ij: 0 when a cell it touches is dry, else rings of cells out to reach m
// (types/water.ts bankDistance looks the same way), so water slows and calms toward its banks instead of ending sharp.
float waterBank(sampler2D C, ivec2 ij, float cell, float reach){
  ivec2 hi = textureSize(C, 0) - 1;
  for (int q = 0; q < 4; q++) if (texelFetch(C, clamp(ij - ivec2(q & 1, q >> 1), ivec2(0), hi), 0).a < 0.99) return 0.0;
  int S = min(6, int(ceil(reach / cell)));
  for (int s = 1; s <= 6; s++) {
    if (s > S) break;
    for (int q = 0; q < 8; q++) {
      ivec2 d = ivec2(q == 0 || q == 4 || q == 6 ? 1 : q == 1 || q == 5 || q == 7 ? -1 : 0, q == 2 || q == 4 || q == 5 ? 1 : q == 3 || q == 6 || q == 7 ? -1 : 0);
      if (texelFetch(C, clamp(ij + d * s - ivec2(d.x < 0 ? 1 : 0, d.y < 0 ? 1 : 0), ivec2(0), hi), 0).a < 0.99) return (float(s) - 0.5) * cell;
    }
  }
  return reach;
}
// The current at this grid vertex: velocity in units of speed (xy) and white water 0..1 (z), as types/water.ts.
vec3 waterFlow(sampler2D H, sampler2D C, ivec2 ij, float cell){
  ivec2 hi = textureSize(H, 0) - 1; const int K = 2;
  ivec2 e = min(ij + ivec2(K, 0), hi), w = max(ij - ivec2(K, 0), ivec2(0)), n = min(ij + ivec2(0, K), hi), s = max(ij - ivec2(0, K), ivec2(0));
  bool we = texelFetch(C, e, 0).a > 0.99, ww = texelFetch(C, w, 0).a > 0.99, wn = texelFetch(C, n, 0).a > 0.99, ws = texelFetch(C, s, 0).a > 0.99, wo = texelFetch(C, ij, 0).a > 0.99;
  float h0 = texelFetch(H, ij, 0).r, hE = texelFetch(H, e, 0).r, hW = texelFetch(H, w, 0).r, hN = texelFetch(H, n, 0).r, hS = texelFetch(H, s, 0).r;
  float k = float(K) * cell;
  float dx = we && ww ? (hE - hW) / (2.0 * k) : !wo ? 0.0 : we ? (hE - h0) / k : ww ? (h0 - hW) / k : 0.0;
  float dy = wn && ws ? (hN - hS) / (2.0 * k) : !wo ? 0.0 : wn ? (hN - h0) / k : ws ? (h0 - hS) / k : 0.0;
  vec2 g = vec2(dx, dy); float m = length(g);
  if (m < 1e-5) return vec3(0.0);
  float near = smoothstep(0.0, ${f(C.bank)}, waterBank(C, ij, cell, ${f(C.bank)}));
  float rush = smoothstep(${f(C.rush[0])}, ${f(C.rush[1])}, m) * near;
  return vec3(-g / m * smoothstep(${f(C.steep[0])}, ${f(C.steep[1])}, m) * (1.0 + rush * ${f(C.rushSpeed - 1)}) * near, rush);
}
// Flow phases: how far phase ph (0 or 0.5) has drifted (m) and phase 0's weight now (1 at its least drifted moment).
// The jump each cycle is the same everywhere, so it never tears the pattern where speeds differ.
vec2 flowShift(vec2 flow, float ph){
  float t = uTime / ${f(GPU_WATER.period)} + ph;
  return flow * (fract(t) - 0.5) * ${f(GPU_WATER.period * C.speed)} + floor(t) * vec2(3.7, 6.1);
}
float flowWeight(){ return 1.0 - abs(2.0 * fract(uTime / ${f(GPU_WATER.period)}) - 1.0); }
// Waves at q: height (x) and slope (yz). Fixed directions; the flow weights those running along it (crests across).
vec3 wavesAt(vec2 q, vec2 flow, float px){
  float fl = length(flow), al = min(1.0, fl * 1.5); vec2 a = fl > 0.0 ? flow / fl : vec2(0.0);
  q += 0.3 * sin(q.yx * 0.83 + uTime * 0.5);
  vec3 s = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float t = float(i), an = t * 2.39996 + 0.4; vec2 dd = vec2(cos(an), sin(an));
    float k = 1.1 + t * 0.9, c = dot(dd, a);
    float amp = 0.016 / (1.0 + t * 0.55) * mix(1.0, 0.15 + 1.7 * c * c, al) * (1.0 - smoothstep(0.6, 1.4, k * px));
    float ph = dot(q, dd) * k - uTime * sqrt(9.8 * k) * 0.45 + t * 1.7;
    s += vec3(sin(ph), dd * k * cos(ph)) * amp;
  }
  return s * (1.0 + min(fl, 3.0) * 0.4);
}
// Waves riding the flow: the two phases blended, kept at one strength through the fade.
vec3 waterWaves(vec2 p, vec2 flow, float px){
  float w = flowWeight();
  return (wavesAt(p - flowShift(flow, 0.0), flow, px) * w + wavesAt(p - flowShift(flow, 0.5), flow, px) * (1.0 - w)) * inversesqrt(w * w + (1.0 - w) * (1.0 - w));
}
// Foam streaks: noise stretched along four fixed directions, weighted toward the flow's (never turned, as wavesAt).
// fine (0..1): how much of the finest octaves this pixel can show (they fade to their mean when under a few pixels).
float foamAt(vec2 q, vec2 a, float fine){
  float s = 0.0, ws = 1e-3;
  for (int i = 0; i < 4; i++) {
    float an = float(i) * 0.7854; vec2 d = vec2(cos(an), sin(an)); float c = dot(a, d), w = pow(c * c, 4.0) + 0.01;
    vec2 r = vec2(dot(q, d) * 0.7, dot(q, vec2(-d.y, d.x)) * 3.2);
    s += (wNoise(r) * 0.45 + wNoise(r * 2.3 + 5.1) * 0.27 + mix(0.5, wNoise(r * 5.1 + 1.7), fine) * 0.17 + mix(0.5, wNoise(r * 11.3 + 8.4), fine) * 0.11) * w; ws += w;
  }
  return s / ws;
}
// How much fine detail a pixel px metres wide can show.
float waterFine(float px){ return 1.0 - smoothstep(0.03, 0.12, px); }
// White water 0..1 at p: rushing water churns white streaks running with it, more of it the steeper; far off, its share.
float waterFoam(vec2 p, vec2 flow, float rush, float px){
  if (rush < 0.01) return 0.0;
  float fl = length(flow), w = flowWeight(); vec2 a = fl > 0.0 ? flow / fl : vec2(1.0, 0.0);
  float fi = waterFine(px);
  float n = (foamAt((p - flowShift(flow, 0.0)) * 1.6, a, fi) - 0.5) * w + (foamAt((p - flowShift(flow, 0.5)) * 1.6 + 17.0, a, fi) - 0.5) * (1.0 - w);
  n = 0.5 + n * inversesqrt(w * w + (1.0 - w) * (1.0 - w));
  float edge = 1.0 - rush * 0.8, band = 0.06 + px * 0.8, fo = smoothstep(edge, edge + band, n);
  return mix(fo, min(1.0, rush * 0.85), smoothstep(0.12, 0.45, px));
}
// The water's own picture over its surface colour (1 = as is): broad slow patches and, where it runs, faint streaks
// along the flow, drifting downstream with it in the two phases, so you can read which way a river runs and no tile
// repeats every metre.
float tintAt(vec2 q, vec2 a, float fl, float fine){
  float broad = wNoise(q * 0.3) * 0.6 + wNoise(q * 0.85 + 3.1) * 0.4;
  return (broad - 0.5) * ${f(GPU_WATER.tint[0])} + (foamAt(q * 1.1, a, fine) - 0.5) * ${f(GPU_WATER.tint[1])} * min(1.0, fl * 1.5);
}
float waterTint(vec2 p, vec2 flow, float px){
  float fl = length(flow), w = flowWeight(), fi = waterFine(px); vec2 a = fl > 0.0 ? flow / fl : vec2(1.0, 0.0);
  float n = tintAt(p - flowShift(flow, 0.0), a, fl, fi) * w + tintAt(p - flowShift(flow, 0.5) + 9.0, a, fl, fi) * (1.0 - w);
  return 1.0 + n * inversesqrt(w * w + (1.0 - w) * (1.0 - w)) * (1.0 - smoothstep(0.2, 1.0, px));
}
// Rings from splashes, plus the hole each punched: the heave's height (x, metres) and the surface slope (yz) of the
// heave and the fine rings on it together, so lit normals follow the lifted vertices. Wave numbers scale with size;
// the heave's wavelength stays over 2.5 m so the 1 m vertex grid shows it, the fine rings fade when under a few pixels.
vec3 waterRipples(vec2 p, float px){
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${N}; i++) {
    vec4 r = uRip[i], b = uRipB[i]; float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > b.w) continue;
    vec2 dv = p - r.xy; float d = length(dv) + 1e-3; vec2 u = dv / d;
    float sz = 0.45 + b.x, kw = 5.0 / sz, kl = 1.4 / sz, fade = 1.0 - age / b.w, x = d - b.x - age * ${f(GPU_WATER.speed)} * sqrt(sz / 0.6);
    float vl = length(b.yz), ahead = vl > 0.1 ? 1.0 + 0.8 * dot(u, b.yz / vl) * min(1.0, vl / 4.0) : 1.0; // strongest the way it moved
    float env = exp(-x * x * 0.9 / sz) * fade * r.w * ahead / (1.0 + d * 0.35);
    float hs = sz * sz, hk = exp(-d * d / hs - age * 3.0) * r.w; // the hole it punched, filling back in
    vec2 gh = u * (kl * cos(x * kl) * env + hk * 2.0 * d / hs);
    s += vec3((sin(x * kl) * env - hk) * ${f(GPU_WATER.ringLift)}, gh * ${f(GPU_WATER.ringLift)} + u * kw * cos(x * kw) * env * ${f(GPU_WATER.ring)} * (1.0 - smoothstep(0.6, 1.4, kw * px)));
  }
  return s;
}
${WAKE_SHADER}
${SWELL_SHADER}
${SURF_SHADER}
// Rain rings: one drop per half-metre cell (two offset grids), each ring grows and fades, then the next drop falls.
vec2 rainRings(vec2 p){
  vec2 g = vec2(0.0);
  for (int l = 0; l < 2; l++) {
    vec2 o = vec2(float(l) * 0.5), c = floor(p * 2.0 + o); float h = wHash(c + o * 7.0);
    vec2 dv = p - (c - o + 0.3 + 0.4 * vec2(h, fract(h * 7.13))) * 0.5; float d = length(dv) + 1e-3;
    float ph = fract(uTime * 0.85 + fract(h * 13.7)), x = d - ph * 0.2;
    g += dv / d * cos(x * 90.0) * exp(-x * x * 2500.0) * (1.0 - ph) * 90.0;
  }
  return g;
}
// White water a splash churns up (its own data, as the rings): a patch where it struck, spreading, and a broken crest
// riding its first ring, both fizzing into bubbles and settling over the first part of its life.
float splashFoam(vec2 p, float px){
  float s = 0.0;
  for (int i = 0; i < ${N}; i++) {
    vec4 r = uRip[i], b = uRipB[i]; float age = uTime - r.z, life = 1.0 - age / (b.w * ${f(GPU_WATER.churn)});
    if (r.w <= 0.0 || age < 0.0 || life <= 0.0) continue;
    float d = length(p - r.xy), sz = 0.45 + b.x, x = d - b.x - age * ${f(GPU_WATER.speed)} * sqrt(sz / 0.6);
    float spread = sz * sz * (1.0 + age * 2.0);
    s += (exp(-d * d / spread) + 0.6 * exp(-x * x * 5.0 / sz) / (1.0 + d * 0.4)) * life * life * r.w;
  }
  s += fieldFoam(p);
  if (s < 0.02) return 0.0;
  s = min(1.0, s);
  p += 0.22 * vec2(wNoise(p * 1.6 + uTime * 0.35), wNoise(p * 1.6 + 9.2 - uTime * 0.3)); // the bubbles never lie still
  float fi = waterFine(px), n = wNoise(p * 6.0) * 0.55 + mix(0.5, wNoise(p * 14.0 + 3.3), fi) * 0.3 + mix(0.5, wNoise(p * 31.0 + 7.7), fi) * 0.15;
  return mix(smoothstep(1.0 - s, 1.0 - s + 0.08 + px, n), s * 0.6, smoothstep(0.12, 0.45, px));
}
// Puddles: only the fine rings of every splash and step close by (a step is a film-only ripple, negative force), plus
// rain's rings. Shallow, so nothing heaves and nothing churns white.
vec2 puddleRings(vec2 p, float px, float rain){
  vec2 g = vec2(0.0); const float kw = ${f(GPU_WATER.puddle[0])};
  for (int i = 0; i < ${N}; i++) {
    vec4 r = uRip[i], b = uRipB[i]; float age = uTime - r.z, F = abs(r.w);
    if (F <= 0.0 || age < 0.0 || age > b.w) continue;
    vec2 dv = p - r.xy; float d = length(dv) + 1e-3, x = d - b.x * 0.5 - age * ${f(GPU_WATER.puddle[1])};
    g += dv / d * cos(x * kw) * exp(-x * x * 30.0) * (1.0 - age / b.w) * F / (1.0 + d * 1.5);
  }
  g *= kw * ${f(GPU_WATER.puddle[2])} * (1.0 - smoothstep(0.6, 1.4, kw * px));
  if (rain > 0.0) g += rainRings(p) * ${f(GPU_WATER.rain)} * (1.0 - smoothstep(0.01, 0.03, px));
  return g;
}
// How far a water vertex rises or falls now (d: distance from the eye).
float waterLift(vec2 p, vec2 flow, float d){
  return (waterWaves(p, flow, 0.0).x * ${f(GPU_WATER.lift)} + waterRipples(p, 0.0).x) * (1.0 - smoothstep(30.0, 80.0, d));
}
// The water surface's normal at p: waves, ripples and (in rain) rings on the swell's own slope (swell: its share here), fading with distance and pixel size (px, m).
vec3 waterNormal(vec2 p, vec2 flow, float d, float rain, float px, float swell){
  float near = 1.0 - smoothstep(${f(GPU_WATER.near[0])}, ${f(GPU_WATER.near[1])}, d), fine = 1.0 - smoothstep(${f(GPU_WATER.fine[0])}, ${f(GPU_WATER.fine[1])}, d);
  vec2 g = waterWaves(p, flow, px).yz * ${f(GPU_WATER.slope)} * near + (waterRipples(p, px).yz + fieldSlope(p)) * fine;
  if (swell > 0.0) g += swellSlope(p) * swell * swellShine(d) * (1.0 - smoothstep(1.0, 4.0, px));
  if (rain > 0.0) g += rainRings(p) * ${f(GPU_WATER.rain)} * fine * (1.0 - smoothstep(0.01, 0.03, px));
  return normalize(vec3(-g, 1.0));
}
// The water picture's slow sway (metres), on top of the flow phases.
vec2 waterSway(vec2 p){ return 0.06 * sin(uTime * vec2(0.7, 0.53) + p.yx * 0.4); }
`;

/** Recent splashes, newest overwriting the oldest; read by the terrain shaders as `uRip` and `uRipB`. */
export class Ripples {
  /** The open sea's swell and the hulls on it. */
  readonly swell = new Swell();
  private readonly a = new Float32Array(N * 4);
  private readonly b = new Float32Array(N * 4);
  private next = 0;
  /** Bodies in the water this frame, what has fallen in since the last, and the waves they make (gpuWaterWake.ts). */
  readonly waders: Wader[] = [];
  readonly drops: [number, number, number, number][] = [];
  readonly field: WakeView = { tex: null, x: 0, y: 0, on: false };

  /** Starts this frame's list of bodies wading (each frame lists them afresh). */
  clearWakes(): void {
    this.waders.length = 0;
  }

  /** A body in the water this frame: a number of its own, where, its smoothed velocity (m/s), radius (m) and how deep in it is (0..1). */
  wade(id: number, x: number, y: number, vx: number, vy: number, r: number, deep: number): void {
    this.waders.push({ id, x, y, v: Math.hypot(vx, vy), r, deep });
  }

  /** A splash's force (0..1), size (m) and velocity across the surface (m/s), starting at `time`; `film`: rings on puddles only. */
  add(x: number, y: number, force: number, size: number, vx: number, vy: number, time: number, film = false): void {
    const i = (this.next++ % N) * 4;
    const [l0, l1] = GPU_WATER.life;
    const F = GPU_WATER.least + (1 - GPU_WATER.least) * force; // even a light touch leaves a ring you can see
    this.a.set([x, y, time, film ? -F : F], i);
    this.b.set([size, vx, vy, l0 + (l1 - l0) * F], i);
    if (!film && this.drops.length < 24) this.drops.push([x, y, 0.15 + size * 0.7, 0.05 + force * 0.16]);
  }

  bind(gl: WebGL2RenderingContext, p: WebGLProgram): void {
    this.swell.bind(gl, p);
    gl.uniform4fv(loc(gl, p, 'uRip'), this.a);
    gl.uniform4fv(loc(gl, p, 'uRipB'), this.b);
    gl.activeTexture(gl.TEXTURE0 + FIELD);
    gl.bindTexture(gl.TEXTURE_2D, this.field.tex);
    gl.uniform1i(loc(gl, p, 'uField'), FIELD);
    gl.uniform3f(loc(gl, p, 'uFieldW'), this.field.x, this.field.y, this.field.on ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
  }
}
