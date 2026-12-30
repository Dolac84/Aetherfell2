// Headless checks for bows and arrows: drawing looses an arrow from the bag, it flies and drops, lodges in a wall (and falls when the wall goes), lodges in a body and rides with it, is picked back up, and archers draw and loose the same way; on the ground and on a 3D floor
import { Simulation } from '../src/sim';
import type { Entity, SimContext, SimEvent } from '../src/types';
import { addItem, emptyInput, shapeByte } from '../src/types';
import { CONTENT, bodyOf, enchantPlan, grownBy, itemDef, thingDef, ticksPerHour } from '../src/content';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { impacts } from '../src/sim/physics/impacts';
import { ArtBank, assemble } from '../src/render/entities/assembler';
import { check, failures, nextSeq, run, spawner, world } from './smokeKit';

const cube = shapeByte(shapeId('cube'), 0);
const stone = tileCode('stoneWall');
const BOW = 'gear:bow:yew:common~4242';
const ARROW = 'gear:arrow:iron:common~77';

// The tables: bows loose, arrows of each head differ, both come in makes.
{
  const bow = itemDef(CONTENT, BOW);
  check('a bow looses arrows', bow?.weapon?.shoots?.ammo === 'arrow' && (bow?.weapon?.shoots?.speed ?? 0) > 30, JSON.stringify(bow?.weapon?.shoots));
  const heads = new Map<string, { kind: string; bleeds: boolean }>();
  for (let m = 1; m < 400 && heads.size < 5; m++) {
    const d = itemDef(CONTENT, `gear:arrow:iron:common~${m}`);
    const word = d?.name.split(' ').find((w) => ['Broadhead', 'Bodkin', 'Barbed', 'Blunt', 'broadhead', 'bodkin', 'barbed', 'blunt'].includes(w))?.toLowerCase() ?? 'leaf';
    if (d?.weapon) heads.set(word, { kind: d.weapon.kind, bleeds: !!d.weapon.effects?.some((f) => f.type === 'status' && f.id === 'bleeding') });
  }
  check('arrows come in five heads', heads.size === 5, [...heads.keys()].join(','));
  check('a broadhead cuts, a blunt head bruises, a barbed one makes wounds bleed', heads.get('broadhead')?.kind === 'cut' && heads.get('blunt')?.kind === 'blunt' && !!heads.get('barbed')?.bleeds);
  const { me } = world();
  if (me.actor) {
    me.actor.weapon = ARROW;
    me.actor.inventory.length = 0;
    addItem(me.actor.inventory, ARROW, 20);
    addItem(me.actor.inventory, 'nightshade', 1);
    addItem(me.actor.inventory, 'aetherCrystal', 1);
  }
  const plan = enchantPlan(CONTENT, me);
  check('a vial of nightshade binds into a whole bunch of arrows at once', typeof plan !== 'string' && plan.bunch === 12 && plan.enchant === 'venom', JSON.stringify(plan));
  check('a bow takes an enchantment too', !!itemDef(CONTENT, 'gear:bow:yew:common:embers~4242')?.weapon?.effects?.length);
  check('arrows are ammo that flies point-first', itemDef(CONTENT, ARROW)?.ammo === 'arrow' && !!itemDef(CONTENT, ARROW)?.flies);
}

/** Moves you to level open ground with 30 m clear ahead along +x, nothing built on it (the test arena may sit on a hillside). */
function level(sim: Simulation, me: Entity): void {
  const t = sim.tiles;
  const from = { ...me.pos };
  for (let r = 0; r < 400; r += 6) {
    for (let a = 0; a < 16; a++) {
      const x = from.x + Math.cos(a * 0.39) * r;
      const y = from.y + Math.sin(a * 0.39) * r;
      const g = t.ground(x, y);
      let ok = true;
      for (let i = -3; ok && i <= 32; i++) for (let j = -3; ok && j <= 3; j++) ok = !t.blocked(x + i, y + j) && Math.abs(t.ground(x + i, y + j) - g) < 0.35 && t.waterLevel(x + i, y + j) < g;
      if (!ok) continue;
      me.pos.x = me.prev.x = x;
      me.pos.y = me.prev.y = y;
      me.z = me.prevZ = g;
      // Houses go up only once someone is near: look again when they have.
      run(sim, 20);
      const built = (i: number, j: number): boolean => sim.state.volume.solidBetween(x + i, y + j, g + 0.5, g + 6);
      for (let i = -3; ok && i <= 32; i++) for (let j = -3; ok && j <= 3; j++) ok = !built(i, j);
      if (!ok) continue;
      me.pos.x = me.prev.x = x;
      me.pos.y = me.prev.y = y;
      me.z = me.prevZ = t.ground(x, y);
      me.vel.x = me.vel.y = me.vz = 0;
      return;
    }
  }
  throw new Error('no level ground for the bow checks');
}

