// Your runebook raised in the other hand: the book held up, the runes you know floating round where you looked, the line drawn between them
import type { BringDef, Entity, RuneId } from '../../types';
import { CONTENT, composeSpell, itemDef } from '../../content';
import { camBasis } from '../gpu/glUtil';
import { addPixel, glowDisc, glowLine, type Surface } from '../vfx/glow';
import { heldCover } from './heldCover';
import { blitWarped, heldSprite } from './spriteWarp';
import type { WarpPoints } from './spriteWarp';
import { drawHand, type ArmLook } from './viewArm';
import { smooth } from './viewPose';
import type { ViewFrame } from './viewFrame';

type Point = { x: number; y: number; z: number };
type Rgb = { r: number; g: number; b: number };
/** Runes with no colour of their own (forms, augments) glow in the runebook's own ink. */
const INK: Rgb = { r: 159, g: 232, b: 220 };
const WARN: Rgb = { r: 255, g: 110, b: 80 };

/** A rune's glyph (or a spell's name) as a pixel mask, made once from the page's own lettering. */
const masks = new Map<string, { w: number; h: number; on: Uint8Array } | null>();
function maskOf(text: string, px: number): { w: number; h: number; on: Uint8Array } | null {
  const key = `${px}|${text}`;
  const got = masks.get(key);
  if (got !== undefined) return got;
  let out: { w: number; h: number; on: Uint8Array } | null = null;
  if (typeof document !== 'undefined') {
    const cv = document.createElement('canvas');
    const g = cv.getContext('2d');
    if (g) {
      g.font = `${px}px serif`;
      const w = Math.max(1, Math.ceil(g.measureText(text).width) + 2);
      const h = Math.ceil(px * 1.3);
      cv.width = w;
      cv.height = h;
      g.font = `${px}px serif`;
      g.textBaseline = 'middle';
      g.fillStyle = '#fff';
      g.fillText(text, 1, h / 2);
      const d = g.getImageData(0, 0, w, h).data;
      const on = new Uint8Array(w * h);
      // Hard pixels, like everything else drawn: lit or not.
      for (let i = 0; i < w * h; i++) on[i] = (d[i * 4 + 3] ?? 0) > 110 ? 1 : 0;
      out = { w, h, on };
    }
  }
  masks.set(key, out);
  return out;
}

function stamp(vp: Surface, text: string, px: number, cx: number, cy: number, c: Rgb, k: number): void {
  const m = maskOf(text, px);
  if (!m) {
    glowDisc(vp, cx, cy, px * 0.35, c.r, c.g, c.b, k, 0.6);
    return;
  }
  const x0 = Math.round(cx - m.w / 2);
  const y0 = Math.round(cy - m.h / 2);
  for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) if (m.on[j * m.w + i]) addPixel(vp, x0 + i, y0 + j, c.r, c.g, c.b, k);
}

function runeColour(id: RuneId): Rgb {
  return CONTENT.runes[id]?.essence?.color ?? INK;
}

/**
 * The book rises into the other hand while held up and sinks away after. Each rune you know hangs where it was set round
 * your gaze (it stays put in the world if you are turned, by a ship or a blow); the line runs rune to rune and on to the
 * pen, in the colours of the spell it makes so far, whose name shows under the ring as it takes shape.
 */
export class ViewRunes {
  private up = 0;
  private last: ViewFrame['runes'] = null;
  private readonly pts: WarpPoints = { tip: { x: 0, y: 0 }, mid: { x: 0, y: 0 } };
  private readonly shape = { curl: [0.9, 0.93, 0.95, 0.97], spread: 0, thumb: 0.9 };

  /** How far up the book is (0..1). */
  get up01(): number {
    return this.up > 0.02 ? this.up : 0;
  }

  /** True while the book is in the other hand (that hand does nothing else). */
  get busy(): boolean {
    return this.up > 0.02;
  }

  draw(vp: Surface, e: Entity, f: ViewFrame, def: BringDef, focal: number, light: Rgb, moved: Point, look: ArmLook): void {
    if (f.runes) this.last = f.runes;
    this.up += ((f.runes ? 1 : 0) - this.up) * (1 - Math.exp(-f.dt / Math.max(0.02, def.time * def.rise)));
    if (this.up < 0.02 || !this.last) return;
    const u = smooth(this.up);
    this.book(vp, def, focal, u, light, moved, look);
    if (f.runes) this.ring(vp, e, f, f.runes, u);
  }

