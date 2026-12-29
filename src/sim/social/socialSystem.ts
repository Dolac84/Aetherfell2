import { moveDoor } from '../doors';
import { lineFor } from './barks';
import type { DialogueOption, DialogueView, Entity, SimContext, SimSystem } from '../../types';
import { submenu } from './topics';
import { act } from '../acting';
import { canGive, giftsFor, giveStep, giveTo, treat } from './giving';
import { rouse, shakeAwake } from '../rest';
import { isCold, reply } from './answers';
import { asked, isHandOf, openScore, shunning, standing, whyOf } from '../stances';
import { handsStep, reckoningView, unsaid } from './reckoning';
import { handWords, partyChoice, partyOptions, postChoice, payHands } from './party';
import { friendChoice, friendDeal, friendView } from './friendTrade';
import { barter, tradeView } from './trade';
import { visitDeals } from './visits';
import { sceneChoice } from './sceneTalk';
import { coverFor, coverOptions, parleyChoice, parleyView, parleys, scoreOptions } from './parley';
import { wordChoice, wordOptions } from './goBetween';
import { serviceAnswer, serviceOptions } from './services';
import { placeMood } from './placeTalk';
import { questOptions, takeQuest, turnInQuest } from './questTalk';
import { guildOptions, joinGuild } from './guildTalk';
import { taleStep } from '../tales';
import { keepsakeChoice, keepsakeOptions, keepsakeStep } from './keepsakes';
import { groupOf, passageChoice, passageOptions, travellerGreeting } from './passage';
import { trailChoice, trailGreeting, trailOptions } from './trailTalk';
import { tuneChoice, tuneOptions } from './tunes';
import { pickPlace } from '../wayfaring';
import { rankGreeting } from '../guilds';
import { giveThanks, thanksOwed } from '../rescue';
import { captive, captiveChoice, feedCaptive, captiveView, handOver, handOverOptions } from './captiveTalk';
import { caughtWith, purseOptions, settlePurse } from './purses';
import { buyLeave, forFriend, lawOptions, oweWords, payFine, shunned, watchOwed } from './law';
import { KEEPERS, dayPart, feelingOf, fillText, isNight, isYoung, keptDoorNear, rainAt, skyOver, looksOf, thingDef } from '../../content';

/**
 * Conversation: greetings that depend on the hour and on what the party has done, rumours that
 * point at real undiscovered places, quests, and simple trade. What each villager says, sells and
 * asks of you comes from their role in content/roles.ts; what they say about a place from its site.
 */

export const socialSystem: SimSystem = (ctx: SimContext) => {
  const { state } = ctx;

  for (const u of state.queues.use) {
    if (u.entity === null) continue;
    const npc = state.entities.get(u.entity);
    const pl = state.entities.get(u.player);
    if (npc?.player?.rest && pl?.player && npc !== pl && !npc.dead) {
      act(state, pl, 'uplift', 1);
      shakeAwake(ctx, npc, `${pl.player.name} shakes you awake.`);
      continue;
    }
    if (npc?.player && pl?.player && npc !== pl && !npc.dead && !npc.player.downed) {
      pl.player.dialogue = friendView(ctx, npc, pl);
      continue;
    }
    if (!npc || npc.dead || !pl?.player) continue;
    rouse(ctx, npc);
    const stance = standing(ctx, npc, pl);
    if (captive(npc)) {
      pl.player.dialogue = captiveView(ctx, npc, pl);
      npc.angle = Math.atan2(pl.pos.y - npc.pos.y, pl.pos.x - npc.pos.x);
      continue;
    }
    // Someone with a score who is ready to hear it (a stranger, or a townsperson past ordinary talk): one long settled is no reason to hear out a traveller they shun for something else.
    const hears = parleys(ctx, npc, pl);
    if (hears && (stance.talks ? !npc.npc : openScore(ctx, npc, pl))) {
      pl.player.dialogue = parleyView(ctx, npc, pl);
      npc.angle = Math.atan2(pl.pos.y - npc.pos.y, pl.pos.x - npc.pos.x);
      continue;
    }
    // Townsfolk, and the people of a travelling group (a caravan's, a ship's crew), who talk only of their road.
    if (!npc.npc && !groupOf(ctx, npc) && !hears) continue;
    // Someone of the watch still takes the fine you owe.
    if (!stance.talks && !watchOwed(ctx, npc, pl)) {
      ctx.emit({ type: 'say', speaker: npc.id, text: (whyOf(ctx, npc, pl).id === 'town' ? shunned(ctx, npc, pl) : null) ?? shunning(ctx, npc, pl) });
      continue;
    }
    // One of yours who has stopped following has only one thing to talk about.
    pl.player.dialogue = isHandOf(ctx, npc, pl) && npc.bond?.stage === 'torn' ? reckoningView(ctx, npc, pl) : openDialogue(ctx, npc, pl);
    if (npc.ai) {
      npc.ai.chat = undefined;
      npc.ai.mode = 'idle';
      npc.ai.think = 80;
    }
    npc.angle = Math.atan2(pl.pos.y - npc.pos.y, pl.pos.x - npc.pos.x);
  }

  talk(ctx);
  taleStep(ctx);
  keepsakeStep(ctx);
  visitDeals(ctx);
  giveStep(ctx);
  payHands(ctx);
  handsStep(ctx);
};

