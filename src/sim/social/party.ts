// Hiring townsfolk into the party for a wage, paying them at dawn, how many one traveller can lead, and letting them go again
import { know, markScore } from '../scoreMarks';
import type { Content, DialogueOption, Entity, ItemId, SimContext } from '../../types';
import { addItem, bagOf, bareKind, countItem, plainest, removeItem } from '../../types';
import { fillText, isFollower, itemDef, sway, thingDef } from '../../content';
import { hold, putOn } from '../rpg/gearHandling';
import { asked, isHandOf, regard } from '../stances';
import { bindTo, move, restage, unbind } from './bonds';
import { witness } from './news';

/**
 * Joining the party is only a change of side: a hired hand takes the travellers' faction, and their brain's
 * `follow` behaviour does the rest (goes with them, fights what threatens them). Their bag and body are
 * the same as any creature's, so a traveller can open them like a store and dress them on the paperdoll.
 * The wage comes from the person's own sheet (a skilled hand costs more), and the town they leave talks of it.
 */
export function partyOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  const words = ctx.content.talk.party;
  if (!npc.ai) return [];
  if (!isFollower(ctx.content, npc)) return [{ label: fillText(words.hire, { fee: hireFee(ctx, npc, pl) }), action: 'hire' }];
  // Only whoever they walk with has the say over their gear and whether they stay.
  return isHandOf(ctx, npc, pl) || !npc.bond ? [...postOptions(ctx, npc, pl), { label: words.gear, action: 'gear' }, { label: words.dismiss, action: 'dismiss' }] : postOptions(ctx, npc, pl);
}

/** Telling a follower to wait where they stand (crouched, you tell them to hide there), or to come along again. */
export function postOptions(ctx: SimContext, e: Entity, pl: Entity): DialogueOption[] {
  const words = ctx.content.talk.party;
  return [e.ai?.post ? { label: words.come, action: 'come' } : { label: pl.actor?.crouch ? words.hide : words.wait, action: 'wait' }];
}

const nameOf = (ctx: SimContext, e: Entity): string => e.npc?.name ?? e.called ?? thingDef(ctx.content, e.def).name;

/** Does it, and marks the spot for the traveller who said so (a friend may call them along again). */
export function postChoice(ctx: SimContext, e: Entity, pl: Entity, action: 'wait' | 'come'): string {
  const words = ctx.content.talk.party;
  if (!e.ai || !isFollower(ctx.content, e)) return '';
  unpost(ctx, e);
  e.ai.think = 0;
  if (action === 'come') return words.comes;
  const low = !!pl.actor?.crouch;
  e.ai.post = { x: e.pos.x, y: e.pos.y, z: e.z, ...(e.aboard !== undefined ? { craft: e.aboard } : {}), ...(low ? { low: true as const } : {}) };
  if (pl.player) (pl.player.waiting ??= []).push({ id: e.id, name: nameOf(ctx, e), realm: ctx.state.realm, x: e.pos.x, y: e.pos.y });
  return low ? words.hides : words.waits;
}

function unpost(ctx: SimContext, e: Entity): void {
  delete e.ai?.post;
  for (const id of Object.values(ctx.state.players)) forget(ctx.state.entities.get(id), e.id);
}

function forget(pl: Entity | undefined, id: number): void {
  const p = pl?.player;
  if (!p?.waiting) return;
  p.waiting = p.waiting.filter((w) => w.id !== id);
  if (!p.waiting.length) delete p.waiting;
}

/** Keeps the marks true: moved with them (a ship's deck), dropped once they follow someone no more, told of if they died. */
function keepPosts(ctx: SimContext): void {
  const { state, content } = ctx;
  for (const id of Object.values(state.players)) {
    const pl = state.entities.get(id);
    for (const w of [...(pl?.player?.waiting ?? [])]) {
      if (w.realm !== state.realm) continue;
      const e = state.entities.get(w.id);
      if (e?.ai?.post && !e.dead && isFollower(content, e)) {
        if (e.ai.post.craft !== undefined) [w.x, w.y] = [e.pos.x, e.pos.y];
        continue;
      }
      if (!e && [...state.asleep.values()].some((l) => l.some((o) => o.id === w.id))) continue;
      forget(pl, w.id);
      if (e && !e.dead) continue;
      const text = fillText(content.talk.party.lost, { name: w.name });
      state.journal.push({ tick: state.tick, day: state.weather.day, text });
      ctx.emit({ type: 'journal', text, moment: 'left' });
    }
  }
}

