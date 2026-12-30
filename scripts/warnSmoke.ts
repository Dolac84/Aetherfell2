// WARNINGS: minds turning are let out aloud (a foe seen, lost, fled from), a war cry brings mates, a war horn sends a band in and calls it off, and all of it is heard
import { check, failures, world } from './siteKit';
import { audio, engine, hear } from './soundKit';
import { warnSounds } from '../src/audio/warnSounds';
import { bodyCues } from '../src/render/entities/bodyCues';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { blowTaken } from '../src/sim/rally';
import { Tile, addItem, bagOf, shapeByte, type Entity, type SimContext, type SimEvent } from '../src/types';

const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const st = sim.state;
// A flat dry stretch, well away from anybody's fire.
const [X, Y] = ((): [number, number] => {
  let best: [number, number] = [18000, 18000];
  let low = Infinity;
  for (let j = 0; j < 30; j++) for (let i = 0; i < 30; i++) {
    const [x, y] = [18000 + i * 70, 18000 + j * 70];
    const g: number[] = [];
    for (let b = -8; b <= 8; b += 8) for (let a = -32; a <= 32; a += 8) g.push(sim.tiles.ground(x + a, y + b));
    const rise = Math.max(...g) - Math.min(...g);
    if (rise < low && sim.tiles.waterLevel(x, y) <= sim.tiles.ground(x, y)) [low, best] = [rise, [x, y]];
  }
  return best;
})();
for (let j = -12; j <= 12; j++) for (let i = -40; i <= 40; i++) sim.tiles.setKind(X + i, Y + j, Tile.Flagstone as 0);
const FLOOR = Math.ceil(Math.max(...[-30, 0, 30].flatMap((i) => [-8, 0, 8].map((j) => sim.tiles.ground(X + i, Y + j))))) + 6;
st.weather.time = 0.5;
st.weather.nextShift = 1e9;
const floor = (): void => { for (let j = -8; j <= 8; j++) for (let i = -34; i <= 34; i++) st.volume.set(X + i, Y + j, FLOOR, shapeByte(shapeId('cube'), 0), tileCode('stoneWall')); };
audio.tiles = sim.tiles;

function place(e: Entity, x: number, y: number, up: boolean, angle: number): void {
  e.pos.x = e.prev.x = X + x + 0.5;
  e.pos.y = e.prev.y = Y + y + 0.5;
  e.z = e.prevZ = up ? FLOOR + 1 : sim.tiles.ground(e.pos.x, e.pos.y);
  e.vel.x = e.vel.y = 0;
  e.angle = angle;
  if (e.ai) Object.assign(e.ai, { yaw: angle, home: { x: e.pos.x, y: e.pos.y } });
}
const put = (def: string, x: number, y: number, up: boolean, angle: number): Entity => {
  const e = ctx.spawn(def, X + x + 0.5, Y + y + 0.5);
  // (Past asking for a toll: these come to fight.)
  if (e.ai) e.ai.asked = [me.id];
  place(e, x, y, up, angle);
  return e;
};
const clear = (): void => { for (const e of [...st.entities.values()]) if (e !== me) st.entities.delete(e.id); };
function go(ticks: number, each?: () => void): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    me.hp = me.maxHp;
    each?.();
    out.push(...sim.step());
  }
  return out;
}
type Mood = Extract<SimEvent, { type: 'mood' }>;
const moods = (evs: SimEvent[]): Mood[] => evs.filter((e): e is Mood => e.type === 'mood');

