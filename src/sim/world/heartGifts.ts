// Stepping in and out of a heart's reach, told and heard, and the morning a green heart gives its harvest back (types/defs/hearts.ts)
import type { Entity, Heart, SimContext } from '../../types';
import { unpackKey } from '../../types';
import { giftAt, heartActs, heartDef, heartsAt, ripeOf } from '../hearts';

/** Ticks between looks; metres past the edge before you have left; ticks before its words are said to you again (ten minutes). */
const LOOK = 10;
const SLACK = 3;
const AGAIN = 12000;
/** Regrown things that glint at dawn: at most this many, within this far (m) of a traveller. */
const GLINTS = 24;
const SEEN = 60;

/** Kept outside the world: who stands in which reach is found again after a load. */
export function heartGifts(): (ctx: SimContext, players: readonly Entity[]) => void {
  const felt = new Map<number, Set<Heart>>();
  const said = new Map<string, number>();
  let morning: number | null = null;
  return (ctx, players) => {
    const { state, content } = ctx;
    if (state.tick % LOOK !== 0) return;
    for (const p of players) {
      if (!p.player) continue;
      const was = felt.get(p.id);
      const near = heartsAt(state, content, p.pos.x, p.pos.y);
      const now = new Set([...near, ...(was ? heartsAt(state, content, p.pos.x, p.pos.y, SLACK).filter((h) => was.has(h)) : [])]);
      felt.set(p.id, now);
      if (!was) continue;
      const cue = (h: Heart, act: 'enter' | 'leave'): void => {
        const def = heartDef(content, h);
        ctx.emit({ type: 'heart', thing: h.thing, act, entity: p.id, x: p.pos.x, y: p.pos.y, z: p.z + 1 });
        // What is being set down or carried off has its own words (world/hearts.ts), and going to and fro over the edge says it once.
        const key = `${p.id}:${act}:${h.thing}`;
        if (!def || h.told?.at === state.tick || state.tick < (said.get(key) ?? 0)) return;
        said.set(key, state.tick + AGAIN);
        ctx.emit({ type: 'notice', player: p.id, text: def[act] });
      };
      for (const h of now) if (!was.has(h)) cue(h, 'enter');
      for (const h of was) if (!now.has(h)) cue(h, 'leave');
    }
    for (const id of felt.keys()) if (!players.some((p) => p.id === id)) felt.delete(id);
    const day = Math.floor(state.weather.day + state.weather.time - content.rules.day.sunrise);
    if (morning !== null && day > morning) regrow(ctx, players);
    morning = day;
  };
}

/** Everything cut in a green heart's reach stands ripe: at once where the land is about, and as soon as anyone comes near elsewhere. */
function regrow(ctx: SimContext, players: readonly Entity[]): void {
  const { state, content, tiles } = ctx;
  const told = new Set<Entity>();
  let glints = 0;
  for (const key of [...state.later.keys()]) {
    const { x, y } = unpackKey(key);
    const g = giftAt(state, content, x + 0.5, y + 0.5, 'regrow');
    if (!g) continue;
    if (!tiles.loaded(x, y)) {
      state.later.set(key, state.tick);
      continue;
    }
    const ripe = ripeOf(content, tiles.kind(x, y));
    if (ripe === null || ripe === tiles.kind(x, y) || tiles.fire(x, y) > 0) continue;
    tiles.setKind(x, y, ripe);
    const by = players.filter((p) => Math.hypot(p.pos.x - x, p.pos.y - y) < SEEN);
    if (by.length && glints++ < GLINTS) heartActs(ctx, g.of, { x: x + 0.5, y: y + 0.5, z: tiles.ground(x + 0.5, y + 0.5) + 0.8 });
    for (const p of by) {
      if (!told.has(p)) ctx.emit({ type: 'notice', player: p.id, text: g.gives });
      told.add(p);
    }
  }
}
