// Lost ships found again: built stove in and half full where they drift when a traveller comes near, folded away while nobody has set foot aboard
import type { Derelict, Entity, SimContext } from '../../types';
import { addItem } from '../../types';
import { hash3, thingDef } from '../../content';
import { aboard } from '../hullRoom';
import { buildCraft } from './craftBuild';
import { stoveIn } from './craftMend';
import { liftLeft } from './craftWreck';
import { holdOf } from './netting';

/** Ticks between looks. */
const LOOK = 20;

/** Every ship adrift: near a traveller she is there to be seen, bailed, mended, robbed or sailed home; once someone has been aboard she is a ship like any other. */
export function derelicts(ctx: SimContext): void {
  const { state, content } = ctx;
  const G = state.groups;
  if (!G?.adrift?.length || state.tick % LOOK !== 0 || content.realms[state.realm]?.ground !== 'surface') return;
  const R = content.rules.groups;
  const near = R.ways.sea;
  if (!near) return;
  const people = Object.values(state.players).map((id) => state.entities.get(id)).filter((e): e is Entity => !!e);
  G.adrift = G.adrift.filter((d) => {
    const ship = d.live === undefined ? undefined : state.entities.get(d.live);
    if (d.live !== undefined && !ship) return false;
    const at = ship?.pos ?? d.at;
    const far = Math.min(...people.map((p) => Math.hypot(p.pos.x - at.x, p.pos.y - at.y)));
    if (ship) {
      if (people.some((p) => p.aboard === ship.id)) return false;
      if (far > near.fold) takeUp(ctx, d, ship);
      return true;
    }
    if (state.tick >= d.until) return false;
    if (far < R.adrift.show && ctx.tiles.loaded(at.x, at.y)) return lay(ctx, d);
    return true;
  });
}

/** Builds her where she drifts; false: no water there to float her. */
function lay(ctx: SimContext, d: Derelict): boolean {
  const cd = thingDef(ctx.content, d.thing).craft;
  const f = cd?.float;
  const R = ctx.content.rules.groups.adrift;
  if (!cd || !f) return false;
  const lvl = ctx.tiles.waterLevel(d.at.x, d.at.y);
  if (lvl - ctx.tiles.ground(d.at.x, d.at.y) < f.rim) return false;
  const roll = (k: number): number => hash3(ctx.state.seed + 811 + k, Math.floor(d.at.x), Math.floor(d.at.y), d.until);
  const ship = buildCraft(ctx, d.thing, d.at.x, d.at.y, lvl - f.draught - 0.4, roll(0) * Math.PI * 2);
  if (!ship?.craft) return false;
  d.live = ship.id;
  ship.label = `the ${d.name}`;
  ship.craft.flood = R.flood[0] + roll(1) * (R.flood[1] - R.flood[0]);
  // Where whatever it was went into her, high enough that she floats yet.
  liftLeft(ctx, ship, cd);
  stoveIn(ctx, ship, f.keel[0] + (0.2 + roll(2) * 0.6) * (f.keel[2] - f.keel[0]), roll(3) < 0.5 ? f.keel[1] : f.keel[3], R.planks, R.rags);
  const hold = holdOf(ctx, ship);
  for (const s of d.goods ?? []) {
    if (hold) addItem((hold.stored ??= []), s.id, s.count);
    else ctx.dropItems(ship.pos.x, ship.pos.y, ship.z + f.rim, [s], undefined);
  }
  // Left lying about her: what tells the sea's work from men's.
  (R.signs[d.by ?? 'sea'] ?? []).forEach((id, i) => {
    const p = aboard(ship, cd, f.keel[0] + (0.25 + roll(4 + i) * 0.5) * (f.keel[2] - f.keel[0]), cd.pivot[1] + (roll(9 + i) - 0.5) * 1.6);
    ctx.spawn('looseItem', p.x, p.y, { item: { id, count: 1 }, z: ship.z + f.rim, prevZ: ship.z + f.rim });
  });
  return true;
}

/** Nobody came aboard and nobody is near: she is a line on the record again, a little further on. */
function takeUp(ctx: SimContext, d: Derelict, ship: Entity): void {
  const { state } = ctx;
  d.at = { x: ship.pos.x, y: ship.pos.y };
  delete d.live;
  for (const o of [...state.entities.values()]) {
    if (o.ride?.craft === ship.id || o.tether?.craft === ship.id || (o.aboard === ship.id && !o.player)) state.entities.delete(o.id);
  }
  state.entities.delete(ship.id);
  state.volume.dropFrame(ship.id);
}
