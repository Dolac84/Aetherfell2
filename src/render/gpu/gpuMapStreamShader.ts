// GLSL for the map's blocks on their way: each block of land the miniature is built from flies as a little cube between the open runebook's pages and its place in the model
import { YEAR_SHADER } from './gpuYear';
import { MINI_EASE } from '../miniMap';
import { MINI_CELL, MINI_LAND } from './gpuMiniMapShader';

/**
 * One cube for every column of the model, read from the same land by the same `cellAt`, so it is the very block that then
 * stands there. `uClock` runs through the opening (and back through it to close): a cube leaves the page `uStream.y`
 * seconds before the edge of the growing land reaches its column, lands on it, and rides it up until the column stands.
 */
export const STREAM_VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 uVP0; uniform vec3 uC;
${MINI_LAND}
uniform float uClock, uBack, uTime, uSat; uniform int uHalf;
uniform vec3 uStream; uniform float uSpan;
uniform vec3 uPage, uPageR, uPageU, uOut, uRight;
uniform vec4 uFly;
out vec3 vCol; flat out vec3 vN; flat out float vHot;
const int IDX[36] = int[36](0,2,6, 0,6,4, 1,5,7, 1,7,3, 0,4,5, 0,5,1, 2,3,7, 2,7,6, 0,1,3, 0,3,2, 4,6,7, 4,7,5);
const vec3 NRM[6] = vec3[6](vec3(-1,0,0), vec3(1,0,0), vec3(0,-1,0), vec3(0,1,0), vec3(0,0,-1), vec3(0,0,1));
${YEAR_SHADER}
${MINI_CELL}
vec3 turn(vec3 v, vec3 a, float w){ float c = cos(w), s = sin(w); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }
void main(){
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vCol = vec3(0.0); vN = vec3(0.0, 0.0, 1.0); vHot = 0.0;
  int n = 2 * uHalf + 1;
  ivec2 c = ivec2(gl_InstanceID % n, gl_InstanceID / n) - uHalf;
  vec2 mc = (vec2(c) + 0.5 - uF) * uS;
  float d = length(mc);
  if (d > uR) return;
  float r = hash(c + uCell0);
  float share = clamp(lateAt(mc, r) / uSpan, 0.0, 1.0);
  float arrive = uStream.x + uStream.y + uStream.z * pow(share, ${(1 / MINI_EASE).toFixed(4)});
  float f = (uClock - arrive) / uStream.y + 1.0;
  if (f <= 0.0) return;
  Cell k = cellAt(c);
  if (k.q >= 1.0) return;
  f = min(f, 1.0);
  float h1 = hash(c * 3 + 11), h2 = hash(c * 5 + 7), h3 = hash(c * 7 + 3);
  // Out: a burst that slows as it opens, then falls hard onto its place. Back: a slow lift, then drawn in faster and faster.
  float g = mix(f + 0.16 * sin(6.2832 * f), 1.0 - (1.0 - f) * (1.0 - f), uBack);
  vec3 P3 = uC + vec3(mc, (k.top - 0.5) * uS);
  vec3 P0 = uPage + uPageR * (h1 * 2.0 - 1.0) + uPageU * (h2 * 2.0 - 1.0);
  vec3 P1 = P0 + uOut * (1.0 + 0.4 * h3);
  vec3 P2 = P3 + vec3(0.0, 0.0, uFly.x * (0.6 + 0.8 * h1));
  float e = 1.0 - g;
  vec3 at = P0 * e * e * e + 3.0 * P1 * e * e * g + 3.0 * P2 * e * g * g + P3 * g * g * g;
  // The stream twists about itself, tighter the nearer the book.
  float arm = sin(3.1416 * g) * uFly.y * mix(1.0, 1.6, uBack) * (0.35 + 0.65 * h2);
  float w = 6.2832 * (h3 + g * uFly.z) + uTime * 2.0;
  at += (uRight * cos(w) + normalize(uOut) * sin(w)) * arm;
  float size = uS * mix(0.12, 1.0, smoothstep(0.0, 0.75, g)) * smoothstep(0.12, 0.45, length(at));
  int face = gl_VertexID / 6;
  int i = IDX[gl_VertexID];
  vec3 q = vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1)) - 0.5;
  vec3 axis = normalize(vec3(h1 - 0.5, h2 - 0.5, h3 - 0.45));
  float tumble = (1.0 - g) * uFly.w * (0.5 + h2);
  vN = turn(NRM[face], axis, tumble);
  vCol = mix(vec3(dot(k.col.rgb, vec3(0.299, 0.587, 0.114))), k.col.rgb, uSat) * (0.9 + 0.2 * r);
  vHot = 0.8 * (1.0 - g) * (1.0 - g) * (1.0 - g) + (h2 > 0.93 ? 0.7 * (1.0 - g) : 0.0) + 0.35 * (1.0 - k.q) * step(1.0, f);
  gl_Position = uVP0 * vec4(at + turn(q, axis, tumble) * size, 1.0);
}`;

export const STREAM_FS = `#version 300 es
precision highp float;
uniform vec3 uL; uniform vec3 uSun; uniform float uDay, uGlow, uShade, uSides; uniform vec3 uArc;
in vec3 vCol; flat in vec3 vN; flat in float vHot; out vec4 o;
void main(){
  float lam = max(0.0, dot(vN, uL));
  vec3 light = mix(vec3(1.0), mix(vec3(0.55), uSun, 0.7) * (0.45 + 0.75 * lam), uShade);
  vec3 base = vCol * mix(uSides, 1.0, vN.z * 0.5 + 0.5);
  o = vec4(base * light * (0.35 + 0.65 * uDay) + base * uGlow + uArc * vHot * 1.1, 1.0);
}`;
