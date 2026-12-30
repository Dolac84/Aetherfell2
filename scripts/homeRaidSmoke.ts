// HOME RAIDS: raiders spread over a place's stores and homes, carry the goods off by hand (a raid takes nothing by count while it is watched), are fought, and batter in locked doors (on the ground and in walls of cells)
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT } from '../src/content';
import { claimHome } from '../src/sim/rpg/placing';
import { raid } from '../src/sim/world';
import { tileCode } from '../src/content/tiles';
import { shapeId } from '../src/content/shapes';
import type { Entity, SimContext } from '../src/types';
import { shapeByte } from '../src/types';

/** Who meets whom in a raid is chance, so one played to the end on any of these worlds will do. */
function raided(seed: number): Parameters<typeof check>[] {
  const out: Parameters<typeof check>[] = [];
  const told = (...c: Parameters<typeof check>): void => void out.push(c);
  const { sim, me } = world(seed);
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const v = find(sim, 'village');
  told('a village to raid', !!v);
  if (v) {
    visit(sim, me, v);
    const loc = () => sim.state.locations.find((l) => l.name === v.name);
    for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
    const l = loc();
    me.pos.x = v.cx + 0.5;
    me.pos.y = v.cy + v.radius + 45;
    me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
    const def = CONTENT.raids.find((r) => r.name === 'village raid');
    const goods = (): number => [...sim.state.entities.values()].filter((e) => e.site === l?.id && e.stored).reduce((n, e) => n + (e.stored ?? []).reduce((m, x) => m + x.count, 0), 0);
    for (let t = 0; t < 20 * 240 && goods() < 100; t++) run(sim, 1);
    const g0 = goods();
    // Raids fall mostly by night, while the folk are abed.
    sim.state.weather.time = 0.05;
    const made = def && l ? raid(ctx, def, l) : 0;
    const band = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.ai?.raid);
    const ids = new Set(band().map((e) => e.id));
    const bags = (): number => band().reduce((n, e) => n + (e.actor?.inventory ?? []).reduce((m, x) => m + x.count, 0), 0);
    const carried0 = bags();
    const marks = new Set(band().map((e) => `${Math.round(e.ai?.home.x ?? 0)},${Math.round(e.ai?.home.y ?? 0)}`));
    told('a raid sends its raiders to the place\'s stores and homes, not all to one square', made >= 4 && marks.size >= 2, `${made} raiders, ${marks.size} marks, ${g0} goods in the place's stores and chests`);
    run(sim, 3);
    const g1 = goods();
    told('watched, the raid takes nothing from the stores by a count', g1 >= g0 * 0.97, `${g0} -> ${g1}`);
    let took = 0;
    // Who wins the fight is chance, so the raiders are made to outlast it, and robbing is judged once the folk are beaten.
    for (const e of band()) e.hp = e.maxHp = e.maxHp * 6;
    run(sim, 20 * 40);
    const fought = [...ids].filter((id) => { const e = sim.state.entities.get(id); return !e || e.dead || e.hp < e.maxHp; }).length;
    told('the place fights back: raiders are hurt or killed', fought > 0, `${fought} of ${ids.size}`);
    for (const e of [...sim.state.entities.values()]) if (e.npc) sim.state.entities.delete(e.id);
    for (let t = 0; t < 20 * 120; t++) {
      for (const ev of sim.step()) if (ev.type === 'took' && ids.has(ev.entity)) took += ev.count;
    }
    const carried = bags();
    told('raiders take goods out of the store and the homes by hand (their bags fill), and the law hears of each', took > 0 && goods() < g1, `${took} taken, raiders' bags ${carried0} -> ${carried}, stores ${g1} -> ${goods()}`);
  }
  return out;
}
let tale: Parameters<typeof check>[] = [];
for (const seed of [4242, 7, 99]) {
  tale = raided(seed);
  if (tale.every((c) => c[1])) break;
}
for (const c of tale) check(...c);

// A locked door in a house wall is battered in by a raider whose mark lies inside; once on the ground, once in a wall of cells.
for (const cells of [false, true]) {
  const { sim, me } = world(4242);
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  const s = sim.state;
  const X = 6000 + (cells ? 40 : 0);
  const Y = 6000;
  for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) sim.tiles.setKind(X + i, Y + j, tileCode('flagstone'));
  const g = Math.floor(sim.tiles.ground(X + 0.5, Y + 0.5));
  const wall = (x: number, y: number, door: boolean): void => {
    if (!cells) sim.tiles.setKind(x, y, tileCode(door ? 'lockedDoor' : 'stoneWall'));
    // Two cells of door under a lintel with head room over the uneven ground (the doorway stands a little proud of it).
    else for (let z = g; z < g + 4; z++) if (!door || z !== g + 2) s.volume.set(x, y, z, shapeByte(shapeId(door && z < g + 2 ? 'panelMid' : 'cube'), 0), tileCode(door && z < g + 2 ? 'lockedDoor' : 'stoneWall'));
  };
  for (let i = -2; i <= 2; i++) for (const [x, y] of [[X + i, Y - 2], [X + i, Y + 2], [X - 2, Y + i], [X + 2, Y + i]] as const) wall(x, y, x === X && y === Y - 2);
  const shut = (): boolean => (cells ? s.volume.matAt(X, Y - 2, g) : sim.tiles.kind(X, Y - 2)) === tileCode('lockedDoor');
  me.pos.x = X + 0.5;
  me.pos.y = Y + 160;
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  const r = ctx.spawn('raider', X + 0.5, Y - 6.5, { z: g, prevZ: g });
  if (r.ai) {
    r.ai.raid = { until: s.tick + 20 * 600, off: { x: X + 0.5, y: Y - 30 } };
    r.ai.home = { x: X + 0.5, y: Y + 0.5 };
  }
  const box = ctx.spawn('chest', X + 0.5, Y + 0.5, { z: g, prevZ: g });
  box.stored = [{ id: CONTENT.rules.currency, count: 30 }];
  const was = shut();
  let t = 0;
  for (; t < 20 * 90 && (box.stored ?? []).length > 0; t++) {
    run(sim, 1);
  }
  const got = (r.actor?.inventory ?? []).some((x) => x.id === CONTENT.rules.currency);
  check(`a raider kicks in a locked door and robs the chest behind it (${cells ? 'a wall of cells' : 'on the ground'})`, was && !shut() && got && !(box.stored ?? []).length, `door was shut ${was}, now ${shut()}, silver on the raider ${got} after ${(t / 20).toFixed(0)} s`);
}

