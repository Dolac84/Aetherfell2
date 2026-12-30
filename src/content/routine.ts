// Where a townsperson means to be right now: their role's routine for this part of the day, one place per day.
import type { Content, Entity, SimState } from '../types';
import { dayPart, isNight } from './day';
import { rainAt } from './skyWeather';

const PARTS = ['night', 'morning', 'afternoon', 'evening'];

/**
 * The place word ('home', 'square', 'tavern'...) this person is heading for now. The role's routine
 * for the part of the day (or the shared `rules.routine`) lists choices; each person keeps one for
 * the whole of a day part, picked from their id and the day, so folk scatter differently every day.
 * Rain or a bitter day, or a town shaken below `rules.places.keepIn` safety (raids, killings), sends them to the rain list: they keep indoors. Words they have no spot for are skipped (then the shared list); home is the last resort.
 * The AI walks there and the social system tells you where someone is from the same answer.
 */
export function hauntNow(content: Content, st: Pick<SimState, 'weather' | 'ledger'>, e: Entity): string {
  const w = st.weather;
  const n = e.npc;
  if (!n) return 'home';
  const { day } = content.rules;
  const role = content.roles[n.role]?.routine ?? {};
  const shared = content.rules.routine;
  const part = dayPart(day, w);
  const day0 = !isNight(day, w);
  const wet = day0 && ((!n.realm && st.ledger?.books[n.locationId]?.bitter) || (n.realm ? 1 : st.ledger?.books[n.locationId]?.safety ?? 1) < content.rules.places.keepIn || rainAt(content.sky, w, e.pos.x, e.pos.y, e.z) > 0.3);
  // 'home' is always theirs: it is kept as `npc.home`, not among the haunts.
  const has = (l: readonly string[] | undefined): string[] => (l ?? []).filter((k) => k === 'home' || k in n.haunts);
  // Their own list first; if this place has none of it (no smithy here), the shared one.
  let list = has(wet ? (role.rain ?? shared.rain) : role[part]);
  if (list.length === 0) list = has(wet ? shared.rain : shared[part]);
  if (list.length === 0) return 'home';
  const pick = Math.abs((e.id * 73856093) ^ (w.day * 19349663) ^ ((PARTS.indexOf(part) + (wet ? 4 : 0)) * 83492791)) % list.length;
  return list[pick] ?? 'home';
}
