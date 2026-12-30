// Old scores near a traveller: what a fight leaves between two people is noted as it happens, and someone who meets their traveller again says so
import type { DamageKind, Entity, Group, Score, ScoreMark, SimContext, SimSystem } from '../../types';
import { fillText, itemDef } from '../../content';
import { hideFrom, lieInWait } from '../ambush';
import { wayOf } from '../comings';
import { fearOf } from '../rivalArms';
import { ended } from '../rivalKeep';
import { makeGood } from './parley';
import { heatOf, holds, know, learn, markScore, placeBy, travellerNamed } from '../scoreMarks';
import { sees, sightRange } from '../witness';
import { speakTo } from '../scenes';

/** Where a traveller's blows told most on them, and by what: they carry the mark of it when they come back. */
function wound(e: Entity, by: Entity): Pick<ScoreMark, 'part' | 'harm'> {
  const part = Object.entries(e.limbHarm ?? {}).sort((a, b) => Math.max(...b[1]) - Math.max(...a[1]))[0]?.[0] ?? 'torso';
  const harm = fearOf(e, by.player?.name ?? '');
  return harm ? { part, harm } : {};
}

/** Reads this tick's blows, falls and deaths, and once a second looks at whoever is running from a traveller or has met theirs again. */
export const scoreSystem: SimSystem = (ctx: SimContext) => {
  const { state, content } = ctx;
  const R = content.scores;
  const traveller = (id: number | null | undefined): Entity | undefined => {
    const e = id === null || id === undefined ? undefined : state.entities.get(id);
    return e?.player ? e : undefined;
  };
  for (const ev of ctx.heard) {
    if (ev.type === 'severed') {
      const e = state.entities.get(ev.entity);
      const by = traveller(e?.actor?.lastAttacker);
      if (e && !e.dead && e.hp > 0 && by) markScore(ctx, e, by, R.maimed, { part: ev.region });
    } else if (ev.type === 'hit') {
      const down = traveller(ev.target);
      const by = state.entities.get(ev.source);
      struck(ctx, state.entities.get(ev.target), by, ev.kind);
      if (!down?.player || down.player.downed <= 0 || !by || by.dead || !holds(ctx, by)) continue;
      if (markScore(ctx, by, down, R.felled, {}, true)) speakTo(by, 'felled', down.id);
      know(ctx, down, by);
    }
  }
  for (const k of state.queues.kills) {
    const e = state.entities.get(k.victim);
    if (e?.scores?.length) ended(ctx, e, state.entities.get(k.killer), placeBy(ctx, e.pos));
  }
  for (const e of ctx.query.lively()) {
    if (e.ai?.lurk) lieInWait(ctx, e);
    if (e.scores) standOff(ctx, e);
    if ((state.tick + e.id) % 20 !== 0 || e.dead || !e.ai || !holds(ctx, e)) continue;
    const by = traveller(e.actor?.lastAttacker);
    if (by && e.ai.mode === 'flee' && e.hp < e.maxHp * R.hurt && markScore(ctx, e, by, R.fled, wound(e, by), true)) speakTo(e, 'rivalMade', by.id);
    if (e.scores) meet(ctx, e);
  }
  if (state.tick % R.look === 0) seenAbout(ctx);
};

