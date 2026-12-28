// The magic circle at a caster's feet (vfx/runeCircles.ts), laid over whatever ground, floor or stair the depth picture shows there
import { CONTENT } from '../../content';
import { runeCuts } from '../../content/runeArt';
import { RUNE_SHOW } from '../../content/runeShow';
import { HUES, legible, type Rgb } from '../vfx/runeColour';
import type { GroundCircle } from '../vfx/runeCircles';
import { compile, loc, makeTexture, type CamBasis } from './glUtil';

const F = RUNE_SHOW.feet;
/** Cells across a letter, and the most letters written round one circle. */
const CELL = 10;
const SLOTS = 14;

const VS = `#version 300 es
void main(){ gl_Position = vec4(vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uDepth, uRunes; uniform vec2 uSize; uniform vec3 uFwd, uRight, uUp, uAt; uniform vec2 uTan; uniform float uNear, uFar;
uniform float uR, uGrown, uFade, uSpin, uSince; uniform int uLinks; uniform int uRune[${SLOTS}]; uniform vec3 uInk[${SLOTS}], uHue[${HUES}]; uniform int uHues;
out vec4 o;
const float TAU = 6.2831853;
float ring(float r, float at, float w){ return 1.0 - smoothstep(w, w * 1.8, abs(r - at)); }
void main(){
  ivec2 px = ivec2(gl_FragCoord.xy);
  float dep = texelFetch(uDepth, px, 0).r;
  if (dep >= 0.99999) discard;
  vec2 nd = gl_FragCoord.xy / uSize * 2.0 - 1.0;
  float zv = 2.0 * uNear * uFar / (uFar + uNear - (dep * 2.0 - 1.0) * (uFar - uNear));
  vec3 p = (uFwd + uRight * nd.x * uTan.x + uUp * nd.y * uTan.y) * zv - uAt;
  float reach = uR * 1.7;
  if (abs(p.z) > ${F.tall.toFixed(2)} || dot(p.xy, p.xy) > reach * reach) discard;
  vec2 q = (floor(p.xy / ${F.cell}) + 0.5) * ${F.cell};
  float r = length(q) / uR;
  float a = atan(q.y, q.x);
  // The rings are drawn round as the circle opens.
  // It runs through the elements' colours and back to the first, turning.
  float part = fract((a + uSpin * 0.5) / TAU) * float(uHues);
  int from = int(part) % uHues;
  vec3 hue = mix(uHue[from], uHue[(from + 1) % uHues], smoothstep(0.25, 0.75, fract(part)));
  float word = 0.0; vec3 ink = hue;
  float drawn = step(fract(a / TAU + 0.5), uGrown);
  float w = 0.02 / uR;
  float k = ring(r, 1.0, w * 1.6) + ring(r, 0.76, w) + ring(r, 0.3, w) * 0.8;
  float beat = exp(-uSince * 5.0);
  int n = uLinks > 0 ? uLinks : ${SLOTS};
  float turn = fract((a + uSpin) / TAU) * ${SLOTS}.0;
  int slot = int(turn);
  float along = (fract(turn) - 0.5) * TAU / ${SLOTS}.0 * 0.88 * uR;
  vec2 cell = vec2(along / 0.32 + 0.5, 0.5 - (r - 0.88) * uR / 0.36);
  if (cell.x > 0.0 && cell.x < 1.0 && cell.y > 0.0 && cell.y < 1.0){
    int id = uRune[slot % n];
    if (id >= 0) word = texelFetch(uRunes, ivec2(id * ${CELL} + int(cell.x * ${CELL}.0), int(cell.y * ${CELL}.0)), 0).r * (uLinks > 0 ? 1.3 : 0.45);
    if (word > 0.0){ k = max(k, word); ink = uInk[slot]; }
  }
  // A star inside, one point more with each rune linked.
  int points = min(9, 3 + uLinks);
  int jump = points < 5 ? 1 : (points < 7 ? 2 : 3);
  float half_ = 3.14159265 * float(jump) / float(points);
  for (int i = 0; i < points; i++){
    float b = float(i) * TAU / float(points) - uSpin * 0.7;
    vec2 nrm = vec2(cos(b), sin(b));
    float off = abs(dot(q, nrm) / uR - 0.76 * cos(half_));
    float side = abs(dot(q, vec2(-nrm.y, nrm.x))) / uR;
    if (side < 0.76 * sin(half_)) k = max(k, (1.0 - smoothstep(w, w * 1.8, off)) * 0.75);
  }
  k *= drawn;
  // A wave runs out over the ground as a rune joins.
  float wave = 0.3 + uSince * 3.2;
  k += ring(r, wave, 0.05) * max(0.0, 1.0 - uSince * 2.2);
  float soft = max(0.0, 1.0 - r) * (0.1 + 0.25 * beat) * uGrown;
  float flat_ = 1.0 - smoothstep(${(F.tall * 0.5).toFixed(2)}, ${F.tall.toFixed(2)}, abs(p.z));
  float lit = min(1.4, k * (0.75 + 0.6 * beat));
  vec3 c = ink * lit * ${F.glow.toFixed(2)} + hue * soft;
  float amt = uFade * flat_;
  if (lit + soft < 0.01) discard;
  o = vec4(c * amt, min(0.7, lit * 0.6) * amt);
}`;

