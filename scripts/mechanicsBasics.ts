// Mechanics checks, part one: frost and ice, throwables, the glider, weapons and wear, keys and locked
// chests, fire traps, status rules, and throwing an item out of the bag.
import { CONTENT, fillText, itemDef, siteBaseName } from '../src/content';
import { siteInRegion } from '../src/sim/world/sites';
import { Tile } from '../src/types';
import { arena, check, put, run, spawner, world } from './mechanicsKit';


// Frost: freeze water into walkable ice that thaws.
{
  const { sim, me } = world();
  let wx = 0;
  let wy = 0;
  found: for (let r = 20; r < 3000; r += 9) {
    for (let a = 0; a < 6.28; a += 0.2) {
      const x = Math.floor(Math.cos(a) * r);
      const y = Math.floor(Math.sin(a) * r);
      if (sim.tiles.ground(x, y) < -1.2 && sim.tiles.kind(x, y) === Tile.Water) {
        wx = x;
        wy = y;
        break found;
      }
    }
  }
  put(me, sim, wx + 0.5, wy + 0.5);
  sim.state.queues.effects.push({ target: { kind: 'area', x: wx + 0.5, y: wy + 0.5, z: 0, radius: 2.8 }, effects: [{ type: 'chill', amount: 1 }], source: null, from: null });
  run(sim, 2);
  check('frost freezes water', sim.tiles.kind(wx, wy) === Tile.Ice, `ground ${sim.tiles.ground(wx, wy).toFixed(1)}`);
  run(sim, 20);
  check('you stand on the ice', Math.abs(me.z) < 0.05, `z ${me.z.toFixed(2)}`);
  check('chill makes you cold', (me.status.chilled ?? 0) > 0);
  run(sim, 20 * 70);
  check('ice thaws back to water', sim.tiles.kind(wx, wy) === Tile.Water);
}

// Throwables: an oil flask shatters and coats the ground; ember lights it.
{
  const { sim, me } = world();
  const x = 9000;
  const y = 9000;
  arena(sim, x, y, 12, Tile.Grass);
  put(me, sim, x + 0.5, y + 0.5);
  run(sim, 1, () => ({ useItem: 'oilFlask', pitch: -0.3 }));
  const ev = run(sim, 40);
  let oil = 0;
  for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) if (sim.tiles.oil(x + i, y + j) > 0) oil++;
  check('oil flask shatters', ev.includes('itemBroke'));
  check('oil coats the ground', oil > 3, `${oil} oily tiles`);
  sim.state.queues.effects.push({ target: { kind: 'area', x: x + 5, y: y + 0.5, z: 0, radius: 3 }, effects: [{ type: 'heat', amount: 1 }], source: null, from: null });
  const ev2 = run(sim, 4);
  check('oil catches fire', ev2.includes('ignited') && sim.state.burning.size > 0, `${sim.state.burning.size} burning`);
}

// Glider: hold jump in the air, sink slowly, rise over fire.
{
  const { sim, me } = world();
  const x = 12000;
  const y = 12000;
  arena(sim, x, y, 40, Tile.Grass);
  put(me, sim, x - 30, y + 0.5);
  me.z = me.prevZ = sim.tiles.ground(x, y) + 40;
  const z0 = me.z;
  run(sim, 40, () => ({ jumpHeld: true, forward: 1 }));
  const fell = z0 - me.z;
  check('glider opens and sinks slowly', !!me.player?.gliding && fell < 8, `fell ${fell.toFixed(1)} m in 2 s, speed ${Math.hypot(me.vel.x, me.vel.y).toFixed(1)}`);
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) sim.tiles.setFire(x + i, y + j, 200);
  me.pos.x = me.prev.x = x;
  me.pos.y = me.prev.y = y;
  me.z = me.prevZ = sim.tiles.ground(x, y) + 10;
  me.vz = -1.5;
  const zb = me.z;
  run(sim, 30, () => ({ jumpHeld: true }));
  check('fire below lifts the glider', me.z > zb, `${(me.z - zb).toFixed(1)} m up`);
}

// Weapons and wear.
{
  const { sim, me } = world();
  const x = 15000;
  const y = 15000;
  arena(sim, x, y);
  put(me, sim, x + 0.5, y + 0.5);
  me.actor?.inventory.push({ id: 'gear:hammer:iron:common', count: 1 });
  run(sim, 1, () => ({ useItem: 'gear:hammer:iron:common' }));
  check('wield a found weapon', me.actor?.weapon === 'gear:hammer:iron:common');
  check('old weapon goes back in the pack', !!me.actor?.inventory.some((s) => s.id === 'gear:sword:iron:common'));
  const c = spawner(sim).spawn('crate', x + 1.8, y + 0.5, { z: sim.tiles.ground(x + 1.8, y + 0.5) });
  const heldWear = (): number => (me.actor?.weapon ? (itemDef(CONTENT, me.actor.weapon)?.wear ?? 0) : 0);
  const wear0 = heldWear();
  const ev = run(sim, 60, (i) => ({ attack: i % 30 < 2, swingDir: 'thrust' }));
  check('hammer smashes a crate', c.dead || c.hp < c.maxHp, `crate hp ${c.hp}/${c.maxHp}`);
  check('weapon wears with use', heldWear() < wear0, `${wear0} → ${heldWear()}`);
  check('crate breaks noisily', ev.includes('propBroken') || !c.dead);
}

