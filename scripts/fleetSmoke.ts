// SHIP GROUPS: traders, adventurers and sky raiders choose journeys by their needs, fly them as cheap records far off and as real ships with crews near a player, go ashore, and fold away again
import { check, failures, openSpot, run as step, world } from './matterKit';
import { CONTENT, thingDef } from '../src/content';
import { setOff, groupAt as unitAt } from '../src/sim/groupClock';
import { choose } from '../src/sim/groupChoice';
import { clearSpot } from '../src/sim/craft/skyLive';
import { steer } from '../src/sim/craft/crewHelm';
import type { CraftDef, Entity, Group as Fleet, SimContext } from '../src/types';
import { isGroups } from '../src/types';
import type { SimState } from '../src/types';
import { FarFleets } from '../src/render/entities/farFleets';
import { SharedLogTracker, applySharedLog } from '../src/net/messages';
import { groupRumour as skyRumour } from '../src/sim/social/groupTalk';

const { sim, me } = world();
const s = sim.state;
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const run = (sec: number): void => void step(sim, Math.round(sec / ctx.dt));
const R = { ...CONTENT.rules.groups.ship, ...CONTENT.rules.groups.ways.sky, every: CONTENT.rules.groups.every };
const SHIPS = Object.entries(CONTENT.groups).filter(([, d]) => d.way === 'sky');
/** Every group (read through a call, as a check deletes them to have them back). */
const listOf = (st: SimState): Fleet[] => st.groups?.list ?? [];
const ships = (list: readonly Fleet[] | undefined): Fleet[] => (list ?? []).filter((f) => CONTENT.groups[f.kind]?.way === 'sky');
// The arena keeps ship groups away; these checks want the world's own.
delete s.groups;
run(5);
let fleets = ships(sim.state.groups?.list);
const want = SHIPS.reduce((n, [, d]) => n + d.count, 0);
const named = new Set(fleets.map((f) => `${f.kind}:${f.name}`));
check('once places are known, every crew sails its companies, each by name and from a home near a place', fleets.length === want && named.size === want && fleets.every((f) => s.locations.some((l) => Math.hypot(l.pos.x - f.home.x, l.pos.y - f.home.y) < l.radius + 80)), `${fleets.length}/${want}, ${named.size} names`);

/** Everyone of the ship and its crew. */
const shipOf = (f: Fleet): Entity[] => [...s.entities.values()].filter((o) => o.id === f.live?.[0] || (f.live !== undefined && (o.ride?.craft === f.live[0] || o.crew?.craft === f.live[0])));
const away = (x: number, y: number): void => {
  Object.assign(me.pos, openSpot(sim, x, y));
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
};
// Far from everyone: only a record, moving along its leg by the clock.
away(me.pos.x + 5000, me.pos.y + 5000);
run(2);
const f0 = fleets[0] as Fleet;
Object.assign(f0, { stage: 'out', journey: 'trade', from: { x: 0, y: 0 }, to: { x: 1000, y: 0 }, start: s.tick, end: s.tick + 1000 });
step(sim, 500);
const mid = unitAt(f0, s.tick);
check('far from everyone a company is a unit: no ship, no crew, just its leg by the clock', fleets.every((f) => f.live === undefined) && ![...s.entities.values()].some((o) => o.craft || o.crew) && Math.abs(mid.x - 500) < 30, `at ${mid.x.toFixed(0)}`);

// Its needs choose the voyage.
const town = s.locations.find((l) => ['village', 'hamlet', 'city'].includes(l.kind));
const at = town ? { x: town.pos.x + 900, y: town.pos.y } : { x: 0, y: 0 };
const trader = fleets.find((f) => f.kind === 'traders') as Fleet;
const adv = fleets.find((f) => f.kind === 'adventurers') as Fleet;
const raider = fleets.find((f) => f.kind === 'skyRaiders') as Fleet;
Object.assign(trader.needs, { coin: 1, stores: 0, rest: 0 });
const tv = choose(ctx, trader, at);
const tl = tv.target !== undefined ? s.locations[tv.target] : undefined;
Object.assign(trader.needs, { coin: 0, stores: 0, rest: 1 });
const hv = choose(ctx, trader, at);
Object.assign(adv.needs, { glory: 1, coin: 0, rest: 0 });
const av = choose(ctx, adv, at);
const al = av.target !== undefined ? s.locations[av.target] : undefined;
Object.assign(raider.needs, { plunder: 1, stores: 0, rest: 0 });
const rv = choose(ctx, raider, at);
check(
  'needs choose the voyage: short of coin a trader makes for a town, weary it goes home; glory sends adventurers to a ruin; plunder sends raiders after a trader or a farm',
  tv.id === 'trade' && !!tl && ['village', 'hamlet', 'city', 'megacity'].includes(tl.kind) && hv.id === 'home' && av.id === 'delve' && !!al && ['ruin', 'stones', 'watchtower', 'fen'].includes(al.kind) && (rv.id === 'prowl' || rv.id === 'skyRaid'),
  `${tv.id}->${tl?.kind} ${hv.id} ${av.id}->${al?.kind} ${rv.id}`,
);

