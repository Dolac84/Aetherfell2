// Moments that stop the fight for words: begun for whoever asked to speak (sim/scenes.ts), what each kind says and offers, what an answer does, and how it ends
import type { DialogueOption, DialogueView, Entity, SceneKind, SceneView, Score, SimContext } from '../../types';
import { addItem, bagOf, countItem, removeItem } from '../../types';
import { fillText, itemDef, sway, thingDef } from '../../content';
import { act } from '../acting';
import { odds } from '../odds';
import { quit } from '../routed';
import { heatOf, journal, know, lineOf, markScore, noteOf, placeBy } from '../scoreMarks';
import { surrender } from '../surrender';
import { captive, captiveView } from './captiveTalk';
import { lawOptions, slateOf } from './law';
import { handName } from './bonds';
import { vouch, voucher } from './goBetween';
import { parleyView } from './parley';
import { reckon, reckoningView, walkOut, whyNote } from './reckoning';

interface Opening {
  view: DialogueView;
  sub: string;
}

const pick = (ctx: SimContext, l: readonly string[]): string => l[ctx.rng.int(Math.max(1, l.length))] ?? '';
const nameOf = (ctx: SimContext, e: Entity): string => {
  const n = e.called ?? e.npc?.name ?? thingDef(ctx.content, e.def).name;
  return n.charAt(0).toUpperCase() + n.slice(1);
};
const scoreWith = (e: Entity, pl: Entity): Score | undefined => e.scores?.find((s) => s.with === pl.player?.name);
const charm = (pl: Entity, per: number): number => ((pl.actor?.sheet.skills.charisma.level ?? 1) - 1) * per;

function viewOf(ctx: SimContext, e: Entity, mood: string, text: string, options: DialogueOption[]): DialogueView {
  const name = nameOf(ctx, e);
  return { speaker: e.id, speakerName: name, role: e.npc?.role ?? thingDef(ctx.content, e.def).name, mood, text, options, log: [`${name}: ${text}`] };
}
const opt = (arg: string, label: string): DialogueOption => ({ label, action: 'scene', arg });
const leave = (label: string): DialogueOption => ({ label, action: 'farewell' });

/** The dearest thing in the traveller's bag worth a robber's while. */
function dearest(ctx: SimContext, pl: Entity): string | undefined {
  const worth = (id: string): number => itemDef(ctx.content, id)?.value ?? 0;
  const best = bagOf(pl).filter((x) => x.id !== ctx.content.rules.currency).sort((a, b) => worth(b.id) - worth(a.id))[0];
  return best && worth(best.id) >= ctx.content.scenes.holdUp.least ? best.id : undefined;
}

const toll = (ctx: SimContext, pl: Entity): number => {
  const all = countItem(bagOf(pl), ctx.content.rules.currency);
  return all < ctx.content.scenes.holdUp.least ? 0 : Math.ceil(all * ctx.content.scenes.holdUp.share);
};

/** Everyone standing over this traveller with the one who speaks. */
const robbers = (ctx: SimContext, e: Entity, pl: Entity): Entity[] => ctx.query.lively().filter((o) => o === e || (o.faction === e.faction && o.ai?.demand?.who === pl.id && !o.dead));

