// What a traveller can say to someone who has given up or is tied (tie, spare, question, free them), and handing a prisoner to the watch
import type { Creature, DialogueOption, DialogueView, Entity, SimContext } from '../../types';
import { addItem, bagOf, countItem, removeItem } from '../../types';
import { direction, fillText, isCreature, sway, thingDef } from '../../content';
import { bind, handTo, letOff, postOf, sendFor, untie } from '../captives';
import { quit } from '../routed';
import { markCamp } from '../campMarks';
import { homeTown } from '../groupMarks';
import { purseOf } from '../stores';
import { homeOf } from '../homes';
import { parleys, scoreOptions } from './parley';
import { canGive, giftsFor, giveTo } from './giving';

/** Someone beaten or tied up who is no townsperson. */
export const captive = (e: Entity): e is Creature => isCreature(e) && !e.npc && (!!e.ai.yielded || !!e.ai.bound);

export function captiveView(ctx: SimContext, e: Creature, pl: Entity, text?: string): DialogueView {
  const T = ctx.content.talk.captive;
  const b = e.ai.bound;
  const opt = (arg: string, label: string): DialogueOption => ({ label, action: 'captive', arg });
  const options: DialogueOption[] = !b ? [opt('bind', T.ask.bind), opt('spare', T.ask.spare), opt('camp', T.ask.camp)] : [...(b.told ? [] : [opt('camp', T.ask.camp)]), b.held ? opt('cut', T.ask.cut) : opt('loose', T.ask.loose)];
  if (canGive(ctx, e, pl)) options.push(...giftsFor(ctx, e, pl).slice(0, 2));
  if (!b && parleys(ctx, e, pl)) options.push(...scoreOptions(ctx, e, pl));
  options.push({ label: ctx.content.scores.parley.ask.leave, action: 'farewell' });
  const name = e.called ?? thingDef(ctx.content, e.def).name;
  const said = text ?? (b ? (b.held ? T.held : T.led) : T.kneel);
  if (e.ai.yielded) e.ai.yielded.last = ctx.state.tick;
  return { speaker: e.id, speakerName: name, role: thingDef(ctx.content, e.def).name, mood: 'beaten', text: said, options, log: [`${name}: ${said}`] };
}

/** Where its band camps, told by one with nothing left to lose: on the map from then on. */
function campOf(ctx: SimContext, e: Creature): string {
  const T = ctx.content.talk.captive;
  const g = ctx.state.groups?.list.find((x) => x.id === e.ai.bound?.band && !x.lost);
  const home = g && homeTown(ctx, g);
  if (e.ai.bound) e.ai.bound.told = true;
  if (!g || !home) return T.noCamp;
  markCamp(home, g.name, g.home);
  return fillText(T.camp, { name: g.name, dir: direction(home.pos, g.home), home: home.name });
}

/** Fed by the one who took them: they soften, and tell where the camp is without being asked twice. */
export function feedCaptive(ctx: SimContext, e: Entity, pl: Entity, id: string | undefined): null {
  if (!captive(e) || giveTo(ctx, e, pl, id ?? '') === null) return null;
  const lines = ctx.content.talk.gifts.captive;
  const told = e.ai.bound && !e.ai.bound.told ? campOf(ctx, e) : (lines[1] ?? '');
  ctx.emit({ type: 'say', speaker: e.id, text: e.ai.bound ? `${lines[0] ?? ''} ${told}` : told });
  return null;
}

export function captiveChoice(ctx: SimContext, e: Entity, pl: Entity, what: string | undefined): DialogueView | null {
  if (!captive(e)) return null;
  const T = ctx.content.talk.captive;
  const R = ctx.content.rules.captives;
  const say = (text: string): null => {
    ctx.emit({ type: 'say', speaker: e.id, text });
    return null;
  };
  const people = ctx.content.rules.people.remember;
  switch (what) {
    case 'bind':
      if (e.ai.bound) return captiveView(ctx, e, pl);
      if (!removeItem(bagOf(pl), R.rope, 1)) return captiveView(ctx, e, pl, T.noRope);
      bind(ctx, e, pl);
      return captiveView(ctx, e, pl, T.bound);
    case 'spare':
      delete e.ai.yielded;
      e.actor.crouch = false;
      sway(ctx.state.factions, people, e, pl, 0.35);
      quit(ctx, e, pl);
      return say(T.spared);
    case 'camp':
      return captiveView(ctx, e, pl, e.ai.bound ? campOf(ctx, e) : T.mum);
    case 'loose':
    case 'cut': {
      const held = !!e.ai.bound?.held;
      if (what === 'loose' && !held) {
        addItem(bagOf(pl), R.rope, 1);
        letOff(ctx, e, pl);
      } else {
        untie(ctx, e, pl, true);
        quit(ctx, e, pl);
      }
      sway(ctx.state.factions, people, e, pl, held ? 0.6 : 0.35);
      return say(T.spared);
    }
    default:
      return null;
  }
}

/** The traveller's own prisoner, brought up to this guard. */
function brought(ctx: SimContext, npc: Entity, pl: Entity): Creature | undefined {
  if (!npc.npc || npc.npc.hired || !ctx.content.rules.law.watch.includes(npc.npc.role)) return undefined;
  return ctx.query.near(npc.pos.x, npc.pos.y, 12).find((o): o is Creature => captive(o) && !o.dead && o.ai.bound?.by === pl.id);
}

export function handOverOptions(ctx: SimContext, npc: Entity, pl: Entity): DialogueOption[] {
  const e = brought(ctx, npc, pl);
  const l = e && homeOf(ctx.state, ctx.content, npc);
  if (!l || !postOf(ctx, l, npc)) return [];
  const pay = Math.min(ctx.content.rules.captives.pay, purseOf(ctx.state, ctx.content, l.id));
  return [{ label: fillText(ctx.content.talk.captive.ask.handOver, { pay }), action: 'handOver' }];
}

/** The rope goes to the guard, who takes them to the post; the place pays out of its own purse. */
export function handOver(ctx: SimContext, npc: Entity, pl: Entity): string {
  const e = brought(ctx, npc, pl);
  const l = e && homeOf(ctx.state, ctx.content, npc);
  const post = l && postOf(ctx, l, npc);
  if (!e || !l || !post || !isCreature(npc) || !pl.player) return '';
  const T = ctx.content.talk.captive;
  const pay = Math.min(ctx.content.rules.captives.pay, purseOf(ctx.state, ctx.content, l.id));
  handTo(ctx, e, npc);
  sendFor(ctx, npc, e, l, post);
  ctx.state.queues.places.push({ place: l.id, what: 'captured', by: pl.player.name, ...(pay ? { pay: -pay } : {}) });
  if (!pay) return T.poor;
  const coin = ctx.content.rules.currency;
  addItem(bagOf(pl), coin, pay);
  ctx.emit({ type: 'dealt', a: npc.id, b: pl.id, coin: countItem(bagOf(pl), coin) > 0, x: npc.pos.x, y: npc.pos.y, z: npc.z });
  return T.handed;
}
