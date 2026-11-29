// A live level of the air (smoke, fog) on the graphics card: its cells as a 3D texture, re-sent whenever they change.
import type { LiveAirDef } from '../../types';
import { AirSmoke } from '../airSmoke';

export class GpuLiveAir {
  readonly live: AirSmoke;
  readonly tex: WebGLTexture;
  private version = -1;

  /** `smooth`: read between cells (fog) with repeat wrapping like the storage, else cell by cell (smoke). */
  constructor(private readonly gl: WebGL2RenderingContext, def: LiveAirDef, smooth: boolean) {
    this.live = new AirSmoke(def);
    this.tex = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_3D, this.tex);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, this.live.n, this.live.n, this.live.tall);
    for (const pn of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, pn, smooth ? gl.LINEAR : gl.NEAREST);
    if (smooth) for (const pn of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, pn, gl.REPEAT);
  }

  /** Sends the cells when they changed. */
  upload(): void {
    const l = this.live;
    if (l.version === this.version || !Number.isFinite(l.ox)) return;
    const gl = this.gl;
    this.version = l.version;
    gl.bindTexture(gl.TEXTURE_3D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, l.n, l.n, l.tall, gl.RED, gl.UNSIGNED_BYTE, l.bytes);
  }

  /** The heights the level spans while it holds anything ([lo, hi], or an empty span). */
  span(): [number, number] {
    const l = this.live;
    return l.active ? [l.oz * l.cell, (l.oz + l.tall) * l.cell] : [1e9, -1e9];
  }
}
