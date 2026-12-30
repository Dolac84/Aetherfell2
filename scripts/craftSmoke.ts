// CRAFTS: the airship is cells of the 3D layer flown as one frame: decks hold you up and carry you, stations, fuel, wind, thin air, plank, hold, horn
import { check, failures, world } from './matterKit';
import { aboard } from '../src/sim/hullRoom';
import { CONTENT, thingDef } from '../src/content';
import type { Entity, InputSnapshot, SimEvent } from '../src/types';
import { addItem, countItem, emptyInput, shapeByte, unbound } from '../src/types';
import { shapeId } from '../src/content/shapes';
import { tileCode } from '../src/content/tiles';
import { RideTurn } from '../src/render/rideTurn';

const { sim, me } = world();
let seq = 0;
/** Steps with inputs numbered on from the last (the host drops inputs older than one it has seen). */
function run(_: unknown, ticks: number, input?: (i: number) => Partial<InputSnapshot>): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, 0), ...(input ? input(i) : {}) } });
    seen.push(...sim.step());
  }
  return seen;
}
const s = sim.state;
const bag = (): { id: string; count: number }[] => me.actor?.inventory ?? [];
check('nobody starts with a sky horn: a ship is built to order', countItem(bag(), 'skyHorn') === 0);
check('a carpenter builds an airship to order from planks, cloth, iron and leather', (CONTENT.roles.carpenter?.trade?.make?.recipes ?? []).includes('airship') && CONTENT.recipes.airship?.makes.item === 'skyHorn' && (CONTENT.recipes.airship?.takes.length ?? 0) >= 4);
addItem(bag(), 'skyHorn', 1);
run(sim, 1, () => ({ useItem: 'skyHorn' }));
const ship = [...s.entities.values()].find((e) => e.craft);
const marked = bag().find((x) => unbound(x.id) === 'skyHorn')?.id ?? '';
check('a new horn calls its ship from the builder\'s yard, out of sight, and takes its mark', !!ship?.craft?.goal && !!ship.craft.deed && marked.includes(`#${ship.craft.deed}`) && Math.hypot(ship.pos.x - me.pos.x, ship.pos.y - me.pos.y) > 300, marked);
// Its marked horn calls only that ship; with the ship gone it is silent, and no new one is made.
{
  const keep = s.entities.get(ship?.id ?? -1);
  if (keep) s.entities.delete(keep.id);
  const said = run(sim, 2, (i) => (i === 0 ? { useItem: marked } : {}));
  check('a horn whose ship is gone is silent: no ship is made in its place', ![...s.entities.values()].some((e) => e.craft) && said.some((e) => e.type === 'notice' && /no ship answers/.test(e.text)));
  if (keep) s.entities.set(keep.id, keep);
}
if (!ship?.craft) throw new Error('no ship');
const cd = thingDef(CONTENT, ship.def).craft;
if (!cd?.flight) throw new Error('no craft def');
const { air } = cd.flight;
const fit = (thing: string): Entity => {
  const f = [...s.entities.values()].find((e) => e.def === thing && e.ride?.craft === ship.id);
  if (!f) throw new Error(`no ${thing}`);
  return f;
};
const wheel = fit('shipWheel');
const tank = fit('fuelTank');
const throttle = fit('throttleLever');
check('its stations, hold and plank are fitted aboard', !!fit('altitudeLever') && !!fit('shipHold') && !!fit('launchPlank'));

// Park it over the tester, high up, fuelled, with nothing set.
const park = (z: number): void => {
  if (!ship.craft) return;
  ship.craft.goal = null;
  // Whatever lies aboard (the anchor) moves with it.
  for (const o of s.entities.values()) {
    if (o.aboard !== ship.id) continue;
    o.pos.x += me.pos.x - ship.pos.x;
    o.pos.y += me.pos.y - ship.pos.y;
    o.z += z - ship.z;
  }
  ship.pos.x = me.pos.x;
  ship.pos.y = me.pos.y;
  ship.z = z;
  ship.angle = 0;
  ship.craft.vel = { x: 0, y: 0 };
  ship.craft.vz = 0;
  for (const e of s.entities.values()) if (e.ride?.craft === ship.id && e.control && e !== tank) e.control.v = 0;
  if (tank.control) tank.control.v = 600;
  run(sim, 1);
};
const ground = sim.tiles.ground(me.pos.x, me.pos.y);
park(ground + 40);
const stand = (lx: number, ly: number, dz: number): void => {
  const at = aboard(ship, cd, lx, ly);
  me.pos.x = at.x;
  me.pos.y = at.y;
  me.z = ship.z + dz + 0.05;
  me.vz = 0;
  me.vel = { x: 0, y: 0 };
  delete me.kb;
  // Falls between the checks may have knocked the tester down.
  if (me.player) me.player.downed = 0;
  me.hp = me.maxHp;
};
stand(10, 5, 4.5);
run(sim, 20);
check('the main deck holds you up in the air', Math.abs(me.z - (ship.z + 4.5)) < 0.1, `${(me.z - ship.z).toFixed(2)} m above the keel`);
const vol = s.volume;
const highStep = aboard(ship, cd, 8.1, 3);
check('the stern stair rises the right way', Math.abs(vol.floorOn(ship.id, highStep.x, highStep.y, ship.z + 6) - ship.z - 5.5) < 0.01, `${(vol.floorOn(ship.id, highStep.x, highStep.y, ship.z + 6) - ship.z).toFixed(2)}`);

