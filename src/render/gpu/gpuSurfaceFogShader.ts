// The surface fog's shaders: walls and where fog lies, the stable-fluid steps (advect, swirl, stir, pressure, carried fog); the sheet is gpuSurfaceFogSheet.ts.
import { CONTENT } from '../../content';
import { MAX_STIRS } from '../vfx/fogStirs';
import { GPU_SOLID } from './gpuSolid';

const F = CONTENT.surfaceFog;
const S = GPU_SOLID.size;
const H = GPU_SOLID.height;
/** Fluid cells across the field. */
export const FOG_N = Math.round(F.span / F.cell);
/** Sheet vertices every this many metres. */
export const SHEET_STEP = 0.5;
const f1 = (v: number): string => v.toFixed(4);

export const FOG_VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

export const NOISE = `
float hash(vec2 p){ uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334677u, 3812015801u); return float((q.x ^ q.y) * 1597334677u) / 4294967295.0; }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
const float N = ${FOG_N}.0; const float CELL = ${f1(F.cell)};
out vec4 o;
${NOISE}`;

export const SOLID = `
uniform highp sampler3D uSolid; uniform highp sampler2D uGround; uniform ivec3 uSolid0;
int solidAt(ivec3 c){ ivec3 q = c - uSolid0; if (any(lessThan(q, ivec3(0))) || any(greaterThanEqual(q, ivec3(${S}, ${S}, ${H})))) return 0; return int(texelFetch(uSolid, q, 0).r * 255.0 + 0.5); }
float groundAt(vec2 p){ vec2 g = clamp(p - vec2(uSolid0.xy), vec2(0.0), vec2(${S}.0)); return texture(uGround, (g + 0.5) / ${S + 1}.0).r + float(uSolid0.z); }`;

// Water depth over the ground (CPU texture, 1 m texels from the field's corner); needs uFog0 and SOLID.
export const WET = `
uniform sampler2D uDepth;
float wetAt(vec2 p){ return texture(uDepth, (p - uFog0 + 0.5) / ${f1(F.span + 1)}).r; }
float topAt(vec2 p){ return groundAt(p) + wetAt(p); }`;

/** Per cell: r = wall (1), else the bank pattern here (0 gap .. 0.4 bank), g = how much fog lies here (the CPU's amount + the low fog level, broken into banks and gaps). */
export const WALLS_FS = (fogAt: string): string => `${HEAD}
${SOLID}
uniform sampler3D uFogTex; uniform vec4 uFW; uniform float uFCell; uniform vec2 uFDrift;
${fogAt}
uniform sampler2D uAmount; uniform float uLive; uniform vec2 uFog0; uniform vec3 uBank;
${WET}
void main(){
  vec2 p = uFog0 + gl_FragCoord.xy * CELL; float g = groundAt(p);
  bool wall = solidAt(ivec3(floor(p), int(floor(g + 0.4)))) != 0 || solidAt(ivec3(floor(p), int(floor(g + 1.1)))) != 0;
  float live = uFW.w > 0.5 ? fogAt(vec3(p - uFDrift, g + 2.0)) * uLive : 0.0;
  // Banks ride the wind and their two layers slide apart, so the amount fog relaxes toward keeps moving and reshaping.
  vec2 q = (p - uBank.xy) / ${f1(F.banks.size)}; float m = uBank.z;
  float bank = smoothstep(0.25, 0.75, vnoise(q + vec2(m, -0.7 * m)) * 0.65 + vnoise(q * 2.7 + 5.3 - vec2(0.6 * m, 1.3 * m)) * 0.35);
  float a = clamp(texture(uAmount, gl_FragCoord.xy / N).r + live, 0.0, 1.0) * (1.0 - ${f1(F.banks.depth)} + ${f1(2 * F.banks.depth)} * bank);
  // Slope of the top surface (water counts), or fog pours into river and lake beds and heaps there.
  vec2 sl = vec2(topAt(p + vec2(0.5, 0.0)) - topAt(p - vec2(0.5, 0.0)), topAt(p + vec2(0.0, 0.5)) - topAt(p - vec2(0.0, 0.5)));
  o = vec4(wall ? 1.0 : 0.4 * bank, a, clamp(sl, -1.0, 1.0) * 0.5 + 0.5);
}`;

