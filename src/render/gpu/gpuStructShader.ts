import { SURFACE_OUT, SURFACE_SHADER } from './gpuSurfaces';
import { GPU_SHEET, SHEET_SHADER } from './gpuSheetShader';
import { MOSS_SHADER } from './gpuMoss';
import { STATE_SHADER } from './gpuStates';
import { DOOR_SHADER } from './gpuDoorFittings';
import { MOVING_SHAPE } from '../doorSwings';
import { SHAPE_SHADER } from './gpuSolid';
import { SHAPE_FINE } from '../../content/shapes';

/** Shader text for GPU structures (docs/GPU-RENDER.md stage 2): each brick's box is rasterised, the pixel walks the cells inside it. */
/** `cover`: cells above a spot that can keep the sky off it. */
export const GRID = { win: 11, zLow: 2, zCount: 36, cover: 24 } as const;
const GW = GRID.win * 2 + 1;

export const STRUCT_VS = `#version 300 es
uniform mat4 uVP; uniform vec3 uEye;
in vec3 aCorner; in vec4 aB0; in vec4 aB1; in vec4 aB2; in vec4 aB3;
out vec3 vWorld; flat out vec4 fB0; flat out vec4 fB1; flat out vec4 fB2; flat out vec4 fB3;
void main(){
  vec3 p = mix(aB0.xyz, aB1.xyz, aCorner);
  vWorld = p; fB0 = aB0; fB1 = aB1; fB2 = aB2; fB3 = aB3; gl_Position = uVP * vec4(p, 1.0);
  // Eye inside the brick's box: the box walls would be clipped by the near plane, so cover the whole screen instead.
  if (all(greaterThan(uEye, aB0.xyz - 0.5)) && all(lessThan(uEye, aB1.xyz + 0.5))) { gl_Position = vec4(aCorner.x * 2.0 - 1.0, aCorner.y * 2.0 - 1.0, 0.0, 1.0); }
}`;

export const STRUCT_FS = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform mat4 uVP; uniform vec3 uEye, uFog; uniform float uFogDist; uniform mat3 uTurn; /* how a moving frame lies: normals back to the world */
/* The eye as a whole cell plus the rest, and the view with the eye at 0: the march runs in the brick's own small numbers (a ship's cells sit
   60 km out at the dock, where a float's step is 4 mm: hits, faces and depth came out as noise and rings that crawled as the view moved). */
