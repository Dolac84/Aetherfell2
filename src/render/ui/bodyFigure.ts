// The little body beside the flasks: each part coloured by how badly it is hurt, a lost limb only an outline; there only while something is wrong
import type { Entity } from '../../types';
import { CONTENT } from '../../content';
import { woundsOf } from '../entities/gearArt';
import { el } from './pieces';

const W = 26;
const H = 52;
/** Lit face, body and shaded edge of a part by how hurt it is (0 whole .. 3 at its end). */
const SKIN: readonly (readonly [string, string, string])[] = [
  ['#b9a88a', '#93836a', '#5c5040'],
  ['#d9b05c', '#b08436', '#6a4c1c'],
  ['#dd7a3c', '#b2521f', '#6c2c10'],
  ['#e0483a', '#a8201c', '#5c0e10'],
];

export class BodyFigure {
  private readonly canvas: HTMLCanvasElement;
  private key = '';

  constructor(host: HTMLElement) {
    this.canvas = el('canvas', 'body hidden', host);
    this.canvas.width = W;
    this.canvas.height = H;
  }

  update(e: Entity): void {
    const hurt = woundsOf(e) ?? {};
    const lost = e.severed ?? {};
    const key = `${JSON.stringify(hurt)}${JSON.stringify(lost)}`;
    if (key === this.key) return;
    this.key = key;
    const shown = Object.keys(hurt).length > 0 || Object.keys(lost).length > 0;
    this.canvas.classList.toggle('hidden', !shown);
    if (!shown) return;
    this.canvas.classList.remove('fresh');
    void this.canvas.offsetWidth;
    this.canvas.classList.add('fresh');
    this.draw(hurt, lost);
  }

  private draw(hurt: Record<string, number[]>, lost: Record<string, number[]>): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, W, H);
    const words: string[] = [];
    for (const [r, d] of Object.entries(CONTENT.gear.regions)) {
      // What nothing can lose and no blow shows on (the back) is not part of the figure.
      if (!d.limb && r !== 'torso') continue;
      const gone = lost[r] ?? [];
      const said = d.at.flatMap((_b, i) => {
        const how = gone.includes(i) ? 'gone' : ['', 'grazed', 'hurt', 'badly hurt'][hurt[r]?.[i] ?? 0];
        return how ? [d.at.length > 1 ? `${i ? 'right' : 'left'} ${how}` : how] : [];
      });
      if (said.length) words.push(`${d.name}: ${said.join(', ')}`);
      d.at.forEach((b, i) => {
        const [x, y] = [Math.round(b.x * W), Math.round(b.y * H)];
        const [w, h] = [Math.round(b.w * W), Math.round(b.h * H)];
        const [lit, body, dark] = SKIN[hurt[r]?.[i] ?? 0] ?? SKIN[0]!;
        // A limb narrows toward its end, a trunk toward the waist; corners are off, so it reads as flesh and not as blocks.
        for (let j = 0; j < h; j++) {
          const t = j / Math.max(1, h - 1);
          const cut = (j === 0 || j === h - 1 ? 1 : 0) + (t > 0.55 && w > 4 && d.limb?.fatal === undefined ? 1 : 0) * (w > 8 ? 1 : 0.5);
          const [x0, x1] = [x + Math.floor(cut), x + w - Math.ceil(cut)];
          for (let k = x0; k < x1; k++) {
            const edge = k === x0 || k === x1 - 1 || j === 0 || j === h - 1;
            if (gone.includes(i)) {
              if (!edge || (k + j) % 2) continue;
              g.fillStyle = '#7a1c1c';
            } else g.fillStyle = edge ? dark : (k - x0) / (x1 - x0) < 0.45 ? lit : body;
            g.fillRect(k, y + j, 1, 1);
          }
        }
      });
    }
    this.canvas.dataset.tip = words.join('\n');
  }
}
