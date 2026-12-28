// Far building shape: the unit house mesh, its shaders, and the shared per-building input layout (gpuFarBuildings, gpuFarLights).
import { attrib } from './glUtil';
import { SHEET_SHADER } from './gpuSheetShader';
import type { ReadonlyVolume } from '../../types';
import { SURFACE_OUT, SURFACE_SHADER } from './gpuSurfaces';

/** Floats per building (farPlaces.ts FORM): x, y, fx, fy, floor z, wall top, roof peak, roof kind, wall tile, roof tile, then its glow (gpuFarLights.ts reads it). */
export const FAR_FORM_STRIDE = 13;
const STRIDE = FAR_FORM_STRIDE;

// The unit house: walls (role 0 ground, 1 wall top) on a 1 x 1 footprint; the roof's ridge (roles 2, 3) runs along y.
// Each vertex: x, y, role, part (0 wall, 1 roof slope, 2 gable end: wall on a gable, roof on a hip).
const V: number[] = [];
const wall = (ax: number, ay: number, bx: number, by: number): void => {
  V.push(ax, ay, 0, 0, bx, by, 0, 0, bx, by, 1, 0, ax, ay, 0, 0, bx, by, 1, 0, ax, ay, 1, 0);
};
wall(0, 0, 1, 0);
wall(1, 0, 1, 1);
wall(1, 1, 0, 1);
wall(0, 1, 0, 0);
V.push(0, 0, 1, 1, 0, 1, 1, 1, 0, 0, 3, 1, 0, 0, 1, 1, 0, 0, 3, 1, 0, 0, 2, 1);
V.push(1, 0, 1, 1, 0, 0, 2, 1, 0, 0, 3, 1, 1, 0, 1, 1, 0, 0, 3, 1, 1, 1, 1, 1);
V.push(0, 0, 1, 2, 0, 0, 2, 2, 1, 0, 1, 2, 0, 1, 1, 2, 1, 1, 1, 2, 0, 0, 3, 2);
export const MESH = new Float32Array(V);

export const VS = `#version 300 es
uniform mat4 uVP; uniform vec3 uEye; uniform vec3 uShow;
in vec4 aV; in vec4 aA; in vec4 aB; in vec2 aC;
out vec3 vPos; flat out float fMat; flat out float fRoof; flat out float fKeep; flat out float fTall;
void main(){
  // Nearer than the real cells or past the shapes' reach (a wonder's is far longer): dropped (unless drawn whole, not raised yet).
  float kind = mod(aB.w, 4.0);
  fTall = kind > 2.25 ? 1.0 : 0.0;
  float d = length(aA.xy + aA.zw * 0.5 - uEye.xy);
  if (aB.w < 3.5 && (d < uShow.x || d > (fTall > 0.5 ? uShow.z : uShow.y))) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  bool alongX = aA.z > aA.w;
  vec2 ext = alongX ? aA.wz : aA.zw;   // across the ridge, along it
  fKeep = aB.w > 3.5 ? 1.0 : 0.0;
  float flat_ = kind > 1.5 ? 1.0 : 0.0;
  float top = flat_ > 0.5 ? aB.z : aB.y;
  float hip = kind > 0.5 && kind < 1.5 ? min(ext.x, ext.y) * 0.5 : 0.0;
  vec3 p;
  if (aV.z < 0.5) p = vec3(aV.xy * ext, 0.0);
  else if (aV.z < 1.5) p = vec3(aV.xy * ext, top);
  else p = vec3(ext.x * 0.5, aV.z < 2.5 ? hip : ext.y - hip, aB.z);
  if (alongX) p.xy = p.yx;
  p += vec3(aA.xy, aB.x);
  vPos = p;
  fRoof = aV.w > 1.5 ? (hip > 0.0 ? 1.0 : 0.0) : aV.w;
  fMat = fRoof > 0.5 ? aC.y : aC.x;
  gl_Position = uVP * vec4(p, 1.0);
}`;
export const FS = `#version 300 es
precision highp float; precision highp int;
${SURFACE_SHADER}
${SHEET_SHADER}
${SURFACE_OUT}
uniform vec3 uEye, uFog; uniform float uFogDist; uniform vec2 uFade;
in vec3 vPos; flat in float fMat; flat in float fRoof; flat in float fKeep; flat in float fTall; layout(location = 0) out vec4 o;
void main(){
  // Shows where the real cells have dithered out (the same pattern, the other half); whole where none are raised yet.
  float away = smoothstep(uFade.x, uFade.y, length(vPos.xy - uEye.xy));
  if (fKeep < 0.5 && away <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
  n = dot(n, uEye - vPos) < 0.0 ? -n : n;
  surfLodFrom(max(fwidth(vPos.xy), fwidth(vPos.zz)) * 16.0);
  surfLand = yrLand(vPos.z); bool wall = fRoof < 0.5 && abs(n.z) <= 0.6;
  ivec3 o0 = ivec3(floor(vPos)); ivec2 at; vec2 uv; vec3 T, B; int key; sheetFace(n, o0, vPos - vec3(o0), at, uv, T, B, key);
  sheetBegin(sheetCut(int(fMat), wall), key, vec2(at) + uv);
  vec3 col = sheet(int(fMat), wall, at, uv, vPos, T, B, n, vec3(0.0), 1e4, 1e4, vec3(0.0)); // colours only: its bumps are long gone from sight
  if (n.z > 0.2) col = mix(col, YR_SNOW, 0.95 * yrLie(vPos.xy, surfLand) * smoothstep(0.2, 0.6, n.z));
  surfaceOut(col, n, 1.0, surfShine);
  // Haze hugs the ground: a wonder stands up out of it, never quite lost.
  float f = fTall > 0.5 ? min(0.93, 1.0 - exp(-length(vPos - uEye) / (uFogDist * (1.0 + 0.004 * clamp(vPos.z, 0.0, 400.0))))) : min(0.97, 1.0 - exp(-length(vPos - uEye) / uFogDist));
  o = vec4(uFog * f, 1.0);
}`;

