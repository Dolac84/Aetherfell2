// Joining a guild in talk: a member of it takes a traveller in once their name stands well enough here and the fee is paid
import type { DialogueOption, Entity, SimContext } from '../../types';
import { bagOf, countItem, removeItem, standingOf } from '../../types';
import { fillText } from '../../content';
import { guildOfRole } from '../guilds';
import { homeBook, noteHome } from '../homes';

export function guildOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  const id = guildOfRole(ctx, npc.npc?.role);
  const g = id ? ctx.content.guilds[id] : undefined;
  if (!id || !g || pl.player?.guilds?.[id] !== undefined) return [];
  return [{ label: g.words.ask, action: 'join', arg: id }];
}

/** Their answer to an ask to join: taken in (the fee goes into the place's store), or why not yet. */
export function joinGuild(ctx: SimContext, npc: Entity, pl: Entity, arg: string | undefined): string {
  const { state, content } = ctx;
  const g = arg ? content.guilds[arg] : undefined;
  const p = pl.player;
  if (!arg || !g || !p || !npc.npc || guildOfRole(ctx, npc.npc.role) !== arg) return '';
  const name = { name: p.name, fee: g.join.fee };
  if (standingOf(homeBook(state, content, npc), p.name) < g.join.standing) return fillText(g.words.low, name);
  const coin = content.rules.currency;
  if (countItem(bagOf(pl), coin) < g.join.fee) return fillText(g.words.poor, name);
  if (g.join.fee > 0) {
    removeItem(bagOf(pl), coin, g.join.fee);
    noteHome(ctx, npc, { what: 'stocked', goods: [{ id: coin, count: g.join.fee }] });
  }
  (p.guilds ??= {})[arg] = 0;
  const text = `${p.name} joined ${g.name} as ${g.ranks[0]?.title ?? 'a member'}.`;
  state.journal.push({ tick: state.tick, day: state.weather.day, text });
  ctx.emit({ type: 'journal', text, moment: 'raised' });
  return fillText(g.words.yes, name);
}
