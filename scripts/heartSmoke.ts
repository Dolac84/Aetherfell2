// Headless checks: what each heart gives whoever stands in its reach, how far that is and how it is told, and that nothing of it leaks past the edge.
import { CONTENT, thingDef } from '../src/content';
import { tileCode } from '../src/content/tiles';
import { MiniMap } from '../src/render/miniMap';
import { SharedLogTracker, applySharedLog, cleanInput } from '../src/net/messages';
import { Simulation, createState } from '../src/sim';
import { giftAt, heartReach, heartsAt } from '../src/sim/hearts';
import { serialize } from '../src/sim/persistence/persistence';
import type { Heart, InputSnapshot, SimEvent } from '../src/types';
import { addItem, countItem, emptyInput } from '../src/types';
import { CX, CY, type Made, acts, field, put, said, wall, watch } from './heartKit';
import { check, failures, spawner } from './smokeKit';

declare const process: { exit(code: number): never };
/** Anything that chops, for the bench. */
const AXE = 'gear:axe:iron:common';
const HEARTS = Object.entries(CONTENT.things).flatMap(([id, t]) => (t.heart ? [{ id, def: t.heart }] : []));

// The edge: full strength right up to it, nothing past it; told and heard going in and out; and wider the higher over the ground it stands.
{
  check('five hearts, the bell’s not among them, and the lamp’s reach by far the longest', HEARTS.length === 5 && !CONTENT.structures['greatBell'] && !CONTENT.sites['greatBell'] && HEARTS.every((h) => h.id === 'lampHeart' || h.def.near * 10 < (CONTENT.things['lampHeart']?.heart?.near ?? 0)), HEARTS.map((h) => `${h.id} ${h.def.near}+${h.def.rise}`).join(', '));
  const { sim, me, ctx, heart } = field();
  const h = heart('kilnHeart', 0, 100);
  watch(sim, 25);
  const share = (x: number): number => giftAt(sim.state, CONTENT, x, h.y, 'thrift')?.gives ?? 1;
  const r = heartReach(CONTENT.things['kilnHeart']?.heart ?? HEARTS[0]!.def, 0);
  check('as strong at the very edge as beside it, and nothing a step beyond', share(h.x + 1) === 0.5 && share(h.x - r + 0.2) === 0.5 && share(h.x - r - 0.2) === 1);
  put(me, h.x - r + 5, h.y);
  const into = watch(sim, 25);
  put(me, h.x - r - 6, h.y);
  const out = watch(sim, 25);
  put(me, h.x - r + 5, h.y);
  const again = watch(sim, 25);
  check('stepping in and out of its reach is told, seen and heard, and to and fro only says it once', acts(into, 'enter') === 1 && said(into).length === 1 && acts(out, 'leave') === 1 && said(out).length === 1 && acts(again, 'enter') === 1 && said(again).length === 0, [...said(into), ...said(out)].join(' | '));
  void ctx;
}
// Set by hand on a tower: the reach is counted from the ground under it, whatever the land's own height.
{
  const { sim, me, g } = field();
  sim.state.hearts = undefined;
  for (let z = 0; z < 20; z++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) wall(sim, CX + 6 + i, CY + j, g + z);
  const e = spawner(sim).spawn('skyHeart', CX + 7.5, CY + 1.5);
  put(e, CX + 7.5, CY + 1.5, g + 20);
  watch(sim, 40);
  const h = (sim.state.hearts as Heart[] | undefined)?.find((o) => o.id === e.id);
  const reach = h ? heartReach(thingDef(CONTENT, h.thing).heart ?? HEARTS[0]!.def, h.high) : 0;
  check('twenty metres up a tower it reaches 240 m further than on the floor', !!h && Math.abs(h.high - 20) < 0.6 && Math.abs(reach - 340) < 8 && Math.abs(g) > 3, `${h?.high.toFixed(1)} m over ground that is itself ${g} m up: ${reach.toFixed(0)} m`);
  const back = Simulation.fromSave(serialize(sim.state));
  const b = back?.state;
  check('a save keeps it, and what it gives', !!b && giftAt(b, CONTENT, me.pos.x, me.pos.y, 'leap')?.gives === giftAt(sim.state, CONTENT, me.pos.x, me.pos.y, 'leap')?.gives && !!giftAt(b, CONTENT, me.pos.x, me.pos.y, 'leap'));
  const friend = createState(sim.state.seed);
  const log = new SharedLogTracker().next(sim.state);
  if (log) applySharedLog(friend, log);
  check('and a friend’s world knows it as ours does', !!giftAt(friend, CONTENT, me.pos.x, me.pos.y, 'leap'));
}

