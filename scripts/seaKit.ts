// Shared helpers for the checks at sea: a world moved to the nearest haven, a body put where it is wanted, a ship group sent on a journey
import { world } from './matterKit';
import { harbourOf } from '../src/sim/world/crossings';
import { siteInRegion } from '../src/sim/world/sites';
import { keepRoad, legTicks, newGroup } from '../src/sim/groupClock';
import { landfall, offshore } from '../src/sim/groupRoutes';
import { dice } from '../src/sim/groupChoice';
import type { Entity, Group, InputSnapshot, Location, SimContext, SimEvent, Vec2 } from '../src/types';
import { emptyInput } from '../src/types';

/** The nearest sea with at least `deep` m of water for `r` m round. */
export function openSea(sim: ReturnType<typeof world>['sim'], deep: number, r: number): { x: number; y: number } {
  for (let d = 0; d < 9000; d += 60) for (let a = 0; a < 6.28; a += Math.max(0.1, 60 / (d + 1))) {
    const [x, y] = [Math.round(Math.cos(a) * d), Math.round(Math.sin(a) * d)];
    let ok = true;
    for (let k = 0; k < 24 && ok; k++) ok = sim.terrain.ground(x + Math.cos(k) * r * ((k % 3) + 1) / 3, y + Math.sin(k) * r * ((k % 3) + 1) / 3) < -deep;
    if (ok && sim.terrain.ground(x, y) < -deep) return { x: x + 0.5, y: y + 0.5 };
  }
  throw new Error('no sea');
}

export function atSea(seed = 4242) {
  const { sim, me } = world(seed);
  const s = sim.state;
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  let seq = 0;
  const run = (ticks: number, input?: (i: number) => Partial<InputSnapshot>): SimEvent[] => {
    const seen: SimEvent[] = [];
    for (let i = 0; i < ticks; i++) {
      sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, 0), ...(input ? input(i) : {}) } });
      seen.push(...sim.step());
      me.hp = me.maxHp;
    }
    return seen;
  };
  const put = (x: number, y: number, z: number): void => {
    Object.assign(me.pos, { x, y });
    Object.assign(me.prev, { x, y });
    me.z = me.prevZ = z;
    me.vel.x = me.vel.y = me.vz = 0;
  };
  const probe = (x: number, y: number): number => sim.terrain.rawGround(x, y, 3);
  let port: NonNullable<ReturnType<typeof harbourOf>> | undefined;
  for (let r = 0; r < 30 && !port; r++) for (let i = -r; i <= r && !port; i++) for (let j = -r; j <= r && !port; j++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const site = siteInRegion(s.seed, i, j, probe);
    if (site?.kind === 'haven') port = harbourOf(sim.terrain, site) ?? undefined;
  }
  if (!port) throw new Error('no haven');
  const quay = { x: (port.quay.x0 + port.quay.x1) / 2, y: (port.quay.y0 + port.quay.y1) / 2 };
  put(quay.x, quay.y, sim.terrain.ground(quay.x, quay.y) + 1);
  s.groups = { list: [], next: 1 };
  for (let k = 0; k < 40; k++) run(10);
  // No other group about but the ones a check wants, then or later.
  for (const k of Object.values(ctx.content.groups)) k.count = 0;
  s.groups = { list: [], next: 1000 };
  const haven = s.locations.filter((l) => l.falls?.pier && l.falls.beach).sort((a, b) => Math.hypot(a.pos.x - quay.x, a.pos.y - quay.y) - Math.hypot(b.pos.x - quay.x, b.pos.y - quay.y))[0] as Location;
  if (!haven?.falls?.beach) throw new Error('no place with a landing');
  const strand = haven.falls.beach;
  /** Up the beach from where boats are run ashore. */
  const ashore = (): void => put(strand.at.x + Math.cos(strand.yaw) * 16, strand.at.y + Math.sin(strand.yaw) * 16, sim.tiles.ground(strand.at.x, strand.at.y) + 3);
  ashore();
  for (let k = 0; k < 20; k++) run(10);
  ashore();
  run(20);
  /** A company of a kind lying at the haven. */
  const company = (kind: string): Group => {
    const g = newGroup(ctx, (s.groups as { next: number }).next++, kind, landfall(ctx, kind, haven)?.at ?? haven.pos);
    s.groups?.list.push(g);
    return g;
  };
  /** Sent off on a journey, `k` of the way along it by now. */
  const send = (g: Group, journey: string, from: Vec2, to: Vec2, target?: number, k = 0): void => {
    Object.assign(g, { journey, stage: 'out', from: { ...from }, to: { ...to } });
    if (target === undefined) delete g.target;
    else g.target = target;
    keepRoad(ctx, g, from);
    const n = legTicks(ctx, g, from, to);
    g.start = s.tick - Math.round(n * k);
    g.end = g.start + n;
  };
  const grounds = (from: Vec2, out: readonly [number, number] = [260, 500]): Vec2 => offshore(ctx, from, out, dice(s, 5, 5)) ?? from;
  const shipOf = (g: Group): Entity | undefined => (g.live?.[0] === undefined ? undefined : s.entities.get(g.live[0]));
  return { sim, me, s, ctx, run, put, ashore, haven, quay, company, send, grounds, shipOf };
}
