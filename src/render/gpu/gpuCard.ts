// The graphics card's side that outlives a world: the view's canvas, its context and (through it) every built shader
const KINDS = ['Texture', 'Buffer', 'Framebuffer', 'VertexArray', 'Query'] as const;

/**
 * One for the page. Each world's `GpuRenderer` makes its own passes on it, so nothing of an old world can show in the
 * next; `clear` frees all they made. Programs are kept (gpuPrograms.ts): a new world builds none again.
 */
export class GpuCard {
  /** Parts of the page's first picture drawn so far (GpuRenderer.pause). */
  worn = 0;
  /** A pass is drawn for the first time in this frame. */
  begun = false;
  /** Set once something was drawn for the first time, until the card is through with it. */
  private first: WebGLSync | null = null;
  canvas = document.createElement('canvas');
  private gl: WebGL2RenderingContext | null = null;
  private readonly made = new Map<(typeof KINDS)[number], Set<object>>(KINDS.map((k) => [k, new Set()]));

  constructor(readonly host: HTMLCanvasElement) {}

  /** The context, made when first asked for, and again if the browser took the last one away. Throws where there is no WebGL2. */
  open(): WebGL2RenderingContext {
    if (this.gl && !this.gl.isContextLost()) return this.gl;
    if (this.gl) {
      this.canvas.remove();
      this.worn = 0;
      this.first = null;
      this.canvas = document.createElement('canvas');
      for (const set of this.made.values()) set.clear();
    }
    this.canvas.style.cssText = 'position:absolute;image-rendering:pixelated;image-rendering:crisp-edges;pointer-events:none';
    const gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) throw new Error('WebGL2 not available');
    this.watch(gl);
    this.host.insertAdjacentElement('afterend', this.canvas);
    this.host.style.opacity = '0';
    return (this.gl = gl);
  }

  /** Something was just drawn for the first time: the driver only now finishes its shader, which can take long. */
  mark(): void {
    this.begun = false;
    this.first = this.gl?.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0) ?? null;
    this.gl?.flush();
  }

  /** The card still works on the last first draw: start no other (asks without waiting, so the page stays live). */
  get busy(): boolean {
    const gl = this.gl;
    if (this.begun) return true;
    if (!gl || !this.first) return false;
    if (gl.getSyncParameter(this.first, gl.SYNC_STATUS) === gl.UNSIGNALED) return true;
    gl.deleteSync(this.first);
    this.first = null;
    return false;
  }

  /** Notes everything made on the context, whichever pass makes it. */
  private watch(gl: WebGL2RenderingContext): void {
    const g = gl as unknown as Record<string, (o?: object | null) => object | null>;
    for (const kind of KINDS) {
      const set = this.made.get(kind);
      const create = g[`create${kind}`]?.bind(gl);
      const remove = g[`delete${kind}`]?.bind(gl);
      if (!set || !create || !remove) continue;
      g[`create${kind}`] = () => {
        const o = create();
        if (o) set.add(o);
        return o;
      };
      g[`delete${kind}`] = (o) => {
        if (o) set.delete(o);
        return remove(o);
      };
    }
  }

  /** Frees everything the last world's passes made. The canvas keeps showing its last picture until the next is drawn. */
  clear(): void {
    const gl = this.gl;
    if (!gl) return;
    const g = gl as unknown as Record<string, (o: object) => void>;
    for (const [kind, set] of this.made) for (const o of [...set]) g[`delete${kind}`]?.(o);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }
}
