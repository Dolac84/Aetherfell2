// GLSL of standing grass: every blade a ribbon one ground pixel wide, bent as a rod by the air, bodies and feet, its foot the ground it grows from
import { BLADES as B } from '../../content/tallGrass';
import { SURFACE_FOG } from '../../content/surfaceFog';
import { SWAY } from '../../content/sway';
import { DEEP } from './gpuBladePlots';
import { GRASS_SHADE, GROUND_UNDER } from './gpuBladeShade';
import { SURFACE_OUT } from './gpuSurfaces';
import { WIND_NOISE } from './gpuSway';
import { TRACKS_SHADER } from './gpuTracks';
import { YEAR_SHADER } from './gpuYear';

const f = (n: number): string => n.toFixed(4);

/**
 * One instance is a tile, one blade is eight corners (`gl_VertexID`: blade x 8 + height x 2 + side), all worked out here from
 * the tile's place and the one layout every tile shares (gpuBlades.ts bladeLayout), shifted and turned by the tile's own number.
 * A blade bends as a rod of one length: its lean grows evenly from its foot, so the dirt end hardly moves and a hard push
 * lays it over instead of stretching it. How many stand falls with distance, each fading away at its own, never shrinking; one narrower
 * than a screen pixel is drawn a pixel wide, so far grass never sparkles.
 */