const READ = `
uniform sampler2D uVel, uWalls; uniform vec2 uShift;
bool inField(vec2 c){ return c.x >= 0.0 && c.y >= 0.0 && c.x < N && c.y < N; }
// Old fields are read where this cell was before the field moved (uShift cells); new cells start still.
vec2 velAt(vec2 c){ return inField(c) ? texture(uVel, c / N).xy : vec2(0.0); }
bool wallAt(vec2 c){ return inField(c) && texelFetch(uWalls, ivec2(c), 0).r > 0.5; }
// Fog is heavier than air: it slides down the ground's slope (walls' b, a) on its own.
vec2 driftAt(ivec2 c){ c = clamp(c, ivec2(0), ivec2(int(N) - 1)); return -(texelFetch(uWalls, c, 0).ba * 2.0 - 1.0) * ${f1(F.downhill)}; }
// 1 when no wall stands between cell c and a stir at s (cells): a blast behind a wall leaves this side be.
float openTo(vec2 c, vec2 s){ vec2 d = s - c; float n = min(ceil(length(d) * CELL * 2.0), 16.0);
  for (float i = 1.0; i < 16.0; i++){ if (i >= n) break; if (wallAt(c + d * (i / n))) return 0.0; } return 1.0; }`;

// The swirl pattern (dye) the air carries: it winds into spirals round eddies and slowly returns to this world-fixed pattern.
const DYE = `
const float SHARE = ${f1(F.banks.share)};
uniform vec2 uOrg;
float dyeAt(vec2 c){ vec2 q = (uOrg + c * CELL) / ${f1(F.dye.size)}; return smoothstep(0.2, 0.8, vnoise(q) * 0.6 + vnoise(q * 1.9 + 4.1) * 0.4); }
// Fog draws together where it is thicker than round about and clears where it is thinner (x: 0 thin .. 1 thick), so stirring
// folds thick and thin into each other but never blends them to one grey. The more of the ground round here is thick already
// (most), the harder it is to be: neither ever takes over. here: what the land asks for (0..1) tips which spots.
float part(float x, float here, float most){ x = clamp(x, -0.2, 1.5); return x * (1.0 - x) * (x - 0.5 + 0.35 * (here - 0.5) - 2.0 * (most - SHARE)); }`;

// Per stir: a = x, y, reach, heat clear; b = push x, push y, outward push, own pattern. The outward push is a source in the
// pressure solve, so the air itself blows out and carries the fog (heaped where it slows); lump() makes each one uneven.
const STIRS = `
uniform vec4 uStirs[${MAX_STIRS * 2}]; uniform int uStirN;
float lump(vec2 e, float seed){ return vnoise(e / (length(e) + 1e-3) * 1.7 + seed) * 2.0 - 1.0; }
float sourceAt(vec2 c){
  float r = 0.0; vec2 pm = c * CELL;
  for (int i = 0; i < ${MAX_STIRS}; i++){
    if (i >= uStirN) break;
    vec4 a = uStirs[i * 2]; vec4 b = uStirs[i * 2 + 1]; if (b.z <= 0.0) continue; vec2 e = pm - a.xy; float rr = a.z * a.z;
    float g = exp(-dot(e, e) / rr); if (g < 0.01) continue;
    g *= openTo(c, a.xy / CELL) * (1.0 + ${f1(F.lumps)} * lump(e, b.w));
    r += b.z / a.z * (2.0 - 2.0 * dot(e, e) / rr) * g;
  }
  return r;
}`;

