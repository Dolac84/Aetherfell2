// Quests in talk: which jobs a person has put to the party, taking one on and handing it in (pay, guild rank, the goods to the store)
import type { DialogueOption, Entity, Quest, QuestDef, SimContext } from '../../types';
import { addItem, bagOf } from '../../types';
import { fillText, kindCount, sway, takeKind, wardOf } from '../../content';
import { wayTo, questGoal } from '../quests';
import { addPoints, guildOfRole, rankOf } from '../guilds';
import { direction, distanceWords } from './topics';
import { noteHome } from '../homes';

/** The jobs this person has put to travellers, open or taken (known by name and place: they may be remade from the seed). */
function questsOf(ctx: SimContext, npc: Entity): Quest[] {
  const n = npc.npc;
  if (!n) return [];
  return ctx.state.quests.filter((q) => (q.state === 'offered' || q.state === 'active') && ((q.giverName === n.name && q.targetLocation === n.locationId) || q.id === n.questId));
}

const rowOf = (ctx: SimContext, q: Quest): QuestDef | undefined => (q.job ? ctx.content.quests[q.job] : undefined);

/** What the giver says of it: the kin of the one it is about in their own words. */
const wordsOf = (ctx: SimContext, q: Quest): Pick<QuestDef, 'offer' | 'ask' | 'thanks'> | undefined => (q.kin ? rowOf(ctx, q)?.kin : undefined) ?? rowOf(ctx, q);
const kinWords = (ctx: SimContext, q: Quest): Record<string, string> => (q.kin ? { dead: q.kin.dead, kin: ctx.content.talk.family.bereft[q.kin.as] } : {});

/** A guild's own job is for its members of the rank it names. */
function mayTake(ctx: SimContext, q: Quest, pl: Entity | undefined): boolean {
  const d = rowOf(ctx, q);
  return !d?.guild || rankOf(ctx.content.guilds[d.guild], pl, d.guild) >= (d.rank ?? 0);
}

/** Is the job done, as far as this traveller can show? (A fetch needs the goods in their own bag.) */
function questReady(ctx: SimContext, q: Quest, pl: Entity | undefined): boolean {
  if (q.state !== 'active') return false;
  if (q.kind === 'fetch') return !!pl?.player && kindCount(ctx.content, bagOf(pl), q.targetKind) >= q.needed;
  return q.progress >= q.needed;
}

export function questOptions(ctx: SimContext, npc: Entity, pl?: Entity): DialogueOption[] {
  const out: DialogueOption[] = [];
  for (const q of questsOf(ctx, npc)) {
    const arg = String(q.id);
    if (q.state === 'offered' && mayTake(ctx, q, pl)) out.push({ label: wordsOf(ctx, q)?.offer ?? 'Any work for me?', action: 'quest', arg });
    if (questReady(ctx, q, pl)) out.push({ label: fillText(rowOf(ctx, q)?.turnIn ?? 'It is done.', { by: q.targetKind }), action: 'turnIn', arg });
  }
  return out;
}

const chosen = (ctx: SimContext, npc: Entity, arg: string | undefined): Quest | undefined => {
  const all = questsOf(ctx, npc);
  return arg === undefined ? all[all.length - 1] : all.find((q) => String(q.id) === arg);
};

