// The long shadow of a wonder: its outline by height (summed from the very blocks it is drawn with far off), which the sun is tested against at any distance.
import { FAR_FORM_STRIDE as STRIDE, isLive, isTall } from './gpuFarForms';
import { loc } from './glUtil';

/** Wonders whose shadows are tested at once (the nearest), and the bands of height each outline is told in. */
export const WONDER_SHADE = { near: 3, bands: 8 } as const;
const { near: N, bands: B } = WONDER_SHADE;

/** One wonder's outline: its foot (x, y, z), height and reach; then for each band where its middle lies off the foot, its half width, and how much of that is solid. */
export interface Outline {
  foot: [number, number, number, number];
  reach: number;
  bands: Float32Array;
}

/** The outline of a wonder's far blocks (gpuFarForms.ts rows), or null for a town. `spent`: without its living parts. */
export function outlineOf(forms: Float32Array, spent: boolean): Outline | null {
  if (!isTall(forms[7] ?? 0)) return null;
  const rows: number[] = [];
  let z0 = Infinity, z1 = -Infinity, sx = 0, sy = 0;
  for (let i = 0; i + STRIDE <= forms.length; i += STRIDE) {
    if ((spent && isLive(forms[i + 7] ?? 0)) || !((forms[i + 5] ?? 0) > 0)) continue;
    rows.push(i);
    z0 = Math.min(z0, forms[i + 4] ?? 0);
    z1 = Math.max(z1, (forms[i + 4] ?? 0) + (forms[i + 5] ?? 0));
    sx += (forms[i] ?? 0) + (forms[i + 2] ?? 0) / 2;
    sy += (forms[i + 1] ?? 0) + (forms[i + 3] ?? 0) / 2;
  }
  if (!rows.length) return null;
  const x = sx / rows.length, y = sy / rows.length, tall = (z1 - z0) / B;
  const bands = new Float32Array(B * 4);
  let reach = 0;
  for (let k = 0; k < B; k++) {
    const lo = z0 + k * tall;
    let ax = Infinity, bx = -Infinity, ay = Infinity, by = -Infinity, face = 0;
    for (const i of rows) {
      const z = forms[i + 4] ?? 0, up = Math.min(z + (forms[i + 5] ?? 0), lo + tall) - Math.max(z, lo);
      if (up <= 0) continue;
      const px = forms[i] ?? 0, py = forms[i + 1] ?? 0, w = forms[i + 2] ?? 0, d = forms[i + 3] ?? 0;
      ax = Math.min(ax, px);
      bx = Math.max(bx, px + w);
      ay = Math.min(ay, py);
      by = Math.max(by, py + d);
      face += (up * (w + d)) / 2;
    }
    if (bx < ax) continue;
    const r = (bx - ax + by - ay) / 4;
    bands.set([(ax + bx) / 2 - x, (ay + by) / 2 - y, r, Math.min(1, face / (2 * r * tall))], k * 4);
    reach = Math.max(reach, Math.hypot((ax + bx) / 2 - x, (ay + by) / 2 - y) + r);
  }
  return { foot: [x, y, z0, z1 - z0], reach, bands };
}

/** GLSL `wonderSun(p, s)`: 0..1 sun reaching p past the wonders, softening with distance as a real sun's shadow does.
 * Standing among a wonder's own parts, its real cells shade instead (the near solid field). */
export const WONDER_SHADE_SHADER = `
uniform vec4 uWonder[${N}]; uniform float uWonderR[${N}]; uniform vec4 uWonderB[${N * B}];
float wonderSun(vec3 p, vec3 s){
  float vis = 1.0, flatS = max(dot(s.xy, s.xy), 1e-4);
  for (int w = 0; w < ${N}; w++){
    vec4 b = uWonder[w]; if (b.w <= 0.0) break;
    vec2 to = b.xy - p.xy; float ahead = dot(to, s.xy), R = uWonderR[w];
    float away = smoothstep(R, R + 16.0, length(to)); float t0 = ahead / flatS;
    if (away <= 0.0 || ahead <= 0.0 || abs(to.x * s.y - to.y * s.x) > (R + 2.0 + t0 * 0.005) * sqrt(flatS)) continue;
    float dark = 0.0;
    // Where the ray passes closest, and once in each band of height (a high sun comes down through a wide crown).
    for (int k = 0; k <= ${B}; k++){
      float t = k < ${B} ? (b.z + b.w * (float(k) + 0.5) / ${B}.0 - p.z) / max(s.z, 1e-3) : t0;
      vec3 q = p + s * t; float h = (q.z - b.z) / b.w; if (t <= 0.0 || h < 0.0 || h >= 1.0) continue;
      float g = clamp(h * ${B}.0 - 0.5, 0.0, ${B - 1}.0); int i = w * ${B} + int(g);
      vec4 o = mix(uWonderB[i], uWonderB[min(i + 1, w * ${B} + ${B - 1})], fract(g));
      float soft = 0.7 + t * 0.005; dark = max(dark, o.w * (1.0 - smoothstep(o.z - soft, o.z + soft, length(q.xy - b.xy - o.xy))));
    }
    vis *= 1.0 - dark * away;
  }
  return vis;
}`;

export class GpuWonderShade {
  private all: Outline[] = [];
  private readonly foot = new Float32Array(N * 4);
  private readonly reach = new Float32Array(N);
  private readonly bands = new Float32Array(N * B * 4);

  clear(): void {
    this.all = [];
  }

  /** Takes in a printed place's outline (towns have none). */
  add(o: Outline | null): void {
    if (o) this.all.push(o);
  }

  /** Picks the nearest wonders to the eye for this frame. */
  pick(x: number, y: number): void {
    this.foot.fill(0);
    if (this.all.length > N) this.all.sort((a, b) => Math.hypot(a.foot[0] - x, a.foot[1] - y) - Math.hypot(b.foot[0] - x, b.foot[1] - y));
    this.all.slice(0, N).forEach((o, i) => {
      this.foot.set(o.foot, i * 4);
      this.reach[i] = o.reach;
      this.bands.set(o.bands, i * B * 4);
    });
  }

  bind(gl: WebGL2RenderingContext, p: WebGLProgram): void {
    gl.uniform4fv(loc(gl, p, 'uWonder'), this.foot);
    gl.uniform1fv(loc(gl, p, 'uWonderR'), this.reach);
    gl.uniform4fv(loc(gl, p, 'uWonderB'), this.bands);
  }
}