const OPENINGS: Readonly<Record<SceneKind, (ctx: SimContext, e: Entity, pl: Entity) => Opening | null>> = {
  rivalMet(ctx, e, pl) {
    const s = scoreWith(e, pl);
    const m = s && [...s.marks].reverse().find((x) => (ctx.content.scores.marks[x.what]?.meets.length ?? 0) > 0);
    if (!m) return null;
    const view = parleyView(ctx, e, pl, lineOf(ctx, e, s, m, 'meets'));
    const by = voucher(ctx, e, s, pl);
    if (by) view.options.unshift(opt('vouch', fillText(ctx.content.stances.word.let, { by: handName(ctx, by) })));
    return { view, sub: noteOf(ctx, e, s, m, 'note') };
  },
  rivalMade(ctx, e, pl) {
    const s = scoreWith(e, pl);
    const m = s?.marks.at(-1);
    if (!s || !m) return null;
    const A = ctx.content.scenes.rival.ask;
    return { view: viewOf(ctx, e, 'hostile', lineOf(ctx, e, s, m, 'vows'), [opt('go', A.go), opt('mock', A.mock), opt('halt', A.halt), leave(A.leave)]), sub: noteOf(ctx, e, s, m, 'note') };
  },
  felled(ctx, e, pl) {
    const s = scoreWith(e, pl);
    const m = s?.marks.at(-1);
    if (!s || !m) return null;
    const A = ctx.content.scenes.felled.ask;
    const n = countItem(bagOf(pl), ctx.content.rules.currency);
    return { view: viewOf(ctx, e, 'hostile', lineOf(ctx, e, s, m, 'vows'), [...(n > 0 ? [opt('buy', fillText(A.buy, { n }))] : []), opt('defy', A.defy), leave(A.leave)]), sub: noteOf(ctx, e, s, m, 'note') };
  },
  mercy(ctx, e, pl) {
    const M = ctx.content.scenes.mercy;
    const plea = pick(ctx, M.plea);
    return { view: captive(e) ? captiveView(ctx, e, pl, plea) : viewOf(ctx, e, 'beaten', plea, [opt('spare', M.ask.spare), leave(M.ask.leave)]), sub: M.sub };
  },
  arrest(ctx, e, pl) {
    const fine = e.ai?.arrest && slateOf(ctx, e, pl, true)?.fine;
    if (!fine) return null;
    const A = ctx.content.scenes.arrest;
    const text = fillText(pick(ctx, ctx.content.talk.law.stop), { fine });
    return { view: viewOf(ctx, e, 'hostile', text, [...lawOptions(ctx, e, pl), leave(A.leave)]), sub: fillText(A.sub, { fine }) };
  },
  holdUp(ctx, e, pl) {
    const H = ctx.content.scenes.holdUp;
    const n = toll(ctx, pl);
    const thing = dearest(ctx, pl);
    const options = [
      ...(n > 0 ? [opt('pay', fillText(H.ask.pay, { n }))] : []),
      ...(thing ? [opt('thing', fillText(H.ask.thing, { item: itemDef(ctx.content, thing)?.name.toLowerCase() ?? '' }))] : []),
      ...(n > 0 || thing ? [] : [opt('empty', H.ask.empty)]),
      opt('daunt', H.ask.daunt),
      leave(H.ask.leave),
    ];
    const many = robbers(ctx, e, pl).length;
    return { view: viewOf(ctx, e, 'hostile', fillText(pick(ctx, H.lines), { who: pl.player?.name ?? '' }), options), sub: many > 1 ? fillText(H.many, { n: many }) : H.lone };
  },
  reckoning: (ctx, e, pl) => (e.bond?.stage === 'torn' ? { view: reckoningView(ctx, e, pl), sub: whyNote(ctx, e) } : null),
};

/** Paid, or thought better of it: they leave the traveller alone and go. */
function callOff(ctx: SimContext, e: Entity, pl: Entity): void {
  for (const o of robbers(ctx, e, pl)) {
    if (!o.ai) continue;
    delete o.ai.demand;
    (o.ai.feels ??= {})[pl.id] = 0;
    if (o.actor) o.actor.lastAttacker = null;
    if (o.ai.raid?.prey === pl.id) delete o.ai.raid;
    if (o.ai.band === undefined) quit(ctx, o, pl);
  }
}

