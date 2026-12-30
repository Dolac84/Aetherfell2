// Settlements and cities in the 3D layer: villages raise real buildings with furniture inside,
// villagers go home through their doors and out to their day's places; forests and ruins too (cities: citySmoke).
// Prints PASS/FAIL per check. Set DEBUG=1 for a walk-by-walk trace and an ASCII map of the first city.
import { CONTENT, hauntNow, validateContent } from '../src/content';
import type { Entity } from '../src/types';
import { siteInRegion } from '../src/sim/world/sites';
import { isWater } from '../src/sim/world/water';
import { tileCode } from '../src/content/tiles';
import { landOf } from '../src/sim/world/terrain';
import { streetBridges } from '../src/sim/world/streetBridges';
import type { SiteLayout } from '../src/sim/world/sites';

declare const process: { env: Record<string, string | undefined> };
import { DEBUG, check, failures, find, run, visit, world } from './siteKit';

check('content validates', validateContent(CONTENT).length === 0, validateContent(CONTENT).join('; '));

// ---- Village -------------------------------------------------------------------------------
{
  const { sim, me } = world();
  const v = find(sim, 'village');
  check('a village with 3D houses exists', !!v && v.plan.length > 0 && v.houses.every((h) => !!h.structure), `${v?.plan.length ?? 0} buildings`);
  check('an average village is a large one', !!v && v.houses.length >= 6 && v.radius >= 50, `${v?.houses.length ?? 0} houses, radius ${v?.radius ?? 0}`);
  if (v) {
    visit(sim, me, v);
    run(sim, 60);
    // Paths to the doors curve: some path tiles lie well off the straight line from the square to every door.
    const pathKind = v.layout.shape === 'village' ? v.layout.path : -1;
    let off = 0;
    for (let y = v.cy - 50; y <= v.cy + 50; y++) for (let x = v.cx - 50; x <= v.cx + 50; x++) {
      if (Math.hypot(x - v.cx, y - v.cy) < 12 || sim.tiles.kind(x, y) !== pathKind) continue;
      const near = v.houses.some((h) => {
        const dx = h.doorX - v.cx; const dy = h.doorY - v.cy; const L = Math.hypot(dx, dy) || 1;
        const t = Math.max(0, Math.min(1, ((x - v.cx) * dx + (y - v.cy) * dy) / (L * L)));
        return Math.hypot(x - v.cx - dx * t, y - v.cy - dy * t) < 1.5;
      });
      if (!near) off++;
    }
    check('village paths wind instead of running dead straight', off > 10, `${off} path tiles off the straight lines`);
    const loc = sim.state.locations.find((l) => l.name === v.name);
    check('the buildings go up, then people move in', !!loc && (loc.built ?? 0) >= v.plan.length && loc.populated, `${loc?.built}/${v.plan.length}`);
    check('the 3D layer holds the houses', sim.state.volume.bricks.size > 0);
    const things = [...sim.state.entities.values()].filter((e) => e.site === loc?.id);
    const count = (id: string): number => things.filter((e) => e.def === id).length;
    check('houses hold beds, tables and chests inside', count('bed') > 0 && count('table') > 0, `beds ${count('bed')} tables ${count('table')} chests ${count('chest')} hearths ${count('hearth')} cupboards ${count('cupboard')}`);
    // Everything stands on a floor inside, not in a wall.
    let stuck = 0;
    for (const e of things) {
      if (!['bed', 'table', 'chest', 'cupboard', 'hearth'].includes(e.def)) continue;
      if (sim.state.volume.solidBetween(e.pos.x, e.pos.y, e.z + 0.05, e.z + 0.6)) stuck++;
    }
    check('furniture stands clear of walls and floors', stuck === 0, `${stuck} stuck`);
    // A hearth has a chimney: a stack from a metre over it up through the roof, open sky over its top (where its smoke leaves).
    const vol = sim.state.volume;
    const hearths = things.filter((e) => e.def === 'hearth');
    const flues = hearths.filter((e) => {
      const top = vol.worldTop(e.pos.x, e.pos.y);
      const roof = Math.max(...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => vol.worldTop(e.pos.x + (a ?? 0), e.pos.y + (b ?? 0))));
      return vol.solidBetween(e.pos.x, e.pos.y, e.z + 1.2, top - 0.2) && top >= roof + 1 && vol.openSky(e.pos.x, e.pos.y, top + 0.1);
    });
    check('a hearth has a chimney through the roof, open to the sky', hearths.length > 0 && flues.length === hearths.length, `${flues.length}/${hearths.length}`);
    const camp = CONTENT.things['campfire']?.smoke;
    check('smoke out in the open still rises from the fire itself', !!camp && vol.openSky(-500, -500, camp.rise));
    // Press use in front of a bed: you sleep in it and the hours heal; a cupboard opens and spills its contents.
    {
      const bed = things.find((e) => e.def === 'bed');
      if (bed) {
        me.pos.x = bed.pos.x - Math.cos(bed.angle) * 1.2;
        me.pos.y = bed.pos.y - Math.sin(bed.angle) * 1.2;
        me.z = me.prevZ = bed.z + 0.1;
        me.angle = Math.atan2(bed.pos.y - me.pos.y, bed.pos.x - me.pos.x);
        me.hp = 40;
        run(sim, 2, (i) => (i === 0 ? { interact: true, yaw: me.angle } : {}));
        run(sim, 4);
        const lay = me.player?.rest?.bed === bed.id;
        run(sim, Math.round((CONTENT.rules.day.minutes * 60 * 20) / 24) + 2);
        check('using a bed lies you down in it, and an hour asleep heals you', lay && me.hp > 40, `hp ${me.hp}, lay ${lay}`);
        run(sim, 1, () => ({ rest: true }));
      } else check('using a bed heals you', false, 'no bed');
    }
    const folk = [...sim.state.entities.values()].filter((e) => e.npc && e.npc.locationId === loc?.id);
    check('every villager has a door and a bed spot indoors', folk.length > 0 && folk.every((e) => !!e.npc?.door), `${folk.length} villagers`);
    // At night they go in through the door and stay out of the walls.
    sim.state.weather.time = 0.9;
    let wallTicks = 0;
    for (let t = 0; t < 20 * 90; t++) {
      run(sim, 1);
      // This is about walking home, not about wolves: the night's roaming beasts (which the land's luck may or may not
      // send to the village) are sent away, so what is left to hold a villager up is the village itself.
      if (t % 10 === 0) for (const o of sim.state.entities.values()) if (o.ai && o.actor && !o.npc && !o.player && Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y) < 120) o.dead = true;
      for (const e of folk) if (sim.state.volume.solidBetween(e.pos.x, e.pos.y, e.z + 0.3, e.z + 1.2)) wallTicks++;
      if (DEBUG && t % 400 === 0) {
        console.log(t, folk.map((e) => `${e.npc?.name}:${Math.hypot(e.npc!.home.x - e.pos.x, e.npc!.home.y - e.pos.y).toFixed(1)}`).join(' '));
        const e = folk[Number(process.env["WHO"] ?? 1)]!;
        if (t === 400) {
          const probe = [] as string[];
          for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2;
            const x = e.pos.x + Math.cos(a) * 1.2;
            const y = e.pos.y + Math.sin(a) * 1.2;
            probe.push(`${k}:${sim.tiles.blocked(x, y) ? 'T' : '-'}${sim.state.volume.solidBetween(x, y, e.z + 0.6, e.z + 1.5) ? 'V' : '-'}`);
          }
          console.log('  probes', probe.join(' '), 'tile', sim.tiles.info(Math.floor(e.pos.x), Math.floor(e.pos.y)).shape, 'near', [...sim.state.entities.values()].filter((o) => o !== e && Math.hypot(o.pos.x - e.pos.x, o.pos.y - e.pos.y) < 2).map((o) => o.def).join(','));
        }
        console.log('  pos', e.pos.x.toFixed(1), e.pos.y.toFixed(1), 'z', e.z.toFixed(2), 'goal', JSON.stringify(e.ai?.goal), e.ai?.mode, 'door', JSON.stringify(e.npc?.door), 'home', JSON.stringify(e.npc?.home));
      }
    }
    const inRoom = (e: Entity): boolean => {
      const r = e.npc?.door?.room;
      return !!r && e.pos.x >= r.x0 && e.pos.x < r.x1 + 1 && e.pos.y >= r.y0 && e.pos.y < r.y1 + 1;
    };
    // A guard keeping the night watch or a trader off on a journey has somewhere else to be.
    const homing = folk.filter((e) => !e.errand && e.ai?.doing !== 'tend');
    const home = homing.filter(inRoom).length;
    check('villagers walk home through their doors at night', home >= Math.ceil(homing.length * 0.8), `${home}/${homing.length} indoors (${folk.length - homing.length} on watch or away)`);
    check('villagers never end up inside a wall', wallTicks === 0, `${wallTicks} wall ticks`);
    // In the morning each goes to the place their job names (the smithy, the square, the fields...), round houses and through doors.
    sim.state.weather.time = 0.35;
    // Each must get there at some point; once there a body may still step off to the store for food or stock.
    const reached = new Set<Entity>();
    for (let t = 0; t < 20 * 120; t += 20) {
      run(sim, 20);
      for (const e of folk) {
        const spot = e.npc?.haunts[hauntNow(CONTENT, sim.state, e)];
        if (spot && Math.hypot(spot.x - e.pos.x, spot.y - e.pos.y) < 6) reached.add(e);
      }
    }
    // Those gone off on an errand or a journey are elsewhere for good reason.
    const home2 = folk.filter((e) => !e.errand);
    const there = home2.filter((e) => reached.has(e));
    const places = new Set(folk.map((e) => hauntNow(CONTENT, sim.state, e)));
    check('in the morning they reach their own work places', there.length >= Math.ceil(home2.length * 0.8), `${there.length}/${home2.length} there, places ${[...places].join(',')}`);
    check('and those are not all the same place', places.size > 1);
  }
}