const put = (to: Float32Array, i: number, c: Rgb): void => to.set([c.r / 255, c.g / 255, c.b / 255], i * 3);

export class GpuRuneCircle {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly letters: WebGLTexture;
  private readonly index = new Map<string, number>();
  private readonly slots = new Int32Array(SLOTS);
  private readonly inks = new Float32Array(SLOTS * 3);
  private readonly hues = new Float32Array(HUES * 3);

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    const ids = CONTENT.runeOrder;
    const w = ids.length * CELL;
    const px = new Uint8Array(w * CELL);
    ids.forEach((id, n) => {
      this.index.set(id, n);
      for (const [x0, y0, x1, y1] of runeCuts(CONTENT.runes[id]?.glyph ?? '')) {
        const at = (u: number, v: number): [number, number] => [1.5 + u * (CELL - 3), 0.5 + (1 - v) * (CELL - 1)];
        const [ax, ay] = at(x0, y0);
        const [bx, by] = at(x1, y1);
        for (let s = 0; s <= 24; s++) px[Math.min(CELL - 1, Math.floor(ay + ((by - ay) * s) / 24)) * w + n * CELL + Math.min(CELL - 1, Math.floor(ax + ((bx - ax) * s) / 24))] = 255;
      }
    });
    this.letters = makeTexture(gl, gl.R8, w, CELL, gl.RED, gl.UNSIGNED_BYTE);
    gl.bindTexture(gl.TEXTURE_2D, this.letters);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, CELL, gl.RED, gl.UNSIGNED_BYTE, px);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  /** Draws into the colour-only target bound now (it reads `depth`). */
  draw(list: readonly GroundCircle[], cam: CamBasis, eye: { x: number; y: number; z: number }, depth: WebGLTexture, w: number, h: number, near: number, far: number): void {
    const gl = this.gl;
    const p = this.prog;
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.letters);
    gl.uniform1i(loc(gl, p, 'uDepth'), 0);
    gl.uniform1i(loc(gl, p, 'uRunes'), 1);
    gl.uniform2f(loc(gl, p, 'uSize'), w, h);
    gl.uniform3fv(loc(gl, p, 'uFwd'), cam.fwd);
    gl.uniform3fv(loc(gl, p, 'uRight'), cam.right);
    gl.uniform3fv(loc(gl, p, 'uUp'), cam.up);
    gl.uniform2f(loc(gl, p, 'uTan'), cam.tanY * cam.aspect, cam.tanY);
    gl.uniform1f(loc(gl, p, 'uNear'), near);
    gl.uniform1f(loc(gl, p, 'uFar'), far);
    for (const c of list) {
      const grow = 1 - (1 - c.grown) ** 3;
      gl.uniform3f(loc(gl, p, 'uAt'), c.x - eye.x, c.y - eye.y, c.z - eye.z);
      gl.uniform1f(loc(gl, p, 'uR'), F.radius * (0.55 + 0.45 * grow) * (0.1 + 0.9 * c.fold * c.fold));
      gl.uniform1f(loc(gl, p, 'uGrown'), grow);
      gl.uniform1f(loc(gl, p, 'uFade'), Math.min(1, c.grown * 3) * Math.min(1, c.fold * 3));
      gl.uniform1f(loc(gl, p, 'uSpin'), c.spin % (Math.PI * 200));
      gl.uniform1f(loc(gl, p, 'uSince'), c.since);
      const n = Math.min(SLOTS, c.links.length);
      gl.uniform1i(loc(gl, p, 'uLinks'), n);
      for (let i = 0; i < SLOTS; i++) this.slots[i] = n ? (this.index.get(c.links[i % n] ?? '') ?? -1) : (i * 5) % Math.max(1, this.index.size);
      gl.uniform1iv(loc(gl, p, 'uRune[0]'), this.slots);
      // Each letter in its own rune's colour; one with none of its own takes the blend.
      for (let i = 0; i < SLOTS; i++) put(this.inks, i, legible(n ? (CONTENT.runes[c.links[i % n] ?? '']?.essence?.color ?? c.core) : c.core));
      c.hues.forEach((h, i) => i < HUES && put(this.hues, i, h));
      gl.uniform3fv(loc(gl, p, 'uInk[0]'), this.inks);
      gl.uniform3fv(loc(gl, p, 'uHue[0]'), this.hues);
      gl.uniform1i(loc(gl, p, 'uHues'), Math.max(1, Math.min(HUES, c.hues.length)));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);
  }
}
