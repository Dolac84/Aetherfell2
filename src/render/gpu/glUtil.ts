/** Small WebGL2 helpers shared by the GPU passes (shaders, textures, camera maths). Render-only. */
import type { Lie, VolumeFrame } from '../../types';
import { turned, turnOf } from '../../types';
export { attrib, compile } from './gpuPrograms';

/** A NEAREST-filtered 2D texture (the retro look never blends texels). */
export function makeTexture(gl: WebGL2RenderingContext, internal: number, w: number, h: number, fmt: number, type: number): WebGLTexture {
  const t = gl.createTexture();
  if (!t) throw new Error('gl texture');
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, fmt, type, null);
  return t;
}

/** A stack of `layers` same-size 2D textures (sampler2DArray), nearest-sampled, uploaded later. */
export function makeTextureArray(gl: WebGL2RenderingContext, internal: number, w: number, h: number, layers: number, fmt: number, type: number): WebGLTexture {
  const t = gl.createTexture();
  if (!t) throw new Error('gl texture');
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, internal, w, h, layers, 0, fmt, type, null);
  return t;
}

/** The view's nearest and farthest depth (m). */
export const NEAR = 0.3;
export const FAR = 60000;

export interface CamBasis {
  fwd: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
  /** tan of half the vertical field of view. */
  tanY: number;
  aspect: number;
}

/**
 * Camera basis matching the CPU view: yaw about z, and the CPU's pitch (a screen shear of pitch*0.62 screen heights)
 * turned into the equivalent real tilt. `focal` is the CPU projection's focal length in screen heights.
 * `roll` (radians) leans the view to the right about the look direction.
 */
export function camBasis(yaw: number, pitch: number, fovDegrees: number, aspect: number, roll = 0): CamBasis {
  const tanY = Math.tan((fovDegrees * Math.PI) / 360);
  const tilt = Math.atan((pitch * 0.62) * 2 * tanY);
  const cp = Math.cos(tilt);
  const sp = Math.sin(tilt);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const right: [number, number, number] = [-s, c, 0];
  const up: [number, number, number] = [-c * sp, -s * sp, cp];
  if (roll === 0) return { fwd: [c * cp, s * cp, sp], right, up, tanY, aspect };
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  return {
    fwd: [c * cp, s * cp, sp],
    right: [right[0] * cr - up[0] * sr, right[1] * cr - up[1] * sr, -up[2] * sr],
    up: [up[0] * cr + right[0] * sr, up[1] * cr + right[1] * sr, up[2] * cr],
    tanY,
    aspect,
  };
}

/** Column-major view-projection (z-up world). */
export function viewProj(e: { x: number; y: number; z: number }, b: CamBasis, near: number, far: number): Float32Array {
  const [fx, fy, fz] = b.fwd;
  const [rx, ry, rz] = b.right;
  const [ux, uy, uz] = b.up;
  const f = 1 / b.tanY;
  const A = (far + near) / (near - far);
  const B = (2 * far * near) / (near - far);
  const tx = -(rx * e.x + ry * e.y + rz * e.z);
  const ty = -(ux * e.x + uy * e.y + uz * e.z);
  const tz = -(fx * e.x + fy * e.y + fz * e.z);
  const fa = f / b.aspect;
  return new Float32Array([fa * rx, f * ux, A * -fx, fx, fa * ry, f * uy, A * -fy, fy, fa * rz, f * uz, A * -fz, fz, fa * tx, f * ty, -A * tz + B, tz]);
}

const LOCS = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>();

/** A uniform's place in a program, looked up once and kept (asking every frame made garbage for hundreds of uniforms). */
export function loc(gl: WebGL2RenderingContext, p: WebGLProgram, name: string): WebGLUniformLocation | null {
  let m = LOCS.get(p);
  if (!m) LOCS.set(p, (m = new Map()));
  let l = m.get(name);
  if (l === undefined) m.set(name, (l = gl.getUniformLocation(p, name)));
  return l;
}

/**
 * A moving frame's (an airship's) own point of view: the eye and camera turned into its cells, and the view that carries
 * its cells back to the world (turn about the pivot, move to the world spot, then the camera's own projection).
 */
export function frameView(vp: Float32Array, cam: CamBasis, eye: { x: number; y: number; z: number }, f: VolumeFrame): { vp: Float32Array; cam: CamBasis; eye: { x: number; y: number; z: number }; lie: Lie } {
  const m = turnOf(f.yaw, f.bow, f.side);
  const into = (x: number, y: number, z: number): [number, number, number] => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
  const turn = (v: readonly number[]): [number, number, number] => into(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
  const o = turned(m, -f.px, -f.py, -f.z0);
  const w = [m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, f.wx + o.x, f.wy + o.y, f.wz + o.z, 1];
  const lvp = new Float32Array(16);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += (vp[k * 4 + row] ?? 0) * (w[col * 4 + k] ?? 0);
    lvp[col * 4 + row] = sum;
  }
  const at = into(eye.x - f.wx, eye.y - f.wy, eye.z - f.wz);
  return { vp: lvp, cam: { ...cam, fwd: turn(cam.fwd), right: turn(cam.right), up: turn(cam.up) }, eye: { x: f.px + at[0], y: f.py + at[1], z: f.z0 + at[2] }, lie: m };
}
