// Shader text that paints the ground's maps: each texel's colour and height from its place in the world, whose tile it belongs to, stones and roots
import { SURFACES } from '../../content/surfaces';
import { TEX } from '../materials';
import { GROUND_SHADER } from './gpuGroundShader';
import { GPU_RELIEF, RELIEF_SPAN } from './gpuReliefShader';
import { SURFACE_SHADER } from './gpuSurfaces';

const G = GPU_RELIEF;
const SPAN = RELIEF_SPAN;
const f = (v: number): string => v.toFixed(4);
const rgb = (c: readonly number[], k: number): string => `vec3(${c.map((v) => ((v * k) / 255).toFixed(3)).join(', ')})`;
const STONE = rgb(SURFACES.rock?.base ?? [118, 114, 108], 1.65);
const ROOT = rgb(SURFACES.wood?.base ?? [116, 78, 46], 1.1);

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const stones = G.stones.map((s, i) => `
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    ivec2 g = ivec2(floor(t / ${f(s.size)})) + ivec2(i, j); vec3 r = surfRand(ivec3(g, ${60 + i * 2})), s = surfRand(ivec3(g, ${61 + i * 2}));
    vec2 at = (vec2(g) + 0.2 + 0.6 * r.xy) * ${f(s.size)}; float many = rcp(codeAt(ivec2(floor(at / 16.0))), 3).x;
    if (r.z >= many * ${f(s.many)} * (0.12 + 1.6 * smoothstep(0.42, 0.68, surfNoise(at / ${f(G.gather * 16)}, 66)))) continue;
    float big = mix(${f(s.radius[0])}, ${f(s.radius[1])}, s.x * s.x), an = s.y * 3.1416; vec2 q = t - at;
    q = vec2(q.x * cos(an) + q.y * sin(an), (q.y * cos(an) - q.x * sin(an)) * (1.15 + 0.6 * s.z)) / big; float e = dot(q, q);
    if (e < 1.0) { float up = ${f(s.tall / 100)} * (0.45 + 0.55 * s.x) * sqrt(1.0 - e) ; if (up > h) { h = up; stand = 0.02 + 0.46 * s.z; rim = e; } }
    else if (e < 2.2) sunk = max(sunk, (2.2 - e) * 0.008 * step(${f(1.5)}, big)); // it has settled into the ground round it
  }`).join('');

const FS = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
${SURFACE_SHADER}
${GROUND_SHADER}
uniform usampler2D uCode; uniform ivec2 uAt, uBox; uniform int uStep; // uAt: the level's first cell; uBox: the painted square's first map texel; uStep: world texels to one of the map's
layout(location = 0) out vec4 oCol; layout(location = 1) out vec4 oRise;
int codeAt(ivec2 cell){ return int(texelFetch(uCode, clamp(cell - uAt, ivec2(0), textureSize(uCode, 0) - 1), 0).r); }
void main(){
  ivec2 tx = uBox + ivec2(gl_FragCoord.xy) - (uBox & ${G.size - 1}); // the wrapping map's own pixel back to the world's
  if (uStep > 1) tx = tx * uStep + ivec2(surfRand(ivec3(tx, 35)).xy * float(uStep));
  ivec2 c = tx >> 4; vec2 t = vec2(tx) + 0.5;
  ground(whose(tx), tx);
  float g = clamp(gRise, ${f(-G.down)}, ${f(G.up)}), h = 0.0, sunk = 0.0, stand = 0.0, rim = 0.0; vec2 bark = vec2(0.0);${stones}
  // Roots run out from the trees that stand near, winding, thinning, dipping under and out again.
  float bare = rcp(codeAt(c), 3).y;
  if (bare > 0.0) for (int j = -${G.roots.reach}; j <= ${G.roots.reach}; j++) for (int i = -${G.roots.reach}; i <= ${G.roots.reach}; i++){
    ivec2 tree = c + ivec2(i, j); float far = rcp(codeAt(tree), 3).z * ${f(G.roots.reach * 16)}; if (far <= 0.0) continue;
    vec2 q = t - (vec2(tree) + 0.5) * 16.0; float r = length(q); if (r >= far) continue;
    float an = atan(q.y, q.x);
    for (int k = 0; k < ${G.roots.count}; k++){
      vec3 s = surfRand(ivec3(tree, 70 + k)); float len = far * (0.45 + 0.55 * s.y), a = r / len; if (a >= 1.0) continue;
      float at = 6.2832 * (float(k) + 0.8 * s.x) / ${f(G.roots.count)} + 0.3 * sin(r * 0.13 + s.z * 6.3) + 0.16 * sin(r * 0.31 + s.x * 6.3);
      float off = abs(fract((an - at) / 6.2832 + 0.5) - 0.5) * 6.2832 * r / mix(${f(G.roots.wide[0])}, ${f(G.roots.wide[1])}, sqrt(a));
      if (off >= 1.0) continue;
      float up = bare * ${f(G.roots.tall / 100)} * sqrt(1.0 - off * off) * (1.0 - 0.7 * a) * (0.72 + 0.28 * sin(r * 0.21 + s.z * 9.0)) - 0.012;
      if (up > h) { h = up; stand = 0.53 + 0.44 * s.z; rim = off * off; bark = vec2(off * 2.6 + s.x * 9.0, r / 5.0); }
    }
  }
  float speck = surfRand(ivec3(tx, 47)).x - 0.5, tone = fract(stand * 2.0) - 0.5;
  if (h <= max(g, 0.0) * 0.5) { stand = 0.0; g -= sunk; gCol *= 1.0 - 9.0 * sunk; }
  else {
    // A little of the land it lies in, lit from above: its top pale, its foot dark; lichen on stones, bark along roots.
    vec3 own = stand > 0.5 ? ${ROOT} * (0.72 + 0.5 * surfNoise(bark, 36)) : mix(${STONE}, gCol * 1.25, 0.18 + 0.3 * tone) * (0.86 + 0.28 * surfNoise(t / 2.3, 37));
    if (stand < 0.5) own = mix(own, own * vec3(0.92, 1.06, 0.78), smoothstep(0.56, 0.7, surfNoise(t / 3.7, 38)));
    gCol = mix(own * (1.0 + 0.4 * tone + 0.14 * speck) * (1.1 - 0.34 * rim), gCol, 0.16); gLeaf = 0.0; g = max(g * 0.4, 0.0) + h;
  }
  oCol = vec4(gCol, gLeaf); oRise = vec4((g + ${f(G.down)}) / ${f(SPAN)}, stand, 0.0, 1.0);
}`;

/** The heights just painted on a map `size` texels round, `span` m from its lowest to its highest, each with its facing. */
export const leanPainter = (size: number, span: number): string => `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uRise; out vec4 o;
float up(ivec2 t){ return texelFetch(uRise, t & ${size - 1}, 0).r; }
void main(){
  ivec2 t = ivec2(gl_FragCoord.xy); vec4 r = texelFetch(uRise, t, 0);
  vec2 lean = vec2(up(t - ivec2(1, 0)) - up(t + ivec2(1, 0)), up(t - ivec2(0, 1)) - up(t + ivec2(0, 1))) * ${f((span * TEX) / 2)}; // metres risen a metre, falling away
  o = vec4(r.rg, clamp(lean / 2.0, -1.0, 1.0) * (127.0 / 255.0) + 127.0 / 255.0);
}`;

/** The painting of the maps (the shader lab draws with it too). */
export const GROUND_PAINT = { vs: VS, fs: FS, lean: leanPainter(G.size, SPAN) };
