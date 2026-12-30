// Headless checks: limbs take their own share of blows; overkill past a limb's end cuts it off (more overkill, more often),
// a lost head kills, a lost arm drops the weapon, a lost leg limps, a regrowth draught grows one back, four-legged beasts lose legs too, the picture leaves the
// limb out; on the ground and on a 3D floor. Prints PASS/FAIL per check.
import { CONTENT, lostLimbs, offHanded, thingDef } from '../src/content';
import type { Entity } from '../src/types';
import { shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { limbAlone, limbed } from '../src/render/entities/limbArt';
import { outfitted } from '../src/render/entities/gearArt';
import { isMirrored } from '../src/render/entities/spriteMirror';
import { ArtSprites } from '../src/render/entities/artSprites';
import { ViewModel } from '../src/render/entities/viewModel';
import { warpHit } from '../src/render/entities/spriteWarp';
import type { Projection } from '../src/render/raycaster/camera';
import type { Surface } from '../src/render/vfx/glow';
import { LightMap, computeEnv } from '../src/render/lighting';
import { check, failures, run, spawner, world } from './smokeKit';

const regions = CONTENT.gear.regions;
/** A blow from beside `e` of `amount`, whose strongest possible version would have been `full` times as strong. */
function blow(sim: ReturnType<typeof world>['sim'], e: Entity, amount: number, full: number): void {
  sim.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount, kind: 'cut' }], source: null, from: { x: e.pos.x - 1, y: e.pos.y }, full });
}
/** Every limb of `e` at its very end: the next blow on any is all overkill. */
function worn(e: Entity): void {
  e.limbHarm = {};
  for (const [r, d] of Object.entries(regions)) if (d.limb) e.limbHarm[r] = Array.from({ length: thingDef(CONTENT, e.def).limbs?.[r] ?? d.limb.count }, () => (d.limb?.share ?? 0) * e.maxHp);
}