uniform ivec3 uEyeCell; uniform vec3 uEyeFrac; uniform mat4 uVP0;
/* Depth of what nearer batches already drew (gpuOccluder.ts): a pixel whose box starts behind it is hidden, so it skips its march. */
uniform highp sampler2D uOcc; uniform float uOccOn;
uniform vec3 uFwd, uRight, uUp; uniform vec3 uRes; /* x,y = target size, z = tanY */ uniform float uTime; uniform float uRainWet; uniform vec2 uFade; uniform usampler2D uAtlas, uPage, uCols, uFine; uniform ivec2 uGrid0;
in vec3 vWorld; flat in vec4 fB0; flat in vec4 fB1; flat in vec4 fB2; flat in vec4 fB3; layout(location = 0) out vec4 o;
${SURFACE_SHADER}
${SHEET_SHADER}
${STATE_SHADER}
${MOSS_SHADER}
${SURFACE_OUT}
${SHAPE_SHADER}
${DOOR_SHADER}
vec4 rayShape(int byte, vec3 o, vec3 d){
  ivec2 of = shapeOf(byte); int n = of.y, s = of.x;
  float best = 1e9; vec3 bn = vec3(0.0);
  for (int k = 0; k < 4; k++){ if (k >= n) break; float t0, t1; vec3 nn;
    if (!pieceSpan(s + k, o, d, t0, t1, nn) || t1 <= 0.0) continue;
    if (t0 <= 0.0){ t0 = 0.0; nn = vec3(0.0); }
    if (t0 < best){ best = t0; bn = nn; }
  }
  return best >= 1e8 ? vec4(-1.0) : vec4(best, bn);
}
uvec2 cellAt(int slot, ivec3 l){
  return texelFetch(uAtlas, ivec2((slot % 32) * 64 + (l.z & 3) * 16 + l.x, (slot / 32) * 64 + (l.z >> 2) * 16 + l.y), 0).rg;
}
/** Shape and material of fine cell l (0..31 inside the brick) in fine slot fs (FINE_ATLAS layout in gpuStructures). */
uvec2 fineAt(int fs, ivec3 l){
  return texelFetch(uFine, ivec2((fs % 16) * 256 + (l.z & 7) * 32 + l.x, (fs / 16) * 128 + (l.z >> 3) * 32 + l.y), 0).rg;
}
/** A ray through a split cell (l: the cell in its brick, lo: where the ray is in the cell, fn: the face it came in by): walks its 2 × 2 × 2 fine cells. Returns (t in cell units, normal) and the material, or t < 0 on a miss. */
vec4 rayFine(int fs, ivec3 l, vec3 lo, vec3 d, vec3 fn, bool within, out int fm){
  vec3 q = lo * 2.0; ivec3 c = clamp(ivec3(floor(q)), ivec3(0), ivec3(1));
  ivec3 st = ivec3(sign(d)); vec3 inv = 1.0 / d; vec3 tD = abs(inv);
  vec3 tM = vec3(((d.x > 0.0 ? float(c.x + 1) : float(c.x)) - q.x) * inv.x, ((d.y > 0.0 ? float(c.y + 1) : float(c.y)) - q.y) * inv.y, ((d.z > 0.0 ? float(c.z + 1) : float(c.z)) - q.z) * inv.z);
  float tc = 0.0; fm = 0;
  for (int i = 0; i < 4; i++){
    if (any(lessThan(c, ivec3(0))) || any(greaterThan(c, ivec3(1)))) break;
    uvec2 sm = fineAt(fs, l * 2 + c);
    if (sm.x != 0u){
      bool inside = within && i == 0;
      if ((sm.x & 63u) == 1u){ if (!inside){ fm = int(sm.y); return vec4(tc * 0.5, fn); } }
      else {
        vec4 r = rayShape(int(sm.x), clamp(q + d * tc - vec3(c), 0.0, 1.0), d);
        if (r.x > (inside ? 1e-3 : -1.0)){ fm = int(sm.y); return vec4((tc + r.x) * 0.5, (r.y == 0.0 && r.z == 0.0 && r.w == 0.0) ? fn : r.yzw); }
      }
    }
    if (tM.x < tM.y && tM.x < tM.z){ tc = tM.x; c.x += st.x; tM.x += tD.x; fn = vec3(-float(st.x), 0.0, 0.0); }
    else if (tM.y < tM.z){ tc = tM.y; c.y += st.y; tM.y += tD.y; fn = vec3(0.0, -float(st.y), 0.0); }
    else { tc = tM.z; c.z += st.z; tM.z += tD.z; fn = vec3(0.0, 0.0, -float(st.z)); }
  }
  return vec4(-1.0);
}
int fdiv(int a, int b){ return (a - (((a % b) + b) % b)) / b; }
ivec3 lastG; int lastSlot; // the brick asked for last (neighbours mostly share it), its slot + 1
int slotOf(ivec3 g){
  if (g == lastG) return lastSlot;
  lastG = g; lastSlot = g.x < 0 || g.y < 0 || g.x >= ${GW} || g.y >= ${GW} || g.z < 0 || g.z >= ${GRID.zCount} ? 0 : int(texelFetch(uPage, ivec2(g.y * ${GW} + g.x, g.z), 0).r);
  return lastSlot;
}
ivec3 brickOf(ivec3 q){ return ivec3(fdiv(q.x, 16) - uGrid0.x, fdiv(q.y, 16) - uGrid0.y, fdiv(q.z, 16) + ${GRID.zLow}); }
/** Shape and material of the world cell q (0 shape = empty or not loaded), whichever brick holds it. */
uvec2 cellWorld(ivec3 q){
  int slot = slotOf(brickOf(q));
  return slot > 0 ? cellAt(slot - 1, ivec3(q.x & 15, q.y & 15, q.z & 15)) : uvec2(0u);
}
/** Is there anything solid in this cell or in the ${GRID.cover} above it, so the sun cannot reach? A brick keeps every column of 16 as one number (uCols). */
bool covered(ivec3 c){
  ivec3 g = brickOf(c); int z = c.z & 15;
  for (int left = ${GRID.cover + 1}; left > 0; left -= 16 - z, z = 0, g.z++){
    int slot = slotOf(g) - 1; if (slot < 0) continue;
    uint column = texelFetch(uCols, ivec2((slot % 32) * 16 + (c.x & 15), (slot / 32) * 16 + (c.y & 15)), 0).r >> uint(z);
    if (left < 16) column &= (1u << uint(left)) - 1u;
    if (column != 0u) return true;
  }
  return false;
}
/** What lies past an edge (step e) of the face at c with normal n: the flush neighbour's tile, or a slope's own next step up or down; -1 past an outer edge or at a door. */
int nextMat(ivec3 c, ivec3 e, vec3 n, ivec3 dom){
  float k = dot(n, vec3(e)); ivec3 q = c + e; uvec2 sm = cellWorld(q);
  if (sm.x == 0u && abs(k) > 0.05){ q -= int(sign(k)) * dom; sm = cellWorld(q); }
  return sm.x == 0u || isDoor(int(sm.x)) ? -1 : int(sm.y);
}
/** Which way thick matter faces at c, seen from too far to tell its steps apart (else its lit and shaded steps speckle): away from what is solid around it; n for a thin wall. */
vec3 lieOf(ivec3 c, vec3 n, ivec3 dom){
  if (cellWorld(c - dom * 2).x == 0u) return n;
  vec3 g = n;
  for (int r = 1; r <= 3; r += 2) for (int a = 0; a < 3; a++){
    ivec3 e = ivec3(0); e[a] = r;
    g[a] += float(cellWorld(c - e).x != 0u) - float(cellWorld(c + e).x != 0u);
  }
  return normalize(g + n * 0.01);
}
void main(){
  vec2 nd = gl_FragCoord.xy / uRes.xy * 2.0 - 1.0;
  vec3 d = normalize(uFwd + uRight * nd.x * uRes.z * (uRes.x / uRes.y) + uUp * nd.y * uRes.z); 
  ivec3 origin = ivec3(fB2.xyz); vec3 org = vec3(uEyeCell - origin) + uEyeFrac; // everything below is relative to the brick's origin
  vec3 bmin = fB0.xyz - fB2.xyz, bmax = fB1.xyz - fB2.xyz; int slot = int(fB0.w);
  vec3 inv = 1.0 / d; vec3 ta = (bmin - org) * inv, tb = (bmax - org) * inv;
  float tin = max(max(min(ta.x, tb.x), min(ta.y, tb.y)), max(min(ta.z, tb.z), 0.0));
  float tout = min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z));
  if (tin > tout) discard;
  if (uOccOn > 0.5){ vec4 ep = uVP0 * vec4(d * tin, 1.0); if ((ep.z / ep.w) * 0.5 + 0.5 > texelFetch(uOcc, ivec2(gl_FragCoord.xy), 0).r) discard; }
  vec3 p = org + d * (tin + 1e-4);
  ivec3 cell = origin + clamp(ivec3(floor(p)), ivec3(bmin), ivec3(bmax) - 1);
  ivec3 st = ivec3(sign(d)); vec3 tDelta = abs(inv);
  vec3 tMax = (vec3(cell - origin) + vec3(greaterThan(d, vec3(0.0))) - org) * inv;
  float tc = tin; int axis = -1;
  // The box face the ray came in through: a wall flush with the box edge is hit in the very first cell and must not read as a floor.
  vec3 tm = min(ta, tb);
  if (tin > 0.0) axis = (tm.x >= tm.y && tm.x >= tm.z) ? 0 : (tm.y >= tm.z ? 1 : 2);
  bool hit = false; int shape = 0; vec3 n = vec3(0.0); float th = 0.0; int mat = 0;
  for (int i = 0; i < 64; i++){
    if (any(lessThan(cell - origin, ivec3(bmin))) || any(greaterThanEqual(cell - origin, ivec3(bmax)))) break;
    ivec3 q = cell - origin; uvec2 sm = (uint(fB3[q.z >> 2]) >> uint((q.y >> 2) * 4 + (q.x >> 2)) & 1u) == 0u ? uvec2(0u) : cellAt(slot, q); // nothing in this block of 4 cells: no look-up
    if (sm.x != 0u){
      vec3 fn = axis < 0 ? vec3(0.0, 0.0, 1.0) : vec3(0.0); if (axis >= 0) fn[axis] = -float(st[axis]);
      // The eye can sit inside a cell (a wall it brushes, a doorpost): look out of it instead of painting it over the whole view.
      bool within = axis < 0 && all(equal(cell - origin, ivec3(floor(org))));
      if ((sm.x & 63u) == 1u){ if (!within){ hit = true; th = tc; n = fn; mat = int(sm.y); break; } }
      else if ((sm.x & 63u) == ${SHAPE_FINE}u){
        int fs = int(fB1.w) - 1, fm;
        if (fs >= 0){
          vec4 r = rayFine(fs, cell - origin, clamp(org + d * tc - vec3(cell - origin), 0.0, 1.0), d, fn, within, fm);
          if (r.x >= 0.0){ hit = true; th = tc + r.x; n = r.yzw; mat = fm; break; }
        }
      }
      else {
        vec3 lo = clamp(org + d * tc - vec3(cell - origin), 0.0, 1.0);
        vec4 r = rayShape(int(sm.x), lo, d);
        if (r.x > (within ? 1e-3 : -1.0)){ hit = true; th = tc + r.x; n = (r.y == 0.0 && r.z == 0.0 && r.w == 0.0) ? fn : r.yzw; mat = int(sm.y); shape = int(sm.x); break; }
      }
    }
    if (tMax.x < tMax.y && tMax.x < tMax.z){ tc = tMax.x; cell.x += st.x; tMax.x += tDelta.x; axis = 0; }
    else if (tMax.y < tMax.z){ tc = tMax.y; cell.y += st.y; tMax.y += tDelta.y; axis = 1; }
    else { tc = tMax.z; cell.z += st.z; tMax.z += tDelta.z; axis = 2; }
  }
  if (!hit) discard;
  vec4 cp = uVP0 * vec4(d * th, 1.0); float deep = (cp.z / cp.w) * 0.5 + 0.5;
  if (uOccOn > 0.5 && deep > texelFetch(uOcc, ivec2(gl_FragCoord.xy), 0).r) discard; // hidden after all: painting it would be for nothing
  vec3 w = vec3(origin) + org + d * th; // the world spot, for texture and patch lookups only (precision-critical math uses d * th)
  // Far buildings dissolve into the ground's own raised blocks (the terrain pass ramps those in over the same band), so a town never pops.
  float away = smoothstep(uFade.x, uFade.y, length(d.xy * th));
  if (away > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
  // The face's own texels (sheetFace), its two steps to neighbour cells and its normal axis.
  ivec2 at; vec2 uv; vec3 T, B; int key; sheetFace(n, origin, org + d * th, at, uv, T, B, key);
  bool wall = abs(n.z) <= 0.6, xFace = abs(n.x) > abs(n.y); ivec3 dom = !wall ? ivec3(0, 0, n.z < 0.0 ? -1 : 1) : xFace ? ivec3(n.x < 0.0 ? -1 : 1, 0, 0) : ivec3(0, n.y < 0.0 ? -1 : 1, 0);
  float along = wall && shape > 0 ? leafAlong(shape, org.xy + d.xy * th - vec2(cell.xy - origin.xy)) : -1.0;
  // A leaf on its pin carries its grain with it: measured out from the pin along the leaf, not across the world.
  if (wall && (shape & 63) >= ${MOVING_SHAPE}) {
    int pc = shapeOf(shape).x; vec4 low = pieceAt(pc, 0), high = pieceAt(pc, 1); float x0 = low.x, x1 = high.x;
    if (x1 - x0 > 2.0) {
      vec2 pin = vec2(x0 + x1, low.y + high.y) * 0.5, q = org.xy + d.xy * th - vec2(cell.xy - origin.xy) - pin;
      float s = dot(q, vec2(-n.y, n.x)), out_ = x1 - x0 > 10.0 ? -sign(s) : sign(s); T = vec3(-n.y, n.x, 0.0) * out_; s = abs(s);
      at.x = 0; uv.x = (x1 - x0 > 10.0 ? 0.9 - s : 0.1 + s) * 16.0; along = s + 0.1; key = 5;
    }
  }
  lastG = brickOf(origin); lastSlot = slot + 1;
  // Texels per screen pixel from distance and slant (no derivatives: the ray walk differs per pixel).
  surfLodFrom(vec2(th * 32.0 * uRes.z / uRes.y / max(abs(dot(n, d)), 0.2)));
  surfLand = yrLand(w.z);
  // The season's snow on open roofs, sills and decks (a ship under way is swept bare).
  float lie = n.z > 0.2 && uTurn[0].x > 0.99999 ? yrLie(w.xy, surfLand) * surfHolds(mat, wall) * smoothstep(0.2, 0.6, n.z) : 0.0;
  // Open to the sky? Looked up only where sun on its bumps, rain or snow would show it; from the middle of the cell, not the exact pixel, so a wall face is lit evenly.
  bool open = (th < ${GPU_SHEET.shadeFar.toFixed(1)} || uRainWet > 0.0 || lie > 0.0) && !covered(ivec3(floor(vec3(cell) + 0.5 + n * 0.7)));
  if (!open) lie = 0.0;
  // Where two loose kinds meet flat (earth and rock in a cave) one creeps over the other; what is built keeps its edge.
  int seen = mat; ivec4 sheetOf = sheetCut(mat, wall); vec3 m = org + d * th - vec3(cell - origin);
  if (!(wall && isDoor(shape)) && th < 60.0 && sheetLoose(sheetOf)) {
    vec2 q = floor((wall ? vec2(xFace ? m.y : m.x, m.z) : m.xy) * 16.0) + 0.5; const float W = ${GPU_SHEET.ragged.toFixed(1)};
    if (min(min(q.x, 16.0 - q.x), min(q.y, 16.0 - q.y)) < W) {
      vec2 t = floor(vec2(at) + uv) / 3.1; q += (vec2(shNoise(t, 21), shNoise(t, 22)) - 0.5) * 2.0 * W; ivec2 e = ivec2(floor(q / 16.0));
      if (e != ivec2(0)) { int k = nextMat(cell, (wall ? (xFace ? ivec3(0, 1, 0) : ivec3(1, 0, 0)) : ivec3(1, 0, 0)) * e.x + (wall ? ivec3(0, 0, 1) : ivec3(0, 1, 0)) * e.y, n, dom); if (k >= 0 && k != mat){ ivec4 next = sheetCut(k, wall); if (sheetLoose(next)) seen = k, sheetOf = next; } }
    }
  }
  float across = th * 2.0 * uRes.z / uRes.y; // cells per pixel
  sheetBegin(sheetOf, key, vec2(at) + uv);
  vec3 col = sheet(seen, wall, at, uv, w, T, B, n, d, th, across * 16.0, open ? uSunDir * uTurn : vec3(0.0));
  if (along >= 0.0 && isDoor(int(cellWorld(cell + ivec3(0, 0, 1)).x))) col = doorRing(col, vec2(along * 16.0 - 13.0, (w.z - float(cell.z)) * 16.0 - 14.0));
  // What has happened to this cell (the same matter states the sim's rules use), blended over its own surface.
  ivec2 stAt = ivec2((slot % 32) * 64 + (cell.z - origin.z & 3) * 16 + (cell.x - origin.x), (slot / 32) * 64 + ((cell.z - origin.z) >> 2) * 16 + (cell.y - origin.y));
  vec3 glow = vec3(0.0);
  if (fB2.w > 0.5 || (open && uRainWet > 0.0) || lie > 0.0) col = blendStates(col, stAt, vec2(shAt & 4095) + 0.5, open ? uRainWet : 0.0, lie, 0.75 + 0.25 * sin(uTime * 40.0 + float(cell.x) * 1.7 + float(cell.y) * 2.3 + float(cell.z)), glow);
  n = normalize(mix(shN, n, 0.7 * lie)); // snow fills what it lies on
  if (across > 0.25) n = normalize(mix(n, lieOf(cell, n, dom), smoothstep(0.25, 0.5, across)));
  vec3 moss = mossOn(mat, wall, w, th, col); if (fB2.w > 0.5 && moss != vec3(0.0)) moss *= mossAlive(stAt);
  surfaceOut(col, uTurn * n, 0.76 + 0.24 * shSun, surfShine);
  float f = min(0.97, 1.0 - exp(-th / uFogDist));
  o = vec4((col * glow + moss) * (1.0 - f) + uFog * f, 1.0);
  gl_FragDepth = deep;
}`;