/** Every open conversation answered, also while the world stands still for one (sim/scenes.ts). */
export function talk(ctx: SimContext): void {
  const { state } = ctx;
  for (const id of Object.values(state.players)) {
    const pl = state.entities.get(id);
    const p = pl?.player;
    if (!pl || !p?.dialogue) continue;
    // A key already on its way down when they began to speak is no answer.
    if (p.scene && state.tick - p.scene.since < 8) p.input.choice = null;
    if (p.dialogue.speaker === pl.id) {
      const c = p.input.choice;
      p.dialogue = pickPlace(ctx, pl, c === null ? undefined : p.dialogue.options[c]);
      continue;
    }
    const npc = state.entities.get(p.dialogue.speaker);
    if (!npc || npc.dead || Math.hypot(npc.pos.x - pl.pos.x, npc.pos.y - pl.pos.y) > (p.scene ? ctx.content.scenes.part : 4.5)) {
      p.dialogue = null;
      continue;
    }
    if (npc.ai) npc.ai.think = Math.max(npc.ai.think, 10);
    const deal = p.input.barter;
    if (npc.player) {
      if (deal) p.dialogue = friendView(ctx, npc, pl, friendDeal(ctx, npc, pl, deal.give, deal.take) || p.dialogue.text);
      const fc = p.input.choice;
      const fo = fc === null ? undefined : p.dialogue.options[fc];
      if (fo) p.dialogue = friendChoice(ctx, npc, pl, fo.action);
      continue;
    }
    if (deal && p.dialogue.trade) {
      const said = barter(ctx, npc, pl, deal.give, deal.take);
      if (said) ctx.emit({ type: 'say', speaker: npc.id, text: said });
      const d = p.dialogue;
      p.dialogue = { ...view(ctx, npc, pl, said || d.text, d.options), log: said ? [...d.log, `${d.speakerName}: ${said}`].slice(-LOG) : d.log, trade: tradeView(ctx, npc, pl) };
    }
    const c = p.input.choice;
    if (c === null) continue;
    const opt = p.dialogue.options[c];
    if (!opt) continue;
    const said = p.dialogue.log;
    // A price paid or a friend named to the watch that stopped you ends it there.
    const next = p.scene?.kind === 'arrest' ? (choose(ctx, npc, pl, opt), null) : choose(ctx, npc, pl, opt);
    if (next) next.log = [...said, `You: ${opt.label}`, ...(next.text && next.text !== ctx.content.talk.prompt ? [`${next.speakerName}: ${next.text}`] : [])].slice(-LOG);
    p.dialogue = next;
  }
}

/** Lines of the conversation kept for the window. */
const LOG = 6;