// Far, a voyage goes on by the clock: there, then done there (its needs eased) and off on the next.
Object.assign(trader, { stage: 'out', journey: 'trade', from: { ...at }, to: { x: at.x + 50, y: at.y }, start: s.tick, end: s.tick + 1 });
Object.assign(trader.needs, { coin: 0.9, stores: 0.5, rest: 0 });
step(sim, R.every * 2);
const there = trader.stage === 'there';
trader.end = s.tick;
step(sim, R.every * 2);
check('far off it arrives by the clock, stays, then eases its needs and sets out again', there && trader.stage === 'out' && (trader.needs.coin ?? 1) < 0.3, `${there} ${trader.stage} coin ${trader.needs.coin?.toFixed(2)}`);

// Near a player its ship and crew are built and fly the voyage for real.
const home = openSpot(sim, 300, -300);
away(home.x, home.y);
for (const f of fleets) Object.assign(f, { stage: 'there', from: { x: home.x + 4000, y: home.y }, to: { x: home.x + 4000, y: home.y }, start: s.tick, end: s.tick + 99999 });
const near = fleets.find((f) => f.kind === 'traders') as Fleet;
Object.assign(near, { stage: 'out', journey: 'trade', from: { x: me.pos.x + 150, y: me.pos.y }, to: { x: me.pos.x + 150, y: me.pos.y + 900 }, start: s.tick, end: s.tick + 99999 });
run(2);
const ship = near.live?.[0] !== undefined ? s.entities.get(near.live[0]) : undefined;
const hands = [...s.entities.values()].filter((o) => o.crew?.craft === ship?.id);
const wheel = [...s.entities.values()].find((o) => o.ride?.craft === ship?.id && o.def === 'shipWheel');
const helm = hands.find((o) => o.crew?.post === 'helm');
check('a player near its unit: its ship is built there with its whole crew aboard, the helmsman at the wheel, bound for its voyage\'s end', !!ship && ship.def === 'skyCog' && hands.length === CONTENT.groups.traders?.ship?.posts.length && hands.every((o) => o.aboard === ship.id) && wheel?.control?.by === helm?.id && ship.craft?.course?.y === near.to.y, `${ship?.def} ${hands.length} wheel ${wheel?.control?.by}/${helm?.id}`);
const y0 = ship?.pos.y ?? 0;
run(20);
check('its helmsman flies it on along the voyage', !!ship && ship.pos.y - y0 > 30, `${((ship?.pos.y ?? 0) - y0).toFixed(1)} m`);

// No more than `most` at once.
for (const f of fleets) if (f !== near) Object.assign(f, { stage: 'there', from: { x: me.pos.x - 100, y: me.pos.y - 100 }, to: { x: me.pos.x - 100 - f.id * 40, y: me.pos.y - 100 }, start: s.tick, end: s.tick + 99999 });
run(2);
const built = fleets.filter((f) => f.live !== undefined).length;
const crews = [...s.entities.values()].filter((o) => o.crew).length;
check(`all near are about while they fit: at most ${R.most} ships and ${CONTENT.rules.groups.bodies} people of all groups at once`, built === Math.min(fleets.filter((f) => f.live !== undefined || Math.hypot(unitAt(f, s.tick).x - me.pos.x, unitAt(f, s.tick).y - me.pos.y) < R.show).length, R.most) && crews <= CONTENT.rules.groups.bodies, `${built} of ${fleets.length}, ${crews} aboard`);

// Everyone far away again: folded back into units, their leg going on from where the ship was.
const last = ship ? { x: ship.pos.x, y: ship.pos.y } : { x: 0, y: 0 };
const ids = shipOf(near).map((o) => o.id);
away(me.pos.x + 3000, me.pos.y - 3000);
run(2);
check('nobody near: ship, fittings and crew leave the world and the company flies on as a unit from where it was', near.live === undefined && ids.length > 10 && ids.every((id) => !s.entities.has(id)) && Math.hypot(near.from.x - last.x, near.from.y - last.y) < 20 && near.stage === 'out', `${ids.length} gone, from ${near.from.x.toFixed(0)},${near.from.y.toFixed(0)}`);