// The titan: one blow fells a tree or splits a boulder, never a wall; and a bare fist sends a raider flying.
const blow = (made: Made, tile: string, item?: string): { left: string; ev: SimEvent[] } => {
  const { sim, me } = made;
  put(me, CX + 0.5, CY + 0.5);
  sim.tiles.setKind(CX + 1, CY, tileCode(tile) as 0);
  if (me.actor) {
    me.actor.weapon = item ?? null;
    if (item && !countItem(me.actor.inventory, item)) addItem(me.actor.inventory, item, 1);
    me.actor.sheet.stamina = me.actor.sheet.maxStamina;
  }
  const ev = watch(sim, 40, (i) => ({ yaw: 0, attack: i < 2 }));
  return { left: CONTENT.tiles[sim.tiles.kind(CX + 1, CY)]?.name ?? '?', ev };
};
{
  const plain = field();
  const titan = field();
  titan.heart('titanHeart');
  for (const [tile, down] of [['oak', true], ['pine', true], ['rock', true], ['snowBoulder', true], ['stoneWall', false], ['woodWall', false]] as const) {
    if (tileCode(tile) === undefined) continue;
    const name = CONTENT.tiles[tileCode(tile) as 0]?.name;
    const [a, b] = [blow(plain, tile), blow(titan, tile)];
    check(down ? `by the titan’s heart one blow brings down the ${name}` : `but not the ${name} somebody built`, a.left === name && (b.left === name) === !down && acts(b.ev, 'act') > 0 === down, `elsewhere ${a.left}; here ${b.left}, ${b.ev.filter((e) => e.type === 'tileBroken').length} broken`);
  }
  const fling = (m: Made): { far: number; ev: SimEvent[]; hit: boolean } => {
    put(m.me, CX - 20.5, CY + 6.5);
    if (m.me.actor) (m.me.actor.weapon = null), (m.me.actor.sheet.stamina = m.me.actor.sheet.maxStamina);
    const foe = spawner(m.sim).spawn('raider', CX - 19.2, CY + 6.5);
    foe.hp = foe.maxHp = 400;
    let far = 0;
    const ev = watch(m.sim, 45, (i) => {
      far = Math.max(far, foe.pos.x - (CX - 19.2));
      if (foe.hp === 400) put(foe, CX - 19.2, CY + 6.5);
      return { yaw: 0, attack: i < 2 };
    });
    m.sim.state.entities.delete(foe.id);
    return { far, ev, hit: foe.hp < 400 };
  };
  // The raider may land the first blow and spoil the punch: then again.
  const flung = (m: Made): { far: number; ev: SimEvent[] } => {
    let r = fling(m);
    for (let k = 0; k < 4 && !r.hit; k++) (m.me.hp = m.me.maxHp), (r = fling(m));
    return r;
  };
  const [a, b] = [flung(plain), flung(titan)];
  check('a bare fist there throws a raider right across a yard', b.far > 7 && b.far < 22 && b.far > a.far * 3 && acts(b.ev, 'act') > 0, `${a.far.toFixed(1)} m elsewhere, ${b.far.toFixed(1)} m here`);
}

// The tree: whatever was harvested in its reach stands ripe next dawn, in the dead of winter too; past its reach the land keeps its own time.
{
  const m = field();
  const { sim, me } = m;
  m.heart('treeHeart');
  m.heart('titanHeart');
  sim.state.weather.day = 100;
  sim.state.weather.time = 0.5;
  const cut = [['oak', 0, 10], ['pine', 4, 10], ['wheat', 0, 14], ['caveCaps', 4, 14], ['oak', 200, 0]] as const;
  for (const [tile, dx, dy] of cut) {
    const bare = CONTENT.tiles[tileCode(tile) as 0]?.breaksInto;
    sim.tiles.setKind(CX + dx, CY + dy, tileCode(tile) as 0);
    if (bare !== undefined) sim.tiles.setKind(CX + dx, CY + dy, bare);
  }
  const now = (): string[] => cut.map(([, dx, dy]) => CONTENT.tiles[sim.tiles.kind(CX + dx, CY + dy)]?.name ?? '?');
  const want = cut.map(([t]) => CONTENT.tiles[tileCode(t) as 0]?.name ?? '?');
  watch(sim, 200);
  const dusk = now();
  sim.state.weather.time = 0.245;
  sim.state.weather.day += 1;
  const ev = watch(sim, 200);
  const dawn = now();
  check('cut trees, reaped wheat and picked caps stand ripe again at dawn, in winter', dusk.every((n, i) => n !== want[i]) && [0, 1, 2, 3].every((i) => dawn[i] === want[i]) && dawn[4] !== want[4], `${dusk.join()} -> ${dawn.join()}`);
  check('the morning is told of and glints where things stand again', acts(ev, 'act') >= 4 && said(ev).some((t) => t.includes('ripe')), said(ev).join(' | '));
  watch(sim, 1200);
  check('and what stands ripe there stays so', [0, 1, 2, 3].every((i) => now()[i] === want[i]), now().join());
  // A stump cleared for building stays cleared: only what still grows comes back.
  sim.tiles.setKind(CX, CY + 10, tileCode('cobble') as 0);
  sim.state.weather.time = 0.245;
  sim.state.weather.day += 1;
  watch(sim, 60);
  check('ground cleared and paved is left to the builder', CONTENT.tiles[sim.tiles.kind(CX, CY + 10)]?.name === CONTENT.tiles[tileCode('cobble') as 0]?.name);
  void me;
}

