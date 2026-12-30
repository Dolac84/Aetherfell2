// CO-OP LINE: inputs survive a lossy fast road, others are drawn evenly between uneven updates, a ship and all aboard keep together for a guest
import { GuestGround, Simulation, createState } from '../src/sim';
import { CHUNK_SIZE, packKey } from '../src/types';
import { cleanInput, isGuestMessage, isHostMessage, snapshotFor } from '../src/net/messages';
import { buildProblem } from '../src/net/build';
import { SharedLogTracker } from '../src/net/messages';
import { GuestView } from '../src/net/prediction';
import type { Entity, EntitySnapshot, InputSnapshot } from '../src/types';
import { addItem, emptyInput } from '../src/types';

function check(name: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
}
function party(seed: number): Simulation {
  const sim = new Simulation(createState(seed));
  sim.enqueue({ type: 'join', playerId: 'local', name: 'Host' });
  sim.step();
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
  sim.step();
  const w = sim.state.weather;
  w.wind = { x: 0, y: 0 };
  w.windTarget = { x: 0, y: 0 };
  w.nextShift = 1e9;
  return sim;
}
function body(sim: Simulation, id: string): Entity {
  const eid = sim.state.players[id];
  const e = eid !== undefined ? sim.state.entities.get(eid) : undefined;
  if (!e) throw new Error(`no ${id}`);
  return e;
}
const copy = (s: EntitySnapshot): EntitySnapshot => JSON.parse(JSON.stringify(s)) as EntitySnapshot;

// A friend walks while the fast road loses every other message: each carries the inputs before it, so the host plays every step.
function walk(lose: boolean): number {
  const host = party(5150);
  const f = body(host, 'friend');
  const x0 = f.pos.x;
  const y0 = f.pos.y;
  const recent: InputSnapshot[] = [];
  let hostSeq = 0;
  for (let t = 1; t <= 60; t++) {
    const input: InputSnapshot = { ...emptyInput(t, 0.4), forward: t <= 40 ? 1 : 0 };
    const msg: unknown = JSON.parse(JSON.stringify({ t: 'input', input, earlier: recent.slice() }));
    recent.push(input);
    if (recent.length > 3) recent.shift();
    if ((!lose || t % 2 === 0) && isGuestMessage(msg) && msg.t === 'input') {
      for (const i of [...(msg.earlier ?? []), msg.input]) host.enqueue({ type: 'input', playerId: 'friend', input: i });
    }
    host.enqueue({ type: 'input', playerId: 'local', input: emptyInput(++hostSeq) });
    host.step();
  }
  return Math.hypot(f.pos.x - x0, f.pos.y - y0);
}
{
  const sure = walk(false);
  const lossy = walk(true);
  check('half the movement messages lost: the host still walks the friend every step', sure > 5 && Math.abs(sure - lossy) < 0.01, `${sure.toFixed(2)} m vs ${lossy.toFixed(2)} m`);
  check('the input message with earlier inputs passes the checks, a bloated one does not', isGuestMessage({ t: 'input', input: emptyInput(1), earlier: [emptyInput(0)] }) && !isGuestMessage({ t: 'input', input: emptyInput(1), earlier: [1, 2, 3, 4, 5] }));
}

// An update that comes early: others move on from where they are drawn, not from their last spot.
{
  const host = party(6262);
  const guest = Simulation.fromSave(host.save());
  if (!guest) throw new Error('no guest');
  const view = new GuestView();
  const hid = host.state.players['local'] ?? -1;
  const step = (n: number): void => {
    for (let i = 0; i < n; i++) {
      host.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(host.state.tick + 1, 0), forward: 1 } });
      host.step();
    }
  };
  // Updates every 2 ticks, arriving up to 70 ms early or late; drawn at 60 frames a second.
  let jit = 7;
  const arrivals: { at: number; snap: EntitySnapshot }[] = [];
  for (let k = 0; k < 40; k++) {
    step(2);
    jit = (jit * 37 + 11) % 71;
    arrivals.push({ at: host.state.tick * 50 + 60 + jit, snap: copy(snapshotFor(host.state, 'friend', 220)) });
  }
  arrivals.sort((p, q) => p.at - q.at);
  const xs: number[] = [];
  for (let now = arrivals[0]?.at ?? 0; now < (arrivals[arrivals.length - 1]?.at ?? 0); now += 1000 / 60) {
    while (arrivals[0] && arrivals[0].at <= now) {
      const m = arrivals.shift();
      if (m) view.adopt(guest, 'friend', m.snap, m.at);
    }
    view.present(guest.state, now);
    const h = guest.state.entities.get(hid);
    if (h) xs.push(Math.hypot(h.pos.x, h.pos.y));
  }
  const steps = xs.slice(30).map((x, i) => Math.abs(x - (xs[i + 29] ?? x)));
  const mean = steps.reduce((p, q) => p + q, 0) / Math.max(1, steps.length);
  const worst = Math.max(...steps);
  const stalls = steps.filter((d) => d < mean * 0.25).length;
  check('others move evenly however unevenly updates arrive', worst < mean * 2 && stalls === 0, `mean ${mean.toFixed(3)} worst ${worst.toFixed(3)} stalls ${stalls}`);
}

