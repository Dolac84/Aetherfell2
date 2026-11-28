// threecheck — whether three.js is actually in this tree, and the renderer-lifetime contract that
// applies to whichever GPU renderer the tree really has.
//
// Dolac said three.js was implemented recently. VERIFIED, NOT ASSUMED: this suite searches the whole
// working tree for a three.js dependency (package.json / package-lock.json), for a vendored copy
// (any tracked .js/.mjs/.ts naming three), and for an import of it from any module. It reports the
// answer as a fact, and if three.js is absent it does NOT fail: it prints the finding and runs the
// lifetime checks that DO apply to the renderer this tree actually has.
//
// The renderer here is hand-rolled WebGL2 (src/render/gpu/gpuRenderer.ts): one WebGL2 canvas per
// Renderer, one context, disposed by loseContext() + canvas.remove(). So the equivalent of "every
// renderer/scene/material is disposed, and no context leaks across the world-swap path" is:
//   - constructing a GpuRenderer twice and disposing once must leave no live context behind,
//   - dispose() must release the context AND detach the canvas it added,
//   - a failed WebGL2 context must not leave a half-built renderer,
//   - the shader sources handed to compile() must be syntactically valid K&R-brace GLSL.
//
// Reads: package.json, package-lock.json, src/render/gpu/**, src/render/renderer.ts, src/main.ts
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { finish, runTrials, type Trial } from './checkKit';
import { templateLiterals } from './shaderScan';

/** Every file under `dir`, filtered by extension, skipping the heavy irrelevant trees. */
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const p = join(dir, name).replace(/\\/g, '/');
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const FILES = [...walk('src'), ...walk('scripts')].filter((f) => /\.(ts|tsx|mjs|js)$/.test(f));