// The kiln: what is made at a workplace takes half; what is made by hand, or past the edge, takes all of it.
{
  const make = (thing: string | null, planks: number, recipe = 'crate'): { made: boolean; left: number; ev: SimEvent[] } => {
    const m = field();
    if (thing) m.heart(thing);
    const bench = spawner(m.sim).spawn('workbench', m.me.pos.x + 1.4, m.me.pos.y);
    bench.angle = Math.PI;
    const bag = m.me.actor?.inventory ?? [];
    bag.length = 0;
    addItem(bag, 'plank', planks);
    addItem(bag, AXE, 1);
    addItem(bag, 'rawhide', 6);
    if (m.me.actor) m.me.actor.sheet.known = ['crate', 'shovel'];
    if (m.me.actor) m.me.actor.weapon = AXE;
    const before = countItem(bag, 'plank');
    const ev = watch(m.sim, 900, (i) => (i === 2 ? { craft: recipe } : {}));
    return { made: before > countItem(bag, 'plank'), left: before - countItem(bag, 'plank'), ev };
  };
  const [full, short, half, byHand] = [make(null, 6), make(null, 3), make('kilnHeart', 3), make('kilnHeart', 3, 'shovel')];
  check('a crate at the bench takes six planks, or three by the kiln’s heart', full.made && full.left === 6 && !short.made && half.made && half.left === 3 && acts(half.ev, 'act') > 0, `${full.left} (made ${full.made}); with three: elsewhere ${short.made}, here ${half.made} (${half.left}); ${said(half.ev).join(' | ')}`);
  check('what needs no workplace takes what it always did', byHand.left === 3 && byHand.made, `${byHand.left}`);
}

