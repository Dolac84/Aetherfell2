// Bent air in the post pass: heat shimmer and blast rings (vfx/airWarps.ts) shift which scene pixel is read, in whole pixels
import { AIR_WARPS } from '../../content/airWarps';
import { WARP_STRIDE } from '../vfx/airWarps';
import { loc } from './glUtil';

/** This frame's warps in the world (vfx/airWarps.ts layout). */
export interface WarpData {
  readonly data: Float32Array;
  readonly count: number;
}

const N = AIR_WARPS.most;

// Never bends what stands in front of the warp's own source (depth test against uDepth); whole-pixel shifts keep the picture crisp.
export const WARP_SHADER = `uniform vec4 uWarpA[${N}]; uniform vec4 uWarpB[${N}]; uniform int uWarpN;
ivec2 warpPx(ivec2 px){
  if (uWarpN == 0) return px;
  vec2 p = vec2(px) + 0.5; vec2 off = vec2(0.0);
  float dep = texelFetch(uDepth, px, 0).r;
  for (int i = 0; i < ${N}; i++){
    if (i >= uWarpN) break;
    vec4 a = uWarpA[i]; vec4 b = uWarpB[i];
    if (dep < a.w) continue;
    vec2 d = p - a.xy;
    if (b.x < 0.5){
      float r = length(d); float w = max(2.0, a.z * 0.22);
      float band = max(0.0, 1.0 - abs(r - a.z * b.z) / w);
      off += d / max(r, 1.0) * band * band * b.y;
    } else {
      float u = d.x / max(1.0, a.z); float v = d.y / max(1.0, b.w);
      if (abs(u) > 1.0 || v < -0.1 || v > 1.0) continue;
      float k = (1.0 - u * u) * smoothstep(-0.1, 0.25, v) * (1.0 - v) * b.y;
      off += vec2(sin(p.y * 0.55 - uTime * 7.0 + float(i) * 1.7), 0.5 * sin(p.x * 0.45 - uTime * 5.0 + float(i))) * k;
    }
  }
  return clamp(ivec2(floor(p + off)), ivec2(0), ivec2(uSize) - 1);
}`;

/** The packed warps (screen x y, reach px, depth; kind, bend px, age, column px), read back by the checks. */
export const A = new Float32Array(N * 4);
export const B = new Float32Array(N * 4);

/** Projects each warp to the screen (w x h px) with the frame's view-projection into A, B; returns how many. `strength` 0 packs none (setting off). */
export function packWarps(warps: WarpData | undefined, vp: Float32Array | undefined, w: number, h: number, strength: number): number {
  let n = 0;
  if (!warps || !vp || !(strength > 0)) return 0;
  const d = warps.data;
  const [f0, f1] = AIR_WARPS.fill;
  const project = (x: number, y: number, z: number): [number, number, number, number] => {
    const cx = vp[0]! * x + vp[4]! * y + vp[8]! * z + vp[12]!;
    const cy = vp[1]! * x + vp[5]! * y + vp[9]! * z + vp[13]!;
    const cz = vp[2]! * x + vp[6]! * y + vp[10]! * z + vp[14]!;
    const cw = vp[3]! * x + vp[7]! * y + vp[11]! * z + vp[15]!;
    return [((cx / cw) * 0.5 + 0.5) * w, ((cy / cw) * 0.5 + 0.5) * h, (cz / cw) * 0.5 + 0.5, cw];
  };
  for (let i = 0; i < warps.count && n < N; i++) {
    const o = i * WARP_STRIDE;
    const x = d[o]!;
    const y = d[o + 1]!;
    const z = d[o + 2]!;
    const kind = d[o + 4]!;
    const c = project(x, y, z);
    // Its size on screen: the reach (and heat's column) measured upward from its middle. Any of them behind or level with
    // the eye would stretch it across the whole view (a fire beside or behind you while you look down), so none is drawn.
    const up = project(x, y, z + d[o + 3]!);
    const top = kind > 0.5 ? project(x, y, z + d[o + 7]!) : c;
    if (!(c[3] >= 0.3 && up[3] >= 0.3 && top[3] >= 0.3)) continue;
    const reach = Math.hypot(up[0] - c[0], up[1] - c[1]);
    const tall = Math.hypot(top[0] - c[0], top[1] - c[1]);
    if (!(reach >= 1) || !(tall >= 0) || c[0] < -reach * 2 || c[0] > w + reach * 2 || c[1] < -reach * 2 - tall || c[1] > h + reach * 2) continue;
    // Close by it would cover the whole view: fade it out as it grows past its share of the screen.
    const size = Math.max(reach * 2, tall);
    const near = 1 - Math.min(1, Math.max(0, (size - f0 * h) / ((f1 - f0) * h)));
    if (near <= 0) continue;
    // Far off the bend shrinks with it, near it is held so a blast at your feet doesn't tear the view.
    const bend = d[o + 5]! * strength * near * Math.min(1.5, Math.max(0.2, kind > 0.5 ? reach / 12 : reach / 30));
    const q = n * 4;
    A[q] = c[0];
    A[q + 1] = c[1];
    A[q + 2] = reach;
    A[q + 3] = c[2] - (1 - c[2]) * 0.05; // 1 - depth goes as 1 / distance: about 5% of the way nearer still bends
    B[q] = kind;
    B[q + 1] = bend;
    B[q + 2] = d[o + 6]!;
    B[q + 3] = tall;
    n++;
  }
  return n;
}

/** Packs this frame's warps and sends them to the post pass. */
export function sendWarps(gl: WebGL2RenderingContext, pg: WebGLProgram, warps: WarpData | undefined, vp: Float32Array | undefined, w: number, h: number, strength: number): void {
  const n = packWarps(warps, vp, w, h, strength);
  if (n > 0) {
    gl.uniform4fv(loc(gl, pg, 'uWarpA'), A);
    gl.uniform4fv(loc(gl, pg, 'uWarpB'), B);
  }
  gl.uniform1i(loc(gl, pg, 'uWarpN'), n);
}
