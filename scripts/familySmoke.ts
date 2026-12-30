// FAMILIES: a village starts with couples and children sharing a name and a house; children keep to a parent, sweethearts walk out, wed and have children; the fed grow in number, the starving die, and years unseen settle with the food.
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, YEAR, grownBy, isYoung, keepNews, ticksPerHour } from '../src/content';
import { BORN, familyName, houseOf, kinOf, companion } from '../src/sim/kin';
import { nearness, familyWords, talkedWell } from '../src/sim/social/familyTalk';
import { foodIn, storesOf } from '../src/sim/stores';
import { shunned } from '../src/sim/social/law';
import { reply } from '../src/sim/social/answers';
import { addItem, standingOf, type Entity, type SimContext } from '../src/types';

declare const process: { env: Record<string, string | undefined> };
const { sim, me } = world(4242);
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const S = sim.state;
const F = CONTENT.rules.family;
const DAY = Math.round(ticksPerHour(CONTENT) * 24);
if (me.player) me.player.cheats = { ...(me.player.cheats ?? {}), god: true };
const later = (days: number): void => {
  S.tick += DAY * days;
  S.weather.day += days;
  S.tick += CONTENT.rules.places.every - (S.tick % CONTENT.rules.places.every) - 1;
  run(sim, 2);
};
const v = find(sim, 'village');
if (v) visit(sim, me, v);
const l = S.locations.find((q) => q.name === v?.name);
for (let t = 0; t < 20 * 60 && l && !l.populated; t++) run(sim, 1);
const id = l?.id ?? -1;
const folk = (): Entity[] => [...S.entities.values(), ...[...S.asleep.values()].flat()].filter((e) => e.npc?.locationId === id && !e.dead && e.site !== undefined && e.errand?.stage !== 'lost');
const b = () => S.ledger?.books[id];
const kin = (e: Entity) => kinOf(S, CONTENT, e);
const seat = (s: number | undefined): Entity | undefined => folk().find((e) => e.npc?.seat === s);
const pair = folk().find((e) => kin(e)?.fond?.wed);
const mate = seat(pair && kin(pair)?.fond?.seat);
check('a village has couples sharing a name and a house', !!pair?.npc && !!mate?.npc && familyName(pair.npc.name) === familyName(mate.npc.name) && pair.npc.home.x === mate.npc.home.x, `${pair?.npc?.name} and ${mate?.npc?.name}`);
const kids = folk().filter(isYoung);
const kid = kids[0];
const parent = seat(kid && kin(kid)?.of?.[0]);
check('its children bear their parents\' name, are smaller, and live with them', !!kid?.npc && !!parent?.npc && familyName(kid.npc.name) === familyName(parent.npc.name) && grownBy(CONTENT, S.tick, kid) < 0.9 && kid.npc.home.x === parent.npc.home.x, `${kids.length} children: ${kids.map((k) => k.npc?.name).join(', ')}`);
check('people have a family name each', folk().every((e) => (e.npc?.name.split(' ').length ?? 0) === 2), folk().map((e) => e.npc?.name).join(', '));
const settle = (e: Entity): void => {
  for (const k of Object.keys(e.actor?.sheet.needs ?? {})) if (e.actor?.sheet.needs) e.actor.sheet.needs[k] = 0;
  delete e.errand;
};
if (kid && parent?.npc) {
  check('asked about themselves they tell of their family', familyWords(ctx, parent).includes(kid.npc?.name.split(' ')[0] ?? '?') && familyWords(ctx, kid).length > 5, `${familyWords(ctx, parent)} / ${familyWords(ctx, kid)}`);
  S.weather.time = 0.35;
  const k = kin(kid);
  if (k && kid.npc) k.born = kid.npc.born = S.tick;
  for (const s of k?.of ?? []) { const p = seat(s); if (p) settle(p); }
  settle(kid);
  run(sim, 20);
  const lead = companion(ctx, kid);
  if (lead) {
    // Their parent goes somewhere else in the village: the child goes after them.
    const side = { x: l!.pos.x + 9, y: l!.pos.y + 6 };
    lead.pos = { ...side };
    lead.z = sim.tiles.ground(side.x, side.y);
    kid.pos = { x: l!.pos.x - 8, y: l!.pos.y + 5 };
    kid.z = sim.tiles.ground(kid.pos.x, kid.pos.y);
    let near = 0;
    for (let i = 0; i < 20 * 60; i++) {
      S.weather.time = 0.35;
      settle(lead);
      run(sim, 1);
      if (i > 20 * 25 && Math.hypot(lead.pos.x - kid.pos.x, lead.pos.y - kid.pos.y) < 6) near++;
    }
    check('a small child goes about at a parent\'s heels', near > 20 * 20, `near ${near} of ${20 * 35} ticks, doing ${kid.ai?.doing}`);
  } else check('a small child goes about at a parent\'s heels', false, 'no parent about');
  // A child struck, on the ground and up on a floor of cells: it hurts, and the whole town holds it against whoever did it.
  const name = me.player?.name ?? '';
  const [gx, gy] = [Math.floor(l!.pos.x) + 2, Math.floor(l!.pos.y) + 2];
  for (const up of [false, true]) {
    const top = Math.ceil(sim.tiles.ground(gx, gy)) + 3;
    if (up) for (let dx = -2; dx <= 3; dx++) for (let dy = -2; dy <= 2; dy++) ctx.matter.setKind(gx + dx, gy + dy, top, CONTENT.tileIds['plank'] ?? CONTENT.tileIds['stone'] ?? 1);
    [me, kid].forEach((e, i) => {
      e.pos = { x: gx + 0.5 + i, y: gy + 0.5 };
      e.vel = { x: 0, y: 0 };
      e.z = e.prevZ = up ? S.volume.standAt(e.pos.x, e.pos.y, top + 1, 1) : sim.tiles.ground(e.pos.x, e.pos.y);
    });
    S.tick += CONTENT.rules.law.hush + 1;
    if (b()) { b()!.standing[name] = 0; b()!.log.length = 0; }
    kid.hp = kid.maxHp;
    S.queues.effects.push({ target: { kind: 'entity', id: kid.id }, effects: [{ type: 'damage', amount: 12, kind: 'blunt' }], source: me.id, from: { ...me.pos } });
    run(sim, 3);
    const where = up ? 'on a floor of cells' : 'on the ground';
    check(`a child can be hurt ${where}`, !kid.dead && kid.hp < kid.maxHp, `${kid.hp} of ${kid.maxHp}, z ${kid.z.toFixed(1)}`);
    check('  ... the town knows who did it, and none of it will talk to them', !!b()?.log.some((e) => e.what === 'childBeaten' && e.by === name) && standingOf(b(), name) <= CONTENT.rules.law.shun && !!parent && shunned(ctx, parent, me) !== null, `standing ${standingOf(b(), name)}, ${parent && shunned(ctx, parent, me)}`);
  }
  // Someone who is no traveller: everyone near turns on them.
  const thug = ctx.spawn('villager', gx + 1.5, gy + 1.5, { npc: { ...(parent as Entity).npc!, name: 'Stranger', locationId: -1, seat: undefined } });
  thug.faction = me.faction;
  const near = folk().filter((e) => S.entities.has(e.id) && Math.hypot(e.pos.x - thug.pos.x, e.pos.y - thug.pos.y) < CONTENT.rules.law.call);
  kid.hp = kid.maxHp;
  S.queues.effects.push({ target: { kind: 'entity', id: kid.id }, effects: [{ type: 'damage', amount: 12, kind: 'blunt' }], source: thug.id, from: { ...thug.pos } });
  run(sim, 3);
  check('  ... and a stranger who does it has everyone near against them', near.length > 3 && near.every((e) => (e.ai?.feels?.[thug.id] ?? 0) < 0), `${near.filter((e) => (e.ai?.feels?.[thug.id] ?? 0) < 0).length} of ${near.length}`);
  S.entities.delete(thug.id);
  if (b()) { b()!.standing = {}; delete b()!.wanted; }
}
// The old put down their work: elders, who know and tell the most.
const smith = folk().find((e) => !isYoung(e) && S.entities.has(e.id) && !!CONTENT.roles[e.npc?.role ?? '']?.trade && !e.actor?.working);
if (smith?.npc && b()) {
  const trade = smith.npc.role;
  delete smith.errand;
  (((b()!.kin ??= {})[smith.npc.seat ?? -1] ??= {})).until = S.tick + DAY * (F.old.days - 1);
  later(0);
  check('grown old, someone puts down their trade and is an elder', smith.npc.role === F.old.role && !smith.npc.stock.length && !CONTENT.roles[smith.npc.role]?.trade && kin(smith)?.was === trade, `${trade} -> ${smith.npc.role}`);
  check('  ... tells of it, and the village does', familyWords(ctx, smith).includes(trade) && !!b()?.log.some((e) => e.what === 'retired'), familyWords(ctx, smith));
  const plain = folk().find((e) => e.ai && !isYoung(e) && e.npc?.role !== F.old.role);
  const list = (e: Entity | undefined): number => {
    for (let i = 0; i < 40 && e; i++) keepNews(CONTENT, e, { did: 'hunted', doer: 9000 + i, doerName: 'Tam', whom: 9100 + i, whomName: 'a deer', whomSide: 'wild', place: 'the wood', day: S.weather.day });
    return e?.ai?.news?.length ?? 0;
  };
  const [mine, theirs] = [list(smith), list(plain)];
  check('an elder keeps more news in mind than others', mine > theirs * 2, `${mine} against ${theirs}`);
  const told = (e: Entity): number => {
    if (e.ai) e.ai.news = [];
    const seen = new Set<string>();
    if (e.npc) e.npc.told = [];
    // (What they said is kept as keys: places `p:`, the town's own news `h:`.)
    for (let i = 0; i < 12; i++) {
      reply(ctx, e, me, { label: '', action: 'rumour' }, (i * 0.618) % 1);
      for (const k of e.npc?.told ?? []) if (/^[ph]:/.test(k)) seen.add(k);
    }
    return seen.size;
  };
  if (plain) {
    const [a, z] = [told(smith), told(plain)];
    check('  ... and has more to tell a traveller who asks', a > z, `${a} against ${z}`);
    for (const e of [smith, plain]) if (e.ai) e.ai.news = [];
  }
}
// Two single people: every good talk brings them closer, until they are wed under one roof.
const single = folk().filter((e) => !isYoung(e) && !kin(e)?.fond);
const [x, y] = single;
if (x?.npc && y?.npc && b()) {
  const warm: string[] = [];
  for (let i = 0; i < 400 && !kin(x)?.fond?.wed; i++) {
    S.tick++;
    talkedWell(ctx, x, y, true);
    const n = nearness(ctx, x, y);
    if (n && warm[warm.length - 1] !== n) warm.push(n);
    if (kin(x)?.fond && kin(x)?.fond?.wed !== true && warm.length === 1) {
      S.weather.time = 0.75;
      settle(x); settle(y);
      const follows = (kin(x)?.fond?.seat ?? 0) < (x.npc.seat ?? 0) ? x : y;
      y.pos = { x: x.pos.x + 10, y: x.pos.y }; run(sim, 21);
      if (warm.length === 1 && !warm.includes('walk')) check('sweethearts go about together of an evening', companion(ctx, follows) !== undefined), warm.push('walk');
    }
  }
  check('two people grow closer talk by talk until they wed', warm.join(' ') === 'sweet walk sweet love wed' || (warm.includes('love') && warm.includes('wed')), warm.join(' '));
  check('  ... and share a name and a house', familyName(x.npc.name) === familyName(y.npc.name) && x.npc.home.x === y.npc.home.x && houseOf(b(), x.npc.seat ?? -1) === houseOf(b(), y.npc.seat ?? -2), `${x.npc.name}, ${y.npc.name}`);
  run(sim, 2);
  check('  ... and the village tells of it', !!b()?.log.some((e) => e.what === 'wed'));
  // Fed, with bread in the store: a child comes, before the traveller's eyes.
  for (const s of storesOf(S, CONTENT, id)) addItem((s.stored ??= []), 'bread', 60);
  const before = folk().filter(isYoung).length;
  for (let i = 0; i < 60 && folk().filter(isYoung).length <= before; i++) {
    for (const e of folk()) settle(e);
    // (Awake all the while: the clock is moved on in parts of a day.)
    S.tick += Math.round(DAY / 4);
    S.tick += CONTENT.rules.places.every - (S.tick % CONTENT.rules.places.every) - 1;
    run(sim, 2);
  }
  const born = folk().filter((e) => (e.npc?.seat ?? 0) > BORN).sort((p, q) => (q.npc?.born ?? 0) - (p.npc?.born ?? 0))[0];
  check('a fed couple has a child, born at home', folk().filter(isYoung).length > before && !!born && S.entities.get(born.id) === born && Math.hypot(born.pos.x - (born.npc?.home.x ?? 0), born.pos.y - (born.npc?.home.y ?? 0)) < 4 && grownBy(CONTENT, S.tick, born) < 0.5, `${born?.npc?.name}`);
  if (born?.npc) {
    const k = kin(born);
    if (k) k.born = born.npc.born = S.tick - F.grown * DAY;
    later(0);
    const g = seat(born.npc.seat);
    check('grown, they take up a trade and are a child no longer', !!g && !isYoung(g) && g.def !== 'child' && g.npc?.role !== 'child' && !S.entities.has(born.id), `${g?.npc?.name} the ${g?.npc?.role}`);
  }
}
// Years with nobody there: numbers rise, fall in hard winters and settle.
me.pos.x = me.prev.x = me.pos.x + 4000;
run(sim, 40);
const counts: number[] = [];
const seen: Record<string, number> = {};
const push = S.queues.places.push.bind(S.queues.places);
S.queues.places.push = (...n) => { for (const q of n) if (q.place === id) seen[q.what] = (seen[q.what] ?? 0) + 1; return push(...n); };
const years = Number(process.env['YEARS'] ?? 10);
for (let d = 0; d < YEAR.days * years; d++) {
  later(1);
  counts.push(folk().length);
}
const every = counts.filter((_, i) => i % 12 === 0);
console.log('INFO', folk().filter((e) => CONTENT.roles[e.npc?.role ?? '']?.old).length, 'elders,', folk().filter(isYoung).length, 'children;', every.join(' '), JSON.stringify(seen), 'food', storesOf(S, CONTENT, id).reduce((n, s) => n + foodIn(CONTENT, s.stored ?? []), 0));
const late = counts.slice(-YEAR.days * 4);
const mean = (a: number[]): number => a.reduce((p, q) => p + q, 0) / Math.max(1, a.length);
check('years unseen: people are born and grow up', (seen['born'] ?? 0) > 3 && (seen['grown'] ?? 0) > 2);
check('  ... numbers settle, neither dying out nor growing without end', mean(late) > 6 && mean(late) < 80 && Math.max(...late) < mean(late) * 2 && Math.min(...late) > mean(late) * 0.35, `mean ${mean(late).toFixed(1)}, ${Math.min(...late)}..${Math.max(...late)}`);
// The food gone, they starve and dwindle; with it back, they grow again. (All in their prime first: this is about hunger, not a run of old age.)
for (const e of folk()) {
  const k = kin(e);
  if (!k || !e.npc || isYoung(e)) continue;
  k.born = e.npc.born = S.tick - Math.round(F.grown * 1.2 * DAY);
}
const full = folk().length;
const roles = new Map(folk().map((e) => [e.npc?.seat, e.npc?.role ?? '']));
for (let d = 0; d < 14; d++) {
  for (const s of storesOf(S, CONTENT, id)) s.stored = (s.stored ?? []).filter((q) => CONTENT.items[q.id]?.category !== 'food' && q.id !== 'grain');
  for (const e of folk()) if (e.npc && CONTENT.roles[e.npc.role]?.yields) e.npc.role = 'trader';
  later(1);
}
const low = folk().length;
for (const e of folk()) {
  const r = roles.get(e.npc?.seat);
  if (r && e.npc && !isYoung(e)) e.npc.role = r;
}
check('with nothing to eat they starve, the dead are remembered and to be buried', low < full && (seen['starved'] ?? 0) > 0 && (b()?.dead?.length ?? 0) > 0, `${full} -> ${low}`);
for (let d = 0; d < YEAR.days * 3; d++) {
  later(1);
}
check('and once fed again their numbers come back', folk().length > low, `${low} -> ${folk().length}`);
check('nobody holds a seat twice', new Set(folk().map((e) => e.npc?.seat)).size === folk().length);
if (failures()) throw new Error(`${failures()} family check(s) failed`);
console.log('all family checks passed');
