import { GROUND_Z, SHOWN_STATES, type SimContext, unpackSpot } from '../../types';
import { ignite } from './spotEffects';
import { THAWS } from '../../content/matterStates';

/**
 * Temperature of matter: one number per spot (ground tile or 3D cell), degrees above or below its surroundings, kept only
 * while it is not 0 (`ctx.matter` field `temp`, numbers in `rules.temperature`). Heat and cold never name a source: a
 * torch, a fire bolt, a burning neighbour or a frost rune only add or take degrees, and the spot reacts by its own state.
 * Heat melts frost and boils off damp before it warms; warm enough, fuel burns; cold enough, water and damp freeze.
 */

/** Adds `degrees` (negative = cold) to a spot, then lets it react. */
export function warm(ctx: SimContext, x: number, y: number, z: number, degrees: number, by?: number, lit?: number): void {
  const { matter } = ctx;
  const inf = matter.info(x, y, z);
  if (!inf) return;
  const rule = ctx.content.rules.temperature;
  let d = degrees;
  let t = matter.get('temp', x, y, z);
  if (d > 0) {
    // Heat first lifts a cold spot back to its surroundings, then melts its frost and dries its damp; the rest warms it.
    if (t < 0) {
      const up = Math.min(-t, d);
      t += up;
      d -= up;
    }
    const frozen = frozenIn(ctx, x, y, z);
    if (frozen > 0) {
      const m = Math.min(frozen, d * rule.meltPerDegree);
      thawSpot(ctx, x, y, z, m);
      d -= m / rule.meltPerDegree;
    }
    const wet = inf.liquid ? 0 : matter.get('wet', x, y, z);
    if (wet > 0 && d > 0) {
      const m = Math.min(wet, d * rule.dryPerDegree);
      matter.set('wet', x, y, z, Math.round(wet - m));
      d -= m / rule.dryPerDegree;
    }
  }
  matter.set('temp', x, y, z, Math.max(-rule.limit, Math.min(rule.limit, Math.round(t + d))));
  settle(ctx, x, y, z, by, lit);
}

/** What a spot does at its temperature: burn, freeze, or thaw back. */
function settle(ctx: SimContext, x: number, y: number, z: number, by?: number, lit?: number): void {
  const { matter } = ctx;
  const inf = matter.info(x, y, z);
  if (!inf) return;
  const rule = ctx.content.rules.temperature;
  const t = matter.get('temp', x, y, z);
  if (t >= rule.burns) ignite(ctx, x, y, z, 1, by, by ?? lit);
  if (t <= rule.freezes) {
    // Water turns to ice (a material you can walk on); anything else keeps its material and the films on it freeze over it.
    const swap = inf.freezesInto !== undefined;
    if (swap) matter.setKind(x, y, z, inf.freezesInto);
    if (freezeFilms(ctx, x, y, z) || swap) ctx.emit({ type: 'froze', x, y, z });
    return;
  }
  if (t < rule.thaws) return;
  if (frozenIn(ctx, x, y, z) > 0) thawSpot(ctx, x, y, z, ctx.content.rules.frost.fade);
  if (inf.meltsInto !== undefined && !(t <= 0 && holds(ctx, x, y, z))) melt(ctx, x, y, z);
}

/** The season's own ice stays until something warms it, however mild the last chill grew. */
const holds = (ctx: SimContext, x: number, y: number, z: number): boolean => z === GROUND_Z && ctx.tiles.ice(x, y) > 0;

/** Warm and cold spots settle back toward their surroundings, reacting as they pass each mark. */
export function settleTemperatures(ctx: SimContext): void {
  const { state, matter } = ctx;
  const rule = ctx.content.rules.temperature;
  if (state.temp.size === 0 || state.tick % rule.every !== 0) return;
  for (const key of matter.warm()) {
    const { x, y, z } = unpackSpot(key);
    // Far from everyone (its ground may not be loaded) a spot only cools or warms by the clock: heat gone is forgotten,
    // a cold spot waits at 0 to thaw what it froze once someone comes back.
    if (!ctx.awake(x, y)) {
      const t = state.temp.get(key) ?? 0;
      if (t > 0 && t <= rule.relax) state.temp.delete(key);
      else if (t !== 0) state.temp.set(key, t > 0 ? t - rule.relax : Math.min(0, t + rule.relax));
      continue;
    }
    if (!matter.info(x, y, z)) {
      state.temp.delete(key);
      continue;
    }
    const t = matter.get('temp', x, y, z);
    const next = t > 0 ? Math.max(0, t - rule.relax) : Math.min(0, t + rule.relax);
    // Keep the spot (at 0) while it still has frost or ice to give back.
    state.temp.set(key, next);
    settle(ctx, x, y, z);
    if (next === 0 && frozenIn(ctx, x, y, z) === 0 && (matter.info(x, y, z)?.meltsInto === undefined || holds(ctx, x, y, z))) state.temp.delete(key);
  }
}

/** Ice (a material) melts back into what it froze from. */
export function melt(ctx: SimContext, x: number, y: number, z: number = GROUND_Z): void {
  const into = ctx.matter.info(x, y, z)?.meltsInto;
  if (into !== undefined) ctx.matter.setKind(x, y, z, into);
  ctx.emit({ type: 'thawed', x, y, z });
}

/** How much frozen film (frost, red ice…) a spot holds. */
function frozenIn(ctx: SimContext, x: number, y: number, z: number): number {
  let n = 0;
  for (const [frozen] of THAWS) n += ctx.matter.get(frozen, x, y, z);
  return n;
}

/**
 * Every film on a spot that freezes (`freezes` in content/matterStates.ts) and is deep enough turns into its frozen state.
 * A film that rain adds to counts the weather's wetness too, except on water and ice (there the water is the stuff itself).
 */
function freezeFilms(ctx: SimContext, x: number, y: number, z: number): boolean {
  const { matter } = ctx;
  const inf = matter.info(x, y, z);
  const open = inf && !inf.liquid && inf.meltsInto === undefined;
  const weather = open ? matter.wetness(x, y, z) - matter.get('wet', x, y, z) - matter.get('frost', x, y, z) - matter.get('snow', x, y, z) : 0;
  let froze = false;
  for (const s of SHOWN_STATES) {
    const look = ctx.content.matterStates[s];
    if (!look.freezes) continue;
    const have = matter.get(s, x, y, z) + weather * (look.rain ?? 0);
    if (have < ctx.content.rules.frost.wetNeeded) continue;
    matter.set(look.freezes, x, y, z, Math.min(255, matter.get(look.freezes, x, y, z) + have));
    matter.set(s, x, y, z, 0);
    froze = true;
  }
  return froze;
}

/** Up to `amount` of each frozen film on a spot thaws back into what it froze from; the stuff beneath was never changed. */
export function thawSpot(ctx: SimContext, x: number, y: number, z: number, amount: number): void {
  const { matter } = ctx;
  const liquid = !!matter.info(x, y, z)?.liquid;
  let left = 0;
  for (const [frozen, s] of THAWS) {
    const f = matter.get(frozen, x, y, z);
    if (f <= 0) continue;
    const d = Math.round(Math.min(f, amount));
    matter.set(frozen, x, y, z, f - d);
    // Melt on open water joins it, unless it is a film that lies on water (blood).
    if (!liquid || ctx.content.matterStates[s].stain) matter.set(s, x, y, z, Math.min(255, matter.get(s, x, y, z) + d));
    left += f - d;
  }
  if (left > 0) return;
  ctx.emit({ type: 'thawed', x, y, z });
}