export const CURL_FS = `${HEAD}
uniform sampler2D uVel;
vec2 v(ivec2 c){ return texelFetch(uVel, clamp(c, ivec2(0), ivec2(int(N) - 1)), 0).xy; }
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); o = vec4(0.5 * ((v(c + ivec2(1, 0)).y - v(c - ivec2(1, 0)).y) - (v(c + ivec2(0, 1)).x - v(c - ivec2(0, 1)).x)), 0.0, 0.0, 1.0); }`;

export const VEL_FS = `${HEAD}
${READ}
${STIRS}
uniform sampler2D uCurl; uniform float uDt, uSettle, uSwirl, uTime; uniform vec2 uWind, uOrg;
float curlAt(vec2 c){ return inField(c) ? texelFetch(uCurl, ivec2(c), 0).r : 0.0; }
vec2 vt(vec2 i){ return inField(i) ? texelFetch(uVel, ivec2(i), 0).xy : vec2(0.0); }
vec4 cr(float t){ float t2 = t * t, t3 = t2 * t; return 0.5 * vec4(-t3 + 2.0 * t2 - t, 3.0 * t3 - 5.0 * t2 + 2.0, -3.0 * t3 + 4.0 * t2 + t, t3 - t2); }
// Catmull-Rom back trace kept within its four middle cells: a bilinear one blurs every swirl away within a second or two.
vec2 velCubic(vec2 p){
  p -= 0.5; vec2 i = floor(p), f = p - i; vec4 wx = cr(f.x), wy = cr(f.y); vec2 r = vec2(0.0);
  for (int y = 0; y < 4; y++){ vec2 row = vec2(0.0);
    for (int x = 0; x < 4; x++) row += vt(i + vec2(x - 1, y - 1) + 0.5) * wx[x];
    r += row * wy[y]; }
  vec2 s0 = vt(i + 0.5), s1 = vt(i + vec2(1.5, 0.5)), s2 = vt(i + vec2(0.5, 1.5)), s3 = vt(i + 1.5);
  return clamp(r, min(min(s0, s1), min(s2, s3)), max(max(s0, s1), max(s2, s3)));
}
void main(){
  vec2 c = gl_FragCoord.xy;
  if (wallAt(c)) { o = vec4(0.0); return; }
  vec2 q = c + uShift;
  vec2 bk = q - velAt(q) * uDt / CELL;
  // A touch of blur on the finest scale only: the shared-grid pressure solve can't see cell-sized checkers, and the swirl keeping would feed them.
  vec2 nb = 0.25 * (velAt(bk + vec2(1, 0)) + velAt(bk - vec2(1, 0)) + velAt(bk + vec2(0, 1)) + velAt(bk - vec2(0, 1)));
  vec2 v = mix(velCubic(bk), nb, 0.15);
  // Keep the small swirls alive (vorticity confinement): numerical blur would flatten them in a second.
  vec2 g = vec2(abs(curlAt(q + vec2(1, 0))) - abs(curlAt(q - vec2(1, 0))), abs(curlAt(q + vec2(0, 1))) - abs(curlAt(q - vec2(0, 1))));
  v += uSwirl * vec2(g.y, -g.x) / (length(g) + 1e-4) * curlAt(q) * uDt;
  // A slow breeze of eddies (the curl of drifting noise) keeps still air from ever lying dead.
  vec2 pm = c * CELL; vec2 bq = (uOrg + pm) / ${f1(F.breeze.size)} + uTime * vec2(0.031, -0.023);
  vec2 bg = vec2(vnoise(bq + vec2(0.3, 0)) - vnoise(bq - vec2(0.3, 0)), vnoise(bq + vec2(0, 0.3)) - vnoise(bq - vec2(0, 0.3))) / 0.6;
  v += vec2(bg.y, -bg.x) * ${f1(F.breeze.push)} * uDt;
  v += (uWind - v) * (1.0 - exp(-uDt * uSettle));
  float k = min(1.0, uDt * 10.0);
  for (int i = 0; i < ${MAX_STIRS}; i++){
    if (i >= uStirN) break;
    vec4 a = uStirs[i * 2]; vec4 b = uStirs[i * 2 + 1]; vec2 d = pm - a.xy;
    float w = exp(-dot(d, d) / (a.z * a.z)); if (w < 0.02) continue;
    w *= openTo(c, a.xy / CELL);
    // Eddies shed round every push: a turning shove, uneven by direction, so pushed fog curls instead of leaving a round blob.
    float dl = max(length(d), 0.05); vec2 t = vec2(-d.y, d.x) / dl;
    float sw = ${f1(F.eddies)} * lump(d, b.w + 17.0) * (length(b.xy) + b.z);
    v += (b.xy + d / dl * b.z * (1.0 + ${f1(F.lumps)} * lump(d, b.w)) + t * sw - v) * w * k;
  }
  o = vec4(clamp(v, vec2(-20.0), vec2(20.0)), 0.0, 1.0);
}`;