/** Their traveller in sight: words first, true ones; one still wanting it settled comes for them, whatever they were waiting at. */
function meet(ctx: SimContext, e: Entity): void {
  const { state, content } = ctx;
  const R = content.scores;
  const g = state.groups?.list.find((x) => x.id === e.ai?.band && content.groups[x.kind]?.lone);
  if (!e.ai || e.ai.lurk) return;
  let met = false;
  for (const s of e.scores ?? []) {
    const p = Object.values(state.players).map((id) => state.entities.get(id)).find((o) => o?.player?.name === s.with);
    if (!p || p.dead || (p.player?.downed ?? 0) > 0 || !e.ai) continue;
    const d = Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y);
    if (d > sightRange(ctx, R.spot, p.pos.x, p.pos.y, p.z + 1.2) || !sees(ctx, e, p.pos.x, p.pos.y, p.z + 1.2)) continue;
    met = true;
    const talked = state.tick - (s.met ?? -R.regreet) < R.regreet;
    if (s.duel || (s.stand ?? 0) > state.tick) continue;
    const wants = !!g && (g.needs.grudge ?? 0) >= R.cold && heatOf(ctx, e, s) > 0 && !e.ai.yielded;
    const way = wants && !talked ? wayOf(ctx, e, s) : 'face';
    if (way === 'ambush' && hideFrom(ctx, e, p)) return;
    if (wants && g && d > R.greet && (s.watched ?? 0) < R.watch && watch(ctx, e, g, s, p, d)) continue;
    if (wants) e.ai.trek = { x: p.pos.x, y: p.pos.y };
    if (d > R.greet || talked) continue;
    s.met = state.tick;
    // Words before blows: they walk up, say theirs, and hold off a while to hear what the traveller has to say.
    s.stand = state.tick + R.parley.ticks;
    delete s.said;
    know(ctx, p, e);
    learn(ctx, p, e.id, fillText(R.metAgain, { place: placeBy(ctx, e.pos) }));
  }
  if (!met && g) prowl(ctx, e, g);
}

/** Waiting by a place for a traveller who is about but out of sight: they keep to its edge, on the side the traveller is. */
function prowl(ctx: SimContext, e: Entity, g: Group): void {
  const { state, content } = ctx;
  const R = content.scores;
  const l = g.stage === 'there' && content.journeys[g.journey]?.to === 'quarry' && (g.needs.grudge ?? 0) >= R.cold ? state.locations[g.target ?? -1] : undefined;
  if (!l || !e.ai || e.ai.mode === 'flee' || e.ai.yielded) return;
  const p = (e.scores ?? []).filter((s) => heatOf(ctx, e, s) > 0).map((s) => travellerNamed(state, s.with)).find((o) => !!o && !o.dead && Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) < R.comings.prowl);
  if (!p) return;
  const [dx, dy] = [p.pos.x - l.pos.x, p.pos.y - l.pos.y];
  const off = Math.hypot(dx, dy) || 1;
  const r = Math.max(l.radius * R.comings.edge, off - R.greet);
  const to = { x: l.pos.x + (dx / off) * r, y: l.pos.y + (dy / off) * r };
  if (Math.hypot(to.x - e.pos.x, to.y - e.pos.y) > 6) e.ai.trek = to;
}

/** Not yet sure of the traveller: they keep their distance in plain sight and take in what is in the traveller's hands. Seen enough, they go off to get ready for it. */
function watch(ctx: SimContext, e: Entity, g: Group, s: Score, p: Entity, d: number): boolean {
  const { state, content } = ctx;
  const R = content.scores;
  if (!e.ai || e.actor?.lastAttacker === p.id) return false;
  delete e.ai.trek;
  if (d < R.shy) e.ai.trek = { x: e.pos.x + ((e.pos.x - p.pos.x) / d) * 12, y: e.pos.y + ((e.pos.y - p.pos.y) / d) * 12 };
  else e.angle = Math.atan2(p.pos.y - e.pos.y, p.pos.x - e.pos.x);
  s.watched = (s.watched ?? 0) + 20;
  const held = p.actor?.weapon ? itemDef(content, p.actor.weapon) : undefined;
  const kind = held?.weapon?.shoots ? 'pierce' : held?.weapon?.kind;
  if (kind) note(e, s.with, kind, 1);
  if (s.watched < R.watch) return true;
  // Nothing they are not ready for: now they come.
  if (s.ready !== undefined && fearOf(e, s.with) === s.ready) return false;
  g.needs.ready = 1;
  if (g.stage === 'there') g.end = state.tick;
  return true;
}

/** Remembers one kind of harm from a traveller. */
function note(e: Entity, who: string, kind: DamageKind, n: number): void {
  if (!e.ai) return;
  const of = ((e.ai.saw ??= {})[who] ??= {});
  of[kind] = (of[kind] ?? 0) + n;
}

