// The sheets: every wall, floor and other 3D cell's surface painted once, 16 m of it with its bumps, from the same recipes as the ground
import { SURFACES } from '../../content/surfaces';
import type { SurfaceDef } from '../../types';
import { compile, loc, makeTexture, makeTextureArray } from './glUtil';
import { GROUND_PAINT, leanPainter } from './gpuGroundPaint';
import { RECIPE, recipe } from './gpuGroundRecipe';
import { SHEET, SHEET_PAINT_SHADER } from './gpuGroundShader';
import { bindNoise } from './gpuNoise';
import { SHEET_IDS } from './gpuSheetCut';
import { GPU_SHEET, sheetLooks } from './gpuSheetShader';
import { SURFACE_SHADER } from './gpuSurfaces';

const N = SHEET.size;
/** Sheets painted a frame, until all are there. */
const A_FRAME = 16;

const PAINT = `#version 300 es
precision highp float; precision highp int;
${SURFACE_SHADER}
${SHEET_PAINT_SHADER}
uniform int uLayer; layout(location = 0) out vec4 oCol; layout(location = 1) out vec4 oRise;
void main(){
  ground(uLayer, ivec2(gl_FragCoord.xy)); oCol = vec4(gCol, gLeaf);
  oRise = vec4(1.0 - clamp((rcp(uLayer, ${RECIPE.topAt}).x - gRise) / ${GPU_SHEET.span.toFixed(4)}, 0.0, 1.0), gJoint ? 0.0 : 1.0, 0.0, 1.0);
}`;

export class GpuSheets {
  private readonly prog: WebGLProgram;
  private readonly lean: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly colour: WebGLTexture;
  private readonly relief: WebGLTexture;
  private readonly rise: WebGLTexture;
  private readonly recipe: WebGLTexture;
  private readonly looks: WebGLBuffer;
  private readonly fbo: WebGLFramebuffer;
  private readonly leanFbo: WebGLFramebuffer;
  private done = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    const n = SHEET_IDS.length;
    this.prog = compile(gl, GROUND_PAINT.vs, PAINT);
    this.lean = compile(gl, GROUND_PAINT.vs, leanPainter(N, GPU_SHEET.span));
    this.vao = gl.createVertexArray() as WebGLVertexArrayObject;
    this.colour = makeTextureArray(gl, gl.RGBA8, N, N, n, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, GPU_SHEET.lods);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
    this.relief = makeTextureArray(gl, gl.RGBA8, N, N, n, gl.RGBA, gl.UNSIGNED_BYTE);
    this.rise = makeTexture(gl, gl.RG8, N, N, gl.RG, gl.UNSIGNED_BYTE);
    this.recipe = makeTexture(gl, gl.RGBA32F, n, RECIPE.rows, gl.RGBA, gl.FLOAT);
    const px = new Float32Array(n * RECIPE.rows * 4);
    SHEET_IDS.forEach((id, i) => recipe(SURFACES[id] as SurfaceDef, 0, false, 1).forEach((v, row) => px.set(v, (row * n + i) * 4)));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, RECIPE.rows, gl.RGBA, gl.FLOAT, px);
    this.looks = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.looks);
    gl.bufferData(gl.UNIFORM_BUFFER, sheetLooks(), gl.STATIC_DRAW);
    this.fbo = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.rise, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    this.leanFbo = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  get settled(): boolean {
    return this.done === SHEET_IDS.length;
  }

  /** Paints the next few; nothing once all are there. */
  step(): void {
    if (this.settled) return;
    const gl = this.gl;
    const end = Math.min(SHEET_IDS.length, this.done + A_FRAME);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, N, N);
    gl.activeTexture(gl.TEXTURE0);
    for (; this.done < end; this.done++) {
      const pass = (fbo: WebGLFramebuffer, to: WebGLTexture, p: WebGLProgram, from: WebGLTexture, name: string): void => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, to, 0, this.done);
        gl.useProgram(p);
        gl.bindTexture(gl.TEXTURE_2D, from);
        gl.uniform1i(loc(gl, p, name), 0);
        gl.uniform1i(loc(gl, p, 'uLayer'), this.done);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      pass(this.fbo, this.colour, this.prog, this.recipe, 'uRecipe');
      pass(this.leanFbo, this.relief, this.lean, this.rise, 'uRise');
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    if (!this.settled) return; // the game waits for them all: their smaller sizes are made once
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.colour);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  /** For a program with SHEET_SHADER, on three units from `unit`; `sun`: which way the sun or moon stands. */
  bind(p: WebGLProgram, unit: number, sun: readonly [number, number, number]): void {
    const gl = this.gl;
    ([['uSheet', this.colour], ['uSheetUp', this.relief]] as const).forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + unit + i);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
      gl.uniform1i(loc(gl, p, name), unit + i);
    });
    bindNoise(gl, p, unit + 2);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.looks); // the only block of numbers there is: every program's sits at 0
    const s = Math.hypot(...sun) || 1;
    gl.uniform3f(loc(gl, p, 'uSunDir'), sun[0] / s, sun[1] / s, sun[2] / s);
    gl.activeTexture(gl.TEXTURE0);
  }
}