const GREETINGS = {
  night: 'You are up late, stranger.',
  morning: 'Morning to you.',
  afternoon: 'Good day.',
  evening: 'Evening, traveller.',
} as const;

/** A door this keeper keeps (tile `watch`) barred shut for the night, by them or at one of their routine spots. */
function barredNear(ctx: SimContext, npc: Entity): readonly [number, number, number] | null {
  const n = npc.npc;
  if (!n || !KEEPERS.has(n.role) || !isNight(ctx.content.rules.day, ctx.state.weather)) return null;
  for (const s of [npc.pos, ...Object.values(n.haunts)]) {
    const z = s === npc.pos ? Math.floor(npc.z) : Math.floor(ctx.tiles.ground(s.x, s.y));
    const d = keptDoorNear(ctx.matter, s.x, s.y, z, 6, n.role, false);
    if (d) return d;
  }
  return null;
}

/** How this person feels about the traveller: their own feeling (from what they saw or heard), else their side's. */
function folkMood(ctx: SimContext, npc: Entity, pl: Entity): number {
  return feelingOf(ctx.state.factions, npc, pl);
}

function greeting(ctx: SimContext, npc: Entity, pl: Entity): string {
  const n = npc.npc;
  if (caughtWith(npc, pl)) return ctx.content.talk.filch.caught;
  const rain = skyOver(ctx.content, ctx.state.realm) && rainAt(ctx.content.sky, ctx.state.weather, npc.pos.x, npc.pos.y, npc.z) > 0.3;
  const hour = GREETINGS[dayPart(ctx.content.rules.day, ctx.state.weather)];
  const flavour = rain ? ' Foul weather for the road.' : '';
  const mood = !npc.bond && folkMood(ctx, npc, pl) > 0.3 ? ' Folk speak well of your party.' : '';
  const role = n ? (ctx.content.roles[n.role]?.greeting ?? '') : '';
  const tone = ctx.content.talk.tone;
  const curt = isCold(ctx, npc, pl) ? (tone.cold[npc.id % tone.cold.length] ?? '').trim() : '';
  const owe = oweWords(ctx, npc, pl) || (thanksOwed(ctx, npc, pl) ? ctx.content.talk.saved.owe : '');
  const fellow = rankGreeting(ctx, npc, pl);
  // Something about you they cannot look past is what they open with.
  const seen = looksOf(ctx.content, pl).find((k) => ctx.content.seen.rows[k]?.bad);
  const said = seen && lineFor(ctx, npc, `look.${seen}`, pl);
  if (said) return `${said}${placeMood(ctx, npc, pl)}${owe}`;
  if (fellow) return `${fellow} ${hour}${role}${placeMood(ctx, npc, pl)}${owe}`;
  return curt ? `${curt} ${hour}${placeMood(ctx, npc, pl)}${owe}` : `${hour}${flavour}${role}${mood}${placeMood(ctx, npc, pl)}${owe}`;
}

function optionsFor(ctx: SimContext, npc: Entity, pl?: Entity): DialogueOption[] {
  const ask = ctx.content.talk.ask;
  if (!npc.npc) return [...(pl ? [...trailOptions(ctx, npc), ...passageOptions(ctx, npc, pl), ...tuneOptions(ctx, npc, pl)] : []), { label: ask.farewell, action: 'farewell' }];
  const opts: DialogueOption[] = [{ label: ask.where, action: 'where' }, { label: ask.about, action: 'about' }];
  const owed = pl ? thanksOwed(ctx, npc, pl) : 0;
  if (pl) opts.unshift(...purseOptions(ctx, npc, pl));
  if (owed) opts.unshift({ label: fillText(ctx.content.talk.saved.ask, { fee: owed }), action: 'thank' });
  if (pl && canGive(ctx, npc, pl)) opts.push({ label: ctx.content.talk.gifts.ask, action: 'gifts' });
  if (isYoung(npc)) return [...opts, { label: ask.farewell, action: 'farewell' }];
  opts.push(...questOptions(ctx, npc, pl));
  opts.push({ label: ask.trade, action: 'trade' });
  if (pl) opts.push(...handOverOptions(ctx, npc, pl), ...lawOptions(ctx, npc, pl), ...serviceOptions(ctx, npc, pl), ...guildOptions(ctx, npc, pl), ...passageOptions(ctx, npc, pl));
  if (barredNear(ctx, npc)) opts.push({ label: ask.watch, action: 'letThrough' });
  if (pl) opts.push(...[unsaid(ctx, npc, pl) ? { label: ctx.content.stances.hands.open, action: 'reckon' as const } : null].filter((o) => !!o), ...partyOptions(ctx, npc, pl));
  if (pl) opts.push(...scoreOptions(ctx, npc, pl), ...wordOptions(ctx, npc, pl), ...coverOptions(ctx, npc, pl), ...keepsakeOptions(ctx, npc, pl));
  opts.push({ label: ask.farewell, action: 'farewell' });
  return opts;
}

