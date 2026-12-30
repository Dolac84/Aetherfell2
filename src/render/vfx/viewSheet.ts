// A sheet of finer pixels laid over the game's picture, for what must stay sharp at any game resolution
import { RUNE_SHOW as S } from '../../content/runeShow';

/** The sheet's size for a window `w` x `h` screen pixels: whole screen pixels to each of its own, near `lines` down. */
export function sheetSize(w: number, h: number): { w: number; h: number; px: number } {
  const px = Math.max(1, Math.round(h / S.sheet.lines));
  return { w: Math.max(1, Math.round(w / px)), h: Math.max(1, Math.round(h / px)), px };
}

export class ViewSheet {
  canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private shown = false;

  /** `under`: the game's own canvas, whose place and size on the page this one takes. */
  constructor(private readonly under: HTMLCanvasElement) {}

  dispose(): void {
    this.canvas?.remove();
    this.canvas = this.g = null;
  }

  hide(): void {
    if (this.shown && this.canvas) this.canvas.style.display = 'none';
    this.shown = false;
  }

  /** Shown, sized to the view, wiped, and measured from the view's middle. */
  open(): CanvasRenderingContext2D | null {
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.style.cssText = 'position:absolute;image-rendering:pixelated;pointer-events:none;display:none';
      this.under.parentElement?.appendChild(this.canvas);
      this.g = this.canvas.getContext('2d');
    }
    if (!this.shown) this.canvas.style.display = 'block';
    this.shown = true;
    const { width, height } = this.under.style;
    const [w, h] = [parseFloat(width) || this.under.width, parseFloat(height) || this.under.height];
    const size = sheetSize(w * devicePixelRatio, h * devicePixelRatio);
    if (this.canvas.width !== size.w || this.canvas.height !== size.h) {
      this.canvas.width = size.w;
      this.canvas.height = size.h;
    }
    if (this.canvas.style.width !== width || this.canvas.style.height !== height) {
      this.canvas.style.width = width;
      this.canvas.style.height = height;
    }
    const g = this.g;
    if (!g) return null;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size.w, size.h);
    g.translate(size.w / 2, size.h / 2);
    return g;
  }
}
