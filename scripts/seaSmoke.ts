// The living sea: fishers net and land a catch, merchants tie up and trade, sea wolves chase, board and rob, raiders come up the beach, and a boat left behind goes back to its record with its hold
import { check, failures } from './smokeKit';
import { atSea } from './seaKit';
import { foul } from '../src/sim/adrift';
import { handsOf } from '../src/sim/craft/company';
import { heldFast } from '../src/sim/craft/grapnel';
import { hunt } from '../src/sim/craft/seaChase';
import { CONTENT } from '../src/content';
import { holdOf } from '../src/sim/craft/netting';
import { landfall } from '../src/sim/groupRoutes';
import type { Group } from '../src/types';

// (A serpent haunts these grounds: it has its own checks in beastSmoke.)
for (const h of [...CONTENT.habitats]) if (h.thing === 'seaSerpent') (CONTENT.habitats as unknown[]).splice(CONTENT.habitats.indexOf(h), 1);

const { s, me, ctx, run, put, haven, company, send, grounds, shipOf } = atSea();
const beach = landfall(ctx, 'fishers', haven);
const pier = landfall(ctx, 'merchants', haven);
if (!beach || !pier) throw new Error('the haven has no landing');
const noted = (what: string): number => (s.ledger?.books[haven.id]?.log ?? []).filter((l) => l.what === what).length;
const count = (l: readonly { count: number }[] | undefined): number => (l ?? []).reduce((n, q) => n + q.count, 0);
const inHold = (g: Group): number => { const e = shipOf(g); return e ? count(holdOf(ctx, e)?.stored) : 0; };
/** Runs until `done`, at most `ticks`. */
const until = (ticks: number, done: () => boolean, each?: () => void): boolean => {
  for (let k = 0; k < ticks; k += 20) {
    each?.();
    run(20);
    if (done()) return true;
  }
  return false;
};
const clear = (): void => {
  for (const g of s.groups?.list ?? []) {
    const e = shipOf(g);
    if (!e) continue;
    for (const h of handsOf(ctx, e)) s.entities.delete(h.id);
    s.entities.delete(e.id);
  }
  if (s.groups) s.groups.list = [];
};