// ---- Forests -------------------------------------------------------------------------------
{
  const { sim } = world();
  // Count tree tiles in forest-biome ground; a walker must be able to get through.
  let forest = 0;
  let trees = 0;
  for (let y = -1500; y < 1500; y += 3) {
    for (let x = -1500; x < 1500; x += 3) {
      const g = sim.terrain.ground(x, y);
      if (sim.terrain.biomeAt(x, y, g) !== 'forest') continue;
      forest++;
      if (sim.tiles.blocked(x + 0.5, y + 0.5)) trees++;
    }
  }
  const share = forest > 0 ? trees / forest : 0;
  check('forests are thin enough to walk through', forest > 100 && share < 0.12, `${(share * 100).toFixed(1)}% of ${forest} forest tiles blocked`);
}

{
  // Villages roll a layout style by weight: some are long streets, some round, and none stack houses on each other.
  const vs: SiteLayout[] = [];
  for (let rx = -40; rx < 40 && vs.length < 40; rx++) for (let ry = -3; ry < 3 && vs.length < 40; ry++) {
    const v = siteInRegion(777, rx, ry, () => 10);
    if (v && v.kind === 'village') vs.push(v);
  }
  // How stretched is the spread of buildings along its main direction (1 = round, high = a street)?
  const aspects = vs.map((v) => {
    const n = v.plan.length || 1;
    const mx = v.plan.reduce((t, q) => t + q.x, 0) / n;
    const my = v.plan.reduce((t, q) => t + q.y, 0) / n;
    const sxx = v.plan.reduce((t, q) => t + (q.x - mx) ** 2, 0) / n;
    const syy = v.plan.reduce((t, q) => t + (q.y - my) ** 2, 0) / n;
    const sxy = v.plan.reduce((t, q) => t + (q.x - mx) * (q.y - my), 0) / n;
    const tr = sxx + syy;
    const disc = Math.sqrt(Math.max(0, (sxx - syy) ** 2 / 4 + sxy * sxy));
    return Math.sqrt((tr / 2 + disc) / Math.max(1e-6, tr / 2 - disc));
  });
  if (DEBUG) console.log(aspects.map((a) => a.toFixed(1)).join(' '));
  check('villages come in different layouts', vs.length >= 10 && aspects.some((a) => a > 2) && aspects.some((a) => a < 1.4), `${vs.length} villages`);
  check('hearths smoke (data)', (CONTENT.things['hearth']?.smoke?.rate ?? 0) > 0);
}

