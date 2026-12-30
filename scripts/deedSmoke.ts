// DEEDS: whose is this and who saw you. Chest goods stay a place's, breaking/burning its fields and houses (ground and 3D) and lying in its beds are judged from rules.law.crimes, and a visitor who is not a traveller is judged the same.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT } from '../src/content';
import type { Entity, SimContext } from '../src/types';
import { GROUND_Z, standingOf } from '../src/types';
import { build } from '../src/sim/rpg/placing';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const v = find(sim, 'village');
if (v) visit(sim, me, v);
const l = v ? sim.state.locations.find((x) => x.name === v.name) : undefined;
for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(sim, 1);
check('a village', !!l?.populated);
const L = CONTENT.rules.law;
sim.state.weather.time = 0.5;
const folk = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.npc?.locationId === l?.id && !e.dead && !sim.state.groups?.list.some((g) => g.live?.includes(e.id)));
const book = () => (l ? sim.state.ledger?.books[l.id] : undefined);
const name = me.player?.name ?? '';
const said: string[] = [];
const step = (n: number): void => {
  for (let i = 0; i < n; i++) for (const ev of sim.step()) if (ev.type === 'say') said.push(ev.text);
};
const place = (e: Entity, x: number, y: number): void => {
  e.pos = { x, y };
  e.vel = { x: 0, y: 0 };
  e.z = e.prevZ = sim.tiles.ground(x, y);
  if (e.ai) [e.ai.goal, e.ai.path, e.ai.think] = [null, undefined, 400];
};
const logged = (what: string): boolean => !!book()?.log.some((e) => e.what === what && e.by === name);
const cried = (did: string): boolean => (CONTENT.talk.law.cry[did] ?? []).some((c) => said.includes(c));
/** A fresh deed each time: the spree memory forgets. */
const later = (): void => {
  sim.state.tick += L.hush + 1;
};

