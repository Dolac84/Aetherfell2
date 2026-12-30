// THE FOOD WEB: what lives in the dark eats, is eaten, hides, lays webs and can be fed, shoved and turned on each other; what dies feeds the ground; and a stretch robbed of one kind holds less of what lives on it
import { check, failures, run, world } from './matterKit';
import { arena, spawner } from './smokeKit';
import { CONTENT, feelingOf, thingDef } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { herdLeft, herdTake } from '../src/sim/herds';
import type { Entity, SimContext, SimEvent } from '../src/types';

(CONTENT.habitats as unknown[]).length = 0;
const { sim, me } = world(4242);
sim.state.queues.travel.push({ to: 'underworld', x: 18000, y: 18000, by: me.id });
run(sim, 2);
const { spawn } = spawner(sim);
const { ctx } = sim as unknown as { ctx: SimContext };
let [X, Y] = [18000, 18000];
/** A fresh hall of bare cave floor, `r` tiles each way, the traveller stood off at its west side. */
function hall(r = 14, floor = 'caveFloor'): void {
  arena(sim, me, X, Y, r);
  for (let j = -r - 1; j <= r + 1; j++) for (let i = -r - 1; i <= r + 1; i++) sim.tiles.setKind(X + i, Y + j, tileCode(Math.max(Math.abs(i), Math.abs(j)) > r ? 'cryptWall' : floor));
  stand(-r + 1, 0);
  me.hp = me.maxHp = 1e6;
  me.status = {};
}
function stand(dx: number, dy: number): void {
  me.pos.x = me.prev.x = X + dx + 0.5;
  me.pos.y = me.prev.y = Y + dy + 0.5;
  me.z = me.prevZ = sim.tiles.ground(me.pos.x, me.pos.y);
  me.vel.x = me.vel.y = 0;
}
const put = (id: string, dx: number, dy: number, more: object = {}): Entity => {
  const e = spawn(id, X + dx + 0.5, Y + dy + 0.5, { z: sim.tiles.ground(X + dx + 0.5, Y + dy + 0.5), ...more });
  e.prevZ = e.z;
  return e;
};
const acts = (ev: SimEvent[], act: string): number => ev.filter((e) => e.type === 'living' && e.act === act).length;
const until = (n: number, done: () => boolean): SimEvent[] => {
  const all: SimEvent[] = [];
  for (let i = 0; i < n && !done(); i++) all.push(...run(sim, 1));
  return all;
};
const tile = (dx: number, dy: number): string => sim.tiles.info(X + dx + 0.5, Y + dy + 0.5).id;

// 1. It eats what grows, and what it eats is up again.
hall();
for (const d of [3, 4, 5]) sim.tiles.setKind(X + d, Y, tileCode('wildCaps'));
let beast = put('shellback', 0, 0);
let ev = until(900, () => tile(3, 0) === 'wildBed');
check('a shellback goes to a bed of caps and crops it', tile(3, 0) === 'wildBed' && acts(ev, 'crop') > 0, tile(3, 0));
check('what it cropped is down to come up again', sim.tiles.info(X + 3.5, Y + 0.5).later !== undefined);

// 2. Come close and it shuts; nothing hunts it so; back off and it opens.
stand(-3, 0);
beast.pos = { x: X + 0.5, y: Y + 0.5 };
beast.ai && (beast.ai.think = 0);
ev = until(200, () => !!beast.status['curled']);
check('close up, it rolls into a ball', !!beast.status['curled'] && acts(ev, 'shut') === 1);
const hp = beast.hp;
sim.state.queues.effects.push({ target: { kind: 'entity', id: beast.id }, effects: [{ type: 'damage', amount: 20, kind: 'cut' }], source: null, from: null });
run(sim, 2);
check('a blade slides off a shut one', hp - beast.hp <= 2, `${hp - beast.hp}`);
stand(-13, 0);
until(400, () => !beast.status['curled']);
check('leave it be and it opens', !beast.status['curled']);

// 3. Shoved while shut, it bowls over whoever is in the way.
hall();
beast = put('shellback', 0, 0, { status: { curled: 400 } });
const foe = put('raider', 3, 0);
foe.ai!.think = 1e9;
const foeHp = foe.hp;
sim.state.queues.effects.push({ target: { kind: 'entity', id: beast.id }, effects: [{ type: 'push', force: 6 }], source: me.id, from: { x: X - 1, y: Y + 0.5 } });
ev = until(80, () => foe.hp < foeHp);
run(sim, 4);
check('shoved, it rolls and bowls a raider over', foe.hp < foeHp && acts(ev, 'rolled') > 0 && foe.actor?.lastAttacker === me.id, `${foeHp} -> ${foe.hp}, rolled ${(beast.pos.x - X).toFixed(1)} m`);

