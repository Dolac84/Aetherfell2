// The cloud march shader (GLSL) for gpuClouds.ts: the air cells walked nearest first per pixel, each clump one solid shape.

/** Most cells a ray walks. */
const MAXS = 320;

export const CLOUD_VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
export const cloudFs = (air: string, nl: number, sn: number, st: number, fn: number, ft: number, smooth: boolean): string => `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
${air}
out vec4 o;
uniform sampler2D uDepth; uniform sampler3D uSmokeTex, uFogTex;
uniform vec3 uFwd, uRight, uUp, uEye, uHaze, uLit, uSky, uSunCol, uSunDir, uSmoke, uFog; uniform vec2 uTan, uSize, uDrift;
uniform float uRange, uHazeDist, uNear, uFar, uRain, uFlash, uLod, uExt, uSelf, uLo, uHi, uSCell, uSExt;
uniform vec4 uSW; // smoke box corner in whole cells (x, y, z), on (w)
uniform vec4 uFW; uniform float uFCell, uFExt; // the fog level's corner, on; cell; extinction
// Smooth: every read of the clouds (where they are, which way their surface faces, the sun walk) is between cell centres,
// so neither edges nor light step from cell to cell (lit faces of whole cells drew the clouds as rows of columns).
#define AIR ${smooth ? 'airSoft' : 'airAt'}
const float DK = 1.25; const int SN = ${sn}; const int ST = ${st};
float smokeAt(vec3 p){
  ivec3 g = ivec3(floor(p / uSCell)); ivec3 r = g - ivec3(uSW.xyz);
  if (uSW.w < 0.5 || r.x < 0 || r.y < 0 || r.z < 0 || r.x >= SN || r.y >= SN || r.z >= ST) return 0.0;
  return texelFetch(uSmokeTex, ivec3(((g.x % SN) + SN) % SN, ((g.y % SN) + SN) % SN, ((g.z % ST) + ST) % ST), 0).r;
}
// Fog, read smoothly (the grid is stored wrapped and read with repeat), fading out toward the edges of its box.
float fogAt(vec3 p){
  vec3 g = p / uFCell; vec3 r = g - uFW.xyz; vec3 dim = vec3(float(${fn}), float(${fn}), float(${ft}));
  vec3 e = min(r, dim - r); float edge = min(min(e.x, e.y) / 6.0, e.z / 2.0);
  if (uFW.w < 0.5 || edge <= 0.0) return 0.0;
  return texture(uFogTex, (g - 0.5) / dim).r * min(1.0, edge);
}
// The air at p seen from distance t: the level for that distance, blended into the next over the last 70% of the doubling (b = how far).
vec4 airView(vec3 p, float t, out vec3 c, out int k, out float b){
  float lk = log2(max(1.0, t) / (uCell * uLod)); k = int(max(0.0, floor(lk)));
  vec4 a = AIR(p, k, c);
  b = lk < 0.0 || k + 1 >= ${nl} ? 0.0 : smoothstep(0.3, 1.0, fract(lk));
  if (b > 0.0){ vec3 c2; vec4 a2 = AIR(p, k + 1, c2); a = mix(a, a2, b); }
  return a;
}
vec3 exitT(vec3 lo, vec3 c, vec3 p, vec3 d){
  return vec3(d.x > 0.0 ? (lo.x + c.x - p.x) / d.x : d.x < 0.0 ? (lo.x - p.x) / d.x : 1e9,
              d.y > 0.0 ? (lo.y + c.y - p.y) / d.y : d.y < 0.0 ? (lo.y - p.y) / d.y : 1e9,
              d.z > 0.0 ? (lo.z + c.z - p.z) / d.z : d.z < 0.0 ? (lo.z - p.z) / d.z : 1e9);
}
void main(){
  vec2 nd = (gl_FragCoord.xy / uSize) * 2.0 - 1.0;
  vec3 r = uFwd + uRight * nd.x * uTan.x + uUp * nd.y * uTan.y; vec3 d = normalize(r);
  float dep = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  float t1 = uRange;
  if (dep < 0.99999){ float zn = dep * 2.0 - 1.0; float zv = 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear)); t1 = zv * length(r); }
  // Only the band of heights that holds air worth drawing (every layer, and the smoke box).
  float t0 = 0.0; float cz = uEye.z;
  if (abs(d.z) > 1e-5){
    float a = (uLo - cz) / d.z, b = (uHi - cz) / d.z;
    t0 = max(0.0, min(a, b)); t1 = min(t1, max(a, b));
  } else if (cz < uLo || cz > uHi) t1 = 0.0;
  if (t1 <= t0){ o = vec4(0.0); return; }
  vec3 q0 = vec3(uEye.xy - uDrift, cz);
  vec3 sd = normalize(uSunDir);
  // Light scattered forward through thin cloud toward the eye: a silver edge round clouds in front of the sun.
  float silver = pow(max(0.0, dot(d, sd)), 8.0);
  vec3 sc = vec3(uSCell); vec3 sLo = uSW.xyz * uSCell; vec3 sHi = sLo + vec3(float(SN), float(SN), float(ST)) * uSCell;
  vec3 fLo = uFW.xyz * uFCell; vec3 fHi = fLo + vec3(float(${fn}), float(${fn}), float(${ft})) * uFCell;
  float trans = 1.0; vec3 acc = vec3(0.0); float t = t0;
  for (int i = 0; i < ${MAXS}; i++){
    if (t >= t1) break;
    float tp = t + max(0.01, t * 2e-5);
    vec3 p = q0 + d * tp;
    // Inside the smoke box the walk takes short steps too (Blocky: it stops at every smoke cell, so smoke is drawn cell by cell).
    float sm = 0.0; float ts = 1e9;
    if (uSW.w > 0.5 && all(greaterThanEqual(p, sLo)) && all(lessThan(p, sHi))){
      sm = smokeAt(p);
${smooth ? `      // Smooth: half-cell steps, never lined up with the smoke cells. Stopping at their faces put each pixel's walk out of
      // step with its neighbour's for the rest of the ray, so far thin clouds began at scrambled distances (a checker).
      ts = 0.5 * uSCell;` : `      vec3 st = exitT(floor(p / sc) * sc, sc, p, d);
      ts = min(st.x, min(st.y, st.z));`}
    }
    // In the fog box the walk takes steps no longer than half a fog cell, so the fog reads smooth.
    float fg = 0.0;
    if (uFW.w > 0.5){ fg = fogAt(p); if (fg > 0.0 || all(greaterThanEqual(p, fLo)) && all(lessThan(p, fHi))) ts = min(ts, uFCell * 0.5); }
${smooth ? `    // Steps the size of the cells at this distance, but never lined up with them and read mid-step, so no cell face shows
    // as a line, a grid or a hatch (stopping at every cell face drew the cells on the clouds).
    float cw = max(uCell, tp / uLod);
    float tn = min(tp + min(0.6 / max(max(abs(d.x), abs(d.y)) / cw, abs(d.z) / min(cw, uCapZ)), ts), t1);
    float tm = 0.5 * (tp + tn); vec3 pa = q0 + d * tm;
    vec3 c; int k; float b; vec4 a = airView(pa, tm, c, k, b);` : `    // Blocky: whole cells, walked cell face to cell face.
    vec3 c; int k; float b; vec4 a = airView(p, t, c, k, b);
    vec3 tt = exitT(floor(p / c) * c, c, p, d);
    float tn = min(tp + min(min(tt.x, min(tt.y, tt.z)), ts), t1);
    float tm = tp; vec3 pa = p;`}
    float seg = tn - t; t = tn;
    float fade = smoothstep(0.0, 2.0, t) * (1.0 - smoothstep(uRange * 0.7, uRange, t));
    float haze = 1.0 - exp(-t / uHazeDist);
    if (fg > 0.004){
      float alf = (1.0 - exp(-uFExt * fg * seg)) * fade;
      acc += mix(uFog * uLit, uHaze, haze) * trans * alf; trans *= 1.0 - alf;
    }
    if (sm > 0.004){
      float als = (1.0 - exp(-uSExt * sm * seg)) * fade;
      acc += mix(uSmoke * uLit, uHaze, haze) * trans * als; trans *= 1.0 - als;
    }
    // Every bit of cloud is lit where it is, step by step, from light alone, so the look is as smooth as the cloud
    // itself. (Fixing one look where a ray "entered" a clump made the look jump between neighbouring pixels wherever the
    // entry was unclear: the hatching on thin high sheets, the combs on steep sides, rings on big heaps.)
    float al = (1.0 - exp(-uExt * DK * a.r * seg)) * fade;
    if (al < 0.001) continue;
    // Sun: the cloud between here and the sun, 10 to 160 m out, each read from cells about a quarter of its distance
    // across (fixed per sample, so it never steps), with a share of light scattered on through thick cloud.
    float od = 0.0; float dj = 10.0; float sj = 0.0; vec3 cs;
    for (int j = 0; j < 3; j++){
      int kj = clamp(int(floor(log2(dj / (4.0 * uCell)))), 0, ${nl - 1});
      vec3 ps = pa + sd * dj; float s;
      if (kj > k) s = AIR(ps, kj, cs).r;
      else { s = AIR(ps, k, cs).r; if (b > 0.0) s = mix(s, AIR(ps, k + 1, cs).r, b); }
      od += s * (dj - sj); sj = dj; dj *= 4.0;
    }
    od *= uExt * DK * uSelf;
    float sunT = sd.z > -0.1 ? max(exp(-od), 0.65 * exp(-0.22 * od)) : 0.0;
    // Sky: the cloud straight above, so tops are bright and bases dark.
    int ku = clamp(int(floor(log2(10.0 / uCell))), 0, ${nl - 1});
    float up = AIR(pa + vec3(0.0, 0.0, 40.0), max(ku, k), cs).r * 40.0;
    float skyV = max(exp(-up * uExt * DK * 0.5), 0.35);
    float cd = clamp(a.r * 2.5, 0.3, 1.0);
    // Sky light from above (dimmer under rain), the sun's colour where it gets through (tops glow warm at dusk), blue sky
    // light in the shade, and a silver edge on thin cloud in front of the sun.
    vec3 col = a.g * (uLit * mix(0.42, 0.78, skyV) * (1.0 - 0.2 * uRain) + uSunCol * sunT * 0.38) + uSky * 0.2 * skyV * (1.0 - sunT) + uSunCol * silver * sunT * (1.2 - cd) * 0.5 + vec3(uFlash);
    acc += mix(col, uHaze, haze) * trans * al; trans *= 1.0 - al; if (trans < 0.03) break;
  }
  o = vec4(acc, 1.0 - trans);
}`;
export const CLOUD_COMP_FS = `#version 300 es
precision highp float; uniform sampler2D uCl; out vec4 o;
void main(){ o = texelFetch(uCl, ivec2(gl_FragCoord.xy), 0); }`;