// A ship under way, a guest on a laggy line: the ship and the cargo on its deck keep exactly their places to each other.
{
  const host = party(4242);
  const me = body(host, 'local');
  let hostSeq = 0;
  const hostTick = (input: Partial<InputSnapshot> = {}): void => {
    host.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++hostSeq, 0), ...input } });
    host.step();
  };
  addItem(me.actor?.inventory ?? [], 'skyHorn', 1);
  hostTick({ useItem: 'skyHorn' });
  const ship = [...host.state.entities.values()].find((e) => e.craft);
  if (!ship?.craft) throw new Error('no ship');
  const dx = me.pos.x - ship.pos.x;
  const dy = me.pos.y - ship.pos.y;
  const dz = host.tiles.ground(me.pos.x, me.pos.y) + 60 - ship.z;
  ship.craft.goal = null;
  for (const o of host.state.entities.values()) {
    if (o !== ship && o.aboard !== ship.id && o.ride?.craft !== ship.id) continue;
    o.pos.x += dx;
    o.pos.y += dy;
    o.z += dz;
  }
  const sail = (): void => {
    if (!ship.craft) return;
    ship.craft.vel = { x: 6, y: 0 };
    ship.craft.vz = 0;
    ship.craft.spin = 0;
  };
  for (let i = 0; i < 10; i++) {
    sail();
    hostTick();
  }
  const cargo = [...host.state.entities.values()].find((e) => e.aboard === ship.id && !e.player);
  if (!cargo) throw new Error('nothing aboard');
  const guest = Simulation.fromSave(host.save());
  if (!guest) throw new Error('no guest');
  const view = new GuestView();
  const LAG = 3;
  const toHost: { at: number; input: InputSnapshot }[] = [];
  const toGuest: { at: number; snap: EntitySnapshot }[] = [];
  let worst = 0;
  for (let t = 0; t < 60; t++) {
    const input = emptyInput(t + 1, 0);
    view.tick(guest, 'friend', input);
    toHost.push({ at: t + LAG, input });
    while (toHost[0] && toHost[0].at <= t) {
      const m = toHost.shift();
      if (m) host.enqueue({ type: 'input', playerId: 'friend', input: m.input });
    }
    sail();
    hostTick();
    if (t % 2 === 0) toGuest.push({ at: t + LAG, snap: copy(snapshotFor(host.state, 'friend', 1e9)) });
    while (toGuest[0] && toGuest[0].at <= t) {
      const m = toGuest.shift();
      if (m) view.adopt(guest, 'friend', m.snap);
    }
    const gs = guest.state.entities.get(ship.id);
    const gc = guest.state.entities.get(cargo.id);
    if (t > 10 && gs && gc) worst = Math.max(worst, Math.hypot(gc.pos.x - gs.pos.x - (cargo.pos.x - ship.pos.x), gc.pos.y - gs.pos.y - (cargo.pos.y - ship.pos.y)));
  }
  check('a guest sees cargo on a moving deck stay put on it (no sliding off between updates)', worst < 0.05, `${worst.toFixed(3)} m at worst`);
}

// A guest walking onto fresh land: the ground ahead is built a little each tick before they reach it (never whole mid-frame).
{
  const host = party(5151);
  const guest = Simulation.fromSave(host.save());
  if (!guest) throw new Error('no guest');
  const view = new GuestView();
  const ground = new GuestGround();
  let missing = 0;
  for (let t = 1; t < 400; t++) {
    const e = body(guest, 'friend');
    const ahead = packKey(Math.floor(e.pos.x / CHUNK_SIZE) + 1, Math.floor(e.pos.y / CHUNK_SIZE));
    if (t > 60 && !guest.state.chunks.has(ahead)) missing++;
    view.tick(guest, 'friend', { ...emptyInput(t, 0), forward: 1 });
    ground.ready(guest, 'friend');
  }
  check('a guest\'s ground ahead is ready before they get there', missing === 0, `${missing} ticks with the next chunk unbuilt`);
}

