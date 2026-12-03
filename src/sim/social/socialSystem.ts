import type { DialogueOption, DialogueView, Entity, Quest, RoleDef, SimContext, SimSystem } from '../../types';
import { bagOf, addItem, countItem, removeItem } from '../../types';
import { answer, direction, distanceWords, submenu } from './topics';
import { partyChoice, partyOptions } from './party';
import { KEEPERS, dayPart, fillText, isNight, itemDef, keptDoorNear, mended, pluralName, rainAt, siteBaseName, thingDef } from '../../content';

/**
 * Conversation: greetings that depend on the hour and on what the party has done, rumours that
 * point at real undiscovered places, quests, and simple trade. What each villager says, sells and
 * asks of you comes from their role in content/roles.ts; what they say about a place from its site.
 */

function roleOf(ctx: SimContext, npc: Entity): RoleDef | undefined {
  return npc.npc ? ctx.content.roles[npc.npc.role] : undefined;
}
export const socialSystem: SimSystem = (ctx: SimContext) => {
  const { state } = ctx;

  for (const u of state.queues.use) {
    if (u.entity === null) continue;
    const npc = state.entities.get(u.entity);
    const pl = state.entities.get(u.player);
    if (!npc?.npc || npc.dead || !pl?.player) continue;
    const mood = folkMood(ctx, npc);
    if (mood < -0.5) {
      ctx.emit({ type: 'say', speaker: npc.id, text: 'Keep away from me, murderer!' });
      continue;
    }
    pl.player.dialogue = openDialogue(ctx, npc, pl);
    if (npc.ai) {
      npc.ai.mode = 'idle';
      npc.ai.think = 80;
    }
    npc.angle = Math.atan2(pl.pos.y - npc.pos.y, pl.pos.x - npc.pos.x);
  }

  for (const id of Object.values(state.players)) {
    const pl = state.entities.get(id);
    const p = pl?.player;
    if (!pl || !p?.dialogue) continue;
    const npc = state.entities.get(p.dialogue.speaker);
    if (!npc || npc.dead || Math.hypot(npc.pos.x - pl.pos.x, npc.pos.y - pl.pos.y) > 4.5) {
      p.dialogue = null;
      continue;
    }
    if (npc.ai) npc.ai.think = Math.max(npc.ai.think, 10);
    const c = p.input.choice;
    if (c === null) continue;
    const opt = p.dialogue.options[c];
    if (!opt) continue;
    p.dialogue = choose(ctx, npc, pl, opt);
  }
};

const GREETINGS = {
  night: 'You are up late, stranger.',
  morning: 'Morning to you.',
  afternoon: 'Good day.',
  evening: 'Evening, traveller.',
} as const;

/** A door this keeper keeps (tile `watch`) barred shut for the night, by them or at one of their routine spots. */
function barredNear(ctx: SimContext, npc: Entity): readonly [number, number, number] | null {
  const n = npc.npc;
  if (!n || !KEEPERS.has(n.role) || !isNight(ctx.content.rules.day, ctx.state.weather.time)) return null;
  for (const s of [npc.pos, ...Object.values(n.haunts)]) {
    const z = s === npc.pos ? Math.floor(npc.z) : Math.floor(ctx.tiles.ground(s.x, s.y));
    const d = keptDoorNear(ctx.matter, s.x, s.y, z, 6, n.role, false);
    if (d) return d;
  }
  return null;
}

/** How this person's people feel about the party (-1..1). */
function folkMood(ctx: SimContext, npc: Entity): number {
  const f = ctx.content.rules.factions;
  return ctx.state.factions[npc.faction]?.[f.player] ?? ctx.state.factions[f.folk]?.[f.player] ?? 0;
}

function greeting(ctx: SimContext, npc: Entity): string {
  const t = ctx.state.weather.time;
  const n = npc.npc;
  const rain = rainAt(ctx.content.sky, ctx.state.weather, npc.pos.x, npc.pos.y) > 0.3;
  const hour = GREETINGS[dayPart(ctx.content.rules.day, t)];
  const flavour = rain ? ' Foul weather for the road.' : '';
  const mood = folkMood(ctx, npc) > 0.3 ? ' Folk speak well of your party.' : '';
  const role = n ? (ctx.content.roles[n.role]?.greeting ?? '') : '';
  return `${hour}${flavour}${role}${mood}`;
}

/** What a quest asks, in a few words for the journal ("Kill 3 wolves", "Bring 2 wolf pelts"). */
function questGoal(ctx: SimContext, q: Quest): { goal: string; plural: string } {
  if (q.kind === 'cull') {
    const plural = pluralName(thingDef(ctx.content, q.targetKind));
    return { goal: `Kill ${q.needed} ${plural}`, plural };
  }
  if (q.kind === 'fetch') {
    const name = (itemDef(ctx.content, q.targetKind)?.name ?? q.targetKind).toLowerCase();
    const plural = q.needed > 1 && !name.endsWith('s') ? `${name}s` : name;
    return { goal: `Bring ${q.needed} ${plural}`, plural };
  }
  return { goal: `Find ${q.what ?? 'the place'}`, plural: q.what ?? 'the place' };
}

