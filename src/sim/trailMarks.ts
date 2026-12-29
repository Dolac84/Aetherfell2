// The marks a crew leaves behind it below ground to find its way out by: laid hall by hall going in, rubbed out coming home; and what comes of it when somebody knocked one down or turned it
import type { Entity, Group, Groups, PlaceNote, RealmId, SimContext, TrailMark, Vec2 } from '../types';
import { addItem, bagOf, removeItem } from '../types';
import { fillText, sway } from '../content';
import { act } from './acting';
import { landRealm, onLand } from './homes';
import { dice } from './groupChoice';
import { setOff } from './groupClock';
import { noteHaul, sellFinds } from './delving';
import { speak } from './social/barks';
import { hallNear, hallOff, underRoute } from './world/underRoute';
import { PITCH } from './world/underPlan';

/** Within this of a mark, a band going by sees it (m). */
const PASS = 11;
/** Marks are set out this near a traveller, and taken up again past the second (m). */
const SHOW = 85;
const HIDE = 120;
/** An arrow this far (radians) off the way out points somewhere else. */
const OFF = 0.6;
/** Lost, they call out into the dark once in so many looks. */
const CALLS = 9;

const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** Whether somebody has been at it. */
export const touched = (m: TrailMark): boolean => !!m.down || (m.now !== undefined && apart(m.now, m.a) > OFF);

/** The kinds of group whose way below ground is dug hall by hall. */
export const below = (ctx: SimContext, kind: string): boolean => ctx.content.realms[ctx.content.groups[kind]?.realm ?? landRealm(ctx.content)]?.ground === 'lattice';

/** Making for home, by its own kind's word for it. */
export const homeLeg = (ctx: SimContext, g: Group): { id: string; to: Vec2 } => ({ id: ctx.content.groups[g.kind]?.journeys.find((j) => ctx.content.journeys[j]?.to === 'home') ?? 'home', to: { ...g.home } });

/** Setting off into the dark: every hall on the way there will have a mark, its arrow back toward the one before. */
export function planTrail(ctx: SimContext, g: Group): void {
  const j = ctx.content.journeys[g.journey];
  if (!ctx.content.groups[g.kind]?.marks) return;
  if (j?.to === 'hall' && g.journey !== ctx.content.groups[g.kind]?.marks?.strays) {
    let last = g.from;
    const marks: TrailMark[] = [];
    for (const p of [...(g.via ?? []), g.to]) {
      if (Math.hypot(p.x - last.x, p.y - last.y) < 3) continue;
      marks.push({ x: p.x, y: p.y, a: Math.atan2(last.y - p.y, last.x - p.x) });
      last = p;
    }
    g.trail = { marks, laid: 0 };
  }
}

/** The way a trail gives it: home along its own marks, or in along those of whoever it is after. Null: no trail to go by. */
export function byTrail(ctx: SimContext, g: Group, at: Vec2): Vec2[] | null {
  const j = ctx.content.journeys[g.journey];
  if (g.trail && j?.to === 'home') return g.trail.marks.slice(0, g.trail.laid).reverse();
  const prey = j?.to === 'prey' ? ctx.state.groups?.list.find((o) => o.id === g.target && !o.lost) : undefined;
  if (!prey?.trail?.laid || (prey.journey !== ctx.content.groups[prey.kind]?.marks?.strays && ctx.content.journeys[prey.journey]?.to !== 'hall')) return null;
  const marks = prey.trail.marks.slice(0, prey.trail.laid);
  // Onto the trail where it passes nearest.
  const d = marks.map((m) => Math.hypot(m.x - at.x, m.y - at.y));
  const on = d.indexOf(Math.min(...d));
  const first = marks[on];
  const way = first && underRoute(ctx.state.seed, at, first);
  return way ? [...way, ...marks.slice(on)] : null;
}

/** One of them says something about it, if a traveller is by to hear. */
function remark(ctx: SimContext, g: Group, moment: string): void {
  for (const id of g.live ?? []) {
    const e = ctx.state.entities.get(id);
    if (e?.ai?.band === g.id && !e.dead && speak(ctx, e, moment)) return;
  }
}