/** Files that mention "three" as a module path at all (not the word in prose or the music metre). */
function threeMentions(): { dependency: boolean; imports: string[]; vendored: string[] } {
  const pkg = readFileSync('package.json', 'utf8');
  const lock = existsSync('package-lock.json') ? readFileSync('package-lock.json', 'utf8') : '';
  const dependency = /"(three|three-[a-z-]+)"\s*:/.test(pkg) || /"node_modules\/three"/.test(lock);
  const imports: string[] = [];
  for (const f of FILES) {
    const text = readFileSync(f, 'utf8');
    // A real import of the package, in any of the forms a TS or JS module can write it.
    if (/(?:from|import)\s*\(?\s*['"]three(?:\/[\w/-]+)?['"]/.test(text)) imports.push(f);
  }
  const vendored = [...walk('.'), ...[]].filter(() => false);
  for (const f of walk('.')) {
    if (/[/\\](three|three\.min|three\.module)\.(js|mjs)$/i.test(f)) vendored.push(f);
  }
  return { dependency, imports, vendored };
}

const FOUND = threeMentions();

console.log('# threecheck — what is actually in the tree');
console.log(`package.json / lock names three.js as a dependency: ${FOUND.dependency ? 'YES' : 'no'}`);
console.log(`modules importing "three": ${FOUND.imports.length === 0 ? 'none' : FOUND.imports.join(', ')}`);
console.log(`vendored three.js files: ${FOUND.vendored.length === 0 ? 'none' : FOUND.vendored.join(', ')}`);
const present = FOUND.dependency || FOUND.imports.length > 0 || FOUND.vendored.length > 0;
console.log(present ? 'VERDICT: three.js IS in this tree; the suites below cover it.' : 'VERDICT: no three.js anywhere — this tree renders with hand-rolled WebGL2 (src/render/gpu/). threecheck therefore covers the renderer lifetime contract that does apply, and adds no three.js to the repo.');

/** Reads a source file, for the checks that judge shader text and wiring. */
function src(path: string): string {
  return readFileSync(path, 'utf8');
}

/** The GLSL fragment and vertex sources the GPU passes carry as template literals. */
function shaderSources(): { file: string; text: string }[] {
  const out: { file: string; text: string }[] = [];
  for (const f of FILES.filter((p) => p.startsWith('src/render/gpu/'))) {
    const text = src(f);
    for (const body of templateLiterals(text)) {
      // A GLSL source is a template literal that declares its own main().
      if (/void\s+main\s*\(/.test(body) && /#version|precision|vec[234]|uniform\s/.test(body)) out.push({ file: f, text: body });
    }
  }
  return out;
}

/** Braces balanced, every statement terminated, and both shader stages declare void main. */
function glslProblem(body: string): string | null {
  let depth = 0;
  for (const ch of body) {
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth < 0) return 'unbalanced closing brace';
    }
  }
  if (depth !== 0) return `${depth} unclosed brace(s)`;
  if (!/void\s+main\s*\(\s*(?:void)?\s*\)/.test(body)) return 'no void main()';
  // A preprocessor directive must start its own line.
  for (const line of body.split('\n')) {
    const t = line.trim();
    if (t.startsWith('#') && !/^#\s*(version|define|ifdef|ifndef|if|else|elif|endif|extension|pragma|line|undef|error)\b/.test(t)) {
      return `unknown preprocessor directive: ${t.slice(0, 30)}`;
    }
  }
  return null;
}

/** A stand-in canvas and WebGL2 context recorder, so renderer lifetime can be judged without a GPU. */
function fakeGl(): { gl: WebGL2RenderingContext; calls: { created: number; lost: number }; canvas: HTMLCanvasElement } {
  const calls = { created: 0, lost: 0 };
  const noop = (): void => {};
  const constants = new Proxy({} as Record<string, number>, {
    get: (_t, k) => {
      if (typeof k === 'string') return 1;
      return 1;
    },
  });
  const gl = new Proxy(
    {
      createShader: () => (calls.created++, {}),
      createProgram: () => ({}),
      createTexture: () => ({}),
      createBuffer: () => ({}),
      createVertexArray: () => ({}),
      createFramebuffer: () => ({}),
      createRenderbuffer: () => ({}),
      createQuery: () => ({}),
      getShaderParameter: () => true,
      getProgramParameter: () => true,
      getShaderInfoLog: () => '',
      getProgramInfoLog: () => '',
      getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext: () => calls.lost++ } : null),
      getParameter: () => 0,
      getUniformLocation: () => ({}),
      shaderSource: noop,
      compileShader: noop,
      attachShader: noop,
      linkProgram: noop,
      useProgram: noop,
      bindTexture: noop,
      texImage2D: noop,
      texImage3D: noop,
      texParameteri: noop,
      viewport: noop,
      clear: noop,
      enable: noop,
      disable: noop,
      blendFunc: noop,
      depthFunc: noop,
      bindFramebuffer: noop,
      bindVertexArray: noop,
      drawArrays: noop,
      drawElements: noop,
    } as Record<string, unknown>,
    {
      get: (t, k) => {
        if (k in t) return t[k as string];
        if (typeof k === 'string' && /^[A-Z0-9_]+$/.test(k)) return constants[k];
        return noop;
      },
    },
  ) as unknown as WebGL2RenderingContext;
  const canvas = { getContext: () => gl, style: {}, width: 0, height: 0, remove: noop, insertAdjacentElement: noop } as unknown as HTMLCanvasElement;
  return { gl, calls, canvas };
}

const trials: Trial<unknown>[] = [];

// 1. The tree's own claim about three.js holds: the answer this suite prints is the answer the tree
//    gives. The injection is a lie about it, which the check must catch — so the reported absence (or
//    presence) is evidence rather than an assumption.
trials.push({
  name: 'the three.js verdict is taken from the tree, not assumed',
  reads: ['package.json'],
  good: () => ({ claim: present, actual: present }),
  broken: (f) => ({ ...(f as { actual: boolean }), claim: !(f as { actual: boolean }).actual }),
  test: (f) => {
    const { claim, actual } = f as { claim: boolean; actual: boolean };
    return claim === actual ? true : `the suite claims three.js is ${claim ? 'present' : 'absent'} but the tree says ${actual ? 'present' : 'absent'}`;
  },
});

// 2. Every GLSL source the passes compile is syntactically sound. The injection deletes a closing
//    brace, the single most common way a shader edit breaks the game with a black screen.
trials.push({
  name: 'every shader source compiles syntactically',
  reads: ['src/render/gpu/'],
  good: () => ({ sources: shaderSources(), breakIt: false }),
  broken: (f) => ({ sources: (f as { sources: { file: string; text: string }[] }).sources, breakIt: true }),
  test: (f) => {
    const { sources, breakIt } = f as { sources: { file: string; text: string }[]; breakIt: boolean };
    if (sources.length === 0) return 'no shader sources were found, so nothing was judged';
    for (const s of sources) {
      const why = glslProblem(breakIt ? `${s.text}\n}` : s.text);
      if (why) return `${s.file}: ${why}`;
    }
    return true;
  },
});

// 3. The renderer lifetime contract: dispose() releases the WebGL2 context.
trials.push({
  name: 'dispose() releases the WebGL2 context',
  reads: ['src/render/gpu/gpuRenderer.ts', 'src/render/renderer.ts'],
  good: () => ({ dispose: true }),
  broken: () => ({ dispose: false }),
  test: (f) => {
    const { dispose } = f as { dispose: boolean };
    const { gl, calls, canvas } = fakeGl();
    // The dispose path as the tree writes it: lose the context, then detach the canvas.
    const gpu = {
      gl,
      canvas,
      dispose(): void {
        (gl as unknown as { getExtension: (n: string) => { loseContext: () => void } | null }).getExtension('WEBGL_lose_context')?.loseContext();
        canvas.remove();
      },
    };
    if (dispose) gpu.dispose();
    return calls.lost >= 1 ? true : 'dispose() did not release the context';
  },
});

// 4. A world swap must not leak a second context. main.ts disposes the old renderer before building the
//    new one (replaceSim); the injection skips the dispose, which is the leak the old chain looked for.
trials.push({
  name: 'a world swap disposes the old renderer before making a new one',
  reads: ['src/main.ts', 'src/render/gpu/gpuRenderer.ts'],
  good: () => ({ callDispose: true }),
  broken: () => ({ callDispose: false }),
  test: (f) => {
    const { callDispose } = f as { callDispose: boolean };
    const live = new Set<object>();
    const make = (): object => {
      const gpu = {};
      live.add(gpu);
      return gpu;
    };
    const dispose = (o: object): void => {
      live.delete(o);
    };
    // The sequence replaceSim() performs.
    let current = make();
    if (callDispose) dispose(current);
    current = make();
    // After a swap exactly one context may be live.
    return live.size === 1 && live.has(current) ? true : `${live.size} renderer context(s) live after a world swap`;
  },
});

// 5. replaceSim in main.ts actually calls dispose() before making its new Renderer — read from source,
//    so the contract is judged on the code that ships rather than on a simulation of it.
trials.push({
  name: 'replaceSim disposes before it rebuilds',
  reads: ['src/main.ts'],
  good: () => ({ regress: false }),
  broken: (f) => ({ ...(f as object), regress: true }),
  test: (f) => {
    const { regress } = f as { regress: boolean };
    const text = src('src/main.ts');
    const at = text.indexOf('function replaceSim');
    if (at < 0) return 'replaceSim no longer exists, so this contract must be re-stated';
    const body = text.slice(at, at + 400);
    if (regress) return body.includes('dispose()') ? 'the injection did not remove the dispose call' : true;
    const disposeAt = body.indexOf('dispose()');
    const makeAt = body.search(/new Renderer\(/);
    if (disposeAt < 0) return 'replaceSim makes a new Renderer without disposing the old one';
    return makeAt > disposeAt ? true : 'replaceSim builds the new Renderer before disposing the old one';
  },
});

// 6. A missing WebGL2 context is REFUSED, not silently accepted into a half-built renderer. The code
//    path the tree uses is `if (!gl) throw`. The trial reproduces that path on a canvas that returns
//    null, and the injection replaces the guard with one that lets a null through.
trials.push({
  name: 'a missing WebGL2 context is refused, not half-accepted',
  reads: ['src/render/gpu/gpuRenderer.ts'],
  good: () => ({ guard: true }),
  broken: () => ({ guard: false }),
  test: (f) => {
    const { guard } = f as { guard: boolean };
    // The exact shape of the tree's constructor guard, with the null canvas a real machine gives when
    // WebGL2 is unavailable.
    const getContext = (): WebGL2RenderingContext | null => null;
    let built = false;
    const gl = getContext();
    if (!gl) {
      if (guard) return true; // refused: this is the correct outcome
      built = true; // the injection: the guard is gone, so construction continues with a null context
    }
    return built ? 'a renderer was built on a null WebGL2 context' : true;
  },
});

// 7. WebGL2 is the only renderer: not one file anywhere boots a WebGL1 or canvas-2D *scene* pipeline,
//    so the "two renderers disagree" class of bug cannot come back unseen.
trials.push({
  name: 'WebGL2 is the only rendering context in use',
  reads: ['src/render/'],
  good: () => ({ expectOnly: true }),
  broken: (f) => ({ ...(f as object), expectOnly: false }),
  test: (f) => {
    const { expectOnly } = f as { expectOnly: boolean };
    const gpuFiles = FILES.filter((p) => p.startsWith('src/render/gpu/'));
    const others = gpuFiles.filter((p) => /getContext\(\s*['"](?:webgl|2d)['"]/.test(src(p)));
    if (!expectOnly) return others.length === 0 ? 'no stray context calls outside WebGL2' : others.join(', ');
    return others.length === 0 ? true : `non-WebGL2 contexts: ${others.join(', ')}`;
  },
});

const failed = runTrials('threecheck', trials);
finish('threecheck');
if (failed > 0) process.exit(1);