/** Is the job done, as far as this traveller can show? (A fetch needs the goods in their own bag.) */
function questReady(q: Quest, pl: Entity | undefined): boolean {
  if (q.state !== 'active') return false;
  if (q.kind === 'fetch') return !!pl?.player && countItem(bagOf(pl), q.targetKind) >= q.needed;
  return q.progress >= q.needed;
}

function optionsFor(ctx: SimContext, npc: Entity, pl?: Entity): DialogueOption[] {
  const ask = ctx.content.talk.ask;
  const opts: DialogueOption[] = [{ label: ask.where, action: 'where' }, { label: ask.about, action: 'about' }];
  const q = npc.npc?.questId != null ? ctx.state.quests.find((x) => x.id === npc.npc?.questId) : undefined;
  const role = roleOf(ctx, npc);
  if (q?.state === 'offered') opts.push({ label: role?.quest?.offer ?? 'Any work for me?', action: 'quest' });
  if (q && questReady(q, pl)) opts.push({ label: role?.quest?.turnIn ?? 'It is done.', action: 'turnIn' });
  if (role?.trade) opts.push({ label: role.trade.label, action: 'trade' });
  if (barredNear(ctx, npc)) opts.push({ label: ask.watch, action: 'letThrough' });
  opts.push(...partyOptions(ctx, npc, folkMood(ctx, npc)));
  opts.push({ label: ask.farewell, action: 'farewell' });
  return opts;
}

function openDialogue(ctx: SimContext, npc: Entity, pl: Entity): DialogueView {
  return { speaker: npc.id, speakerName: npc.npc?.name ?? 'Villager', text: greeting(ctx, npc), options: optionsFor(ctx, npc, pl) };
}