export const BLADES_VS = (kinds: number): string => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
${YEAR_SHADER}
${TRACKS_SHADER}
uniform mat4 uVP; uniform vec3 uEye; uniform float uTime, uPixel; // uPixel: how wide a screen pixel is, a metre off
uniform sampler2D uAir; uniform vec4 uAirW; uniform vec4 uWave;
${WIND_NOISE}
${GROUND_UNDER}
${GRASS_SHADE}
uniform vec4 uBody[${B.body.most}]; uniform int uBodies; // x, y, feet, radius; -1: too far off for bodies, tracks and the air's own field
// Per kind of grass: shortest, tallest, give, dry share; colour, turn row; dry colour, how much it shades the ground (less than none: mown); its ground's far colour, turn row.
uniform vec4 uKind[${kinds * 4}];
in vec4 aTexel;  // the blade's texel in the tile, its tuft's number
in vec4 aOwn;    // four numbers of its own (0..255)
in vec4 aCell;   // tile x, y, when it began to grow, its kind and how deep in a patch its corners are (gpuBladePlots.ts DEEP)
in vec4 aGround; // ground height at its corners (00 10 01 11)
flat out vec3 vCol; flat out vec3 vTip; flat out vec3 vFoot; flat out vec4 vForm; flat out float vShow; out vec3 vNrm; out float vDist, vUp, vSide;
float bil(vec4 c, vec2 u){ return mix(mix(c.x, c.y, u.x), mix(c.z, c.w, u.x), u.y); }
// Where a blade a metre long is a share t of the way up: out along its lean, and up.
vec2 rodAt(float foot, float bend, float t){ float a = foot + bend * t; return vec2(cos(foot) - cos(a), sin(a) - sin(foot)) / bend; }
void none(){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vTip = vFoot = vec3(0.0); vForm = vec4(1.0); vShow = 0.0; vNrm = vec3(0.0, 0.0, 1.0); vDist = vUp = vSide = 0.0; }
void main(){
  int id = gl_VertexID >> 3; float t = float((gl_VertexID >> 1) & 3) / 3.0, side = float(gl_VertexID & 1) - 0.5;
  ivec2 c = ivec2(floor(aCell.xy + 0.5));
  // The tile's own number: which way round its layout lies, how far it is shifted, and what is added to every blade's numbers.
  uint h = uint(c.x) * 0x9e3779b1u ^ uint(c.y) * 0x85ebca77u; h = (h ^ (h >> 15u)) * 0x2c1b3c6du; h ^= h >> 13u; h *= 0x297a2d39u; h ^= h >> 16u;
  vec4 own = fract((aOwn + 0.5) / 256.0 + vec4(h & 255u, (h >> 8u) & 255u, (h >> 16u) & 255u, h >> 24u) / 256.0);
  // How many stand this far off; the last of them are fading in. Most blades of a far plot end here.
  float dist = distance(uEye, vec3(aCell.xy + 0.5, aGround.x));
  float many = ${f(B.count)} * pow(min(1.0, ${f(B.full)} / dist), ${f(B.fall)}) * clamp((${f(B.range)} - dist) / ${f(B.rim)}, 0.0, 1.0);
  float show = clamp((many - float(id) - own.w) / max(${f(B.fade)} * many, 0.05), 0.0, 1.0);
  if (show <= 0.0) { none(); return; }
  ivec2 e = ivec2(aTexel.xy); if ((h & 0x10000u) != 0u) e = e.yx; if ((h & 0x20000u) != 0u) e.x = -e.x;
  e = (e + ivec2(h & 15u, (h >> 4u) & 15u)) & ${B.texels - 1};
  vec2 uv = (vec2(e) + 0.5) / ${f(B.texels)}, p = aCell.xy + uv;
  int what = int(aCell.w + 0.5), k = what / ${DEEP ** 4} * 4;
  float thick = bil(vec4(ivec4(what / ${DEEP ** 3}, what / ${DEEP ** 2}, what / ${DEEP}, what) % ${DEEP}) * ${f(1 / (DEEP - 1))}, uv);
  // Ragged at a patch's rim: fewer and shorter blades.
  float grow = clamp((thick * 1.5 - own.x) * 4.0, 0.0, 1.0) * (0.55 + 0.45 * thick) * clamp((uTime - aCell.z) / ${f(B.rise)}, 0.0, 1.0);
  if (grow < 0.05) { none(); return; }
  vec4 form = uKind[k]; vec4 mid = uKind[k + 1];
  float tuft = fract(aTexel.z / 256.0 + float((h >> 20u) & 255u) / 256.0), z = bil(aGround, uv);
  float len = mix(form.x, form.y, tuft * 0.45 + own.y * 0.55) * grow;
  // What leans it: its own growth, the air round it, bodies in it.
  float turn = own.x * 6.2832; vec2 out2 = vec2(cos(turn), sin(turn)), lean = out2 * (0.06 + 0.3 * own.y);
  float give = form.z * (0.75 + 0.5 * own.z);
  // Near by the surface fog's own moving air; past its field the wind, in gusts that roll with it.
  vec2 v = vec2(0.0); float out1 = 1.0;
  if (uBodies >= 0 && uAirW.z > 0.0) {
    vec2 q = (p - uAirW.xy) / ${f(SURFACE_FOG.span)}, r = abs(q - 0.5); out1 = smoothstep(0.38, 0.48, max(r.x, r.y));
    if (out1 < 1.0) v = textureLod(uAir, q, 0.0).xy;
  }
  if (out1 > 0.0 && uWave.z > 0.0) {
    vec2 q = vec2(dot(p, uWave.xy) - uWave.w, dot(p, vec2(-uWave.y, uWave.x)) * ${f(SWAY.wave.across)}) / ${f(SWAY.wave.length)};
    v = mix(v, uWave.xy * uWave.z * ${f(SWAY.full * 0.5)} * (0.4 + 1.2 * windNoise(q)), out1);
  }
  float s = length(v);
  if (s > 0.01) {
    // A blade springs in moving air at its own beat; still air leaves it still.
    float b = s / (s + ${f(B.air.half)}) * ${f(B.air.most)}, beat = uTime * 6.2832 * mix(${f(B.air.beat[0])}, ${f(B.air.beat[1])}, own.z) + turn;
    lean += (v * (1.0 + ${f(B.air.shiver)} * sin(beat)) + vec2(-v.y, v.x) * ${f(B.air.shiver)} * cos(beat * 0.83)) / s * b * give;
  }
  for (int i = 0; i < uBodies; i++) {
    vec4 o = uBody[i]; vec2 d = p - o.xy; float l = length(d), far = o.w + ${f(B.body.reach)};
    if (l < far && o.z < z + len && o.z > z - ${f(B.body.tall)}) lean += (l > 0.01 ? d / l : out2) * ${f(B.body.lean)} * form.z * (1.0 - smoothstep(o.w * 0.6, far, l));
  }
  float hard = length(lean), bend = min(hard, ${f(B.air.most)}); vec2 dir = lean / max(hard, 1e-4);
  // Trodden: it lies from the foot up, and rises as the print fills in.
  float flat1 = uBodies < 0 ? 0.0 : smoothstep(0.0, 0.7, trackAt(p).z * form.z), foot = 1.42 * flat1;
  bend = max(0.05, min(bend, 1.75 - foot));
  float ang = foot + bend * t;
  // A joint that blades farther off do without is on the straight line past it by then, so its going never shows.
  int j = (gl_VertexID >> 1) & 3;
  vec2 rod = rodAt(foot, bend, t);
  if (j == 1) rod = mix(rod, rodAt(foot, bend, ${f(2 / 3)}) * 0.5, smoothstep(${f(B.bends[0].to * 0.5)}, ${f(B.bends[0].to)}, dist));
  if (j == 2) rod = mix(rod, rodAt(foot, bend, 1.0) * ${f(2 / 3)}, smoothstep(${f(B.bends[1].to * 0.6)}, ${f(B.bends[1].to)}, dist));
  rod *= len;
  vec3 w = vec3(p + dir * rod.x, z - 0.02 + rod.y), to = w - uEye;
  // The ribbon turns its face to the eye.
  vec3 across = cross(vec3(dir * sin(ang), cos(ang)), to); float wide = max(${f(1 / B.texels)}, uPixel * length(to));
  gl_Position = uVP * vec4(w + across / max(length(across), 1e-4) * side * wide, 1.0); vDist = max(0.0, gl_Position.w);
  vUp = t * len * ${f(B.texels)}; vSide = side * 2.0;
  vForm = vec4(len * ${f(B.texels)}, uKind[k + 2].w < 0.0 ? 0.0 : 1.0, flat1, own.x * 64.0); vShow = show;
  // Lit as the slope it stands on, tipped the way it leans: grass laid over by a gust catches the light together.
  vec2 slope = vec2(mix(aGround.y - aGround.x, aGround.w - aGround.z, uv.y), mix(aGround.z - aGround.x, aGround.w - aGround.y, uv.x));
  vNrm = normalize(vec3(-slope, 1.0)) + vec3(dir * sin(ang) * 0.55 * t * show, 0.0);
  // The colours are the whole blade's, taken from the last corner of each triangle: one of these.
  vCol = vTip = vFoot = vec3(0.0); if ((gl_VertexID & 1) == 1 || j == 0) return;
  // Its foot is the ground there, in the same shade; its kind's colour through the year, dry ones among the green, pale at the tip.
  float land = yrLand(z), lie = yrLie(p, land), soak = 1.0 - 0.2 * uRainWet;
  vec4 under = uKind[k + 3]; vec3 year = yrTurn(int(mid.w + 0.5), land).rgb * (0.7 + 0.42 * own.y);
  vec3 ground = groundUnder(p, under.rgb, yrTurn(int(under.w + 0.5), land).rgb, lie, dist, uPixel * dist * ${f(B.texels)});
  vFoot = underGrass(ground, thick * abs(uKind[k + 2].w), dist);
  float dry = step(1.0 - form.w, own.z) * (0.6 + 0.4 * tuft), of = mix(${f(B.foot.near)}, ${f(B.foot.far[0])}, smoothstep(${f(B.foot.far[1])}, ${f(B.foot.far[2])}, dist));
  vec3 col = mix(mid.rgb, uKind[k + 2].rgb, dry) * year * soak;
  vCol = mix(col, ground, of);
  vTip = mix(mix(mix(col, uKind[k + 2].rgb * year * soak, (1.0 - dry) * 0.3 * tuft), YR_SNOW, lie * 0.85) * ${f(B.tip)}, ground, of);
}`;

export const BLADES_FS = `#version 300 es
precision highp float;
uniform vec3 uFog; uniform float uFogDist;
${SURFACE_OUT}
flat in vec3 vCol; flat in vec3 vTip; flat in vec3 vFoot; flat in vec4 vForm; flat in float vShow; // texels tall, whether it has a tip, how flat it is trodden, its own number
in vec3 vNrm; in float vDist, vUp, vSide; layout(location = 0) out vec4 o;
void main(){
  // Its last texels narrow to a tip, but never to less than a screen pixel.
  float wide = fwidth(vSide), step1 = fwidth(vUp), at = floor(vUp);
  if (vForm.y > 0.0 && abs(vSide) > max(mix(${f(B.point.wide)}, 1.0, (vForm.x - vUp) / ${f(B.point.texels)}), 0.6 * wide)) discard;
  // Coloured texel by texel up the blade, like the ground it stands on; evenly where a screen pixel holds more than one.
  float fine = clamp(2.0 - step1 * 1.5, 0.0, 1.0);
  float t = mix(vUp, at + 0.5, fine) / max(vForm.x, 1.0), up = clamp(max(t, 0.35 * vForm.z), 0.0, 1.0);
  // Fading in: its texels come one by one while it is still the ground's colour, so neither the ground nor the sky behind shows a jump.
  if (fract(sin(at * 39.3468 + vForm.w * 11.135) * 24634.6345) * fine > vShow / 0.4) discard;
  float grain = fract(sin(at * 12.9898 + vForm.w * 78.233) * 43758.5453) - 0.5, own = smoothstep(0.0, ${f(B.foot.until)}, up);
  vec3 col = mix(vFoot, mix(vCol, vTip, max(0.0, up - 0.45) / 0.55) * (1.0 + ${f(B.grain)} * grain * fine), own * smoothstep(0.25, 1.0, vShow));
  surfaceOut(col, normalize(vNrm), 1.0, 0.0);
  o = vec4(uFog * min(0.97, 1.0 - exp(-vDist / uFogDist)), 1.0);
}`;
