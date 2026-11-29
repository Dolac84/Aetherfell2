import type { Entity, SimContext, SimSystem } from '../../types';
import { TICK_RATE } from '../../types';
import { nightFalls, rainAt } from '../../content';

/** One in-game day lasts this many real seconds. */

/**
 * Sun and moon, drifting wind, thunder, and auroras on clear nights. There is no weather event: the wind carries the
 * clouds (content/skyField), they swell over damp land, and rain falls wherever a storm cell is thick enough
 * (`rainAt`), so a shower is seen coming and the ground stays wet where it passed (`soakAt`). `cloud` and `rain` only say
 * how much cloud and water the air holds; they wander slowly with the wind, so the sky never jumps.
 */
export const weatherSystem: SimSystem = (ctx: SimContext) => {
  const { state, rng } = ctx;
  const w = state.weather;
  const before = w.time;
  const day = ctx.content.rules.day;
  w.time += (state.cheats?.daySpeed ?? 1) / (day.minutes * 60 * TICK_RATE);
  if (w.time >= 1) {
    w.time -= 1;
    w.day++;
  }
  // Nightfall: will tonight have an aurora?
  if (nightFalls(day, before, w.time)) w.aurora = w.cloud < 0.6 && rng.chance(0.5) ? rng.range(0.4, 1) : 0;

  if (--w.nextShift <= 0) {
    w.nextShift = Math.round(rng.range(300, 900) * TICK_RATE);
    // The wind turns and brings air holding more or less water: wetter air grows more cloud, and its storm cells rain sooner.
    w.rainTarget = rng.range(0.2, 1);
    const a = rng.range(0, Math.PI * 2);
    const sp = rng.range(0.5, 4 + 7 * w.rainTarget);
    w.windTarget = { x: Math.cos(a) * sp, y: Math.sin(a) * sp };
    ctx.emit({ type: 'weatherShift', rain: w.rainTarget, wind: sp });
  }
  // The wind carries the clouds; everyone's sky is drawn from how far they have come.
  const drift = w.drift ?? { x: 0, y: 0 };
  drift.x += w.wind.x * ctx.dt;
  drift.y += w.wind.y * ctx.dt;
  w.drift = drift;
  const k = 0.0004;
  w.rain += (w.rainTarget - w.rain) * k;
  w.wind.x += (w.windTarget.x - w.wind.x) * k * 2;
  w.wind.y += (w.windTarget.y - w.wind.y) * k * 2;
  const cloudTarget = Math.min(1, w.rainTarget * 0.8 + 0.15);
  w.cloud += (cloudTarget - w.cloud) * k;

  if (w.rain > 0.7 && rng.chance(0.0025)) {
    const players = Object.values(state.players).map((id) => state.entities.get(id)).filter((e): e is Entity => !!e);
    const p = players.length ? rng.pick(players) : null;
    // Thunder rolls only where a storm cell is overhead or close by.
    const stormy = p ? Math.max(rainAt(ctx.content.sky, w, p.pos.x, p.pos.y), rainAt(ctx.content.sky, w, p.pos.x + 1500, p.pos.y), rainAt(ctx.content.sky, w, p.pos.x - 1500, p.pos.y), rainAt(ctx.content.sky, w, p.pos.x, p.pos.y + 1500), rainAt(ctx.content.sky, w, p.pos.x, p.pos.y - 1500)) : 0;
    if (p && stormy > 0.3) ctx.emit({ type: 'thunder', x: p.pos.x + rng.range(-300, 300), y: p.pos.y + rng.range(-300, 300) });
  }
};