// Keys and locked chests.
{
  const { sim, me } = world();
  const x = 18000;
  const y = 18000;
  arena(sim, x, y);
  put(me, sim, x + 0.5, y + 0.5);
  const ctx = spawner(sim);
  const chest = ctx.spawn('ruinChest', x + 1.6, y + 0.5, { z: sim.tiles.ground(x + 1.6, y + 0.5) });
  let ev = run(sim, 6, (i) => ({ interact: i === 0 }));
  check('locked chest refuses', ev.includes('locked') && !chest.container?.opened);
  me.actor?.inventory.push({ id: 'ruinKey', count: 1 });
  ev = run(sim, 30, (i) => ({ interact: i === 0 }));
  const items = [...sim.state.entities.values()].filter((e) => e.item).length;
  check('the key opens it', ev.includes('unlocked') && !!chest.container?.opened, `${items} items spilled out`);
  check('the key is used up', !me.actor?.inventory.some((s) => s.id === 'ruinKey'));
  const urn = ctx.spawn('keyUrn', x - 2, y + 0.5, { z: sim.tiles.ground(x - 2, y + 0.5) });
  sim.state.queues.effects.push({ target: { kind: 'entity', id: urn.id }, effects: [{ type: 'damage', amount: 5, kind: 'blunt' }], source: me.id, from: null });
  run(sim, 20);
  const key = [...sim.state.entities.values()].some((e) => e.item?.id === 'ruinKey');
  check('a sealed urn breaks to reveal a key', urn.dead && key);
}

// Fire traps: something heavy on the plate makes the floor breathe fire.
{
  const { sim, me } = world();
  const x = 21000;
  const y = 21000;
  arena(sim, x, y, 8, Tile.Brush);
  put(me, sim, x + 6, y + 0.5);
  const ctx = spawner(sim);
  const g = sim.tiles.ground(x + 0.5, y + 0.5);
  ctx.spawn('fireTrap', x + 0.5, y + 0.5, { z: g });
  const barrel = ctx.spawn('barrel', x + 0.5, y + 0.5, { z: g });
  const ev = run(sim, 4);
  check('a barrel on the plate springs the trap', ev.includes('trapSprung'));
  check('the trap sets the brush alight', sim.state.burning.size > 0, `${sim.state.burning.size} burning`);
  check('and the barrel', (barrel.status.burning ?? 0) > 0 || barrel.dead);
}

// Status rules: water puts out burning and blocks it.
{
  const { sim, me } = world();
  sim.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'status', id: 'burning', ticks: 100 }], source: null, from: null });
  run(sim, 1);
  check('you can burn', (me.status.burning ?? 0) > 0);
  sim.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'soak', amount: 1 }], source: null, from: null });
  run(sim, 1);
  check('soaking puts it out', !me.status.burning && (me.status.wet ?? 0) > 0);
  sim.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'heat', amount: 1 }], source: null, from: null });
  run(sim, 1);
  check('wet bodies do not catch', !me.status.burning);
}

// Bag throwing: let go of an item over the view and it flies toward that point.
{
  const x = 23000;
  const y = 23000;
  /** Throws one item with this aim and returns where it came to rest, and what happened. */
  const toss = (item: string, yaw: number, lift: number, power: number): { dx: number; dy: number; events: string[]; left: number; oil: number } => {
    const { sim, me } = world();
    arena(sim, x, y, 30);
    put(me, sim, x + 0.5, y + 0.5);
    me.actor?.inventory.push({ id: item, count: 2 });
    const before = new Set(sim.state.entities.keys());
    const events = run(sim, 60, (i) => (i === 0 ? { throwItem: { item, yaw, lift, power } } : {}));
    const thrown = [...sim.state.entities.values()].find((e) => !before.has(e.id) && !!e.item?.id.startsWith(item));
    let oil = 0;
    for (let j = -30; j <= 30; j++) for (let i = -30; i <= 30; i++) oil += sim.tiles.oil(x + i, y + j);
    const left = me.actor?.inventory.find((s) => s.id === item)?.count ?? 0;
    return { dx: thrown ? thrown.pos.x - me.pos.x : NaN, dy: thrown ? thrown.pos.y - me.pos.y : NaN, events, left, oil };
  };
  const drop = toss('gear:sword:iron:fine', 0, -0.5, 0.05);
  const mid = toss('gear:sword:iron:fine', 0, 0, 0.5);
  const far = toss('gear:sword:iron:fine', 0, 0.5, 1);
  check('letting go low on the screen sets it down in front of you', drop.dx > 0.3 && drop.dx < 2.5, `${drop.dx.toFixed(2)} m`);
  check('higher up the screen throws further', mid.dx > drop.dx + 1 && far.dx > mid.dx + 2, `${drop.dx.toFixed(1)} < ${mid.dx.toFixed(1)} < ${far.dx.toFixed(1)} m`);
  check('the item leaves the bag', far.left === 1);
  const right = toss('gear:sword:iron:fine', 0.6, 0.2, 0.8);
  const leftward = toss('gear:sword:iron:fine', -0.6, 0.2, 0.8);
  check('letting go right of centre throws right', right.dy > 1.5 && leftward.dy < -1.5, `right ${right.dy.toFixed(1)}, left ${leftward.dy.toFixed(1)}`);
  const gentle = toss('oilFlask', 0, -0.5, 0.05);
  check('a flask set down does not break', gentle.oil === 0 && !gentle.events.includes('itemBroke'));
  const hurled = toss('oilFlask', 0, 0.3, 0.9);
  check('a flask thrown hard bursts where it lands', hurled.events.includes('itemBroke') && hurled.oil > 0);
}

