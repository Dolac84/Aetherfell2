// The cloud shader (GLSL) for gpuClouds.ts: clouds, rain curtains, lightning, mist and smoke marched per pixel from the cloud maps.

/** Most steps a ray takes. */
const MAXS = 200;
/** Lightning bolts drawn at once. */
export const STRIKES = 4;

export const CLOUD_VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

/** Distance as a byte-safe share (log), so depth survives an 8-bit target too. */
const ENC = `float enc(float t){ return log2(1.0 + max(t, 0.0)) / 17.0; } float dec(float e){ return exp2(e * 17.0) - 1.0; }`;

/**
 * The march (half resolution on big screens): from the eye to the nearest surface through the band of heights that holds air, in steps
 * that grow with distance, each started at a per-pixel offset that turns every frame (gpuClouds blends frames, so the
 * offsets average into smooth gradients: no banding, no grain). Each step reads every layer's column from the maps and
 * shapes it into heaps (SKY_READ shapeAt), frays the edges with fine 3D detail that drifts and curls (the look only:
 * rain and shadows stay on the broad rule), and lights it where it is: a short walk toward the sun (self-shadow, with
 * light scattered on through thick cloud), forward scattering (silver edges, glowing sun-side tops), sky light by
 * height (bright tops, dark bases) and the glow of nearby lightning. Below a rain cloud wet enough a curtain of falling
 * rain reaches the ground, streaked and falling, so showers show from far off. Bolts are drawn as lines of light from
 * cloud base to ground. Writes colour (premultiplied, alpha = how much is hidden) and the depth of what was drawn.
 */
/** GLSL `fogAt(p)`: the low fog level at p (drifting frame), softened at its window's edge; needs uFogTex, uFW, uFCell. */
export const fogAtGlsl = (fn: number, ft: number): string => `
float fogAt(vec3 p){
  vec3 g = p / uFCell; vec3 r = g - uFW.xyz; vec3 dim = vec3(float(${fn}), float(${fn}), float(${ft}));
  vec3 e = min(r, dim - r); float edge = min(min(e.x, e.y) / 6.0, e.z / 2.0);
  if (uFW.w < 0.5 || edge <= 0.0) return 0.0;
  return texture(uFogTex, (g - 0.5) / dim).r * min(1.0, edge);
}`;

