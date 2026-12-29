// GLSL for the map's clods on their way: each whole piece of the land the miniature is built from flies as one body between the open runebook's pages and its place in the model
import { YEAR_SHADER } from './gpuYear';
import { MINI_EASE } from '../miniMap';
import { MINI_CELL, MINI_LAND } from './gpuMiniMapShader';

/**
 * One box for every column of the model, read from the same land by the same `cellAt`; the columns of a clod (2^uClod
 * wide) fly, turn and land together, so it is the very piece of land that then stands there. `uClock` runs through the
 * opening (and back through it to close): a clod leaves the page `uStream.y` seconds before the edge of the growing land
 * reaches it.
 */
export const STREAM_VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 uVP0; uniform vec3 uC;
${MINI_LAND}
uniform float uClock, uBack, uTime, uSat, uPatch; uniform int uHalf;
uniform vec3 uStream; uniform float uSpan;
uniform vec3 uPage, uPageR, uPageU, uOut, uRight;
uniform vec4 uFly;
out vec3 vCol, vAt; flat out vec3 vN; flat out float vFace; flat out float vHot; out float vBelow; flat out ivec2 vC;
const int IDX[36] = int[36](0,2,6, 0,6,4, 1,5,7, 1,7,3, 0,4,5, 0,5,1, 2,3,7, 2,7,6, 0,1,3, 0,3,2, 4,6,7, 4,7,5);
const vec3 NRM[6] = vec3[6](vec3(-1,0,0), vec3(1,0,0), vec3(0,-1,0), vec3(0,1,0), vec3(0,0,-1), vec3(0,0,1));
${YEAR_SHADER}
${MINI_CELL}
vec3 turn(vec3 v, vec3 a, float w){ float c = cos(w), s = sin(w); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }
void main(){
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vCol = vec3(0.0); vAt = vec3(0.0); vN = vec3(0.0, 0.0, 1.0); vFace = 1.0; vHot = 0.0; vBelow = 0.0; vC = ivec2(0);
  int n = 2 * uHalf + 1;
  ivec2 c = ivec2(gl_InstanceID % n, gl_InstanceID / n) - uHalf;
  vec2 mc = (vec2(c) + 0.5 - uF) * uS;
  if (length(mc) > uR) return;
  float share = clamp(lateOf(c, mc) / uSpan, 0.0, 1.0);
  float arrive = uStream.x + uStream.y + uStream.z * pow(share, ${(1 / MINI_EASE).toFixed(4)});
  float f = (uClock - arrive) / uStream.y + 1.0;
  // Once landed it is the model's own (a moment of both, so nothing blinks).
  if (f <= 0.0 || f > 1.03) return;
  Cell k = cellAt(c);
  f = min(f, 1.0);
  ivec2 g2 = clodOf(c);
  float h1 = hash(g2 * 3 + 11), h2 = hash(g2 * 5 + 7), h3 = hash(g2 * 7 + 3);
  // Out: thrown up, slowing as it turns to be seen, then set down hard. Back: a slow lift, then drawn in faster and faster.
  float g = mix(f + 0.1 * sin(6.2832 * f), 1.0 - (1.0 - f) * (1.0 - f), uBack);
  vec3 mid = vec3(clodMid(g2), -0.5 * uIsl.x);
  vec3 P3 = uC + mid;
  vec3 P0 = uPage + uPageR * (h1 * 1.4 - 0.7) + uPageU * (h2 * 1.4 - 0.7);
  vec3 P1 = P0 + uOut * (0.8 + 0.3 * h3);
  vec3 P2 = P3 + vec3(0.0, 0.0, uFly.x * (0.7 + 0.6 * h1));
  float e = 1.0 - g;
  vec3 at = P0 * e * e * e + 3.0 * P1 * e * e * g + 3.0 * P2 * e * g * g + P3 * g * g * g;
  float arm = sin(3.1416 * g) * uFly.y * mix(1.0, 1.4, uBack) * (0.35 + 0.65 * h2);
  float w = 6.2832 * (h3 + g * uFly.z);
  at += (uRight * cos(w) + normalize(uOut) * sin(w)) * arm;
  float size = mix(0.1, 1.0, smoothstep(0.1, 1.0, g)) * smoothstep(0.12, 0.45, length(at));
  int i = IDX[gl_VertexID];
  vec3 q = vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1)) - 0.5;
  float tall = k.top - k.bot;
  vec3 local = vec3(mc, 0.5 * (k.top + k.bot) * uS) - mid + q * vec3(1.0, 1.0, tall) * uS;
  vec3 axis = normalize(vec3(h1 - 0.5, h2 - 0.5, h3 - 0.45));
  float tumble = (1.0 - g) * uFly.w * (0.5 + h2);
  vec3 face = NRM[gl_VertexID / 6];
  vN = turn(face, axis, tumble);
  vFace = face.z;
  vBelow = (0.5 - q.z) * tall;
  vC = c;
  vCol = k.col.rgb * (1.0 + (k.r - 0.5) * 2.0 * uPatch);
  vCol = mix(vec3(dot(vCol, vec3(0.299, 0.587, 0.114))), vCol, uSat);
  vHot = 0.8 * (1.0 - g) * (1.0 - g) * (1.0 - g);
  vAt = at + turn(local, axis, tumble) * size;
  gl_Position = uVP0 * vec4(vAt, 1.0);
}`;

export const STREAM_FS = `#version 300 es
precision highp float; precision highp int;
uniform vec3 uL; uniform vec3 uSun; uniform float uDay, uGlow, uShade, uSides, uSoilDepth; uniform vec3 uArc, uSoil, uRock; uniform vec4 uPlane;
in vec3 vCol, vAt; flat in vec3 vN; flat in float vFace; flat in float vHot; in float vBelow; flat in ivec2 vC; out vec4 o;
float hash(ivec2 c){ uint h = uint(c.x) * 1664525u ^ uint(c.y) * 22695477u; h ^= h >> 13; h *= 1274126177u; h ^= h >> 16; return float(h & 65535u) / 65535.0; }
void main(){
  if (dot(uPlane.xyz, vAt) <= uPlane.w) discard;
  float lam = max(0.0, dot(vN, uL));
  vec3 light = mix(vec3(1.0), mix(vec3(0.55), uSun, 0.7) * (0.45 + 0.75 * lam), uShade);
  float r2 = hash(vC * 7 + ivec2(int(floor(vBelow * 2.0)), 3));
  vec3 base = vCol;
  float stone = vFace < -0.5 ? 1.0 : 0.0;
  if (abs(vFace) < 0.5) {
    base = mix(base * uSides, uSoil * (0.85 + 0.3 * r2), clamp((vBelow - 0.5) / uSoilDepth, 0.0, 1.0));
    stone = clamp((vBelow - uSoilDepth - 0.5) / 2.0, 0.0, 1.0);
  }
  base = mix(base, uRock * (0.8 + 0.4 * r2), stone);
  o = vec4(base * light * (0.35 + 0.65 * uDay) + base * uGlow + uArc * vHot, 1.0);
}`;
