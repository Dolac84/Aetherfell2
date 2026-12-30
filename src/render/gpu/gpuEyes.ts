// Eyes that adjust (content/eyes.ts): how bright the view is and what your eyes are used to, kept on the card as one pixel, for the bloom and the finishing pass to read.
/**
 * Nothing is read back: one fragment a frame reads a few hundred spots of the scene (the middle of the view counts most)
 * and moves last frame's state on. State: r = the view's brightness, g = what the eyes are used to (both in stops), b =
 * what to multiply the scene's (gamma) colours by, a = 1 once it has seen anything.
 */
import { CONTENT } from '../../content';
import { compile, loc, makeTexture } from './glUtil';

const E = CONTENT.eyes;
const n = (x: number): string => x.toFixed(4);
/** Spots looked at, across and down. */
const SPOTS = [20, 14] as const;
/** A gap longer than this (s) means the eyes were not in use (setting off, page hidden): start used to what is there. */
const AWAY = 5;

/** How the eyes move, one number at a time (scripts/eyesSmoke.ts runs these very lines). */
export const EYES_SHADER = `
float eyesView(float view, float seen, float dt){ return view + (seen - view) * (1.0 - exp(-dt / ${n(E.view)})); }
float eyesUsed(float used, float view, float dt){ return used + (view - used) * (1.0 - exp(-dt / (view > used ? ${n(E.bright)} : ${n(E.dark)}))); }
float eyesStops(float used, float view){
  float gap = view - used;
  return ${n(E.opened.gain)} * clamp((used - (${n(E.opened.from)})) / (${n(E.opened.to - E.opened.from)}), 0.0, 1.0)
    + min(${n(E.dazzle.most)}, ${n(E.dazzle.share)} * max(0.0, gap - ${n(E.ease)}))
    - min(${n(E.gloom.most)}, ${n(E.gloom.share)} * max(0.0, -gap - ${n(E.ease)}));
}`;

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform highp sampler2D uScene, uWas; uniform vec2 uSize; uniform float uDt, uShut;
out vec4 o;
${EYES_SHADER}
void main(){
  float sum = 0.0, all = 0.0;
  for (int y = 0; y < ${SPOTS[1]}; y++) for (int x = 0; x < ${SPOTS[0]}; x++){
    vec2 t = (vec2(float(x), float(y)) + 0.5) / vec2(${n(SPOTS[0])}, ${n(SPOTS[1])}); vec2 q = t * 2.0 - 1.0;
    float w = exp(-1.6 * dot(q, q)); float l = dot(texelFetch(uScene, ivec2(t * uSize), 0).rgb, vec3(0.3, 0.59, 0.11));
    // The scene's colours are gamma: 2.2 stops of light to each stop of them. A broken (NaN) pixel counts as black.
    sum += w * (l > 0.0 ? clamp(2.2 * log2(l), ${n(E.spot[0])}, ${n(E.spot[1])}) : ${n(E.spot[0])}); all += w;
  }
  float seen = mix(sum / all, ${n(E.spot[0])}, uShut);
  vec4 s = texelFetch(uWas, ivec2(0), 0);
  if (uDt < 0.0 || s.a < 0.5) s = vec4(seen, seen, 1.0, 1.0);
  else { s.r = eyesView(s.r, seen, uDt); s.g = eyesUsed(s.g, s.r, uDt); }
  o = vec4(s.rg, exp2(eyesStops(s.g, s.r) / 2.2), 1.0);
}`;

/** The state's texel, and how much of it counts (0..1, growing in). */
export interface EyesOut {
  state: WebGLTexture;
  k: number;
}

export class GpuEyes {
  private readonly prog: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly tex: WebGLTexture[];
  private readonly fbo: WebGLFramebuffer[];
  private at = 0;
  private last = -Infinity;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.prog = compile(gl, VS, FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    // Whole floats: at a half's precision the slow way into the dark would stop part way.
    this.tex = [0, 1].map(() => makeTexture(gl, gl.RGBA32F, 1, 1, gl.RGBA, gl.FLOAT));
    this.fbo = this.tex.map((t) => {
      const f = gl.createFramebuffer() as WebGLFramebuffer;
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return f;
    });
  }

  /** Look at `scene` (w x h) at `time` (s). `hold`: lightning, over before eyes can follow, moves nothing. `shut`: asleep. The state's texel comes back; the caller sets its own target again. */
  look(scene: WebGLTexture, w: number, h: number, time: number, hold: boolean, shut: boolean): WebGLTexture {
    const gl = this.gl;
    const dt = time - this.last;
    this.last = time;
    const was = this.tex[this.at] as WebGLTexture;
    this.at = 1 - this.at;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, 1, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[this.at] ?? null);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, was);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, scene);
    gl.uniform1i(loc(gl, this.prog, 'uScene'), 0);
    gl.uniform1i(loc(gl, this.prog, 'uWas'), 1);
    gl.uniform2f(loc(gl, this.prog, 'uSize'), w, h);
    gl.uniform1f(loc(gl, this.prog, 'uDt'), Math.abs(dt) > AWAY ? -1 : hold ? 0 : Math.min(Math.max(dt, 0), 0.1));
    gl.uniform1f(loc(gl, this.prog, 'uShut'), shut ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.tex[this.at] as WebGLTexture;
  }
}
