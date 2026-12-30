// HARBOURS: every port's piers get mooring posts with a gap in the rail and a ladder, its people's boats lie there; a boat is let go and tied up again, taking one is theft, a bought one is launched, and all of it sleeps and wakes
import { check, failures, world } from './matterKit';
import { harbourOf, pierLampOf } from '../src/sim/world/crossings';
import { spanAt } from '../src/sim/world/decks';
import { siteInRegion } from '../src/sim/world/sites';
import { CONTENT, thingDef } from '../src/content';
import type { Entity, InputSnapshot, SimEvent } from '../src/types';
import { addItem, emptyInput } from '../src/types';

const { sim, me } = world(5);
const s = sim.state;
let seq = 0;
function run(ticks: number, input?: (i: number) => Partial<InputSnapshot>): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, 0), ...(input ? input(i) : {}) } });
    seen.push(...sim.step());
  }
  return seen;
}
const put = (x: number, y: number, z: number): void => {
  me.pos.x = me.prev.x = x;
  me.pos.y = me.prev.y = y;
  me.z = me.prevZ = z;
  me.vel.x = me.vel.y = me.vz = 0;
  me.hp = me.maxHp;
};
const probe = (x: number, y: number): number => sim.terrain.rawGround(x, y, 3);
let port: { h: NonNullable<ReturnType<typeof harbourOf>>; cx: number; cy: number } | undefined;
for (let r = 0; r < 24 && !port; r++) for (let i = -r; i <= r && !port; i++) for (let j = -r; j <= r && !port; j++) {
  if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
  const site = siteInRegion(s.seed, i, j, probe);
  if (site?.kind !== 'village') continue;
  const h = harbourOf(sim.terrain, site);
  if (h && h.spans[0]?.top === 1) port = { h, cx: site.cx, cy: site.cy };
}
if (!port) throw new Error('no port');
const { h } = port;
const qx = (h.quay.x0 + h.quay.x1) / 2;
const qy = (h.quay.y0 + h.quay.y1) / 2;
put(qx, qy, sim.terrain.ground(qx, qy) + 1);
for (let k = 0; k < 30; k++) run(20);
const things = (def: string): Entity[] => [...s.entities.values()].filter((e) => e.def === def && !e.dead);
const boats = (): Entity[] => [...s.entities.values()].filter((e) => e.craft && !e.dead && e.site !== undefined);
const posts = things('mooringPost');
const berths = h.spans.reduce((n, p) => n + (p.moors?.length ?? 0), 0);
check('a port has a post and a ladder at every berth', posts.length === berths && things('pierLadder').length === berths && berths >= 2, `${posts.length} posts, ${berths} berths, ${h.spans.length} piers`);
const lamps = things('pierLamp');
const seat = sim.terrain.sitesNear(qx, qy).map((q) => pierLampOf(sim.terrain, q)).find((q) => !!q);
check('a lamp burns at the end of the pier, where the far view shows it from out at sea', lamps.length === 1 && !!seat && Math.hypot((lamps[0]?.pos.x ?? 0) - seat.x, (lamps[0]?.pos.y ?? 0) - seat.y) < 0.6, `${lamps.length}`);
const far = h.spans.find((p) => p.basin);
const chan = far?.basin?.boxes[1];
const deep = chan && far ? Array.from({ length: 20 }, (_, i) => spanAt(far, chan[0] + ((chan[2] - chan[0]) * (i + 0.5)) / 20, (chan[1] + chan[3]) / 2)).filter((p) => sim.tiles.loaded(p.x, p.y)).map((p) => sim.tiles.ground(p.x, p.y)) : [];
check('a dug channel leads from the piers out to deep water', deep.length > 0 && Math.max(...deep) < -2.2, `${chan ? Math.round(chan[2] - chan[0]) : 0} m, bed ${Math.max(...deep).toFixed(1)}`);
const b0 = boats()[0];
if (!b0?.craft) throw new Error(`no boats at ${qx},${qy}`);
check('its people keep boats there, tied up and afloat', boats().every((e) => e.craft?.moor && !e.craft.bare && (e.craft.flood ?? 0) === 0 && e.craft.moor.g !== undefined), boats().map((e) => `${e.def} ${e.craft?.moor?.g?.toFixed(1)}`).join(', '));
// Away and back.
const had = boats().map((e) => e.id).sort();
const cells = s.entities.size;
put(qx, qy + 700, Math.max(0, sim.terrain.ground(qx, qy + 700)) + 1);
run(60);
check('far away, their boats sleep', boats().length === 0, `${cells} things -> ${s.entities.size}`);
put(qx, qy, sim.terrain.ground(qx, qy) + 1);
for (let k = 0; k < 20; k++) run(20);
check('back again, they lie where they lay', boats().map((e) => e.id).sort().join() === had.join() && boats().every((e) => !e.craft?.bare && e.craft?.moor), `${had.length}`);
const b = boats()[0];
if (!b?.craft) throw new Error('no boat after waking');
const post = s.entities.get(b.craft.moor?.post ?? -1);
if (!post) throw new Error('no post');
// From the pier by the post, out through the gap in the rail onto her.
put(post.pos.x + Math.cos(post.angle) * 1.2, post.pos.y + Math.sin(post.angle) * 1.2, post.z + 0.1);
run(5);
check('you stand on the pier by the post', Math.abs(me.z - post.z) < 0.2, `${me.z.toFixed(2)} on ${post.z}`);
const cd = thingDef(CONTENT, b.def).craft;
const gapX = -Math.sin(post.angle);
const gapY = Math.cos(post.angle);
const side = things('pierLadder').reduce((p, q) => (Math.hypot(q.pos.x - post.pos.x, q.pos.y - post.pos.y) < Math.hypot(p.pos.x - post.pos.x, p.pos.y - post.pos.y) ? q : p));
const along = Math.sign((side.pos.x - post.pos.x) * gapX + (side.pos.y - post.pos.y) * gapY);
put(post.pos.x + Math.cos(post.angle) * 1.2 + gapX * along, post.pos.y + Math.sin(post.angle) * 1.2 + gapY * along, post.z + 0.1);
run(30, () => ({ forward: 1, yaw: post.angle + Math.PI, angle: post.angle + Math.PI }) as never);
check('and step out through the rail onto her', me.aboard === b.id, `at ${me.z.toFixed(2)}, aboard ${me.aboard}, ${b.def}, ${Math.hypot(me.pos.x - b.pos.x, me.pos.y - b.pos.y).toFixed(1)} off`);
const at0 = { ...b.pos };
const blow = (k: number): void => {
  s.weather.wind = { x: -Math.cos(post.angle) * k, y: -Math.sin(post.angle) * k };
  s.weather.windTarget = { ...s.weather.wind };
};
blow(8);
run(100);
check('she lies still at her post in a breeze', Math.hypot(b.pos.x - at0.x, b.pos.y - at0.y) < 0.1);
s.queues.use.push({ player: me.id, entity: post.id } as never);
const let1 = run(3);
check('cast off, she is loose and no longer the village\'s', !b.craft.moor && b.site === undefined && let1.some((e) => e.type === 'castOff'));
run(160);
const drift = Math.hypot(b.pos.x - at0.x, b.pos.y - at0.y);
check('loose, the wind takes her', drift > 0.4, `${drift.toFixed(2)} m`);
s.queues.use.push({ player: me.id, entity: post.id } as never);
run(200);
check('tied up again, she is drawn in alongside', !!b.craft?.moor && Math.hypot(b.pos.x - (b.craft.moor?.x ?? 0), b.pos.y - (b.craft.moor?.y ?? 0)) < 0.1, cd ? '' : '');
// Theft: seen by one of the village.
const other = boats()[0];
const seen = things('mooringPost').find((p) => p.id === other?.craft?.moor?.post);
const witness = [...s.entities.values()].find((e) => e.npc && e.site !== undefined && !e.dead);
if (other && seen && witness) {
  put(seen.pos.x + Math.cos(seen.angle) * 1.2, seen.pos.y + Math.sin(seen.angle) * 1.2, seen.z + 0.1);
  witness.pos = { x: me.pos.x + 1, y: me.pos.y };
  witness.z = me.z;
  s.queues.use.push({ player: me.id, entity: seen.id } as never);
  const ev = run(4);
  check('a boat taken before its owners\' eyes is theft', ev.some((e) => e.type === 'say'), ev.map((e) => e.type).filter((t, i, a) => a.indexOf(t) === i).join(' '));
} else console.log(`(only one boat here: theft not tried; witness ${!!witness})`);
// Launching: the piece a carpenter hands over.
const out = h.spans[0];
if (out && me.player && me.actor) {
  const free = posts.find((p) => !boats().some((q) => q.craft?.moor?.post === p.id) && b.craft?.moor?.post !== p.id) ?? post;
  put(free.pos.x + Math.cos(free.angle) * 0.9, free.pos.y + Math.sin(free.angle) * 0.9, free.z + 0.1);
  for (const o of [...s.entities.values()]) if (o.craft && !o.dead && Math.hypot(o.pos.x - free.pos.x, o.pos.y - free.pos.y) < 14) s.entities.delete(o.id);
  if (me.player.station) me.player.station = null;
  me.actor.inventory ??= [];
  addItem(me.actor.inventory, 'piece:rowboat', 1);
  me.actor.weapon = 'piece:rowboat';
  const n = [...s.entities.values()].filter((e) => e.craft).length;
  const a = free.angle + Math.PI;
  const ev = run(30, (i) => ({ yaw: a, angle: a, click: i === 20, attack: i === 20 }) as never);
  check('a boat of your own is let down on the water before you', [...s.entities.values()].filter((e) => e.craft).length === n + 1, ev.filter((e) => e.type === 'notice').map((e) => ('text' in e ? e.text : '')).join(' / '));
}
console.log(failures() ? `${failures()} FAILED` : 'harbour checks pass');
if (failures()) throw new Error('harbour checks failed');
