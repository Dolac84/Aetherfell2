// Building by hand: cells of the 3D layer laid where you look, ground paved, kits raised, things set down, and homes claimed by a bed or hearth you set down
import { kindled } from '../hearthwood';
import type { Entity, RecipeDef, SimContext } from '../../types';
import { GROUND_Z, bareCraft, shapeByte } from '../../types';
import { bodyOf, facingRot, kitSite, thingDef } from '../../content';
import { climbs, shapeId } from '../../content/shapes';
import { tileCode } from '../../content/tiles';
import { startRaising } from './raising';
import { noteLaid } from '../whose';
import { wronged } from '../groupGoods';
import { launchSpot, roomFor } from '../hullRoom';

export type Spot = { x: number; y: number; z: number; turn?: number; /** A boat's heading. */ yaw?: number };

/** Walls and panels face you; stairs and ramps climb away from you; each T turns the held piece a quarter more. */
const cellTurn = (e: Entity, r: RecipeDef): number => facingRot(e) + (e.player?.pieceTurn ?? 0) + (climbs(shapeId(r.makes.shape ?? 'cube')) ? 1 : 0);

/** The empty cell in front of what your gaze meets (or where it ends), settled down its column until something holds it, like a laid brick. */
function aimCell(ctx: SimContext, e: Entity): Spot {
  const c = gazeCell(ctx, e);
  const ground = Math.floor(ctx.tiles.ground(c.x + 0.5, c.y + 0.5));
  while (c.z > ground && !held(ctx, c, 1) && !ctx.matter.solid(c.x, c.y, c.z - 1)) c.z--;
  return c;
}

function held(ctx: SimContext, c: Spot, tall: number): boolean {
  if (c.z <= Math.floor(ctx.tiles.ground(c.x + 0.5, c.y + 0.5))) return true;
  return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, -1], [0, 0, tall]].some(([i, j, k]) => ctx.matter.solid(c.x + (i ?? 0), c.y + (j ?? 0), c.z + (k ?? 0)));
}

function gazeCell(ctx: SimContext, e: Entity): Spot {
  const pitch = (e.player?.input.pitch ?? 0) * 0.9;
  const eye = e.z + bodyOf(ctx.content, ctx.state.tick, e).height * 0.85;
  const dx = Math.cos(e.angle) * Math.cos(pitch);
  const dy = Math.sin(e.angle) * Math.cos(pitch);
  const dz = Math.sin(pitch);
  const reach = ctx.content.rules.crafting.placeReach;
  const at = (s: number): Spot => ({ x: Math.floor(e.pos.x + dx * s), y: Math.floor(e.pos.y + dy * s), z: Math.floor(eye + dz * s) });
  // A solid thing in the way (a bench, a chest, someone) stops the gaze too, so a piece goes in front of it, not into it.
  const bodies = ctx.query.near(e.pos.x, e.pos.y, reach + 1).filter((o) => o !== e && !o.dead && thingDef(ctx.content, o.def).body.solid);
  const meets = (px: number, py: number, pz: number): boolean => bodies.some((o) => {
    const b = bodyOf(ctx.content, ctx.state.tick, o);
    return Math.hypot(px - o.pos.x, py - o.pos.y) < b.radius && pz >= o.z && pz <= o.z + b.height;
  });
  const overlaps = (c: Spot): boolean => bodies.some((o) => {
    const b = bodyOf(ctx.content, ctx.state.tick, o);
    return Math.abs(o.pos.x - c.x - 0.5) < 0.5 + b.radius && Math.abs(o.pos.y - c.y - 0.5) < 0.5 + b.radius && o.z < c.z + 1 && o.z + b.height > c.z;
  });
  // Your own cell until the gaze has passed through a free one: a wall met at once is never the answer.
  let last = at(0);
  let free = last;
  for (let s = 0.6; s <= reach; s += 0.2) {
    const c = at(s);
    const [px, py, pz] = [e.pos.x + dx * s, e.pos.y + dy * s, eye + dz * s];
    if (meets(px, py, pz)) return free;
    const ground = ctx.tiles.ground(c.x + 0.5, c.y + 0.5);
    // A wall, tree or rock of the ground tiles stops it as a cell does, up to its height.
    const tile = ctx.tiles.blocked(c.x + 0.5, c.y + 0.5) && pz < ground + (ctx.tiles.info(c.x, c.y).height ?? 3);
    if (ctx.matter.solid(c.x, c.y, c.z) || pz < ground || tile) return last;
    last = c;
    if (!overlaps(c)) free = c;
  }
  // Nothing met: an arm's length ahead, or past what stands there.
  return overlaps(at(1.5)) ? free : at(1.5);
}

