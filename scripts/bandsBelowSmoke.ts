// PEOPLE WITH BUSINESS BELOW: a lamp crew lays its marks in and follows them home, a touched mark sends it wrong, a traveller can lead it out, thieves follow the same marks, and the beast that carries the finds can be robbed or fed away
import { check, failures, run, world } from './matterKit';
import { CONTENT, feelingOf, sway } from '../src/content';
import { fallHere } from '../src/sim/delving';
import { noteTheft } from '../src/sim/rpg/placing';
import { newGroup, setOff } from '../src/sim/groupClock';
import { trailChoice, trailOptions } from '../src/sim/social/trailTalk';
import { hallNear, hallOff, underRoute } from '../src/sim/world/underRoute';
import type { Entity, Group, SimContext, SimEvent, Vec2 } from '../src/types';
import { bagOf } from '../src/types';

(CONTENT.habitats as unknown[]).length = 0;
for (const k of ['lampCrew', 'lampThieves']) (CONTENT.groups[k] as { count: number }).count = 0;
const M = CONTENT.groups.lampCrew?.marks as { mishap: number };
M.mishap = 0;
const { sim, me } = world(4242);
const { state } = sim;
const { ctx } = sim as unknown as { ctx: SimContext };
state.queues.travel.push({ to: 'underworld', x: me.pos.x, y: me.pos.y, by: me.id });
run(sim, 2);

const stand = (p: Vec2): void => {
  let at = p;
  for (let i = 0; i < 40 && sim.tiles.blocked(at.x, at.y); i++) at = { x: p.x + Math.cos(i * 2.4) * (i * 0.2), y: p.y + Math.sin(i * 2.4) * (i * 0.2) };
  [me.pos.x, me.pos.y, me.prev.x, me.prev.y] = [at.x, at.y, at.x, at.y];
  me.z = me.prevZ = sim.tiles.ground(at.x, at.y);
  me.vel.x = me.vel.y = 0;
};
const find = (id?: number): Entity | undefined => (id === undefined ? undefined : state.entities.get(id));
const bodies = (g: Group): Entity[] => (g.live ?? []).flatMap((id) => { const e = find(id); return e && !e.dead && e.ai?.band === g.id ? [e] : []; });
const beast = (g: Group): Entity | undefined => (g.live ?? []).map(find).find((e) => e?.def === 'packShellback' && !e.dead);
const middle = (g: Group): Vec2 => { const b = bodies(g); return { x: b.reduce((s, e) => s + e.pos.x, 0) / b.length, y: b.reduce((s, e) => s + e.pos.y, 0) / b.length }; };
/** Runs on with the traveller kept `off` m from the band (undefined: left where they are), until `done` or `n` ticks. */
function until(n: number, done: () => boolean, g?: Group): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < n && !done(); i++) {
    me.hp = me.maxHp = 1e6;
    // Nobody else's business: only the bands under test are about.
    for (const e of [...state.entities.values()]) if (e.actor && !e.player && e.ai?.band === undefined && e.def !== 'packShellback') state.entities.delete(e.id);
    if (g && i % 20 === 0 && bodies(g).length) stand({ x: middle(g).x - 4, y: middle(g).y - 4 });
    all.push(...run(sim, 1));
  }
  return all;
}
const acts = (ev: SimEvent[], act: string): number => ev.filter((e) => e.type === 'living' && e.act === act).length;
const says = (ev: SimEvent[]): string[] => ev.flatMap((e) => (e.type === 'say' ? [e.text] : []));
let next = 900;
/** Whether word of it is on some town's record up on the land, or on its way there. */
const told = (what: string): boolean => !!state.ledger?.waiting?.some((n) => n.what === what) || Object.values(state.ledger?.books ?? {}).some((b) => b.log.some((l) => l.what === what));
const home = hallNear(state.seed, me.pos.x, me.pos.y) as Vec2;
function band(kind: string, at: Vec2): Group {
  const g = newGroup(ctx, next++, kind, at);
  g.home = { ...at };
  (state.groups ??= { list: [], next: 1e5 }).list = [...(state.groups?.list ?? []), g];
  return g;
}
const end = (g: Group): void => { for (const id of g.live ?? []) state.entities.delete(id); for (const m of g.trail?.marks ?? []) if (m.id !== undefined) state.entities.delete(m.id); if (state.groups) state.groups.list = state.groups.list.filter((o) => o !== g); };
const hall = [1, 2, 3, 4, 5, 6, 7, 8].map((r) => hallOff(state.seed, home, [50, 90], r)).find((h) => h && (underRoute(state.seed, home, h)?.length ?? 0) >= 3) as Vec2;
check('there is a hall to work within a walk of the stair', !!hall, JSON.stringify({ home, hall }));

