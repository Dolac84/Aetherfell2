// GLSL of standing grass: every blade a line of single pixels, bent as a rod by the air, bodies and feet, dark at the dirt
import { BLADES as B } from '../../content/tallGrass';
import { SURFACE_FOG } from '../../content/surfaceFog';
import { SURFACE_OUT } from './gpuSurfaces';
import { TRACKS_SHADER } from './gpuTracks';
import { YEAR_SHADER } from './gpuYear';

const f = (n: number): string => n.toFixed(4);

/**
 * One instance is a tile, one blade is four points up it (`gl_VertexID`: blade x 4 + point), all worked out here from
 * the tile's place: the card is sent a tile's corners and nothing per blade. A blade bends as a rod of one length: its
 * lean grows evenly from its foot, so the dirt end hardly moves and a hard push lays it over instead of stretching it.
 */
export const BLADES_VS = (kinds: number): string => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
${YEAR_SHADER}
${TRACKS_SHADER}
uniform mat4 uVP; uniform vec3 uEye; uniform float uTime;
uniform sampler2D uAir; uniform vec4 uAirW;
uniform vec4 uBody[${B.body.most}]; uniform int uBodies; // x, y, feet, radius
// Per kind of grass: shortest, tallest, give, dry share; colour, turn row; dry colour.
uniform vec4 uKind[${kinds * 3}];
in vec4 aCell;   // tile x, y, how grown (0..1), kind
in vec4 aGround; // ground height at its corners (00 10 01 11)
in vec4 aThick;  // how deep in a patch its corners are (0..1)
out vec3 vCol; out vec3 vNrm; out float vDist;
uvec3 pcg(uvec3 v){ v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
vec3 rnd(ivec3 k){ return vec3(pcg(uvec3(k)) >> 8u) / 16777216.0; }
float bil(vec4 c, vec2 u){ return mix(mix(c.x, c.y, u.x), mix(c.z, c.w, u.x), u.y); }
void none(){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0); vNrm = vec3(0.0, 0.0, 1.0); vDist = 0.0; }
void main(){
  int id = gl_VertexID >> 2; float t = float(gl_VertexID & 3) / 3.0;
  ivec2 c = ivec2(floor(aCell.xy + 0.5)); int k = int(aCell.w + 0.5) * 3;
  vec4 form = uKind[k]; vec4 mid = uKind[k + 1];
  // Tufts, not an even lawn: each blade stands near its tuft's middle and leans a little out of it.
  int tuft = id % ${B.tufts};
  vec3 a = rnd(ivec3(c, tuft + 1000)), r = rnd(ivec3(c, id)), q = rnd(ivec3(c.yx, id + 400));
  vec2 out2 = vec2(cos(r.x * 6.2832), sin(r.x * 6.2832));
  float wide = 0.05 + 0.3 * r.y * (0.5 + a.z);
  vec2 uv = a.xy * 1.2 - 0.1 + out2 * wide; vec2 p = aCell.xy + uv;
  float thick = bil(aThick, clamp(uv, 0.0, 1.0));
  // Ragged at a patch's rim: fewer and shorter blades. Further off fewer again, each sinking away at its own distance.
  float grow = clamp((thick * 1.5 - q.x) * 4.0, 0.0, 1.0) * (0.55 + 0.45 * thick) * aCell.z;
  float far = mix(${f(B.range)}, ${f(B.full)}, (float(id) + r.z) / ${f(B.count)});
  float z = bil(aGround, uv), dist = distance(uEye, vec3(p, z));
  grow *= 1.0 - smoothstep(far - 1.0, far, dist);
  if (grow < 0.05) { none(); return; }
  float len = mix(form.x, form.y, a.z * 0.45 + q.y * 0.55) * grow;
  // What leans it: its own growth, the air round it, bodies in it.
  vec2 lean = out2 * (0.1 + 0.35 * r.y);
  float give = form.z * (0.75 + 0.5 * q.z);
  if (uAirW.z > 0.0) {
    vec2 v = textureLod(uAir, (p - uAirW.xy) / ${f(SURFACE_FOG.span)}, 0.0).xy; float s = length(v);
    float b = s / (s + ${f(B.air.half)}) * ${f(B.air.most)};
    // A blade springs in moving air at its own beat; still air leaves it still.
    float beat = uTime * 6.2832 * mix(${f(B.air.beat[0])}, ${f(B.air.beat[1])}, r.z) + q.x * 6.2832;
    lean += (v / max(s, 1e-3) * (1.0 + ${f(B.air.shiver)} * sin(beat)) + vec2(-v.y, v.x) / max(s, 1e-3) * ${f(B.air.shiver)} * cos(beat * 0.83)) * b * give;
  }
  for (int i = 0; i < uBodies; i++) {
    vec4 o = uBody[i]; vec2 d = p - o.xy; float l = length(d), far2 = o.w + ${f(B.body.reach)};
    if (l < far2 && o.z < z + len && o.z > z - ${f(B.body.tall)}) lean += (l > 0.01 ? d / l : out2) * ${f(B.body.lean)} * form.z * (1.0 - smoothstep(o.w * 0.6, far2, l));
  }
  float bend = min(length(lean), ${f(B.air.most)}); vec2 dir = lean / max(length(lean), 1e-4);
  // Trodden: it lies from the foot up, and rises as the print fills in.
  float flat1 = trackAt(p).y * form.z; float foot = 1.42 * smoothstep(0.0, 0.7, flat1);
  bend = max(0.05, min(bend, 1.75 - foot));
  float ang = foot + bend * t;
  vec2 rod = vec2(cos(foot) - cos(ang), sin(ang) - sin(foot)) * len / bend;
  vec3 w = vec3(p + dir * rod.x, z - 0.02 + rod.y);
  gl_Position = uVP * vec4(w, 1.0); vDist = max(0.0, gl_Position.w);
  // Colour: its kind's through the year, dry ones among the green, dark at the dirt (more so deep in a patch), pale at the tip.
  float land = yrLand(z); vec3 turn = yrTurn(int(mid.w + 0.5), land).rgb;
  float dry = step(1.0 - form.w, r.z) * (0.6 + 0.4 * a.x);
  vec3 col = mix(mid.rgb, uKind[k + 2].rgb, dry + (1.0 - dry) * 0.3 * t * a.y) * (0.84 + 0.3 * q.y) * turn;
  float lie = yrLie(p, land);
  col = mix(col, YR_SNOW, lie * smoothstep(0.35, 1.0, t) * 0.85);
  float dirt = mix(${f(B.foot[0])}, ${f(B.foot[1])}, thick * grow), up = max(t, 0.35 * smoothstep(0.0, 0.7, flat1));
  vCol = col * (up < 0.45 ? mix(dirt, 0.92, up / 0.45) : mix(0.92, ${f(B.tip)}, (up - 0.45) / 0.55));
  // Lit as the ground it stands on, tipped the way it leans: grass laid over by a gust catches the light together.
  vNrm = vec3(dir * sin(ang) * 0.55, 1.0);
}`;

export const BLADES_FS = `#version 300 es
precision highp float;
uniform vec3 uFog; uniform float uFogDist;
${SURFACE_OUT}
in vec3 vCol; in vec3 vNrm; in float vDist; layout(location = 0) out vec4 o;
void main(){
  surfaceOut(vCol, normalize(vNrm), 1.0, 0.0);
  o = vec4(uFog * min(0.97, 1.0 - exp(-vDist / uFogDist)), 1.0);
}`;