const NEAR = `
uniform sampler2D uVel, uWalls;
bool wallAt(ivec2 c){ return texelFetch(uWalls, c, 0).r > 0.5; }
bool outAt(ivec2 c){ return c.x < 0 || c.y < 0 || c.x >= int(N) || c.y >= int(N); }`;

// Walls let nothing through them: their side counts as still air.
export const DIV_FS = `${HEAD}
${READ}
${STIRS}
vec2 v(ivec2 c, vec2 own){ if (!inField(vec2(c))) return own; if (wallAt(vec2(c))) return vec2(0.0); return texelFetch(uVel, c, 0).xy; }
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); vec2 m = texelFetch(uVel, c, 0).xy;
  float div = 0.5 * ((v(c + ivec2(1, 0), m).x - v(c - ivec2(1, 0), m).x) + (v(c + ivec2(0, 1), m).y - v(c - ivec2(0, 1), m).y));
  float src = sourceAt(gl_FragCoord.xy); o = vec4(div - src * CELL, src, 0.0, 1.0); }`;

// The pressure solve runs many times a frame, so its fields are packed: one texel holds a square of 2 x 2 cells (x y below, z w above).
export const PACK_FS = `${HEAD}
uniform sampler2D uDiv;
void main(){ ivec2 c = ivec2(gl_FragCoord.xy) * 2;
  o = vec4(texelFetch(uDiv, c, 0).r, texelFetch(uDiv, c + ivec2(1, 0), 0).r, texelFetch(uDiv, c + ivec2(0, 1), 0).r, texelFetch(uDiv, c + 1, 0).r); }`;
// Which neighbours of each of the four cells are walls: right 1, left 2, up 4, down 8.
export const SIDES_FS = `${HEAD}
${NEAR}
float w(ivec2 c){ return !outAt(c) && wallAt(c) ? 1.0 : 0.0; }
float sides(ivec2 c){ return (w(c + ivec2(1, 0)) + 2.0 * w(c - ivec2(1, 0)) + 4.0 * w(c + ivec2(0, 1)) + 8.0 * w(c - ivec2(0, 1))) / 15.0; }
void main(){ ivec2 c = ivec2(gl_FragCoord.xy) * 2; o = vec4(sides(c), sides(c + ivec2(1, 0)), sides(c + ivec2(0, 1)), sides(c + 1)); }`;
export const SOLVE_FS = `${HEAD}
uniform sampler2D uP, uDiv, uSides;
void main(){ ivec2 c = ivec2(gl_FragCoord.xy), top = ivec2(int(N) / 2 - 1); vec4 m = texelFetch(uP, c, 0);
  // Beyond the field there is no pressure; a wall gives back the cell's own.
  vec4 R = c.x < top.x ? texelFetch(uP, c + ivec2(1, 0), 0) : vec4(0.0), L = c.x > 0 ? texelFetch(uP, c - ivec2(1, 0), 0) : vec4(0.0);
  vec4 U = c.y < top.y ? texelFetch(uP, c + ivec2(0, 1), 0) : vec4(0.0), D = c.y > 0 ? texelFetch(uP, c - ivec2(0, 1), 0) : vec4(0.0);
  ivec4 s = ivec4(texelFetch(uSides, c, 0) * 15.0 + 0.5);
  vec4 r = mix(vec4(m.y, R.x, m.w, R.z), m, notEqual(s & 1, ivec4(0))), l = mix(vec4(L.y, m.x, L.w, m.z), m, notEqual(s & 2, ivec4(0)));
  vec4 u = mix(vec4(m.zw, U.xy), m, notEqual(s & 4, ivec4(0))), d = mix(vec4(D.zw, m.xy), m, notEqual(s & 8, ivec4(0)));
  o = 0.25 * (r + l + u + d - texelFetch(uDiv, c, 0)); }`;