// 1. In by lamplight, a mark at every hall.
stand(home);
run(sim, 40);
const a = band('lampCrew', home);
setOff(ctx, a, { id: 'delveHall', to: hall }, home);
let ev = until(200, () => !!a.live, undefined);
check('a crew sets out near a traveller, with its beast', bodies(a).length >= 2 && !!beast(a), `${bodies(a).length} ${beast(a)?.def}`);
ev = until(6000, () => a.stage === 'there', a);
const laid = a.trail?.marks ?? [];
const seen = laid.filter((m) => find(m.id)?.def === 'trailMark');
check('it lays a mark at every hall on the way in', a.stage === 'there' && laid.length >= 3 && a.trail?.laid === laid.length && seen.length >= 2, `${a.trail?.laid}/${laid.length}, ${seen.length} standing, ${state.tick}`);
check('each arrow points back toward the hall before', laid.every((m, i) => { const p = laid[i - 1] ?? home; return Math.cos(m.a - Math.atan2(p.y - m.y, p.x - m.x)) > 0.9; }));

// 2. They work the hall: what lies there goes into the beast's packs.
ev = until(3000, () => (beast(a)?.stored?.length ?? 0) > 0, a);
check('what they find goes on the beast', (beast(a)?.stored?.length ?? 0) > 0, JSON.stringify(beast(a)?.stored));

// 3. An arrow turned while they are at it sends them wrong, and they knock for help.
const mark = laid[laid.length - 2] as (typeof laid)[number];
stand(mark);
run(sim, 40);
const m = find(mark.id);
if (m) m.angle += Math.PI * 0.8;
run(sim, 40);
check('a turned arrow is kept as it was left', mark.now !== undefined, `${mark.now} ${mark.a} ${m?.def}`);
a.end = state.tick;
ev = until(3000, () => a.journey === 'strayed', a);
check('following it home they stray', a.journey === 'strayed', `${a.journey}/${a.stage}`);
ev = until(1500, () => false, a);
check('lost, they knock on the stone', acts(ev, 'knock') > 1, `${acts(ev, 'knock')} ${JSON.stringify(says(ev).slice(0, 5))}`);
check('word of it waits for the town above', told('crewLate'));

// 4. Led out by a traveller to a mark they know.
const one = bodies(a)[0] as Entity;
check('lost, one of them asks to be led', trailOptions(ctx, one).some((o) => o.action === 'leadOut'));
trailChoice(ctx, one, me, 'leadOut');
const coin = (): number => bagOf(me).find((s) => s.id === CONTENT.rules.currency)?.count ?? 0;
const had = coin();
const good = laid[Math.max(0, laid.length - 3)] as Vec2;
const way = [...(underRoute(state.seed, middle(a), good) ?? []), good];
ev = [];
for (const p of way) { stand(p); ev.push(...until(700, () => a.journey !== 'strayed' || Math.hypot(middle(a).x - p.x, middle(a).y - p.y) < 6)); }
check('they follow the traveller to a mark they know, and make for home', a.journey === 'upStair', `${a.journey}/${a.stage} led ${a.led}`);
check('and are thankful, in words and coin', coin() > had && state.journal.some((j) => j.text.includes(a.name)), `${had} -> ${coin()} ${JSON.stringify(says(ev).slice(-3))}`);
ev = until(5000, () => a.stage === 'there', a);
check('the town above hears who brought them out', told('ledOut'));
check('home by their own stair', a.journey === 'upStair' && a.stage === 'there', `${a.journey}/${a.stage}`);
end(a);

