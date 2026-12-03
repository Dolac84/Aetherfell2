/** Small WebGL2 helpers shared by the GPU passes (shaders, textures, camera maths). Render-only. */
import type { VolumeFrame } from '../../types';
/** Programs compiled after `compileAhead` and not checked yet, per context. */
const pending = new WeakMap<WebGL2RenderingContext, WebGLProgram[]>();
/** KHR_parallel_shader_compile's COMPLETION_STATUS_KHR. */
const COMPLETION_STATUS = 0x91b1;

export function compile(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const prog = gl.createProgram();
  if (!prog) throw new Error('gl program');
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type);
    if (!s) throw new Error('gl shader');
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  const list = pending.get(gl);
  if (list) list.push(prog);
  else checkLinked(gl, prog);
  return prog;
}

function checkLinked(gl: WebGL2RenderingContext, prog: WebGLProgram): void {
  if (gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  const logs = (gl.getAttachedShaders(prog) ?? []).map((s) => gl.getShaderInfoLog(s) ?? '').filter((l) => l).join('\n');
  throw new Error(logs || (gl.getProgramInfoLog(prog) ?? 'link'));
}

/** From now until `compilesDone`, programs on `gl` are compiled without waiting on each: the driver builds them side by side. */
export function compileAhead(gl: WebGL2RenderingContext): void {
  gl.getExtension('KHR_parallel_shader_compile');
  pending.set(gl, []);
}

/** True once every program since `compileAhead` is built (then each is checked; a broken one throws). Never waits where the
 * browser can tell (KHR_parallel_shader_compile); elsewhere it waits once for them all. */
export function compilesDone(gl: WebGL2RenderingContext): boolean {
  const list = pending.get(gl);
  if (!list) return true;
  if (gl.getExtension('KHR_parallel_shader_compile') && list.some((p) => !gl.getProgramParameter(p, COMPLETION_STATUS))) return false;
  pending.delete(gl);
  for (const p of list) checkLinked(gl, p);
  return true;
}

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

/** Column-major view-projection (z-up world). `out`, when given, is filled in place instead of allocating. */
export function viewProj(e: { x: number; y: number; z: number }, b: CamBasis, near: number, far: number, out?: Float32Array): Float32Array {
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
  const m = out ?? new Float32Array(16);
  m[0] = fa * rx; m[1] = f * ux; m[2] = A * -fx; m[3] = fx;
  m[4] = fa * ry; m[5] = f * uy; m[6] = A * -fy; m[7] = fy;
  m[8] = fa * rz; m[9] = f * uz; m[10] = A * -fz; m[11] = fz;
  m[12] = fa * tx; m[13] = f * ty; m[14] = -A * tz + B; m[15] = tz;
  return m;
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
export function frameView(vp: Float32Array, cam: CamBasis, eye: { x: number; y: number; z: number }, f: VolumeFrame): { vp: Float32Array; cam: CamBasis; eye: { x: number; y: number; z: number }; c: number; s: number } {
  const c = Math.cos(f.yaw);
  const s = Math.sin(f.yaw);
  const dx = eye.x - f.wx;
  const dy = eye.y - f.wy;
  const turn = (v: readonly number[]): [number, number, number] => [c * (v[0] ?? 0) + s * (v[1] ?? 0), -s * (v[0] ?? 0) + c * (v[1] ?? 0), v[2] ?? 0];
  const m = [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, f.wx - c * f.px + s * f.py, f.wy - s * f.px - c * f.py, f.wz - f.z0, 1];
  const lvp = new Float32Array(16);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += (vp[k * 4 + row] ?? 0) * (m[col * 4 + k] ?? 0);
    lvp[col * 4 + row] = sum;
  }
  return { vp: lvp, cam: { ...cam, fwd: turn(cam.fwd), right: turn(cam.right), up: turn(cam.up) }, eye: { x: f.px + dx * c + dy * s, y: f.py - dx * s + dy * c, z: eye.z - f.wz + f.z0 }, c, s };
}