// 4. Fed by hand, it comes to trust you: no more ball, and it ambles after you.
hall();
beast = put('shellback', 0, 0);
for (let i = 0; i < 4; i++) {
  stand(-12, 0);
  put('looseItem', 2, 1, { item: { id: 'caveCaps', count: 1 }, gift: me.id });
  delete beast.ai!.fed;
  delete beast.status['curled'];
  until(500, () => ![...sim.state.entities.values()].some((e) => e.item?.id === 'caveCaps' && !e.dead));
}
const trust = feelingOf(sim.state.factions, beast, me);
check('fed four times, it trusts whoever fed it', trust >= 0.75, trust.toFixed(2));
delete beast.status['curled'];
beast.ai!.fed = 1e9;
stand(-9, 0);
beast.pos = { x: X + 0.5, y: Y + 0.5 };
until(1200, () => Math.hypot(beast.pos.x - me.pos.x, beast.pos.y - me.pos.y) < 4);
check('and ambles after them, unafraid', Math.hypot(beast.pos.x - me.pos.x, beast.pos.y - me.pos.y) < 4 && !beast.status['curled'], Math.hypot(beast.pos.x - me.pos.x, beast.pos.y - me.pos.y).toFixed(1));

// 5. The spinner's lair: webs across the way, a larder, and it comes to what it catches.
hall(12, 'gravel');
for (let i = -12; i <= 12; i++) for (const w of [-2, 2]) if (Math.abs(i) > 3) sim.tiles.setKind(X + i, Y + w, tileCode('cryptWall'));
const spider = put('webSpinner', 0, 0);
run(sim, 30);
const webs = (): Entity[] => [...sim.state.entities.values()].filter((e) => e.def === 'web' && !e.dead && Math.hypot(e.pos.x - X, e.pos.y - Y) < 14);
check('a spinner has strung the ways round its lair', webs().length >= 2, `${webs().length} webs`);
const web = webs().sort((a, z) => a.pos.x - z.pos.x)[0]!;
spider.ai!.think = 1e9;
stand(web.pos.x - X - 2, web.pos.y - Y - 0.5);
ev = run(sim, 40, () => ({ moveX: 0, moveY: 1, yaw: 0, angle: 0 }) as never);
me.pos.x = web.pos.x;
me.pos.y = web.pos.y;
ev.push(...run(sim, 5));
check('walk into one and you are held', !!me.status['snared'] && ev.some((e) => e.type === 'trapSprung' && e.entity === web.id), JSON.stringify(me.status));
const held = me.status['snared'] ?? 0;
spider.ai!.think = 0;
until(240, () => Math.hypot(spider.pos.x - me.pos.x, spider.pos.y - me.pos.y) < 2.2);
check('and it comes for you', Math.hypot(spider.pos.x - me.pos.x, spider.pos.y - me.pos.y) < 2.2, `${Math.hypot(spider.pos.x - me.pos.x, spider.pos.y - me.pos.y).toFixed(1)} m`);
me.status['snared'] = held;
sim.state.queues.effects.push({ target: { kind: 'entity', id: web.id }, effects: [{ type: 'damage', amount: 40, kind: 'cut' }], source: me.id, from: null });
run(sim, 2);
check('cut the web and you are free', !sim.state.entities.has(web.id) && !me.status['snared']);
const n = webs().length;
stand(-11, 8);
sim.state.entities.delete(-1);
spider.hp = spider.maxHp;
spider.ai!.spun = { at: -1e6 };
spider.ai!.mode = 'idle';
spider.ai!.goal = null;
ev = until(700, () => webs().length > n);
check('it lays again what was torn down', webs().length > n && acts(ev, 'spin') > 0, `${n} -> ${webs().length}`);
// A heavy beast goes straight through one; so does fire.
const w2 = webs()[0]!;
const heavy = put('shellback', 0, 0);
heavy.pos = { ...w2.pos };
run(sim, 3);
check('a shellback walks straight through a web', !sim.state.entities.has(w2.id) && !heavy.status['snared']);

