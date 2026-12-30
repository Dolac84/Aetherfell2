// A ship filling and going down: she leans to where the water comes in, her fires hiss out as they go under, she goes by one end, and planks of her come up behind
import type { CraftDef, Entity, FloatDef, SimContext } from '../../types';
import type { SinkingRules } from '../../types/defs/rules';
import { unpackSpot } from '../../types';
import { hash3 } from '../../content';
import { aboard, fittedAt } from '../hullRoom';

/** Ticks between looks at which of her fires the water has reached. */
const DOUSE = 4;

/** Which way water draws her down, -1..1 forward and across: toward her holes, or by her own chance when she was swamped. */
function heavyEnd(ctx: SimContext, e: Entity): [number, number] {
  const h = e.craft?.holes;
  const own = (k: number): number => (hash3(ctx.state.seed + 977, e.id, k, 0) < 0.5 ? -1 : 1) * (0.5 + 0.5 * hash3(ctx.state.seed + 978, e.id, k, 0));
  if (!h || h.low + h.high < 1) return [own(1), own(2)];
  const firm = (v: number, k: number): number => (Math.abs(v) < 0.15 ? own(k) * 0.4 : Math.sign(v) * Math.min(1, 0.4 + Math.abs(v)));
  return [firm(h.x, 1), firm(h.y, 2)];
}

/** One tick of how she leans, over a bottom `rest` high. */
export function lean(ctx: SimContext, e: Entity, f: FloatDef, rest: number): void {
  const c = e.craft;
  const flood = c?.flood ?? 0;
  if (!c || (flood <= 0 && !c.tilt)) return;
  const R = ctx.content.rules.sea.sinking;
  const [tx, ty] = c.tilt ?? [0, 0];
  c.wasTilt = [tx, ty];
  const [ex, ey] = heavyEnd(ctx, e);
  const half = (f.keel[2] - f.keel[0]) / 2;
  let [bow, side] = [-ex * flood * R.lean[0], -ey * flood * R.lean[1]];
  if (flood >= 1) {
    // Down by one end, as steeply as the water under her has room for; on the bottom she comes to lie on her side a little.
    const room = Math.asin(Math.max(0, Math.min(0.99, (e.z - rest) / half)));
    bow = -Math.sign(ex) * Math.min(R.plunge, room);
    if (e.z <= rest + 0.05) side = -Math.sign(ey) * R.lies;
  }
  const step = (from: number, to: number): number => {
    const v = from + Math.max(-R.turn, Math.min(R.turn, (to - from) * 1.2)) * ctx.dt;
    return Math.abs(v) < 0.0005 && to === 0 ? 0 : v;
  };
  const next: [number, number] = [step(tx, bow), step(ty, side)];
  if (flood <= 0 && next[0] === 0 && next[1] === 0) {
    delete c.tilt;
    delete c.wasTilt;
  } else c.tilt = next;
}

/** Holes that let the sea in as she sits now: every one under her floor, and those in her sides a little as she settles to them (the water in her stands nearly as high there). */
export function openTo(R: SinkingRules, e: Entity, f: FloatDef, depth: number): number {
  const h = e.craft?.holes;
  return h ? h.low + h.high * R.sides * Math.max(0, Math.min(1, (depth - f.line) / (f.rim - f.line))) ** 2 : 0;
}

/** Fire aboard goes out where the water has come: under her floor the sea's own level, inside her that of what she has shipped. */
export function douse(ctx: SimContext, e: Entity, cd: CraftDef, f: FloatDef, lvl: number): void {
  const c = e.craft;
  const vol = ctx.state.volume;
  if (!c || (c.flood ?? 0) < 0.05 || (ctx.state.tick + e.id) % DOUSE !== 0) return;
  const inside = (c.flood ?? 0) >= 1 ? lvl : Math.min(lvl, e.z + wetTo(c.flood ?? 0, f));
  for (const k of vol.burningCells) {
    const p = unpackSpot(k);
    const [x, y, z] = [p.x + 0.5 - c.anchor.x, p.y + 0.5 - c.anchor.y, p.z + 0.5 - c.anchor.z];
    if (x < (cd.low?.[0] ?? 0) || y < (cd.low?.[1] ?? 0) || z < 0 || x > cd.size[0] || y > cd.size[1] || z > cd.size[2]) continue;
    if (fittedAt(e, cd, x, y, z).z < (z < f.line ? lvl : inside)) ctx.state.queues.effects.push({ target: { kind: 'cell', x: p.x, y: p.y, z: p.z }, effects: [{ type: 'soak', amount: 1 }], source: null, from: null });
  }
}

/** How high (m over her keel) water stands inside her. */
export function wetTo(flood: number, f: FloatDef): number {
  return f.line + flood * (f.rim + 0.1 - f.line);
}

/** She is under: down she goes, faster the longer she has been going, and planks torn off her come up one by one. Her speed (m/s, down is less than 0). */
export function plunge(ctx: SimContext, e: Entity, cd: CraftDef, f: FloatDef, rest: number, lvl: number): number {
  const c = e.craft;
  const R = ctx.content.rules.sea.sinking;
  const { dt } = ctx;
  if (!c) return 0;
  if (c.sunk !== undefined) {
    c.sunk++;
    const n = c.sunk / R.flotsam.every;
    const most = Math.min(R.flotsam.most, Math.floor(((c.made?.[0] ?? 0) * (c.whole ?? 1)) / R.flotsam.cells));
    if (Number.isInteger(n) && n <= most && ctx.tiles.loaded(e.pos.x, e.pos.y)) {
      const p = aboard(e, cd, f.keel[0] + hash3(ctx.state.seed + 981, e.id, n, 0) * (f.keel[2] - f.keel[0]), f.keel[1] + hash3(ctx.state.seed + 982, e.id, n, 0) * (f.keel[3] - f.keel[1]));
      ctx.dropItems(p.x, p.y, lvl, [{ id: R.flotsam.item, count: 1 }], undefined);
      ctx.emit({ type: 'splash', x: p.x, y: p.y, z: lvl, force: 0.35, r: 0.5, vx: 0, vy: 0, vz: -2 });
    }
  }
  if (e.z <= rest + 0.02) return (rest - e.z) * 4;
  const t = (c.sunk ?? 1e4) * dt;
  return -Math.min(R.speed[1], R.speed[0] + t * R.gain, (e.z - rest) / dt);
}
