// A WebGL2 that draws nothing and notes every call down, for draw.py to run on a real one

declare const process: { env: Record<string, string | undefined> };
declare const Buffer: { from(b: ArrayBufferLike, at: number, n: number): Uint8Array };
const fsName = 'node:fs';
const { closeSync, openSync, writeSync } = (await import(fsName)) as {
  closeSync(f: number): void;
  openSync(path: string, how: 'w'): number;
  writeSync(f: number, what: string | Uint8Array, at?: number, n?: number): number;
};

type Num = Record<string, number>;
/** Every constant of WebGL2 by name (run.mjs reads them from TypeScript's own list). */
const E = JSON.parse(process.env['GL_NAMES'] as string) as Num;

export function noter(out: string) {
  const [lines, data] = [openSync(`${out}.jsonl`, 'w'), openSync(`${out}.bin`, 'w')];
  let [at, id, held] = [0, 1, ''];
  const put = (op: unknown[]): void => {
    held += `${JSON.stringify(op)}\n`;
    if (held.length > 1 << 20) flush();
  };
  const flush = (): void => {
    writeSync(lines, held);
    held = '';
  };
  const enc = (v: unknown): unknown => {
    if (!ArrayBuffer.isView(v)) return v;
    const b = Buffer.from(v.buffer, v.byteOffset, v.byteLength);
    for (let n = 0; n < b.length; ) n += writeSync(data, b, n);
    at += b.length;
    return { b: at - b.length, n: b.length, t: v.constructor.name };
  };
  const on = new Set<number>([E['DITHER'] as number]);
  const fb: { read: unknown; draw: unknown } = { read: null, draw: null };
  const set: Record<string, unknown> = {};
  /** Answers must be true ones: a wrong 'is depth testing on?' once drew every sprite through the walls. A question not listed here stops the run. */
  const known: Record<string, unknown> = {
    getExtension: (n: string) => (n === 'EXT_color_buffer_float' ? {} : null),
    getProgramParameter: () => true, getShaderParameter: () => true, isContextLost: () => false, checkFramebufferStatus: () => E['FRAMEBUFFER_COMPLETE'],
    getError: () => 0, getContextAttributes: () => ({}), fenceSync: () => null, readPixels: () => undefined, getBufferSubData: () => undefined, flush: () => undefined, finish: () => undefined,
    getParameter: (c: number) => {
      if (c === E['READ_FRAMEBUFFER_BINDING']) return fb.read;
      if (c === E['FRAMEBUFFER_BINDING']) return fb.draw;
      if (c === E['ALIASED_POINT_SIZE_RANGE']) return [1, 1024];
      if (Object.keys(E).some((n) => E[n] === c && n.startsWith('MAX_'))) return 16384;
      throw new Error(`scripts/soft/glNote.ts: teach getParameter to answer ${Object.keys(E).find((n) => E[n] === c) ?? c}`);
    },
    bindFramebuffer: (t: number, f: unknown) => {
      put(['bindFramebuffer', 0, t, f]);
      if (t !== E['DRAW_FRAMEBUFFER']) fb.read = f;
      if (t !== E['READ_FRAMEBUFFER']) fb.draw = f;
    },
    isEnabled: (c: number) => on.has(c),
    enable: (c: number) => (put(['enable', 0, c]), on.add(c)),
    disable: (c: number) => (put(['disable', 0, c]), on.delete(c)),
  };
  const gl = new Proxy(set, {
    get(_o, k) {
      if (typeof k !== 'string') return undefined;
      if (k in set) return set[k];
      if (k in E) return E[k];
      if (k in known) return known[k];
      if (/^create|^get(Uniform|Attrib)Location$|^getUniformBlockIndex$/.test(k)) return (...a: unknown[]) => {
        const h = { h: id++ };
        put([k, h.h, ...a.map(enc)]);
        return h;
      };
      if (/^(is|get)[A-Z]/.test(k)) return () => { throw new Error(`scripts/soft/glNote.ts: teach ${k} to answer`); };
      return (...a: unknown[]) => put([k, 0, ...a.map(enc)]);
    },
    set: (_o, k, v) => ((set[k as string] = v), true),
  });
  return { gl, mark: (what: string, ...a: unknown[]) => put([`#${what}`, 0, ...a]), close: () => (flush(), closeSync(lines), closeSync(data)) };
}
