// Checks how shaders are asked for (render/gpu/gpuPrograms.ts, on a pretend graphics card): once each, needed ones first, never waited for
import { GpuLight } from '../src/render/gpu/gpuLight';
import { LIGHT_DEFAULT, LIGHT_VS, lightFs } from '../src/render/gpu/gpuLightShader';
import { terrainShaders } from '../src/render/gpu/gpuTerrainShader';
import { attrib, compile, following, programReady, programsBuilt } from '../src/render/gpu/gpuPrograms';
import { GpuCard } from '../src/render/gpu/gpuCard';
import { check, failures } from './smokeKit';

const COMPLETION_STATUS = 0x91b1;
/** A card that builds a program when told to, and counts questions that would hold the page until one is built. */
function card(tells = true) {
  const done = new Set<object>();
  const c = { links: 0, waits: 0, broken: null as object | null, done };
  const base: Record<string | symbol, unknown> = {
    LINK_STATUS: 1, VERTEX_SHADER: 2, FRAGMENT_SHADER: 3,
    getExtension: () => (tells ? {} : null),
    createProgram: () => ({}), createShader: () => ({}), createTexture: () => ({}), createVertexArray: () => ({}), createBuffer: () => ({}), createFramebuffer: () => ({}),
    linkProgram: () => void c.links++,
    getAttachedShaders: () => [], getProgramInfoLog: () => 'broken',
    getProgramParameter: (p: object, what: number) => {
      if (what === COMPLETION_STATUS) return done.has(p);
      if (!done.has(p)) c.waits++;
      return c.broken !== p;
    },
    getUniformLocation: (p: object) => (done.has(p) || c.waits++, {}),
    getAttribLocation: (p: object) => (done.has(p) || c.waits++, 0),
  };
  const gl = new Proxy(base, { get: (o, k) => (k in o ? o[k] : () => null) }) as unknown as WebGL2RenderingContext;
  return { gl, c };
}
const VS = 'in vec4 aA; in vec3 aB;\nout vec2 v; float f(in vec3 x, float y){ return y; }';

{
  const { gl, c } = card();
  const a = compile(gl, VS, 'a');
  const { programs } = following(gl, () => [compile(gl, VS, 'later'), compile(gl, VS, 'a')]);
  check('the same text is built once', c.links === 1 && compile(gl, VS, 'a') === a && programs.includes(a), `${c.links}`);
  check('inputs have their places before the program is built', attrib(a, 'aA') === 0 && attrib(a, 'aB') === 1 && attrib(a, 'x') === -1 && attrib(a, 'v') === -1);
  const b = compile(gl, VS, 'b');
  const first = programsBuilt(gl);
  check('progress counts what the picture needs', first.done === 0 && first.total === 2, JSON.stringify(first));
  c.done.add(a);
  check('and what is done of it', programsBuilt(gl).done === 1 && c.links === 2, `${c.links}`);
  c.done.add(b);
  check('the rest is asked for once those are done', programsBuilt(gl).done === 2 && c.links === 3 && !programReady(gl, programs[0] as WebGLProgram), `${c.links}`);
  c.done.add(programs[0] as object);
  check('and may be drawn with when built', programReady(gl, programs[0] as WebGLProgram));
  check('nothing ever waited for a build', c.waits === 0, `${c.waits}`);
}
{
  // First draws go one at a time: none starts while the card still works on the last, and asking never waits.
  let through = false;
  const gl = new Proxy({ SYNC_STATUS: 1, UNSIGNALED: 2, SIGNALED: 3, isContextLost: () => false, fenceSync: () => ({}), getSyncParameter: () => (through ? 3 : 2) } as Record<string | symbol, unknown>, { get: (o, k) => (k in o ? o[k] : () => null) });
  const canvas = { style: {}, getContext: () => gl, insertAdjacentElement: () => null };
  Object.assign(globalThis, { document: { createElement: () => canvas } });
  const gpu = new GpuCard(canvas as unknown as HTMLCanvasElement);
  gpu.open();
  const free = !gpu.busy;
  gpu.begun = true;
  const taken = gpu.busy;
  gpu.mark();
  const working = gpu.busy;
  through = true;
  check('first draws are taken one at a time', free && taken && working && !gpu.busy, `${free} ${taken} ${working}`);
}
{
  const { gl, c } = card(false);
  for (const s of ['a', 'b', 'c']) compile(gl, VS, s);
  check('where the browser cannot tell, one program a look is waited for, so the page lives', programsBuilt(gl).done === 1 && programsBuilt(gl).done === 2 && programsBuilt(gl).done === 3 && c.waits === 3, `${c.waits}`);
}
{
  const { gl, c } = card();
  const said = console.error;
  console.error = () => {};
  const spare = following(gl, () => compile(gl, VS, 'spare')).pass;
  programsBuilt(gl);
  (c.done.add(spare), (c.broken = spare));
  check('a trimming that will not build is left out', !programReady(gl, spare));
  const need = compile(gl, VS, 'need');
  (c.done.add(need), (c.broken = need));
  let threw = false;
  try {
    programsBuilt(gl);
  } catch {
    threw = true;
  }
  console.error = said;
  check('a needed one that will not build is an error the title page tells', threw);
}
{
  const { gl, c } = card();
  const light = new GpuLight(gl);
  const old = light.program(LIGHT_DEFAULT);
  c.done.add(old.prog);
  const want = { ...LIGHT_DEFAULT, scale: 1, ao: 8 };
  check('a new light setting is drawn the old way until its shader is built', light.program(want) === old && light.program(want) === old && c.waits === 0);
  c.done.add(compile(gl, LIGHT_VS, lightFs(want)));
  const now = light.program(want);
  check('then the new way', now !== old && now.q.scale === 1 && now.q.ao === 8);
}
{
  // Compilers write a function out at every call: the walk of a ray must be called from one place only.
  const main = lightFs(LIGHT_DEFAULT).split('void main(){')[1] ?? '';
  const calls = (s: string, f: RegExp): number => (s.match(f) ?? []).length;
  check('the light shader walks all its rays in one place', calls(main, /\b(shadowRay|skyRay|rayHit)\s*\(/g) === 1, `${calls(main, /\b(shadowRay|skyRay|rayHit)\s*\(/g)}`);
}
{
  // The land's shader is put together from many files: two of them giving something the same name leaves a black screen.
  const { vs, fs } = terrainShaders(129);
  const twice = [vs, fs].flatMap((src) => {
    const names = [...src.matchAll(/\buniform\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+(\w+)/g)].map((m) => m[1]);
    return names.filter((n, i) => names.indexOf(n) !== i);
  });
  check('the land shader names each of its inputs once', twice.length === 0, twice.join(' '));
}
failures();