export type FormAttr = readonly [number, number, number];

/** Adds [at, n] to a list of runs, joining it to the last run when they touch. */
export function run(r: number[], at: number, n: number): void {
  const k = r.length - 2;
  if (k >= 0 && (r[k] ?? 0) + (r[k + 1] ?? 0) === at) r[k + 1] = (r[k + 1] ?? 0) + n;
  else r.push(at, n);
}

/** The per-building inputs of a program over the shared building layout: [location, size, byte offset]; `each`: 0 when a building is one point. */
export function formAttrs(gl: WebGL2RenderingContext, p: WebGLProgram, list: readonly (readonly [string, number, number])[], each: 0 | 1 = 1): FormAttr[] {
  const out: FormAttr[] = [];
  for (const [name, size, off] of list) {
    const a = attrib(p, name);
    if (a < 0) continue;
    gl.enableVertexAttribArray(a);
    gl.vertexAttribDivisor(a, each);
    out.push([a, size, off]);
  }
  return out;
}

/** Points the bound vertex array's building inputs at building `at` of `buf` (WebGL2 has no first-instance draw). */
export function pointForms(gl: WebGL2RenderingContext, buf: WebGLBuffer, attrs: readonly FormAttr[], at: number): void {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  for (const [a, size, off] of attrs) gl.vertexAttribPointer(a, size, gl.FLOAT, false, STRIDE * 4, at * STRIDE * 4 + off);
}

/** A square of the GPU list: its corner, first building and count, lowest floor and highest roof. */
export interface FarCell { x: number; y: number; at: number; n: number; z0: number; z1: number; tall: boolean }

/** Is this row a piece of a wonder (farPlaces.ts `MASS_ROOF`), and is it alive? */
export const isTall = (kind: number): boolean => kind % 4 > 2.25;
export const isLive = (kind: number): boolean => kind % 4 > 2.6;

export const cellKey = (cx: number, cy: number): number => (cx + 32768) * 65536 + (cy + 32768);

/** Has anything of the building at `forms[i]` been raised in the 3D layer (its middle or a corner, a metre in)? */
export function raisedAt(vol: ReadonlyVolume, forms: Float32Array, i: number, seen: Map<number, boolean>): boolean {
  if (isTall(forms[i + 7] ?? 0)) return squareRaised(vol, Math.floor((forms[i] ?? 0) / 16) * 16, Math.floor((forms[i + 1] ?? 0) / 16) * 16, forms[i + 4] ?? 0, seen);
  const x = forms[i] ?? 0, y = forms[i + 1] ?? 0, fx = forms[i + 2] ?? 0, fy = forms[i + 3] ?? 0, z = (forms[i + 4] ?? 0) + 1;
  if (vol.worldTop(x + fx / 2, y + fy / 2) >= z) return true;
  for (const [a, b] of [[1, 1], [fx - 1, 1], [1, fy - 1], [fx - 1, fy - 1]] as const) if (vol.worldTop(x + a, y + b) >= z) return true;
  return false;
}

/** A wonder goes up a whole 16 m square at a time: has anything been raised in this one? (`seen`: this look's answers.) */
function squareRaised(vol: ReadonlyVolume, x: number, y: number, z: number, seen: Map<number, boolean>): boolean {
  const key = cellKey(x / 16, y / 16);
  let up = seen.get(key);
  if (up !== undefined) return up;
  up = false;
  for (let b = 1; b < 16 && !up; b += 2) for (let a = 1; a < 16 && !up; a += 2) up = vol.worldTop(x + a, y + b) >= z;
  seen.set(key, up);
  return up;
}