// Set down at a place: its hands go ashore by the ladder, then back aboard when it is time to go.
const open = openSpot(sim, me.pos.x, me.pos.y);
// Every company far off while the ground there loads; then one sets down on open ground there, as a company coming in to land picks.
for (const f of fleets) Object.assign(f, { stage: 'there', from: { x: open.x + 5000, y: open.y }, to: { x: open.x + 5000, y: open.y }, start: s.tick, end: s.tick + 99999 });
away(open.x, open.y - 40);
run(30);
const spot = clearSpot(ctx, thingDef(CONTENT, CONTENT.groups.traders?.ship?.thing ?? '').craft as CraftDef, open, (near.id * 2.399) % (Math.PI * 2));
// No tree on the way to the ladder: the last steps there are walked straight.
for (let y = -16; y <= 16; y++) for (let x = -16; x <= 16; x++) if (sim.tiles.blocked(spot.x + x, spot.y + y)) sim.tiles.setKind(Math.floor(spot.x + x), Math.floor(spot.y + y), CONTENT.tileIds.grass as never);
Object.assign(near, { stage: 'there', journey: 'trade', from: { ...spot }, to: { ...spot }, start: s.tick, end: s.tick + 99999 });
for (const e of [...s.entities.values()]) if (e.ai && !e.crew && Math.hypot(e.pos.x - spot.x, e.pos.y - spot.y) < 200) s.entities.delete(e.id);
run(40);
const moored = near.live?.[0] !== undefined ? s.entities.get(near.live[0]) : undefined;
const crew = [...s.entities.values()].filter((o) => o.crew?.craft === moored?.id);
const goers = crew.filter((o) => CONTENT.journeys.trade?.ashore?.includes(o.crew?.post ?? ''));
const ashore = goers.filter((o) => o.aboard !== moored?.id && moored && o.z - sim.tiles.ground(o.pos.x, o.pos.y) < 0.6);
const stay = crew.filter((o) => o.crew?.post === 'helm');
check('set down to trade, the hands, cook and navigator go down the ladder and ashore; the helmsman stays aboard', goers.length > 0 && ashore.length === goers.length && stay.every((o) => o.aboard === moored?.id), `${ashore.length}/${goers.length} ashore`);
near.end = s.tick;
// Until it sets off (a quick boarding may leave within seconds), not so long that it flies out of sight and folds.
for (let i = 0; i < R.recall + 5 && near.stage !== 'out'; i++) run(1);
run(5);
check('time to go: everyone is back aboard (or left behind) and the ship sets off', near.stage === 'out' && [...s.entities.values()].filter((o) => o.crew?.craft === moored?.id).every((o) => o.aboard === moored?.id), `${near.stage} ${[...s.entities.values()].filter((o) => o.crew?.craft === moored?.id && o.aboard !== moored?.id).length} still off`);

// Its whole crew dead: the company is lost, the ship left for the taking; a new company comes in time.
for (const o of s.entities.values()) if (o.crew?.craft === moored?.id) o.dead = true;
run(2);
check('its crew dead, the company is lost and its ship is left in the world, flying nowhere', !!near.lost && !!moored && s.entities.has(moored.id) && !moored.craft?.course, `${near.lost}`);
const was = near.id;
near.end = s.tick;
run(2);
fleets = ships(listOf(s));
check('in time a new company of that crew takes its place at its home', fleets.some((f) => f.id !== was && f.kind === 'traders' && !f.lost && f.home.x === near.home.x));

// The cheat: a raider ship flies past whoever asked.
(s.cheats ??= {}).callGroup = { kind: 'skyRaiders', by: me.id };
run(1.5);
const called = fleets.find((f) => f.kind === 'skyRaiders' && f.live !== undefined);
const cs = called?.live?.[0] !== undefined ? s.entities.get(called.live[0]) : undefined;
check('called (the cheat), a raider sloop comes out of the sky beside you, crewed', !!cs && cs.def === 'skySloop' && Math.abs(Math.hypot(cs.pos.x - me.pos.x, cs.pos.y - me.pos.y) - R.call) < 30, `${cs?.def} ${cs ? Math.hypot(cs.pos.x - me.pos.x, cs.pos.y - me.pos.y).toFixed(0) : ''} m`);

