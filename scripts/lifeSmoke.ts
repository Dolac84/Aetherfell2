// Needs and life away: people eat, pay and earn where their needs ease, set out on errands, keep to them while away and come back (ground and 3D cells)
import { CONTENT } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { lookAtGroups } from '../src/sim/groupSystem';
import { GROUP_WAYS } from '../src/sim/simLoop';
import type { Entity, Location, NpcData, SimContext } from '../src/types';
import { countItem } from '../src/types';
import { OUT } from '../src/sim/world/placeSleep';
import { emptyRealm } from '../src/sim/world/realms';
import { pickErrand } from '../src/content/needs';
import { keepFolk } from '../src/sim/persistence/keepFolk';
import { CUBE, STONE, check, failures, flatten, run, world } from './matterKit';
import { spawner } from './smokeKit';

const needsOf = (e: Entity): Record<string, number> => e.actor?.sheet.needs ?? {};
const TPH = (CONTENT.rules.day.minutes * 60 * 20) / 24;

for (const raised of [false, true]) {
  const where = raised ? ' on a 3D floor' : '';
  const { sim, me } = world();
  const s = sim.state;
  const { spawn } = spawner(sim);
  const X = Math.floor(me.pos.x);
  const Y = Math.floor(me.pos.y);
  flatten(sim, X, Y, 24, tileCode('grass'));
  const z0 = Math.floor(me.z) + 2;
  if (raised) {
    for (let j = -20; j <= 20; j++) for (let i = -20; i <= 20; i++) s.volume.set(X + i, Y + j, z0, CUBE, STONE);
    me.z = me.prevZ = z0 + 1;
  }
  // Travelling groups kept far off, so none walks through the scene.
  lookAtGroups((sim as unknown as { ctx: SimContext }).ctx, GROUP_WAYS);
  for (const g of s.groups?.list ?? []) g.home = g.from = g.to = { x: X + 9000, y: Y };
  const at = { z: me.z, prevZ: me.z };
  me.hp = me.maxHp = 99999;
  const loc: Location = { id: s.locations.length, kind: 'village', name: 'Testby', pos: { x: X, y: Y }, radius: 20, discovered: true, populated: true };
  s.locations.push(loc);
  const person = (x: number, y: number, npc: Partial<NpcData> = {}): Entity => {
    const e = spawn('villager', x, y, { ...at, site: loc.id, npc: { name: 'Tess', role: 'farmer', home: { x, y }, haunts: { home: { x, y } }, locationId: loc.id, questId: null, stock: [], seat: 0, ...npc } });
    // The kind's own likes, not a rolled stray: the checks are of needs, not of one person's leanings.
    if (e.ai) e.ai.likes = { ...CONTENT.things['villager']?.mind?.likes, wander: 0 };
    if (e.actor) e.actor.inventory = [];
    return e;
  };

  // Hungry with bread in the bag: they eat it.
  {
    const v = person(X + 4, Y);
    run(sim, 2);
    v.actor?.inventory.push({ id: 'bread', count: 1 });
    needsOf(v).hunger = 0.9;
    // Eating takes a few seconds (rules.items.channel).
    run(sim, 100);
    check(`a hungry person eats the bread in their bag${where}`, countItem(v.actor?.inventory ?? [], 'bread') === 0 && (needsOf(v).hunger ?? 1) < 0.6, `hunger ${needsOf(v).hunger?.toFixed(2)}`);
    s.entities.delete(v.id);
  }

  // Hungry with coin and no food: off to the tavern, paying as they eat; working earns coin.
  {
    const tavern = { x: X + 10, y: Y + 3 };
    const v = person(X - 6, Y, { haunts: { home: { x: X - 6, y: Y }, tavern } });
    run(sim, 2);
    v.actor?.inventory.push({ id: 'coin', count: 20 });
    Object.assign(needsOf(v), { hunger: 0.95, rest: 0, company: 0, coin: 0, roam: 0 });
    run(sim, 400);
    check(`a hungry person with coin goes to the tavern and pays to eat${where}`, Math.hypot(v.pos.x - tavern.x, v.pos.y - tavern.y) < 3 && countItem(v.actor?.inventory ?? [], 'coin') < 20 && (needsOf(v).hunger ?? 1) < 0.95, `at ${Math.hypot(v.pos.x - tavern.x, v.pos.y - tavern.y).toFixed(1)} m, coin ${countItem(v.actor?.inventory ?? [], 'coin')}`);
    s.entities.delete(v.id);
    const w = person(X + 2, Y + 2, { role: 'smith', haunts: { home: { x: X + 2, y: Y + 2 }, smithy: { x: X + 2, y: Y + 2 } } });
    run(sim, 2);
    Object.assign(needsOf(w), { hunger: 0, rest: 0, company: 0, coin: 0.6, roam: 0 });
    for (let t = 0; t < Math.ceil(TPH); t++) {
      // Not called off to look into a crash or a kill nearby (sim/places/aftermath.ts): that is life, not this check.
      if (w.ai?.tend?.job === 'look') delete w.ai.tend;
      run(sim, 1);
    }
    check(`a broke worker at work earns coin${where}`, countItem(w.actor?.inventory ?? [], 'coin') > 0, `coin ${countItem(w.actor?.inventory ?? [], 'coin')}`);
    s.entities.delete(w.id);
  }

  // The place sends someone hungry with nothing to eat out hunting; they walk off along their way.
  {
    const v = person(X + 3, Y - 3);
    run(sim, 2);
    for (const k of Object.keys(needsOf(v))) needsOf(v)[k] = 0;
    needsOf(v).hunger = 0.95;
    run(sim, CONTENT.rules.life.plan - (s.tick % CONTENT.rules.life.plan) + 2);
    const er = v.errand;
    check(`a hungry person with nothing to eat sets out to hunt${where}`, er?.kind === 'hunt' && !!er.prey, `errand ${er?.kind}`);
    const spot = er?.way[er.way.length - 1];
    const d0 = spot ? Math.hypot(spot.x - v.pos.x, spot.y - v.pos.y) : 0;
    run(sim, 200);
    const d1 = spot ? Math.hypot(spot.x - v.pos.x, spot.y - v.pos.y) : 0;
    check(`they walk off along the way to the hunt${where}`, d1 < d0 - 5, `${d0.toFixed(0)} -> ${d1.toFixed(0)} m`);
    s.entities.delete(v.id);
  }

  // Housemates set out together as a party and walk in file.
  {
    const home = { x: X - 3, y: Y - 3 };
    const v = person(X - 3, Y - 3);
    const m = person(X - 2, Y - 3, { home, haunts: { home } });
    run(sim, 2);
    for (const e of [v, m]) {
      for (const k of Object.keys(needsOf(e))) needsOf(e)[k] = 0;
      needsOf(e).hunger = 0.95;
      // Waiting at home for the plan (a rainy day's routine would take one indoors elsewhere).
      if (e.ai?.likes) e.ai.likes.routine = 0;
    }
    // No beast to turn on them on the way.
    const quiet = (ticks: number): void => {
      for (let t = 0; t < ticks; t++) {
        if (t % 10 === 0) for (const o of [...s.entities.values()]) if (o.ai && !o.npc && !o.player && o.def !== 'deer') s.entities.delete(o.id);
        run(sim, 1);
      }
    };
    quiet(CONTENT.rules.life.plan - (s.tick % CONTENT.rules.life.plan) + 2);
    const a = v.errand?.band;
    const b = m.errand?.band;
    check(`housemates set out on an errand together as a party${where}`, !!a && !!b && a.lead === b.lead && a.size === 2 && a.slot !== b.slot, `${JSON.stringify(a)} ${JSON.stringify(b)}`);
    quiet(200);
    const apart = Math.hypot(v.pos.x - m.pos.x, v.pos.y - m.pos.y);
    check(`the party walks together${where}`, apart < 6, `${apart.toFixed(1)} m apart`);
    s.entities.delete(v.id);
    s.entities.delete(m.id);
  }

  // Far away an errand runs by the clock alone; back near the party they are found on their way, with what it brought.
  {
    const v = person(X + 1, Y + 1);
    run(sim, 2);
    const far = { x: X + 3000, y: Y };
    v.errand = { kind: 'trap', stage: 'there', way: [{ x: X + 1, y: Y + 1 }, far], start: s.tick, end: s.tick + 50, next: 0, prey: 'wolf' };
    v.pos = { ...far };
    v.maxHp = v.hp = 5000;
    // The roll that says how it went may lose them (a few in a hundred): a master trapper keeps this check about the clock.
    for (const k of Object.values(v.actor?.sheet.skills ?? {})) k.level = 1000;
    run(sim, 40);
    const out = s.asleep.get(OUT) ?? [];
    check(`someone out on an errand far away leaves the live world${where}`, !s.entities.has(v.id) && out.includes(v));
    run(sim, 2 * CONTENT.rules.life.every + 20);
    check(`their errand moves on by the clock while away${where}`, v.errand?.stage === 'back' && countItem(v.actor?.inventory ?? [], 'wolfPelt') > 0, `stage ${v.errand?.stage}, bag ${JSON.stringify(v.actor?.inventory)}`);
    const told = v.ai?.news?.find((n) => n.did === 'trapped' && n.doer === v.id);
    check(`they bring home a story of what they did out there${where}`, !!told && told.whomName.length > 0, JSON.stringify(v.ai?.news));
    const er = v.errand;
    if (er) {
      // Most of the way home already: they wake on the way, near the party.
      const span = er.end - er.start;
      er.end = s.tick + Math.round(span * 0.01);
      er.start = er.end - span;
    }
    run(sim, 60);
    check(`back near the party they are found on their way home${where}`, s.entities.has(v.id) && Math.hypot(v.pos.x - X, v.pos.y - Y) < 180, `at ${Math.hypot(v.pos.x - X, v.pos.y - Y).toFixed(0)} m`);
    s.entities.delete(v.id);
  }

  // One who never came back lies where they fell, and their bag is found there.
  {
    const v = person(X - 2, Y - 2);
    run(sim, 2);
    v.actor?.inventory.push({ id: 'wolfPelt', count: 1 });
    const spot = { x: X - 2, y: Y - 2 };
    v.errand = { kind: 'trap', stage: 'lost', way: [spot, spot], start: s.tick, end: s.tick, next: 0 };
    v.pos = { x: X + 3000, y: Y };
    run(sim, 30);
    s.entities.delete(v.id);
    v.pos = { ...spot };
    s.asleep.clear();
    s.asleep.set(0, []);
    s.asleep.delete(0);
    s.asleep.set(((Math.floor(spot.x / CONTENT.rules.life.area) + 32768) * 65536 + (Math.floor(spot.y / CONTENT.rules.life.area) + 32768)), [v]);
    v.sleptAt = s.tick;
    run(sim, 60);
    const pelt = [...s.entities.values()].some((e) => e.item?.id === 'wolfPelt' && Math.hypot(e.pos.x - spot.x, e.pos.y - spot.y) < 6);
    check(`someone lost on an errand is found dead where they fell, their bag spilled${where}`, v.dead || !s.entities.has(v.id) ? pelt : false, `dead ${v.dead} pelt ${pelt}`);
  }

  // Their job draws them: a trader sets out on a journey at an urge to roam that keeps a farmer home.
  {
    const t = person(X + 5, Y + 5, { role: 'trader' });
    const f = person(X + 5, Y - 5);
    run(sim, 2);
    for (const e of [t, f]) Object.assign(needsOf(e), { hunger: 0, rest: 0, company: 0, coin: 0, roam: 0.45 });
    check(`a trader journeys sooner than a farmer${where}`, pickErrand(CONTENT, t)?.[0] === 'journey' && !pickErrand(CONTENT, f), `${pickErrand(CONTENT, t)?.[0]} / ${pickErrand(CONTENT, f)?.[0]}`);
    s.entities.delete(t.id);
    s.entities.delete(f.id);
  }

  // Come upon at the hunt: their camp is laid and their quarry is about.
  {
    const v = person(X, Y + 6);
    run(sim, 2);
    const spot = { x: X + 8, y: Y + 2 };
    v.errand = { kind: 'hunt', stage: 'there', way: [{ x: X, y: Y + 6 }, spot], start: s.tick, end: s.tick + 99999, next: 1, prey: 'deer' };
    s.entities.delete(v.id);
    v.sleptAt = s.tick;
    s.asleep.set(OUT, [...(s.asleep.get(OUT) ?? []), v]);
    run(sim, 30);
    const ents = [...s.entities.values()];
    const camp = ents.some((e) => e.def === 'campfire' && Math.hypot(e.pos.x - spot.x, e.pos.y - spot.y) < 4);
    const deer = ents.some((e) => e.def === 'deer' && Math.hypot(e.pos.x - v.pos.x, e.pos.y - v.pos.y) < 30);
    check(`met at the hunt, they have made camp and their quarry is near${where}`, s.entities.has(v.id) && camp && deer, `live ${s.entities.has(v.id)} camp ${camp} deer ${deer}`);
    for (const e of ents) if (e.def === 'deer' || e.def === 'campfire' || e === v) s.entities.delete(e.id);
  }

  // Down a way into the deep: through its door they go into the underworld (kept while the party is up here) and come back up.
  {
    const v = person(X - 4, Y + 4);
    run(sim, 2);
    s.stash['underworld'] = emptyRealm(s.tick);
    const home = { x: X - 4, y: Y + 4 };
    v.errand = { kind: 'delve', stage: 'out', way: [home, { x: X - 6, y: Y + 4 }, { x: X - 300, y: Y }], start: s.tick, end: s.tick + 9999, next: 2, door: 1 };
    v.pos = { x: X - 12, y: Y + 4 };
    run(sim, CONTENT.rules.life.every + 5);
    const below = !!s.stash['underworld']?.entities.includes(v) && !s.entities.has(v.id);
    const er = v.errand;
    if (er) Object.assign(er, { stage: 'back', start: s.tick - 99000, end: s.tick + 300 });
    run(sim, CONTENT.rules.life.every + 5);
    const up = !s.stash['underworld']?.entities.includes(v) && v.errand?.stage === 'back';
    check(`a delver goes down into the underworld and comes back up${where}`, below && up, `below ${below} up ${up}`);
    delete s.stash['underworld'];
    s.entities.delete(v.id);
    s.asleep.clear();
  }

  // Asleep at home: wounds mend and grudges fade; a save keeps only folk with something lasting.
  {
    const v = person(X + 2, Y - 1);
    const u = person(X - 1, Y + 2, { seat: 1 });
    run(sim, 2);
    v.hp = v.maxHp * 0.5;
    if (v.ai) v.ai.feels = { 99: -0.9 };
    me.pos.x += 600;
    run(sim, 40);
    const slept = !s.entities.has(v.id);
    const kept = keepFolk(CONTENT, [...s.entities.values(), ...[...s.asleep.values()].flat()], s.locations);
    check(`a save leaves out untouched folk and notes their seat${where}`, !kept.entities.includes(u) && kept.entities.includes(v) && !!kept.locations[loc.id]?.dropped?.includes(1));
    for (const l of s.asleep.values()) for (const e of l) if (e === v) e.sleptAt = s.tick - Math.round(TPH * 24);
    me.pos.x -= 600;
    run(sim, 40);
    check(`waking a day later, wounds have mended and grudges faded${where}`, slept && s.entities.has(v.id) && v.hp > v.maxHp * 0.9 && Math.abs(v.ai?.feels?.[99] ?? 0) < 0.9, `slept ${slept} hp ${(v.hp / v.maxHp).toFixed(2)} feel ${v.ai?.feels?.[99]}`);
  }
}

if (failures()) throw new Error(`${failures()} life check(s) failed`);
console.log('lifeSmoke: all passed');
