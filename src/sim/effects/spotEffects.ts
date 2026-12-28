import { type DamageKind, type Effect, type EffectRequest, GROUND_Z, type SimContext, type YieldDef, addItem, bagOf, spotKey, unpackSpot } from '../../types';
import { warm } from './temperature';
import { signalSpot } from './links';
import { bearing, gather, gatherStrike, handTaken, noMoreThanItTook, seasonWarmth, spotYield, yearIn } from '../../content';
import { giftOf, heartActs } from '../hearts';
import { ownerOf } from '../whose';

/** Blunt, magical and ringing force batters structures even without a swing (a bursting barrel, a thunder rune). */
export function batters(e: Effect): boolean {
  return e.type === 'damage' && (e.kind === 'blunt' || e.kind === 'magic' || e.kind === 'sonic');
}

export function touchesMatter(e: Effect): boolean {
  return e.type === 'heat' || e.type === 'soak' || e.type === 'chill' || e.type === 'coat' || e.type === 'push' || batters(e);
}

// ---------------------------------------------------------------------------------------------
// Matter: a spot of ground or a cell of the 3D layer, one set of rules for both

export function applyToSpot(ctx: SimContext, x: number, y: number, z: number, r: EffectRequest): void {
  const { matter, tiles } = ctx;
  const inf = matter.info(x, y, z);
  if (!inf) return;
  const ground = z === GROUND_Z;
  const scale = r.scale ?? 1;
  for (const eff of r.effects) {
    switch (eff.type) {
      case 'heat':
        warm(ctx, x, y, z, eff.amount * scale * ctx.content.rules.temperature.perHeat, r.source ?? undefined, r.lit);
        break;
      case 'soak': {
        if (matter.get('fire', x, y, z) > 0) {
          matter.set('fire', x, y, z, 0);
          ctx.emit({ type: 'doused', x, y, z, ...(r.source == null ? {} : { by: r.source }) });
        }
        if (inf.liquid) break;
        matter.set('wet', x, y, z, Math.max(matter.get('wet', x, y, z), Math.min(255, Math.round(255 * eff.amount * scale))));
        break;
      }
      case 'chill': {
        if (matter.get('fire', x, y, z) > 0) {
          matter.set('fire', x, y, z, 0);
          ctx.emit({ type: 'doused', x, y, z, ...(r.source == null ? {} : { by: r.source }) });
        }
        const rule = ctx.content.rules.temperature;
        warm(ctx, x, y, z, -eff.amount * scale * rule.perChill - ctx.rng.int(rule.jitter + 1));
        break;
      }
      case 'coat': {
        // Only a film that lies on water (blood) can coat it; on a cold spot it freezes as it lands.
        if (inf.liquid && !ctx.content.matterStates[eff.liquid].stain) break;
        matter.set(eff.liquid, x, y, z, Math.min(255, matter.get(eff.liquid, x, y, z) + Math.round(eff.amount * scale * 40)));
        if (matter.get('temp', x, y, z) < 0) warm(ctx, x, y, z, 0);
        break;
      }
      case 'push': {
        // Shoving burning stuff throws the flames further along.
        if (!r.from || matter.get('fire', x, y, z) <= 0) break;
        const dx = x + 0.5 - r.from.x;
        const dy = y + 0.5 - r.from.y;
        const d = Math.hypot(dx, dy) || 1;
        ignite(ctx, Math.floor(x + 0.5 + (dx / d) * 1.5), Math.floor(y + 0.5 + (dy / d) * 1.5), z, 1, r.source ?? undefined);
        ignite(ctx, Math.floor(x + 0.5 + (dx / d) * 2.5), Math.floor(y + 0.5 + (dy / d) * 2.5), z, 1, r.source ?? undefined);
        break;
      }
      case 'spawn':
        for (let i = 0; i < eff.count; i++) {
          const sz = ground ? tiles.ground(x + 0.5, y + 0.5) : z + 1;
          ctx.spawn(eff.thing, x + 0.5, y + 0.5, { z: sz, prevZ: sz });
        }
        break;
      case 'signal':
        signalSpot(ctx, x, y, z, eff.on);
        break;
      case 'damage':
        // Blows and battering break things (a door has a tile's worth of wood to get through).
        if (r.hand) takeSpot(ctx, x, y, z, r.source);
        else if (r.swing || batters(eff)) strikeSpot(ctx, x, y, z, eff.amount * scale, eff.kind, r.source);
        break;
      default:
        break;
    }
  }
}

