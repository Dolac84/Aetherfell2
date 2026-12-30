// Square sails: rows of real cloth let down and taken in, how they draw by the angle of the wind, and how they rip
import type { CraftDef, Entity, SimContext } from '../../types';
import { tileCode } from '../../content/tiles';
import { laySail, sailSpot } from '../hulls';

/** Ticks between hands at the canvas: one row let down or taken in, its cloth looked over, one chance to rip. */
const HAUL = 8;

/** How well canvas draws with the wind blowing `ahead` along the keel and `side` across it (rules.sea.drive, by the angle off the wind's eye). */
export function driveOf(table: readonly (readonly [number, number])[], ahead: number, side: number): number {
  const off = (Math.atan2(Math.abs(side), -ahead) * 180) / Math.PI;
  for (let i = 1; i < table.length; i++) {
    const [a0, d0] = table[i - 1] ?? [0, 0];
    const [a1, d1] = table[i] ?? [180, 0];
    if (off <= a1) return d0 + ((d1 - d0) * (off - a0)) / (a1 - a0);
  }
  return table[table.length - 1]?.[1] ?? 0;
}

/** Every few ticks: the sail follows its line row by row, what has burned or been cut away is a hole in it, and more wind than it stands rips it. `blow`: the wind on it, m/s. */
export function sailStep(ctx: SimContext, e: Entity, cd: CraftDef, get: (channel: string) => number, blow: number, down: boolean): void {
  const s = cd.sail;
  const c = e.craft;
  if (!s || !c || (ctx.state.tick + e.id) % HAUL !== 0) return;
  const st = (c.sail ??= { out: 0, torn: [], share: 0 });
  const w = s.at.y1 - s.at.y0;
  const want = down ? 0 : Math.round(Math.max(0, get(s.channel)) * s.rows);
  if (st.out === 0 && want === 0) return;
  const cell = tileCode(s.mat);
  const vol = ctx.state.volume;
  let there = 0;
  for (let n = 0; n < st.out * w; n++) {
    if (vol.matAt(...sailSpot(e, s, n)) === cell) there++;
    else if (!st.torn.includes(n)) st.torn.push(n);
  }
  if (want !== st.out) {
    const row = want > st.out ? st.out : st.out - 1;
    for (let n = row * w; n < (row + 1) * w; n++) if (!st.torn.includes(n)) {
      laySail(ctx, e, s, n, want > st.out);
      there += want > st.out ? 1 : -1;
    }
    st.out += want > st.out ? 1 : -1;
  }
  st.share = there / (s.rows * w);
  // All of it out stands `holds` m/s; half of it out, half as much again.
  const strain = blow / (s.holds * (1 + (1 - st.out / s.rows))) - 1;
  if (strain <= 0 || there === 0 || !ctx.rng.chance(Math.min(0.5, strain * 0.4))) return;
  const whole = Array.from({ length: st.out * w }, (_, n) => n).filter((n) => !st.torn.includes(n));
  const n = whole[ctx.rng.int(whole.length)];
  if (n === undefined) return;
  laySail(ctx, e, s, n, false);
  st.torn.push(n);
  const at = vol.placeOf(...sailSpot(e, s, n));
  ctx.emit({ type: 'rip', craft: e.id, x: at.x, y: at.y, z: at.z });
}
