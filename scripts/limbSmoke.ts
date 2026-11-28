// Headless checks: limbs take their own share of blows; overkill past a limb's end cuts it off (more overkill, more often),
// a lost head kills, a lost arm drops the weapon, a lost leg limps, four-legged beasts lose legs too, the picture leaves the
// limb out; on the ground and on a 3D floor. Prints PASS/FAIL per check.
import { CONTENT } from '../src/content';
import type { Entity } from '../src/types';
import { shapeByte } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { limbAlone, withoutLost } from '../src/render/entities/limbArt';
import { outfitted } from '../src/render/entities/gearArt';
import { check, failures, spawner, world } from './smokeKit';

const regions = CONTENT.gear.regions;
/** A blow from beside `e` of `amount`, whose strongest possible version would have been `full` times as strong. */
function blow(sim: ReturnType<typeof world>['sim'], e: Entity, amount: number, full: number): void {
  sim.state.queues.effects.push({ target: { kind: 'entity', id: e.id }, effects: [{ type: 'damage', amount, kind: 'cut' }], source: null, from: { x: e.pos.x - 1, y: e.pos.y }, full });
}
/** Every limb of `e` at its very end: the next blow on any is all overkill. */
function worn(e: Entity): void {
  e.limbHarm = {};
  for (const [r, d] of Object.entries(regions)) if (d.limb) e.limbHarm[r] = d.limb.share * e.maxHp;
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
  check(`light blows hurt limbs but cut nothing off (${where})`, Object.values(a.limbHarm ?? {}).some((v) => v > 0) && !a.severed);

  // The same blow on limbs at their end: as strong as it could be (full charge) cuts far more often than a weak tap.
  const strong: Entity[] = [];
  const weak: Entity[] = [];
  for (let i = 0; i < 50; i++) {
    const s = make('raider', 14 + (i % 10), -10 + Math.floor(i / 10) * 2);
    const w = make('raider', 30 + (i % 10), -10 + Math.floor(i / 10) * 2);
    worn(s);
    worn(w);
    blow(sim, s, 30, 1);
    blow(sim, w, 30, 12);
    strong.push(s);
    weak.push(w);
  }
  sim.step();
  const cut = (l: Entity[]): number => l.filter((e) => e.severed).length;
  check(`overkill near the blow's most cuts limbs off often, a small one rarely (${where})`, cut(strong) > 15 && cut(strong) > cut(weak) * 3, `${cut(strong)} vs ${cut(weak)} of 50`);
  const all = [...strong, ...weak];
  const headless = all.filter((e) => e.severed?.['head']);
  check(`a cut-off head kills (${where})`, headless.length > 0 && headless.every((e) => e.dead));
  const armless = all.filter((e) => e.severed?.['arms']);
  check(`losing an arm drops the weapon (${where})`, armless.length > 0 && armless.every((e) => !e.actor?.weapon));
  sim.step();
  const legless = all.filter((e) => e.severed?.['legs'] && !e.dead);
  check(`losing a leg bleeds and limps (${where})`, legless.length > 0 && legless.every((e) => (e.status['lame'] ?? 0) > 0 && (e.status['bleeding'] ?? 0) > 0));

  // A wolf has four legs to lose; a burn never cuts.
  const wolf = make('wolf', 50, 0);
  for (let i = 0; i < 400 && (wolf.severed?.['legs'] ?? 0) < 4 && !wolf.dead; i++) {
    worn(wolf);
    blow(sim, wolf, 40, 1);
    sim.step();
  }
  check(`a wolf can lose all four legs (${where})`, wolf.dead || (wolf.severed?.['legs'] ?? 0) === 4, `${wolf.severed?.['legs'] ?? 0} legs`);
  const burnt = make('raider', 52, 4);
  worn(burnt);
  sim.state.queues.effects.push({ target: { kind: 'entity', id: burnt.id }, effects: [{ type: 'damage', amount: 40, kind: 'fire' }], source: null, from: { x: 0, y: 0 } });
  sim.step();
  check(`fire never cuts a limb off (${where})`, !burnt.severed);

  // Core health: a blow on a limb costs the body far less than one on the torso; losing a limb costs it more.
  const fresh = (x: number): Entity => { const e = make('raider', x, 8); e.hp = e.maxHp = 1000; e.worn = {}; return e; };
  const onLimb = fresh(54);
  const onBody = fresh(56);
  sim.state.queues.effects.push({ target: { kind: 'entity', id: onLimb.id }, effects: [{ type: 'damage', amount: 40, kind: 'cut' }], source: null, from: { x: onLimb.pos.x - 1, y: onLimb.pos.y }, swing: 'left' });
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

// Wounds show: a hurt limb's picture is smeared, an unhurt one is not.
{
  const { sim } = world();
  const e = spawner(sim).spawn('raider', 0, 0, { worn: {} });
  const art = CONTENT.art['raider'];
  const clean = art ? outfitted('raider', art, e) : null;
  e.limbHarm = { arms: (regions['arms']?.limb?.share ?? 0) * e.maxHp };
  const hurt = art ? outfitted('raider', art, e) : null;
  check('a hurt limb is drawn bloodied', !!hurt && hurt.def.parts.some((p) => p.stain && p.stain.share > 0) && !(clean?.def.parts.some((p) => p.stain)));
}

// Pictures leave a lost limb out, and can paint it alone.
for (const id of ['raider', 'wolf']) {
  const art = CONTENT.art[id];
  if (!art) continue;
  const region = id === 'raider' ? 'arms' : 'legs';
  const kept = withoutLost(art, { [region]: 1 });
  const alone = limbAlone(art, region, 0);
  const changed = kept.length < art.parts.length || kept.some((p, i) => p !== art.parts[i]);
  check(`${id}: the picture loses a cut-off limb, which can be drawn alone`, changed && !!alone && alone.parts.length > 0);
}

if (failures()) throw new Error(`${failures()} limb check(s) failed`);
console.log('all limb checks passed');
