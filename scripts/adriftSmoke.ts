// What the sea does with ships: storms keep crews in and sink those caught out, a lost ship drifts to be found, and a fished-out ground sends boats home light
import { check, failures } from './smokeKit';
import { atSea } from './seaKit';
import { holdOf } from '../src/sim/craft/netting';
import { arrive, lose } from '../src/sim/groupClock';
import { foul, peril, weatherbound } from '../src/sim/adrift';
import { landfall } from '../src/sim/groupRoutes';
import { settleNotes } from '../src/sim/places/placeSystem';
import { herdLeft, herdTake } from '../src/sim/herds';

const { s, ctx, run, put, haven, company, send, grounds } = atSea(7);
const beach = landfall(ctx, 'fishers', haven);
if (!beach) throw new Error('no landing');
const out = grounds(beach.at);
const G = s.groups;
if (!G) throw new Error('no groups');

// Weather: the same crew stays in when it pours, a bolder one still goes.
const w = { ...s.weather };
let wild = 0;
let squall = out;
s.weather.hold = 1;
for (let k = 0; k < 4000 && wild < 0.6; k++) {
  const at = { x: out.x + ((k * 7919) % 6000) - 3000, y: out.y + ((k * 104729) % 6000) - 3000 };
  if (foul(ctx, at) > wild) [wild, squall] = [foul(ctx, at), at];
}
const f = company('fishers');
const wolves = company('seaWolves');
const base = ctx.content.rules.groups.adrift.keepsIn;
check('it blows up hard over the sea', wild > 0.6, `${wild.toFixed(2)}`);
check('fishers lie in harbour for it', weatherbound(ctx, f, squall) && peril(ctx, f, squall) > 3);
check('sea wolves put out in worse than fishers will', weatherbound(ctx, wolves, squall) === wild > base * (ctx.content.groups.seaWolves?.bold ?? 1));
delete s.weather.hold;
Object.assign(s.weather, w);

// Far from anyone a boat is lost with half a hold.
f.journey = 'fish';
f.cargo = [{ id: 'cod', count: 20 }];
lose(ctx, f, out);
settleNotes(ctx);
run(2);
const d = G.adrift?.[0];
check('lost far off, she drifts with part of her catch', !!d && (d.goods?.[0]?.count ?? 0) === 12);
check('her home hears of it, and where', Object.values(s.ledger?.books ?? {}).some((b) => b.log.some((l) => l.what === 'boatLost' && l.by === f.name && l.at && Math.hypot(l.at.x - out.x, l.at.y - out.y) < 5)));
put(out.x + 60, out.y, 1);
for (let k = 0; k < 12 && d?.live === undefined; k++) { run(20); put(out.x + 60, out.y, 1); }
const ship = d?.live === undefined ? undefined : s.entities.get(d.live);
check('a traveller out there finds her', !!ship, `flood ${ship?.craft?.flood?.toFixed(2)}`);
if (ship) {
  run(60);
  const flood = ship.craft?.flood ?? 0;
  const about = [...s.entities.values()].filter((e) => e.item?.id === 'rope' && Math.hypot(e.pos.x - ship.pos.x, e.pos.y - ship.pos.y) < 12).length;
  check('low in the water, stove in, not yet gone down', flood > 0.3 && flood < 1 && ship.craft?.vel.x !== undefined, `flood ${flood.toFixed(2)}`);
  check('her catch is in the hold and her gear lies about', (holdOf(ctx, ship)?.stored ?? []).some((q) => q.id === 'cod' && q.count === 12) && about > 0, `${about} rope`);
  let gone = 0;
  for (; gone < 6000 && (ship.craft?.flood ?? 0) < 1; gone += 20) { put(ship.pos.x + 40, ship.pos.y, 1); run(20); }
  check('she stays up for minutes, long enough to bail', gone > 2400 && (ship.craft?.whole ?? 1) < 1, `${(gone / 20).toFixed(0)} s, ${((1 - (ship.craft?.whole ?? 1)) * 100).toFixed(1)}% of her planks gone`);
}
// One nobody boards goes back on the record.
const g = company('merchants');
g.cargo = [{ id: 'plank', count: 10 }];
if (ship) s.entities.delete(ship.id);
lose(ctx, g, out, 'foes');
const e = G.adrift?.at(-1);
for (let k = 0; k < 20 && e?.live === undefined; k++) { put(out.x + 60, out.y, 1); run(20); }
const was = e?.live;
put(out.x + 900, out.y, 1);
run(60);
check('one robbed by another ship is left near empty, and folds away unseen', was !== undefined && e?.live === undefined && !s.entities.has(was) && (e?.goods?.[0]?.count ?? 0) <= 1);
check('the record is plain data', JSON.stringify(JSON.parse(JSON.stringify(G))) === JSON.stringify(G));

// The grounds give out.
G.list = [];
const h = company('fishers');
const catchAt = (): number => { delete h.cargo; send(h, 'fish', beach.at, out, undefined, 1); arrive(ctx, h, true); return ((h.cargo ?? []) as { count: number }[]).reduce((n: number, q: { count: number }) => n + q.count, 0); };
let first = 0;
for (let k = 0; k < 6; k++) { h.id += 1; first += h.lost ? 0 : catchAt(); delete h.lost; }
for (const id of ctx.content.journeys.fish?.catches?.goods ?? []) herdTake(ctx, id, out.x, out.y, 1e4);
let later = 0;
for (let k = 0; k < 6; k++) { h.id += 1; later += catchAt(); delete h.lost; }
check('a ground fished out sends the boats home light', first > 60 && later < first * 0.1, `${first} then ${later}; ${herdLeft(ctx, 'cod', out.x, out.y).toFixed(1)} left`);

if (failures()) throw new Error('adrift checks failed');
