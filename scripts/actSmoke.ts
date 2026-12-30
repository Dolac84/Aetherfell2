// DEEDS SEEN: what folk do shows and sounds as they do it (Actor.act): a bucket fills and is flung on fire, a grave is dug with a shovel while kin gather, stores are reached into, weddings draw guests, children play, sleepers snore; on the ground and on a built floor
import { calmSkies, check, failures, run, spawner, world } from './smokeKit';
import { CONTENT, beatRow, beatsBy } from '../src/content';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { GROUND_Z, addItem, shapeByte, type Entity, type SimContext, type SimEvent } from '../src/types';
import { act, embrace } from '../src/sim/acting';
import { waterNear } from '../src/sim/ai/bucketLine';
import { guestsTo, mournersTo } from '../src/sim/gathering';
import { carries } from '../src/sim/places/aftermath';

declare const process: { exit(c: number): void };
const { sim, me } = world();
const { spawn } = spawner(sim);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const S = sim.state;
calmSkies(sim);
S.weather.time = 0.45;
if (me.player) me.player.cheats = { ...(me.player.cheats ?? {}), god: true };
for (const e of [...S.entities.values()]) if (e.actor && e !== me) e.dead = true;
run(sim, 2);

/** Burning well, dry to the core. */
const alight = (x: number, y: number, z: number): void => {
  ctx.matter.set('wet', x, y, z, 0);
  ctx.matter.set('fuel', x, y, z, 255);
  ctx.matter.set('fire', x, y, z, 255);
};

// Every deed's row holds together: known sound stuff and motes, and a body can take the pose.
for (const [id, p] of Object.entries(CONTENT.postures)) {
  if (!p.beat) continue;
  check(`${id}: its beat uses things there are`, (!p.beat.sound || !!CONTENT.materials[p.beat.sound.hit]) && (!p.beat.motes || !!CONTENT.effects[p.beat.motes.burst]) && p.beat.at >= 0 && p.beat.at < 1);
}

