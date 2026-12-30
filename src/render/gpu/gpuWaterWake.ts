// The water's own small waves round the eye, worked out as water on the graphics card: whatever wades, swims, sails or falls in pushes it, and its waves run on, cross, go round and come back off the banks; the white water it churns drifts, curls and fizzes away
import { CONTENT } from '../../content';
import type { ReadonlyTiles } from '../../types';
import { waterCurrent } from '../../types';
import { compile, loc, makeTexture } from './glUtil';

const f = (x: number): string => x.toFixed(4);

/**
 * `size` cells of `cell` m across, stepped `rate` times a second (at most `most` a frame). Waves run at `speed` m/s and
 * die by `fade` a second, the finest of them sooner (`calm`). `dent`: how deep (m) a body presses the water, `stride` m
 * of way between two of its strokes; `foam`: the white water it churns, and how long (s) that lasts; `curl` m/s it is
 * stirred about at. `linger`: seconds it runs on after the last push.
 */
export const GPU_WAKE = { size: 320, cell: 0.1, rate: 60, most: 4, speed: 1.15, fade: 0.55, calm: 0.012, dent: 0.075, stride: 0.75, foam: 2.3, lasts: 2, curl: 0.35, linger: 12, bodies: 16, drops: 8, slope: 3, tint: 2.5 } as const;

const G = GPU_WAKE;
const N = G.size;
const SPAN = N * G.cell;
/** The current and where water is, a texel a metre, going round (texel = metre mod LAND). */
const LAND = 64;
/** Rows of it read again a frame. */
const ROWS = 3;

/** For whatever draws water: the field, its corner (z 0: at rest). `fieldAt`: height, how white, fading out toward its rim. */
export const WAKE_SHADER = `
uniform sampler2D uField; uniform vec3 uFieldW;
float fieldRim(vec2 q){ vec2 e = min(q, 1.0 - q); return smoothstep(0.0, 0.12, min(e.x, e.y)); }
vec2 fieldSlope(vec2 p){
  if (uFieldW.z <= 0.0) return vec2(0.0);
  vec2 q = (p - uFieldW.xy) / ${f(SPAN)}; float rim = fieldRim(q);
  if (rim <= 0.0) return vec2(0.0);
  const float e = ${f(1 / N)};
  return vec2(textureLod(uField, q + vec2(e, 0.0), 0.0).r - textureLod(uField, q - vec2(e, 0.0), 0.0).r, textureLod(uField, q + vec2(0.0, e), 0.0).r - textureLod(uField, q - vec2(0.0, e), 0.0).r) * ${f(G.slope / (2 * G.cell))} * rim;
}
// A lap's face turned to the eye shows the lit water in it, its back the dark under it: seen from above, where little sky mirrors.
vec3 lapTint(vec3 c, vec2 p, vec2 eye){
  vec2 to = eye - p; float t = dot(fieldSlope(p), to / max(0.5, length(to)));
  return t > 0.0 ? c * (1.0 - 0.45 * min(1.0, t * ${f(G.tint)})) : mix(c, c * 1.35 + vec3(0.05, 0.13, 0.13), min(1.0, -t * ${f(G.tint)}));
}
float fieldFoam(vec2 p){
  if (uFieldW.z <= 0.0) return 0.0;
  vec2 q = (p - uFieldW.xy) / ${f(SPAN)}; float rim = fieldRim(q);
  return rim <= 0.0 ? 0.0 : textureLod(uField, q, 0.0).b * rim;
}
`;

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