/** The open cell your gaze reaches, settled down to the ground or the floor under it: where a thing set down stands. */
function restCell(ctx: SimContext, e: Entity): Spot {
  const c = gazeCell(ctx, e);
  const ground = Math.floor(ctx.tiles.ground(c.x + 0.5, c.y + 0.5));
  while (c.z > ground && !ctx.matter.solid(c.x, c.y, c.z - 1)) c.z--;
  return c;
}

/** A thing stands on open ground or a floor: not in water, a tree, a rock, a wall or someone. */
function thingProblem(ctx: SimContext, c: Spot, me: Entity): string | null {
  const ground = Math.floor(ctx.tiles.ground(c.x + 0.5, c.y + 0.5));
  if (c.z <= ground) {
    const info = ctx.tiles.info(c.x, c.y);
    if (info.liquid) return 'It cannot stand in water.';
    if (ctx.tiles.blocked(c.x + 0.5, c.y + 0.5)) return `The ${info.name} is in the way.`;
  }
  return placeProblem(ctx, c, 1, me);
}

/** Free (no cell, no body, above the ground) and held up by the ground or a cell beside it. */
function placeProblem(ctx: SimContext, c: Spot, tall: number, me?: Entity): string | null {
  const ground = Math.floor(ctx.tiles.ground(c.x + 0.5, c.y + 0.5));
  if (c.z < ground) return 'The ground is in the way.';
  for (let k = 0; k < tall; k++) if (ctx.matter.solid(c.x, c.y, c.z + k)) return 'Something is already there.';
  const inside = ctx.query.near(c.x + 0.5, c.y + 0.5, 1.2).find((o) => {
    const b = bodyOf(ctx.content, ctx.state.tick, o);
    return !o.dead && b.solid && Math.abs(o.pos.x - c.x - 0.5) < 0.5 + b.radius && Math.abs(o.pos.y - c.y - 0.5) < 0.5 + b.radius && o.z < c.z + tall && o.z + b.height > c.z;
  });
  if (inside) return inside === me ? 'You are standing there.' : inside.actor ? 'Someone is standing there.' : `The ${thingDef(ctx.content, inside.def).name.toLowerCase()} is in the way.`;
  return held(ctx, c, tall) ? null : 'Nothing would hold it up there.';
}

/** Paving goes on bare open ground: not up on a floor, not over water, a tree, a rock or what is already laid there. */
function paveProblem(ctx: SimContext, e: Entity, tile: string, at: Spot): string | null {
  const { x, y } = at;
  const ground = ctx.tiles.ground(x + 0.5, y + 0.5);
  if (e.z > ctx.tiles.ground(e.pos.x, e.pos.y) + 0.5) return 'Paving is laid on the open ground.';
  const info = ctx.tiles.info(x, y);
  if (info.liquid) return 'You cannot pave water.';
  if (ctx.tiles.blocked(x + 0.5, y + 0.5) || info.shape === 'billboard') return `Clear the ${info.name} first.`;
  if (ctx.tiles.kind(x, y) === tileCode(tile)) return 'It is paved there already.';
  if (ctx.matter.solid(x, y, Math.floor(ground))) return 'Something is built there.';
  return null;
}