for (const onCell of [false, true]) {
  const where = onCell ? 'on a built floor' : 'on the ground';
  const [x, y] = [Math.floor(me.pos.x) + (onCell ? 26 : 0), Math.floor(me.pos.y)];
  let floor = 0;
  const lowest = Math.ceil(Math.max(...[-9, 0, 9].flatMap((i) => [-9, 0, 9].map((j) => sim.tiles.ground(x + i, y + j)))));
  for (let i = -9; i <= 9; i++) for (let j = -9; j <= 9; j++) {
    sim.tiles.setKind(x + i, y + j, tileCode('grass'));
    if (onCell) S.volume.set(x + i, y + j, lowest + 1, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
  }
  floor = onCell ? lowest + 2 : 0;
  const at = (dx: number, dy: number): number => (onCell ? floor + 0.01 : sim.tiles.ground(x + dx, y + dy));
  const stand = (e: Entity, dx: number, dy: number): Entity => {
    e.pos = { x: x + dx, y: y + dy };
    e.z = e.prevZ = at(dx, dy);
    return e;
  };
  const folk = (name: string, dx: number, dy: number, thing = 'villager'): Entity => {
    const e = spawn(thing, x + dx, y + dy, { site: 0, npc: { name, role: thing === 'child' ? 'child' : 'farmer', home: { x, y }, haunts: {}, locationId: 0, questId: null, stock: [], ...(thing === 'child' ? { born: S.tick } : {}) } as unknown as NonNullable<Entity['npc']> });
    return stand(e, dx, dy);
  };
  stand(me, 6, 6);
  const heard: SimEvent[] = [];
  const go = (ticks: number, until: () => boolean): boolean => {
    for (let i = 0; i < ticks; i++) {
      heard.push(...sim.step());
      if (until()) return true;
    }
    return false;
  };

  // A traveller's own bucket: dipped full, and a swing flings it over a fire.
  const a = me.actor!;
  a.weapon = 'waterBucket';
  run(sim, 1);
  const f = { x: Math.floor(me.pos.x + Math.cos(me.angle) * 1.3), y: Math.floor(me.pos.y + Math.sin(me.angle) * 1.3), z: onCell ? floor - 1 : GROUND_Z };
  if (onCell) S.volume.set(f.x, f.y, f.z, shapeByte(shapeId('cube'), 0), tileCode('woodWall'));
  else sim.tiles.setKind(f.x, f.y, tileCode('woodFloor'));
  alight(f.x, f.y, f.z);
  a.swing = { dir: 'right', angle: 0, t: 0, strikeAt: 1, recover: 3, struck: false, power: 0 };
  const out = go(40, () => a.weapon === 'bucket');
  go(10, () => ctx.matter.get('fire', f.x, f.y, f.z) <= 0);
  check(`${where}: a swung bucket pours its water out in front, and the fire there goes out`, out && heard.some((e) => e.type === 'poured') && ctx.matter.get('fire', f.x, f.y, f.z) <= 0, `${a.weapon} ${ctx.matter.get('fire', f.x, f.y, f.z)}`);
  a.weapon = null;
  heard.length = 0;

  // A villager with one: to the well, filled, back and over the flames.
  const wx = x - 7;
  if (!onCell) sim.tiles.setKind(wx, y, tileCode('well'));
  if (!onCell) {
    check('water is found at a well', waterNear(ctx, { x, y }, 12)?.x === wx + 0.5);
    const e = folk('Ada Marsh', 0, 0);
    addItem(e.actor!.inventory, 'bucket', 1);
    check('someone with a bucket is known to have one', carries(ctx, e, 'draw') && !carries(ctx, e, 'dig'));
    const [bx, by] = [x + 3, y];
    sim.tiles.setKind(bx, by, tileCode('woodpile'));
    alight(bx, by, GROUND_Z);
    e.ai!.tend = { job: 'douse', place: 0, x: bx, y: by, z: GROUND_Z, until: S.tick + 20 * 90 };
    e.ai!.think = 0;
    let burning = false;
    const poses = new Set<string>();
    const done = go(20 * 40, () => {
      // Kept burning until water reaches it, however fast this wood would go.
      if (!heard.some((v) => v.type === 'poured' && v.x < bx + 3 && v.x > bx - 3 && v.y > y - 3)) alight(bx, by, GROUND_Z);
      else burning = ctx.matter.get('fire', bx, by, GROUND_Z) > 0;
      if (e.actor!.act) poses.add(e.actor!.act.stance);
      return !e.ai!.tend;
    });
    check('they fill it at the well and fling it on the burning stack until it is out', done && poses.has('dip') && poses.has('toss') && !burning, `${[...poses].join()} fire ${ctx.matter.get('fire', bx, by, GROUND_Z)}`);
    e.dead = true;
    sim.tiles.setKind(bx, by, tileCode('grass'));
  } else {
    // No water up here: earth, by the handful.
    const e = folk('Ada Marsh', 0, 0);
    const c = { x: x + 2, y, z: floor - 1 };
    S.volume.set(c.x, c.y, c.z, shapeByte(shapeId('cube'), 0), tileCode('woodWall'));
    alight(c.x, c.y, c.z);
    e.ai!.tend = { job: 'douse', place: 0, ...c, until: S.tick + 20 * 60 };
    e.ai!.think = 0;
    let smother = false;
    const done = go(20 * 50, () => {
      if (!smother) alight(c.x, c.y, c.z);
      smother ||= e.actor!.act?.stance === 'smother';
      return !e.ai!.tend;
    });
    check('with no bucket they beat a burning floor out with their hands', done && smother && ctx.matter.get('fire', c.x, c.y, c.z) <= 0, `${smother} ${ctx.matter.get('fire', c.x, c.y, c.z)}`);
    e.dead = true;
  }

  // Mourning: kin come first; the traveller who stands with them is thanked.
  const kin = [folk('Bo Hale', -3, -3), folk('Cass Hale', 3, -4), folk('Dov Reed', -4, 2)];
  for (const k of kin) k.ai!.tend = undefined;
  const came = mournersTo(ctx, 0, 'Old Hale', x, y);
  check(`${where}: kin are the first at a grave`, came.length >= 2 && came.slice(0, 2).every((e) => e.npc!.name.endsWith('Hale')), came.map((e) => e.npc!.name).join());
  stand(me, 2, 2);
  const warm = go(20 * 25, () => came.some((e) => (e.ai!.feels?.[me.id] ?? 0) > 0) && came.every((e) => e.actor!.act?.stance === 'mourn'));
  check(`${where}: they stand there with heads bowed, and warm to a traveller who stands with them`, warm, came.map((e) => `${e.actor!.act?.stance} ${e.ai!.feels?.[me.id]}`).join(' | '));
  for (const k of kin) delete k.ai!.tend;

  // A wedding.
  const [p, q] = [kin[0]!, kin[1]!];
  stand(p, 0, -1);
  stand(q, 3, -1);
  delete p.actor!.act;
  delete q.actor!.act;
  const g = folk('Eli Moss', -5, -5);
  guestsTo(ctx, 0, p, q);
  let [held, clapped] = [false, false];
  const hug = go(20 * 22, () => {
    held ||= p.actor!.act?.stance === 'embrace' && q.actor!.act?.stance === 'embrace';
    clapped ||= g.actor!.act?.stance === 'clap';
    return held && clapped;
  });
  check(`${where}: a pair just wed hold each other while the neighbours stand round and clap`, hug, `held ${held} clapped ${clapped} ${g.ai!.doing} ${g.pos.x - x},${g.pos.y - y}`);
  check(`${where}: nobody holds someone across the square`, !embrace(ctx, p, stand(me, 7, 7), 1));
  for (const e of [...kin, g]) e.dead = true;

  // Two children: they run at each other, hop and laugh.
  const kids = [folk('Fen Hale', -2, 0, 'child'), folk('Gil Reed', 2, 0, 'child')];
  let ran = false;
  const laughed = go(20 * 60, () => {
    ran ||= kids.some((e) => e.ai!.doing === 'play' && Math.hypot(e.vel.x, e.vel.y) > 1.5);
    return ran && kids.some((e) => e.actor!.act?.stance === 'play');
  });
  check(`${where}: children run about and laugh together`, laughed, `ran ${ran}`);
  for (const e of kids) e.dead = true;
  run(sim, 2);
  for (const id of Object.keys(me.actor!.sheet.needs ?? {})) me.actor!.sheet.needs![id] = 0;
}

// The beat runs by the sim's clock, so everyone near sees and hears the same stroke; a topped-up act keeps its time.
{
  act(S, me, 'dig', 2);
  const since = me.actor!.act!.since;
  run(sim, 30);
  act(S, me, 'dig', 2);
  const b = beatRow(CONTENT, me);
  check('an act carried on keeps its beat', me.actor!.act?.since === since && !!b && beatsBy(b.row, b.since, since + 18 * 4 * 2 - 1) > beatsBy(b.row, b.since, since + 8));
  run(sim, 60);
  check('and it ends', !me.actor!.act);
}
process.exit(failures() ? 1 : 0);