for (const raised of [false, true]) {
  const where = raised ? 'on a 3D floor' : 'on the ground';
  const { sim, me } = world();
  let z = me.z;
  if (raised) {
    const z0 = Math.floor(me.z) + 2;
    for (let j = -20; j <= 20; j++) for (let i = -20; i <= 60; i++) sim.state.volume.set(Math.floor(me.pos.x) + i, Math.floor(me.pos.y) + j, z0, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
    z = z0 + 1;
  }
  const make = (thing: string, x: number, y: number): Entity => {
    const e = spawner(sim).spawn(thing, me.pos.x + x, me.pos.y + y, { z, prevZ: z, worn: {} });
    e.hp = 1e6;
    if (e.actor) e.actor.weapon = thing === 'raider' ? 'gear:sword:iron:common' : null;
    return e;
  };

  // Small blows wear a limb down without taking it off.
  const a = make('raider', 10, 0);
  for (let i = 0; i < 6; i++) blow(sim, a, 2, 1);
  sim.step();
  check(`light blows hurt limbs but cut nothing off (${where})`, Object.values(a.limbHarm ?? {}).some((l) => l.some((v) => v > 0)) && !a.severed);

  // The same blow on limbs at their end: as strong as it could be (full charge) cuts far more often than a weak tap.
  const strong: Entity[] = [];
  const weak: Entity[] = [];
  for (let i = 0; i < 50; i++) {
    const s = make('raider', 14 + (i % 10), -10 + Math.floor(i / 10) * 2);
    const w = make('raider', 30 + (i % 10), -10 + Math.floor(i / 10) * 2);
    // Near the end but not at it: only then may a head go.
    for (const e of [s, w]) { e.maxHp = 1000; e.hp = 300; worn(e); e.status.dazed = 100; }
    blow(sim, s, 30, 1);
    blow(sim, w, 30, 12);
    strong.push(s);
    weak.push(w);
  }
  sim.step();
  const cut = (l: Entity[]): number => l.filter((e) => e.severed).length;
  check(`overkill near the blow's most cuts limbs off often, a small one rarely (${where})`, cut(strong) > 15 && cut(strong) > cut(weak) * 2, `${cut(strong)} vs ${cut(weak)} of 50`);
  const all = [...strong, ...weak];
  const headless = all.filter((e) => e.severed?.['head']);
  check(`a cut-off head kills (${where})`, headless.length > 0 && headless.every((e) => e.dead));
  const armless = all.filter((e) => e.severed?.['arms']);
  const hale: Entity[] = [];
  for (let i = 0; i < 50; i++) { const e = make('raider', 14 + (i % 10), 14 + Math.floor(i / 10) * 2); e.hp = e.maxHp = 1000; worn(e); blow(sim, e, 30, 1); hale.push(e); }
  sim.step();
  // Near its end but not reeling yet: the first blow on the head only dazes, however hard; the next may take it.
  const warned: Entity[] = [];
  for (let i = 0; i < 30; i++) { const e = make('raider', 14 + (i % 10), 26 + Math.floor(i / 10) * 2); e.maxHp = 1000; e.hp = 300; worn(e); sim.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount: 30, kind: 'cut' }], source: null, from: { x: e.pos.x - 1, y: e.pos.y }, full: 1, aim: 'head' }); warned.push(e); }
  sim.step();
  check(`nobody loses their head before they have been dazed by a blow (${where})`, warned.every((e) => !e.severed && (e.status.dazed ?? 0) > 0));
  check(`a hale body keeps its head (${where})`, hale.every((e) => !e.severed?.['head']) && hale.some((e) => e.severed));
  const [right, left] = [1, 0].map((k) => armless.filter((e) => !e.dead && e.severed?.['arms']?.join() === `${k}`)) as [Entity[], Entity[]];
  check(`the weapon arm gone, its sword falls; the other gone, it is kept (${where})`, right.length > 0 && left.length > 0 && right.every((e) => !e.actor?.weapon) && left.every((e) => e.actor?.weapon), `${right.length} right, ${left.length} left`);
  sim.step();
  const legless = all.filter((e) => e.severed?.['legs'] && !e.dead);
  check(`losing a leg bleeds and limps (${where})`, legless.length > 0 && legless.every((e) => (e.status['lame'] ?? 0) > 0 && (e.status['bleeding'] ?? 0) > 0));
  const healed = legless[0];
  const before = lostLimbs(healed ?? a, 'legs').length;
  if (healed?.actor) {
    healed.hp = healed.maxHp = 1e6;
    healed.actor.inventory.push({ id: 'regrowthDraught', count: 2 });
    healed.actor.wantUse = 'regrowthDraught';
  }
  sim.step();
  // Drinking takes a moment (rules.items.channel): one sip asked for, then let it finish.
  if (healed?.actor) healed.actor.wantUse = null;
  for (let i = 0; i < 24; i++) sim.step();
  check(`a regrowth draught grows back one lost leg and the limp goes (${where})`, !!healed && lostLimbs(healed, 'legs').length === before - 1 && !healed.status['lame'] && healed.actor?.inventory.some((s) => s.id === 'regrowthDraught' && s.count === 1) === true, `${before} -> ${healed?.severed?.['legs'] ?? 0}`);

  // A wolf has four legs to lose; a burn never cuts.
  const wolf = make('wolf', 50, 0);
  for (let i = 0; i < 400 && lostLimbs(wolf, 'legs').length < 4 && !wolf.dead; i++) {
    worn(wolf);
    blow(sim, wolf, 40, 1);
    sim.step();
  }
  check(`a wolf can lose all four legs (${where})`, wolf.dead || lostLimbs(wolf, 'legs').length === 4, `${lostLimbs(wolf, 'legs').length} legs`);
  const burnt = make('raider', 52, 4);
  worn(burnt);
  sim.state.queues.effects.push({ target: { kind: 'entity', id: burnt.id }, effects: [{ type: 'damage', amount: 40, kind: 'fire' }], source: null, from: { x: 0, y: 0 } });
  sim.step();
  check(`fire never cuts a limb off (${where})`, !burnt.severed);

  // Core health: a blow on a limb costs the body far less than one on the torso; losing a limb costs it more.
  const fresh = (x: number): Entity => { const e = make('raider', x, 8); e.hp = e.maxHp = 1000; e.worn = {}; return e; };
  const onLimb = fresh(54);
  const onBody = fresh(56);
  sim.state.queues.effects.push({ target: { kind: 'entity', id: onLimb.id }, effects: [{ type: 'damage', amount: 40, kind: 'cut' }], source: null, aim: 'arms', from: { x: onLimb.pos.x - 1, y: onLimb.pos.y }, swing: 'left' });
  sim.state.queues.effects.push({ target: { kind: 'entity', id: onBody.id }, effects: [{ type: 'damage', amount: 40, kind: 'blunt' }], source: null, from: null });
  sim.step();
  const limbHit = Object.keys(onLimb.limbHarm ?? {}).length > 0;
  check(`a limb blow spares the body's own health (${where})`, !limbHit || 1000 - onLimb.hp < (1000 - onBody.hp) * 0.5, `${1000 - onLimb.hp} vs ${1000 - onBody.hp}`);

  // A fight to the death with ordinary blows (any charge) usually takes a limb before the end.
  let maimed = 0;
  const fights = 40;
  let seed = 7;
  const roll = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < fights; i++) {
    const e = make('raider', 60 + (i % 10) * 2, -10 + Math.floor(i / 10) * 2);
    e.hp = e.maxHp;
    for (let k = 0; k < 200 && !e.dead && !e.severed; k++) {
      blow(sim, e, Math.round(e.maxHp * (0.12 + roll() * 0.2)), 1 + roll() * 1.5);
      sim.step();
    }
    if (e.severed) maimed++;
  }
  check(`most fights take a limb before the kill (${where})`, maimed > fights * 0.45, `${maimed} of ${fights}`);
}