/** What the traveller chose, done for real, and the words it brings; the talk ends with it. */
export function sceneChoice(ctx: SimContext, e: Entity, pl: Entity, arg: string | undefined): string {
  const S = ctx.content.scenes;
  const who = pl.player?.name ?? '';
  const say = (l: readonly string[]): string => fillText(pick(ctx, l), { who });
  const coin = ctx.content.rules.currency;
  switch (arg) {
    case 'go':
    case 'mock':
      markScore(ctx, e, pl, S.rival.marks[arg]);
      return say(S.rival.yes[arg]);
    case 'halt': {
      const H = S.rival.halt;
      if (!ctx.rng.chance(H.base + charm(pl, H.charm) + H.hurt * (1 - e.hp / e.maxHp))) return say(S.rival.no);
      surrender(ctx, e, pl, 0);
      delete e.ai?.speaks;
      return say(S.rival.yes.halt);
    }
    case 'vouch': {
      const s = scoreWith(e, pl);
      return s ? vouch(ctx, e, s, pl) : '';
    }
    case 'buy': {
      const n = countItem(bagOf(pl), coin);
      if (n <= 0 || !removeItem(bagOf(pl), coin, n)) return '';
      addItem(bagOf(e), coin, n);
      markScore(ctx, e, pl, S.felled.marks.buy);
      return say(S.felled.yes.buy);
    }
    case 'defy':
      markScore(ctx, e, pl, S.felled.marks.defy);
      return say(S.felled.yes.defy);
    case 'spare':
      if (e.ai) delete e.ai.yielded;
      if (e.actor) e.actor.crouch = false;
      sway(ctx.state.factions, ctx.content.rules.people.remember, e, pl, 0.35);
      markScore(ctx, e, pl, ctx.content.scores.spared);
      return say(S.mercy.yes);
    case 'pay':
    case 'thing': {
      const H = S.holdUp;
      const id = arg === 'pay' ? coin : dearest(ctx, pl);
      const n = arg === 'pay' ? toll(ctx, pl) : 1;
      if (!id || n <= 0 || !removeItem(bagOf(pl), id, n)) return '';
      addItem(bagOf(e), id, n);
      ctx.emit({ type: 'dealt', a: pl.id, b: e.id, coin: arg === 'pay', x: e.pos.x, y: e.pos.y, z: e.z });
      markScore(ctx, e, pl, H.marks[arg], arg === 'thing' ? { item: id } : {});
      know(ctx, pl, e);
      journal(ctx, fillText(H.journal[arg], { name: nameOf(ctx, e), n, item: itemDef(ctx.content, id)?.name.toLowerCase() ?? '', place: placeBy(ctx, e.pos) }));
      callOff(ctx, e, pl);
      return say(H.yes[arg]);
    }
    case 'empty':
      callOff(ctx, e, pl);
      return say(S.holdUp.yes.empty);
    case 'daunt': {
      const D = S.holdUp.daunt;
      if (!ctx.rng.chance(D.base + charm(pl, D.charm) + (odds(ctx, pl, e) - 0.5) * D.odds)) return say(S.holdUp.laugh);
      callOff(ctx, e, pl);
      return say(S.holdUp.yes.daunt);
    }
    default:
      return reckon(ctx, e, pl, arg);
  }
}

/** Words done: whatever was still open between them is decided by what was not said. */
function closed(ctx: SimContext, kind: SceneKind, e: Entity, pl: Entity): void {
  const { state, content } = ctx;
  const ai = e.ai;
  if (!ai || e.dead) return;
  if (e.actor) delete e.actor.act;
  ai.think = content.scenes.grace;
  if (kind === 'mercy' && ai.yielded) ai.yielded.last = state.tick;
  else if (kind === 'arrest' && ai.arrest) ai.arrest.until = state.tick + 100;
  else if (kind === 'rivalMet') {
    const s = scoreWith(e, pl);
    if (!s || s.stand === undefined) return;
    delete s.stand;
    if (!s.duel && heatOf(ctx, e, s) > 0) ctx.emit({ type: 'say', speaker: e.id, text: content.scores.parley.enough });
  } else if (kind === 'reckoning') {
    // Not a word in answer is an answer.
    if (e.bond?.stage === 'torn') walkOut(ctx, e, pl);
  } else if (kind === 'holdUp' && ai.demand) {
    for (const o of robbers(ctx, e, pl)) if (o.ai) delete o.ai.demand;
    ctx.emit({ type: 'say', speaker: e.id, text: pick(ctx, content.scenes.holdUp.fight) });
  }
}

/** Broken off by a blow while the world was not standing still (a friend is off elsewhere). */
function broken(kind: SceneKind, e: Entity, pl: Entity): boolean {
  if (kind === 'holdUp') return !e.ai?.demand;
  if (kind === 'reckoning') return !e.bond;
  if (kind === 'mercy') return !e.ai?.yielded && !e.ai?.bound;
  // Paid by a friend, or out of patience.
  if (kind === 'arrest') return e.ai?.arrest?.who !== pl.id;
  return kind === 'rivalMet' && !scoreWith(e, pl)?.stand && !scoreWith(e, pl)?.settled;
}