/** A hand takes what grows here, and it goes into the bag: a share of what the right blade would get. */
function takeSpot(ctx: SimContext, x: number, y: number, z: number, source: number | null): void {
  const inf = ctx.matter.info(x, y, z);
  const by = source !== null ? ctx.state.entities.get(source) : undefined;
  if (!by?.actor || !inf?.yield || !handTaken(inf) || inf.breaksInto === undefined) return;
  const got = gather(ctx.content, inf.yield, by, ctx.rng, onIt(ctx, inf.yield, x, y));
  const place = ownerOf(ctx, x, y, z, inf.code);
  ctx.matter.set('wear', x, y, z, 0);
  ctx.matter.setKind(x, y, z, inf.breaksInto);
  ctx.emit({ type: 'tileBroken', x, y, z, tile: inf.code, by: by.id });
  for (const s of got) {
    addItem(bagOf(by), s.id, s.count);
    ctx.emit({ type: 'pickup', player: by.id, item: s.id, count: s.count });
    if (place >= 0) ctx.emit({ type: 'took', entity: by.id, place, item: s.id, count: s.count, x: by.pos.x, y: by.pos.y, z: by.z });
  }
  if (!got.length && by.player) ctx.emit({ type: 'notice', player: by.id, text: `You find nothing worth keeping in the ${inf.name}.` });
}

/** How much of what it gives is on a plant here now (its season, by the land's own warmth). */
const onIt = (ctx: SimContext, y: YieldDef, x: number, y0: number): number =>
  bearing(y.turn, ctx.state.weather, ctx.tiles.heat(x, y0) - seasonWarmth(ctx.state.weather), yearIn(ctx.content.realms, ctx.state.realm));

