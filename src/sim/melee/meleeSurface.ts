import type { Entity, SimContext, SwingState, WeaponStats } from '../../types';
import { GROUND_Z } from '../../types';
import { heldTool, rowAt, spotYield, takeBlows } from '../../content';
import { heldMeets } from '../heldReact';
import { eyeOf, lookOf } from '../bodyParts';
import { bladesOn } from '../../content/tallGrass';
import { openWater } from '../splash';

/**
 * What is in the hands takes `loss` blows. Any item can be swung, so any item wears: when nothing
 * is left it breaks where it struck (its `onBreak` reaction: a flask splashes, a torch scatters fire).
 */
export function wearHeld(ctx: SimContext, e: Entity, loss: number, x: number, y: number): void {
  const a = e.actor;
  if (!a?.weapon || loss <= 0 || e.player?.cheats?.sturdy) return;
  const next = takeBlows(ctx.content, a.weapon, loss);
  if (!next) {
    ctx.breakItem(a.weapon, x, y, e.z + 1.1, e.id);
    ctx.emit({ type: 'equip', entity: e.id, item: null });
  }
  a.weapon = next;
}

/** Finds the first solid thing in the arc in front (wall, door, tree, boulder) and strikes it. */
export function strikeSurface(ctx: SimContext, e: Entity, sw: SwingState, w: WeaponStats, reach: number, skill: number): void {
  const a = e.actor;
  if (!a) return;
  const { content, tiles } = ctx;
  const rules = content.rules.combat;
  const sh = rowAt(rules.swings, sw.angle);
  const frac = sw.power;
  const offsets = [0, -0.5, 0.5, -1, 1];
  let hit: { x: number; y: number; z: number; tx: number; ty: number; tz: number } | null = null;
  // First what the look is on (a beam overhead, a wall's foot), else whatever stands at chest and knee height.
  const eye = eyeOf(ctx, e);
  const rise = Math.tan(lookOf(ctx, e).lift);
  const looked = (s: number): number[] => [Math.max(e.z + 0.2, eye + rise * s)];
  const body = (): number[] => [e.z + 1.1, e.z + 0.45];
  for (const heights of e.player ? [looked, body] : [body])
  for (let s = 0.45; s <= reach + 0.35 && !hit; s += 0.3) {
    for (const k of offsets) {
      const ang = e.angle + k * sh.arc * 0.7;
      const x = e.pos.x + Math.cos(ang) * s;
      const y = e.pos.y + Math.sin(ang) * s;
      const z = heights(s).find((h) => ctx.matter.cellAt(x, y, h));
      const cell = z === undefined ? null : ctx.matter.cellAt(x, y, z);
      if (z !== undefined && cell) {
        hit = { x, y, z, tx: cell.x, ty: cell.y, tz: cell.z };
        break;
      }
      if (!tiles.blocked(x, y)) continue;
      const inf = tiles.info(x, y);
      if (inf.shape === 'floor') continue;
      // Low things (a log, a stump) are below the swing unless you are on top of them.
      if (inf.height > 0 && tiles.ground(x, y) + inf.height < e.z + 0.5) continue;
      hit = { x, y, z: e.z + 1.1, tx: Math.floor(x), ty: Math.floor(y), tz: GROUND_Z };
      break;
    }
  }
  // Nothing standing in the way: a digging tool bites into the ground in front, if it is its stuff (sand, mud, peat).
  const tool = heldTool(content, e);
  if (!hit && tool) {
    const gx = e.pos.x + Math.cos(e.angle) * 1.2;
    const gy = e.pos.y + Math.sin(e.angle) * 1.2;
    const g = tiles.info(gx, gy);
    if (g.durability !== undefined && spotYield(content, g)?.tool === tool && Math.abs(tiles.ground(gx, gy) - e.z) < 1.2 && !ctx.matter.cellAt(gx, gy, e.z - 0.2)) hit = { x: gx, y: gy, z: e.z + 1.1, tx: Math.floor(gx), ty: Math.floor(gy), tz: GROUND_Z };
  }
  if (!hit) {
    if (sh.tip.low <= 0) tipToGround(ctx, e, w, reach);
    return;
  }
  const inf = ctx.matter.info(hit.tx, hit.ty, hit.tz);
  if (!inf) return;
  touchSpot(ctx, e, w, hit.tx, hit.ty, hit.tz);
  const mat = content.materials[inf.material];
  const hard = mat?.hardness ?? 0.2;
  const surf = rules.surface;
  // Blunt weapons jar less than edges on hard things; a wound-up blow jars more.
  const jar = hard * (w.kind === 'blunt' ? 0.8 : 1) * (1 + frac * 0.3);
  const recoil = jar >= surf.recoil.hardness;
  ctx.emit({ type: 'strike', source: e.id, x: hit.x, y: hit.y, z: hit.z, tile: inf.code, material: inf.material, weapon: w.kind, power: frac, recoil });

  // Hard things wear what is in the hands down faster, and by how its edge meets them; a tool on its own work wears little.
  const own = !!tool && spotYield(content, inf)?.tool === tool;
  const raw = hard * (surf.wear[w.kind] ?? 1) * (1 + frac * 0.6) * (own ? content.rules.gather.toolWear : 1);
  const loss = Math.floor(raw) + (ctx.rng.chance(raw - Math.floor(raw)) ? 1 : 0);
  wearHeld(ctx, e, loss, hit.x, hit.y);
  // Things that can be broken (doors, fences, a haystack) take the damage; the effects system decides when they give.
  if (inf.durability !== undefined && inf.breaksInto !== undefined) {
    ctx.state.queues.effects.push({
      target: hit.tz === GROUND_Z ? { kind: 'tile', x: hit.tx, y: hit.ty } : { kind: 'cell', x: hit.tx, y: hit.ty, z: hit.tz },
      effects: [{ type: 'damage', amount: w.damage * sh.breaking, kind: w.kind }],
      scale: skill,
      source: e.id,
      from: { x: e.pos.x, y: e.pos.y },
      swing: sw.dir,
      charge: frac,
    });
  }
  // The blow lands with a thunk; on hard ground it kicks back through the arm.
  e.freeze = Math.max(e.freeze ?? 0, 1 + (hard > 0.4 ? 1 : 0) + (recoil ? surf.recoil.hold : 0));
  if (recoil) {
    const k = e.kb ?? { x: 0, y: 0 };
    k.x -= Math.cos(e.angle) * surf.recoil.push;
    k.y -= Math.sin(e.angle) * surf.recoil.push;
    e.kb = k;
    ctx.state.queues.effects.push({
      target: { kind: 'entity', id: e.id },
      effects: [{ type: 'status', id: rules.hitstun.status, ticks: surf.recoil.stun }],
      source: null,
      from: null,
    });
  }
}