/** Takes a quest on: what the giver says, and the journal line (who asked, from where, and which way to go). */
export function takeQuest(ctx: SimContext, npc: Entity, arg: string | undefined, pl?: Entity): string | undefined {
  const { state } = ctx;
  const q = chosen(ctx, npc, arg);
  if (!q || q.state !== 'offered' || !mayTake(ctx, q, pl)) return undefined;
  q.state = 'active';
  q.since = state.tick;
  const { goal, plural } = questGoal(ctx, q);
  const land = rowOf(ctx, q)?.from;
  const far = land ? wayTo(ctx, npc.pos, land) : undefined;
  const where = far ? `${distanceWords(ctx, Math.hypot(far.x - npc.pos.x, far.y - npc.pos.y))} to the ${direction(npc.pos, far)}, in ${ctx.content.countries[land ?? '']?.name ?? ''}` : q.at ? `${distanceWords(ctx, Math.hypot(q.at.x - npc.pos.x, q.at.y - npc.pos.y))} to the ${direction(npc.pos, q.at)}${q.realm && ctx.content.realms[q.realm]?.ground !== 'surface' ? ', under the ground' : ''}` : '';
  if (where) q.where = where;
  const home = q.home?.name;
  state.journal.push({ tick: state.tick, day: state.weather.day, text: `Quest accepted: ${q.title}. ${goal}${where ? `, ${where}` : ''}. Asked by ${q.giverName}${home ? ` of ${home}` : ''}.` });
  ctx.emit({ type: 'journal', text: `Quest accepted: ${q.title}.`, moment: 'taken' });
  return fillText(wordsOf(ctx, q)?.ask ?? `${goal} and I will pay {reward} silver.`, { count: q.needed, reward: q.reward, plural, foe: ctx.content.things[q.targetKind]?.name.toLowerCase() ?? '', what: q.what ?? '', by: q.targetKind, where, ...kinWords(ctx, q) });
}

/** Hands a quest in: the reward, their thanks, guild rank and the journal line (fetched goods go to the place's store). */
export function turnInQuest(ctx: SimContext, npc: Entity, pl: Entity, arg: string | undefined): string | undefined {
  const { state } = ctx;
  const q = chosen(ctx, npc, arg);
  if (!q || !questReady(ctx, q, pl)) return undefined;
  if (q.kind === 'fetch') {
    const given = takeKind(ctx.content, bagOf(pl), q.targetKind, q.needed);
    if (npc.npc && given.length) noteHome(ctx, npc, { what: 'stocked', goods: given });
  }
  q.progress = q.needed;
  q.state = 'done';
  // Friends who stand by when it is handed in share the silver evenly; whoever speaks takes what does not split.
  const coin = ctx.content.rules.currency;
  const reach = ctx.content.rules.coop.share;
  const by = [...state.entities.values()].filter((o) => o.player && !o.dead && o !== pl && Math.hypot(o.pos.x - npc.pos.x, o.pos.y - npc.pos.y) <= reach);
  const each = Math.floor(q.reward / (by.length + 1));
  for (const o of by) if (each > 0) addItem(bagOf(o), coin, each);
  addItem(bagOf(pl), coin, q.reward - each * by.length);
  // A townsman's thanks are his own and his town's (its record, below), and spread by word of mouth: not every town's at once.
  const thanks = wardOf(ctx.content, npc)?.thanks ?? 1;
  sway(state.factions, ctx.content.rules.people.remember, npc, pl, 0.3 * thanks);
  const fv = npc.npc ? undefined : state.factions[npc.faction];
  if (fv) fv[pl.faction] = Math.min(1, (fv[pl.faction] ?? 0) + 0.3);
  state.journal.push({ tick: state.tick, day: state.weather.day, text: `Quest complete: ${q.title}. Earned ${q.reward} silver.` });
  ctx.emit({ type: 'journal', text: `Quest complete: ${q.title}.`, moment: 'done' });
  if (pl.actor) pl.actor.sheet.skills.charisma.xp += 10;
  // Work done for one of a guild's own raises a member in it.
  const gid = guildOfRole(ctx, npc.npc?.role);
  const g = gid ? ctx.content.guilds[gid] : undefined;
  if (gid && g) addPoints(ctx, pl, gid, (g.per * q.reward) / 10);
  if (npc.npc) noteHome(ctx, npc, { what: 'helped', by: pl.player?.name ?? 'A traveller', ...(thanks === 1 ? {} : { much: thanks }) });
  // All the kin of the one it was about remember it, not only whoever asked.
  const regard = rowOf(ctx, q)?.kin?.regard;
  if (q.kin && regard) for (const o of state.entities.values()) if (o.npc && !o.dead && o.npc.locationId === npc.npc?.locationId && q.kin.seats.includes(o.npc.seat ?? -1)) sway(state.factions, ctx.content.rules.people.remember, o, pl, regard);
  return fillText(wordsOf(ctx, q)?.thanks ?? 'You have our thanks.', { by: q.targetKind, ...kinWords(ctx, q) });
}
