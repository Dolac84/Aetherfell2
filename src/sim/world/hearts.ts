// The wonders' hearts: known from the seed as the party nears, followed wherever they are carried, told of, and answered by the wonder they left.
import type { Entity, Heart, SimContext, StructureDef } from '../../types';
import { fillText, thingDef } from '../../content';
import { heartDef, heartReach, heartless } from '../hearts';
import { followBack } from '../recall';
import { sproutTile, witherTile } from '../massFill';
import { MASS_TILE, massPlan } from '../massPlan';
import { type RareSpot, raresIn } from './rareSites';
import { massSeed, massSquares } from './siteMass';

/** Ticks between looks at where the hearts are, and between looks for new wonders. */
const LOOK = 10;
const SEEK = 100;
/** A heart this far (m) from where it sat is out of its seat; set back within it, it is home. */
const SEAT = 9;
/** Folk hear of a heart that has moved this far (m), or stands this much higher or lower. */
const TOLD = { far: 60, high: 15, wait: 200 };
/** A wonder's squares turn while the party is this near its middle (m); further off it is drawn turned already. */
const TURN = 700;

type Probe = (x: number, y: number) => number;
/** A wonder's name, putting it in the world's record if it is not there yet. */
type NameAt = (spot: RareSpot) => string;

/** Where a wonder's heart sits, from its shape. */
function seatOf(ctx: SimContext, def: StructureDef | undefined): { thing: string; at: readonly [number, number, number] } | null {
  const s = def?.mass?.spots?.find((m) => m.at && thingDef(ctx.content, m.thing).heart);
  return s?.at ? { thing: s.thing, at: s.at } : null;
}

export function heartSystem(ctx: SimContext, probe: Probe, nameAt: NameAt, gifts: (ctx: SimContext, players: readonly Entity[]) => void): void {
  const { state, content } = ctx;
  if (content.realms[state.realm]?.ground !== 'surface') return;
  const players = Object.values(state.players).map((id) => state.entities.get(id)).filter((e): e is Entity => !!e);
  if (!players.length) return;
  if (state.tick % SEEK === 1 || !state.hearts) seek(ctx, players, probe, nameAt);
  const hearts = (state.hearts ??= []);
  for (const k of state.queues.kills) {
    if (!thingDef(content, k.def).heart) continue;
    const h = hearts.find((o) => o.id === k.victim);
    if (!h || h.lost) continue;
    h.lost = true;
    tell(ctx, h, state.entities.get(k.killer) ?? null, players);
  }
  if (state.tick % LOOK === 0) follow(ctx, hearts, players);
  turnWonders(ctx, hearts, players);
  gifts(ctx, players);
}

/** Every wonder within its own sight of a traveller has its heart known, sitting where its shape says. */
function seek(ctx: SimContext, players: readonly Entity[], probe: Probe, nameAt: NameAt): void {
  const { state, content } = ctx;
  const list = (state.hearts ??= []);
  const far = content.rules.sites.hearts;
  for (const p of players) {
    for (const s of raresIn(state.seed, p.pos.x - far, p.pos.y - far, p.pos.x + far, p.pos.y + far, probe)) {
      if (list.some((h) => h.seat?.cx === s.cx && h.seat.cy === s.cy)) continue;
      const l = content.sites[s.kind]?.layout;
      const seat = l && l.shape === 'mass' ? seatOf(ctx, content.structures[l.structure]) : null;
      if (!seat) continue;
      const [x, y, high] = [s.cx + seat.at[0], s.cy + seat.at[1], seat.at[2]];
      const z = Math.ceil(ctx.tiles.ground(s.cx, s.cy) - 0.05) + high;
      list.push({ thing: seat.thing, x, y, z, high, seat: { cx: s.cx, cy: s.cy, x, y, z, high, name: nameAt(s) } });
    }
  }
}

