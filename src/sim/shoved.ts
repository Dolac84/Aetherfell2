// Hulls and shoves: whatever pushes a body pushes a ship it lands on too, by her weight; her canvas catches a gust as it catches the wind
import { type EffectRequest, type SimContext, type VolumeFrame } from '../types';
import { thingDef } from '../content';
import { framedPoints } from './world/volumeFrames';

/** Kilos one point of a push moves at 1 m/s (as on a body), how much more of it spread canvas takes than planks do, and the turn it gives a hull struck off her middle. */
const SHOVE = { kilos: 50, canvas: 10, spin: 0.02, most: 0.4 };
/** What a hull with no weight of its own written down (an airship) counts as. */
const HEFT = 20000;

const holds = (f: VolumeFrame, x: number, y: number, z: number): boolean => x >= f.x0 && x < f.x1 && y >= f.y0 && y < f.y1 && z >= f.z0 && z < f.z1;

/** The middle of what a burst strikes of a hull within `r` cells of it (her canvas if it reaches any, else her planks), or null. */
function struck(ctx: SimContext, x: number, y: number, z: number, r: number): { x: number; y: number; z: number; canvas: boolean } | null {
  const planks = { x: 0, y: 0, z: 0, n: 0 };
  const sail = { ...planks };
  const n = Math.ceil(r);
  for (let k = -n; k <= n; k++) {
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const [cx, cy, cz] = [Math.floor(x) + i, Math.floor(y) + j, Math.floor(z) + k];
        if (r > 0 ? Math.hypot(cx + 0.5 - x, cy + 0.5 - y, cz + 0.5 - z) > r + 0.5 : i || j || k) continue;
        const m = ctx.state.volume.matAt(cx, cy, cz);
        if (!m) continue;
        const s = ctx.matter.info(cx, cy, cz)?.material === 'cloth' ? sail : planks;
        s.x += cx + 0.5;
        s.y += cy + 0.5;
        s.z += cz + 0.5;
        s.n++;
      }
    }
  }
  const s = sail.n ? sail : planks;
  return s.n ? { x: s.x / s.n, y: s.y / s.n, z: s.z / s.n, canvas: s === sail } : null;
}

/** A push that lands on a ship's planks or canvas, or bursts against them, sets her going. */
export function shoveHulls(ctx: SimContext, r: EffectRequest): void {
  const { state } = ctx;
  const vol = state.volume;
  const t = r.target;
  if (!r.from || vol.frames.size === 0 || (t.kind !== 'cell' && t.kind !== 'area')) return;
  let force = 0;
  let turn: number | undefined;
  for (const eff of r.effects) if (eff.type === 'push') [force, turn] = [force + eff.force * (r.scale ?? 1), eff.angle];
  if (force <= 0) return;
  for (const f of vol.frames.values()) {
    const at = t.kind === 'area' ? framedPoints([f], t.x, t.y, t.z, t.radius)[0] : holds(f, t.x, t.y, t.z) ? t : undefined;
    const e = at && state.entities.get(f.id);
    if (!at || !e?.craft || e.craft.moor) continue;
    const hit = struck(ctx, at.x, at.y, at.z, t.kind === 'area' ? t.radius : 0);
    if (!hit) continue;
    const w = vol.placeOf(hit.x - 0.5, hit.y - 0.5, hit.z - 0.5);
    const a = turn ?? Math.atan2(w.y - r.from.y, w.x - r.from.x);
    const v = (force * SHOVE.kilos * (hit.canvas ? SHOVE.canvas : 1)) / (thingDef(ctx.content, e.def).craft?.float?.bears ?? HEFT);
    const c = e.craft;
    c.vel.x += Math.cos(a) * v;
    c.vel.y += Math.sin(a) * v;
    const off = (w.x - e.pos.x) * Math.sin(a) - (w.y - e.pos.y) * Math.cos(a);
    c.spin = Math.max(-SHOVE.most, Math.min(SHOVE.most, c.spin + off * v * SHOVE.spin));
  }
}