/** Force lands on something that can be broken: wear builds up until it gives way. */
export function strikeSpot(ctx: SimContext, x: number, y: number, z: number, amount: number, kind: DamageKind, source: number | null = null): void {
  const { matter, content } = ctx;
  const inf = matter.info(x, y, z);
  if (!inf || inf.durability === undefined || inf.breaksInto === undefined) return;
  const by = source !== null ? ctx.state.entities.get(source) : undefined;
  const yd = spotYield(content, inf);
  const boost = gatherStrike(content, yd, by);
  // Ground that breaks into itself (sand, mud) only gives way to its own tool, not to every blast.
  if (inf.breaksInto === inf.code && boost === 1) return;
  // Near the titan's heart one blow is enough for what grows or lies in the land and gives something up (its own yield), never for what was built.
  const mighty = by && inf.yield && !inf.made && amount > 0 ? giftOf(ctx, by, 'mighty') : undefined;
  const whole = !!mighty && mighty.gives.fells.includes(inf.yield?.tool ?? '');
  const d = whole ? inf.durability : amount * boost * (content.materials[inf.material]?.resist[kind] ?? 1);
  if (d <= 0) return;
  if (whole && mighty) heartActs(ctx, mighty.of, { x: x + 0.5, y: y + 0.5, z: (by?.z ?? 0) + 1 }, by?.id);
  const total = matter.get('wear', x, y, z) + d;
  if (total < inf.durability) {
    matter.set('wear', x, y, z, total);
    return;
  }
  const shape = z === GROUND_Z ? 0 : matter.shapeAt(x, y, z) & 63;
  // A door gives way as a whole leaf; on the ground a broken door is no longer shut.
  const door = matter.doorOpen(x, y, z) !== null;
  const gone: number[] = [];
  for (const [cx, cy, k] of door ? matter.leaf(x, y, z) : [[x, y, z] as const]) {
    if (k !== GROUND_Z) gone.push(cx, cy, k, matter.shapeAt(cx, cy, k));
    matter.set('wear', cx, cy, k, 0);
    matter.setKind(cx, cy, k, inf.breaksInto);
  }
  if (door && z === GROUND_Z) ctx.tiles.setDoor(x, y, 0);
  ctx.emit({ type: 'tileBroken', x, y, z, tile: inf.code, ...(source !== null ? { by: source } : {}), ...(gone.length ? { gone } : {}) });
  // A blast flattens what grows and scatters it: only a blade brings anything home.
  const wasted = !inf.solid && (inf.shape === 'billboard' || inf.blades !== undefined) && boost === 1 && kind !== 'cut';
  const got = yd && !wasted ? gather(content, yd, by, ctx.rng, onIt(ctx, yd, x, y)) : [];
  // A thin piece is not a whole block: laid and broken again, it gives back no more than it took.
  const drops = shape ? noMoreThanItTook(content, inf.code, shape, got) : got;
  if (!drops.length) return;
  // What a place's field or house gives is still the place's: taking it up is theft (sim/social/law.ts).
  const own = ownerOf(ctx, x, y, z, inf.code);
  const site = own >= 0 ? own : undefined;
  // Broken into more rock (a vein into hewn rock), what it gave falls out at the face that was struck, not inside it.
  if (by && (z === GROUND_Z ? ctx.tiles.blocked(x + 0.5, y + 0.5) : matter.solid(x, y, z))) {
    const dx = by.pos.x - (x + 0.5);
    const dy = by.pos.y - (y + 0.5);
    const l = Math.hypot(dx, dy) || 1;
    ctx.dropItems(x + 0.5 + (dx / l) * 0.9, y + 0.5 + (dy / l) * 0.9, by.z + 0.3, drops, site);
  } else ctx.dropItems(x + 0.5, y + 0.5, z === GROUND_Z ? ctx.tiles.ground(x + 0.5, y + 0.5) + 0.3 : z + 0.5, drops, site);
}

/** Wear from blows mends a little as time goes by — on the ground and in the walls alike. */
export function mendWear(ctx: SimContext): void {
  const { state, matter } = ctx;
  if (state.tick % 20 !== 0) return;
  const by = ctx.content.rules.combat.surface.mend;
  for (const key of matter.worn()) {
    const { x, y, z } = unpackSpot(key);
    const w = matter.get('wear', x, y, z);
    matter.set('wear', x, y, z, w - by <= 0 ? 0 : w - by);
  }
}

/** Fire needs fuel (or oil) and dryness, wherever it is. Amount below 1 is a chance. */
export function ignite(ctx: SimContext, x: number, y: number, z: number, amount: number, by?: number, lit = by): boolean {
  const { state, matter } = ctx;
  const inf = matter.info(x, y, z);
  if (!inf) return false;
  if (matter.get('fire', x, y, z) > 0) return false;
  const oil = matter.get('oil', x, y, z);
  if (inf.liquid) return false;
  if (inf.flammability <= 0 && oil === 0) return false;
  if (matter.get('fuel', x, y, z) <= 0 && oil === 0) return false;
  // Rain and puddles put fire out; a roof keeps the rain (but not the damp already in the wood).
  if (matter.wetness(x, y, z) > (oil > 0 ? 230 : 140)) return false;
  if (amount < 1 && !ctx.rng.chance(amount)) return false;
  matter.set('fire', x, y, z, oil > 0 ? 200 : 110);
  // Whoever lit it answers for all it spreads to; a thrown flame may be gone by then, so its thrower is kept.
  const who = lit === undefined ? undefined : (state.entities.get(lit)?.thrownBy ?? lit);
  if (who !== undefined) (state.lit ??= new Map()).set(spotKey(x, y, z), who);
  else state.lit?.delete(spotKey(x, y, z));
  ctx.emit({ type: 'ignited', x, y, z, ...(by !== undefined ? { by } : {}) });
  return true;
}
