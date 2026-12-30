// Everyone's hunger, tiredness and cold as felt in the body: travellers' grow and ease here, and each stage reached puts on its status
import type { Entity, SimContext, SimSystem } from '../../types';
import { isNight, skyOver, ticksPerHour } from '../../content';
import { feltCold, landChill } from './feltCold';

/**
 * One look a second (rules.travel.every). Travellers' hunger and rest grow by their perDay in content/needs.ts, the
 * same as townsfolk's (sim/ecology/needs.ts), and ease by the same food and beds (`sate`). Cold follows the land's chill
 * where you stand: the numbers the frost on the screen reads (content/screenFeel.ts). For travellers and folk alike each
 * stage reached puts on its status: the statuses slow stamina and healing (Sheet rested and mends), and the worst hurt.
 * The world's Pause needs switch clears the statuses (and a traveller's needs) until it is off again.
 */
export const travelSystem: SimSystem = (ctx) => {
  const { state, content } = ctx;
  const R = content.rules.travel;
  if (state.tick % R.every !== 0) return;
  if (state.tick % (R.every * 10) === 0) bitterDays(ctx);
  const on = !state.cheats?.noNeeds;
  const hours = R.every / ticksPerHour(content);
  for (const id of Object.values(state.players)) {
    const e = state.entities.get(id);
    const a = e?.actor;
    if (!e || !a || e.dead) continue;
    if (!on) {
      if (a.sheet.needs || a.sheet.rested !== undefined || a.sheet.mends !== undefined) clear(ctx, e);
      continue;
    }
    const n = (a.sheet.needs ??= {});
    for (const need of Object.keys(R.stages)) {
      const v = n[need] ?? 0;
      if (need === R.chill.need) {
        const aim = chillOn(ctx, e);
        n[need] = aim > v ? Math.min(aim, v + R.chill.rise * hours) : Math.max(aim, v - R.chill.fall * hours);
      } else {
        const def = content.needs[need];
        if (def) n[need] = Math.min(1, v + (def.perDay * hours) / 24);
      }
      stage(ctx, e, need, n[need] ?? 0);
    }
    ease(ctx, e);
  }
  // Folk's needs grow by the hour in sim/ecology/needs.ts; here they are felt the same way.
  for (const e of ctx.query.lively()) {
    const n = e.actor?.sheet.needs;
    if (e.player || !n || e.dead) continue;
    // Everyone on foot feels the cold as travellers do, but is used to it; each is asked now and then.
    if (on && (state.tick / R.every + e.id) % FOLK === 0) {
      const aim = Math.min(R.chill.hardy, chillOn(ctx, e) * (e.ai?.chore ? R.chill.work : 1));
      const v = n[R.chill.need] ?? 0;
      const to = aim > v ? Math.min(aim, v + R.chill.rise * hours * FOLK) : Math.max(aim, v - R.chill.fall * hours * FOLK);
      // In whole hundredths: friends are sent every change, and a city's worth of tiny ones crowds out the rest.
      n[R.chill.need] = Math.abs(to - v) < 0.01 && to !== aim ? v : Math.round(to * 100) / 100;
    }
    if (!on) {
      if (e.actor!.sheet.rested !== undefined || e.actor!.sheet.mends !== undefined) clear(ctx, e, true);
      continue;
    }
    for (const need of Object.keys(R.stages)) if (need in n) stage(ctx, e, need, n[need] ?? 0);
    ease(ctx, e);
  }
};

/** Folk are asked in turns, so many looks apart. */
const FOLK = 5;

/** Places near a traveller where the day itself is bitter: their folk keep indoors (content/routine.ts). */
function bitterDays(ctx: SimContext): void {
  const { state, content } = ctx;
  if (state.realm !== 'overworld' || !state.ledger) return;
  for (const l of state.locations) {
    const b = state.ledger.books[l.id];
    if (!b || !ctx.awake(l.pos.x, l.pos.y)) continue;
    if (landChill(state, l.pos.x, l.pos.y, ctx.tiles.ground(l.pos.x, l.pos.y), true, 0) >= content.rules.travel.chill.bitter) b.bitter = true;
    else delete b.bitter;
  }
}

/** Puts on the highest stage this need has reached and takes off its others. */
function stage(ctx: SimContext, e: Entity, need: string, v: number): void {
  const list = ctx.content.rules.travel.stages[need] ?? [];
  let top = -1;
  list.forEach((s, i) => {
    if (v >= s.at) top = i;
  });
  list.forEach((s, i) => {
    if (i !== top) {
      delete e.status[s.status];
      return;
    }
    if (!((e.status[s.status] ?? 0) > 0)) ctx.emit({ type: 'statusOn', entity: e.id, status: s.status });
    // Lasts past the next look, which renews it while the need stays.
    e.status[s.status] = ctx.content.rules.travel.every * 3;
  });
}

/** Stamina back and healing done, from every status on the body that slows them. */
function ease(ctx: SimContext, e: Entity): void {
  const s = e.actor!.sheet;
  let rest = 1;
  let mend = 1;
  for (const [id, t] of Object.entries(e.status)) {
    const d = t > 0 ? ctx.content.statuses[id] : undefined;
    rest *= d?.rest ?? 1;
    mend *= d?.mend ?? 1;
  }
  if (rest === 1) delete s.rested;
  else s.rested = rest;
  if (mend === 1) delete s.mends;
  else s.mends = mend;
}

/** Paused: none of their statuses, nothing slowed, and a traveller has no needs (folk keep theirs). */
function clear(ctx: SimContext, e: Entity, keep = false): void {
  const s = e.actor!.sheet;
  for (const list of Object.values(ctx.content.rules.travel.stages)) for (const st of list) delete e.status[st.status];
  if (!keep) delete s.needs;
  delete s.rested;
  delete s.mends;
}

/** How cold it is where `e` stands, 0..most: the land's chill under an open sky (colder at night, worse soaked),
 * cold on the body, less by a fire, none while warmed by a hot drink. */
function chillOn(ctx: SimContext, e: Entity): number {
  const { state, content } = ctx;
  const open = skyOver(content, state.realm) && state.volume.openSky(e.pos.x, e.pos.y, e.z + 1.8);
  const night = isNight(content.rules.day, state.weather) ? 1 : 0;
  return feltCold(state, e, landChill(state, e.pos.x, e.pos.y, ctx.tiles.ground(e.pos.x, e.pos.y), open, night));
}