export const cloudFs = (read: string, nl: number, sn: number, st: number, fn: number, ft: number): string => `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
${read}
${ENC}
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oD;
uniform sampler2D uDepth; uniform sampler3D uSmokeTex, uFogTex;
uniform vec3 uFwd, uRight, uUp, uEye, uHaze, uLit, uSky, uSunCol, uSunDir, uSmoke, uFog;
uniform vec2 uTan, uSize, uFull;
uniform float uRange, uHazeDist, uNear, uFar, uExt, uSelf, uLo, uHi, uSCell, uSExt, uSec, uJit, uFine, uFray, uVeil, uVeilLite, uVeilFar, uFall, uFrom;
uniform vec4 uSW; uniform vec4 uFW; uniform float uFCell, uFExt;
uniform vec4 uStrike[${STRIKES}]; // x, y, cloud base, brightness
const int SN = ${sn}; const int ST = ${st};
float smokeAt(vec3 p){
  ivec3 g = ivec3(floor(p / uSCell)); ivec3 r = g - ivec3(uSW.xyz);
  if (uSW.w < 0.5 || r.x < 0 || r.y < 0 || r.z < 0 || r.x >= SN || r.y >= SN || r.z >= ST) return 0.0;
  return texelFetch(uSmokeTex, ivec3(((g.x % SN) + SN) % SN, ((g.y % SN) + SN) % SN, ((g.z % ST) + ST) % ST), 0).r;
}
${fogAtGlsl(fn, ft)}
float rainOf(float d, float wet){
  if (wet <= 0.01 || d <= 0.0) return 0.0;
  float from = uFrom * (1.0 - 0.4 * wet);
  return clamp((d - from) / (1.0 - from), 0.0, 1.0) * (0.4 + 0.6 * wet);
}
// All the cloud at pd (drifting frame): density, brightness (tint, storm bellies), height through it, and falling rain.
float cloudAt(uint m, vec3 pd, out float lite, out float hfo, out float rain){
  float dens = 0.0; lite = 0.0; hfo = 0.0; rain = 0.0;
  for (int l = 0; l < ${nl}; l++){
    if ((m >> l & 1u) == 0u) continue;
    vec4 A = uLA[l]; vec4 C = uLC[l];
    if (pd.z > A.x + A.y || (pd.z < A.x && C.w < 0.5)) continue;
    Col c = colOf(l, mapAt(l, pd.xy));
    if (c.e <= 0.0) continue;
    if (C.w > 0.5 && pd.z < c.lo){ rain = max(rain, rainOf(densOf(l, c.e), c.wet)); continue; }
    float hf; float d = shapeAt(l, c, pd, hf) * uLB[l].w;
    if (d <= 0.0) continue;
    dens += d; hfo += d * hf;
    lite += d * C.x * (1.0 - C.y * (0.55 + 0.45 * c.wet) * (1.0 - hf));
  }
  if (dens > 0.0){ lite /= dens; hfo /= dens; } else lite = 1.0;
  return dens;
}
// The cloud alone at pd, for the walk toward the sun.
float thickAt(vec3 pd){
  float left, gate, dens = 0.0, hf; uint m = 0u; uvec4 more, b = blockAt(pd.xy, vec2(0.0), left, more);
  liveIn(b, pd.z, 0.0, m, gate); if (more != uvec4(0u)) liveIn(more, pd.z, 0.0, m, gate);
  for (int l = 0; m != 0u; l++, m >>= 1){
    vec4 A = uLA[l];
    if ((m & 1u) != 0u && pd.z >= A.x && pd.z <= A.x + A.y) dens += shapeAt(l, colOf(l, mapAt(l, pd.xy)), pd, hf) * uLB[l].w;
  }
  return dens;
}
// Where a ray passes a box (x: in, y: out; out before in when it misses).
vec2 boxT(vec3 q, vec3 d, vec3 lo, vec3 hi){
  vec3 v = 1.0 / mix(d, vec3(1e-6), lessThan(abs(d), vec3(1e-6)));
  vec3 a = (lo - q) * v, b = (hi - q) * v; vec3 n = min(a, b), x = max(a, b);
  return vec2(max(0.0, max(n.x, max(n.y, n.z))), min(x.x, min(x.y, x.z)));
}
float hg(float g, float c){ return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
// Fine detail that frays cloud edges into wisps: two sizes of the lump noise, curled by a coarser one and drifting.
// fw = the width one pixel covers there: detail finer than a pixel fades to its mean (it would only sparkle and swim).
float fray(vec3 pd, float fw){
  float f = fw / uFine; if (f >= 0.6) return 0.5;
  vec3 q = pd / uFine + vec3(0.0, 0.0, uSec * 0.012);
  vec3 w = vec3(lumpN(q * 0.23 + 11.0), lumpN(q * 0.23 + 29.0), lumpN(q * 0.23 + 47.0)) - 0.5;
  q += w * 2.5;
  return 0.5 + (lumpN(q) - 0.5) * 0.62 * (1.0 - smoothstep(0.2, 0.6, f)) + (f >= 0.25 ? 0.0 : (lumpN(q * 2.6 + 5.3) - 0.5) * 0.38 * (1.0 - smoothstep(0.08, 0.25, f)));
}
void main(){
  vec2 fc = gl_FragCoord.xy;
  vec2 nd = (fc / uSize) * 2.0 - 1.0;
  vec3 r = uFwd + uRight * nd.x * uTan.x + uUp * nd.y * uTan.y; vec3 d = normalize(r);
  float dep = texelFetch(uDepth, ivec2(fc * uFull / uSize), 0).r;
  float tS = uRange;
  if (dep < 0.99999){ float zn = dep * 2.0 - 1.0; float zv = 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear)); tS = zv * length(r); }
  float t0 = 0.0, t1 = tS; float cz = uEye.z;
  if (abs(d.z) > 1e-5){
    float a = (uLo - cz) / d.z, b = (uHi - cz) / d.z;
    t0 = max(0.0, min(a, b)); t1 = min(t1, max(a, b));
  } else if (cz < uLo || cz > uHi) t1 = 0.0;
  vec3 q0 = vec3(uEye.xy - uDrift, cz);
  vec3 sd = normalize(uSunDir);
  float cth = dot(d, sd);
  float ph = mix(hg(-0.2, cth), hg(0.62, cth), 0.3);
  // Lightning: where each bolt passes the ray (a vertical, jagged line from its cloud base down).
  float tb[${STRIKES}]; float bolt[${STRIKES}]; float tr[${STRIKES}];
  float pix = 2.0 * uTan.y / uSize.y;
  for (int i = 0; i < ${STRIKES}; i++){
    vec4 S = uStrike[i]; tb[i] = -1.0; bolt[i] = 0.0; tr[i] = 1.0;
    if (S.w <= 0.0) continue;
    vec2 b = S.xy;
    for (int k = 0; k < 2; k++){
      vec2 dx = d.xy; float l2 = max(1e-6, dot(dx, dx));
      float tt = max(0.0, dot(b - uEye.xy, dx) / l2); float z = uEye.z + d.z * tt;
      vec2 jag = (vec2(lumpN(vec3(z / 90.0, S.x * 0.01, 3.0)), lumpN(vec3(z / 90.0, S.y * 0.01, 9.0))) - 0.5) * 120.0 + (vec2(lumpN(vec3(z / 17.0, 1.0, S.x * 0.01)), lumpN(vec3(z / 17.0, 5.0, S.y * 0.01))) - 0.5) * 24.0;
      b = S.xy + jag;
      if (k == 1){
        float dist = length(uEye.xy + dx * tt - b); float wdt = max(1.5, tt * pix * 0.9);
        if (z < S.z + 500.0 && z > -30.0 && tt < tS){ tb[i] = tt; bolt[i] = S.w * (exp(-dist * dist / (wdt * wdt)) + 0.3 * exp(-dist / (wdt * 4.0))) * smoothstep(-30.0, 20.0, z); }
      }
    }
  }
  float trans = 1.0; vec3 acc = vec3(0.0); float tw = 0.0, ww = 0.0;
  // Per-pixel offset (interleaved gradient noise) turned each frame: neighbours differ, so the history keeps the average.
  float jit = fract(52.9829189 * fract(dot(fc, vec2(0.06711056, 0.00583715))) + uJit);
  // Step ends sit on planes fixed in the drifting frame, never at distances from the eye: moving does not shift them.
  float s0 = dot(q0, d);
  vec2 bs = uSW.w > 0.5 ? boxT(q0, d, uSW.xyz * uSCell, (uSW.xyz + vec3(SN, SN, ST)) * uSCell) : vec2(1e9, -1.0);
  vec2 bf = uFW.w > 0.5 ? boxT(q0, d, uFW.xyz * uFCell, (uFW.xyz + vec3(${fn}, ${fn}, ${ft})) * uFCell) : vec2(1e9, -1.0);
  if (t1 > t0){
    float t = t0;
    for (int i = 0; i < ${MAXS}; i++){
      if (t >= t1) break;
      // Steps depend on distance alone (never on what a jittered sample hit, which made far clouds flicker): fine near,
      // stretching to 6% of the distance by 4 km, so the march reaches clouds tens of km off.
      float dr = max(3.0, t * min(0.06, 0.024 * (1.0 + t / 2500.0)));
      // Smoke and fog live in the drifting frame too; inside them steps are at most half a cell.
      vec3 pb = q0 + d * t;
      float fg = 0.0, sm = 0.0;
      if (t >= bs.x && t <= bs.y){ sm = smokeAt(pb); if (sm > 0.004) dr = min(dr, 0.5 * uSCell); }
      if (t >= bf.x && t <= bf.y){ fg = fogAt(pb); if (fg > 0.004) dr = min(dr, 0.5 * uFCell); }
      // Thin layers far off: inside a layer's heights a step climbs at most a quarter of its thickness, and a step
      // outside stops where the ray enters the next layer, so a sheet is never a lucky hit or miss (rings, grain).
      float lim = 1e9, gate = 1e9;
      for (int l = 0; l < ${nl}; l++){
        vec4 A = uLA[l]; float lo = A.x, hi = A.x + A.y + A.z;
        if (pb.z >= lo && pb.z <= hi) lim = min(lim, 0.25 * A.z / max(abs(d.z), 1e-3));
        else if (pb.z < lo && d.z > 0.0) gate = min(gate, (lo - pb.z) / d.z);
        else if (pb.z > hi && d.z < 0.0) gate = min(gate, (hi - pb.z) / d.z);
      }
      dr = max(2.0, min(dr, lim));
      float dt = exp2(floor(log2(dr * 1.41)));
      float nx = (floor((s0 + t) / dt) + 1.0) * dt - s0;
      if (nx - t < 0.02 * dt) nx += dt;
      nx = min(min(nx, t + gate + 0.5), t1);
      float seg = nx - t;
      float ts = t + seg * jit;
      vec3 p = q0 + d * ts;
      float left, lift = 1e9; uint live = 0u; uvec4 more, blk = blockAt(p.xy, d.xy, left, more);
      liveIn(blk, p.z, d.z, live, lift); if (more != uvec4(0u)) liveIn(more, p.z, d.z, live, lift);
      if (live == 0u){
        // No cloud of this block at this height: on to its far side, the height of its next cloud or the next smoke or fog, whichever comes first, back on the planes.
        float to = ts + min(left, lift);
        if (t <= bs.y) to = min(to, bs.x);
        if (t <= bf.y) to = min(to, bf.x);
        if (to > nx){
          float d2 = exp2(floor(log2(max(3.0, to * min(0.06, 0.024 * (1.0 + to / 2500.0))) * 1.41)));
          nx = min(t1, max(nx, floor((s0 + to) / d2) * d2 - s0));
        }
      }
      float lite = 1.0, hf = 0.0, rain = 0.0; float dens = live == 0u ? 0.0 : cloudAt(live, p, lite, hf, rain);
      for (int k = 0; k < ${STRIKES}; k++) if (tb[k] >= t && tb[k] < nx) tr[k] = trans;
      t = nx;
      float fade = smoothstep(0.0, 2.0, ts) * (1.0 - smoothstep(uRange * 0.7, uRange, ts));
      float haze = 1.0 - exp(-ts / uHazeDist);
      if (fg > 0.004){ float a = (1.0 - exp(-uFExt * fg * seg)) * fade; acc += mix(uFog * uLit, uHaze, haze) * trans * a; trans *= 1.0 - a; }
      if (sm > 0.004){ float a = (1.0 - exp(-uSExt * sm * seg)) * fade; acc += mix(uSmoke * uLit, uHaze, haze) * trans * a; trans *= 1.0 - a; }
      if (rain > 0.0){
        // Falling rain: streaks in the drifting frame sliding down, smoothed out where they are too small to see.
        float near = 1.0 - smoothstep(600.0, 2500.0, ts);
        float sk = mix(1.0, 0.35 + 1.3 * lumpN(vec3(p.xy / 5.0, (p.z + uSec * uFall) / 70.0)), near);
        // A far curtain is seen edge-on through little air per pixel: thicken it with distance so showers read from km away.
        float far = smoothstep(300.0, 4000.0, ts);
        float a = (1.0 - exp(-uVeil * mix(1.0, uVeilFar, far) * rain * sk * seg)) * fade;
        vec3 rc = uLit * uVeilLite * (0.75 + 0.25 * sd.z);
        acc += mix(rc, uHaze, haze * mix(0.85, 0.45, far)) * trans * a; trans *= 1.0 - a;
        tw += ts * a * trans; ww += a * trans;
      }
      if (dens <= 0.002) continue;
      dens = clamp((dens - uFray * fray(p, ts * pix)) / (1.0 - uFray * 0.3), 0.0, 2.0);
      float al = (1.0 - exp(-uExt * dens * seg)) * fade;
      if (al < 0.0015) continue;
      // Sun: the cloud toward the sun 8, 30, 100 and 300 m out; light also scatters on through thick cloud (three
      // ever weaker, ever further-reaching octaves), so sunlit sides glow white and the shade inside stays soft.
      float od = 0.0, sj = 0.0;
      if (sd.z > -0.1) for (int j = 0; j < 4; j++){
        float dj = j == 0 ? 8.0 : j == 1 ? 30.0 : j == 2 ? 100.0 : 300.0;
        od += thickAt(p + sd * dj) * (dj - sj); sj = dj;
      }
      od *= uExt * uSelf;
      float sunT = sd.z > -0.1 ? exp(-od) + 0.45 * exp(-od * 0.22) + 0.2 * exp(-od * 0.05) : 0.0;
      float powder = 1.0 - 0.55 * exp(-dens * 6.0);
      float sky = mix(0.42, 1.0, hf);
      vec3 glow = vec3(0.0);
      for (int k = 0; k < ${STRIKES}; k++){ vec4 S = uStrike[k]; if (S.w <= 0.0) continue; vec3 v = vec3(S.xy - uDrift, S.z + 150.0) - p; glow += vec3(0.75, 0.8, 1.0) * S.w * 2.5 * exp(-dot(v, v) / 360000.0); }
      vec3 col = lite * (uLit * sky * 0.6 + uSunCol * sunT * ph * powder * 0.75 + glow) + uSky * 0.2 * sky * max(0.0, 1.0 - sunT);
      // Soft knee past 0.8: light seen through cloud toward the sun stays bright without filling the view with white.
      col = mix(col, 0.8 + 0.2 * (1.0 - exp(-(col - 0.8) / 0.2)), step(0.8, col));
      acc += mix(col, uHaze, haze) * trans * al; trans *= 1.0 - al;
      tw += ts * al * trans; ww += al * trans;
      if (trans < 0.02) break;
    }
  }
  for (int i = 0; i < ${STRIKES}; i++) if (bolt[i] > 0.0){
    float haze = 1.0 - exp(-tb[i] / uHazeDist);
    acc += vec3(0.85, 0.9, 1.0) * bolt[i] * tr[i] * (1.0 - 0.7 * haze);
  }
  o = vec4(acc, 1.0 - trans);
  oD = vec4(enc(ww > 0.0 ? tw / ww : tS), enc(tS / length(r)), 0.0, 1.0);
}`;