// Battered limbs are felt: legs limp, arms shake and are slow, both ease with rest and a bandage; a draught mends slowly and a second one swims in the head.
{
  const { sim, me } = world();
  worn(me);
  const spot = (): number => { const x = me.pos.x; me.player!.input.forward = 1; for (let i = 0; i < 40; i++) sim.step(); me.player!.input.forward = 0; return Math.abs(me.pos.x - x); };
  for (let i = 0; i < 25; i++) sim.step();
  check('battered limbs limp and shake', (me.status.limping ?? 0) > 0 && (me.status.shaky ?? 0) > 0, Object.keys(me.status).join());
  const hurt = spot();
  sim.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'knit', share: 0.5 }], source: null, from: null });
  for (let i = 0; i < 60; i++) sim.step();
  check('a bandage eases them', !me.status.limping && !me.status.shaky && !!me.limbHarm);
  const well = spot();
  check('a limping traveller is slower', hurt < well * 0.9, `${hurt.toFixed(1)} m, ${well.toFixed(1)} m`);
  me.hp = 20;
  me.actor!.inventory.push({ id: 'healingDraught', count: 2 });
  const drink = (): void => { run(sim, 1, { useItem: 'healingDraught' }); run(sim, 1); for (let i = 0; i < 30; i++) sim.step(); };
  drink();
  const soon = me.hp;
  check('a draught does not undo a wound at once', soon < 45 && (me.status.mending ?? 0) > 0, `${soon}`);
  drink();
  const seen = new Set<number>();
  for (let i = 0; i < 60; i++) { sim.step(); seen.add(Math.round((me.angle - me.player!.input.yaw) * 100)); }
  check('a second on top of it makes the head swim, and the aim with it', (me.status.giddy ?? 0) > 0 && seen.size > 4, `${seen.size}`);
}

// Wounds show: a hurt limb's picture is smeared, an unhurt one is not.
{
  const { sim } = world();
  const e = spawner(sim).spawn('raider', 0, 0, { worn: {} });
  const art = CONTENT.art['raider'];
  const clean = art ? outfitted('raider', art, e) : null;
  e.limbHarm = { arms: [0, (regions['arms']?.limb?.share ?? 0) * e.maxHp] };
  const hurt = art ? outfitted('raider', art, e) : null;
  check('a hurt limb is drawn bloodied', !!hurt && hurt.def.parts.some((p) => p.stain && p.stain.share > 0) && !(clean?.def.parts.some((p) => p.stain)));
}

// A traveller alone, down with a lost arm, wakes still without it: only a healer's work grows it back.
{
  const { sim, me } = world();
  me.severed = { arms: [1] };
  me.limbHarm = { legs: [5, 0] };
  me.hp = 1;
  sim.state.queues.effects.push({ target: { kind: 'entity', id: me.id }, effects: [{ type: 'damage', amount: 50, kind: 'blunt' }], source: null, from: null });
  sim.step();
  const wasDown = (me.player?.downed ?? 0) > 0;
  for (let i = 0; i < 20 * 31 && (me.player?.downed ?? 0) > 0; i++) sim.step();
  check('a traveller who wakes at the road alone is still short an arm', wasDown && (me.player?.downed ?? 1) === 0 && me.severed?.['arms']?.join() === '1');
}

// Pictures leave a lost limb out, and can paint it alone.
for (const id of ['raider', 'wolf']) {
  const art = CONTENT.art[id];
  if (!art) continue;
  const region = id === 'raider' ? 'arms' : 'legs';
  const kept = limbed(art, { [region]: [0] });
  const alone = limbAlone(art, region, 0);
  const changed = kept.length < art.parts.length || kept.some((p, i) => p !== art.parts[i]);
  check(`${id}: the picture loses a cut-off limb, which can be drawn alone`, changed && !!alone && alone.parts.length > 0);
}