// Down the hatch stair into the hold and back up: the deck above leaves head room all the way.
const origin = aboard(ship, cd, 0, 0);
stand(16, 7.25, 4.5);
for (let i = 0; i < 60 && me.pos.x - origin.x > 11.2; i++) run(sim, 1, () => ({ forward: 1, yaw: Math.PI }));
run(sim, 10);
const downAt = me.pos.x - origin.x;
check('you can walk down the hatch stair into the hold', Math.abs(me.z - ship.z - 1.5) < 0.1 && downAt < 11.5, `at x ${downAt.toFixed(1)}, ${(me.z - ship.z).toFixed(2)} m above the keel`);
stand(10.5, 7.25, 1.5);
for (let i = 0; i < 80 && me.pos.x - origin.x < 15.8; i++) run(sim, 1, () => ({ forward: 1, yaw: 0 }));
const upAt = me.pos.x - origin.x;
check('and back up it onto the deck', Math.abs(me.z - ship.z - 4.5) < 0.1 && upAt > 15.5, `at x ${upAt.toFixed(1)}, ${(me.z - ship.z).toFixed(2)} m above the keel`);

// Stations: E takes the wheel, keys move it, it eases back while manned and holds once you leave.
const use = (t: Entity): void => {
  s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, entity: t.id });
};
use(wheel);
run(sim, 1);
check('E at the wheel puts you at it', me.player?.station === wheel.id && Math.hypot(me.pos.x - wheel.pos.x, me.pos.y - wheel.pos.y) < 1.2);
run(sim, 10, () => ({ strafe: 1 }));
const turned = wheel.control?.v ?? 0;
run(sim, 30);
check('the wheel turns while you push and eases back when you let go', turned > 0.4 && Math.abs(wheel.control?.v ?? 1) < 0.05, `${turned.toFixed(2)} then ${(wheel.control?.v ?? 0).toFixed(2)}`);
run(sim, 6, () => ({ strafe: 1 }));
const set = wheel.control?.v ?? 0;
use(wheel);
run(sim, 20);
check('stepping away leaves the wheel where it was set', me.player?.station == null && Math.abs((wheel.control?.v ?? 0) - set) < 1e-6 && set > 0.2);
check('a wheel left over turns the ship', Math.abs(ship.craft.spin) > 0.05);
if (wheel.control) wheel.control.v = 0;

// Flight carries whoever stands on deck; fuel burns only under power.
stand(10, 5, 4.5);
run(sim, 4);
const fuel0 = tank.control?.v ?? 0;
if (throttle.control) throttle.control.v = 1;
const x0 = ship.pos.x;
run(sim, 60);
const flew = ship.pos.x - x0;
const deck = vol.floorOn(ship.id, me.pos.x, me.pos.y, me.z + 0.3);
check('the throttle drives it forward and you ride along on deck', flew > 5 && Math.abs(deck - me.z) < 0.1 && Math.abs(me.z - ship.z - 4.5) < 0.15, `${flew.toFixed(1)} m`);
const burnt = fuel0 - (tank.control?.v ?? 0);
check('fuel burns while flying (one second a second)', Math.abs(burnt - 3) < 0.2, `${burnt.toFixed(2)} s`);
if (throttle.control) throttle.control.v = 0;
run(sim, 80);
const fuel1 = tank.control?.v ?? 0;
run(sim, 40);
check('no fuel is used while it hangs still', fuel1 === tank.control?.v);