/** A stone floor round the spot (raised) and the height to stand at. */
function floorAt(sim: Simulation, x: number, y: number, z: number, raised: boolean): number {
  if (!raised) return z;
  const z0 = Math.floor(z) + 2;
  for (let j = -14; j <= 14; j++) for (let i = -4; i <= 30; i++) sim.state.volume.set(Math.floor(x) + i, Math.floor(y) + j, z0, cube, stone);
  return z0 + 1;
}

/** A wall of stone cells `ahead` metres along +x from (x, y), from `z` up. */
function wall(sim: Simulation, x: number, y: number, z: number, ahead: number, on = true): void {
  for (let j = -3; j <= 3; j++) for (let k = 0; k < 4; k++) sim.state.volume.set(Math.floor(x + ahead), Math.floor(y) + j, Math.floor(z) + k, on ? cube : 0, on ? stone : 0);
}

/** Holds attack for `ticks`, lets go, and steps `after` more: what happened. */
function shoot(sim: Simulation, ticks: number, after: number, pitch = 0): SimEvent[] {
  const evs: SimEvent[] = [];
  for (let t = 0; t <= ticks + after; t++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(nextSeq(), 0), pitch, attack: t < ticks } });
    evs.push(...sim.step());
  }
  return evs;
}

const arrowsOf = (e: Entity): number => e.actor?.inventory.filter((s) => itemDef(CONTENT, s.id)?.ammo === 'arrow').reduce((n, s) => n + s.count, 0) ?? 0;
const flying = (sim: Simulation, by?: number): Entity[] => [...sim.state.entities.values()].filter((o) => !o.dead && o.item && itemDef(CONTENT, o.item.id)?.flies && (by === undefined || o.thrownBy === by || o.stuck));

// A quick click still brings the arrow to the string before it flies.
{
  const { sim, me } = world();
  level(sim, me);
  if (me.actor) {
    me.actor.weapon = BOW;
    addItem(me.actor.inventory, ARROW, 5);
  }
  const set = itemDef(CONTENT, BOW)?.weapon?.shoots?.set ?? 0;
  const soon = shoot(sim, 1, set - 3).some((e) => e.type === 'loose');
  check('a clicked bow looses only once the arrow is on the string', set > 3 && !soon && shoot(sim, 0, 6).some((e) => e.type === 'loose' && e.ammo));
}