// Each side is its own: the picture and the body figure mark the limb that was struck, and no other.
{
  const { sim, me } = world();
  const step = (n: number, input = {}): void => run(sim, n, input);
  const cutOff = (e: Entity, region: string, limb: number): void => {
    for (let i = 0; i < 80 && !lostLimbs(e, region).includes(limb); i++) {
      worn(e);
      e.hp = e.maxHp;
      e.invuln = 0;
      sim.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount: 30, kind: 'cut' }], source: null, from: { x: e.pos.x - 1, y: e.pos.y }, aim: region, limb, full: 1 });
      sim.step();
    }
    delete e.limbHarm;
  };
  const art = CONTENT.art['raider'];
  const e = spawner(sim).spawn('raider', me.pos.x + 60, me.pos.y, { worn: {} });
  for (const [region, limb] of [['legs', 0], ['legs', 1], ['arms', 0], ['arms', 1]] as const) {
    e.limbHarm = {};
    sim.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount: 12, kind: 'cut' }], source: null, from: { x: e.pos.x - 1, y: e.pos.y }, aim: region, limb, full: 9 });
    e.hp = e.maxHp;
    sim.step();
    delete e.actor?.stains;
    const l = (e.limbHarm as Entity['limbHarm'])?.[region] ?? [];
    const stains = new Set((art ? outfitted('raider', art, e) : null)?.def.parts.filter((p) => p.stain && p.wear === region).map((p) => Math.sign((p.at?.[2] ?? 0) * (p.mirror === 'only' ? -1 : 1))));
    check(`a blow to ${region} ${limb} hurts and bloodies that one alone`, (l[limb] ?? 0) > 0 && !l[1 - limb] && [...stains].join() === (limb ? '-1' : '1'), `${l.join('/')} stained ${[...stains].join()}`);
  }

  const a = me.actor!;
  const sword = 'gear:sword:iron:common';
  const bow = 'gear:bow:yew:common';
  a.weapon = bow;
  cutOff(me, 'arms', 0);
  check('without the off arm a bow falls', a.weapon === null && !offHanded(CONTENT, me) && !me.status.wrongHand);
  a.inventory.push({ id: bow, count: 1 }, { id: sword, count: 1 });
  step(1, { wear: { do: 'wear', item: bow, slot: 'hand' } });
  const drew: string | null = a.weapon;
  step(1, { wear: { do: 'wear', item: sword, slot: 'hand' } });
  check('and cannot be drawn, a sword can', drew === null && (a.weapon as string | null) === sword, `${drew} ${a.weapon}`);
  const crate = spawner(sim).spawn('crate', me.pos.x + 1, me.pos.y, { z: me.z });
  a.wantLift = crate.id;
  step(2);
  check('nor a crate lifted', a.holding == null);
  me.limbHarm = { arms: [999, 0] };
  delete me.severed;
  delete me.status.shaky;
  step(25);
  const minds = (me.status.shaky ?? 0) > 0;
  me.limbHarm = { arms: [0, 999] };
  step(25);
  check('a hurt arm troubles only the hand that uses it', !minds && (me.status.shaky ?? 0) > 0);
  a.weapon = sword;
  cutOff(me, 'arms', 1);
  step(25);
  check('the weapon arm gone, the sword is on the ground and the other hand clumsy', (a.weapon as string | null) === null && offHanded(CONTENT, me) && (me.status.wrongHand ?? 0) > 0);
  a.weapon = sword;
  step(1, { attack: true });
  step(1);
  check('it still strikes', !!a.swing || !!a.charge);
  step(40);
  cutOff(me, 'arms', 0);
  a.weapon = sword;
  step(25);
  step(1, { attack: true });
  check('with neither, nothing is held or struck with', (a.weapon as string | null) === null && !a.swing && !a.charge);
}

// The arm left over does the work in the pictures: mirrored, so the thing held is in it.
{
  const { sim } = world();
  const e = spawner(sim).spawn('raider', 0, 0, { worn: {} });
  const art = CONTENT.art['raider'];
  if (e.actor && art) {
    e.actor.weapon = 'gear:sword:iron:common';
    const card = (): boolean => !!outfitted('raider', art, e)?.def.parts.some((p) => p.card);
    e.severed = { arms: [0] };
    const right = card() && !isMirrored(e);
    e.severed = { arms: [1] };
    check('a sword is drawn in whichever hand is left', right && card() && isMirrored(e));
    e.severed = { arms: [0, 1] };
    check('and in none with both gone', !card());
  }
}