/** Iron on stone, three and three: anyone in the halls about can hear it, and go by it. */
function knock(ctx: SimContext, g: Group): void {
  const e = (g.live ?? []).map((id) => ctx.state.entities.get(id)).find((x) => x?.ai?.band === g.id && !x.dead && !x.ai.asleep);
  if (!e) return;
  ctx.emit({ type: 'living', act: 'knock', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z });
  speak(ctx, e, 'trail.call');
}

/** The way out is lost: they stay about `at` for as long as their light and their food hold. */
function strand(ctx: SimContext, g: Group, at: Vec2, strays: string): void {
  setOff(ctx, g, { id: strays, to: { ...at } }, at);
  remark(ctx, g, 'trail.lost');
  tellAbove(ctx, g, { what: 'crewLate', by: g.name, at: { ...at }, realm: ctx.state.realm });
}

/** One look at where a group is by the marks: laying its own, following them out, or following somebody else's in. */
export function goByMarks(ctx: SimContext, g: Group, at: Vec2): void {
  const { content } = ctx;
  const j = content.journeys[g.journey];
  const kind = content.groups[g.kind];
  if (g.stage === 'out' && j?.to === 'prey') return followIn(ctx, g, at);
  const [t, M] = [g.trail, kind?.marks];
  if (!t || !M) return;
  if (g.journey === M.strays) {
    // Somebody set the mark right that sent them wrong: they know where they are again.
    const last = t.marks[t.laid - 1];
    if (g.led === undefined && last && !touched(last)) {
      setOff(ctx, g, homeLeg(ctx, g), at);
      remark(ctx, g, 'trail.found');
    } else if ((ctx.state.tick / content.rules.groups.every) % CALLS < 1) {
      if (g.led !== undefined) remark(ctx, g, 'trail.led');
      else knock(ctx, g);
    }
    return;
  }
  if (j?.to === 'hall') {
    if (g.stage === 'there' && t.laid < t.marks.length) {
      t.laid = t.marks.length;
      // While they are busy something comes blundering by the way they came.
      const r = dice(ctx.state, g.id, g.end ^ 0x7a11);
      const m = r.chance(M.mishap) ? t.marks[Math.floor(r.range(0, Math.max(1, t.marks.length - 1)))] : undefined;
      if (m && m.id === undefined) m.down = true;
    }
    for (let m = t.marks[t.laid]; m && Math.hypot(m.x - at.x, m.y - at.y) < PASS; m = t.marks[t.laid]) {
      t.laid++;
      pile(ctx, g, m);
    }
    return;
  }
  if (j?.to !== 'home') return;
  // Home by the clock with nobody about: whichever mark was touched is where they went wrong.
  const home = g.stage === 'there';
  for (let m = t.marks[t.laid - 1]; m && (home || Math.hypot(m.x - at.x, m.y - at.y) < PASS); m = t.marks[t.laid - 1]) {
    if (touched(m)) {
      const wrong = m.down ? hallOff(ctx.state.seed, m, [24, 60], ctx.state.tick) : pointed(ctx, m);
      return strand(ctx, g, wrong ?? m, M.strays);
    }
    rub(ctx, m);
    t.laid--;
  }
  if (!t.laid) delete g.trail;
}

/** Whoever of them is nearest stoops and piles the stones, for anyone there to see and hear. */
function pile(ctx: SimContext, g: Group, m: TrailMark): void {
  let by: Entity | undefined;
  for (const id of g.live ?? []) {
    const e = ctx.state.entities.get(id);
    if (e && !e.dead && e.ai?.band === g.id && (!by || Math.hypot(e.pos.x - m.x, e.pos.y - m.y) < Math.hypot(by.pos.x - m.x, by.pos.y - m.y))) by = e;
  }
  if (!by) return;
  act(ctx.state, by, 'reach', 1.4);
  ctx.emit({ type: 'living', act: 'stack', entity: by.id, x: m.x, y: m.y, z: by.z });
}

/** Where a turned arrow sends them: a hall on that way, if one can be walked to; else no farther than the mark. */
function pointed(ctx: SimContext, m: TrailMark): Vec2 {
  const a = m.now ?? m.a;
  for (const n of [2, 1]) {
    const h = hallNear(ctx.state.seed, m.x + Math.cos(a) * PITCH * n, m.y + Math.sin(a) * PITCH * n);
    const way = h && Math.hypot(h.x - m.x, h.y - m.y) > PITCH / 2 ? underRoute(ctx.state.seed, m, h) : null;
    if (h && way && way.length <= n + 2) return h;
  }
  return m;
}