/** A day's pay for this person: more for every skill level they have past the first. */
export function wageOf(ctx: SimContext, npc: Entity): number {
  const H = ctx.content.rules.hire;
  const levels = Object.values(npc.actor?.sheet.skills ?? {}).reduce((n, s) => n + Math.max(0, s.level - 1), 0);
  return Math.round(H.base + levels * H.perLevel);
}

/** Silver asked to join: `days` wages up front, less the warmer they are toward you. */
export function hireFee(ctx: SimContext, npc: Entity, pl: Entity): number {
  const H = ctx.content.rules.hire;
  const warm = Math.max(-1, Math.min(1, regard(ctx, npc, pl)));
  return Math.max(1, Math.round(wageOf(ctx, npc) * H.days * (1 - warm * H.regard)));
}

/** How many hands this traveller can lead: a few, and more the more they are listened to. */
function leads(ctx: SimContext, pl: Entity): number {
  const H = ctx.content.rules.hire;
  return H.most + Math.floor(((pl.actor?.sheet.skills.charisma.level ?? 1) - 1) / H.perCharisma);
}

/** How many are in this traveller's pay, those told to wait somewhere far off (asleep) as well. */
function handsOf(ctx: SimContext, by: string): number {
  let n = 0;
  for (const o of [...ctx.state.entities.values(), ...[...ctx.state.asleep.values()].flat()]) if (!o.dead && o.npc?.hired?.by === by && isFollower(ctx.content, o)) n++;
  return n;
}

/** The words a hand in your pay opens with: their wage, and what you owe them. */
export function handWords(ctx: SimContext, npc: Entity): string {
  const h = npc.npc?.hired;
  const words = ctx.content.talk.party;
  if (!h) return '';
  const post = npc.ai?.post ? `${words.waiting} ` : '';
  return `${post}${h.owed > 0 ? fillText(words.owed, { days: h.owed }) : fillText(words.wage, { wage: h.wage })}`;
}

/** Does what a party option asks. Returns what the person says, or null when talk should end (their gear is opened). */
export function partyChoice(ctx: SimContext, npc: Entity, pl: Entity, action: 'hire' | 'dismiss' | 'gear'): string | null {
  const { content, state } = ctx;
  const words = content.talk.party;
  const name = npc.npc?.name ?? 'A stranger';
  if (action === 'gear') {
    if (!isFollower(content, npc)) return '';
    ctx.emit({ type: 'storeOpened', player: pl.id, entity: npc.id });
    return null;
  }
  if (action === 'dismiss') {
    if (!isFollower(content, npc)) return '';
    const back = takeBack(ctx, npc, pl);
    letGo(ctx, npc, fillText(words.parted, { name }));
    return words[back];
  }
  if (isFollower(content, npc) || !pl.player) return '';
  const no = asked(ctx, npc, pl, 'hire');
  if (no) return no;
  if (handsOf(ctx, pl.player.peerId) >= leads(ctx, pl)) return words.full;
  const fee = hireFee(ctx, npc, pl);
  if (!removeItem(bagOf(pl), content.rules.currency, fee)) return fillText(words.broke, { fee });
  if (npc.npc) {
    npc.npc.dealt = true;
    npc.npc.hired = { by: pl.player.peerId, wage: wageOf(ctx, npc), paid: state.weather.day, owed: 0, own: gearOn(content, npc) };
  }
  bindTo(ctx, npc, pl);
  // The town sees one of its own walk off with you: it becomes news there, and their work stands undone.
  witness(ctx, 'hired', pl, npc);
  state.journal.push({ tick: state.tick, day: state.weather.day, text: `${name} joined the party for ${fee} silver.` });
  ctx.emit({ type: 'journal', text: `${name} joined the party.`, moment: 'joined' });
  return fillText(words.joined, { fee });
}

/** The arms and clothes someone has on, by plain kind (a torch burns down and is nobody's to give back). */
function gearOn(c: Content, e: Entity): ItemId[] {
  return [...(e.actor?.weapon ? [e.actor.weapon] : []), ...(e.actor?.sheathed ? [e.actor.sheathed] : []), ...Object.values(e.worn ?? {})].filter((id) => !itemDef(c, id)?.burns).map(bareKind);
}

