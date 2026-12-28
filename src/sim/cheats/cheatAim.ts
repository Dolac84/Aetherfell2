// Debug cheats aimed along your view: look at something to inspect it, zap it with effects, or jump to it
import type { CheatDef, CheatValue, Entity, EffectTarget, SimContext } from '../../types';
import { bodyOf, thingDef } from '../../content';
import { craftCheat } from './cheatCraft';

/** What a look along your view meets first. */
interface Sighted {
  target: EffectTarget | null;
  entity: Entity | null;
  /** The last open point before it (where you could stand). */
  x: number;
  y: number;
  z: number;
}

/** The cheats of cheatWorld.ts that need to know what you are looking at. */
export function aimCheat(ctx: SimContext, e: Entity, def: CheatDef, value: CheatValue, tell: (text: string) => void): void {
  const a = def.action;
  switch (a.type) {
    case 'teleportLook': {
      const s = look(ctx, e, a.reach, false);
      if (!s.target) return tell('nothing in sight to land on.');
      moveTo(ctx, e, s.x, s.y);
      tell(`${Math.round(Math.hypot(s.x - e.prev.x, s.y - e.prev.y))} m to where you looked.`);
      break;
    }
    case 'inspect': {
      const s = look(ctx, e, a.reach, true);
      tell(s.entity ? describeEntity(ctx, s.entity) : s.target ? describeSpot(ctx, s.target) : 'nothing in sight.');
      break;
    }
    case 'zap': {
      const zap = a.zaps.find((z) => z.value === value);
      if (!zap) return tell('no such zap.');
      const s = look(ctx, e, a.reach, true);
      if (!s.target) return tell('nothing in sight.');
      ctx.state.queues.effects.push({ target: s.target, effects: zap.effects, source: null, from: { x: e.pos.x, y: e.pos.y } });
      tell(`${zap.label.toLowerCase()}: ${s.entity ? thingDef(ctx.content, s.entity.def).name.toLowerCase() : 'there'}.`);
      break;
    }
    default:
      craftCheat(ctx, e, def, value, tell);
  }
}

/** Marches from your eye along your view in quarter metres: the first creature or thing (if wanted), cell of the 3D layer, or ground. */
function look(ctx: SimContext, e: Entity, reach: number, things: boolean): Sighted {
  const { tiles, matter } = ctx;
  const pitch = (e.player?.input.pitch ?? 0) * 0.9;
  const dx = Math.cos(e.angle) * Math.cos(pitch);
  const dy = Math.sin(e.angle) * Math.cos(pitch);
  const dz = Math.sin(pitch);
  let x = e.pos.x;
  let y = e.pos.y;
  const eye = e.z + thingDef(ctx.content, e.def).body.height * 0.9;
  let z = eye;
  const near = things ? ctx.query.near(e.pos.x, e.pos.y, reach + 2).filter((o) => o !== e && !o.dead && o.heldBy !== e.id) : [];
  for (let s = 0.5; s <= reach; s += 0.25) {
    const px = e.pos.x + dx * s;
    const py = e.pos.y + dy * s;
    const pz = eye + dz * s;
    for (const o of near) {
      const body = bodyOf(ctx.content, ctx.state.tick, o);
      if (Math.hypot(o.pos.x - px, o.pos.y - py) <= body.radius + 0.25 && pz >= o.z - 0.2 && pz <= o.z + body.height + 0.2) return { target: { kind: 'entity', id: o.id }, entity: o, x, y, z };
    }
    const cell = matter.cellAt(px, py, pz);
    if (cell) return { target: { kind: 'cell', ...cell }, entity: null, x, y, z };
    const tx = Math.floor(px);
    const ty = Math.floor(py);
    const g = tiles.ground(px, py);
    if (pz <= g || (tiles.blocked(px, py) && pz <= g + tiles.info(tx, ty).height)) return { target: { kind: 'tile', x: tx, y: ty }, entity: null, x, y, z };
    [x, y, z] = [px, py, pz];
  }
  return { target: null, entity: null, x, y, z };
}

function describeEntity(ctx: SimContext, o: Entity): string {
  const d = thingDef(ctx.content, o.def);
  const parts = [`${d.name} #${o.id}`];
  if (d.health) parts.push(`health ${Math.round(o.hp)}/${Math.round(o.maxHp)}`);
  const limbs = Object.entries(o.limbHarm ?? {}).map(([k, v]) => `${k} ${v.map(Math.round).join('/')}`);
  if (limbs.length) parts.push(`limb harm ${limbs.join(', ')}`);
  const cut = Object.entries(o.severed ?? {}).map(([k, l]) => `${k} ${l.join('+')}`);
  if (cut.length) parts.push(`lost ${cut.join(', ')}`);
  if (o.ai) parts.push(`mind: ${o.ai.mode}${o.ai.doing ? ` (${o.ai.doing})` : ''}${o.ai.target !== null ? ` at #${o.ai.target}` : ''}${o.ai.goal ? ` toward ${Math.round(o.ai.goal.x)},${Math.round(o.ai.goal.y)}` : ''}`);
  parts.push(`side ${o.faction}`);
  const st = Object.keys(o.status ?? {});
  if (st.length) parts.push(`ailments ${st.join(', ')}`);
  return parts.join('; ') + '.';
}

function describeSpot(ctx: SimContext, t: EffectTarget): string {
  if (t.kind === 'cell') return `${ctx.matter.info(t.x, t.y, t.z)?.name ?? 'empty'} cell at ${t.x}, ${t.y}, height ${t.z}.`;
  if (t.kind === 'tile') return `${ctx.tiles.info(t.x, t.y).name} at ${t.x}, ${t.y}, ground ${ctx.tiles.ground(t.x + 0.5, t.y + 0.5).toFixed(1)}.`;
  return 'nothing in sight.';
}

/** Puts a traveller down safely somewhere else (whatever they carried stays behind); `z` = at that height, else on the ground. */
export function moveTo(ctx: SimContext, e: Entity, x: number, y: number, z?: number): void {
  const a = e.actor;
  if (a?.holding != null) {
    const held = ctx.state.entities.get(a.holding);
    if (held) held.heldBy = null;
    a.holding = null;
  }
  e.pos.x = e.prev.x = x;
  e.pos.y = e.prev.y = y;
  e.z = e.prevZ = z ?? Math.max(0, ctx.tiles.ground(x, y)) + (e.player?.cheats?.fly || e.player?.cheats?.noclip ? 3 : 0.5);
  e.vel.x = e.vel.y = e.vz = 0;
}