/** Where each heart in the world is now, and who hears of it. */
function follow(ctx: SimContext, hearts: Heart[], players: readonly Entity[]): void {
  const { state, content } = ctx;
  const seen = new Set<Heart>();
  for (const h of hearts) followBack(ctx, h);
  for (const e of state.entities.values()) {
    if (e.dead || !thingDef(content, e.def).heart) continue;
    let h = hearts.find((o) => o.id === e.id) ?? hearts.find((o) => o.id === undefined && o.thing === e.def && !o.lost && o.seat && Math.hypot(o.seat.x - e.pos.x, o.seat.y - e.pos.y) < SEAT);
    if (!h) hearts.push((h = { thing: e.def, x: e.pos.x, y: e.pos.y, z: e.z, high: 0, away: true }));
    // First met: it sits where the ground here really is, not where it was guessed from afar.
    if (h.id === undefined && h.seat && !h.away) h.seat.z = h.z = e.z;
    h.id = e.id;
    seen.add(h);
    delete h.lost;
    h.x = e.pos.x;
    h.y = e.pos.y;
    h.z = e.z;
    h.high = Math.max(0, e.z - Math.max(ctx.tiles.ground(e.pos.x, e.pos.y), ctx.tiles.waterLevel(e.pos.x, e.pos.y)));
    const s = h.seat;
    const home = !!s && e.heldBy === null && Math.hypot(s.x - h.x, s.y - h.y) < SEAT && Math.abs(s.z - h.z) < SEAT;
    if (home) {
      if (h.away) {
        delete h.away;
        tell(ctx, h, lastHand(state, e), players);
      }
      h.high = s.high;
      continue;
    }
    if (s && !h.away && e.heldBy === null && Math.hypot(s.x - h.x, s.y - h.y) < SEAT) {
      // Knocked off its seat with nobody's hand on it: still in its hollow.
      if (Math.abs(s.z - h.z) < SEAT * 2) continue;
    }
    const first = !h.away;
    h.away = true;
    // Whoever took it, it is no longer the wonder's: it stays where it is put.
    delete e.site;
    const still = e.heldBy === null && Math.hypot(e.vel.x, e.vel.y, e.vz) < 0.5;
    const t = h.told;
    const moved = !t || Math.hypot(t.x - h.x, t.y - h.y) > TOLD.far || Math.abs(t.high - h.high) > TOLD.high;
    if (first || (still && moved && state.tick - (t?.at ?? -TOLD.wait) >= TOLD.wait)) tell(ctx, h, lastHand(state, e), players, !still);
  }
  // One that ought to stand by a traveller and does not has left the land (carried below, sunk with a ship).
  for (const h of hearts) {
    if (seen.has(h) || h.id === undefined || h.lost || !players.some((p) => Math.hypot(p.pos.x - h.x, p.pos.y - h.y) < content.rules.sites.fill * 0.6)) continue;
    if (state.entities.has(h.id)) continue;
    h.lost = true;
    tell(ctx, h, null, players);
  }
}

/** Whoever carries a heart, or stands nearest where it was set down. */
function lastHand(state: SimContext['state'], e: Entity): Entity | null {
  const by = state.entities.get(e.heldBy ?? e.thrownBy ?? -1);
  if (by) return by;
  let best: Entity | null = null;
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id);
    if (p && Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) < Math.hypot((best?.pos.x ?? Infinity) - e.pos.x, (best?.pos.y ?? Infinity) - e.pos.y)) best = p;
  }
  return best;
}

/** A heart has left somewhere, or come to rest: travellers there feel it, and the journal keeps who did it. */
function tell(ctx: SimContext, h: Heart, by: Entity | null, players: readonly Entity[], leaving = false): void {
  const { state, content } = ctx;
  const def = heartDef(content, h);
  if (!def) return;
  const from = h.told ?? h.seat;
  const felt = (at: { x: number; y: number; high: number } | undefined | null, x: number, y: number): boolean => !!at && Math.hypot(at.x - x, at.y - y) <= heartReach(def, at.high);
  const now = h.lost ? null : { x: h.x, y: h.y, high: h.high };
  const words = { name: h.seat?.name ?? thingDef(content, h.thing).name };
  for (const p of players) {
    if (!p.player) continue;
    const [was, is] = [felt(from, p.pos.x, p.pos.y), felt(now, p.pos.x, p.pos.y)];
    const text = h.lost || leaving ? (was || by === p ? def.gone : '') : is ? def.set : was ? def.gone : '';
    if (text) ctx.emit({ type: 'notice', player: p.id, text: fillText(text, words) });
  }
  if (by?.player) {
    const text = `${by.player.name}: ${fillText(h.lost || leaving ? def.gone : def.set, words)}`;
    state.journal.push({ tick: state.tick, day: state.weather.day, text });
    ctx.emit({ type: 'journal', text });
  }
  h.told = { x: h.x, y: h.y, high: h.lost ? 0 : h.high, at: state.tick };
}

/** Wonders near the party whose heart came or went: a square of their cells a tick loses its living parts, or puts them out again. */
function turnWonders(ctx: SimContext, hearts: readonly Heart[], players: readonly Entity[]): void {
  const { state, content } = ctx;
  for (const h of hearts) {
    const s = h.seat;
    if (!s || !!h.bare === heartless(state, s.cx, s.cy) || !players.some((p) => Math.hypot(p.pos.x - s.cx, p.pos.y - s.cy) < TURN)) continue;
    const loc = state.locations.find((l) => l.pos.x === s.cx && l.pos.y === s.cy);
    const l = loc ? content.sites[loc.kind]?.layout : undefined;
    const def = l && l.shape === 'mass' ? content.structures[l.structure] : undefined;
    if (!loc || !l || l.shape !== 'mass' || !def?.mass) continue;
    const plan = massPlan(def.name, def.mass, massSeed(state.seed, s.cx, s.cy));
    const squares = massSquares(state.seed, l, s.cx, s.cy);
    // Its cells are not up yet, or nothing of it lives: nothing to turn.
    if ((loc.built ?? 0) < squares.length && plan.living) continue;
    const z = Math.ceil(ctx.tiles.ground(s.cx, s.cy) - 0.05);
    let n = h.turn ?? 0;
    for (let did = 0; plan.living && n < squares.length && !did; n++) {
      const q = squares[n];
      if (!q) continue;
      did = (h.bare ? sproutTile : witherTile)(plan, Math.floor((q.x - s.cx) / MASS_TILE), Math.floor((q.y - s.cy) / MASS_TILE), state.volume, q.x, q.y, z);
    }
    if (plan.living && n < squares.length) {
      h.turn = n;
      return;
    }
    delete h.turn;
    if (h.bare) delete h.bare;
    else h.bare = true;
    return;
  }
}