// A friend's work request with several choices (the forge's metal and edge) reaches the host whole, and odd ones do not.
{
  const host = party(5150);
  const want = 'forgeBlade?metal=ironIngot&edge=keen&grip=leather';
  const sent: unknown = JSON.parse(JSON.stringify({ t: 'input', input: { ...emptyInput(1, 0), craft: want } }));
  const input = isGuestMessage(sent) && sent.t === 'input' ? cleanInput(sent.input) : null;
  check('a work request with three choices survives the host\'s cleaning', input?.craft === want, String(input?.craft));
  if (input) host.enqueue({ type: 'input', playerId: 'friend', input });
  host.enqueue({ type: 'input', playerId: 'local', input: emptyInput(1) });
  host.step();
  const make = body(host, 'friend').actor?.sheet.make;
  check('and the host takes every choice', make?.['metal'] === 'ironIngot' && make['edge'] === 'keen' && make['grip'] === 'leather', JSON.stringify(make));
  const odd = ['a?b=c?d', 'x?__proto__=1=2', '<b>', 'a?' + 'k=v&'.repeat(20)].map((c) => cleanInput({ craft: c }).craft);
  check('odd work requests are refused', odd.every((c) => c === null), JSON.stringify(odd));
}

// Friends on different builds are told so at the door, in plain words; the same build, or a dev build, plays.
{
  const other = buildProblem('1a2b3c4d', '9f8e7d6c');
  check('another build is turned away with the reason', !!other && other.includes('9f8e7d6c') && other.includes('play.html'), String(other));
  check('an older game that does not say its build is turned away', !!buildProblem('1a2b3c4d', undefined));
  check('the same build plays, and a dev build plays with anything', buildProblem('1a2b3c4d', '1a2b3c4d') === null && buildProblem('no-grave-build-unset', '9f8e7d6c') === null && buildProblem('1a2b3c4d', 'no-grave-build-unset') === null);
  check('the hello and the refusal carry the build', isGuestMessage({ t: 'hello', name: 'A', build: '1a2b3c4d' }) && !isGuestMessage({ t: 'hello', name: 'A', build: 5 }) && isHostMessage({ t: 'refuse', build: '1a2b3c4d' }) && !isHostMessage({ t: 'refuse' }));
}

// Every message from the host is checked to the fields our game relies on: real ones pass, broken ones are refused.
{
  const host = party(5150);
  const log = new SharedLogTracker().next(host.state);
  const t = { id: 7, def: 'rock', pos: { x: 1, y: 2 }, z: 0, angle: 0, hp: 5, born: 3 };
  const snap = (over: Record<string, unknown>): unknown => ({ t: 'snap', snap: { tick: 10, base: -1, put: [t], patch: [], gone: [], weather: host.state.weather, players: { friend: 7 }, ...over } });
  check('real host messages pass', isHostMessage({ t: 'shared', log }) && isHostMessage(snap({})) && isHostMessage(snap({ base: 8, put: [], patch: [[7, { 'pos.x': 3, 'ai.mode': 'idle' }, ['label']]] })) && isHostMessage({ t: 'events', events: [{ type: 'tileChanged', x: 1, y: 2, cell: { kind: 1 } }, { type: 'swing', entity: 7 }] }) && isHostMessage({ t: 'welcome', playerId: 'friend', save: new Uint8Array(4) }));
  const broken: [string, unknown][] = [
    ['a thing with no place', snap({ put: [{ ...t, pos: undefined }] })],
    ['a patch moving a thing to nowhere', snap({ patch: [[7, { pos: 'here' }]] })],
    ['a patch taking away its health', snap({ patch: [[7, {}, ['hp']]] })],
    ['a patch three fields deep', snap({ patch: [[7, { 'a.b.c': 1 }]] })],
    ['a traveller with no number', snap({ players: { friend: 'x' } })],
    ['a tile change with no tile', { t: 'events', events: [{ type: 'tileChanged', x: 1, y: 2 }] }],
    ['a brick with no cells', { t: 'events', events: [{ type: 'volumeChanged', brick: { bx: 0, by: 0, bz: 0 } }] }],
    ['a welcome with no world', { t: 'welcome', playerId: 'friend' }],
    ['the shared record with no journal', { t: 'shared', log: { journalFrom: 0 } }],
    ['a kind of message we do not know', { t: 'boom' }],
  ];
  const let_ = broken.filter(([, m]) => isHostMessage(m)).map(([n]) => n);
  check('broken host messages are refused', let_.length === 0, let_.join(', ') || `${broken.length} refused`);
}