for (const raised of [false, true]) {
  const where = raised ? 'on a 3D floor' : 'on the ground';

  // Drawn and let go: one arrow leaves the bag, flies fast, and lodges in the wall ahead, standing out of it in the air.
  {
    const { sim, me } = world();
    level(sim, me);
    const z = floorAt(sim, me.pos.x, me.pos.y, me.z, raised);
    me.z = me.prevZ = z;
    me.angle = 0;
    if (me.actor) {
      me.actor.weapon = BOW;
      me.actor.inventory.length = 0;
      addItem(me.actor.inventory, ARROW, 5);
    }
    wall(sim, me.pos.x, me.pos.y, z, 14);
    const evs = shoot(sim, 30, 1);
    const loosed = evs.find((e) => e.type === 'loose' && e.entity === me.id);
    check(`drawing a bow and letting go looses ${where}`, !!loosed && loosed.type === 'loose' && loosed.ammo && loosed.power > 0.9);
    check(`one arrow leaves the bag ${where}`, arrowsOf(me) === 4, String(arrowsOf(me)));
    const a = flying(sim)[0];
    check(`the arrow flies fast ${where}`, !!a && Math.hypot(a.vel.x, a.vel.y) > 30, a ? `${a.vel.x.toFixed(1)}` : 'none');
    const lodged = shoot(sim, 0, 20).find((e) => e.type === 'lodge');
    check(`it lodges in the wall ${where}`, !!lodged && !!a?.stuck && !a.dead && a.pos.x > me.pos.x + 12.5 && a.pos.x < me.pos.x + 14.2, a ? `${a.pos.x - me.pos.x}` : '');
    const zStuck = a?.z ?? 0;
    shoot(sim, 0, 40);
    check(`it stays standing out of the wall, not falling ${where}`, !!a?.stuck && Math.abs((a?.z ?? 0) - zStuck) < 1e-6 && (a?.z ?? 0) > z + 0.3, `${a?.stuck ? 'stuck' : 'loose'} ${(a?.z ?? 0) - zStuck} ${(a?.z ?? 0) - z}`);
    // The wall goes: what held it is gone, and it falls.
    wall(sim, me.pos.x, me.pos.y, z, 14, false);
    shoot(sim, 0, 80);
    check(`with the wall gone it falls ${where}`, !!a && !a.stuck && a.z < zStuck - 0.5, a ? `${a.z} ${zStuck}` : '');
    // Picked back up.
    if (a) {
      me.pos.x = me.prev.x = a.pos.x - 1;
      me.pos.y = me.prev.y = a.pos.y;
      sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(nextSeq(), 0), pickUp: a.id } });
      sim.step();
    }
    check(`a spent arrow can be picked back up ${where}`, arrowsOf(me) === 5 || (!!a?.dead && arrowsOf(me) >= 4), String(arrowsOf(me)));
    // Each shot wears the bow; a dry string does not.
    const sound = (): number => itemDef(CONTENT, me.actor?.weapon ?? '')?.wear ?? itemDef(CONTENT, me.actor?.weapon ?? '')?.durability ?? 0;
    const fresh = itemDef(CONTENT, BOW)?.durability ?? 0;
    for (let n = 0; n < 6; n++) {
      if (me.actor) addItem(me.actor.inventory, ARROW, 1);
      shoot(sim, 30, 30);
    }
    const worn = sound();
    check(`shooting wears the bow ${where}`, worn < fresh - 3 && worn > 0, `${fresh} -> ${worn}`);
    // With none left the string only snaps.
    if (me.actor) me.actor.inventory.length = 0;
    const dry = shoot(sim, 10, 2).find((e) => e.type === 'loose');
    check(`a dry string does not wear it ${where}`, sound() === worn);
    check(`with no arrows nothing flies ${where}`, !!dry && dry.type === 'loose' && !dry.ammo && flying(sim, me.id).every((o) => !!o.stuck || o.thrownBy !== me.id));
  }

  // Into a body: it hurts, goes in, rides along as the body moves, and falls loose when the body dies.
  {
    const { sim, me } = world();
    level(sim, me);
    const z = floorAt(sim, me.pos.x, me.pos.y, me.z, raised);
    me.z = me.prevZ = z;
    me.angle = 0;
    if (me.actor) {
      me.actor.weapon = BOW;
      me.actor.inventory.length = 0;
      addItem(me.actor.inventory, ARROW, 3);
    }
    const foe = spawner(sim).spawn('raider', me.pos.x + 9, me.pos.y, { z, prevZ: z });
    foe.hp = foe.maxHp = 1e5;
    if (foe.ai) foe.ai.think = 1e9;
    if (foe.actor) foe.actor.weapon = null;
    // Bare: whatever plate it rolled would turn the point (armour is fightChoiceSmoke's).
    delete foe.worn;
    const evs = shoot(sim, 30, 12);
    const hurt = evs.find((e) => e.type === 'hit' && e.target === foe.id);
    check(`an arrow into a body hurts it ${where}`, !!hurt && hurt.type === 'hit' && hurt.damage >= 4, hurt && hurt.type === 'hit' ? String(hurt.damage) : 'no hit');
    const a = flying(sim).find((o) => o.stuck?.in === foe.id);
    check(`it goes in and stays in the body ${where}`, !!a);
    foe.pos.x += 3;
    foe.pos.y += 2;
    shoot(sim, 0, 3);
    check(`it rides along with the body ${where}`, !!a && Math.hypot(a.pos.x - foe.pos.x, a.pos.y - foe.pos.y) < 0.6, a ? `${Math.hypot(a.pos.x - foe.pos.x, a.pos.y - foe.pos.y)}` : '');
    sim.state.queues.effects.push({ target: { kind: 'entity', id: foe.id }, effects: [{ type: 'damage', amount: 1e6, kind: 'cut' }], source: me.id, from: null });
    shoot(sim, 0, 60);
    check(`when the body dies the arrow falls loose ${where}`, !!a && !a.dead && !a.stuck && Math.abs(a.z - z) < 0.6, a ? `${a.z - z}` : '');
  }

  // An enchanted arrow from an enchanted bow: both magics land together (the bow's fire, the shaft's venom).
  {
    const { sim, me } = world();
    level(sim, me);
    const z = floorAt(sim, me.pos.x, me.pos.y, me.z, raised);
    me.z = me.prevZ = z;
    me.angle = 0;
    if (me.actor) {
      me.actor.weapon = 'gear:bow:yew:common:embers~4242';
      me.actor.inventory.length = 0;
      addItem(me.actor.inventory, 'gear:arrow:iron:common:venom~77', 12);
    }
    const foe = spawner(sim).spawn('raider', me.pos.x + 9, me.pos.y, { z, prevZ: z });
    foe.hp = foe.maxHp = 1e5;
    if (foe.ai) foe.ai.think = 1e9;
    if (foe.actor) foe.actor.weapon = null;
    // Bare, as for the plain shot: plate would keep the fire off as well as the point.
    delete foe.worn;
    let alight = false;
    let sent = false;
    let venom = false;
    // Embers catch about half the time: a few shots at it.
    for (let t = 0; t < 420 && !(alight && t % 42 === 0); t++) {
      if (t % 42 === 0 && t > 0) [foe.pos.x, foe.pos.y] = [me.pos.x + 9, me.pos.y];
      shoot(sim, t % 42 === 0 ? 30 : 0, 1);
      sent ||= flying(sim).some((o) => o.sentBy === me.actor?.weapon && !o.stuck);
      venom ||= (foe.status.poisoned ?? 0) > 0;
      alight ||= (foe.status.burning ?? 0) > 0;
    }
    check(`the bow's magic rides the shot ${where}`, sent);
    check(`the shaft's venom lands ${where}`, venom, JSON.stringify(foe.status));
    check(`the bow's fire lands on top ${where}`, alight, JSON.stringify(foe.status));
    // A rime bow's arrow snuffs a torch in the hand it strikes; an ember arrow lights it again.
    // (Nothing in its bag to throw back: a fire pot in the archer's face spoils the shot.)
    if (foe.actor) [foe.actor.weapon, foe.actor.inventory.length] = ['torch', 0];
    if (me.actor) {
      me.actor.weapon = 'gear:bow:yew:common:rime~4242';
      addItem(me.actor.inventory, ARROW, 2);
    }
    // (Back in front of you and facing you, as it ran from the fire; facing you it sees the shots, so no noise wakes it.)
    const stand = (): void => {
      foe.pos = { x: me.pos.x + 9, y: me.pos.y };
      foe.prev = { ...foe.pos };
      foe.vel = { x: 0, y: 0 };
      foe.angle = Math.PI;
      if (foe.ai) Object.assign(foe.ai, { think: 1e9, mode: 'idle', goal: null, yaw: Math.PI });
      // (Not still alight from the fire arrows: a burning body's heat lights its torch again at once.)
      delete foe.status.burning;
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) sim.tiles.setFire(Math.floor(foe.pos.x) + i, Math.floor(foe.pos.y) + j, 0);
    };
    // Passers-by must not step into the shot.
    for (const o of sim.state.entities.values()) if (o.actor && o !== me && o !== foe && Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y) < 30) o.pos.y += 60;
    stand();
    shoot(sim, 30, 12);
    const snuffed = !!foe.actor?.weapon?.startsWith('spentTorch');
    check(`a frost arrow snuffs a held torch ${where}`, snuffed, String(foe.actor?.weapon));
    if (me.actor) me.actor.weapon = 'gear:bow:yew:common:embers~4242';
    // Still chilled, the frost on the body would snuff it again.
    delete foe.status.chilled;
    stand();
    shoot(sim, 30, 12);
    check(`a fire arrow lights it again ${where}`, snuffed && !!foe.actor?.weapon?.startsWith('torch'), String(foe.actor?.weapon));
  }

  // A raider archer draws on you and looses, with the same draw a player makes (held to full, not a tap).
  {
    const { sim, me } = world();
    level(sim, me);
    const z = floorAt(sim, me.pos.x, me.pos.y, me.z, raised);
    me.z = me.prevZ = z;
    me.hp = me.maxHp = 1e7;
    const guard = spawner(sim).spawn('raider', me.pos.x + 8, me.pos.y, { z, prevZ: z });
    if (guard.actor) {
      guard.actor.weapon = BOW;
      guard.actor.inventory.length = 0;
      addItem(guard.actor.inventory, ARROW, 6);
    }
    // One who would rather shoot than close in (likes are rolled per person).
    if (guard.ai?.likes) guard.ai.likes.shoot = 9;
    const foe = me;
    let loosed = 0;
    let hits = 0;
    let drawn = 0;
    for (let t = 0; t < 400; t++) {
      for (const ev of shoot(sim, 0, 0)) {
        if (ev.type === 'loose' && ev.entity === guard.id && ev.ammo) loosed++;
        if (ev.type === 'hit' && ev.target === foe.id && ev.source === guard.id) hits++;
      }
      if (guard.actor?.charge) drawn++;
      guard.pos.x = guard.prev.x = me.pos.x + 8;
      guard.pos.y = guard.prev.y = me.pos.y;
    }
    check(`an archer draws and looses at a foe ${where}`, loosed >= 2 && arrowsOf(guard) <= 4 && drawn >= loosed * 15, `${loosed} loosed, ${arrowsOf(guard)} left, ${drawn} ticks drawing`);
    check(`an archer's arrows strike home ${where}`, hits >= 1, `${hits} hits of ${loosed}`);
  }
}

