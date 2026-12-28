// MOUNTED BANDS: some raiders and patrols ride; they saddle up to go far, get down to fight, and a fallen rider's horse can be won over
import { CUBE, STONE, check, failures, run, world } from './matterKit';
import { spawner } from './smokeKit';
import { CONTENT } from '../src/content';
import { lookAtGroups } from '../src/sim/groupSystem';
import { legTicks } from '../src/sim/groupClock';
import { GROUP_WAYS } from '../src/sim/simLoop';
import { giveSteeds, mounted } from '../src/sim/steeds';
import type { Entity, SimContext } from '../src/types';
import { Tile } from '../src/types';

const mounts = CONTENT.groups.raiders?.mounts;
if (!mounts) throw new Error('raiders have no mounts');
const party = CONTENT.rules.factions.player;

for (const raised of [false, true]) {
  const where = raised ? ' (3D floor)' : '';
  const { sim, me } = world();
  const s = sim.state;
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const { spawn } = spawner(sim);
  me.hp = me.maxHp = 1e5;
  const x0 = Math.floor(me.pos.x);
  const y0 = Math.floor(me.pos.y);
  for (let j = -30; j <= 30; j++) for (let i = -30; i <= 110; i++) sim.tiles.setKind(x0 + i, y0 + j, Tile.Flagstone as 0);
  for (const o of [...s.entities.values()]) if (!o.player) s.entities.delete(o.id);
  let floor = sim.tiles.ground(me.pos.x, me.pos.y);
  if (raised) {
    const z0 = Math.ceil(floor) + 2;
    for (let j = -20; j <= 20; j++) for (let i = -20; i <= 100; i++) s.volume.set(x0 + i, y0 + j, z0, CUBE, STONE);
    floor = z0 + 1;
  }
  for (const g of s.groups?.list ?? []) g.home = g.from = g.to = { x: x0 + 9000, y: y0 };
  me.z = me.prevZ = floor;
  me.pos = { x: x0 + 0.5, y: y0 - 14.5 };
  sim.enqueue({ type: 'cheat', playerId: 'local', cheat: 'unseen', value: null as never });
  const mine = new Set<number>([me.id]);
  const step = (n: number, watch: () => void = () => {}): void => {
    for (let t = 0; t < n; t++) {
      if (t % 10 === 0) for (const o of [...s.entities.values()]) if (o.ai && !mine.has(o.id)) s.entities.delete(o.id);
      run(sim, 1);
      watch();
    }
  };
  const at = { z: floor, prevZ: floor };
  const men = [0, 1].map((k) => spawn('raider', x0 + 0.5, y0 + 0.5 + k * 5, at));
  const horses = giveSteeds(ctx, men, mounts, false).flatMap((id) => s.entities.get(id) ?? []);
  for (const o of [...men, ...horses]) {
    mine.add(o.id);
    o.z = o.prevZ = floor;
    o.hp = o.maxHp = 400;
  }
  for (const m of men) if (m.ai) m.ai.trek = { x: x0 + 80.5, y: m.pos.y };
  let rode = 0;
  let fast = 0;
  const x1 = men.map((m) => m.pos.x);
  step(20 * 14, () => {
    rode = Math.max(rode, men.filter((m) => m.seat !== undefined && m.seat === m.ai?.mount).length);
    fast = Math.max(fast, ...men.map((m) => (m.pos.x - m.prev.x) / ctx.dt));
  });
  const went = Math.min(...men.map((m, k) => m.pos.x - (x1[k] ?? 0)));
  check(`with far to go they get up on their own horses and ride${where}`, rode === 2 && went > 45 && fast > 4, `${rode} up, ${went.toFixed(0)} m, ${fast.toFixed(1)} m/s`);
  step(20 * 20);
  check(`there, they get down, and the horses keep by them${where}`, men.every((m) => m.seat === undefined && m.pos.x > x0 + 70) && horses.every((h) => men.some((m) => m.id === h.ai?.keeper && Math.hypot(m.pos.x - h.pos.x, m.pos.y - h.pos.y) < 18)), men.map((m) => `${m.seat} ${(m.pos.x - x0).toFixed(0)}`).join(' | '));

  // A foe far off: they ride at it, and jump down to strike.
  const [a, b] = men;
  const [h] = horses;
  if (!a?.ai || !b?.ai || !h?.ai) throw new Error('no band');
  for (const m of men) delete m.ai?.trek;
  s.entities.delete(b.id);
  const foe = spawn('guard', a.pos.x - 45, a.pos.y, at);
  foe.hp = foe.maxHp = 5000;
  mine.add(foe.id);
  a.ai.raid = { until: s.tick + 1e6, off: { ...a.pos }, prey: foe.id };
  let up = false;
  let struck = false;
  for (let t = 0; t < 20 * 40 && !struck; t++) {
    foe.vel = { x: 0, y: 0 };
    step(1);
    up ||= a.seat === h.id;
    struck = foe.hp < 5000 && a.seat === undefined;
  }
  check(`to a foe far off they ride, and fight it on foot${where}`, up && struck, `rode ${up}, struck ${struck}`);

  // The rider dead, the horse is nobody's: soon won over by whoever gets on.
  s.entities.delete(foe.id);
  s.queues.effects.push({ target: { kind: 'entity', id: a.id }, effects: [{ type: 'damage', amount: 1e5, kind: 'blunt' }], source: null, from: null });
  step(40);
  check(`its rider dead, a horse is nobody's${where}`, h.ai.keeper === undefined && !h.dead && h.faction !== a.faction, `keeper ${h.ai.keeper}, side ${h.faction}`);
  if (me.actor) me.actor.sheet.skills.athletics.level = 12;
  let t = 0;
  for (; t < 20 * 40 && h.faction !== party; t++) {
    // Thrown off, they land before they try again.
    if (me.seat === undefined && !me.kb) {
      me.pos = { x: h.pos.x + 1.2, y: h.pos.y };
      me.z = h.z;
      if (me.actor) me.actor.wantRide = h.id;
    }
    step(1);
  }
  check(`and soon yours, if you can sit it${where}`, h.faction === party && t < 20 * 25, `${(t / 20).toFixed(0)} s`);
}

