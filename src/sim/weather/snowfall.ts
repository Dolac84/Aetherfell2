// Snow out of the clouds where the air is cold enough: it settles on open ground and roofs round each traveller and melts in warm air
import type { Entity, SimContext } from '../../types';
import { GROUND_Z, SHOWN_STATES, TICK_RATE } from '../../types';
import { airChill, hash3, isNight, rainAt, snowShare } from '../../content';

/**
 * What falls (rainAt) and how cold the air is change over hundreds of metres, so both are read once per traveller; each
 * open spot within reach gets its share, a little more or less by the spot (drifts), on the topmost thing there: a
 * roof's cell, else the ground. Water takes none. Spots take turns, so a snowfall is a trickle of changes for friends' games.
 */
export function settleSnow(ctx: SimContext, players: readonly Entity[]): void {
  const { state, content, matter, tiles } = ctx;
  const S = content.sky.snow;
  if (state.tick % S.every !== 0) return;
  const w = state.weather;
  const night = isNight(content.rules.day, w) ? 1 : 0;
  const secs = (S.every * S.turns) / TICK_RATE;
  const turn = (state.tick / S.every) % S.turns;
  for (const p of players) {
    const fall = rainAt(content.sky, w, p.pos.x, p.pos.y);
    if (fall <= 0.02) continue;
    const share = snowShare(airChill(tiles.heat(p.pos.x, p.pos.y), night));
    if (share <= 0) continue;
    const r = S.reach;
    const cx = Math.floor(p.pos.x);
    const cy = Math.floor(p.pos.y);
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > r * r || !tiles.loaded(x, y)) continue;
        if (Math.floor(hash3(x, y, 912, state.seed) * S.turns) !== turn) continue;
        const ground = tiles.ground(x + 0.5, y + 0.5);
        const top = state.volume.topAt(x + 0.5, y + 0.5);
        const cell = top > ground + 0.05 ? matter.cellAt(x + 0.5, y + 0.5, top - 0.05) : null;
        const at = cell ?? { x, y, z: GROUND_Z };
        const inf = matter.info(at.x, at.y, at.z);
        if (!inf || inf.liquid || !matter.exposed(at.x, at.y, at.z)) continue;
        const drift = 0.7 + 0.6 * hash3(x, y, 911, state.seed);
        for (const s of SHOWN_STATES) {
          const k = content.matterStates[s].snow;
          if (!k) continue;
          const add = Math.round(k * fall * share * secs * drift);
          if (add > 0) matter.set(s, at.x, at.y, at.z, Math.min(255, matter.get(s, at.x, at.y, at.z) + add));
        }
      }
    }
  }
}