/** A blow landed: whoever took it from a traveller knows that kind of harm now, talk is over if there was any, and an agreed fight may be decided. */
function struck(ctx: SimContext, t: Entity | undefined, by: Entity | undefined, kind: DamageKind | undefined): void {
  if (!t || !by) return;
  if (by.player && t.ai && holds(ctx, t)) {
    if (kind) note(t, by.player.name, kind, 3);
    for (const s of t.scores ?? []) if (s.with === by.player.name) delete s.stand;
    // Hit in their cover: up, and at it.
    if (t.ai.lurk) {
      delete t.ai.lurk;
      t.ai.think = 0;
      if (t.actor) t.actor.crouch = false;
    }
  }
  const [e, p] = by.player ? [t, by] : [by, t];
  const s = e.scores?.find((x) => x.duel && x.with === p.player?.name);
  const half = ctx.content.scores.parley.half;
  if (!s?.duel || e.dead || e.hp <= 0) return;
  const beat = e.hp < s.duel.mine * half;
  if (beat || p.hp < s.duel.theirs * half) endDuel(ctx, e, s, beat);
}

/** An agreed fight is decided: both sides stop, and it is over between them. */
function endDuel(ctx: SimContext, e: Entity, s: Score, beat: boolean): void {
  const P = ctx.content.scores.parley;
  delete s.duel;
  if (e.actor) Object.assign(e.actor, { swing: null, charge: null, wantSwing: null, wantGuard: false, crouch: false });
  if (e.ai) {
    Object.assign(e.ai, { mode: 'idle', target: null, goal: null, think: 60 });
    delete e.ai.yielded;
  }
  makeGood(ctx, e, s, { what: P.marks.duel });
  ctx.emit({ type: 'say', speaker: e.id, text: fillText(beat ? P.won : P.lost, { who: s.with }) });
}

/** Standing off: weapon down, facing the traveller, until heard out or out of patience. */
function standOff(ctx: SimContext, e: Entity): void {
  const { state, content } = ctx;
  for (const s of e.scores ?? []) {
    if (s.duel && e.ai?.yielded) endDuel(ctx, e, s, true);
    if (s.duel && state.tick > s.duel.until) delete s.duel;
    if (s.stand === undefined || !e.ai) continue;
    const p = travellerNamed(state, s.with);
    // Still talking: they do not cut anyone off.
    if (p?.player?.dialogue?.speaker === e.id) s.stand = Math.max(s.stand, state.tick + 20);
    if (state.tick < s.stand && p) {
      const d = Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y);
      const near = content.scenes.near;
      Object.assign(e.ai, { mode: s.said || d <= near ? 'idle' : d > near * 2 ? 'run' : 'goto', target: null, goal: s.said || d <= near ? null : { x: p.pos.x, y: p.pos.y }, think: Math.max(e.ai.think, 5) });
      delete e.ai.path;
      delete e.ai.aim;
      if (!s.said && d <= near) {
        s.said = true;
        speakTo(e, 'rivalMet', p.id);
      }
      if (e.actor) e.actor.wantGuard = false;
      delete e.ai.trek;
      e.angle = Math.atan2(p.pos.y - e.pos.y, p.pos.x - e.pos.x);
    } else {
      delete s.stand;
      if (heatOf(ctx, e, s) > 0) ctx.emit({ type: 'say', speaker: e.id, text: content.scores.parley.enough });
    }
  }
}

/** A traveller in a place, in plain sight of its folk: they can say so to whoever asks later. */
function seenAbout(ctx: SimContext): void {
  const { state, content } = ctx;
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id);
    if (!p?.player || p.dead) continue;
    const l = state.locations.find((o) => !!content.sites[o.kind]?.villagers?.length && Math.hypot(o.pos.x - p.pos.x, o.pos.y - p.pos.y) < o.radius);
    if (!l) continue;
    const z = p.z + 1.2;
    if (ctx.query.near(p.pos.x, p.pos.y, sightRange(ctx, content.rules.people.witness, p.pos.x, p.pos.y, z)).some((o) => o.npc?.locationId === l.id && !o.dead && sees(ctx, o, p.pos.x, p.pos.y, z))) state.queues.places.push({ place: l.id, what: content.scores.seenNote, by: p.player.name });
  }
}
