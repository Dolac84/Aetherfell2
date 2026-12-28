// Bloom: the brightest parts of the finished scene (sun, lit cloud tops, fire, spells) gathered at quarter size and blurred, for the finishing pass to add back as a glow.
/**
 * Cheap at any size: the scene is already low-res, so the glow is worked out on a quarter of that (one 4x4 gather with
 * a soft knee, then a 9-tap blur each way). The finishing pass (`gpuPost.ts`) reads it filtered, so the glow is smooth
 * under the chunky pixels.
 */
import { compile, loc, makeTexture } from './glUtil';
import type { EyesOut } from './gpuEyes';

/** How bright a pixel must be (luminance 0..1) before it starts to glow, and where it glows fully. */
const KNEE = [0.9, 1.0] as const;

const VS = `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const BRIGHT_FS = `#version 300 es
precision highp float;
uniform highp sampler2D uScene, uEyes; uniform ivec2 uMax; uniform float uCap, uEyesK;
out vec4 o;
void main(){
  float eye = uEyesK > 0.0 ? mix(1.0, texelFetch(uEyes, ivec2(0), 0).b, uEyesK) : 1.0;
  ivec2 b = ivec2(gl_FragCoord.xy) * 4; vec3 s = vec3(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++){
    vec3 c = min(texelFetch(uScene, min(b + ivec2(x, y), uMax), 0).rgb * eye, vec3(uCap));
    float k = smoothstep(${KNEE[0].toFixed(3)}, ${KNEE[1].toFixed(3)}, dot(c, vec3(0.3, 0.59, 0.11)));
    s += c * k * k;
  }
  o = vec4(s / 16.0, 1.0);
}`;
const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform ivec2 uDir, uMax;
out vec4 o;
const float W[5] = float[5](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec3 s = texelFetch(uSrc, p, 0).rgb * W[0];
  for (int i = 1; i < 5; i++){
    s += texelFetch(uSrc, clamp(p + uDir * i, ivec2(0), uMax), 0).rgb * W[i];
    s += texelFetch(uSrc, clamp(p - uDir * i, ivec2(0), uMax), 0).rgb * W[i];
  }
  o = vec4(s, 1.0);
}`;

export class GpuBloom {
  private readonly bright: WebGLProgram;
  private readonly blur: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly fbo: WebGLFramebuffer[];
  private tex: WebGLTexture[] = [];
  private w = 0;
  private h = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.bright = compile(gl, VS, BRIGHT_FS);
    this.blur = compile(gl, VS, BLUR_FS);
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.fbo = [gl.createFramebuffer() as WebGLFramebuffer, gl.createFramebuffer() as WebGLFramebuffer];
  }

  private resize(w: number, h: number): void {
    const gl = this.gl;
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    for (const t of this.tex) gl.deleteTexture(t);
    this.tex = this.fbo.map((f) => {
      const t = makeTexture(gl, gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return t;
    });
  }

  /** The glow of `scene` (w x h), at quarter size, read with filtering. `eyes`: how bright it looks to them (gpuEyes.ts). */
  /** `cap`: the brightest a scene pixel counts (the scene holds light past white when a tonemapper will fold it back). */
  run(scene: WebGLTexture, w: number, h: number, cap: number, eyes: EyesOut | null = null): WebGLTexture {
    const gl = this.gl;
    const bw = Math.max(1, Math.ceil(w / 4));
    const bh = Math.max(1, Math.ceil(h / 4));
    this.resize(bw, bh);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, bw, bh);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(this.bright);
    gl.uniform1f(loc(gl, this.bright, 'uCap'), cap);
    gl.uniform1f(loc(gl, this.bright, 'uEyesK'), eyes?.k ?? 0);
    gl.uniform1i(loc(gl, this.bright, 'uEyes'), 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, eyes?.state ?? scene);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[0] ?? null);
    gl.bindTexture(gl.TEXTURE_2D, scene);
    gl.uniform1i(loc(gl, this.bright, 'uScene'), 0);
    gl.uniform2i(loc(gl, this.bright, 'uMax'), w - 1, h - 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(this.blur);
    gl.uniform1i(loc(gl, this.blur, 'uSrc'), 0);
    gl.uniform2i(loc(gl, this.blur, 'uMax'), bw - 1, bh - 1);
    for (const [from, to, dx, dy] of [[0, 1, 1, 0], [1, 0, 0, 1]] as const) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[to] ?? null);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[from] ?? null);
      gl.uniform2i(loc(gl, this.blur, 'uDir'), dx, dy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.enable(gl.DEPTH_TEST);
    return this.tex[0] as WebGLTexture;
  }
}