export const GRAD_FS = `${HEAD}
${NEAR}
uniform sampler2D uP;
float at(ivec2 c){ return texelFetch(uP, c >> 1, 0)[(c.x & 1) + (c.y & 1) * 2]; }
float p(ivec2 c, float own){ if (outAt(c)) return 0.0; if (wallAt(c)) return own; return at(c); }
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); if (wallAt(c)) { o = vec4(0.0); return; } float m = at(c);
  o = vec4(texelFetch(uVel, c, 0).xy - 0.5 * vec2(p(c + ivec2(1, 0), m) - p(c - ivec2(1, 0), m), p(c + ivec2(0, 1), m) - p(c - ivec2(0, 1), m)), 0.0, 1.0); }`;

/** Fog carried by the air plus its own shove, traced back (first half of MacCormack). */
export const ADV_FS = `${HEAD}
${READ}
${STIRS}
${DYE}
uniform sampler2D uDen; uniform float uDt;
void main(){
  vec2 c = gl_FragCoord.xy; vec4 w = texelFetch(uWalls, ivec2(c), 0);
  if (w.r > 0.5) { o = vec4(0.0); return; }
  vec2 b = c + uShift - (texture(uVel, c / N).xy + driftAt(ivec2(c))) * uDt / CELL;
  o = vec4(inField(b) ? texture(uDen, b / N).rg : vec2(w.g, dyeAt(c)), 0.0, 1.0);
}`;

/** Texels across the coarse map of how much fog lies round each spot, each over the 8 m round it. */
export const MEAN_N = 16;
export const MEAN_FS = `${HEAD}
uniform sampler2D uDen;
void main(){ vec2 at = gl_FragCoord.xy / ${f1(MEAN_N)}, r = vec2(0.0); float n = 0.0;
  for (int j = 0; j < 16; j++) for (int i = 0; i < 16; i++) { vec2 q = at + (vec2(i, j) - 7.5) * ${f1(8 / 16 / F.span)};
    if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0) { r += texture(uDen, q).rg; n += 1.0; } }
  o = vec4(r / max(n, 1.0), 0.0, 1.0); }`;