  private book(vp: Surface, def: BringDef, focal: number, u: number, light: Rgb, moved: Point, look: ArmLook): void {
    const id = 'runebook';
    const d = itemDef(CONTENT, id);
    if (!d) return;
    const H = vp.height;
    const p = { x: def.from.x + (def.to.x - def.from.x) * u + moved.x, y: def.from.y + (def.to.y - def.from.y) * u + moved.y, z: def.from.z + (def.to.z - def.from.z) * u + moved.z };
    const sc = (focal * H) / Math.max(0.15, p.z);
    const x = vp.width / 2 + p.x * sc;
    const y = H / 2 - p.y * sc;
    if (y - def.size * sc > H) return;
    const angle = def.lean + u * def.tip;
    blitWarped(vp, heldSprite(id, d), { x, y, side: def.size * sc, angle, along: 1, across: 1, shear: 0.25 * u, taper: 0, r: light.r, g: light.g, b: light.b, flare: 0 }, this.pts, heldCover);
    heldCover.z0 = Math.max(CONTENT.viewmodel.hands.arm.near, p.z);
    heldCover.zx = 0;
    heldCover.zy = 0;
    heldCover.on = true;
    const m = this.pts.mid;
    const hx = m.x * 0.5 + x * 0.5;
    const hy = m.y * 0.5 + y * 0.5 + def.size * sc * 0.2;
    const hands = CONTENT.viewmodel.hands;
    drawHand(vp, { at: { x: (hx - vp.width / 2) / sc, y: (H / 2 - hy) / sc, z: p.z }, sx: hx, sy: hy, side: -1, look, r: light.r, g: light.g, b: light.b, grip: { axis: { x: Math.sin(angle), y: Math.cos(angle), z: 0 }, def: hands.grips.default }, shape: this.shape, scale: 0.85, cover: heldCover });
    heldCover.on = false;
  }

  private ring(vp: Surface, e: Entity, f: ViewFrame, r: NonNullable<ViewFrame['runes']>, u: number): void {
    const W = vp.width;
    const H = vp.height;
    const v = r.view;
    const from = camBasis(v.yaw, v.pitch, r.fov, r.aspect);
    const cam = camBasis(f.yaw, f.pitch, r.fov, r.aspect);
    const place = (ox: number, oy: number): { x: number; y: number } | null => {
      const tx = Math.tan(ox);
      const ty = Math.tan(oy);
      const dx = from.fwd[0] + from.right[0] * tx + from.up[0] * ty;
      const dy = from.fwd[1] + from.right[1] * tx + from.up[1] * ty;
      const dz = from.fwd[2] + from.right[2] * tx + from.up[2] * ty;
      const cz = dx * cam.fwd[0] + dy * cam.fwd[1] + dz * cam.fwd[2];
      if (cz < 0.05) return null;
      const cx = dx * cam.right[0] + dy * cam.right[1] + dz * cam.right[2];
      const cy = dx * cam.up[0] + dy * cam.up[1] + dz * cam.up[2];
      return { x: W / 2 + (cx / cz / (cam.tanY * cam.aspect)) * (W / 2), y: H / 2 - (cy / cz / cam.tanY) * (H / 2) };
    };
    const made = v.links.length ? composeSpell(CONTENT, v.links) : null;
    const spell = made?.ok ? made.spell : null;
    const line: Rgb = spell ? spell.look.motes.core : v.links[0] ? runeColour(v.links[0]) : INK;
    const edge: Rgb = spell ? spell.look.motes.edge : line;
    const px = Math.max(7, Math.round(H * 0.045));
    const pulse = 0.85 + Math.sin(f.time * 6) * 0.15;
    const at = new Map<RuneId, { x: number; y: number }>();
    for (const s of v.spots) {
      const q = place(s.x * u, s.y * u);
      if (!q) continue;
      at.set(s.rune, q);
      const linked = v.links.includes(s.rune);
      const c = runeColour(s.rune);
      const k = (linked ? 1 : s.rune === v.over ? 0.85 : 0.45) * u;
      if (linked || s.rune === v.over) glowDisc(vp, q.x, q.y, px * 0.9, c.r, c.g, c.b, 0.22 * k * pulse);
      stamp(vp, CONTENT.runes[s.rune]?.glyph ?? '?', px, q.x, q.y, c, k);
    }
    // The line, rune to rune and on to the pen, brightening toward its newest end.
    const pen = place(v.pen.x, v.pen.y);
    let prev: { x: number; y: number } | null = null;
    const n = v.links.length;
    for (let i = 0; i < n; i++) {
      const q = at.get(v.links[i] ?? '');
      if (!q) continue;
      if (prev) {
        const k0 = 0.35 + (0.5 * i) / Math.max(1, n);
        glowLine(vp, prev.x, prev.y, q.x, q.y, edge.r, edge.g, edge.b, k0 * 0.6, k0 * 0.8);
        glowLine(vp, prev.x, prev.y + 1, q.x, q.y + 1, line.r, line.g, line.b, k0 * 0.5, k0 * 0.7);
      }
      prev = q;
    }
    if (prev && pen) glowLine(vp, prev.x, prev.y, pen.x, pen.y, line.r, line.g, line.b, 0.7 * pulse, 0.25);
    if (pen) {
      glowDisc(vp, pen.x, pen.y, px * 0.5, edge.r, edge.g, edge.b, 0.5 * u);
      glowDisc(vp, pen.x, pen.y, px * 0.2, 255, 255, 255, 0.9 * u, 0.5);
    }
    // The spell taking shape, named under the ring: red when you hold too little aether for it.
    const mid = place(0, -v.radius * 1.32 * u);
    if (spell && mid) stamp(vp, spell.name, Math.max(7, Math.round(px * 0.7)), mid.x, mid.y, (e.actor?.sheet.mana ?? 0) < spell.cost ? WARN : line, 0.9 * u);
  }
}