/** A kit's building needs its ground and a step round it clear of water, stone and walls (plants are cleared; up on a floor the ground below is no matter), and nothing built or standing where it goes. */
function kitProblem(ctx: SimContext, e: Entity, structure: string): string | null {
  const def = ctx.content.structures[structure];
  if (!def) return null;
  const b = kitSite(def, e, ctx.content.rules.crafting.kitDistance);
  const up = e.z > ctx.tiles.ground(e.pos.x, e.pos.y) + 0.5;
  for (let x = b.x0 - 1; x <= b.x1 + 1; x++) {
    for (let y = b.y0 - 1; y <= b.y1 + 1; y++) {
      const info = ctx.tiles.info(x, y);
      const plant = info.shape === 'billboard' && info.material !== 'stone';
      if (!up && info.liquid) return 'It cannot stand in water.';
      if (!up && !plant && ctx.tiles.blocked(x + 0.5, y + 0.5)) return `The ${info.name} is in the way.`;
      if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) continue;
      const base = Math.floor(up ? e.z : ctx.tiles.ground(x + 0.5, y + 0.5));
      for (let k = 0; k < 4; k++) if (ctx.matter.solid(x, y, base + k)) return 'Something is built there already.';
    }
  }
  const inside = ctx.query.near((b.x0 + b.x1 + 1) / 2, (b.y0 + b.y1 + 1) / 2, Math.hypot(b.x1 - b.x0 + 1, b.y1 - b.y0 + 1) / 2 + 1).some((o) => {
    const r = bodyOf(ctx.content, ctx.state.tick, o).radius;
    return !o.dead && thingDef(ctx.content, o.def).body.solid && o.pos.x > b.x0 - r && o.pos.x < b.x1 + 1 + r && o.pos.y > b.y0 - r && o.pos.y < b.y1 + 1 + r;
  });
  return inside ? 'Someone is standing where it would go.' : null;
}

/** The cell (or ground tile, for paving; or spot a thing stands on) a piece goes in, where you look now; kits have none (they stand where you face). */
export function buildSpot(ctx: SimContext, e: Entity, r: RecipeDef): Spot | undefined {
  const m = r.makes;
  if (m.structure) return undefined;
  if (m.thing) {
    const turn = (facingRot(e) + (e.player?.pieceTurn ?? 0)) & 3;
    const cd = thingDef(ctx.content, m.thing).craft;
    const at = cd?.float ? launchSpot(ctx, e, cd, e.player?.pieceTurn ?? 0) : null;
    return at ? { x: at.x - 0.5, y: at.y - 0.5, z: at.z, yaw: at.yaw, turn } : { ...restCell(ctx, e), turn };
  }
  if (!m.tile) return undefined;
  if (!m.ground) return { ...aimCell(ctx, e), turn: cellTurn(e, r) & 3 };
  const { x, y } = gazeCell(ctx, e);
  return { x, y, z: Math.floor(ctx.tiles.ground(x + 0.5, y + 0.5)) };
}

/** A boat is let down on open water before you, deep enough to float her (and still so if the spot was chosen a while ago). */
function launchProblem(ctx: SimContext, thing: string, at: Spot | undefined): string | null {
  const cd = thingDef(ctx.content, thing).craft;
  if (at?.yaw !== undefined && cd?.float && roomFor(ctx, cd, cd.float, at.x + 0.5, at.y + 0.5, at.yaw, at.z)) return null;
  return 'She needs open water before you, deep enough to float her.';
}

/** Why the made cell, paving or building cannot go there (`at`: the spot chosen when the work began; else where you look), or null. */
export function buildProblem(ctx: SimContext, e: Entity, r: RecipeDef, at?: Spot): string | null {
  const m = r.makes;
  if (m.structure) return kitProblem(ctx, e, m.structure);
  const spot = at ?? buildSpot(ctx, e, r);
  if (m.thing && thingDef(ctx.content, m.thing).craft?.float) return launchProblem(ctx, m.thing, spot);
  if (m.thing && spot) return thingProblem(ctx, spot, e);
  if (!m.tile || !spot) return null;
  if (m.ground) return paveProblem(ctx, e, m.tile, spot);
  return placeProblem(ctx, spot, m.tall ?? 1, e);
}