/** What the weapon carries (a torch's fire) goes into the spot it strikes, and a fire there lights it in turn. */
function touchSpot(ctx: SimContext, e: Entity, w: WeaponStats, x: number, y: number, z: number): void {
  const carried = w.effects?.filter((f) => f.type !== 'damage');
  if (carried?.length) ctx.state.queues.effects.push({ target: z === GROUND_Z ? { kind: 'tile', x, y } : { kind: 'cell', x, y, z }, effects: carried, source: e.id, from: { x: e.pos.x, y: e.pos.y } });
  if (ctx.matter.info(x, y, z)?.draws) heldMeets(ctx, e, [{ type: 'soak', amount: Infinity }], 1);
  if (ctx.matter.get('fire', x, y, z) > 0) heldMeets(ctx, e, [{ type: 'heat', amount: 1 }], 1);
}

/** A blow that reaches below the feet with nothing in the way meets the ground in front (grass, a floor) or dips into the water there. */
function tipToGround(ctx: SimContext, e: Entity, w: WeaponStats, reach: number): void {
  const x = e.pos.x + Math.cos(e.angle) * reach * 0.75;
  const y = e.pos.y + Math.sin(e.angle) * reach * 0.75;
  const lvl = openWater(ctx.tiles, x, y);
  if (lvl !== null && lvl > e.z - 0.3) {
    heldMeets(ctx, e, [{ type: 'soak', amount: Infinity }], 1);
    return;
  }
  const cell = ctx.matter.cellAt(x, y, e.z - 0.2);
  if (cell) touchSpot(ctx, e, w, cell.x, cell.y, cell.z);
  else if (Math.abs(ctx.tiles.ground(x, y) - e.z) < 1.2) touchSpot(ctx, e, w, Math.floor(x), Math.floor(y), GROUND_Z);
}

/** Highest its feet may be over a tile for its blade to reach the grass there (m). */
const MOW_HIGH = 1.1;

/** An edge going by takes the standing grass inside its sweep, whoever it hits: each tile takes the blow as any tile would (spotEffects). */
export function mow(ctx: SimContext, e: Entity, sw: SwingState, reach: number, arc: number, amount: number): void {
  const { tiles } = ctx;
  const { x, y } = e.pos;
  const cos = Math.cos(e.angle);
  const sin = Math.sin(e.angle);
  // A chop or a thrust still clears the strip it goes down.
  const half = Math.max(arc / 2, 0.3);
  for (let ty = Math.floor(y - reach); ty <= Math.floor(y + reach); ty++) {
    for (let tx = Math.floor(x - reach); tx <= Math.floor(x + reach); tx++) {
      if (!bladesOn(tiles.kind(tx, ty))?.hides) continue;
      const dx = tx + 0.5 - x;
      const dy = ty + 0.5 - y;
      const d = Math.hypot(dx, dy);
      if (d > reach + 0.35 || Math.abs(e.z - tiles.ground(tx + 0.5, ty + 0.5)) > MOW_HIGH) continue;
      const ahead = dx * cos + dy * sin;
      // Half a tile of leeway to the side, so what stands at the feet goes too.
      const off = Math.abs(dy * cos - dx * sin);
      if (ahead < -0.3 || Math.max(0, off - 0.45) > Math.max(0, ahead) * Math.tan(Math.min(1.5, half))) continue;
      ctx.state.queues.effects.push({
        target: { kind: 'tile', x: tx, y: ty }, effects: [{ type: 'damage', amount, kind: 'cut' }], scale: 1, source: e.id,
        from: { x, y }, ...(sw.dir ? { swing: sw.dir } : {}), charge: sw.power,
      });
    }
  }
}