// Others see it on the side it is, and so do you: the right arm on the right from behind, the sword in the hand that is left.
{
  const { sim, me } = world();
  const art = CONTENT.art['raider'];
  const e = spawner(sim).spawn('raider', me.pos.x + 5, me.pos.y, { worn: {} });
  e.angle = 0;
  if (e.actor) e.actor.weapon = 'gear:sword:iron:common';
  const from = { cam: { x: e.pos.x - 5, y: e.pos.y, z: e.z + 1.5 }, FX: 1, FY: 0, RX: 0, RY: 1 } as unknown as Projection;
  /** How far right of its middle (pixels) region `wear` is drawn, seen from behind. */
  const lies = (wear: string): number => {
    if (!art) return NaN;
    const s = new ArtSprites().pick(e, 'raider', art, from, 1).sprite;
    const id = (s.wearIds?.indexOf(wear) ?? -1) + 1;
    let [n, x] = [0, 0];
    s.wear?.forEach((c, i) => id && c === id && ((n += 1), (x += (i % s.w) - s.w / 2)));
    return x / n;
  };
  e.severed = { arms: [0] };
  const right = [lies('arms'), lies('hand')];
  e.severed = { arms: [1] };
  const left = [lies('arms'), lies('hand')];
  check('from behind, the arm left and the sword in it are on the side they are on', right.every((x) => x > 2) && left.every((x) => x < -2), `${right.map((x) => x.toFixed(1))} / ${left.map((x) => x.toFixed(1))}`);

  const [W, H] = [240, 150];
  const env = computeEnv(sim.state, 0, me.pos.x, me.pos.y);
  const a = me.actor!;
  const view = (lost: number[], gpu: boolean, mod?: () => void): { x: number; n: number; vp: Surface } => {
    me.severed = lost.length ? { arms: lost } : undefined;
    a.weapon = 'gear:sword:iron:common';
    a.swing = a.charge = null;
    delete a.sheet.channel;
    mod?.();
    const vm = new ViewModel();
    const vp: Surface = { width: W, height: H, pixels: new Uint32Array(W * H), clear: true };
    for (let i = 0; i < 40; i++) {
      vp.pixels.fill(0);
      if (gpu) vp.warped = [];
      vm.draw(vp, me, env, new LightMap(), { yaw: 0.3, pitch: 0, bob: 0, bobAmp: 0, eye: { x: 0, y: 0, z: 0 }, alpha: 0, dt: 1 / 60, time: 1 + i / 60, wind: { x: 0, y: 0 } });
    }
    let [n, x] = [0, 0];
    vp.pixels.forEach((c, i) => c >>> 24 > 200 && ((n += 1), (x += (i % W) - W / 2)));
    return { x: x / n, n, vp };
  };
  const [whole, noOff, noMain, none] = [view([], false), view([0], false), view([1], false), view([0, 1], false)];
  check('in your own view the sword goes over to the other hand with the arm', whole.x > 10 && noOff.x > 10 && noMain.x < -10 && Math.abs(noMain.x + whole.x) < 3 && none.n === 0, `${whole.x.toFixed(1)} ${noOff.x.toFixed(1)} ${noMain.x.toFixed(1)} ${none.n}`);
  const queued = view([1], true).vp;
  const sword = (queued.warped ?? [])[0];
  let miss = 0;
  if (sword) {
    const [x0, y0, x1, y1] = sword.box;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (warpHit(sword.s, sword.w, x, y) && (noMain.vp.pixels[y * W + x] ?? 0) >>> 24 < 200) miss++;
  }
  check('and the graphics card is told the same', !!sword && (sword.box[0] + sword.box[2]) / 2 < W / 2 && miss < 25, `${miss} pixels off`);
  const casting = [[0], [1]].map((l) => view(l, false, () => { a.sheet.channel = { spell: 'fire', t: 5 }; }));
  check('one hand puts the sword down to shape a spell, on its own side', (casting[0]?.x ?? 0) > 5 && (casting[1]?.x ?? 0) < -5, casting.map((c) => `${c.x.toFixed(1)} (${c.n})`).join(' '));
}

if (failures()) throw new Error(`${failures()} limb check(s) failed`);
console.log('all limb checks passed');
