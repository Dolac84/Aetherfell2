// FISHING: a held pull casts, a bite is struck, a fish on the line is given its run and hauled when it tires; hauled at a run the line parts; bait, shoals and an over-fished water all tell; harbour folk fish too, and a swimmer rides the swell
import { check, failures, world } from './matterKit';
import { harbourOf } from '../src/sim/world/crossings';
import { siteInRegion } from '../src/sim/world/sites';
import { shoalsNear, takers, waterAt } from '../src/sim/shoals';
import { herdLeft, herdTake } from '../src/sim/herds';
import { CONTENT } from '../src/content';
import type { Entity, InputSnapshot, SimContext, SimEvent } from '../src/types';
import { addItem, countItem, emptyInput } from '../src/types';

const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const s = sim.state;
const a = me.actor;
if (!a) throw new Error('no actor');
let seq = 0;
function run(ticks: number, input?: (i: number) => Partial<InputSnapshot>): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, 0), ...(input ? input(i) : {}) } });
    seen.push(...sim.step());
    me.hp = me.maxHp;
  }
  return seen;
}
const put = (x: number, y: number, z: number): void => {
  me.pos.x = me.prev.x = x;
  me.pos.y = me.prev.y = y;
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
const pier = port.spans[0];
if (!pier) throw new Error('no pier');
const qx = (port.quay.x0 + port.quay.x1) / 2;
const qy = (port.quay.y0 + port.quay.y1) / 2;
put(qx, qy, sim.terrain.ground(qx, qy) + 1);
for (let k = 0; k < 30; k++) run(20);

// The people of the harbour at it.
const fishers = (): Entity[] => [...s.entities.values()].filter((e) => e.npc?.role === 'fisher' && !e.dead);
check('a haven has its fishers', fishers().length > 0, `${fishers().length}`);
s.weather.time = 0.3;
const lines = new Set<string>();
let landed = 0;
for (let k = 0; k < 240 && landed === 0; k++) for (const e of run(60)) if (e.type === 'line') {
  lines.add(e.what);
  if (e.what === 'land') landed++;
}
check('they cast, strike and land fish off the pier', landed > 0, [...lines].join(','));

// A traveller's own rod, out past the end of the pier.
const sea = (deep: number): { x: number; y: number } => {
  for (let d = 20; d < 160; d += 6) for (let k = 0; k < 24; k++) {
    const [x, y] = [qx + Math.cos(k * 0.26) * d, qy + Math.sin(k * 0.26) * d];
    const w = waterAt(ctx, x, y);
    if (w?.sea && w.deep > deep && w.deep < 12) return { x, y };
  }
  throw new Error('no water');
};
const spot = sea(3);
for (const e of fishers()) s.entities.delete(e.id);
addItem(a.inventory, 'fishingRod', 1);
run(2, (i) => (i ? {} : { useItem: 'fishingRod' }));
check('a rod goes in the hand', a.weapon === 'fishingRod');
// Stand on a raft-like slab over the water, so nothing drifts.
const stand = { x: Math.floor(spot.x) + 0.5, y: Math.floor(spot.y) + 0.5 };
const hold = (yaw: number) => (): Partial<InputSnapshot> => {
  put(stand.x, stand.y, 1);
  return { yaw };
};
const yaw = Math.atan2(spot.y - qy, spot.x - qx);
const still = hold(yaw);
const float = (): Entity | undefined => (a.line?.float !== undefined ? s.entities.get(a.line.float) : undefined);
const cast = (ticks: number): void => {
  for (let k = 0; k < 40 && float(); k++) run(5, () => ({ ...still(), attack: true }));
  run(3, still);
  run(ticks, () => ({ ...still(), attack: true }));
  run(1, still);
};
const reach = (n: number): number => {
  cast(n);
  run(40, still);
  const f = float();
  return f ? Math.hypot(f.pos.x - stand.x, f.pos.y - stand.y) : 0;
};
const near = reach(3);
const far = reach(24);
check('a longer pull throws the float farther', far > near + 3, `${near.toFixed(1)} m, ${far.toFixed(1)} m`);
check('it lies on the water', float()?.cast?.wet === true);

/** Fish until one is on, then play it by a rule; how it ended. */
function hooked(play: (f: NonNullable<Entity['cast']>) => boolean): { what: string; ticks: number } {
  for (let tries = 0; tries < 12; tries++) {
    addItem(a!.inventory, 'herring', 1);
    cast(20);
    let on = false;
    for (let k = 0; k < 2400; k++) {
      const c = float()?.cast;
      const pull = !c ? false : c.fish?.on ? play(c) : c.fish ? k % 2 === 0 : false;
      const seen = run(1, () => ({ ...still(), attack: pull }));
      if (c?.fish?.on) on = true;
      const end = seen.find((e) => e.type === 'line' && e.entity === me.id && (e.what === 'land' || e.what === 'part' || e.what === 'loose'));
      if (end?.type === 'line' && on) return { what: end.what, ticks: k };
      if (!float()) break;
    }
  }
  return { what: 'none', ticks: 0 };
}
const kinds = Object.keys(CONTENT.fish);
const held = (): number => kinds.reduce((n, id) => n + countItem(a.inventory, id), 0);
let good = 0;
let rash = 0;
for (let k = 0; k < 4; k++) {
  const before = held();
  const r = hooked((c) => !c.fish?.run);
  if (r.what === 'land' && held() > before - 14) good++;
}
check('let it run, haul when it rests: most are landed', good >= 3, `${good} of 4`);
for (let k = 0; k < 4; k++) if (hooked((c) => {
  if (c.fish) [c.fish.id, c.fish.kg] = ['cod', 9];
  return true;
}).what === 'part') rash++;
const slack = hooked(() => false);
check('hauled at without a rest, a big fish breaks the line', rash >= 3, `${rash} of 4`);
check('left on a slack line it gets away', slack.what !== 'land', slack.what);

// Water and bait.
const w = (bait: string): number => takers(ctx, spot.x, spot.y, bait).reduce((n, t) => n + t.w, 0);
check('bait brings more bites than a bare hook', w('meat') > w('bare') * 1.3, `${w('meat').toFixed(2)} against ${w('bare').toFixed(2)}`);
let shoal = shoalsNear(ctx, spot.x, spot.y, 220)[0];
for (let k = 1; k < 60 && !shoal; k++) {
  s.weather.day++;
  s.tick += 700;
  shoal = shoalsNear(ctx, spot.x, spot.y, 220)[0];
}
check('shoals run off the coast', shoal !== undefined);
if (shoal) {
  const { fish, x, y } = shoal;
  const thick = takers(ctx, x, y, 'meat').reduce((n, t) => n + t.w, 0);
  const thin = takers(ctx, spot.x, spot.y, 'meat').reduce((n, t) => n + t.w, 0);
  check('a shoal bites faster than the water round it', thick > thin * 1.5, `${thick.toFixed(1)} against ${thin.toFixed(1)}`);
  const left = herdLeft(ctx, fish, x, y);
  herdTake(ctx, fish, x, y, Math.ceil(left));
  check('fished out, the shoal is gone', !shoalsNear(ctx, x, y, 5).some((o) => o.fish === fish), `${left} taken`);
}

// A swimmer in a blow.
a.weapon = null;
s.weather.wind = { x: 9, y: 0 };
s.weather.windTarget = { x: 9, y: 0 };
put(stand.x, stand.y, 0);
let lo = 9;
let hi = -9;
run(200, () => {
  me.pos.x = stand.x;
  me.pos.y = stand.y;
  if (s.tick % 200 > 0) {
    lo = Math.min(lo, me.z);
    hi = Math.max(hi, me.z);
  }
  return {};
});
check('a swimmer rides the swell', hi - lo > 0.15 && hi < 2, `${lo.toFixed(2)} to ${hi.toFixed(2)}`);
if (failures()) throw new Error(`${failures()} failed`);