/** Lays the recipe's cell, paving or building (at `at`, else where you look; a kit's frame then rises as you work by it); things it sets down that claim a home do so. Returns the middle of what was laid. */
export function build(ctx: SimContext, e: Entity, r: RecipeDef, recipe: string, at?: Spot): Spot | undefined {
  const m = r.makes;
  if (m.structure) {
    const def = ctx.content.structures[m.structure];
    return def ? startRaising(ctx, e, recipe, def, (o) => claimHome(ctx, e, o)) : undefined;
  }
  const c = at ?? buildSpot(ctx, e, r);
  if (m.thing && c) {
    if (c.yaw !== undefined) {
      const at = { x: c.x + 0.5, y: c.y + 0.5, z: c.z };
      ctx.spawn(m.thing, at.x, at.y, { z: at.z, prevZ: at.z, angle: c.yaw, craft: bareCraft(c.yaw) });
      ctx.emit({ type: 'splash', x: at.x, y: at.y, z: at.z + 0.5, force: 1, r: 2, vx: 0, vy: 0, vz: -3 });
      return at;
    }
    // It stands with its front to you, turned a quarter more for each T.
    const z = c.z > Math.floor(ctx.tiles.ground(c.x + 0.5, c.y + 0.5)) ? c.z : ctx.tiles.ground(c.x + 0.5, c.y + 0.5);
    const angle = ((c.turn ?? 0) - 1) * (Math.PI / 2);
    claimHome(ctx, e, kindled(ctx, ctx.spawn(m.thing, c.x + 0.5, c.y + 0.5, { z, prevZ: z, angle })));
    return { x: c.x + 0.5, y: c.y + 0.5, z };
  }
  if (!m.tile || !c) return undefined;
  if (m.ground) {
    ctx.tiles.setKind(c.x, c.y, tileCode(m.tile));
    noteLaid(ctx, e, c.x, c.y, GROUND_Z);
    return { x: c.x + 0.5, y: c.y + 0.5, z: ctx.tiles.ground(c.x + 0.5, c.y + 0.5) };
  }
  const shape = shapeByte(shapeId(m.shape ?? 'cube'), c.turn ?? cellTurn(e, r));
  for (let k = 0; k < (m.tall ?? 1); k++) {
    ctx.state.volume.set(c.x, c.y, c.z + k, shape, tileCode(m.tile));
    noteLaid(ctx, e, c.x, c.y, c.z + k);
  }
  return { x: c.x + 0.5, y: c.y + 0.5, z: c.z + (m.tall ?? 1) / 2 };
}

/** A bed or hearth set down by a traveller makes a home for their party there, unless they already have one close by. */
export function claimHome(ctx: SimContext, e: Entity, o: Entity): void {
  const radius = thingDef(ctx.content, o.def).claims;
  if (!radius || !e.player) return;
  const { state, content } = ctx;
  const owners = Object.keys(state.players);
  const homes = (state.homes ??= []);
  if (homes.some((h) => h.realm === state.realm && Math.hypot(h.x - o.pos.x, h.y - o.pos.y) < h.radius && h.owners.some((w) => owners.includes(w)))) return;
  const guarded = state.locations.some((l) => content.sites[l.kind]?.layout.shape === 'city' && Math.hypot(l.pos.x - o.pos.x, l.pos.y - o.pos.y) < l.radius);
  homes.push({ realm: state.realm, x: o.pos.x, y: o.pos.y, z: o.z, radius, owners, guarded });
  ctx.emit({ type: 'notice', player: e.id, text: guarded ? 'This is your home now. The town watch will keep an eye on it.' : 'This is your home now. Out here, nobody guards it but you.' });
}

/** Taking from a store inside a guarded home that is not yours is theft, and the town's people may see it. */
export function noteTheft(ctx: SimContext, e: Entity, store: Entity): void {
  if (store.ai?.keeper !== undefined) wronged(ctx, store, e);
  const id = Object.entries(ctx.state.players).find(([, v]) => v === e.id)?.[0];
  const home = ctx.state.homes?.find((h) => h.guarded && h.realm === ctx.state.realm && Math.hypot(h.x - store.pos.x, h.y - store.pos.y) < h.radius);
  const owner = home?.owners[0];
  if (!home || owner === undefined || (id !== undefined && home.owners.includes(id))) return;
  ctx.emit({ type: 'stole', entity: e.id, owner, x: store.pos.x, y: store.pos.y });
}
