// WINTER FOR EVERYONE: in the cold folk keep in by their fires, the woodpiles by their doors go down and are filled with an axe, a hearth with no wood goes cold and can be lit again
// (by its people, or by a traveller who brings a log, and is thanked), a room without a fire is cold, fur keeps it out; on the ground and on a 3D floor.
import { check, failures, find, run, visit, world } from './siteKit';
import { spawner } from './smokeKit';
import { CONTENT, thingDef } from '../src/content';
import { woodDue, woodIn, woodOf } from '../src/sim/hearthwood';
import { feltCold, landChill } from '../src/sim/world/feltCold';
import { heatAt } from '../src/sim/world/climate';
import { YEAR } from '../src/content/year';
import { seasonWarmth } from '../src/content/yearClock';
import { airChill } from '../src/content/skyWeather';
import { type Entity, type SimContext, type SimEvent, splitWear } from '../src/types';

const { sim, me } = world(99);
const s = sim.state;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
// A village in country with a real summer and a real winter.
const chillAt = (day: number, x: number, y: number): number => airChill(heatAt(s.seed, x, y, sim.tiles.ground(x, y)) + seasonWarmth({ day, time: 0.5 }), 0);
let v = find(sim, 'village');
for (let i = 0; v && i < 60 && !(chillAt(21, v.cx, v.cy) > 0.25 && chillAt(9, v.cx, v.cy) < 0.05); i++) v = find(sim, 'village', Math.hypot(v.cx, v.cy) + 1);
if (!v) throw new Error('no village');
const place = v;
// The first day of winter.
const PEAK = Math.floor(1 + (0.75 - YEAR.start) * YEAR.days);
s.weather.day = 9;
visit(sim, me, place);
const loc = () => s.locations.find((l) => l.name === place.name);
for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
const l = loc();
if (!l) throw new Error('not found');
if (me.player) me.player.cheats = { god: true };
const folk = (): Entity[] => [...s.entities.values()].filter((e) => e.npc?.locationId === l.id && !e.dead && !e.errand && e.npc.role !== 'guard');
const out = (e: Entity): boolean => s.volume.openSky(e.pos.x, e.pos.y, e.z + 1.8);
const stacks = (): Entity[] => [...s.entities.values()].filter((e) => thingDef(CONTENT, e.def).store?.holds === 'wood');
const noon = (day: number): number => {
  s.weather.day = day;
  s.weather.time = 0.45;
  run(sim, 20 * 45);
  let n = 0;
  for (let i = 0; i < 6; i++) { run(sim, 40); n += folk().filter((e) => out(e) && !e.ai?.chore).length / 6; }
  return n / folk().length;
};

check('houses with a hearth keep a woodpile by the door', stacks().length >= 3, `${stacks().length} for ${folk().length} folk`);
const summer = noon(9);
const winter = noon(21);
check('a winter noon finds far fewer of them out of doors than a summer one, but for work', winter < summer * 0.6, `${(summer * 100).toFixed(0)}% out in summer, ${(winter * 100).toFixed(0)}% in winter; chill ${landChill(s, l.pos.x, l.pos.y, sim.tiles.ground(l.pos.x, l.pos.y), true, 0).toFixed(2)}`);

{
  const st = stacks()[0];
  if (st) {
    const at = (day: number): number => { s.weather.day = day; return woodDue(ctx, st); };
    check('a pile grows through the autumn and sinks through the winter', at(PEAK) > at(PEAK - 5) && at(PEAK + 5) < at(PEAK), `${at(PEAK - 5)}, ${at(PEAK)}, ${at(PEAK + 5)}`);
  }
}

