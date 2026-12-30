// Wear shown on an item picture (its recipe's `worn` look): rust, nicks out of the edge, cracks, a bent blade or head
import type { ArtDef, ItemDef, WornLook } from '../../types';
import type { Solid } from './artGrow';
import type { Sprite } from './sprites';
import { pack, rhash } from '../color';
import { DEG } from './bodyMath';

/** How used up an item is: 0 new, 1 about to break. */
export function wornShare(def: ItemDef): number {
  return Math.min(1, Math.max(0, 1 - (def.wear ?? 1) / Math.max(1, def.durability ?? 1)));
}

/** 0 until `from`, then up to 1 when fully worn. */
const CRACK = pack(20, 16, 14);

const ramp = (w: number, from: number): number => Math.min(1, Math.max(0, (w - from) / Math.max(0.01, 1 - from)));

const hexColor = (h: string): number => {
  const v = parseInt(h.slice(1), 16);
  return pack((v >> 16) & 255, (v >> 8) & 255, v & 255);
};

/** Before painting: rust stains, the bend (in the picture's plane, about where the bent pieces start), and which slot each piece is (for marks). */
export function wearSolids(solids: Solid[], art: ArtDef, w: number, seed: number): void {
  const look = art.worn;
  if (!look || w <= 0) return;
  const slots = Object.keys(art.colors);
  const slotOf = (s: Solid): string => (s.region > 0 ? (slots[s.region - 1] ?? '') : '');
  const marked = new Set([...(look.nicks?.slots ?? []), ...(look.cracks ?? []).flatMap((c) => c.slots)]);
  const rust = look.rust ? ramp(w, look.rust.from) * look.rust.share : 0;
  for (const s of solids) {
    const slot = slotOf(s);
    if (rust > 0 && look.rust?.slots.includes(slot)) s.stain = { share: rust, color: hexColor(look.rust.color) };
    if (marked.has(slot)) s.wear = slot;
  }
  if (look.bend) bend(solids, look.bend, art.tilt ?? 0, ramp(w, look.bend.from) * look.bend.deg * (rhash(seed, 5, 71) < 0.5 ? -1 : 1), slotOf);
}

function bend(solids: Solid[], b: NonNullable<WornLook['bend']>, tilt: number, deg: number, slotOf: (s: Solid) => string): void {
  if (!deg) return;
  const ax = Math.sin(tilt * DEG);
  const ay = Math.cos(tilt * DEG);
  const u = (s: Solid): number => s.c[0] * ax + s.c[1] * ay;
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of solids) {
    lo = Math.min(lo, u(s));
    hi = Math.max(hi, u(s));
  }
  const cut = lo + (hi - lo) * b.at;
  const moved = solids.filter((s) => u(s) > cut && b.slots.includes(slotOf(s)));
  if (!moved.length) return;
  // Turned about where the bent pieces start (a blade kinks mid-length, a head twists on its haft).
  const at = Math.min(...moved.map(u));
  const px = ax * at;
  const py = ay * at;
  const c = Math.cos(deg * DEG);
  const sn = Math.sin(deg * DEG);
  for (const s of moved) {
    const dx = s.c[0] - px;
    const dy = s.c[1] - py;
    s.c = [px + c * dx - sn * dy, py + sn * dx + c * dy, s.c[2]];
    const a = s.a;
    for (let j = 0; j < 3; j++) {
      const r0 = a[j] ?? 0;
      const r1 = a[3 + j] ?? 0;
      a[j] = c * r0 - sn * r1;
      a[3 + j] = sn * r0 + c * r1;
    }
  }
}

/** After painting: nicks bitten out of the edge and dark jagged cracks, in pixels scaled to the picture's size. */
export function scarPicture(pic: Sprite, art: ArtDef, w: number, seed: number, scale: number): void {
  const look = art.worn;
  const codes = pic.wear;
  if (!look || w <= 0 || !codes || !pic.wearIds) return;
  const ids = pic.wearIds;
  const { w: W, h: H, px } = pic;
  const slotAt = (x: number, y: number): string => (x < 0 || y < 0 || x >= W || y >= H || !(px[y * W + x] ?? 0) ? '' : (ids[(codes[y * W + x] ?? 0) - 1] ?? ''));
  const open = (x: number, y: number): boolean => x < 0 || y < 0 || x >= W || y >= H || !(px[y * W + x] ?? 0);
  const rim = (x: number, y: number): boolean => open(x - 1, y) || open(x + 1, y) || open(x, y - 1) || open(x, y + 1);
  const nick = look.nicks ? ramp(w, look.nicks.from) * look.nicks.share : 0;
  if (nick > 0 && look.nicks) {
    const bites: number[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (look.nicks.slots.includes(slotAt(x, y)) && rim(x, y) && rhash(x >> 1, (y >> 1) * 31 + seed, 83) < nick) bites.push(y * W + x);
    for (const o of bites) px[o] = 0;
  }
  // Across the piece = perpendicular to its length in the picture (y runs down).
  const t = (art.tilt ?? 0) * DEG;
  for (const [k, c] of (look.cracks ?? []).entries()) {
    const r = ramp(w, c.from);
    const count = r > 0 ? Math.ceil(c.count * r) : 0;
    if (!count) continue;
    const spots: number[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (c.slots.includes(slotAt(x, y)) && (c.way === 'along' || rim(x, y))) spots.push(y * W + x);
    if (!spots.length) continue;
    for (let i = 0; i < count; i++) {
      const o = spots[Math.floor(rhash(seed, i * 7 + k * 101, 97) * spots.length)] ?? 0;
      let x = o % W;
      let y = Math.floor(o / W);
      let dx = c.way === 'across' ? Math.cos(t) : Math.sin(t);
      let dy = c.way === 'across' ? Math.sin(t) : -Math.cos(t);
      if (c.way === 'across' ? open(Math.round(x + dx * 1.5), Math.round(y + dy * 1.5)) : rhash(seed, i, 13) < 0.5) {
        dx = -dx;
        dy = -dy;
      }
      const steps = Math.max(2, Math.round(c.length * scale * (0.5 + 0.5 * r)));
      let fx = x + 0.5;
      let fy = y + 0.5;
      for (let s = 0; s < steps; s++) {
        if (!c.slots.includes(slotAt(x, y))) break;
        px[y * W + x] = CRACK;
        const j = (rhash(seed + s, i, 59) - 0.5) * 1.1;
        fx += dx - dy * j;
        fy += dy + dx * j;
        x = Math.floor(fx);
        y = Math.floor(fy);
      }
    }
  }
}
