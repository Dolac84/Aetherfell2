// SHIP CREWS: a company keeps its posts aboard (helm, chart table, stove, hands about the ship), finds its way between decks, sleeps after dark, flies its course while someone keeps the helm, and boards by the rope ladder; poses at its fittings; party members ride along on the player's airship
import { check, failures, openSpot, run as step, world } from './matterKit';
import { buildCraft } from '../src/sim/craft/craftBuild';
import { crewShip } from '../src/sim/craft/crewBuild';
import { atPost } from '../src/sim/ai/crewing';
import { toWorld } from '../src/sim/ai/deckWay';
import { bodyCues, postureFor } from '../src/render/entities/bodyCues';
import { assemble } from '../src/render/entities/assembler';
import { CONTENT, learnRecipe, thingDef, ticksPerHour } from '../src/content';
import { feltCold } from '../src/sim/world/feltCold';
import { isFood } from '../src/sim/stores';
import { addItem, ungraded, type Entity, type SimContext } from '../src/types';

const { sim, me } = world();
const s = sim.state;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const run = (sec: number): void => void step(sim, Math.round(sec / ctx.dt));
Object.assign(me.pos, openSpot(sim, me.pos.x, me.pos.y));
me.z = sim.tiles.ground(me.pos.x, me.pos.y);
s.weather.time = 0.5;
/** No wildlife about (a wolf picking a fight with a crew member is a different test). */
const calm = (): void => {
  for (const e of [...s.entities.values()]) if (e.ai && !e.crew && Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 200) s.entities.delete(e.id);
};
calm();
const cd = thingDef(CONTENT, 'skyCog').craft;
if (!cd) throw new Error('no cog');
const x = me.pos.x + 30;
const y = me.pos.y;
const ship = buildCraft(ctx, 'skyCog', x, y, sim.tiles.ground(x, y) + cd.clearance, 0);
if (!ship?.craft) throw new Error('no ship');
const fits = [...s.entities.values()].filter((e) => e.ride?.craft === ship.id);
const of = (thing: string): Entity => {
  const f = fits.find((e) => e.def === thing);
  if (!f) throw new Error(`no ${thing}`);
  return f;
};
const tank = of('fuelTank');
if (tank.control) tank.control.v = 900;
const crew = crewShip(ctx, ship, 'traders');
check('a trader\'s company of six comes aboard, a hand to each post', crew.length === 6 && crew.every((e) => e.aboard === ship.id && e.def === 'skyhand'));
const local = (e: Entity): [number, number, number] => {
  const c = Math.cos(ship.angle);
  const n = Math.sin(ship.angle);
  const dx = e.pos.x - ship.pos.x;
  const dy = e.pos.y - ship.pos.y;
  return [cd.pivot[0] + dx * c + dy * n, cd.pivot[1] - dx * n + dy * c, e.z - ship.z];
};
/** How far a crew member stands from the fitting they keep (craft metres; Infinity if off its deck). At it: within NEAR. */
const off = (e: Entity): number => {
  const f = e.crew?.fit !== undefined ? s.entities.get(e.crew.fit) : undefined;
  const r = f?.ride;
  if (!r) return Infinity;
  const [lx, ly, lz] = local(e);
  return Math.abs(lz - r.z) > 0.6 ? Infinity : Math.hypot(lx - r.x, ly - r.y);
};
const NEAR = 1.4;
const by = (post: string): Entity[] => crew.filter((e) => e.crew?.post === post);
const fitOf = (e: Entity): string => (e.crew?.fit !== undefined ? s.entities.get(e.crew.fit)?.def ?? '-' : '-');
const where = (): string => crew.map((e) => `${e.crew?.post}:${fitOf(e)}:${off(e).toFixed(1)}`).join(' ');

