// A craft's side stove in, and the mending chest aboard: the same planks and cloth as patching her by hand (sim/hulls.ts), with the tools at hand
import type { Entity, SimContext, StationDef } from '../../types';
import { bagOf, countItem, removeItem } from '../../types';
import { hash3, itemDef, thingDef } from '../../content';
import { mendCraft, needs, type PlanCell, planCells } from '../hulls';

/** Her side is stove in near (x, y) of her own plan, above the waterline (`below`: under it, so she fills): this many whole cells' worth of planks gone, and this share of her sail in rags. */
export function stoveIn(ctx: SimContext, e: Entity, x: number, y: number, planks: number, rags: number, below = false): void {
  const cd = thingDef(ctx.content, e.def).craft;
  const c = e.craft;
  if (!cd || !c) return;
  const vol = ctx.state.volume;
  const at = (p: PlanCell): [number, number, number] => (p.fine ? [(p.x + 0.5) / 2, (p.y + 0.5) / 2, p.z / 2] : [p.x + 0.5, p.y + 0.5, p.z]);
  const line = cd.float?.line ?? 0;
  const near = planCells(cd, vol).map((p) => ({ p, q: at(p) })).filter(({ q }) => (below ? q[2] < line : q[2] >= line && q[2] < (cd.float?.rim ?? 0)));
  near.sort((a, b) => Math.hypot(a.q[0] - x, a.q[1] - y) - Math.hypot(b.q[0] - x, b.q[1] - y));
  let left = planks;
  for (const { p } of near) {
    if (left <= 0) break;
    if (p.fine) vol.setFine(c.anchor.x * 2 + p.x, c.anchor.y * 2 + p.y, c.anchor.z * 2 + p.z, 0, 0);
    else vol.set(c.anchor.x + p.x, c.anchor.y + p.y, c.anchor.z + p.z, 0, 0);
    left -= p.fine ? 0.25 : 1;
  }
  const s = cd.sail;
  if (!s) return;
  const st = (c.sail ??= { out: 0, torn: [], share: 0 });
  for (let n = 0; n < (s.at.y1 - s.at.y0) * s.rows; n++) if (hash3(ctx.state.seed + 821, n, Math.round(e.pos.x), Math.round(e.pos.y)) < rags) st.torn.push(n);
}

/** Someone works the mending chest `t`: what they carry that patches what is broken is used, one piece at a time. */
export function mend(ctx: SimContext, pl: Entity, t: Entity, st: StationDef): void {
  const e = t.ride ? ctx.state.entities.get(t.ride.craft) : undefined;
  if (!e?.craft) return;
  const say = (text: string): void => ctx.emit({ type: 'notice', player: pl.id, text });
  let lack: string | null = null;
  for (const id of st.mends ?? []) {
    const r = ctx.content.recipes[id];
    const [of, item] = [r?.makes.hull, r?.takes[0]?.item];
    if (!of || !item || !needs(ctx, e, of)) continue;
    if (countItem(bagOf(pl), item) === 0) {
      lack ??= itemDef(ctx.content, item)?.name.toLowerCase() ?? item;
      continue;
    }
    removeItem(bagOf(pl), item, 1);
    mendCraft(ctx, e, pl, of);
    ctx.emit({ type: 'station', entity: pl.id, station: t.id, act: 'mend' });
    say(of === 'cloth' ? 'You sew a patch into the torn sail.' : 'You fit it over the hole and drive it home.');
    return;
  }
  say(lack ? `She needs mending, but you have no ${lack}.` : 'She is sound: there is nothing to mend.');
}