// Guest foresight: a friend's own copy carries them along too.
if (throttle.control) throttle.control.v = 1;
run(sim, 20);
const before = { x: me.pos.x, sx: ship.pos.x };
sim.predict('local', emptyInput(999, 0), { tick: sim.state.tick + 1, near: new Set(), again: false, door: () => {} });
check("a guest's foresight moves deck and rider together", Math.abs(me.pos.x - before.x - (ship.pos.x - before.sx)) < 0.05 && ship.pos.x > before.sx);
const rel = (): { x: number; y: number } => ({ x: me.pos.x - ship.pos.x, y: me.pos.y - ship.pos.y });
const r0 = rel();
run(sim, 1, () => ({ jump: true }));
run(sim, 24);
const r1 = rel();
check('jumping in place on a flying deck lands you where you were', Math.hypot(r1.x - r0.x, r1.y - r0.y) < 0.3 && Math.abs(me.z - ship.z - 4.5) < 0.1, `${Math.hypot(r1.x - r0.x, r1.y - r0.y).toFixed(2)} m off`);
stand(8.8, 3, 4.5);
for (let i = 0; i < 60 && me.z - ship.z < 6.9; i++) run(sim, 1, () => ({ forward: 1, yaw: Math.PI }));
check('the stern stairs can be climbed while it flies', Math.abs(me.z - ship.z - 7) < 0.1, `${(me.z - ship.z).toFixed(2)} m above the keel`);
if (throttle.control) throttle.control.v = 0;

// Thin air: faster high up; wind drifts it aloft but not moored on the ground.
const speedAt = (z: number): number => {
  park(z);
  if (throttle.control) throttle.control.v = 1;
  run(sim, 200);
  if (throttle.control) throttle.control.v = 0;
  return Math.hypot(ship.craft?.vel.x ?? 0, ship.craft?.vel.y ?? 0);
};
const low = speedAt(ground + 10);
const high = speedAt(air.base + air.span);
check('it flies faster in the thin air up high', high > low * 1.3, `${low.toFixed(1)} vs ${high.toFixed(1)} m/s`);
s.weather.wind = { x: 6, y: 0 };
s.weather.windTarget = { x: 6, y: 0 };
park(ground + 30);
run(sim, 100);
const drift = ship.craft.vel.x;
park(air.base + air.span);
run(sim, 100);
const driftHigh = ship.craft.vel.x;
check('the wind carries it, less in the thin air', drift > 2 && driftHigh < drift * 0.5, `${drift.toFixed(1)} vs ${driftHigh.toFixed(1)} m/s`);
// A tall stone wall of the 3D layer ahead (a building): flown straight at it low down, the ship stops against it, never through it.
s.weather.wind = { x: 0, y: 0 };
s.weather.windTarget = { x: 0, y: 0 };
const wg = Math.floor(sim.tiles.ground(me.pos.x, me.pos.y));
const wx = Math.floor(me.pos.x) + 30;
for (let y = -20; y <= 20; y++) for (let z = wg - 2; z < wg + 40; z++) s.volume.set(wx, Math.floor(me.pos.y) + y, z, shapeByte(shapeId('cube'), 0), tileCode('stoneWall'));
park(sim.tiles.ground(me.pos.x, me.pos.y) + 3);
// Gently: past `crash.speed` it would batter its bow on the stone (wreckSmoke).
if (throttle.control) throttle.control.v = 0.4;
run(sim, 300);
if (throttle.control) throttle.control.v = 0;
const bow = aboard(ship, cd, cd.size[0], cd.pivot[1]).x;
check('flown at a building it stops against it and never passes into it', bow < wx + 0.5 && bow > wx - 6 && ship.z < wg + 20, `bow ${(bow - wx).toFixed(1)} m from the wall`);
for (let y = -20; y <= 20; y++) for (let z = wg - 2; z < wg + 40; z++) s.volume.set(wx, Math.floor(me.pos.y) + y, z, 0, 0);
park(sim.tiles.ground(me.pos.x, me.pos.y) + 1);
if (tank.control) tank.control.v = 0;
run(sim, 120);
const mx = ship.pos.x;
run(sim, 40);
check('without fuel it sinks to the ground and rests there, moored against the wind', Math.abs(ship.pos.x - mx) < 0.05 && ship.craft.vz > -0.01);
s.weather.wind = { x: 0, y: 0 };
s.weather.windTarget = { x: 0, y: 0 };

// The fuel tank drinks an aether crystal from the bag.
park(ground + 40);
if (tank.control) tank.control.v = 0;
use(tank);
run(sim, 1);
check('with no crystal the tank stays empty', (tank.control?.v ?? 1) === 0);
bag().push({ id: 'aetherCrystal', count: 2 });
use(tank);
run(sim, 1);
check('E at the tank feeds it one crystal: fifteen minutes of flight', (tank.control?.v ?? 0) === 900 && countItem(bag(), 'aetherCrystal') === 1);

// The plank flings a jumper out and up.
stand(12, 12.5, 4.5);
run(sim, 3);
run(sim, 1, () => ({ jump: true }));
run(sim, 1);
const out = aboard(ship, cd, 12, 30);
const away = (me.kb?.x ?? 0) * (out.x - me.pos.x) + (me.kb?.y ?? 0) * (out.y - me.pos.y);
check('jumping from the plank launches you out and up', me.vz > 7.5 && away > 0, `vz ${me.vz.toFixed(1)}`);
const p0 = { x: me.pos.x, y: me.pos.y };
run(sim, 20);
const flown = Math.hypot(me.pos.x - p0.x, me.pos.y - p0.y);
check('and you keep flying out in a moderate leap, clear of the ship but not off to the next town', flown > 4 && flown < 12, `${flown.toFixed(1)} m in a second`);