if (l && v) {
  const vill = folk().filter((e) => e.npc?.role !== 'guard');
  const w = vill[0];
  const guard = folk().find((e) => e.npc?.role === 'guard');
  check('the village has folk and a guard', !!w && !!guard && vill.length > 2);
  if (w && guard) {
    const spot = { x: v.cx + 0.5, y: v.cy + 0.5 };
    place(me, spot.x, spot.y);
    for (const e of folk()) if (e !== w && Math.hypot(e.pos.x - spot.x, e.pos.y - spot.y) < L.see * 2) place(e, spot.x + 400 + e.id, spot.y + 400);
    place(guard, spot.x + 30, spot.y);
    place(w, spot.x + 3, spot.y + 1);

    // A family's chest: what spills out is still theirs.
    const chest = ctx.spawn('chest', spot.x + 1.2, spot.y, { site: l.id });
    sim.state.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: chest.id });
    step(2);
    const goods = [...sim.state.entities.values()].filter((e) => e.item && !e.dead && Math.hypot(e.pos.x - chest.pos.x, e.pos.y - chest.pos.y) < 4);
    check('goods spilled from a place\'s chest keep its mark', goods.length > 0 && goods.every((e) => e.site === l.id), `${goods.length} ${goods.map((e) => e.site)}`);
    const g0 = goods[0];
    if (g0) {
      sim.state.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: g0.id });
      step(3);
      check('taking them in sight of its folk is theft', logged('thieved') && (book()?.wanted?.[name] ?? 0) >= L.least);
    }
    step(L.every + 1);
    check('and the watch comes', guard.ai?.arrest?.who === me.id);

    // Its field and house walls: on the ground and in the 3D layer.
    const smash = (x: number, y: number, z: number, by: Entity = me): void => {
      later();
      const target = z === GROUND_Z ? ({ kind: 'tile', x, y } as const) : ({ kind: 'cell', x, y, z } as const);
      sim.state.queues.effects.push({ target, effects: [{ type: 'damage', amount: 5000, kind: 'blunt' }], source: by.id, from: { x: by.pos.x, y: by.pos.y }, swing: 'overhead' });
      step(2);
    };
    const tx = Math.floor(spot.x + 2);
    const ty = Math.floor(spot.y - 1);
    ctx.matter.setKind(tx, ty, GROUND_Z, ctx.content.tileIds['wheat'] ?? 0);
    const owed0 = book()?.wanted?.[name] ?? 0;
    const st0 = standingOf(book(), name);
    smash(tx, ty, GROUND_Z);
    check('reaping its wheat in sight is theft: cried, noted, owed', cried('pilfered') && logged('thieved') && (book()?.wanted?.[name] ?? 0) > owed0 && (standingOf(book(), name)) < st0, `${said.slice(-2)} ${book()?.wanted?.[name]}`);
    const grain = [...sim.state.entities.values()].filter((e) => e.item && !e.dead && Math.hypot(e.pos.x - (tx + 0.5), e.pos.y - (ty + 0.5)) < 3);
    check('the grain it gave is still the village\'s', grain.length > 0 && grain.every((e) => e.site === l.id));
    // Smashing again at once is one spree: the fine grows, the standing does not fall again.
    const st1 = standingOf(book(), name);
    const owed1 = book()?.wanted?.[name] ?? 0;
    ctx.matter.setKind(tx, ty, GROUND_Z, ctx.content.tileIds['wheat'] ?? 0);
    sim.state.tick -= L.hush + 1;
    smash(tx, ty, GROUND_Z);
    sim.state.tick -= L.hush + 1;
    check('a spree is one note: the fine grows, standing holds', (book()?.wanted?.[name] ?? 0) > owed1 && (standingOf(book(), name)) === st1);
    // A wild spot (grass) is nobody's.
    later();
    const owed2 = book()?.wanted?.[name] ?? 0;
    ctx.matter.setKind(tx, ty, GROUND_Z, ctx.content.tileIds['sand'] ?? 0);
    smash(tx, ty, GROUND_Z);
    check('breaking what nobody made is nothing', (book()?.wanted?.[name] ?? 0) === owed2);

    // A wall of one of its houses (3D layer).
    let cell: { x: number; y: number; z: number } | undefined;
    for (let r = 4; r < l.radius && !cell; r += 2) {
      for (let a = 0; a < 24 && !cell; a++) {
        const x = Math.floor(l.pos.x + Math.cos(a / 3.82) * r);
        const y = Math.floor(l.pos.y + Math.sin(a / 3.82) * r);
        const gz = Math.floor(ctx.tiles.ground(x + 0.5, y + 0.5));
        for (let z = gz; z < gz + 3 && !cell; z++) {
          const inf = ctx.matter.info(x, y, z);
          if (inf && z !== GROUND_Z && inf.durability !== undefined && inf.breaksInto !== undefined) cell = { x, y, z };
        }
      }
    }
    check('a house wall in the village', !!cell);
    if (cell) {
      place(me, cell.x + 1.5, cell.y + 0.5);
      for (let k = 1; k < 8 && !ctx.matter.clearLine(w.pos.x, w.pos.y, w.z + 1.5, cell.x + 0.5, cell.y + 0.5, cell.z + 0.4); k++) place(w, cell.x + 0.5 + k, cell.y + 0.5 + (k % 2));
      // (Looking at it: a deed behind someone's back is seen from less far.)
      const at = ctx.matter.place(cell.x, cell.y, cell.z);
      w.angle = Math.atan2(at.y - w.pos.y, at.x - w.pos.x);
      const ai = w.ai;
      if (ai) Object.assign(ai, { mode: 'idle', goal: null, think: 1e9, yaw: w.angle });
      said.length = 0;
      const n0 = book()?.log.filter((e) => e.what === 'vandal').length ?? 0;
      const owed3 = book()?.wanted?.[name] ?? 0;
      smash(cell.x, cell.y, cell.z);
      if (ai) ai.think = 0;
      const owedOwn = book()?.wanted?.[name] ?? 0;
      later();
      const own = { x: Math.floor(me.pos.x) + 1, y: Math.floor(me.pos.y) + 1, z: Math.floor(ctx.tiles.ground(me.pos.x + 1, me.pos.y + 1)) };
      const wallKit = CONTENT.recipes['timberWall'];
      const laid = wallKit && build(ctx, me, wallKit, 'timberWall', own);
      if (ai) ai.think = 1e9;
      smash(own.x, own.y, own.z);
      check('breaking a wall you built yourself is nobody\'s business', !!laid && (book()?.wanted?.[name] ?? 0) === owedOwn, `${owedOwn} -> ${book()?.wanted?.[name] ?? 0}`);
      if (ai) ai.think = 0;
      check('breaking a house wall in sight is a deed too', (book()?.wanted?.[name] ?? 0) > owed3 && cried('smashed'), `${n0} ${owed3} -> ${book()?.wanted?.[name]}`);
      place(me, spot.x, spot.y);
      place(w, spot.x + 3, spot.y + 1);
    }

    // Setting its field alight.
    later();
    said.length = 0;
    ctx.matter.setKind(tx, ty, GROUND_Z, ctx.content.tileIds['wheat'] ?? 0);
    ctx.matter.set('wet', tx, ty, GROUND_Z, 0);
    sim.state.queues.effects.push({ target: { kind: 'tile', x: tx, y: ty }, effects: [{ type: 'heat', amount: 50 }], source: me.id, from: null });
    step(2);
    check('setting its field alight in sight is arson', logged('arson') && cried('burned'), said.slice(-2).join('|'));

    // Someone's bed.
    later();
    said.length = 0;
    const bed = ctx.spawn('bed', spot.x + 1, spot.y + 1, { site: l.id });
    sim.state.queues.use.push({ player: me.id, tileX: 0, tileY: 0, z: 0, entity: bed.id });
    step(2);
    check('lying in a family\'s bed in sight is trespass', logged('trespass') && cried('trespass'));

    // Not only travellers: a hired hand (no longer the village's own) wrecking its field is judged, and the watch turns on them.
    said.length = 0;
    const visitor = folk().find((e) => e !== w && e !== guard && e.npc?.role !== 'guard' && !!e.actor && !!e.ai && !!CONTENT.things[e.def]?.talk);
    if (visitor?.npc) {
      const side = visitor.faction;
      visitor.faction = CONTENT.rules.factions.player;
      place(visitor, tx + 1.5, ty + 0.5);
      place(guard, spot.x + 20, spot.y);
      const owedMe = book()?.wanted?.[name];
      ctx.matter.setKind(tx, ty, GROUND_Z, ctx.content.tileIds['wheat'] ?? 0);
      smash(tx, ty, GROUND_Z, visitor);
      check('a hired hand seen reaping its field: the cry, and the watch turns on them', cried('pilfered') && (guard.ai?.feels?.[visitor.id] ?? 0) < -0.5, `${guard.ai?.feels?.[visitor.id]} cried=${cried('pilfered')}`);
      check('their deed is not put on the party', book()?.wanted?.[name] === owedMe);
      // Its own folk working its fields is no deed.
      visitor.faction = side;
      delete guard.ai?.feels?.[visitor.id];
      said.length = 0;
      ctx.matter.setKind(tx, ty, GROUND_Z, ctx.content.tileIds['wheat'] ?? 0);
      smash(tx, ty, GROUND_Z, visitor);
      check('its own folk reaping its field is nothing', !cried('pilfered') && (guard.ai?.feels?.[visitor.id] ?? 0) >= 0);
    } else check('someone to hire', false);
  }
}
if (failures()) {
  console.log(`${failures()} deed check(s) failed`);
  throw new Error('deed smoke failed');
}
console.log('deed smoke ok');
