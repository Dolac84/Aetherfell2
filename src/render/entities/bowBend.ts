// How a bow bends: the string keeps its length, so drawing it back pulls both limb tips in and back until it fits
import type { StripPic } from './stripPic';

/** The stave's line in its own plane (m): `x` ahead of the grip, `v` up from it, one point per picture row; the string's ends, and where its middle is held. */
export interface BentBow {
  x: number[];
  v: number[];
  top: { x: number; v: number };
  foot: { x: number; v: number };
  nock: { x: number; v: number };
}

/** Share of a limb by the grip that stays stiff. */
const STIFF = 0.16;

/** One limb's points from the grip out, each length turned back by `b` rad at the tip and less nearer the grip. */
function limb(p: StripPic, from: number, dir: 1 | -1, b: number, out: BentBow): void {
  const n = p.rows.length;
  const end = dir > 0 ? n - 1 : 0;
  const len = Math.max(1, Math.abs(end - from));
  let x = p.rows[from]?.x ?? 0;
  let v = p.rows[from]?.v ?? 0;
  out.x[from] = x;
  out.v[from] = v;
  for (let i = from + dir; dir > 0 ? i <= end : i >= end; i += dir) {
    const q = p.rows[i];
    const o = p.rows[i - dir];
    if (!q || !o) break;
    const a = b * Math.max(0, (Math.abs(i - from) / len - STIFF) / (1 - STIFF));
    const dx = q.x - o.x;
    const dv = Math.abs(q.v - o.v);
    x += dx * Math.cos(a) - dv * Math.sin(a);
    v += dir * (dv * Math.cos(a) + dx * Math.sin(a));
    out.x[i] = x;
    out.v[i] = v;
  }
}

const rowAt = (p: StripPic, v: number): number => {
  const i = Math.round((v - (p.rows[0]?.v ?? 0)) / p.step);
  return Math.max(0, Math.min(p.rows.length - 1, i));
};

/** The bow with its string's middle held `pull` m behind where it rests (below 0: the limbs sprung past their rest, the string slack-straight). */
export function bendBow(p: StripPic, pull: number, out: BentBow): BentBow {
  const s = p.string;
  const mid = rowAt(p, 0);
  const iTop = rowAt(p, s?.to ?? 0);
  const iFoot = rowAt(p, s?.from ?? 0);
  const rest = { x: s?.x ?? 0, v: 0 };
  // Each end's own distance to the resting middle: the string's length, which no draw changes.
  const half = Math.hypot((p.rows[iTop]?.x ?? 0) - rest.x, p.rows[iTop]?.v ?? 0);
  let b = pull * 0.9;
  if (pull > 0) {
    let lo = 0;
    let hi = 1.7;
    for (let k = 0; k < 12; k++) {
      b = (lo + hi) / 2;
      limb(p, mid, 1, b, out);
      if (Math.hypot((out.x[iTop] ?? 0) - rest.x + pull, out.v[iTop] ?? 0) > half) lo = b;
      else hi = b;
    }
  }
  limb(p, mid, 1, b, out);
  limb(p, mid, -1, b, out);
  out.top.x = out.x[iTop] ?? 0;
  out.top.v = out.v[iTop] ?? 0;
  out.foot.x = out.x[iFoot] ?? 0;
  out.foot.v = out.v[iFoot] ?? 0;
  out.nock.x = pull > 0 ? rest.x - pull : (out.top.x + out.foot.x) / 2;
  out.nock.v = pull > 0 ? 0 : (out.top.v + out.foot.v) / 2;
  return out;
}

export const bentBow = (): BentBow => ({ x: [], v: [], top: { x: 0, v: 0 }, foot: { x: 0, v: 0 }, nock: { x: 0, v: 0 } });