function openDialogue(ctx: SimContext, npc: Entity, pl: Entity): DialogueView {
  if (!npc.npc) {
    const text = trailGreeting(ctx, npc) ?? travellerGreeting(ctx, npc);
    return { ...view(ctx, npc, pl, text, optionsFor(ctx, npc, pl)), log: [`${thingDef(ctx.content, npc.def).name}: ${text}`] };
  }
  const hand = handWords(ctx, npc);
  const shared = treat(ctx, npc, pl, folkMood(ctx, npc, pl));
  const text = shared ? shared : hand ? `${greeting(ctx, npc, pl)} ${hand}` : greeting(ctx, npc, pl);
  return { ...view(ctx, npc, pl, text, optionsFor(ctx, npc, pl)), log: [`${npc.npc?.name ?? npc.called ?? 'Villager'}: ${text}`] };
}

/** The window's view: who, their trade and how they take you now, what they said and what you can say. */
function view(ctx: SimContext, npc: Entity, pl: Entity, text: string, options: DialogueOption[]): DialogueView {
  const role = npc.npc?.role ?? thingDef(ctx.content, npc.def).name;
  return { speaker: npc.id, speakerName: npc.npc?.name ?? npc.called ?? 'Villager', role, mood: standing(ctx, npc, pl).mood, text, options, log: [] };
}