{
  const at = grounds(beach.at);
  put(at.x - 15, at.y, 1);
  const g = company('fishers');
  send(g, 'fish', beach.at, at, undefined, 0.93);
  let shot = false;
  const hold = until(6000, () => inHold(g) > 0, () => {
    const e = shipOf(g);
    if (e) put(e.pos.x - 18, e.pos.y, 1);
    if (e && [...ctx.query.near(e.pos.x, e.pos.y, 30)].some((o) => o.def === 'seineNet')) shot = true;
  });
  check('fishers shoot their net on the grounds', shot);
  check('what the net brought up goes down in the hold', hold, `${inHold(g)} fish`);
  const had = inHold(g);
  put(at.x + 900, at.y, 1);
  run(60);
  check('left behind, the boat goes back to its record with its catch', !shipOf(g) && count(g.cargo) === had, `${count(g.cargo)} of ${had}`);
  check('the record is plain data that saves', JSON.stringify(JSON.parse(JSON.stringify(s.groups))) === JSON.stringify(s.groups));
  clear();
}
{
  put(beach.at.x + Math.cos(beach.yaw) * 14, beach.at.y + Math.sin(beach.yaw) * 14, 4);
  const g = company('fishers');
  g.cargo = [{ id: 'cod', count: 20 }];
  send(g, 'landCatch', grounds(beach.at), beach.at, haven.id, 0.85);
  const n = noted('fishLanded');
  check('the catch is landed at the beach and sold in town', until(9000, () => noted('fishLanded') > n), `${count(g.cargo)} left`);
  clear();
}
{
  put(pier.at.x + 8, pier.at.y + 30, 3);
  const g = company('merchants');
  g.cargo = [{ id: 'stockfish', count: 12 }];
  send(g, 'seaTrade', grounds(pier.at), pier.at, haven.id, 0.88);
  check('a cog comes in and ties up at the pier', until(4000, () => !!shipOf(g)?.craft?.moor));
  const inland = (): number => { const e = shipOf(g); return e ? handsOf(ctx, e).filter((h) => h.aboard === undefined && Math.hypot(h.pos.x - e.pos.x, h.pos.y - e.pos.y) > 25).length : 0; };
  check('her people go ashore to deal, along the pier into town', until(5000, () => inland() >= 2), `${inland()} ashore`);
  check('the trade by sea is on the town\'s books', noted('seaTrade') > 0);
  put(pier.at.x, pier.at.y + 12, 3);
  g.end = Math.min(g.end, s.tick + 1500);
  check('dealt, they come back along the pier and aboard', until(9000, () => { const e = shipOf(g); return !!e && handsOf(ctx, e).length >= 4 && handsOf(ctx, e).every((h) => h.aboard === e.id); }));
  check('she backs off the pier and puts to sea', until(6000, () => { const e = shipOf(g); return !!e && !e.craft?.moor && Math.hypot(e.pos.x - pier.at.x, e.pos.y - pier.at.y) > 25; }, () => { if (g.stage === 'there') g.end = Math.min(g.end, s.tick + 60); }));
  clear();
}
{
  const at = grounds(beach.at);
  put(at.x, at.y, 3);
  const f = company('fishers');
  send(f, 'landCatch', at, beach.at, haven.id, 0.05);
  f.cargo = [{ id: 'cod', count: 20 }];
  const g = company('seaWolves');
  send(g, 'seaHunt', { x: at.x + 90, y: at.y - 60 }, at, f.id, 0.3);
  let held = false;
  let boarded = false;
  let fell = 0;
  const ends = until(5000, () => held && boarded && (count(g.cargo) + inHold(g) > 0 || !shipOf(f) || !shipOf(g)), () => {
    const [a, b] = [shipOf(f), shipOf(g)];
    if (a) put(a.pos.x - 25, a.pos.y, 1);
    if (!a || !b) return;
    held ||= !!heldFast(ctx, a) || !!heldFast(ctx, b);
    boarded ||= handsOf(ctx, b).some((h) => h.aboard === a.id);
    for (const h of [...handsOf(ctx, a), ...handsOf(ctx, b)]) if (h.z > Math.max(a.z, b.z) + 9) fell++;
  });
  check('sea wolves run a boat down and hook her', held);
  check('they go over the side onto her deck', boarded);
  check('it is settled one way or the other', ends, `wolves ${count(g.cargo) + inHold(g)}, fishers ${inHold(f)}`);
  check('nobody is thrown up a mast', fell === 0, `${fell}`);
  clear();
}
{
  // After dark a ship is hunted by her lights: 160 m off, a lamp gives her away and the shutter hides her.
  const day = s.weather.time;
  s.weather.time = 0.02;
  const at = grounds(beach.at);
  put(at.x, at.y, 3);
  const f = company('fishers');
  send(f, 'landCatch', at, beach.at, haven.id, 0.05);
  const g = company('seaWolves');
  send(g, 'seaHunt', { x: at.x + 90, y: at.y - 60 }, at, f.id, 0.3);
  until(400, () => !!shipOf(f) && !!shipOf(g));
  const [a, b] = [shipOf(f), shipOf(g)];
  const lamp = a && [...s.entities.values()].find((o) => o.ride?.craft === a.id && CONTENT.things[o.def]?.turns);
  if (a && b && lamp) {
    a.pos = { x: b.pos.x - 160, y: b.pos.y };
    run(3);
    const looks = (): boolean => {
      delete g.hit;
      hunt(ctx, g, b, handsOf(ctx, b), [me]);
      return b.craft?.course?.by === a.id;
    };
    const shutter = (): void => { s.queues.use.push({ player: me.id, entity: lamp.id } as never); me.pos = { ...lamp.pos }; me.z = lamp.z; run(1); a.pos = { x: b.pos.x - 160, y: b.pos.y }; run(1); };
    if (b.craft?.course) delete b.craft.course.by;
    check('a lamp on deck gives a ship away after dark', looks());
    const was = lamp.def;
    shutter();
    check('E shutters the lamp, and shut it gives no light', lamp.def !== was && !CONTENT.things[lamp.def]?.light, lamp.def);
    check('showing no light, she slips a hunter in the dark', !looks() && !looks());
    s.weather.time = 0.5;
    check('by day no shutter hides her', looks());
    const drift = s.weather.drift;
    s.weather.hold = 1;
    for (let i = 0; i < 60 && foul(ctx, a.pos) < 0.95; i++) s.weather.drift = { x: i * 900, y: 0 };
    check('a squall hides her even by day', !looks() && !looks(), `rain ${foul(ctx, a.pos).toFixed(2)}`);
    delete s.weather.hold;
    s.weather.drift = drift;
  } else check('two ships out at night', false, `${!!a} ${!!b} ${!!lamp}`);
  s.weather.time = day;
  clear();
}
{
  put(beach.at.x + Math.cos(beach.yaw) * 20, beach.at.y + Math.sin(beach.yaw) * 20, 4);
  const g = company('seaWolves');
  send(g, 'shoreRaid', grounds(beach.at), beach.at, haven.id, 0.88);
  const inland = (): number => { const e = shipOf(g); return e ? handsOf(ctx, e).filter((h) => h.aboard === undefined && Math.hypot(h.pos.x - e.pos.x, h.pos.y - e.pos.y) > 12).length : 0; };
  // (Nobody else about: a trader or a shark on the sand would keep them fighting by their boat.)
  const alone = (): void => { const e = shipOf(g); const ours = e ? handsOf(ctx, e) : []; for (const o of [...s.entities.values()]) if (o.actor && !o.player && !ours.includes(o) && Math.hypot(o.pos.x - beach.at.x, o.pos.y - beach.at.y) < 80) s.entities.delete(o.id); };
  check('raiders run up the beach and go inland', until(5000, () => inland() >= 2, alone), `${inland()} ashore`);
}
console.log(failures() ? `${failures()} FAILED` : 'sea checks pass');
if (failures()) throw new Error('sea checks failed');