const travellers = (ctx: SimContext): Entity[] => Object.values(ctx.state.players).flatMap((id) => ctx.state.entities.get(id) ?? []);

function begin(ctx: SimContext, e: Entity, kind: SceneKind, pl: Entity): void {
  const { state, content } = ctx;
  const S = content.scenes;
  const row = S.rows[kind];
  const o = OPENINGS[kind](ctx, e, pl);
  const p = pl.player;
  if (!o || !p) return;
  ctx.emit({ type: 'say', speaker: e.id, text: o.view.text });
  const all = travellers(ctx);
  if (p.dialogue || p.rest || pl.actor?.sheet.drawing || (p.downed > 0 && kind !== 'felled') || all.some((t) => t.player?.scene) || state.tick - (p.scenes?.[kind] ?? -row.every) < row.every) return;
  (p.scenes ??= {})[kind] = state.tick;
  p.dialogue = o.view;
  const by = all.filter((t) => Math.hypot(t.pos.x - pl.pos.x, t.pos.y - pl.pos.y) < S.party);
  const scene: SceneView = { kind, speaker: e.id, to: pl.id, title: nameOf(ctx, e), sub: o.sub, since: state.tick, still: by.length === all.length };
  for (const t of by) {
    if (!t.player) continue;
    t.player.scene = { ...scene };
    delete t.player.attackQueued;
    if (t.actor) t.actor.charge = null;
  }
  e.angle = Math.atan2(pl.pos.y - e.pos.y, pl.pos.x - e.pos.x);
  if (e.ai && !e.ai.yielded) Object.assign(e.ai, { mode: 'idle', target: null, goal: null });
  if (e.actor) Object.assign(e.actor, { charge: null, wantSwing: null, wantGuard: false });
  act(state, e, row.act, 3);
  // Feet stop where they are: no step is heard or taken while the world waits.
  if (scene.still) for (const b of ctx.query.lively()) if (b.actor?.onGround) b.vel = { x: 0, y: 0 };
  ctx.emit({ type: 'scene', kind, speaker: e.id, player: pl.id, x: e.pos.x, y: e.pos.y, z: e.z });
}

/** Every tick, standing still or not: ends what is over, lets go of friends who have waited long enough, begins what was asked for. */
export function sceneStep(ctx: SimContext): void {
  const { state, content } = ctx;
  const all = travellers(ctx);
  for (const pl of all) {
    const p = pl.player;
    const sc = p?.scene;
    if (!p || !sc) continue;
    const to = state.entities.get(sc.to);
    if (sc.to !== pl.id) {
      if (to?.player?.scene?.speaker !== sc.speaker) delete p.scene;
      continue;
    }
    const e = state.entities.get(sc.speaker);
    if (e && !e.dead && broken(sc.kind, e, pl)) p.dialogue = null;
    if (!e || e.dead || p.dialogue?.speaker !== sc.speaker) {
      delete p.scene;
      for (const t of all) if (t.player?.scene?.to === pl.id) delete t.player.scene;
      if (e) closed(ctx, sc.kind, e, pl);
      continue;
    }
    act(state, e, content.scenes.rows[sc.kind].act, 3);
    const s = sc.kind === 'rivalMet' ? scoreWith(e, pl) : undefined;
    if (s?.stand !== undefined) s.stand = state.tick + 40;
    if (e.ai?.demand) e.ai.demand.until = state.tick + 40;
    if (sc.still && all.length > 1 && state.tick - sc.since > content.scenes.wait) for (const t of all) if (t.player?.scene) t.player.scene.still = false;
  }
  for (const e of ctx.query.lively()) {
    const w = e.ai?.speaks;
    if (!w || !e.ai) continue;
    delete e.ai.speaks;
    const pl = state.entities.get(w.to);
    if (!e.dead && pl?.player && !pl.dead) begin(ctx, e, w.kind, pl);
  }
}
