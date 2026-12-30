// Shader programs: each text is built once for the life of the page, side by side, the ones a first picture needs before the rest
/** KHR_parallel_shader_compile's COMPLETION_STATUS_KHR. */
const COMPLETION_STATUS = 0x91b1;

interface Built {
  prog: WebGLProgram;
  vs: string;
  fs: string;
  /** `queued`: not handed to the driver yet (it follows the needed ones); `asked`: the driver is at it. */
  state: 'queued' | 'asked' | 'ready' | 'broken';
}

/** One context's programs. */
interface Shelf {
  byText: Map<string, Built>;
  byProgram: Map<WebGLProgram, Built>;
  /** What the first picture cannot do without. */
  needed: Built[];
  queue: Built[];
  /** Set while `following` runs: programs asked for meanwhile are gathered here. */
  gather: WebGLProgram[] | null;
  /** The browser can tell whether a program is done without waiting for it. */
  tells: boolean;
}

const shelves = new WeakMap<WebGL2RenderingContext, Shelf>();
const ATTRIBS = new WeakMap<WebGLProgram, Map<string, number>>();

function shelfOf(gl: WebGL2RenderingContext): Shelf {
  let s = shelves.get(gl);
  if (!s) shelves.set(gl, (s = { byText: new Map(), byProgram: new Map(), needed: [], queue: [], gather: null, tells: gl.getExtension('KHR_parallel_shader_compile') !== null }));
  return s;
}

/** A program for these texts: the one already built if there is one, else asked of the driver without waiting for it. */
export function compile(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const shelf = shelfOf(gl);
  const key = `${vs}\0${fs}`;
  let b = shelf.byText.get(key);
  if (!b) {
    const prog = gl.createProgram();
    if (!prog) throw new Error('gl program');
    b = { prog, vs, fs, state: 'queued' };
    shelf.byText.set(key, b);
    shelf.byProgram.set(prog, b);
    // Inputs get their places here: asking a program where the driver put them waits until it is built.
    const places = new Map<string, number>();
    for (const m of vs.matchAll(/(layout\s*\(\s*location\s*=\s*(\d+)\s*\)\s*)?\bin\s+(?:float|u?int|[iu]?vec[234])\s+(\w+)\s*;/g)) places.set(m[3] ?? '', m[1] ? Number(m[2]) : places.size);
    ATTRIBS.set(prog, places);
    if (shelf.gather) shelf.queue.push(b);
    else {
      shelf.needed.push(b);
      ask(gl, b);
    }
  }
  shelf.gather?.push(b.prog);
  return b.prog;
}

/** Where a program's input `name` sits (-1: it has none), known before it is built. */
export function attrib(prog: WebGLProgram, name: string): number {
  return ATTRIBS.get(prog)?.get(name) ?? -1;
}

function ask(gl: WebGL2RenderingContext, b: Built): void {
  b.state = 'asked';
  for (const [type, src] of [[gl.VERTEX_SHADER, b.vs], [gl.FRAGMENT_SHADER, b.fs]] as const) {
    const s = gl.createShader(type);
    if (!s) throw new Error('gl shader');
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(b.prog, s);
  }
  for (const [name, at] of ATTRIBS.get(b.prog) ?? []) gl.bindAttribLocation(b.prog, at, name);
  gl.linkProgram(b.prog);
}

/** Looks whether an asked program is done, and checks it once it is (without `tells` this waits for it). */
function look(gl: WebGL2RenderingContext, shelf: Shelf, b: Built): void {
  if (b.state !== 'asked') return;
  if (shelf.tells && !gl.getProgramParameter(b.prog, COMPLETION_STATUS)) return;
  if (gl.getProgramParameter(b.prog, gl.LINK_STATUS)) {
    b.state = 'ready';
    return;
  }
  b.state = 'broken';
  const logs = (gl.getAttachedShaders(b.prog) ?? []).map((s) => gl.getShaderInfoLog(s) ?? '').filter((l) => l).join('\n');
  console.error('A shader would not build.', logs || (gl.getProgramInfoLog(b.prog) ?? 'link'));
}

/** True once a program may be drawn with. One that would not build stays false (said once in the console). */
export function programReady(gl: WebGL2RenderingContext, prog: WebGLProgram): boolean {
  const shelf = shelfOf(gl);
  const b = shelf.byProgram.get(prog);
  if (!b) return false;
  look(gl, shelf, b);
  return b.state === 'ready';
}

/** How far the programs a picture needs are (throws if one is broken). With all of them done and `rest`, the driver is given the rest. */
export function programsBuilt(gl: WebGL2RenderingContext, rest = true): { done: number; total: number } {
  const shelf = shelfOf(gl);
  let done = 0;
  for (const b of shelf.needed) {
    const was = b.state;
    look(gl, shelf, b);
    if (b.state === 'broken') throw new Error('a shader the picture needs would not build');
    if (b.state === 'ready') done++;
    // Where the browser cannot tell, each look waits for one program: one a frame, so the page stays alive.
    if (!shelf.tells && was === 'asked') break;
  }
  if (rest && done === shelf.needed.length) for (const b of shelf.queue.splice(0)) ask(gl, b);
  return { done, total: shelf.needed.length };
}

/** Makes a pass the first picture can do without: its programs are built after the needed ones. Also returns those programs. */
export function following<T>(gl: WebGL2RenderingContext, make: () => T): { pass: T; programs: readonly WebGLProgram[] } {
  const shelf = shelfOf(gl);
  const programs: WebGLProgram[] = [];
  shelf.gather = programs;
  try {
    return { pass: make(), programs };
  } finally {
    shelf.gather = null;
  }
}