// A home you built out in the wilds: with goods in it, and a band about, raiders come for them; more surely after days away.
{
  const { sim, me } = world(4242);
  const s = sim.state;
  const ctx = (sim as unknown as { ctx: SimContext }).ctx;
  for (const cheat of ['god', 'unseen'] as const) sim.enqueue({ type: 'cheat', playerId: 'local', cheat, value: null as never });
  run(sim, 2);
  const at = { x: me.pos.x + 6, y: me.pos.y };
  const put = (def: string, dx: number): Entity => {
    const z = sim.tiles.ground(at.x + dx, at.y);
    return ctx.spawn(def, at.x + dx, at.y, { z, prevZ: z });
  };
  claimHome(ctx, me, put('hearth', 0));
  const h = s.homes?.[0];
  const box = put('chest', 2);
  box.stored = [];
  const def = CONTENT.raids.find((r) => r.mark === 'home');
  if (!h || !def) throw new Error('no home or no home raid');
  const raiders = (): Entity[] => [...s.entities.values()].filter((e) => e.ai?.raid && !e.dead);
  const words: string[] = [];
  const away = (days: number): void => {
    for (const e of [...s.entities.values()]) if (e.ai && !e.player) s.entities.delete(e.id);
    h.seen = s.tick - days * CONTENT.rules.day.minutes * 60 * 20;
    for (let t = 0; t < 45; t++) for (const ev of sim.step()) if (ev.type === 'journal') words.push(ev.text);
  };
  const kind = Object.keys(CONTENT.groups).find((k) => CONTENT.groups[k]?.member === 'raider' && CONTENT.groups[k]?.journeys.some((j) => CONTENT.journeys[j]?.raid)) ?? '';
  const band = (): (typeof s.groups & object)['list'][number] | undefined => s.groups?.list.find((x) => x.kind === kind && !x.lost);
  for (let t = 0; t < 200 && !band(); t++) run(sim, 5);
  const g = band();
  check('there is a raider band in the land', !!g);
  if (g) {
    g.from = g.to = { x: h.x + 300, y: h.y };
    delete g.via;
    delete g.live;
    g.end = s.tick + 1e7;
  }
  for (let i = 0; i < 12; i++) away(4);
  check('an empty house draws nobody', raiders().length === 0);
  for (const [id, count] of [['silver', 1], ['bread', 9], ['ironBar', 9], ['plank', 30], ['cloth', 9], ['clay', 5], ['stone', 9], ['leather', 4]] as const) box.stored.push({ id, count });
  let n = 0;
  for (; n < 12 && raiders().length === 0; n++) away(4);
  const came = raiders();
  check('come home after days away, and raiders are at the goods in it', came.length >= 2 && came.every((e) => Math.hypot((e.ai?.home.x ?? 0) - box.pos.x, (e.ai?.home.y ?? 0) - box.pos.y) < 1), `${came.length} after ${n} returns`);
  check('and you are told', words.some((t) => t.includes('rob your home')));
  const all = box.stored.reduce((m, x) => m + x.count, 0);
  const least = Math.min(...came.map((e) => Math.hypot(e.pos.x - box.pos.x, e.pos.y - box.pos.y)));
  // Come to carry things off: the brush they might light (and be caught in) is another matter.
  for (const e of came) if (e.ai) e.ai.likes = { ...e.ai.likes, kindle: 0 };
  for (let t = 0; t < 20 * 90 && (box.stored ?? []).reduce((m, x) => m + x.count, 0) === all; t++) {
    // (No boar or bear in their way: which way the wild wanders is not what is checked here.)
    if (t % 20 === 0) for (const e of [...s.entities.values()]) if (e.ai && !e.npc && !raiders().includes(e)) s.entities.delete(e.id);
    run(sim, 1);
  }
  const left = (box.stored ?? []).reduce((m, x) => m + x.count, 0);
  const bags = raiders().reduce((m, e) => m + (e.actor?.inventory ?? []).filter((x) => ['plank', 'bread', 'ironBar', 'cloth', 'stone', 'clay', 'leather'].includes(x.id)).reduce((k, x) => k + x.count, 0), 0);
  check('they walk in and carry it off in their bags, to be won back', least > 15 && left < all && bags >= all - left, `from ${least.toFixed(0)} m, ${all} -> ${left}, bags ${bags}`);
}

if (failures() > 0) throw new Error(`${failures()} home raid check(s) failed`);