// 5. Set right again, they find it out for themselves.
const b = band('lampCrew', home);
setOff(ctx, b, { id: 'delveHall', to: hall }, home);
stand(home);
until(200, () => !!b.live);
until(6000, () => b.stage === 'there', b);
const bm = b.trail?.marks.at(-2) as (typeof laid)[number];
stand(bm);
run(sim, 40);
const be = find(bm.id);
const was = be?.angle ?? 0;
if (be) be.angle += Math.PI * 0.8;
run(sim, 30);
b.end = state.tick;
until(3000, () => b.journey === 'strayed', b);
stand(bm);
run(sim, 40);
const again = find(bm.id);
if (again) again.angle = was;
ev = until(300, () => b.journey !== 'strayed');
check('the arrow set right, they know their way again', b.journey === 'upStair', b.journey);

// 6. Their beast: hands in its packs are seen, and fed well enough it walks off with whoever feeds it.
const pack = beast(b) as Entity;
const mate = bodies(b)[0] as Entity;
const liking = (e: Entity): number => feelingOf(state.factions, e, me);
stand({ x: pack.pos.x + 1, y: pack.pos.y });
let before = liking(mate);
const near = Math.hypot(mate.pos.x - pack.pos.x, mate.pos.y - pack.pos.y);
noteTheft(ctx, me, pack);
check('hands in the packs turn the crew against them', liking(mate) < before, `${before} -> ${liking(mate)} at ${near.toFixed(1)}m`);
sway(state.factions, CONTENT.rules.people.remember, pack, me, 1.4);
before = liking(mate);
ev = [];
for (let i = 0; i < 40 && pack.ai?.keeper !== undefined; i++) { stand({ x: pack.pos.x + 5, y: pack.pos.y }); ev.push(...until(30, () => pack.ai?.keeper === undefined)); }
check('fed by a stranger, the beast goes off with them', pack.ai?.keeper === undefined, String(pack.ai?.keeper));
end(b);
state.entities.delete(pack.id);

// 6b. A crew that never came up lies where it fell, each by name.
const d = band('lampCrew', home);
setOff(ctx, d, { id: 'delveHall', to: hall }, home);
stand(home);
until(200, () => !!d.live);
const roll = [...(d.roster ?? [])];
check('each of a crew goes by a name', roll.length === bodies(d).length && new Set(roll).size === roll.length && bodies(d).every((e) => roll.includes(e.called ?? '')), roll.join(', '));
end(d);
d.cargo = [{ id: 'silverOre', count: 3 }];
fallHere(ctx, d, { x: home.x + 6, y: home.y });
run(sim, 90);
const lamp = [...state.entities.values()].find((e) => e.def === 'coldLamp');
const ore = [...state.entities.values()].some((e) => e.item?.id === 'silverOre' || e.stored?.some((x) => x.id === 'silverOre'));
check('their lamp stands cold where they fell, their names on it and what they had found beside it', !!lamp && roll.every((n) => lamp.label?.includes(n)) && ore, `${lamp?.label} ore ${ore}`);

// 7. Thieves come in along the same marks; a mark knocked down loses them.
const c = band('lampCrew', home);
setOff(ctx, c, { id: 'delveHall', to: hall }, home);
stand(home);
until(200, () => !!c.live);
until(6000, () => c.stage === 'there', c);
const t = band('lampThieves', home);
setOff(ctx, t, { id: 'dogCrew', to: { ...c.to }, target: c.id }, home);
check('thieves go in by the marks', (t.via?.length ?? 0) >= 2, JSON.stringify(t.via?.length));
const down = c.trail?.marks[1];
if (down) { stand(down); run(sim, 40); const e = find(down.id); if (e) state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount: 99, kind: 'blunt' }], source: me.id, from: null }); run(sim, 30); }
check('a mark kicked over is down', !!down?.down, JSON.stringify(down));
ev = until(3000, () => t.journey !== 'dogCrew', t);
check('and the thieves lose the trail at it', t.journey === 'lieUp', `${t.journey}/${t.stage} ${JSON.stringify(says(ev).slice(-3))}`);
if (failures()) throw new Error(`${failures()} failed`);