// Shoved fog piles up where the shove slows and leaves a hollow where it starts (the -d div term);
// piles slump outward (d^2 spreading, like a heavy layer) and the hollow refills from round it.
export const DENS_FS = `${HEAD}
${READ}
${STIRS}
${DYE}
uniform sampler2D uDen, uFwd, uSrc, uMean; uniform float uDt, uGather, uThin;
float fw(ivec2 c, float own){ if (c.x < 0 || c.y < 0 || c.x >= int(N) || c.y >= int(N) || texelFetch(uWalls, c, 0).r > 0.5) return own; return texelFetch(uFwd, c, 0).r; }
vec2 old(vec2 c){ return texelFetch(uDen, clamp(ivec2(c), ivec2(0), ivec2(int(N) - 1)), 0).rg; }
void main(){
  vec2 c = gl_FragCoord.xy; ivec2 ci = ivec2(c); vec4 w = texelFetch(uWalls, ci, 0);
  if (w.r > 0.5) { o = vec4(0.0); return; }
  vec2 V = (texture(uVel, c / N).xy + driftAt(ci)) * uDt / CELL;
  vec2 f2 = texelFetch(uFwd, ci, 0).rg, d2 = f2;
  vec2 q = c + uShift, b = q - V;
  if (inField(q) && inField(b)) {
    // MacCormack: undo the blur of the back trace, kept within the four cells it read so it never rings.
    d2 = f2 + 0.5 * (texture(uDen, q / N).rg - texture(uFwd, (c + V) / N).rg);
    vec2 b0 = floor(b - 0.5);
    vec2 s0 = old(b0), s1 = old(b0 + vec2(1, 0)), s2 = old(b0 + vec2(0, 1)), s3 = old(b0 + vec2(1, 1));
    d2 = clamp(d2, min(min(s0, s1), min(s2, s3)), max(max(s0, s1), max(s2, s3)));
  }
  float fh = f2.x;
  float sink = 0.5 / CELL * (driftAt(ci + ivec2(1, 0)).x - driftAt(ci - ivec2(1, 0)).x + driftAt(ci + ivec2(0, 1)).y - driftAt(ci - ivec2(0, 1)).y);
  float d = d2.x * exp(-(texelFetch(uSrc, ci, 0).g + sink) * uDt);
  // Spirals wound finer than a cell would only alias into hatching: blur the dye a little.
  vec4 dn = vec4(texelFetch(uFwd, clamp(ci + ivec2(1, 0), ivec2(0), ivec2(int(N) - 1)), 0).g, texelFetch(uFwd, clamp(ci - ivec2(1, 0), ivec2(0), ivec2(int(N) - 1)), 0).g,
    texelFetch(uFwd, clamp(ci + ivec2(0, 1), ivec2(0), ivec2(int(N) - 1)), 0).g, texelFetch(uFwd, clamp(ci - ivec2(0, 1), ivec2(0), ivec2(int(N) - 1)), 0).g);
  float dye = mix(d2.y, dot(dn, vec4(0.25)), min(1.0, uDt * ${f1(F.dye.blur)}));
  dye += (dyeAt(c) - dye) * (1.0 - exp(-uDt * ${f1(F.dye.relax)}));
  vec4 nb = vec4(fw(ci + ivec2(1, 0), fh), fw(ci - ivec2(1, 0), fh), fw(ci + ivec2(0, 1), fh), fw(ci - ivec2(0, 1), fh));
  // Explicit spreading: capped where one step would overshoot (fine cells and thick heaps), or it rings into checkers.
  d += min(${f1(F.slump / 2)} * uDt / (CELL * CELL), 0.1 / max(fh, 0.05)) * (dot(nb, nb) - 4.0 * fh * fh);
  float bank = w.r * 2.5, mean = w.g / (${f1(1 - F.banks.depth)} + ${f1(2 * F.banks.depth)} * bank), low = mean * ${f1(1 - F.banks.depth)}, range = mean * ${f1(2 * F.banks.depth)};
  if (range > 0.002) {
    // Each leans on the other: thick fog and its bright swirls end up in the same places, so what is thick is plain to see.
    float x = clamp((d - low) / range, 0.0, 1.0); vec2 most = texture(uMean, c / N).rg; most.r = clamp((most.r - low) / range, 0.0, 1.0);
    d += range * part((d - low) / range, mix(bank, dye, 0.6), most.r) * ${f1(F.banks.part)} * uDt;
    dye += part(dye, mix(dyeAt(c), x, 0.6), most.g) * ${f1(F.dye.part)} * uDt;
  }
  d += (w.g - d) * (1.0 - exp(-uDt * (d < w.g ? uGather : uThin)));
  vec2 pm = c * CELL; float k = min(1.0, uDt * 10.0);
  for (int i = 0; i < ${MAX_STIRS}; i++){
    if (i >= uStirN) break;
    vec4 a = uStirs[i * 2]; if (a.w <= 0.0) continue; vec2 e = pm - a.xy;
    d *= 1.0 - a.w * exp(-dot(e, e) / (a.z * a.z)) * k * openTo(c, a.xy / CELL);
  }
  o = vec4(clamp(d, 0.0, 3.0), clamp(dye, 0.0, 1.0), 0.0, 1.0);
}`;