for (const up of [false, true]) {
  const where = up ? 'up on a floor of cells' : 'on the ground';
  if (up) floor();
  clear();
  place(me, 12, 0, up, Math.PI);
  let r = put('raider', 0, 0, up, 0);
  audio.listener = { x: me.pos.x, y: me.pos.y, angle: me.angle, z: me.z };
  let shown = false;
  let evs = go(60, () => {  shown ||= bodyCues(r, { tiles: sim.tiles, matter: ctx.matter, volume: st.volume, tick: st.tick } as never, 0).has('shouting'); });
  const seen = moods(evs).filter((m) => m.entity === r.id && m.mood === 'roused');
  check(`a raider who sees you lets it out, once (${where})`, seen.length === 1 && seen[0]?.at === me.id && !seen[0]?.cry, `${seen.length}`);
  check(`and its body shows it (${where})`, shown);
  const heard = (ev: SimEvent | undefined): number => (ev ? Math.max(0, ...hear(() => warnSounds(audio, ev, st, me.id)).map((s) => s.level)) : 0);
  const loud = heard(seen[0]);
  check(`you hear it (${where})`, loud > 0);
  clear();
  place(me, 12, 0, up, Math.PI);
  r = put('raider', 0, 0, up, 0);
  if (r.ai) r.ai.demand = { who: me.id, until: st.tick + 400, lead: true };
  check(`a robber coming for a toll hails you first (${where})`, moods(go(20)).some((m) => m.mood === 'hail'));
  if (r.ai) delete r.ai.demand;
  check(`and turns on you aloud when it comes to blows (${where})`, moods(go(60)).some((m) => m.mood === 'roused'));
  // Gone from its sight, it gives you up aloud.
  evs = go(400, () => { place(me, 75, 0, false, Math.PI); });
  check(`a foe lost is given up aloud (${where})`, moods(evs).some((m) => m.mood === 'lost'));

  clear();
  place(me, 9, 0, up, Math.PI);
  r = put('raider', 0, 0, up, 0);
  r.status['staggered'] = 200;
  check(`one stunned lets nothing out (${where})`, moods(go(40)).length === 0);

  clear();
  place(me, 12, 0, up, Math.PI);
  r = put('raider', 0, 0, up, 0);
  const mates = [put('raider', -8, 2, up, Math.PI), put('raider', -10, -2, up, Math.PI)];
  const from = mates.map((m) => Math.hypot(m.pos.x - me.pos.x, m.pos.y - me.pos.y));
  evs = go(140);
  check(`one of several raises a war cry (${where})`, moods(evs).filter((m) => m.cry === 'call').length === 1, moods(evs).map((m) => `${m.mood}/${m.cry ?? ''}`).join(' '));
  check(`and mates with their backs to you come at it (${where})`, mates.every((m, i) => Math.hypot(m.pos.x - me.pos.x, m.pos.y - me.pos.y) < (from[i] ?? 0) - 4), mates.map((m) => m.ai?.doing).join(' '));

  // A band's horn: heard from its bearer, the band runs in and shouts back; broken, it is called off.
  clear();
  place(me, 30, 6, up, Math.PI);
  const band = [0, 1, 2, 3].map((i) => put('raider', -30, i * 2 - 3, up, Math.PI));
  for (const b of band) if (b.ai) Object.assign(b.ai, { home: { x: X + 20, y: Y }, raid: { until: st.tick + 99999, off: { x: X - 30, y: Y } } });
  const bearer = band[1] as Entity;
  addItem(bagOf(bearer), 'warHorn', 1);
  if (bearer.ai?.raid) bearer.ai.raid.horn = { of: 4 };
  let held = false;
  evs = go(110, () => { held ||= bearer.actor?.act?.stance === 'blow' && bearer.actor.act.item === 'warHorn'; });
  const blast = evs.find((e) => e.type === 'horn');
  check(`the bearer lifts the horn and sounds the charge (${where})`, held && blast?.type === 'horn' && blast.says === 'charge');
  check(`the band shouts back (${where})`, moods(evs).some((m) => m.cry === 'answer'));
  check(`and runs in (${where})`, band.filter((b) => b.ai?.haste).length >= 2, band.map((b) => b.ai?.mode).join(' '));
  check(`you hear the horn, far or near (${where})`, heard(blast) > heard(moods(evs).find((m) => m.cry === 'answer')));
  for (const b of [band[2], band[3]]) if (b) st.entities.delete(b.id);
  evs = go(80);
  check(`half of them gone, it calls them off (${where})`, evs.some((e) => e.type === 'horn' && e.says === 'away') && [band[0], bearer].every((b) => (b?.ai?.raid?.until ?? 0) <= st.tick));

  // Taken off its bearer, it still speaks to whoever cannot see who blows it.
  clear();
  place(me, 25, 0, up, 0);
  const lone = put('raider', -10, 0, up, Math.PI);
  addItem(bagOf(me), 'warHorn', 1);
  blowTaken(ctx, me, 'warHorn');
  evs = go(120, () => { place(me, 25, 0, up, 0); });
  check(`a horn taken off a band gathers raiders to you (${where})`, evs.some((e) => e.type === 'horn' && e.says === 'gather') && lone.pos.x > X - 5, `${(lone.pos.x - X).toFixed(1)} ${lone.ai?.doing} ${JSON.stringify(lone.ai?.heard)}`);
  if (lone.ai) lone.ai.raid = { until: st.tick + 9999, off: { x: X - 30, y: Y } };
  place(lone, -10, 0, up, Math.PI);
  Object.assign(lone.ai ?? {}, { target: null, aware: {}, heard: undefined, mode: 'idle' });
  delete me.actor?.act;
  blowTaken(ctx, me, 'warHorn');
  evs = go(20, () => { place(me, 25, 0, up, 0); });
  check(`and calls a raid off (${where})`, evs.some((e) => e.type === 'horn' && e.says === 'away') && (lone.ai?.raid?.until ?? 1e9) <= st.tick);

  // A deer runs from you: fright is let out, and a threat meant for you is louder than one meant for another.
  clear();
  place(me, 6, 0, up, Math.PI);
  r = put('raider', 0, 0, up, 0);
  if (r.ai) r.ai.target = me.id;
  const ready: SimEvent = { type: 'charge', entity: r.id, x: r.pos.x, y: r.pos.y, stage: 'start' } as SimEvent;
  const total = (ev: SimEvent): number => hear(() => warnSounds(audio, ev, st, me.id)).reduce((n, s) => n + s.level, 0);
  const avg = (): number => { let n = 0; for (let i = 0; i < 40; i++) { engine.now += 3; n += total(ready); } return n; };
  const you = avg();
  if (r.ai) r.ai.target = null;
  check(`a blow wound up at you is louder than one meant for another (${where})`, you > avg() * 1.2);
}
clear();
place(me, 5, 0, false, Math.PI);
const deer = put('deer', 0, 0, false, 0);
check('a deer put to flight is heard to be afraid', moods(go(60)).some((m) => m.entity === deer.id && m.mood === 'afraid'));

if (failures() > 0) throw new Error(`${failures()} warning check(s) failed`);
