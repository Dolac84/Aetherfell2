// Called home by a lamp (HeartDef.recall): picked on the map, it takes the party to where it stands with all they have, and back again to where they left
import type { Entity, Heart, SimContext, Vec2 } from '../types';
import { fillText } from '../content';
import { heartActs, heartDef, heartsAt } from './hearts';
import { openFloorNear } from './world/realms';

/** Nearer the lamp than this (m) you are home already. */
export const HOME = 12;
/** Rings tried round the lamp for somewhere to stand (m), and how many spots on each. */
const RINGS = [1.4, 2, 2.8, 3.8, 5, 6.5];
const ROUND = 12;
/** Half the room a party needs to stand in (m), and headroom. */
const ROOM = 0.55;
const TALL = 1.9;

/** Travellers too far from `e` to be carried along with it. */
export function strayed(ctx: SimContext, e: Entity): string[] {
  const gather = ctx.content.realms[ctx.state.realm]?.gather ?? 8;
  const out: string[] = [];
  for (const id of Object.values(ctx.state.players)) {
    const p = ctx.state.entities.get(id);
    if (p?.player && p !== e && Math.hypot(p.pos.x - e.pos.x, p.pos.y - e.pos.y) > gather) out.push(p.player.name);
  }
  return out;
}

/** The floor to stand on at a spot no higher than `z`, with room for the party and dry; or null. */
function standing(ctx: SimContext, x: number, y: number, z: number): number | null {
  const { tiles, state } = ctx;
  const floorAt = (px: number, py: number): number => Math.max(tiles.blocked(px, py) ? Infinity : tiles.ground(px, py), state.volume.floorBelow(px, py, z));
  const floor = floorAt(x, y);
  if (!Number.isFinite(floor) || floor > z || tiles.waterLevel(x, y) > floor + 0.2) return null;
  for (const [dx, dy] of [[0, 0], [ROOM, ROOM], [-ROOM, ROOM], [ROOM, -ROOM], [-ROOM, -ROOM]] as const) {
    if (Math.abs(floorAt(x + dx, y + dy) - floor) > 0.4 || state.volume.solidBetween(x + dx, y + dy, floor + 0.45, floor + TALL)) return null;
  }
  return floor;
}

/** Where the lamp sets them down: beside it on the floor it stands on, else on the highest floor under it, else on open ground close by. */
export function landing(ctx: SimContext, h: Heart): Vec2 & { z: number } {
  let best: (Vec2 & { z: number }) | null = null;
  for (const r of RINGS) {
    for (let i = 0; i < ROUND; i++) {
      const a = (i / ROUND) * Math.PI * 2;
      const [x, y] = [h.x + Math.cos(a) * r, h.y + Math.sin(a) * r];
      const z = standing(ctx, x, y, h.z + 0.6);
      if (z !== null && z > (best?.z ?? -Infinity) + 0.5) best = { x, y, z };
    }
    if (best && h.z - best.z < 1.5) return best;
  }
  if (best) return best;
  const p = openFloorNear(ctx.tiles, h.x, h.y, 40, ctx.state.volume);
  return { ...p, z: ctx.state.volume.standAt(p.x, p.y, ctx.tiles.ground(p.x, p.y), TALL) };
}

/** A spot on a craft's deck, where the craft has it now. */
function onDeck(o: Entity, at: Vec2 & { z: number }): Vec2 & { z: number } {
  const [c, s] = [Math.cos(o.angle), Math.sin(o.angle)];
  return { x: o.pos.x + at.x * c - at.y * s, y: o.pos.y + at.x * s + at.y * c, z: o.z + at.z };
}

/** The way back goes with the craft they were called from; with the craft gone, it is gone. */
export function followBack(ctx: SimContext, h: Heart): void {
  if (!h.back?.craft) return;
  const o = ctx.state.entities.get(h.back.craft.id);
  if (!o || o.dead) delete h.back;
  else Object.assign(h.back, onDeck(o, h.back.craft));
}

/** The beam a traveller picked on the map (`InputSnapshot.mapGo`): the whole party goes, or is told why not. */
export function recall(ctx: SimContext, e: Entity, go: number): void {
  const { state, content } = ctx;
  const h = state.hearts?.[go >> 1];
  const says = h && heartDef(content, h)?.recall;
  // Still on its own tower it calls nobody: that climb is its price.
  if (!h?.away || !says || !e.player || e.player.downed > 0 || state.queues.travel.length) return;
  const say = (text: string): void => ctx.emit({ type: 'notice', player: e.id, text });
  if (!heartsAt(state, content, e.pos.x, e.pos.y).includes(h)) return say(says.far);
  const away = strayed(ctx, e);
  if (away.length) return say(fillText(says.wait, { who: away.join(' and ') }));
  followBack(ctx, h);
  const back = (go & 1) === 1;
  if (back ? !h.back : Math.hypot(h.x - e.pos.x, h.y - e.pos.y) < HOME) return;
  // Home, the ground is not in yet: the ticket names the lamp, and travel finds the floor there once it is (`landing`).
  const to = back && h.back ? { x: h.back.x, y: h.back.y, z: h.back.z } : { x: h.x, y: h.y, z: h.z };
  if (back) delete h.back;
  else {
    const o = state.entities.get(e.aboard ?? e.ride?.craft ?? -1);
    h.back = { x: e.pos.x, y: e.pos.y, z: e.z };
    if (o) {
      const [c, s, dx, dy] = [Math.cos(o.angle), Math.sin(o.angle), e.pos.x - o.pos.x, e.pos.y - o.pos.y];
      h.back.craft = { id: o.id, x: dx * c + dy * s, y: dy * c - dx * s, z: e.z - o.z };
    }
  }
  heartActs(ctx, h, { x: e.pos.x, y: e.pos.y, z: e.z + 1 });
  for (const id of Object.values(state.players)) {
    const p = state.entities.get(id);
    if (!p?.player) continue;
    heartActs(ctx, h, { x: to.x, y: to.y, z: to.z + 1 }, p.id);
    ctx.emit({ type: 'notice', player: p.id, text: back ? says.went : says.came });
  }
  state.queues.travel.push({ to: state.realm, ...to, by: e.id, magic: true, ...(back ? {} : { lamp: go >> 1 }) });
}
