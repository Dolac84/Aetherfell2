// What the music knows about you and what the world makes of you: home and far away, sneaking, standing still, weariness, rest, grief, welcome, the season, a great foe, a heart's power.
import { CONTENT } from '../../content';
import { summerness, yearIn } from '../../content/yearClock';
import { standingOf } from '../../types';
import { isSignal, type SignalProbe } from './signals';

const clamp01 = (v: number): number => (v > 1 ? 1 : v > 0 ? v : 0);

export const YOU = {
  /** Metres past a home's edge it can still be felt, and from which the road feels long (and longest). */
  homeEdge: 40,
  away: [400, 2500] as const,
  /** Under this speed (m/s) you are standing. */
  still: 0.25,
  /** Metres a grave or a fallen bag weighs on you from. */
  grave: 25,
  /** Life a creature has for each of yours when it is a great foe. */
  foe: [1.5, 5] as const,
  heart: 60,
};

const between = (v: number, [lo, hi]: readonly [number, number]): number => clamp01((v - lo) / (hi - lo));

/** Where you belong, how you go, how tired you are. */
export const selfProbe: SignalProbe = ({ state, me }, o) => {
  const p = me.player;
  if (!p) return;
  let nearest = Infinity;
  for (const h of state.homes ?? []) {
    if (h.realm !== state.realm) continue;
    nearest = Math.min(nearest, Math.max(0, Math.hypot(h.x - me.pos.x, h.y - me.pos.y) - h.radius));
  }
  o.home = clamp01(1 - nearest / YOU.homeEdge);
  o.away = Number.isFinite(nearest) ? between(nearest, YOU.away) : 0;
  o.sneaking = me.actor?.crouch ? 1 : 0;
  o.still = me.aboard == null && Math.hypot(me.vel.x, me.vel.y) < YOU.still ? 1 : 0;
  const s = me.actor?.sheet;
  if (s) {
    const breath = s.maxStamina > 0 ? 1 - s.stamina / s.maxStamina : 0;
    let need = 0;
    for (const v of Object.values(s.needs ?? {})) need = Math.max(need, v);
    o.weary = clamp01(Math.max(breath * 0.6, need));
  }
  o.repose = p.rest ? 1 : 0;
  if (p.fell && p.fell.realm === state.realm) o.grief = Math.max(o.grief, clamp01(1 - Math.hypot(p.fell.x - me.pos.x, p.fell.y - me.pos.y) / YOU.grave));
  for (const g of p.falls ?? []) if (!g.realm || g.realm === state.realm) o.grief = Math.max(o.grief, 0.8 * clamp01(1 - Math.hypot(g.x - me.pos.x, g.y - me.pos.y) / YOU.grave));
};

/** What the nearest town thinks of you, and what it is mourning. */
export const townProbe: SignalProbe = ({ state, me }, o) => {
  const books = state.ledger?.books;
  if (!books) return;
  const name = me.player?.name;
  for (const loc of state.locations) {
    const near = clamp01(1 - (Math.hypot(loc.pos.x - me.pos.x, loc.pos.y - me.pos.y) - loc.radius) / 40);
    const book = near > 0 ? books[loc.id] : undefined;
    if (!book) continue;
    const st = standingOf(book, name);
    const owed = name !== undefined && (book.wanted?.[name] ?? 0) > 0 ? 0.6 : 0;
    o.welcome = Math.max(o.welcome, near * clamp01(st * 1.5));
    o.unwelcome = Math.max(o.unwelcome, near * clamp01(Math.max(-st * 1.5, owed)));
    const loss = (book.dead?.length ?? 0) * 0.3 + (book.burnt?.length ?? 0) * 0.004 + (1 - book.safety) * 0.4;
    o.grief = Math.max(o.grief, near * clamp01(loss - 0.15));
    for (const g of book.plots ?? []) o.grief = Math.max(o.grief, 0.6 * clamp01(1 - Math.hypot(g.x - me.pos.x, g.y - me.pos.y) / YOU.grave));
  }
};

/** The part of a city you stand in, each with its own air (content/districts.ts), and being where you have no business. */
export const wardProbe: SignalProbe = ({ me }, o) => {
  const w = me.player?.ward;
  const air = CONTENT.districts[w?.name ?? '']?.air;
  if (!w || !air) return;
  for (const [k, v] of Object.entries(air)) if (isSignal(k)) o[k] = Math.max(o[k], v);
  if (w.barred) [o.unwelcome, o.threat] = [Math.max(o.unwelcome, 0.6), Math.max(o.threat, 0.35)];
};

/** The time of year, a great creature after you, and a heart's reach. */
export const worldProbe: SignalProbe = ({ state, me }, o) => {
  if (yearIn(CONTENT.realms, state.realm)) {
    const s = summerness(state.weather);
    o.winter = clamp01(-s);
    o.bloom = clamp01(s) * (1 - o.rain);
  }
  if (o.danger > 0.05) {
    let most = 0;
    for (const e of state.entities.values()) {
      if (e.dead || e.id === me.id || e.ai?.target !== me.id) continue;
      if (Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 40) most = Math.max(most, e.maxHp);
    }
    o.foe = between(most / Math.max(1, me.maxHp), YOU.foe);
  }
  for (const h of state.hearts ?? []) o.heart = Math.max(o.heart, clamp01(1 - Math.hypot(h.x - me.pos.x, h.y - me.pos.y) / (YOU.heart + h.high * 4)));
};