/**
 * Blends this frame's march with the last ones: each pixel finds where its cloud was last frame (the camera moved, the
 * wind carried the cloud) and takes most of that history, kept within the colours round it now so nothing smears.
 */
export const RESOLVE_FS = `#version 300 es
precision highp float;
${ENC}
uniform sampler2D uCur, uCurD, uHist; uniform vec2 uSize; uniform float uKeep;
uniform vec3 uFwd, uRight, uUp, uEye, uPFwd, uPRight, uPUp, uPEye, uMove; uniform vec2 uTan, uPTan;
out vec4 o;
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(uCur, px, 0);
  vec4 lo = c, hi = c;
  float cd = texelFetch(uCurD, px, 0).g;
  // Only neighbours at the same depth bound the history: a roof's clear texel beside the sky let old clear sky through (blue rims).
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    ivec2 q = clamp(px + ivec2(i, j), ivec2(0), ivec2(uSize) - 1);
    if (abs(texelFetch(uCurD, q, 0).g - cd) * 17.0 > 0.5) continue;
    vec4 n = texelFetch(uCur, q, 0); lo = min(lo, n); hi = max(hi, n);
  }
  vec2 nd = (gl_FragCoord.xy / uSize) * 2.0 - 1.0;
  vec3 d = normalize(uFwd + uRight * nd.x * uTan.x + uUp * nd.y * uTan.y);
  vec3 p = uEye + d * dec(texelFetch(uCurD, px, 0).r) - uMove - uPEye;
  float z = dot(p, uPFwd);
  vec2 uv = vec2(dot(p, uPRight) / (z * uPTan.x), dot(p, uPUp) / (z * uPTan.y)) * 0.5 + 0.5;
  float keep = z > 0.0 && all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))) ? uKeep : 0.0;
  vec4 h = clamp(texture(uHist, uv), lo, hi);
  o = mix(c, h, keep);
}`;

/** Lays the clouds over the full-size scene, each pixel taking the nearby cloud texels drawn against the same depth. */
export const CLOUD_COMP_FS = `#version 300 es
precision highp float;
${ENC}
uniform sampler2D uCl, uClD, uDepth; uniform vec2 uHalf; uniform float uNear, uFar, uRange, uScale;
out vec4 o;
void main(){
  vec2 fc = gl_FragCoord.xy;
  float dep = texelFetch(uDepth, ivec2(fc), 0).r;
  float t = uRange;
  if (dep < 0.99999){ float zn = dep * 2.0 - 1.0; t = 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear)); }
  float e = enc(t);
  vec2 h = fc / uScale - 0.5; vec2 b = floor(h); vec2 f = h - b;
  vec4 sum = vec4(0.0); float ws = 0.0;
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++){
    ivec2 q = clamp(ivec2(b) + ivec2(i, j), ivec2(0), ivec2(uHalf) - 1);
    float w = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
    w *= 1.0 / (0.004 + abs(texelFetch(uClD, q, 0).g - e) * 17.0);
    sum += texelFetch(uCl, q, 0) * w; ws += w;
  }
  o = sum / max(ws, 1e-6);
}`;