// A child's body is its picture at every age: a shot over its head or past its side misses, one at its chest strikes.
{
  const { sim, me } = world();
  const art = CONTENT.art.child;
  const pic = art && new ArtBank(assemble('child', art, 0), 1).sprite('idle', 0, 2);
  const rows = pic ? Array.from({ length: pic.h }, (_, y) => y).filter((y) => pic.px.subarray(y * pic.w, (y + 1) * pic.w).some((c) => c)) : [];
  const drawn = pic ? ((rows[rows.length - 1] ?? 0) - (rows[0] ?? 0) + 1) * (pic.worldH / pic.h) : 0;
  const c = (sim as unknown as { ctx: SimContext }).ctx;
  const npc = { name: 'Fen Hale', role: 'child', home: { ...me.pos }, haunts: {}, locationId: -1, questId: null, stock: [], born: 0 } as unknown as NonNullable<Entity['npc']>;
  const kid = c.spawn('child', me.pos.x + 60, me.pos.y, { z: 40, npc });
  const shot = (up: number, off: number): boolean => {
    const e = c.spawn('item', kid.pos.x + off, kid.pos.y, { z: kid.z + up, item: { id: ARROW, count: 1 } });
    e.vel.y = 25;
    const hit = impacts(c, e, thingDef(CONTENT, 'item'), false, 25, null);
    sim.state.entities.delete(e.id);
    e.dead = true;
    return hit;
  };
  for (const [age, share] of [['newborn', 0], ['nearly grown', 1]] as const) {
    npc.born = sim.state.tick - CONTENT.rules.family.grown * 24 * ticksPerHour(CONTENT) * share;
    const tall = drawn * grownBy(CONTENT, sim.state.tick, kid);
    const box = bodyOf(CONTENT, sim.state.tick, kid).height;
    const [over, past, chest] = [shot(tall + 0.4, 0), shot(tall * 0.6, 0.6), shot(tall * 0.6, 0)];
    check(`a ${age} child is struck where it is drawn and nowhere else`, Math.abs(box - tall) < 0.05 && !over && !past && chest, `${box.toFixed(2)} m, drawn ${tall.toFixed(2)} m; over ${over}, past ${past}, chest ${chest}`);
  }
}
if (failures() > 0) throw new Error(`${failures()} bow check(s) failed`);
console.log('bowSmoke ok');