// The hold keeps what you put in it.
stand(10, 5.4, 1.5);
run(sim, 20);
const hold = fit('shipHold');
use(hold);
const opened = run(sim, 1).some((e) => e.type === 'storeOpened');
const bread = countItem(bag(), 'bread');
run(sim, 1, () => ({ stow: { entity: hold.id, item: 'bread', put: true } }));
check('E opens the hold below deck and it keeps what you put in', opened && countItem(hold.stored ?? [], 'bread') === bread && countItem(bag(), 'bread') === 0 && bread > 0);
run(sim, 1, () => ({ stow: { entity: hold.id, item: 'bread', put: false } }));
check('and gives it back', countItem(bag(), 'bread') === bread);

// Every cell burns and freezes on its own: fire on one hull cell, frost on another.
const deckCell = aboard(ship, cd, 12.5, 4.5);
const cell = s.volume.cellOf(deckCell.x, deckCell.y, ship.z + 4.25);
const a = ship.craft.anchor;
check('a point on deck is a cell of the ship', cell.x - a.x === 12 && cell.y - a.y === 4 && cell.z - a.z === 4, JSON.stringify({ x: cell.x - a.x, y: cell.y - a.y, z: cell.z - a.z }));
const place = s.volume.placeOf(cell.x, cell.y, cell.z);
check('and its fire would show where the ship is', Math.hypot(place.x - deckCell.x, place.y - deckCell.y) < 0.8);
s.queues.effects.push({ target: { kind: 'cell', ...cell }, effects: [{ type: 'heat', amount: 400 }], source: null, from: null });
run(sim, 10);
check('a hull cell (split into fine deck planks) catches fire by itself', s.volume.cellGet('fire', cell.x, cell.y, cell.z) > 0 && s.volume.cellGet('fire', cell.x - 3, cell.y, cell.z) === 0);
const wet = { x: cell.x - 3, y: cell.y, z: cell.z };
s.queues.effects.push({ target: { kind: 'cell', ...wet }, effects: [{ type: 'soak', amount: 200 }, { type: 'chill', amount: 400 }], source: null, from: null });
run(sim, 4);
check('another cell freezes', s.volume.cellGet('frost', wet.x, wet.y, wet.z) > 0, `frost ${s.volume.cellGet('frost', wet.x, wet.y, wet.z)}`);


// Fire on the ship spreads along its timbers like anywhere else (it is not "far from everyone" at its quiet store spot).
for (const dx of [1, -1]) s.queues.effects.push({ target: { kind: 'cell', x: cell.x + dx, y: cell.y, z: cell.z }, effects: [{ type: 'coat', liquid: 'oil', amount: 6 }], source: null, from: null });
s.queues.effects.push({ target: { kind: 'cell', ...cell }, effects: [{ type: 'heat', amount: 400 }], source: null, from: null });
let spread = false;
for (let i = 0; i < 600 && !spread; i++) {
  run(sim, 1);
  spread = [1, -1].some((dx) => s.volume.cellGet('fire', cell.x + dx, cell.y, cell.z) > 0);
}
check('fire on a ship spreads to the timbers beside it', spread);

{
  // The game's view follows the deck: each frame the craft's turn is added to the mouse's look, as main.ts does.
  stand(10, 5, 4.5);
  if (wheel.control) wheel.control.v = 0.6;
  run(sim, 10);
  const view = new RideTurn();
  let look = me.angle;
  const from = ship.angle;
  const lookFrom = me.angle;
  for (let i = 0; i < 20; i++) {
    look += view.follow(s, me.id, 0.5);
    run(sim, 1, () => ({ yaw: look }));
  }
  look += view.follow(s, me.id, 1);
  const shipTurn = Math.atan2(Math.sin(ship.angle - from), Math.cos(ship.angle - from));
  const viewTurn = Math.atan2(Math.sin(look - lookFrom), Math.cos(look - lookFrom));
  check('a rider\'s view turns with the ship under them', Math.abs(shipTurn) > 0.05 && Math.abs(viewTurn - shipTurn) < 0.01 && Math.abs(me.angle - look) < Math.abs(shipTurn), `ship ${shipTurn.toFixed(3)} view ${viewTurn.toFixed(3)} rad`);
}

console.log(failures() === 0 ? 'craft checks passed' : `${failures()} craft checks FAILED`);
if (failures() > 0) throw new Error('craft checks failed');