// r: height, g: its speed, b: white water.
const STEP = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uWas, uLand; uniform ivec2 uShift; uniform vec2 uOrg; uniform float uTime, uDt; uniform int uBodies, uDrops;
uniform vec4 uBody[${G.bodies}]; uniform vec4 uHow[${G.bodies}]; uniform vec4 uDrop[${G.drops}];
out vec4 o;
float hash(vec2 p){ vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){ vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), u.x), u.y); }
vec4 land(vec2 p){ return texelFetch(uLand, ivec2(floor(p)) & ${LAND - 1}, 0); }
vec4 was(vec2 c){ // (bilinear, c in cells)
  vec2 q = c + vec2(uShift);
  if (any(lessThan(q, vec2(1.0))) || any(greaterThan(q, vec2(${N - 1}.0)))) return vec4(0.0);
  return textureLod(uWas, q / ${f(N)}, 0.0);
}
void main(){
  vec2 c = gl_FragCoord.xy, p = uOrg + c * ${f(G.cell)};
  vec4 here = land(p);
  if (here.b < 0.5) { o = vec4(0.0); return; }
  vec2 back = c - here.xy * uDt / ${f(G.cell)}; // what the current brings here
  vec4 s = was(back);
  float h = s.r, sum = 0.0;
  // A bank gives the wave back: past it the water stands as high as here.
  for (int i = 0; i < 8; i++) {
    vec2 d = vec2(i == 0 || i == 4 || i == 5 ? 1.0 : i == 1 || i == 6 || i == 7 ? -1.0 : 0.0, i == 2 || i == 4 || i == 6 ? 1.0 : i == 3 || i == 5 || i == 7 ? -1.0 : 0.0);
    float n = land(p + d * ${f(G.cell)}).b < 0.5 ? h : was(back + d).r;
    sum += (n - h) * (i < 4 ? 4.0 : 1.0);
  }
  float lap = sum / 6.0;
  float v = (s.g + lap * ${f((G.speed * G.speed) / (G.cell * G.cell))} * uDt) * exp(-${f(G.fade)} * uDt);
  h = (h + v * uDt + lap * ${f(G.calm)}) * exp(-${f(G.fade)} * 0.5 * uDt);
  // White water: carried by the current, stirred about by its own eddies, thinning as it goes.
  vec2 w = p * 1.7 + vec2(0.0, uTime * 0.31), e = vec2(0.25, 0.0);
  vec2 swirl = vec2(noise(w + e.yx) - noise(w - e.yx), noise(w - e.xy) - noise(w + e.xy)) * ${f(G.curl * 2)};
  float foam = was(back - swirl * uDt / ${f(G.cell)}).b;
  foam *= exp(-uDt / ${f(G.lasts)} * (0.45 + 1.1 * noise(p * 3.1 - uTime * 0.4)));
  // A body coming to a spot presses the water down there, and lets go of the spot it left.
  for (int i = 0; i < uBodies; i++) {
    vec4 b = uBody[i], k = uHow[i]; vec2 to = p - b.zw;
    if (dot(to, to) > k.x * k.x * 16.0) continue;
    vec2 from = p - b.xy; float r2 = k.x * k.x;
    h += k.y * exp(-dot(from, from) / r2) - k.z * exp(-dot(to, to) / r2);
    float torn = 0.35 + 1.3 * noise(p * 5.0 + uTime * vec2(2.1, -1.7));
    foam += k.w * exp(-dot(to, to) / r2 * 0.9) * torn * torn * uDt;
  }
  for (int i = 0; i < uDrops; i++) {
    vec4 d = uDrop[i]; float q = dot(p - d.xy, p - d.xy) / (d.z * d.z);
    if (q < 9.0) h -= d.w * (1.0 - q) * exp(-q);
  }
  // A crest too steep to stand breaks.
  foam += smoothstep(0.02, 0.05, -lap) * uDt * 5.0;
  float edge = min(min(c.x, c.y), min(${N}.0 - c.x, ${N}.0 - c.y)), keep = smoothstep(0.0, 24.0, edge);
  keep = mix(1.0 - uDt * 6.0, 1.0, keep);
  o = vec4(clamp(h, -0.5, 0.5) * keep, clamp(v, -4.0, 4.0) * keep, clamp(foam, 0.0, 1.6), 1.0);
}`;

/** A body in the water this frame: a name that stays its own, where, its speed (m/s), size (m) and how deep in it is (0..1). */
export interface Wader {
  id: number;
  x: number;
  y: number;
  v: number;
  r: number;
  deep: number;
}

/** What the drawn water needs to know of the field this frame. */
export interface WakeView {
  tex: WebGLTexture | null;
  x: number;
  y: number;
  on: boolean;
}

export class GpuWaterField {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer;
  private readonly tex: [WebGLTexture, WebGLTexture];
  private readonly land: WebGLTexture;
  private readonly rows = new Float32Array(LAND * ROWS * 4);
  private row = 0;
  private readonly ok: boolean;
  private readonly before = new Map<number, { x: number; y: number; a: number; way: number }>();
  private readonly body = new Float32Array(G.bodies * 4);
  private readonly how = new Float32Array(G.bodies * 4);
  private readonly drop = new Float32Array(G.drops * 4);
  private readonly cur = { x: 0, y: 0, rush: 0, drop: 0 };
  private ox = NaN;
  private oy = NaN;
  private last = 0;
  private due = 0;
  private pushed = -1e9;
  private realm = '';

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ok = gl.getExtension('EXT_color_buffer_float') !== null;
    this.prog = compile(gl, VS, STEP);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    const make = (): WebGLTexture => {
      const t = makeTexture(gl, gl.RGBA16F, N, N, gl.RGBA, gl.HALF_FLOAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    this.tex = [make(), make()];
    this.land = makeTexture(gl, gl.RGBA16F, LAND, LAND, gl.RGBA, gl.FLOAT);
  }

  /** Reads the current and the banks for the next few rows (all of them after a leap). */
  private readLand(tiles: ReadonlyTiles, all: boolean): void {
    const gl = this.gl;
    const [x0, y0] = [Math.floor(this.ox + SPAN / 2) - LAND / 2, Math.floor(this.oy + SPAN / 2) - LAND / 2];
    gl.bindTexture(gl.TEXTURE_2D, this.land);
    for (let n = all ? Math.ceil(LAND / ROWS) : 1; n > 0; n--) for (let j = 0; j < ROWS; j++, this.row = (this.row + 1) % LAND) {
      const v = this.row;
      const y = y0 + ((v - y0) & (LAND - 1));
      for (let u = 0; u < LAND; u++) {
        const x = x0 + ((u - x0) & (LAND - 1));
        const wet = tiles.loaded(x, y) && tiles.info(x, y).liquid === true && waterCurrent(tiles, CONTENT.rules.current, x + 0.5, y + 0.5, this.cur);
        this.rows.set(wet ? [this.cur.x, this.cur.y, 1, 0] : [0, 0, 0, 0], u * 4);
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, v, LAND, 1, gl.RGBA, gl.FLOAT, this.rows.subarray(0, LAND * 4));
    }
  }

  /** Moves the water on to `time` with this frame's bodies in it and what has fallen in; `out` is told where to read it. */
  step(time: number, realm: string, eye: { x: number; y: number }, tiles: ReadonlyTiles, waders: readonly Wader[], drops: [number, number, number, number][], out: WakeView): void {
    const gl = this.gl;
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    if (waders.length || drops.length) this.pushed = time;
    if (!this.ok || time - this.pushed > G.linger) {
      out.on = false;
      this.ox = NaN;
      drops.length = 0;
      this.before.clear();
      return;
    }
    const [ox, oy] = [Math.round((eye.x - SPAN / 2) / G.cell), Math.round((eye.y - SPAN / 2) / G.cell)];
    const [wx, wy] = [Math.round(this.ox / G.cell), Math.round(this.oy / G.cell)];
    const fresh = Number.isNaN(this.ox) || realm !== this.realm || Math.abs(ox - wx) > N / 2 || Math.abs(oy - wy) > N / 2;
    this.realm = realm;
    this.ox = ox * G.cell;
    this.oy = oy * G.cell;
    let [sx, sy] = fresh ? [N * 2, N * 2] : [ox - wx, oy - wy];
    this.readLand(tiles, fresh);
    this.due += dt * G.rate;
    const steps = Math.min(G.most, Math.floor(this.due));
    this.due = Math.min(1, this.due - steps);
    // (A step that only follows the eye, when none is due, keeps the field under it.)
    const runs = steps === 0 && (sx !== 0 || sy !== 0) ? 1 : steps;
    if (runs > 0) {
      const p = this.prog;
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(p);
      gl.bindVertexArray(this.vao);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.viewport(0, 0, N, N);
      gl.uniform1i(loc(gl, p, 'uWas'), 0);
      gl.uniform1i(loc(gl, p, 'uLand'), 1);
      gl.uniform2f(loc(gl, p, 'uOrg'), this.ox, this.oy);
      gl.uniform1f(loc(gl, p, 'uTime'), time % 1000);
      gl.uniform1f(loc(gl, p, 'uDt'), steps === 0 ? 0 : 1 / G.rate);
      const n = Math.min(G.bodies, waders.length);
      const tracks = waders.slice(0, n).map((w) => {
        const b = this.before.get(w.id);
        const way = (b?.way ?? 0) + (b ? Math.hypot(w.x - b.x, w.y - b.y) : 0);
        // Pressed deeper with every stroke, and a little by breathing and treading when it keeps still.
        const beat = 0.5 * Math.sin((way / (G.stride * Math.max(0.4, Math.min(2, w.r * 3)))) * Math.PI * 2) + 0.12 * Math.sin(time * 2.6 + w.id);
        const a = G.dent * w.deep * Math.min(3, 0.4 + w.r * 1.6) * (0.75 + beat);
        return { w, was: b && Math.hypot(w.x - b.x, w.y - b.y) < 3 ? b : { x: w.x, y: w.y, a: 0, way }, a, way };
      });
      for (let k = 0; k < runs; k++) {
        const [t0, t1] = [k / runs, (k + 1) / runs];
        tracks.forEach(({ w, was, a }, i) => {
          const at = (t: number): [number, number] => [was.x + (w.x - was.x) * t, was.y + (w.y - was.y) * t];
          this.body.set([...at(t0), ...at(t1)], i * 4);
          this.how.set([Math.max(0.16, w.r * 0.8), was.a + (a - was.a) * t0, was.a + (a - was.a) * t1, G.foam * w.deep * Math.min(1.6, Math.max(0, w.v - 0.35) * 0.75)], i * 4);
        });
        const falling = k === 0 && steps > 0 ? drops.splice(0, G.drops) : [];
        falling.forEach((d, i) => this.drop.set(d, i * 4));
        gl.uniform1i(loc(gl, p, 'uBodies'), steps === 0 ? 0 : n);
        gl.uniform1i(loc(gl, p, 'uDrops'), falling.length);
        gl.uniform4fv(loc(gl, p, 'uBody'), this.body);
        gl.uniform4fv(loc(gl, p, 'uHow'), this.how);
        gl.uniform4fv(loc(gl, p, 'uDrop'), this.drop);
        gl.uniform2i(loc(gl, p, 'uShift'), sx, sy);
        sx = sy = 0;
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex[1], 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.land);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.tex.reverse();
      }
      gl.bindVertexArray(null);
      if (steps > 0) {
        this.before.clear();
        for (const { w, a, way } of tracks) this.before.set(w.id, { x: w.x, y: w.y, a, way });
      }
    }
    out.tex = this.tex[0];
    out.x = this.ox;
    out.y = this.oy;
    out.on = true;
  }
}