/** Thieves on the trail of a crew: a mark somebody touched, and they have lost it. */
function followIn(ctx: SimContext, g: Group, at: Vec2): void {
  const prey = ctx.state.groups?.list.find((o) => o.id === g.target);
  const t = prey?.trail;
  if (!t) return;
  const by = t.marks.slice(0, t.laid).find((m) => touched(m) && Math.hypot(m.x - at.x, m.y - at.y) < PASS);
  if (!by) return;
  remark(ctx, g, 'trail.gone');
  setOff(ctx, g, homeLeg(ctx, g), at);
  // Not that one again tonight.
  for (const k of Object.keys(g.needs)) g.needs[k] = 0;
}

function rub(ctx: SimContext, m: TrailMark): void {
  if (m.id === undefined) return;
  const e = ctx.state.entities.get(m.id);
  if (e) {
    ctx.emit({ type: 'living', act: 'topple', entity: e.id, x: e.pos.x, y: e.pos.y, z: e.z });
    ctx.state.entities.delete(e.id);
  }
  delete m.id;
}

/** Marks near a traveller stand there for real; what was done to them is kept when nobody is by. */
export function showMarks(ctx: SimContext, G: Groups, players: readonly Entity[]): void {
  const { state, content } = ctx;
  for (const g of G.list) {
    const M = content.groups[g.kind]?.marks;
    if (!g.trail || !M) continue;
    g.trail.marks.forEach((m, i) => {
      const e = m.id === undefined ? undefined : state.entities.get(m.id);
      const d = Math.min(...players.map((p) => Math.hypot(p.pos.x - m.x, p.pos.y - m.y)));
      if (m.id !== undefined) {
        // Kicked to pieces, or turned: either way it is known what they will find.
        if (!e || e.dead) {
          m.down = true;
          caught(ctx, g, m, players, true);
        } else {
          const was = touched(m);
          if (e.def === M.down) m.down = true;
          else delete m.down;
          if (apart(e.angle, m.now ?? m.a) > 0.05) m.now = e.angle;
          if (touched(m) !== was) caught(ctx, g, m, players, !was);
          if (d <= HIDE) return;
          state.entities.delete(e.id);
        }
        delete m.id;
      }
      if (i >= (g.trail?.laid ?? 0) || d > SHOW || !ctx.tiles.loaded(m.x, m.y)) return;
      const s = spotBy(ctx, m);
      if (!s) return;
      const z = ctx.tiles.ground(s.x, s.y);
      const it = ctx.spawn(m.down ? M.down : M.thing, s.x, s.y, { z, prevZ: z, angle: m.now ?? m.a });
      m.id = it.id;
    });
  }
}

/** Somebody at a mark with its own people by to see: spoiled, they are furious; put right, they are glad of it. */
function caught(ctx: SimContext, g: Group, m: TrailMark, players: readonly Entity[], bad: boolean): void {
  const who = players.find((p) => Math.hypot(p.pos.x - m.x, p.pos.y - m.y) < 7);
  if (!who) return;
  const R = ctx.content.rules.people;
  const saw = (g.live ?? []).flatMap((id) => {
    const e = ctx.state.entities.get(id);
    return e?.ai?.band === g.id && !e.dead && Math.hypot(e.pos.x - m.x, e.pos.y - m.y) < R.witness ? [e] : [];
  });
  for (const e of saw) sway(ctx.state.factions, R.remember, e, who, bad ? -R.hurt * 1.5 : R.saved);
  saw.some((e) => speak(ctx, e, bad ? 'trail.spoiled' : 'trail.righted', who));
}

/** Beside the way through the hall, where nobody trips on it. */
function spotBy(ctx: SimContext, m: TrailMark): Vec2 | null {
  for (let i = 0; i < 10; i++) {
    const a = m.a + Math.PI / 2 + i * 2.4;
    const r = 1.6 + (i % 3) * 0.5;
    const p = { x: m.x + Math.cos(a) * r, y: m.y + Math.sin(a) * r };
    if (!ctx.tiles.blocked(p.x, p.y) && !ctx.tiles.info(p.x, p.y).liquid) return p;
  }
  return null;
}

