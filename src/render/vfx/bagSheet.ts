// Paints the bag held open in your hand, what lies in it and both hands on a sheet of its own pixels, so things in it read at any game resolution
import { CONTENT, itemDef } from '../../content';
import { HELD_BAG as S } from '../../content/heldBag';
import { BAG_PIC, bagArt, type BagPic } from '../entities/bagArt';
import { paintItem } from '../entities/itemArt';
import { drawHand } from '../entities/viewArm';
import type { BagLayout, BagThing } from '../entities/viewBag';
import { ViewSheet } from './viewSheet';

/** `k`: how bright the picture is taken. */
function canvasOf(w: number, h: number, px?: Uint32Array, k = 1): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  if (px) {
    const d = new Uint8ClampedArray(px.slice().buffer);
    if (k !== 1) for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i] = (d[i] as number) * k;
    c.getContext('2d')?.putImageData(new ImageData(d, w, h), 0, 0);
  }
  return c;
}

export class BagSheet {
  private readonly sheet: ViewSheet;
  private art: { inside: HTMLCanvasElement; front: HTMLCanvasElement } | null = null;
  private things = new Map<string, HTMLCanvasElement>();
  private size = 0;
  /** The hands' own pixels, the canvas they pass through, and the rows and columns they may have painted. */
  private hands: { surface: { width: number; height: number; pixels: Uint32Array }; canvas: HTMLCanvasElement; image: ImageData } | null = null;

  constructor(under: HTMLCanvasElement) {
    this.sheet = new ViewSheet(under);
  }

  dispose(): void {
    this.sheet.dispose();
  }

  draw(l: BagLayout | null): void {
    if (!l) return this.sheet.hide();
    const g = this.sheet.open();
    const c = this.sheet.canvas;
    if (!g || !c) return;
    const [W, H] = [c.width, c.height];
    g.imageSmoothingEnabled = false;
    const pic = (p: BagPic): HTMLCanvasElement => canvasOf(p.w, p.h, p.px);
    const art = (this.art ??= { inside: pic(bagArt().inside), front: pic(bagArt().front) });
    const b = l.bag;
    const lip = S.mouth.h / 2;
    const lay = (img: HTMLCanvasElement, open: number, wide: number): void => {
      g.save();
      g.translate(b.x * H, b.y * H);
      g.rotate(b.lean);
      g.scale(b.scale * H, b.scale * H);
      // The mouth opens and shuts about its near lip.
      g.translate(0, lip);
      g.scale(wide, open);
      g.drawImage(img, -BAG_PIC.x, -BAG_PIC.y - lip, BAG_PIC.w, BAG_PIC.h);
      g.restore();
    };
    lay(art.inside, Math.max(0.05, b.open), 1);
    for (const t of l.things) this.thing(g, t, H);
    lay(art.front, 1, b.bulge);
    for (const t of l.over) this.thing(g, t, H);
    // Night and firelight fall on all of it alike.
    const { r, g: gr, b: bl } = l.light;
    const top = Math.max(r, gr, bl, 0.01);
    const dark = 1 - Math.min(1, (r + gr + bl) / 3);
    if (dark > 0.01) {
      const hue = (v: number): number => Math.round((v / top) ** 2 * 26 * dark);
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(${hue(r)},${hue(gr)},${hue(bl)},${dark.toFixed(3)})`;
      g.fillRect(-W / 2, -H / 2, W, H);
      g.globalCompositeOperation = 'source-over';
    }
    for (const h of l.hands) this.hand(g, h, W, H);
  }

  private thing(g: CanvasRenderingContext2D, t: BagThing, H: number): void {
    // Painted at the size it is mostly seen at, so its pixels are the sheet's own.
    const n = Math.max(16, Math.round(S.thing.size * H));
    if (n !== this.size) {
      this.size = n;
      this.things.clear();
    }
    const k = Math.round(t.k * 8) / 8;
    const key = `${t.id}|${k}`;
    let img = this.things.get(key);
    if (!img) this.things.set(key, (img = canvasOf(n, n, paintItem(itemDef(CONTENT, t.id), n), k)));
    const s = t.size * H;
    g.save();
    g.translate(Math.round(t.x * H), Math.round(t.y * H));
    g.rotate(t.lean);
    g.drawImage(img, -s / 2, -s / 2, s, s);
    g.restore();
  }

  private hand(g: CanvasRenderingContext2D, h: BagLayout['hands'][number], W: number, H: number): void {
    let o = this.hands;
    if (!o || o.surface.width !== W || o.surface.height !== H) {
      const image = new ImageData(W, H);
      o = this.hands = { surface: { width: W, height: H, pixels: new Uint32Array(image.data.buffer) }, canvas: canvasOf(W, H), image };
    }
    const k = (CONTENT.viewmodel.focal * H) / h.at.z;
    const [sx, sy] = [W / 2 + h.at.x * k, H / 2 - h.at.y * k];
    // A hand and its bit of forearm: no need to pass the whole sheet along.
    const reach = Math.round(H * 0.55);
    const [x0, y0] = [Math.max(0, Math.round(sx) - reach), Math.max(0, Math.round(sy) - reach)];
    const [w, t] = [Math.min(W, Math.round(sx) + reach) - x0, Math.min(H, Math.round(sy) + reach) - y0];
    const pass = o.canvas.getContext('2d');
    if (w <= 0 || t <= 0 || !pass) return;
    o.surface.pixels.fill(0);
    drawHand(o.surface, { ...h, sx, sy });
    pass.putImageData(o.image, 0, 0, x0, y0, w, t);
    g.drawImage(o.canvas, x0, y0, w, t, x0 - W / 2, y0 - H / 2, w, t);
    pass.clearRect(x0, y0, w, t);
  }
}
