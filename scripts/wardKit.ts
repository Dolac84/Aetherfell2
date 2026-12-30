// One big city walked district by district: standing in the open part of one with its folk about, holding still or facing a way, and what was told and heard meanwhile
import { type Entity, type SimContext, type SimEvent, emptyInput } from '../src/types';
import type { Simulation } from '../src/sim';
import type { SiteLayout } from '../src/sim/world/sites';
import { find, visit, world } from './siteKit';
import { hearOut } from './smokeKit';

export class Rig {
  readonly sim: Simulation;
  readonly me: Entity;
  readonly ctx: SimContext;
  readonly site: SiteLayout;
  /** Notices to the traveller, and the kinds of thing that have happened, since last cleared. */
  readonly told: string[] = [];
  readonly heard = new Set<SimEvent['type']>();
  spot = { x: 0, y: 0 };

  constructor(kind: string, seed = 4242) {
    const { sim, me } = world(seed);
    [this.sim, this.me] = [sim, me];
    this.ctx = (sim as unknown as { ctx: SimContext }).ctx;
    const site = find(sim, kind);
    if (!site) throw new Error(`no ${kind}`);
    this.site = site;
    me.maxHp = me.hp = 1e6;
    visit(sim, me, site);
    this.until(20 * 60, () => !!this.loc?.populated);
  }

  get loc() {
    return this.sim.state.locations.find((l) => l.name === this.site.name);
  }
  noon(): void {
    this.sim.state.weather.time = 0.5;
  }
  /** What the city's watch holds against them. */
  owed(): number {
    const b = this.loc && this.sim.state.ledger?.books[this.loc.id];
    return b?.wanted?.[this.me.player?.name ?? ''] ?? 0;
  }
  /** One tick, looking `aim`, noting what was told. */
  private tick(aim: number, i: number): void {
    this.sim.enqueue({ type: 'input', playerId: 'local', input: emptyInput(i, aim) });
    for (const ev of [...this.sim.step(), ...hearOut(this.sim)]) {
      this.heard.add(ev.type);
      if (ev.type === 'notice' && ev.player === this.me.id) this.told.push(ev.text);
    }
  }
  /** Stands where they are for `ticks`. */
  hold(ticks: number, o: { aim?: number } = {}): void {
    this.until(ticks, () => false, o);
  }
  /** Stands where they are until `done`, for at most `ticks`; how many it took. */
  until(ticks: number, done: () => boolean, o: { aim?: number } = {}): number {
    for (let i = 0; i < ticks; i++) {
      this.tick(o.aim ?? 0, i);
      if (done()) return i;
    }
    return ticks;
  }
  put(e: Entity, x: number, y: number): void {
    e.pos = { x, y };
    e.vel = { x: 0, y: 0 };
    e.z = e.prevZ = this.sim.tiles.ground(x, y);
    if (e.ai) [e.ai.goal, e.ai.path, e.ai.think, e.ai.asleep, e.ai.target] = [null, undefined, 5, undefined, null];
  }
  /** Back to the open spot of the district they are in. */
  home(): void {
    this.put(this.me, this.spot.x, this.spot.y);
  }
  /** Everyone of the city but `keep` sent far off, and the traveller back at their spot. */
  alone(keep: Entity[]): void {
    this.home();
    for (const e of this.sim.state.entities.values()) if (e.ai && !keep.includes(e) && Math.hypot(e.pos.x - this.spot.x, e.pos.y - this.spot.y) < 120) this.put(e, this.spot.x + 900 + (e.id % 50), this.spot.y + 900);
  }
  strike(e: Entity, amount: number): void {
    this.ctx.emit({ type: 'hit', source: this.me.id, target: e.id, damage: amount, blocked: false, parried: false, x: e.pos.x, y: e.pos.y, z: e.z });
    this.sim.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount, kind: 'blunt' }], source: this.me.id, from: null, swing: null });
  }
  anyGuard(): Entity | undefined {
    return [...this.sim.state.entities.values()].find((e) => e.npc?.role === 'guard' && e.npc.locationId === this.loc?.id && !e.dead);
  }
  /** To an open spot well inside a district where it is thickest built, and its own folk once the streets round it stand. */
  go(name: string): Entity[] {
    const { site, sim } = this;
    let best = 0;
    for (let y = Math.floor(site.cy - site.radius); y < site.cy + site.radius; y += 7) {
      for (let x = Math.floor(site.cx - site.radius); x < site.cx + site.radius; x += 7) {
        if (Math.hypot(x - site.cx, y - site.cy) > site.radius * 0.85 || site.districtAt?.(x, y)?.name !== name) continue;
        const near = site.plan.filter((p) => Math.abs(p.x + p.fx / 2 - x) < 45 && Math.abs(p.y + p.fy / 2 - y) < 45);
        const room = Math.min(9, ...near.map((p) => Math.max(p.x - x, x - p.x - p.fx, p.y - y, y - p.y - p.fy)));
        const deep = [[40, 0], [-40, 0], [0, 40], [0, -40]].every(([dx = 0, dy = 0]) => site.districtAt?.(x + dx, y + dy)?.name === name);
        const good = room < 5 ? 0 : (deep ? 100 : 0) + room + near.length;
        if (good > best) [best, this.spot] = [good, { x: x + 0.5, y: y + 0.5 }];
      }
    }
    if (!best) throw new Error(`no room in ${name}`);
    this.home();
    this.noon();
    const own = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.npc?.ward === name && !e.dead);
    this.until(20 * 45, () => own().length > 24 || (own().length > 8 && this.loc?.patch === undefined));
    this.spot = this.open(name) ?? this.spot;
    this.home();
    return own();
  }
  /** The nearest spot with nothing in the way for a dozen metres along the street, garden walls and all, now that they stand. */
  private open(name: string): { x: number; y: number } | undefined {
    const g = (x: number, y: number): number => this.sim.tiles.ground(x, y) + 1.2;
    const clear = (x: number, y: number, dx: number, dy: number): boolean => this.ctx.matter.clearLine(x, y, g(x, y), x + dx, y + dy, g(x + dx, y + dy));
    const tries = Array.from({ length: 900 }, (_, i) => ({ x: this.spot.x + (i % 30) * 2 - 30, y: this.spot.y + Math.floor(i / 30) * 2 - 30 }));
    return tries
      .filter((t) => this.site.districtAt?.(t.x, t.y)?.name === name && [[12, 0], [-12, 0], [0, 3], [0, -3], [-7, 3], [-7, -3]].every(([dx = 0, dy = 0]) => clear(t.x, t.y, dx, dy)))
      .sort((a, b) => Math.hypot(a.x - this.spot.x, a.y - this.spot.y) - Math.hypot(b.x - this.spot.x, b.y - this.spot.y))[0];
  }
}