/** The marks of a group that is no more to be, taken out of the world. */
export function dropMarks(ctx: SimContext, g: Group): void {
  for (const m of g.trail?.marks ?? []) if (m.id !== undefined) ctx.state.entities.delete(m.id);
  delete g.trail;
}

/** Strayed, and following a traveller: true while they do. By a mark they know, or their own stair, they thank whoever led them, and go home. */
export function ledOut(ctx: SimContext, g: Group, hands: readonly Entity[], mid: Vec2): boolean {
  const { state, content } = ctx;
  const M = content.groups[g.kind]?.marks;
  const who = g.led === undefined ? undefined : state.entities.get(g.led);
  if (!M || !who || who.dead || g.journey !== M.strays || Math.hypot(who.pos.x - mid.x, who.pos.y - mid.y) > 70) {
    if (g.led !== undefined) remark(ctx, g, 'trail.lost');
    delete g.led;
    return false;
  }
  const t = g.trail;
  // The last one they came to is the one that sent them wrong.
  const known = t?.marks.slice(0, t.laid).findIndex((m) => !touched(m) && Math.hypot(m.x - mid.x, m.y - mid.y) < PASS) ?? -1;
  if (known < 0 && Math.hypot(g.home.x - mid.x, g.home.y - mid.y) > 24) {
    for (const e of hands) if (e.ai) e.ai.trek = { x: who.pos.x, y: who.pos.y };
    g.end = Math.max(g.end, state.tick + content.rules.groups.every * 4);
    return true;
  }
  delete g.led;
  if (t) {
    for (const m of t.marks.slice(known + 1)) rub(ctx, m);
    t.laid = known + 1;
  }
  const r = dice(state, g.id, state.tick);
  const coin = content.rules.currency;
  let paid = 0;
  for (const e of hands) {
    sway(state.factions, content.rules.people.remember, e, who, content.rules.people.saved);
    const n = Math.min(bagOf(e).find((s) => s.id === coin)?.count ?? 0, Math.round(r.range(M.thanks[0], M.thanks[1])));
    if (n > 0 && removeItem(bagOf(e), coin, n)) paid += n;
  }
  if (paid) addItem(bagOf(who), coin, paid);
  state.journal.push({ tick: state.tick, day: state.weather.day, text: fillText(content.talk.trail.journal, { name: g.name, fee: paid }) });
  const speaker = hands[0];
  if (speaker) ctx.emit({ type: 'say', speaker: speaker.id, text: fillText(paid ? content.talk.trail.thanks : content.talk.trail.thanksOnly, { fee: paid }) });
  tellAbove(ctx, g, { what: 'ledOut', by: who.player?.name ?? 'a stranger', got: g.name });
  setOff(ctx, g, homeLeg(ctx, g), mid);
  for (const e of hands) if (e.ai) e.ai.trek = { ...(g.via?.[0] ?? g.to) };
  return true;
}

/** Word of them in the town over their stair: it goes on that place's record. */
export function tellAbove(ctx: SimContext, g: Group, n: Omit<PlaceNote, 'place'>): void {
  const { state } = ctx;
  const town = townAbove(ctx, g);
  if (town !== undefined && state.ledger) (state.ledger.waiting ??= []).push({ place: town, ...n });
}

function townAbove(ctx: SimContext, g: Group): number | undefined {
  const { state, content } = ctx;
  const land: RealmId = landRealm(content);
  let best: number | undefined;
  let bd = 2500;
  for (const l of state.stash[land]?.locations ?? []) {
    const d = Math.hypot(l.pos.x - g.home.x, l.pos.y - g.home.y);
    if (d < bd && content.groups[g.kind]?.homes.includes(l.kind)) [best, bd] = [l.id, d];
  }
  return best;
}

/** Home by their stair: what they brought up goes onto the racks of the town above. */
export function sellAbove(ctx: SimContext, g: Group): void {
  const town = g.cargo?.length ? townAbove(ctx, g) : undefined;
  if (town === undefined) return;
  noteHaul(g, (g.cargo ?? []).map((s) => s.id));
  onLand(ctx, (there) => {
    const loc = there.state.locations[town];
    if (loc) sellFinds(there, g, loc);
  });
  delete g.cargo;
  delete g.haul;
  tellAbove(ctx, g, { what: 'crewBack', by: g.name });
}