function choose(ctx: SimContext, npc: Entity, pl: Entity, opt: DialogueOption): DialogueView | null {
  const { state } = ctx;
  const p = pl.player;
  if (!p) return null;
  const coin = ctx.content.rules.currency;
  let text = '';
  switch (opt.action) {
    case 'farewell':
      ctx.emit({ type: 'say', speaker: npc.id, text: 'Safe travels.' });
      return null;
    case 'where':
    case 'about':
    case 'places':
    case 'people':
      return { speaker: npc.id, speakerName: npc.npc?.name ?? 'Villager', text: ctx.content.talk.prompt, options: submenu(ctx, npc, opt.action) };
    case 'hire':
    case 'dismiss':
    case 'gear': {
      const said = partyChoice(ctx, npc, pl, opt.action);
      if (said === null) return null;
      text = said;
      break;
    }
    case 'letThrough': {
      // They draw up the gate and leave it up a while (their `tendDoors` waits) so the party can pass.
      const d = barredNear(ctx, npc);
      if (!d || !npc.npc) return null;
      if (folkMood(ctx, npc) < ctx.content.talk.refuseBelow) {
        text = ctx.content.talk.refuse[ctx.rng.int(ctx.content.talk.refuse.length)] ?? '';
        break;
      }
      ctx.matter.setDoor(d[0], d[1], d[2], true);
      ctx.emit({ type: 'doorToggled', x: d[0], y: d[1], open: true });
      npc.npc.letThrough = state.tick + ctx.content.talk.watch.seconds * 20;
      text = ctx.content.talk.watch.yes;
      break;
    }
    case 'back':
      return { speaker: npc.id, speakerName: npc.npc?.name ?? 'Villager', text: ctx.content.talk.prompt, options: optionsFor(ctx, npc, pl) };
    case 'place':
    case 'person':
    case 'self':
      text = answer(ctx, npc, opt, folkMood(ctx, npc));
      if (opt.action !== 'self') p.skills.speech.xp += 1;
      ctx.emit({ type: 'say', speaker: npc.id, text });
      return { speaker: npc.id, speakerName: npc.npc?.name ?? 'Villager', text, options: submenu(ctx, npc, opt.action === 'self' ? 'about' : opt.action === 'place' ? 'places' : 'people') };
    case 'rumour': {
      const unknown = state.locations.filter((l) => !l.discovered).sort((a, b) => Math.hypot(a.pos.x - npc.pos.x, a.pos.y - npc.pos.y) - Math.hypot(b.pos.x - npc.pos.x, b.pos.y - npc.pos.y));
      const l = unknown[ctx.rng.int(Math.min(2, unknown.length))];
      if (!l) {
        text = 'Nothing new. You seem to know these parts better than me.';
      } else {
        const d = Math.hypot(l.pos.x - npc.pos.x, l.pos.y - npc.pos.y);
        const what = fillText(ctx.content.sites[l.kind]?.rumour ?? 'a place called {name}', { name: l.name, base: siteBaseName(ctx.content, l.kind, l.name) });
        const dist = distanceWords(ctx, d);
        text = `They say there's ${what} to the ${direction(npc.pos, l.pos)}. ${dist.charAt(0).toUpperCase()}${dist.slice(1)}.`;
        state.journal.push({ tick: state.tick, day: state.weather.day, text: `Rumour from ${npc.npc?.name ?? 'a villager'}: ${what} lies ${direction(npc.pos, l.pos)}.` });
        p.skills.speech.xp += 3;
      }
      break;
    }
    case 'quest': {
      const q = state.quests.find((x) => x.id === npc.npc?.questId);
      if (q && q.state === 'offered') {
        q.state = 'active';
        q.since = state.tick;
        const { goal, plural } = questGoal(ctx, q);
        text = fillText(roleOf(ctx, npc)?.quest?.ask ?? `${goal} and I will pay {reward} silver.`, { count: q.needed, reward: q.reward, plural, what: q.what ?? '' });
        state.journal.push({ tick: state.tick, day: state.weather.day, text: `Quest accepted: ${q.title}. ${goal}.` });
        ctx.emit({ type: 'journal', text: `Quest accepted: ${q.title}.` });
      }
      break;
    }
    case 'turnIn': {
      const q = state.quests.find((x) => x.id === npc.npc?.questId);
      if (q && questReady(q, pl)) {
        if (q.kind === 'fetch' && !removeItem(bagOf(pl), q.targetKind, q.needed)) break;
        q.progress = q.needed;
        q.state = 'done';
        addItem(bagOf(pl), coin, q.reward);
        const fv = state.factions[npc.faction];
        if (fv) fv[pl.faction] = Math.min(1, (fv[pl.faction] ?? 0) + 0.3);
        text = roleOf(ctx, npc)?.quest?.thanks ?? 'You have our thanks.';
        state.journal.push({ tick: state.tick, day: state.weather.day, text: `Quest complete: ${q.title}. Earned ${q.reward} silver.` });
        ctx.emit({ type: 'journal', text: `Quest complete: ${q.title}.` });
        p.skills.speech.xp += 10;
      }
      break;
    }
    case 'trade': {
      const trade = roleOf(ctx, npc)?.trade;
      if (!trade || !npc.npc) break;
      const a = pl.actor;
      const held = a?.weapon ? itemDef(ctx.content, a.weapon) : undefined;
      if (trade.mend && a?.weapon && held && (held.wear ?? 0) < (held.durability ?? 0)) {
        if (removeItem(bagOf(pl), coin, trade.mend.price)) {
          a.weapon = mended(a.weapon);
          text = trade.mend.done;
        } else text = trade.mend.broke;
        break;
      }
      if (trade.sellStock) {
        // Sell the first thing on the rack you can afford.
        const coins = countItem(bagOf(pl), coin);
        const stock = npc.npc.stock;
        const offer = stock.find((st) => (itemDef(ctx.content, st.id)?.value ?? 999) <= coins);
        if (offer) {
          const it = itemDef(ctx.content, offer.id);
          removeItem(bagOf(pl), coin, it?.value ?? 0);
          removeItem(stock, offer.id, 1);
          addItem(bagOf(pl), offer.id, 1);
          text = `The ${it?.name.toLowerCase() ?? 'goods'}? ${it?.value ?? 0} silver. Use it well.`;
        } else text = stock.length ? trade.sellStock.broke : trade.sellStock.empty;
        break;
      }
      const bt = trade.barter;
      if (!bt) break;
      let sold = 0;
      for (const id of bt.buys) {
        const s = bagOf(pl).find((x) => x.id === id);
        if (!s) continue;
        const value = (itemDef(ctx.content, id)?.value ?? 1) * s.count;
        sold += value;
        removeItem(bagOf(pl), id, s.count);
      }
      if (sold > 0) addItem(bagOf(pl), coin, sold);
      const bought = removeItem(bagOf(pl), coin, itemDef(ctx.content, bt.sells)?.value ?? 0);
      if (bought) addItem(bagOf(pl), bt.sells, 1);
      text = `${sold > 0 ? fillText(bt.sold, { silver: sold }) : ''}${bought ? bt.bought : bt.broke}`;
      p.skills.speech.xp += 2;
      break;
    }
  }
  ctx.emit({ type: 'say', speaker: npc.id, text });
  return { speaker: npc.id, speakerName: npc.npc?.name ?? 'Villager', text, options: optionsFor(ctx, npc, pl) };
}
