// Guild membership: a traveller's rank in each guild, points won and lost, and how a member's fellows take them
import type { Entity, GuildDef, Moment, SimContext } from '../types';
import { fillText, guildRank } from '../content';

/** Their rank in a guild (0 = its first), or -1 when not a member. */
export function rankOf(g: GuildDef | undefined, pl: Entity | undefined, id: string): number {
  const pts = pl?.player?.guilds?.[id];
  return !g || pts === undefined ? -1 : guildRank(g, pts);
}

/** The guild a job belongs to (the first listing it), if any. */
export function guildOfRole(ctx: SimContext, role: string | undefined): string | undefined {
  if (!role) return undefined;
  return Object.entries(ctx.content.guilds).find(([, g]) => g.roles.includes(role))?.[0];
}

/** How much warmer this person is to a traveller who shares their guild: `regard` a rank, counting the first. */
export function fellowWarmth(ctx: SimContext, npc: Entity, pl: Entity): number {
  const id = guildOfRole(ctx, npc.npc?.role);
  const g = id ? ctx.content.guilds[id] : undefined;
  const r = id ? rankOf(g, pl, id) : -1;
  return g && r >= 0 ? g.regard * (r + 1) : 0;
}

/** Share off what this person asks a traveller of their own guild for a kind of paid work (0..1). */
export function perkOf(ctx: SimContext, npc: Entity, pl: Entity, kind: keyof NonNullable<GuildDef['perks']>): number {
  const id = guildOfRole(ctx, npc.npc?.role);
  const g = id ? ctx.content.guilds[id] : undefined;
  return g?.perks?.[kind]?.[id ? rankOf(g, pl, id) : -1] ?? 0;
}

/** Points won (a job done) or lost (a deed against it); the journal says when the rank moves, and below 0 they are out. */
export function addPoints(ctx: SimContext, pl: Entity, id: string, d: number): void {
  const g = ctx.content.guilds[id];
  const p = pl.player;
  if (!g || !p?.guilds || p.guilds[id] === undefined || d === 0) return;
  const before = rankOf(g, pl, id);
  p.guilds[id] = Math.round(((p.guilds[id] ?? 0) + d) * 10) / 10;
  let text = '';
  let moment: Moment = 'castOut';
  if ((p.guilds[id] ?? 0) < 0) {
    delete p.guilds[id];
    text = `${p.name} was thrown out of ${g.name}.`;
  } else {
    const after = rankOf(g, pl, id);
    if (after > before) moment = 'raised';
    if (after !== before) text = `${p.name} is now ${g.ranks[after]?.title ?? ''} of ${g.name}.${after > before && g.ranks[after]?.gives ? ` ${g.ranks[after]?.gives ?? ''}` : ''}`;
  }
  if (!text) return;
  ctx.state.journal.push({ tick: ctx.state.tick, day: ctx.state.weather.day, text });
  ctx.emit({ type: 'journal', text, moment });
}

const playersNamed = (ctx: SimContext, name: string): Entity[] =>
  Object.values(ctx.state.players).map((id) => ctx.state.entities.get(id)).filter((e): e is Entity => e?.player?.name === name);

/** A deed judged on a traveller (a town-record row with `by`) costs them in every guild that takes it against it. */
export function deedAgainst(ctx: SimContext, what: string, by: string): void {
  for (const pl of playersNamed(ctx, by)) for (const [gid, g] of Object.entries(ctx.content.guilds)) {
    const d = g.against[what];
    if (d) addPoints(ctx, pl, gid, -d);
  }
}

/** The share of a fine the law forgives this traveller: the best `pardon` x (rank + 1) of their guilds. */
export function pardonOf(ctx: SimContext, by: string): number {
  let best = 0;
  for (const pl of playersNamed(ctx, by)) for (const [gid, g] of Object.entries(ctx.content.guilds)) {
    const r = rankOf(g, pl, gid);
    if (r >= 0 && g.pardon) best = Math.max(best, Math.min(0.9, g.pardon * (r + 1)));
  }
  return best;
}

/** How a member is greeted by a fellow: "Sergeant Ada." (empty when they share no guild). */
export function rankGreeting(ctx: SimContext, npc: Entity, pl: Entity): string {
  const id = guildOfRole(ctx, npc.npc?.role);
  const g = id ? ctx.content.guilds[id] : undefined;
  const r = id ? rankOf(g, pl, id) : -1;
  if (!g || r < 0) return '';
  return fillText(g.words.greet, { rank: g.ranks[r]?.title ?? '', name: pl.player?.name ?? '' });
}