/**
 * Parting, a hand wants back what you took of the arms and clothes they came with (what broke or was lost in a fight is
 * nobody's fault): what you carry of it goes back on them if you are `near`. The rest is theft from one of the town's
 * own, and is told and dealt with as any other.
 */
export function takeBack(ctx: SimContext, npc: Entity, pl: Entity, near = true): 'left' | 'mine' | 'robbed' {
  let out: 'left' | 'mine' | 'robbed' = 'left';
  for (const id of npc.npc?.hired?.took ?? []) {
    const got = near ? plainest(bagOf(pl), id)?.id : undefined;
    if (got && removeItem(bagOf(pl), got, 1)) {
      addItem(bagOf(npc), got, 1);
      if (itemDef(ctx.content, got)?.armour) putOn(ctx, npc, got);
      else if (npc.actor && !npc.actor.weapon) hold(ctx, npc, got);
      if (out === 'left') out = 'mine';
    } else {
      out = 'robbed';
      sway(ctx.state.factions, ctx.content.rules.people.remember, npc, pl, -ctx.content.rules.hire.sour);
      if (npc.site !== undefined) ctx.emit({ type: 'took', entity: pl.id, place: npc.site, item: id, count: 1, x: npc.pos.x, y: npc.pos.y, z: npc.z });
    }
  }
  return out;
}

/** Out of the party, whatever the reason: back to their own side, with a line of it for the journal. */
export function letGo(ctx: SimContext, npc: Entity, line: string): void {
  unbind(ctx, npc);
  unpost(ctx, npc);
  if (npc.npc) delete npc.npc.hired;
  ctx.state.journal.push({ tick: ctx.state.tick, day: ctx.state.weather.day, text: line });
  ctx.emit({ type: 'journal', text: line, moment: 'left' });
}

/**
 * Each dawn a hand is paid a day's wage from the purse of whoever hired them (another traveller's if theirs is short).
 * Unpaid, they grumble aloud and think less of you; after `unpaid` dawns they go home, and say why when they get there.
 */
export function payHands(ctx: SimContext): void {
  const { state, content } = ctx;
  if (state.tick % 20 !== 0) return;
  keepPosts(ctx);
  const H = content.rules.hire;
  const words = content.talk.party;
  const coin = content.rules.currency;
  for (const npc of state.entities.values()) {
    const h = npc.npc?.hired;
    if (!h || npc.dead) continue;
    if (!isFollower(content, npc)) {
      delete npc.npc?.hired;
      continue;
    }
    if (h.paid >= state.weather.day) continue;
    // Left waiting in another world, the days there count too.
    const days = state.weather.day - h.paid;
    const due = h.wage * days;
    h.paid = state.weather.day;
    const hirer = state.entities.get(state.players[h.by] ?? -1);
    const payer = [hirer, ...Object.values(state.players).map((id) => state.entities.get(id))].find((p) => p?.player && countItem(bagOf(p), coin) >= due);
    const name = npc.npc?.name ?? 'Your hand';
    if (payer && removeItem(bagOf(payer), coin, due)) {
      h.owed = 0;
      if (hirer) {
        move(ctx, npc, hirer, content.stances.hands.paid);
        restage(ctx, npc, hirer);
      }
      ctx.emit({ type: 'notice', player: payer.id, text: fillText(words.paid, { name, wage: due }) });
      continue;
    }
    h.owed += days;
    if (hirer) {
      move(ctx, npc, hirer, -H.sour);
      if (npc.bond) npc.bond.why ??= { id: 'unpaid' };
      restage(ctx, npc, hirer);
    }
    const lines = h.owed >= H.unpaid ? words.quit : words.grumble;
    ctx.emit({ type: 'say', speaker: npc.id, text: lines[ctx.rng.int(lines.length)] ?? '' });
    if (h.owed < H.unpaid) continue;
    // They carry the story home: the town hears who worked them for nothing.
    witness(ctx, 'unpaid', hirer ?? npc, npc);
    if (hirer) takeBack(ctx, npc, hirer, Math.hypot(hirer.pos.x - npc.pos.x, hirer.pos.y - npc.pos.y) < H.reach);
    letGo(ctx, npc, `${name} left the party, unpaid.`);
    if (hirer && markScore(ctx, npc, hirer, content.scores.unpaid)) know(ctx, hirer, npc);
  }
}