{
  // Cities: every paved tile runs back to the heart or a gate road (no stray path fragments), and only the outer wall stands (no keep court wall).
  let cities = 0;
  let stray = 0;
  let inner = 0;
  for (let rx = -30; rx < 30 && cities < 12; rx++) for (let ry = -3; ry < 3 && cities < 12; ry++) {
    const c = siteInRegion(4321, rx, ry, () => 10);
    if (!c || c.layout.shape !== 'city' || !c.paint) continue;
    cities++;
    const ground = c.layout.tiles.ground;
    const r = Math.ceil(c.radius);
    const key = (x: number, y: number): number => (x + 20000) * 40000 + (y + 20000);
    const seen = new Set<number>();
    const stack: [number, number][] = [[c.cx, c.cy], ...(c.mouths ?? []).map((m): [number, number] => [m.x, m.y])];
    // A district's river bank (mud) is not paving, but it is ground the walk goes on over, like the water.
    const bankAt = (x: number, y: number): boolean => {
      const bank = c.districtAt?.(x, y)?.river?.bank?.tile;
      return bank !== undefined && c.paint?.(x, y) === tileCode(bank);
    };
    // Open grounds (parks, commons) are walked across too; their paths, trees and hedges are not streets.
    const inGround = (x: number, y: number): boolean => (c.grounds ?? []).some((g) => x >= g.x0 && x <= g.x1 && y >= g.y0 && y <= g.y1);
    const paved = (x: number, y: number): boolean => {
      const t = c.paint?.(x, y);
      return t !== null && t !== undefined && t !== ground && !bankAt(x, y) && !inGround(x, y);
    };
    while (stack.length > 0) {
      const [x, y] = stack.pop()!;
      // Streets cross rivers on bridges, so the walk goes on over water.
      if (seen.has(key(x, y)) || !(paved(x, y) || bankAt(x, y) || inGround(x, y) || (Math.abs(x - c.cx) <= r && Math.abs(y - c.cy) <= r && isWater(4321, x, y)))) continue;
      seen.add(key(x, y));
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    for (let x = c.cx - r; x <= c.cx + r; x++) for (let y = c.cy - r; y <= c.cy + r; y++) if (paved(x, y) && !seen.has(key(x, y))) stray++;
    inner += c.plan.filter((p) => (p.id === 'wallTower' || p.id === 'cityWall' || p.id === 'cityGate') && Math.abs(p.x - c.cx) < 24 && Math.abs(p.y - c.cy) < 24).length;
  }
  check('city streets never leave stray fragments', cities > 0 && stray === 0, `${stray} stray tiles in ${cities} cities`);
  check('no wall loop inside a city', inner === 0, `${inner} inner wall pieces`);
}

// ---- Water round places: never over the sea; a river runs through a town and its streets bridge it ----
{
  const land = landOf(1);
  let sea = 0;
  let overSea = 0;
  for (let y = -1600; y < 1600; y += 9) for (let x = -1600; x < 1600; x += 9) {
    if (land.rawGround(x, y, 6) >= 0) continue;
    sea++;
    if (land.waterSpotAt(x, y)) overSea++;
  }
  check('no river or lake lies over the sea', sea > 100 && overSea === 0, `${overSea} of ${sea} sea points`);
  // Seed 1 has a city with a river through it near (6016, 2640).
  const town = land.sitesNear(6016, 2640).find((s) => s.layout.shape === 'city');
  let wet = 0;
  let off = 0;
  if (town) {
    const flat = land.flatOf(town);
    for (let y = town.cy - town.radius; y < town.cy + town.radius; y += 3) for (let x = town.cx - town.radius; x < town.cx + town.radius; x += 3) {
      if (Math.hypot(x - town.cx, y - town.cy) > town.radius - 10) continue;
      const w = land.streamLevelAt(x, y);
      if (Number.isNaN(w)) continue;
      wet++;
      off = Math.max(off, Math.abs(w - (flat - CONTENT.world.water.town.sink)));
    }
  }
  check('a river runs through a town just under its levelled ground', wet > 20 && off < 0.6, `${wet} wet points, off by ${off.toFixed(2)} m`);
  const bridges = town ? streetBridges(land, town) : [];
  check('its streets cross the river on bridges', bridges.length >= 2, `${bridges.length} bridges`);
}

// ---- Ruins (dungeon entrances) ---------------------------------------------------------------
{
  const { sim, me } = world();
  const r = find(sim, 'ruin');
  check('a ruin is a plan of 3D structures', !!r && r.plan.length >= 6, `${r?.plan.length ?? 0} pieces`);
  if (r) {
    visit(sim, me, r);
    run(sim, 80);
    const loc = sim.state.locations.find((l) => l.kind === 'ruin' && l.pos.x === r.cx && l.pos.y === r.cy);
    check('the ruin goes up and is populated', !!loc && (loc.built ?? 0) >= r.plan.length && loc.populated, `${loc?.built}/${r.plan.length}`);
    // The way down, raised as a barrow, stands on its hallway floor, under the ground.
    const way = [...sim.state.entities.values()].find((e) => e.site === loc?.id && e.def === 'wayDown');
    const free = !!way && Math.abs(sim.state.volume.floorBelow(way.pos.x, way.pos.y, way.z + 1) - way.z) < 0.05;
    check('the stair down stands free of the walls', free);
  }
}

// Arriving at a run: the work of a place is spread over steps, yet it stands and is lived in before the party reaches it.
{
  const { sim, me } = world(77);
  for (const kind of ['village', 'city']) {
    const s = find(sim, kind);
    if (!s) continue;
    let ready = false;
    for (let d = 600; d > s.radius; d -= 0.35) {
      me.pos.x = s.cx + 0.5;
      me.pos.y = s.cy - d;
      me.vel.x = me.vel.y = 0;
      run(sim, 1);
    }
    const loc = sim.state.locations.find((l) => l.name === s.name);
    ready = !!loc?.populated && (loc.built ?? 0) >= s.plan.length;
    const folk = [...sim.state.entities.values()].filter((e) => e.npc?.locationId === loc?.id).length;
    check(`a ${kind} walked to at a run is built and peopled before you reach it`, ready && folk > 0, `${loc?.built ?? 0}/${s.plan.length} built, ${folk} folk`);
  }
}

// ---- Far places sleep, and wake as they were --------------------------------------------------
{
  const { sim, me } = world();
  const v = find(sim, 'village');
  if (v) {
    visit(sim, me, v);
    run(sim, 80);
    const loc = sim.state.locations.find((l) => l.name === v.name);
    const ground = (e: Entity): number => e.z - sim.tiles.ground(e.pos.x, e.pos.y);
    const folk = [...sim.state.entities.values()].filter((e) => e.site === loc?.id && e.actor);
    const things = [...sim.state.entities.values()].filter((e) => e.site === loc?.id && !e.actor).sort((p, q) => ground(q) - ground(p));
    const who = folk[0];
    const up = things[0];
    if (who) who.hp -= 1;
    const was = { hp: who?.hp, z: up?.z, x: up?.pos.x };
    const before = sim.state.entities.size;
    for (let d = 60; d <= 700; d += 40) ((me.pos.x = v.cx + d), (me.vel.x = me.vel.y = 0), run(sim, 1));
    run(sim, 40);
    const away = [...sim.state.entities.values()].filter((e) => e.site === loc?.id).length;
    check('a place nobody is near sleeps: its people and things leave the live world', !!who && !!up && away === 0 && sim.state.entities.size < before, `${before} -> ${sim.state.entities.size} things, ${away} of the place awake`);
    for (let d = 700; d >= 0; d -= 40) ((me.pos.x = v.cx + d), (me.vel.x = me.vel.y = 0), run(sim, 1));
    run(sim, 40);
    const back = who ? sim.state.entities.get(who.id) : undefined;
    const thing = up ? sim.state.entities.get(up.id) : undefined;
    check('coming back wakes them caught up on the time away (a wound has begun to mend)', !!back && back.hp > (was.hp ?? Infinity), `hp ${back?.hp} (was ${was.hp})`);
    check('a thing up on a 3D floor wakes where it stood', !!thing && thing.z === was.z && thing.pos.x === was.x && !!up && ground(up) > 0.5, `z ${thing?.z} (was ${was.z}), ${up ? ground(up).toFixed(1) : '-'} m up`);
  }
}

if (failures() > 0) throw new Error(`${failures()} settlement check(s) failed`);