// 6. It wraps what it kills: everything the dead had on them is in the bundle.
hall();
const spin2 = put('webSpinner', 0, 0);
spin2.ai!.spun = { at: 1e9 };
const rat = put('raider', 1.4, 0);
rat.hp = 1;
rat.ai!.think = 1e9;
until(400, () => rat.dead || !sim.state.entities.has(rat.id));
run(sim, 2);
const bundle = [...sim.state.entities.values()].find((e) => e.def === 'cocoon' && Math.hypot(e.pos.x - X, e.pos.y - Y) < 6);
check('what a spinner kills is wrapped with all it had on it', !!bundle?.stored?.length, `${bundle?.stored?.map((i) => i.id).join(', ')}`);
if (bundle) sim.state.queues.effects.push({ target: { kind: 'entity', id: bundle.id }, effects: [{ type: 'damage', amount: 40, kind: 'cut' }], source: me.id, from: null });
const loose = bundle?.stored?.length ?? 0;
run(sim, 3);
check('cut the bundle open and it spills out', [...sim.state.entities.values()].filter((e) => e.item && Math.hypot(e.pos.x - X, e.pos.y - Y) < 6).length >= loose);

// 7. Blood feeds the ground, and what comes up feeds the grazers.
hall();
const dies = put('caveRat', 0, 0);
const big = put('raider', 5, 0);
for (const d of [dies, big]) sim.state.queues.effects.push({ target: { kind: 'entity', id: d.id }, effects: [{ type: 'damage', amount: 9999, kind: 'cut' }], source: me.id, from: null });
run(sim, 3);
let rot = 0;
for (let j = -3; j <= 3; j++) for (let i = 2; i <= 8; i++) if (tile(i, j) === 'rotBed') rot++;
check('where something big bled to death the ground turns', rot >= 1, `${rot} tiles`);
const caps = sim.tiles.info(X + 5.5, Y + 0.5);
check('and grave caps are on their way there', caps.later !== undefined && CONTENT.tiles[caps.later.into]?.id === 'rotCaps');

// 8. A pale hunter thrown meat eats that and lets you be; fed enough, it no longer comes for you at all.
hall();
const pale = put('paleHunter', 2, 0);
put('looseItem', 1, 1, { item: { id: 'shellMeat', count: 1 }, gift: me.id });
ev = until(400, () => acts([], '') > 0 || pale.ai!.fed !== undefined);
check('a pale hunter goes for the meat you threw first', pale.ai!.fed !== undefined && pale.ai!.fed > sim.state.tick, `${ev.length}`);
stand(-6, 0);
const before = me.hp;
run(sim, 300);
check('fed, it leaves you alone', me.hp === before, `${before - me.hp} harm`);

// 9. Shut is safe from teeth; open is not.
hall();
const prey = put('shellback', 2, 0, { status: { curled: 5000 } });
prey.ai!.think = 1e9;
const hunter = put('webSpinner', -1, 0);
hunter.ai!.spun = { at: 1e9 };
stand(-13, -13);
run(sim, 160);
check('no spinner wastes its teeth on a shut one', prey.hp === prey.maxHp, `${prey.maxHp - prey.hp} lost`);
prey.status = {};
until(400, () => prey.hp < prey.maxHp);
check('caught open, it is a meal', prey.hp < prey.maxHp);

// 10. The kinds stand and fall together, stretch by stretch.
(CONTENT.habitats as unknown[]).push({ realm: 'underworld', thing: 'caveRat', tiles: [tileCode('gravel')], day: 4, night: 4, group: [2, 4] }, { realm: 'underworld', thing: 'webSpinner', tiles: [tileCode('gravel')], day: 2, night: 2, group: [1, 1], needs: ['caveRat'] }, { realm: 'underworld', thing: 'shellback', tiles: [tileCode('gravel')], day: 4, night: 4, group: [2, 4], hunted: ['webSpinner'] });
[X, Y] = [22000, 18000];
const at = (id: string): number => herdLeft(ctx, id, X, Y);
const [s0, b0] = [at('webSpinner'), at('shellback')];
herdTake(ctx, 'caveRat', X, Y, 1e6);
const s1 = at('webSpinner');
check('with the rats gone from a stretch, fewer spinners can live there', s1 < s0 * 0.5, `${s0.toFixed(1)} -> ${s1.toFixed(1)}`);
herdTake(ctx, 'webSpinner', X, Y, 1e6);
for (let i = 0; i < 3; i++) at('shellback');
sim.state.tick += 1;
check('with the spinners gone, there is room for more shellbacks', at('shellback') >= b0 && b0 > 0, `${b0.toFixed(1)} -> ${at('shellback').toFixed(1)}`);

// 11. Both kinds have their own look and voice.
for (const id of ['shellback', 'webSpinner', 'web', 'cocoon']) check(`${id} has its own picture`, !!CONTENT.art[thingDef(CONTENT, id).sprite ?? '']);
check('a shut shellback has its own picture', !!CONTENT.art['shellbackCurled']);
if (failures()) throw new Error(`${failures()} failed`);
