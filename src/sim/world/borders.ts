// Crossing between countries: what a traveller is told and writes down on coming well into one or back out, and the ones with them having their say
import type { Entity, SimContext } from '../../types';
import { countryOf } from './countries';

/** How often (ticks) each traveller's country is looked at. */
const EVERY = 20;

/** Notes each traveller's country as they walk (`player.land`), and what they have been to (`player.lands`). */
export function crossBorders(ctx: SimContext, players: readonly Entity[]): void {
  const { state, content } = ctx;
  if (state.tick % EVERY !== 0 || content.realms[state.realm]?.ground !== 'surface') return;
  for (const e of players) {
    const p = e.player;
    if (!p) continue;
    const now = countryOf(state.seed, e.pos.x, e.pos.y);
    if (now === p.land) continue;
    const was = content.countries[p.land ?? ''];
    const def = content.countries[now ?? ''];
    if (now === undefined) delete p.land;
    else p.land = now;
    const text = def?.enter ?? was?.leave;
    if (text) ctx.emit({ type: 'notice', player: e.id, text });
    ctx.emit({ type: 'border', player: e.id, land: now ?? null, x: e.pos.x, y: e.pos.y });
    if (now === undefined || !def || p.lands?.includes(now)) continue;
    // The first time is worth a page of the journal, and teaches a little of the world.
    (p.lands ??= []).push(now);
    state.journal.push({ tick: state.tick, day: state.weather.day, text: `Came to ${def.name}. ${def.about}` });
    ctx.emit({ type: 'discovered', locationId: -1, name: def.name, x: e.pos.x, y: e.pos.y });
  }
}
