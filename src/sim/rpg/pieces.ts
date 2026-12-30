// Building pieces held in the hands: where one would go follows your view each tick (drawn as its ghost), a click places it there and T turns it (sim/rpg)
import type { Entity, PlayerData, RecipeDef, SimContext } from '../../types';
import { bagOf, removeItem } from '../../types';
import { isDisabled, itemDef, kitSite, placedBy } from '../../content';
import { build, buildProblem, buildSpot } from './placing';

/** The recipe the piece in the hands lays (content/pieces), if one is held. */
export function heldPiece(ctx: SimContext, e: Entity): RecipeDef | undefined {
  const id = e.actor?.weapon;
  return id ? placedBy(ctx.content, id) : undefined;
}

/** Each tick: T turns the held piece, its aimed spot is kept for the ghost, and a click places it there (or says why not). */
export function handlePiece(ctx: SimContext, e: Entity, p: PlayerData): void {
  const a = e.actor;
  const id = a?.weapon;
  const r = heldPiece(ctx, e);
  if (!a || !id || !r || e.dead || p.downed > 0 || a.holding !== null) {
    if (a?.aim) delete a.aim;
    return;
  }
  if (p.input.turnPiece) p.pieceTurn = ((p.pieceTurn ?? 0) + 1) & 3;
  const spot = buildSpot(ctx, e, r);
  const why = buildProblem(ctx, e, r, spot);
  a.aim = { recipe: itemDef(ctx.content, id)?.places ?? '', ok: why === null, ...aimedAt(ctx, e, r, spot) };
  // Held down, the button lays the piece again and again where it can go, so a wall or a floor runs on as you look along it.
  const lay = ctx.content.rules.crafting.lay;
  const again = p.input.attack && !p.input.click && !r.makes.structure && why === null && ctx.state.tick >= (p.layAt ?? Infinity);
  if (!p.input.attack) delete p.layAt;
  if (!(p.input.click || again) || isDisabled(ctx.content, e.status)) return;
  const tell = (text: string): void => ctx.emit({ type: 'notice', player: e.id, text });
  if (why) {
    tell(why);
    return;
  }
  if (r.makes.structure && a.raising) {
    tell(`Finish raising your ${a.raising.name} first.`);
    return;
  }
  const laid = build(ctx, e, r, a.aim.recipe, spot);
  if (!laid) return;
  p.layAt = ctx.state.tick + (again ? lay : lay * 2);
  ctx.emit({ type: 'placed', entity: e.id, recipe: a.aim.recipe, x: laid.x, y: laid.y, z: laid.z });
  // The next piece of the same kind comes to hand from the pack, so a wall goes up click after click.
  if (!removeItem(bagOf(e), id, 1)) {
    a.weapon = null;
    delete a.aim;
    ctx.emit({ type: 'equip', entity: e.id, item: null });
    tell(`That was your last ${r.name.toLowerCase()}.`);
  }
  if (a.raising) tell(`The frame of your ${a.raising.name} goes up while you stay by it; friends standing by lend a hand.`);
}

/** The spot as the ghost draws it: the cell or tile, or a kit's whole ground (it stands where you face, door toward you). */
function aimedAt(ctx: SimContext, e: Entity, r: RecipeDef, spot: ReturnType<typeof buildSpot>): { x: number; y: number; z: number; turn?: number; x1?: number; y1?: number } {
  const def = r.makes.structure ? ctx.content.structures[r.makes.structure] : undefined;
  if (def) {
    const b = kitSite(def, e, ctx.content.rules.crafting.kitDistance);
    return { x: b.x0, y: b.y0, z: Math.floor(e.z), turn: b.rot, x1: b.x1, y1: b.y1 };
  }
  if (!spot) return { x: Math.floor(e.pos.x), y: Math.floor(e.pos.y), z: Math.floor(e.z) };
  // Paving and a thing on open ground sit on the ground as it slopes there, not at the bottom of its cell.
  const ground = ctx.tiles.ground(spot.x + 0.5, spot.y + 0.5);
  const z = (r.makes.ground || r.makes.thing) && spot.z <= Math.floor(ground) ? ground : spot.z;
  return { x: spot.x, y: spot.y, z, ...(spot.turn !== undefined ? { turn: spot.turn } : {}) };
}