// A band of the land: on horseback it comes twice as fast, is met in the saddle, and keeps what horses it has left.
{
  const { sim, me } = world();
  const s = sim.state;
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  me.hp = me.maxHp = 1e5;
  sim.enqueue({ type: 'cheat', playerId: 'local', cheat: 'unseen', value: null as never });
  lookAtGroups(ctx, GROUP_WAYS);
  const all = s.groups?.list ?? [];
  const g = all.find((x) => x.kind === 'raiders');
  if (!g) throw new Error('no raiders');
  for (const o of all) o.home = o.from = o.to = { x: me.pos.x + 9000, y: me.pos.y };
  delete g.lost;
  delete g.live;
  g.size = 3;
  const line = [{ x: 0, y: 0 }, { x: 1000, y: 0 }] as const;
  g.horses = 0;
  const foot = legTicks(ctx, g, ...line);
  g.horses = 3;
  check('a mounted band travels far faster than one on foot', mounted(CONTENT, g) && legTicks(ctx, g, ...line) < foot * 0.65, `${foot} -> ${legTicks(ctx, g, ...line)} ticks`);
  const some = Array.from({ length: 200 }, (_, id) => mounted(CONTENT, { ...g, id, horses: undefined } as unknown as typeof g)).filter(Boolean).length;
  check('some bands ride and most walk', some > 40 && some < 110, `${some} of 200`);
  const from = { x: me.pos.x + 30, y: me.pos.y };
  Object.assign(g, { stage: 'out', journey: 'home', from, to: { x: from.x + 400, y: from.y }, start: s.tick, end: s.tick + 1e5 });
  delete g.via;
  const look = (): void => void run(sim, CONTENT.rules.groups.every + 1);
  look();
  look();
  const people = (g.live ?? []).flatMap((id): Entity[] => (s.entities.get(id)?.ai?.band === g.id ? [s.entities.get(id) as Entity] : []));
  check('met on the road, they are in the saddle', people.length === 3 && people.every((e) => e.seat !== undefined), `${people.filter((e) => e.seat !== undefined).length} of ${people.length} riding`);
  const lost = s.entities.get(people[0]?.seat ?? -1);
  if (lost) lost.dead = true;
  look();
  const ids = [...(g.live ?? [])];
  me.pos.x += 3000;
  look();
  look();
  check('a horse lost is lost to them: from there they go on foot', !g.live && g.horses === 2 && !mounted(CONTENT, g) && ids.every((id) => !s.entities.has(id) || !!s.entities.get(id)?.dead), `${g.horses} horses for ${g.size}`);
}

console.log(failures() === 0 ? 'ALL PASS' : `${failures()} FAILED`);
if (failures() > 0) throw new Error('steedSmoke failed');