// One household: its fire burns out, goes cold, and somebody of the house lays wood from the pile on it.
s.weather.day = 21;
s.weather.time = 0.5;
const homes = folk().filter((e) => e.npc && e.ai && thingDef(CONTENT, e.def).name && woodOf(ctx, e.npc.home).stack && woodOf(ctx, e.npc.home).hearth?.stored);
const who = homes.find((e) => e.npc?.born === undefined);
if (who?.npc && who.ai && who.actor) {
  const { stack, hearth } = woodOf(ctx, who.npc.home);
  if (stack?.stored && hearth) {
    for (const o of [...s.entities.values()]) if (o.npc && o !== who && Math.hypot((o.npc?.home.x ?? 0) - who.npc.home.x, (o.npc?.home.y ?? 0) - who.npc.home.y) < 16) s.entities.delete(o.id);
    hearth.stored = [{ id: 'log', count: 1 }];
    if (woodIn(ctx, stack) < 6) stack.stored.push({ id: 'log', count: 6 });
    const evs: SimEvent[] = [];
    s.entities.delete(who.id);
    const tph = (CONTENT.rules.day.minutes * 60 * 20) / 24;
    for (let i = 0; i < tph * 8 && hearth.def === 'hearth'; i++) { evs.push(...sim.step()); s.weather.time = 0.5; s.weather.day = 21; }
    check('a fire nobody feeds burns its last log and goes cold: no light, no smoke, no warmth', hearth.def === 'coldHearth' && evs.some((e) => e.type === 'fireOut') && !thingDef(CONTENT, hearth.def).light && !thingDef(CONTENT, hearth.def).smoke);
    const inside = { ...me, pos: { x: hearth.pos.x + 1, y: hearth.pos.y }, z: hearth.z, status: {}, worn: {} } as Entity;
    const land = landChill(s, hearth.pos.x, hearth.pos.y, sim.tiles.ground(hearth.pos.x, hearth.pos.y), false, 0);
    const unlit = feltCold(s, inside, land);
    s.entities.set(who.id, who);
    who.pos = { ...who.npc.home };
    who.actor.sheet.needs = { hunger: 0, rest: 0, company: 0, coin: 0, roam: 0, cold: 0.3 };
    const before = woodIn(ctx, stack);
    let carried = false;
    for (let i = 0; i < 20 * 180 && hearth.def === 'coldHearth'; i++) { evs.push(...sim.step()); s.weather.time = 0.5; carried ||= who.actor.weapon === 'log'; }
    check('one of the house carries wood from the pile to the hearth and lights it', carried && hearth.def === 'hearth' && woodIn(ctx, stack) < before && evs.some((e) => e.type === 'stoked'), `pile ${before} to ${woodIn(ctx, stack)}, ${who.ai.chore?.job ?? 'no chore'}`);
    run(sim, 40);
    check('a room is cold without a fire, and warm with one', unlit > 0.05 && feltCold(s, inside, land) < unlit * 0.5, `${unlit.toFixed(2)} and ${feltCold(s, inside, land).toFixed(2)}`);

    // Wood brought by a traveller.
    stack.stored = [{ id: CONTENT.rules.firewood.axe, count: 1 }];
    run(sim, 201);
    check('a pile looks as empty as it is', stack.def === 'woodstackBare');
    const was = who.ai.feels?.[me.id] ?? 0;
    me.pos = { x: stack.pos.x + 1.2, y: stack.pos.y };
    me.z = stack.z;
    if (me.actor) me.actor.inventory.push({ id: 'log', count: 9 });
    who.pos = { x: stack.pos.x + 2, y: stack.pos.y + 1 };
    who.z = stack.z;
    const said: string[] = [];
    run(sim, 1, () => ({ stow: { entity: stack.id, item: 'log', put: true } }));
    for (let i = 0; i < 3; i++) for (const e of sim.step()) if (e.type === 'say') said.push(e.text);
    run(sim, 201);
    check('wood given to a household is seen on the pile and thought well of', stack.def === 'woodstack' && (who.ai.feels?.[me.id] ?? 0) > was, `${stack.def}, feeling ${was} to ${who.ai.feels?.[me.id] ?? 0}`);

    // Short of what they mean to have: the axe out of the block, a tree down, its logs on the pile.
    s.weather.day = 18;
    stack.stored = [{ id: CONTENT.rules.firewood.axe, count: 1 }];
    hearth.stored = [{ id: 'log', count: 4 }];
    let tree: { x: number; y: number } | undefined;
    for (let r = 5; r < 14 && !tree; r++) for (let k = 0; k < 24 && !tree; k++) {
      const [x, y] = [Math.floor(stack.pos.x + Math.cos((k * Math.PI) / 12) * r), Math.floor(stack.pos.y + Math.sin((k * Math.PI) / 12) * r)];
      if (!sim.tiles.blocked(x + 0.5, y + 0.5) && s.volume.openSky(x + 0.5, y + 0.5, sim.tiles.ground(x, y) + 1)) { sim.tiles.setKind(x, y, CONTENT.tileIds['oak'] as never); tree = { x, y }; }
    }
    who.pos = { ...who.npc.home };
    let axe = false;
    // Theirs alone to fell: a neighbour after the same tree would have the two walk round each other.
    const alone = (): void => { for (const o of s.entities.values()) if (o !== who && o.ai?.chore?.job === 'chop') delete o.ai.chore; };
    for (let i = 0; i < 20 * 300 && woodIn(ctx, stack) === 0; i++) { alone(); sim.step(); s.weather.time = 0.45; if (who.actor.sheet.needs) Object.assign(who.actor.sheet.needs, { hunger: 0, rest: 0, company: 0, coin: 0, roam: 0 }); axe ||= who.actor.weapon === CONTENT.rules.firewood.axe; }
    check('short of wood, they take the axe to a tree, stack the logs and put the axe back, worn as it is', !!tree && axe && woodIn(ctx, stack) > 0 && stack.stored.some((i) => splitWear(i.id).base === CONTENT.rules.firewood.axe), `${woodIn(ctx, stack)} logs, ${who.ai.chore?.job ?? ''} ${JSON.stringify(stack.stored)}`);
  }
} else check('a household with a hearth and a pile', false, `${homes.length}`);

// On a 3D floor, under a roof there: a fire laid with a log by hand.
{
  const { spawn } = spawner(sim);
  const h = spawn('coldHearth', me.pos.x + 1.5, me.pos.y, { z: me.z + 6, prevZ: me.z + 6 });
  h.stored = [];
  me.z = me.prevZ = h.z;
  if (me.actor) me.actor.inventory = [{ id: 'log', count: 1 }];
  s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: h.id });
  run(sim, 1);
  check('a traveller lights a dead hearth with a log, up on a floor too', h.def === 'hearth' && (h.stored?.[0]?.count ?? 0) === 1);
}

if (failures()) throw new Error(`${failures()} winter check(s) failed`);
console.log('all winter checks passed');
