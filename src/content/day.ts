import type { Content, DayPart, DayRules, RealmId, YearClock } from '../types';
import { sunLift } from './yearClock';
export type { DayPart };

/**
 * The one day-and-night clock. Times are a share of the day: 0 is midnight, 0.25 six in the
 * morning, 0.5 noon. Every system that cares whether it is night (creatures waking, birdsong,
 * auroras, greetings, the sun's path) asks here, so changing the hours in content/rules.ts
 * changes them everywhere at once. The year (yearClock.ts) lengthens and shortens the light, so a time is always asked with its day.
 */

/** How high the sun stands, -1 (straight down) .. 1 (overhead). Above 0 it is up. */
export function sunHeight(day: DayRules, w: YearClock): number {
  const lift = sunLift(w);
  return (Math.sin((w.time - day.sunrise) * Math.PI * 2) + lift) / (1 + Math.abs(lift));
}

/** How much later night falls, and earlier it ends, than on an even day (share of the day; - in winter). */
export function longer(w: YearClock): number {
  return Math.asin(sunLift(w)) / (Math.PI * 2);
}

/** Angle of the sun along its path (radians), for drawing it and its light. */
export function sunAngle(day: DayRules, time: number): number {
  return (time - day.sunrise) * Math.PI * 2;
}

/** Night for creatures and people: from nightFrom until nightUntil, both moved by the season. */
export function isNight(day: DayRules, w: YearClock): boolean {
  const l = longer(w);
  return w.time >= day.nightFrom + l || w.time < day.nightUntil - l;
}

/** Is there a sky over this realm (weather, rain, lightning)? Not under rock. */
export function skyOver(content: Pick<Content, 'realms'>, realm: RealmId): boolean {
  return content.realms[realm]?.sky !== false;
}

/** Is it dark here right now? Night under the sky; always under rock (a realm without sky). Creatures and wildlife ask this. */
export function isDark(content: Pick<Content, 'rules' | 'realms'>, realm: RealmId, w: YearClock): boolean {
  return content.realms[realm]?.sky === false || isNight(content.rules.day, w);
}

export function dayPart(day: DayRules, w: YearClock): DayPart {
  if (isNight(day, w)) return 'night';
  if (w.time < day.morningUntil) return 'morning';
  if (w.time < day.afternoonUntil + Math.min(0, longer(w)) * 0.5) return 'afternoon';
  return 'evening';
}

/** True on the tick that night begins (time moved from `before` to the clock's). */
export function nightFalls(day: DayRules, before: number, w: YearClock): boolean {
  const from = day.nightFrom + longer(w);
  return before < from && w.time >= from;
}