// --- Places, villagers and rules are data ------------------------------------------------------
{
  // Every kind of place turns up somewhere, laid out from its definition, with a rumour that reads well.
  const seen = new Set<string>();
  let rumoursOk = true;
  for (let ry = -16; ry <= 16; ry++) {
    for (let rx = -16; rx <= 16; rx++) {
      const s = siteInRegion(4242, rx, ry, () => 20);
      if (!s) continue;
      seen.add(s.kind);
      const r = fillText(CONTENT.sites[s.kind]?.rumour ?? '', { name: s.name, base: siteBaseName(CONTENT, s.kind, s.name) });
      if (r.includes('{') || r.includes('Ruins of')) rumoursOk = false;
    }
  }
  check('every site kind appears from its share of regions', Object.keys(CONTENT.sites).every((k) => seen.has(k)), [...seen].join(', '));
  check('rumours fill in place names', rumoursOk);
  // A village hands out its roles' jobs: the elder's quest comes from the role, named for the place.
  const { sim, me } = world();
  const vil = (() => {
    for (let ry = -6; ry <= 6; ry++) for (let rx = -6; rx <= 6; rx++) {
      const s = siteInRegion(sim.state.seed, rx, ry, (x, y) => sim.terrain.rawGround(x, y, 3));
      if (s?.kind === 'village') return s;
    }
    return null;
  })();
  if (vil) {
    me.pos.x = vil.cx + 0.5;
    me.pos.y = vil.cy + 0.5;
    run(sim, 5);
    const loc = sim.state.locations.find((l) => l.name === vil.name);
    const roles = [...sim.state.entities.values()].flatMap((e) => (e.npc && e.npc.locationId === loc?.id ? [e.npc.role] : []));
    const q = sim.state.quests.find((qq) => qq.title.includes(vil.name));
    // One per house, plus the staff of each workplace (a smithy's smith, a tavern's keeper).
    const staff = vil.workplaces.reduce((n, h) => n + (CONTENT.structures[h.building]?.staff?.count ?? 0), 0);
    check('villagers take the roles their village lists', roles.length === vil.houses.length + staff && roles[0] === CONTENT.sites.village?.villagers?.[0], roles.join(', '));
    check('the elder offers the quest from their role', !!q && CONTENT.roles.elder?.quest?.kind === 'cull' && q.targetKind === CONTENT.roles.elder.quest.target, q?.title ?? 'none');
    // Their daily routine is a brain behaviour too: they start at home, go out by day, and by night walk home.
    const folk = [...sim.state.entities.values()].filter((e) => e.npc && e.npc.locationId === loc?.id);
    const awayFromHome = (): number => folk.reduce((t, e) => t + (e.npc ? Math.hypot(e.npc.home.x - e.pos.x, e.npc.home.y - e.pos.y) : 0), 0) / Math.max(1, folk.length);
    sim.state.weather.time = 0.4;
    run(sim, 20 * 25);
    const before = awayFromHome();
    check('by day villagers leave their homes', before > 3, `${before.toFixed(1)} m from home`);
    sim.state.weather.time = 0.9;
    run(sim, 20 * 25);
    const after = awayFromHome();
    check('villagers keep their routine and go home at night', folk.length > 0 && after < before * 0.5 && folk.some((e) => e.ai?.doing === 'routine'), `${before.toFixed(1)} → ${after.toFixed(1)} m from home`);
  } else check('found a village to visit', false);
  // A fresh traveller carries the starting kit from the rules.
  const fresh = world().me;
  check('a new traveller carries the starting kit from the rules', JSON.stringify(fresh.actor?.inventory) === JSON.stringify(CONTENT.rules.start.inventory) && fresh.actor?.weapon === CONTENT.rules.start.wield);
}