// Some legs go up in the clouds: raiders most often, each at its own height in the clouds' band; the rest keep low.
{
  const [lo, hi] = R.clouds;
  const share = (kind: string): number => {
    const f = { ...fleets[0]!, kind, from: { x: 0, y: 0 } } as Fleet;
    let up = 0;
    for (let k = 0; k < 400; k++) {
      s.tick += 7;
      setOff(ctx, f, { id: 'trade', to: { x: 3000, y: 0 } } as Parameters<typeof setOff>[2], { x: 0, y: 0 });
      if (f.high !== undefined) up += f.high >= lo && f.high <= hi ? 1 : -1000;
    }
    s.tick -= 2800;
    return up / 400;
  };
  const traders = share('traders');
  const raiders = share('skyRaiders');
  check('some legs are flown up in the clouds (raiders more often than traders), always within the clouds\' band', traders > 0.15 && traders < 0.35 && raiders > traders && raiders < 0.6, `traders ${traders}, raiders ${raiders}`);
}
if (cs?.craft) {
  // Up into the clouds while the way is long, then down to cruise before it gets there (and its ship's air reaches that high).
  const cd = thingDef(CONTENT, cs.def).craft as CraftDef;
  const fl = cd.flight as NonNullable<CraftDef['flight']>;
  const at = (z: number, ahead: number): number => {
    const e = { ...cs, pos: { x: 0, y: 0 }, z, angle: 0 } as Entity;
    return steer(e, cd, fl, cs.craft as NonNullable<Entity['craft']>, ahead, 0, 0, 0, false, 420).climb;
  };
  check('a ship bound far off climbs up into the clouds, and sinks back to cruise near the end of its leg', at(100, 6000) > 0.9 && at(415, 6000) > 0 && at(420, 150) < -0.9 && fl.air.top >= R.clouds[1], `${at(100, 6000)} ${at(415, 6000)} ${at(420, 150)}, top ${fl.air.top}`);
}

// Seen from afar: a company with no ship built is one picture of its ship where its unit flies; a built one is drawn as itself.
const distant = fleets.find((f) => !f.lost && f.live === undefined);
if (distant) {
  const u = unitAt(distant, s.tick);
  const seen: { id: number; x: number; y: number; z: number }[] = [];
  new FarFleets().each(s, () => 1, u.x + 800, u.y, (e, _d, x, y, z) => seen.push({ id: e.id, x, y, z }));
  const it = seen.find((v) => v.id === 2 ** 30 + distant.id);
  const builtSeen = fleets.some((f) => f.live?.[0] !== undefined && s.entities.has(f.live[0]) && seen.some((v) => v.id === 2 ** 30 + f.id));
  check('from 800 m a far company is one ship picture where its unit is, up in the sky; built ships are not drawn twice', !!it && Math.hypot(it.x - u.x, it.y - u.y) < 1 && it.z > 10 && !builtSeen, `${seen.length} seen`);
} else check('a company far off to look at', false);
// Townsfolk talk of a company about: by name, on the voyage it is on.
if (distant) {
  const u = unitAt(distant, s.tick);
  const heard = new Set<string>();
  for (let r = 0; r < 1; r += 0.05) heard.add(skyRumour(ctx, { pos: { x: u.x + 500, y: u.y } } as Entity, r)?.text ?? '');
  const told = [...heard].find((t) => t.includes(distant.name));
  check('townsfolk near a company tell of it by name and voyage; none far from all', !!told && !/\{\w+\}/.test(told) && skyRumour(ctx, { pos: { x: u.x + 9e5, y: u.y } } as Entity, 0.5) === null, told ?? [...heard].join(' | '));
}
// A friend is sent the legs (not the needs, which grow every look) and sees the same far ships.
const tracker = new SharedLogTracker();
const sent = tracker.next(s);
for (const f of fleets) for (const k in f.needs) f.needs[k] = (f.needs[k] ?? 0) + 0.01;
const again = tracker.next(s);
const friend = { journal: [], quests: [], locations: [], factions: {} } as unknown as SimState;
if (sent) applySharedLog(friend, sent);
const bytes = JSON.stringify(sent?.groups ?? null).length;
check('a friend gets every company\'s leg once, not again for needs alone, small', ships(friend.groups?.list).length === fleets.length && ships(friend.groups?.list).every((f, i) => f.to.x === fleets[i]?.to.x && f.end === fleets[i]?.end && Object.keys(f.needs).length === 0) && !again?.groups && bytes < 6500, `${friend.groups?.list.length}/${fleets.length}, ${bytes} B, resent ${!!again?.groups}`);

// Kept in a save as plain data, and the same world plays out the same.
check('the companies save and load as plain data', isGroups(JSON.parse(JSON.stringify(s.groups))));
// The land under a seed is made once a process and kept, so the first world readies its ground slower than the next
// (bands near a traveller come up later): warm it once so both compared worlds start alike.
const warm = world(77);
delete warm.sim.state.groups;
step(warm.sim, 3000);
const a = world(77);
const b = world(77);
delete a.sim.state.groups;
delete b.sim.state.groups;
step(a.sim, 3000);
step(b.sim, 3000);
const key = (w: typeof a): string => JSON.stringify(listOf(w.sim.state).map((f) => [f.name, f.journey, f.stage, Math.round(f.to.x), Math.round(f.to.y), f.live !== undefined]));
check('the same world sends the same companies on the same voyages', key(a) === key(b) && listOf(a.sim.state).length > 0);
if (failures() > 0) throw new Error('fleet checks failed');