// The mountain: a tap is a hop, held it is a leap onto a roof; no fall hurts; and a load weighs nothing on your pace.
{
  const jump = (m: Made, hold: boolean): number => {
    put(m.me, CX + 0.5, CY + 0.5, m.g);
    let top = 0;
    watch(m.sim, 80, (i) => {
      top = Math.max(top, m.me.z - m.g);
      return { jump: i === 1, jumpHeld: hold && i > 0 };
    });
    return top;
  };
  const [plain, sky] = [field(), field()];
  sky.heart('skyHeart');
  const [a, tap, held] = [jump(plain, true), jump(sky, false), jump(sky, true)];
  check('tapped it is a hop as ever, held it clears a roof’s edge', Math.abs(tap - a) < 0.5 && held > 6 && held < 12, `${a.toFixed(1)} m elsewhere; ${tap.toFixed(1)} tapped, ${held.toFixed(1)} held`);
  // A house's wall and flat roof, five metres up, from the yard.
  for (let i = 4; i < 10; i++) for (let j = -3; j <= 3; j++) for (let z = 0; z < 5; z++) if (z === 4 || i === 4) wall(sky.sim, CX + i, CY + j, sky.g + z);
  put(sky.me, CX - 0.5, CY + 0.5, sky.g);
  const track: string[] = [];
  watch(sky.sim, 70, (i) => (i % 6 || track.push(`${(sky.me.pos.x - CX).toFixed(1)}/${(sky.me.z - sky.g).toFixed(1)}`), { yaw: 0, forward: sky.me.pos.x < CX + 5.5 ? 1 : -0.4, jump: i === 2, jumpHeld: i > 1 && i < 13 }));
  check('and from the yard it lands you on a five-metre roof', Math.abs(sky.me.z - sky.g - 5) < 0.3, track.join(' '));
  const fall = (m: Made): { lost: number; ev: SimEvent[] } => {
    put(m.me, CX + 0.5, CY - 12.5, m.g + 25);
    m.me.hp = m.me.maxHp;
    const ev = watch(m.sim, 80);
    return { lost: m.me.maxHp - m.me.hp, ev };
  };
  const [hurt, light] = [fall(plain), fall(sky)];
  check('a fall from twenty-five metres does no harm there', hurt.lost > 10 && light.lost < 0.5 && acts(light.ev, 'act') > 0, `${hurt.lost.toFixed(0)} elsewhere, ${light.lost.toFixed(0)} here`);
  const pace = (m: Made, load: number): number => {
    put(m.me, CX - 20.5, CY - 10.5, m.g);
    const bag = m.me.actor?.inventory ?? [];
    bag.length = 0;
    if (load) addItem(bag, 'log', load);
    if (m.me.actor) m.me.actor.sheet.stamina = m.me.actor.sheet.maxStamina;
    watch(m.sim, 60, () => ({ yaw: 0, forward: 1 }));
    return m.me.pos.x - (CX - 20.5);
  };
  const [bare, laden, easy] = [pace(plain, 0), pace(plain, 30), pace(sky, 30)];
  check('a back full of logs slows nobody there', laden < bare * 0.92 && easy >= bare && easy < bare * 1.1, `${bare.toFixed(1)} m bare, ${laden.toFixed(1)} laden, ${easy.toFixed(1)} laden here`);
}