run(25);
const [helm] = by('helm');
check('the helmsman takes the wheel', of('shipWheel').control?.by === helm?.id && off(helm) < NEAR, where());
check('the navigator keeps the chart table and the cook the galley stove (in the cabin, through its door)', fitOf(by('navigator')[0]) === 'chartTable' && off(by('navigator')[0]) < NEAR && fitOf(by('cook')[0]) === 'galleyStove' && off(by('cook')[0]) < NEAR, where());
// Hands change posts now and then, so each is given a while to be seen at one.
const seen = new Set<number>();
let fell = false;
for (let i = 0; i < 15; i++) {
  for (const e of crew) {
    if (off(e) < NEAR) seen.add(e.id);
    fell ||= e.aboard !== ship.id;
  }
  if (seen.size === crew.length) break;
  run(1);
}
check('everyone finds their way to their post, none falls down the hatch', seen.size === crew.length && !fell, where());
// At their fittings they stand as the work wants: hands on the wheel, bent over the chart, stirring the pot.
const asm = assemble(thingDef(CONTENT, 'skyhand').sprite as string, CONTENT.art[thingDef(CONTENT, 'skyhand').sprite as string]!, 0);
const pose = (e: Entity | undefined): string => (e ? postureFor(asm, bodyCues(e, { tiles: sim.tiles, wind: s.weather.wind, things: s.entities }, 0), false) ?? '-' : '-');
const stances = new Set([...Object.values(CONTENT.things).map((d) => d.stance), ...Object.values(CONTENT.crewPosts).map((d) => d.stance)].filter((k) => k));
const rows = new Set(Object.values(CONTENT.postures).map((p) => p.stance));
check('crew at the wheel, the chart table and the stove stand as the work wants, and every stance has its pose', pose(helm) === 'helm' && pose(by('navigator')[0]) === 'study' && pose(by('cook')[0]) === 'stir' && [...stances].every((k) => rows.has(k)), `${pose(helm)} ${pose(by('navigator')[0])} ${pose(by('cook')[0])}`);
const before = by('hand').map((e) => e.crew?.fit);
run(45);
check('the hands go about the ship from one task to another', by('hand').some((e, i) => e.crew?.fit !== before[i]) && by('hand').every((e) => off(e) < NEAR || e.crew?.via), where());

s.weather.time = 0.9;
run(30);
const sleepers = crew.filter((e) => fitOf(e) === 'hammock' && e.ai?.asleep?.bed === e.crew?.fit);
const hammocks = fits.filter((f) => f.def === 'hammock').length;
check('after dark those off watch sleep in the hammocks, one to each; the rest keep the night watch at their posts', sleepers.length === Math.min(hammocks, 5) && new Set(sleepers.map((e) => e.crew?.fit)).size === sleepers.length && crew.every((e) => !!e.ai?.asleep || off(e) < NEAR) && of('shipWheel').control?.by === helm?.id, where());
s.weather.time = 0.5;
run(15);

const x0 = ship.pos.x;
ship.craft.course = { x: x0 + 400, y: ship.pos.y + 60, land: false };
run(12);
const went = Math.hypot(ship.pos.x - x0, ship.pos.y - y);
check('bound somewhere, the helmsman flies it there with the wheel and the levers', went > 20 && (of('throttleLever').control?.v ?? 0) > 0.2, `${went.toFixed(0)} m, throttle ${(of('throttleLever').control?.v ?? 0).toFixed(2)}`);
check('the company stays aboard in flight', crew.every((e) => e.aboard === ship.id), where());
const turned = ship.angle;
if (helm) s.entities.delete(helm.id);
ship.craft.course = { x: ship.pos.x - 400, y: ship.pos.y, land: false };
run(5);
check('with nobody at the helm nobody steers it round', Math.abs(ship.angle - turned) < 0.2, `${(ship.angle - turned).toFixed(2)} rad`);