function choose(ctx: SimContext, npc: Entity, pl: Entity, opt: DialogueOption): DialogueView | null {
  const { state } = ctx;
  const p = pl.player;
  if (!p || !pl.actor) return null;
  let text = '';
  switch (opt.action) {
    case 'farewell':
      if (p.scene || npc.bond?.stage === 'torn') return null;
      ctx.emit({ type: 'say', speaker: npc.id, text: npc.npc ? 'Safe travels.' : ctx.content.scores.parley.leave });
      return null;
    case 'where':
    case 'about':
      return view(ctx, npc, pl, ctx.content.talk.prompt, submenu(ctx, npc, opt.action));
    case 'gifts': {
      const list = giftsFor(ctx, npc, pl);
      return view(ctx, npc, pl, list.length ? ctx.content.talk.prompt : ctx.content.talk.gifts.none, [...list, { label: ctx.content.talk.ask.back, action: 'back' }]);
    }
    case 'give': {
      if (captive(npc)) return feedCaptive(ctx, npc, pl, opt.arg);
      // The talk ends there, to see what they make of it.
      const said = giveTo(ctx, npc, pl, opt.arg ?? '');
      if (said) ctx.emit({ type: 'say', speaker: npc.id, text: said });
      return null;
    }
    case 'hire':
    case 'dismiss':
    case 'gear': {
      const said = partyChoice(ctx, npc, pl, opt.action);
      if (said === null) return null;
      text = said;
      break;
    }
    case 'wait':
    case 'come':
      ctx.emit({ type: 'say', speaker: npc.id, text: postChoice(ctx, npc, pl, opt.action) });
      return null;
    case 'letThrough': {
      // They draw up the gate and leave it up a while (their `tendDoors` waits) so the party can pass.
      const d = barredNear(ctx, npc);
      if (!d || !npc.npc) return null;
      const no = asked(ctx, npc, pl, 'letThrough');
      if (no) {
        text = no;
        break;
      }
      moveDoor(ctx, d[0], d[1], d[2], true);
      npc.npc.letThrough = state.tick + ctx.content.talk.watch.seconds * 20;
      text = ctx.content.talk.watch.yes;
      break;
    }
    case 'back':
      return view(ctx, npc, pl, ctx.content.talk.prompt, optionsFor(ctx, npc, pl));
    case 'place':
    case 'person':
    case 'opinion':
    case 'self':
    case 'need':
    case 'me':
    case 'rumour': {
      text = reply(ctx, npc, pl, opt, ctx.rng.int(1000) / 1000).text;
      ctx.emit({ type: 'say', speaker: npc.id, text });
      const back = opt.action === 'place' || opt.action === 'person' ? 'where' : 'about';
      return view(ctx, npc, pl, text, submenu(ctx, npc, back));
    }
    case 'quest':
      text = takeQuest(ctx, npc, opt.arg, pl) ?? text;
      break;
    case 'turnIn':
      text = turnInQuest(ctx, npc, pl, opt.arg) ?? text;
      break;
    case 'score': {
      const said = parleyChoice(ctx, npc, pl, opt.arg);
      if (said === null) return null;
      ctx.emit({ type: 'say', speaker: npc.id, text: said });
      if (!npc.npc || !standing(ctx, npc, pl).talks) return parleyView(ctx, npc, pl, said);
      text = said;
      return view(ctx, npc, pl, text, optionsFor(ctx, npc, pl));
    }
    case 'scene': {
      const said = sceneChoice(ctx, npc, pl, opt.arg);
      if (said) ctx.emit({ type: 'say', speaker: npc.id, text: said });
      return null;
    }
    case 'reckon':
      return reckoningView(ctx, npc, pl);
    case 'word':
      text = wordChoice(ctx, npc, pl, opt.arg) || text;
      break;
    case 'cover':
      text = coverFor(ctx, npc, pl, opt.arg);
      break;
    case 'keepsake':
      text = keepsakeChoice(ctx, npc, pl, opt.arg);
      break;
    case 'thank':
      text = giveThanks(ctx, npc, pl) || text;
      break;
    case 'join':
      text = joinGuild(ctx, npc, pl, opt.arg) || text;
      break;
    case 'wayUp':
    case 'leadOut':
      text = trailChoice(ctx, npc, pl, opt.action);
      break;
    case 'passage':
      text = passageChoice(ctx, npc, pl) || text;
      break;
    case 'round':
    case 'song':
      text = tuneChoice(ctx, npc, pl, opt.action);
      break;
    case 'captive':
      return captiveChoice(ctx, npc, pl, opt.arg);
    case 'handOver':
      text = handOver(ctx, npc, pl);
      break;
    case 'filched':
      text = settlePurse(ctx, npc, pl, opt.arg === 'keep');
      break;
    case 'leave':
      text = buyLeave(ctx, npc, pl);
      break;
    case 'payFine':
      text = payFine(ctx, npc, pl);
      break;
    case 'payFor':
    case 'pointOut':
      text = forFriend(ctx, npc, pl, opt.action, opt.arg) || text;
      break;
    case 'trade':
      return { ...view(ctx, npc, pl, ctx.content.talk.prompt, optionsFor(ctx, npc, pl)), trade: tradeView(ctx, npc, pl) };
    case 'fund':
      // The talk ends there: they set off for it.
      ctx.emit({ type: 'say', speaker: npc.id, text: serviceAnswer(ctx, npc, pl, opt) ?? '' });
      return null;
    default:
      text = serviceAnswer(ctx, npc, pl, opt) ?? text;
  }
  ctx.emit({ type: 'say', speaker: npc.id, text });
  return view(ctx, npc, pl, text, optionsFor(ctx, npc, pl));
}