// The lamp: its beam on the map, looked at and picked, takes the whole party home with what they carry, and another takes them back.
{
  const m = field();
  const { sim, me, g } = m;
  sim.enqueue({ type: 'join', playerId: 'friend', name: 'Friend' });
  sim.step();
  const pal = sim.state.entities.get(sim.state.players['friend'] ?? -1);
  if (!pal) throw new Error('no friend');
  // A lamp on a tower six high, with a walled room below; the party 1.9 km off, out of its low reach at first.
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) wall(sim, CX + i, CY + j, g + 5);
  const lamp = spawner(sim).spawn('lampHeart', CX + 0.5, CY + 0.5);
  put(lamp, CX + 0.5, CY + 0.5, g + 6);
  put(me, CX + 30, CY);
  sim.state.hearts = undefined;
  watch(sim, 40);
  const hs = sim.state.hearts as Heart[] | undefined;
  const n = hs?.findIndex((o) => o.id === lamp.id) ?? -1;
  const h = hs?.[n];
  if (!h) throw new Error('no lamp');
  const go = (code: number): SimEvent[] => watch(sim, 6, (i) => (i === 1 ? { mapGo: n * 2 + code } : {}));
  const away = { x: CX + 1900.5, y: CY + 300.5 };
  const camp = (): void => {
    const z = sim.tiles.ground(away.x, away.y);
    put(me, away.x, away.y, z);
    put(pal, away.x + 2, away.y, sim.tiles.ground(away.x + 2, away.y));
  };
  camp();
  watch(sim, 5);
  camp();
  watch(sim, 5);
  const from = { ...me.pos, z: me.z };
  if (me.actor) (me.actor.inventory.length = 0), addItem(me.actor.inventory, 'log', 7);
  put(pal, away.x + 60, away.y);
  const lone = go(0);
  check('it waits for the whole party', Math.hypot(me.pos.x - away.x, me.pos.y - away.y) < 5 && said(lone).some((t) => t.includes('Friend')), said(lone).join(' | '));
  put(pal, away.x + 2, away.y, sim.tiles.ground(away.x + 2, away.y));
  // The map, opened out there: the home beam stands on its rim toward the lamp, and looking at it picks it.
  const map = new MiniMap();
  map.open = true;
  const seen = (): ReturnType<MiniMap['step']> => {
    let f: ReturnType<MiniMap['step']> = null;
    for (let i = 0; i < 120; i++) (map.open = true), (f = map.step(1 / 30, sim.state, me, me.pos.x, me.pos.y, me.z, me.z));
    return f;
  };
  const f = seen();
  const beam = f?.marks.find((k) => k.go === n * 2);
  const d = CONTENT.miniMap;
  const eye = { x: me.pos.x - 1.5, y: me.pos.y, z: me.z + 1.6 };
  const look = (x: number, y: number, z: number): [number, number, number] => {
    const n = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
    return [(x - eye.x) / n, (y - eye.y) / n, (z - eye.z) / n];
  };
  const k = d.radius / d.reach;
  if (f && beam) map.aim(f, eye, look(f.at.x + (beam.x - f.x) * k, f.at.y + (beam.y - f.y) * k, f.base + 0.3));
  const picked = map.aimed;
  if (f) map.aim(f, eye, [0, 0, 1]);
  check('home past the map’s rim stands on the rim toward it, and only a look at it picks it', picked === n * 2 && map.aimed === null && !!beam && Math.abs(Math.hypot(beam.x - me.pos.x, beam.y - me.pos.y) - d.reach * 0.96) < 2 && beam.x < me.pos.x, `${beam?.name}`);
  const pressed = cleanInput({ ...emptyInput(1, 0), mapGo: 0 } as unknown as InputSnapshot);
  check('a guest’s pick reaches the host', pressed?.mapGo === 0 && cleanInput({ ...emptyInput(1, 0), mapGo: -4 } as unknown as InputSnapshot)?.mapGo === null);
  const home = go(0);
  check('picked, it brings both home onto the lamp’s own floor with all they carry', [me, pal].every((e) => Math.hypot(e.pos.x - h.x, e.pos.y - h.y) < 5 && Math.abs(e.z - (g + 6)) < 0.4) && countItem(me.actor?.inventory ?? [], 'log') === 7 && acts(home, 'act') >= 2, `${me.pos.x - h.x}, ${me.pos.y - h.y}, ${(me.z - g).toFixed(1)} up; friend ${(pal.z - g).toFixed(1)} up; ${said(home).join(' | ')}`);
  watch(sim, 60);
  const marks = seen()?.marks.filter((q) => q.go !== undefined && q.go >> 1 === n).map((q) => (q.go ?? 0) & 1);
  check('at home the beam on the map is the one back', JSON.stringify(marks) === '[1]' && !!h.back, JSON.stringify(marks));
  const saved = Simulation.fromSave(serialize(sim.state));
  check('a save keeps the way back', JSON.stringify(saved?.state.hearts?.[n]?.back) === JSON.stringify(h.back));
  go(1);
  watch(sim, 30);
  check('and it puts them down where they left', Math.hypot(me.pos.x - from.x, me.pos.y - from.y) < 1 && Math.abs(me.z - from.z) < 1 && Math.hypot(pal.pos.x - from.x, pal.pos.y - from.y) < 3 && !h.back, `${Math.hypot(me.pos.x - from.x, me.pos.y - from.y).toFixed(1)} m off`);
  // Out of reach the beam is dim and dead.
  put(me, CX + 6000, CY, 40);
  put(pal, CX + 6002, CY, 40);
  watch(sim, 3);
  const at = { ...me.pos };
  const far = go(0);
  const g2 = seen();
  const dim = g2?.marks.find((q) => q.go === n * 2);
  check('out of reach its beam is dim, and answers that it does not reach', (dim?.bright ?? 1) < 0.5 && Math.hypot(me.pos.x - at.x, me.pos.y - at.y) < 30 && said(far).some((t) => t.includes('reach')) && heartsAt(sim.state, CONTENT, me.pos.x, me.pos.y).length === 0, `${dim?.bright}; ${said(far).join(' | ')}`);
}

// What it costs: five hearts about and four thousand things cut, asked of every tick.
{
  const m = field();
  for (const h of HEARTS) m.heart(h.id, 30);
  for (let i = 0; i < 40; i++) for (let j = 0; j < 100; j++) m.sim.tiles.setKind(CX - 40 + i, CY - 50 + j, tileCode('stump') as 0);
  watch(m.sim, 100);
  const time = (n: number): number => {
    const t = performance.now();
    watch(m.sim, n);
    return (performance.now() - t) / n;
  };
  const hearts = m.sim.state.hearts;
  let [withThem, without] = [Infinity, Infinity];
  // A busy machine is measured longer: a real cost stays, however long.
  for (let i = 0; i < 96 && (i < 24 || withThem >= without + 0.35); i++) {
    m.sim.state.hearts = [];
    without = Math.min(without, time(30));
    m.sim.state.hearts = hearts;
    withThem = Math.min(withThem, time(30));
  }
  check('they cost next to nothing a tick', withThem < without + 0.35, `${withThem.toFixed(2)} ms with, ${without.toFixed(2)} without`);
}

process.exit(failures() ? 1 : 0);