// A skiff moored on the open flat (no wall or roof under it to hold it up): a hand ashore walks to its rope ladder and climbs aboard.
const sd = thingDef(CONTENT, 'skySkiff').craft;
const flat = (cx: number, cy: number): boolean => {
  for (let dx = -16; dx <= 16; dx += 2) for (let dy = -12; dy <= 12; dy += 2) if (s.volume.worldTop(cx + dx, cy + dy) > sim.tiles.ground(cx, cy) || Math.abs(sim.tiles.ground(cx + dx, cy + dy) - sim.tiles.ground(cx, cy)) > 0.6) return false;
  return true;
};
let kx = me.pos.x;
let ky = me.pos.y;
for (let r = 0; r < 200 && !flat(kx, ky); r += 8) [kx, ky] = [me.pos.x + r * Math.cos(r), me.pos.y + r * Math.sin(r)];
// Stand by it, so it is awake.
Object.assign(me.pos, { x: kx, y: ky - 20 });
me.z = me.prevZ = sim.tiles.ground(kx, ky - 20);
const skiff = buildCraft(ctx, 'skySkiff', kx, ky, sim.tiles.ground(kx, ky) + (sd?.clearance ?? 1), 0);
if (!skiff) throw new Error('no skiff');
const late = ctx.spawn('adventurer', kx + 6, ky - 9);
late.crew = { craft: skiff.id, post: 'hand' };
const lateFit = (): Entity | undefined => [...s.entities.values()].find((o) => o.id === late.crew?.fit);
const atWork = (): boolean => {
  const f = lateFit();
  return late.aboard === skiff.id && f?.ride?.craft === skiff.id && Math.abs(late.z - skiff.z - f.ride.z) < 0.6;
};
// Up the ladder, then on between its posts aboard: caught at one of them within the minute.
for (let t = 0; t < 60 && !atWork(); t++) {
  calm();
  run(1);
}
const sk = lateFit();
check('a hand ashore walks to the rope ladder, climbs it and goes to work aboard', late.aboard === skiff.id && sk?.ride?.craft === skiff.id && Math.abs(late.z - skiff.z - sk.ride.z) < 0.6, `${late.aboard} ${(late.z - skiff.z).toFixed(2)} m, ${sk?.def}`);
// Halfway up the ladder as the skiff sets off and swings round: the climber holds on, carried with it, and comes aboard.
const late2 = ctx.spawn('adventurer', kx + 6, ky - 9);
late2.crew = { craft: skiff.id, post: 'hand' };
for (let t = 0; t < 200 && !late2.crew?.climb; t++) {
  calm();
  run(0.05);
}
const levers = [...s.entities.values()].filter((o) => o.ride?.craft === skiff.id && o.control && o.control.by === null && [sd?.thrust.channel, sd?.turn.channel].includes(thingDef(CONTENT, o.def).station?.channel));
for (const o of levers) if (o.control) o.control.v = 1;
const ladder2 = [...s.entities.values()].find((o) => o.tether?.craft === skiff.id && thingDef(CONTENT, o.def).links);
let drift = 0;
const sx = skiff.pos.x;
const sy = skiff.pos.y;
for (let t = 0; t < 60 && late2.aboard !== skiff.id; t++) {
  run(0.05);
  if (ladder2?.tether?.top && late2.crew?.climb && late2.z < ladder2.tether.top.z - 0.3) drift = Math.max(drift, Math.hypot(late2.pos.x - ladder2.pos.x, late2.pos.y - ladder2.pos.y));
}
for (const o of levers) if (o.control) o.control.v = 0;
run(2);
check('a climber halfway up the ladder as the ship sets off and turns holds on, carried with it, and comes aboard', late2.aboard === skiff.id && drift < 0.8 && Math.hypot(skiff.pos.x - sx, skiff.pos.y - sy) > 2, `aboard ${late2.aboard === skiff.id}, ${drift.toFixed(2)} m off the ladder, ship moved ${Math.hypot(skiff.pos.x - sx, skiff.pos.y - sy).toFixed(1)} m`);
// (Wolves by night may have had the traveller by now: up again, and safe from them.)
if (me.player) Object.assign(me.player, { downed: 0, cheats: { god: true } });
me.hp = me.maxHp;
me.status = {};
// The party's own airship moored: a party member follows their leader up its ladder, keeps near them aboard, and comes down after them.
for (const o of [...s.entities.values()]) {
  if (o.craft) s.volume.dropFrame(o.id);
  if (o.craft || o.ride || o.crew || o.tether) s.entities.delete(o.id);
}
const ad = thingDef(CONTENT, 'airship').craft;
const own = ad && buildCraft(ctx, 'airship', kx, ky, sim.tiles.ground(kx, ky) + ad.clearance, 0);
if (!own || !ad?.walk) throw new Error('no airship');
const deck = ad.walk.points.reduce((b, p) => (p[2] < b[2] ? p : b));
const on = toWorld(own, ad, deck[0], deck[1]);
Object.assign(me.pos, on);
Object.assign(me.prev, on);
me.z = me.prevZ = own.z + deck[2] + 0.05;
const mate = ctx.spawn('villager', kx + 7, ky - 10);
mate.faction = me.faction;
const keep = (): void => {
  for (const e of [...s.entities.values()]) if (e.ai && !e.crew && e !== mate && Math.hypot(e.pos.x - me.pos.x, e.pos.y - me.pos.y) < 200) s.entities.delete(e.id);
};
for (let t = 0; t < 40; t++) {
  keep();
  run(1);
}
const near = Math.hypot(mate.pos.x - me.pos.x, mate.pos.y - me.pos.y);
const steering = [...s.entities.values()].some((o) => o.control?.by === mate.id);
check('a party member climbs the ladder after you onto your airship, keeps near you aboard and takes no station', me.aboard === own.id && mate.aboard === own.id && mate.crew?.post === 'passenger' && near < 3.5 && !steering, `you ${me.aboard} them ${mate.aboard} ${mate.crew?.post} ${near.toFixed(1)} m`);
Object.assign(me.pos, { x: kx, y: ky - 22 });
Object.assign(me.prev, me.pos);
me.z = me.prevZ = sim.tiles.ground(kx, ky - 22);
for (let t = 0; t < 40; t++) {
  keep();
  run(1);
}
check('when you go ashore they climb down after you and follow on foot', mate.aboard !== own.id && !mate.crew && Math.abs(mate.z - sim.tiles.ground(mate.pos.x, mate.pos.y)) < 0.5 && Math.hypot(mate.pos.x - me.pos.x, mate.pos.y - me.pos.y) < 12, `${mate.aboard} ${mate.crew?.post} ${(mate.z - sim.tiles.ground(mate.pos.x, mate.pos.y)).toFixed(1)} m up, ${Math.hypot(mate.pos.x - me.pos.x, mate.pos.y - me.pos.y).toFixed(1)} m off`);
// Every company on its own kind of ship finds its posts, and every ship's walkways run over deck.
for (const [name, group] of Object.entries(CONTENT.groups)) {
  const def = group.ship;
  if (!def) continue;
  for (const o of [...s.entities.values()]) {
    if (o.craft) s.volume.dropFrame(o.id);
    if (o.craft || o.ride || o.crew) s.entities.delete(o.id);
  }
  const kd = thingDef(CONTENT, def.thing).craft;
  const it = kd && buildCraft(ctx, def.thing, kx, ky, sim.tiles.ground(kx, ky) + 30, 0);
  if (!it || !kd?.walk) throw new Error(`no ${def.thing}`);
  for (const f of s.entities.values()) if (f.ride?.craft === it.id && f.def === 'fuelTank' && f.control) f.control.v = 900;
  run(0.5);
  const at = (p: readonly number[]): { x: number; y: number } => {
    const c = Math.cos(it.angle);
    const n = Math.sin(it.angle);
    return { x: it.pos.x + (p[0] - kd.pivot[0]) * c - (p[1] - kd.pivot[1]) * n, y: it.pos.y + (p[0] - kd.pivot[0]) * n + (p[1] - kd.pivot[1]) * c };
  };
  const bad = kd.walk.links.filter(([a, b]) => {
    const [pa, pb] = [kd.walk?.points[a] ?? [0, 0, 0], kd.walk?.points[b] ?? [0, 0, 0]];
    return [0, 0.25, 0.5, 0.75, 1].some((k) => {
      const q = at([pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k]);
      const z = pa[2] + (pb[2] - pa[2]) * k;
      return Math.abs(s.volume.floorOn(it.id, q.x, q.y, it.z + z + 0.6) - it.z - z) > 0.6 || s.volume.solidBetween(q.x, q.y, it.z + z + 0.7, it.z + z + 1.6);
    });
  });
  const company = crewShip(ctx, it, name);
  // Only the ship's own work is measured: birds wheeling by would draw a hand off its post to fight them.
  const wild = (): void => {
    for (const o of [...s.entities.values()]) if (o.actor && !o.npc && !o.player && !company.includes(o) && Math.hypot(o.pos.x - it.pos.x, o.pos.y - it.pos.y) < 120) s.entities.delete(o.id);
  };
  for (let t = 0; t < 40; t++) {
    wild();
    run(0.5);
  }
  // Hands and the engine keeper move from task to task: each is to be found at a post at some point over the next 12 s.
  const seen = new Set<Entity>();
  for (let t = 0; t < 24; t++) {
    wild();
    run(0.5);
    for (const e of company) if (atPost(ctx, e)) seen.add(e);
  }
  const lost = company.filter((e) => !seen.has(e));
  check(`the ${name} on their ${def.thing} each find a post, along walkways that run over deck`, bad.length === 0 && lost.length === 0 && company.length === def.posts.length, `links off deck ${JSON.stringify(bad)}, lost ${lost.map((e) => e.crew?.post).join(',')}`);
}
// A traveller lies down in a hammock under way: carried along asleep, up again by the hammock, rested; whoever rides with them lies down too; and the stove cooks.
{
  s.weather.time = 0.4;
  const at = openSpot(sim, me.pos.x + 200, me.pos.y);
  Object.assign(me.pos, at);
  me.z = me.prevZ = sim.tiles.ground(at.x, at.y);
  run(3);
  calm();
  const ship = buildCraft(ctx, 'skyCog', at.x + 20, at.y, sim.tiles.ground(at.x + 20, at.y) + 25, 0);
  if (!ship?.craft) throw new Error('no second cog');
  const fits = [...s.entities.values()].filter((e) => e.ride?.craft === ship.id);
  const of = (thing: string): Entity => fits.find((e) => e.def === thing) as Entity;
  const fuel = of('fuelTank').control;
  if (fuel) fuel.v = 900;
  const crew = crewShip(ctx, ship, 'traders');
  const HOUR = Math.round(ticksPerHour(CONTENT));
  const free = fits.find((f) => f.def === 'hammock' && !crew.some((e) => e.crew?.fit === f.id && e.ai?.asleep)) as Entity;
  const beside = (f: Entity, d: number): { x: number; y: number } => ({ x: f.pos.x + Math.cos(ship.angle + Math.PI / 2) * d, y: f.pos.y + Math.sin(ship.angle + Math.PI / 2) * d });
  const aboard = (e: Entity, f: Entity): void => {
    Object.assign(e.pos, beside(f, 0.9));
    e.z = e.prevZ = f.z + 0.05;
    e.aboard = ship.id;
    e.vel.x = e.vel.y = e.vz = 0;
  };
  const from = { x: ship.pos.x, y: ship.pos.y };
  ship.craft.course = { x: ship.pos.x + 9000, y: ship.pos.y, land: false };
  aboard(me, free);
  const mate = ctx.spawn('adventurer', me.pos.x, me.pos.y, { z: me.z, prevZ: me.z });
  mate.faction = me.faction;
  aboard(mate, free);
  mate.crew = { craft: ship.id, post: Object.keys(CONTENT.crewPosts).find((k) => CONTENT.crewPosts[k]?.follows) ?? '' };
  step(sim, 20);
  const sheet = me.actor!.sheet;
  sheet.needs = { ...(sheet.needs ?? {}), rest: 0.6 };
  s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: free.id });
  step(sim, 3);
  const lies = me.player?.rest?.bed === free.id;
  let joined = false;
  for (let i = 0; i < HOUR; i++) {
    step(sim, 1);
    joined ||= !!mate.ai?.asleep;
  }
  const flown = Math.hypot(ship.pos.x - from.x, ship.pos.y - from.y);
  const gap = Math.hypot(me.pos.x - free.pos.x, me.pos.y - free.pos.y);
  check('asleep in a hammock under way you are carried along in it and rested by it', lies && !!me.player?.rest && me.aboard === ship.id && gap < 0.6 && flown > 100 && (sheet.needs?.rest ?? 1) < 0.5, `${lies} ${me.aboard} gap ${gap.toFixed(2)} flown ${flown.toFixed(0)} rest ${(sheet.needs?.rest ?? 1).toFixed(2)} hour ${HOUR}`);
  check('and whoever rides with you lies down too', joined && mate.aboard === ship.id, `${joined} ${mate.aboard}`);
  step(sim, 1, () => ({ rest: true }));
  step(sim, 20);
  check('up again you stand on her deck by it', !me.player?.rest && me.aboard === ship.id && Math.hypot(me.pos.x - free.pos.x, me.pos.y - free.pos.y) < 2.5 && Math.abs(me.z - free.z) < 1.5, `${me.aboard} z ${(me.z - free.z).toFixed(2)}`);
  const stove = of('galleyStove');
  const [rid, r] = Object.entries(CONTENT.recipes).find(([, q]) => q.heat && !q.at && !q.tool && q.makes.item && isFood(CONTENT, q.makes.item)) ?? [];
  for (const t of r?.takes ?? []) addItem(me.actor!.inventory, t.item ?? Object.keys(CONTENT.items).find((id) => CONTENT.items[id]?.tags?.includes(t.tag ?? '')) ?? '', t.count);
  if (rid) learnRecipe(CONTENT, (sheet.known ??= []), rid);
  aboard(me, stove);
  step(sim, 1, () => ({ craft: rid ?? null }));
  for (let i = 0; i < 20 * 30 && !me.actor!.inventory.some((q) => ungraded(q.id) === r?.makes.item); i++) step(sim, 1);
  const warm = feltCold(s, me, 60);
  const stood = { ...me.pos };
  me.pos.x += 30;
  const cold = feltCold(s, me, 60);
  Object.assign(me.pos, stood);
  check('and warms whoever stands by it', warm < cold, `${cold.toFixed(0)} -> ${warm.toFixed(0)}`);
  check('the galley stove cooks as any fire does, and never lights the deck', me.actor!.inventory.some((q) => ungraded(q.id) === r?.makes.item) && !fits.some((f) => (f.status.burning ?? 0) > 0), `${rid} ${JSON.stringify(me.actor!.inventory.slice(-2))}`);
}
if (failures() > 0) throw new Error('crew checks failed');
