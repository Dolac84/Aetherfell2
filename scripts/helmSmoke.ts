// THE HELM: at the wheel the whole ship is in hand (A/D steer, W/S throttle that holds, Space/Shift climb and sink), a lever someone else works is theirs, and every ship is dressed
import { check, failures, world } from './matterKit';
import { SHIP_PLANS } from '../src/content/crafts';
import { CONTENT, thingDef } from '../src/content';
import type { Entity, InputSnapshot } from '../src/types';
import { addItem, emptyInput } from '../src/types';

const { sim, me } = world();
const s = sim.state;
let seq = 0;
const run = (ticks: number, input?: (i: number) => Partial<InputSnapshot>): void => {
  for (let i = 0; i < ticks; i++) {
    sim.enqueue({ type: 'input', playerId: 'local', input: { ...emptyInput(++seq, 0), ...(input ? input(i) : {}) } });
    sim.step();
  }
};
addItem(me.actor?.inventory ?? [], 'skyHorn', 1);
run(1, () => ({ useItem: 'skyHorn' }));
const ship = [...s.entities.values()].find((e) => e.craft);
if (!ship?.craft) throw new Error('no ship');
const fit = (thing: string): Entity => {
  const f = [...s.entities.values()].find((e) => e.def === thing && e.ride?.craft === ship.id);
  if (!f) throw new Error(`no ${thing}`);
  return f;
};
const wheel = fit('shipWheel');
const throttle = fit('throttleLever');
const lift = fit('altitudeLever');
const tank = fit('fuelTank');

// Hang it still, high up and fuelled, and put the tester at the wheel.
ship.craft.goal = null;
ship.pos.x = me.pos.x;
ship.pos.y = me.pos.y;
ship.z = sim.tiles.ground(me.pos.x, me.pos.y) + 60;
ship.craft.vel = { x: 0, y: 0 };
if (tank.control) tank.control.v = 900;
run(1);
s.queues.use.push({ player: me.id, tileX: 0, tileY: 0, entity: wheel.id });
run(1);
check('E at the wheel puts you at it', me.player?.station === wheel.id);

const x0 = ship.pos.x;
const y0 = ship.pos.y;
run(40, () => ({ forward: 1 }));
const set = throttle.control?.v ?? 0;
run(60);
const gone = Math.hypot(ship.pos.x - x0, ship.pos.y - y0);
check('W at the wheel opens the throttle, and it holds when you let go', set > 0.8 && Math.abs((throttle.control?.v ?? 0) - set) < 1e-9, `${set.toFixed(2)}, then ${(throttle.control?.v ?? 0).toFixed(2)}`);
check('so the ship flies on, worked from the wheel alone', gone > 10, `${gone.toFixed(1)} m`);
run(40, () => ({ forward: -1 }));
check('S closes it again', (throttle.control?.v ?? 1) < 0.05, `${(throttle.control?.v ?? 0).toFixed(2)}`);

const z0 = ship.z;
run(30, () => ({ jumpHeld: true }));
const up = ship.z - z0;
const pulled = lift.control?.v ?? 0;
run(40);
check('Space at the wheel climbs, the altitude lever moving with it', up > 1 && pulled > 0.8, `${up.toFixed(1)} m, lever ${pulled.toFixed(2)}`);
check('and let go, the lever eases back and it holds its height', Math.abs(lift.control?.v ?? 1) < 0.05);
const z1 = ship.z;
run(30, () => ({ sprint: true }));
check('Shift sinks it', ship.z < z1 - 1, `${(z1 - ship.z).toFixed(1)} m`);
check('the one at the wheel never jumps or runs off', me.player?.station === wheel.id);

// A lever a friend stands at is theirs: the wheel does not move it.
sim.enqueue({ type: 'join', playerId: 'mate', name: 'Mate' });
sim.step();
const mateId = s.players['mate'];
if (throttle.control) throttle.control.v = 0;
if (mateId !== undefined) s.queues.use.push({ player: mateId, tileX: 0, tileY: 0, entity: throttle.id });
run(1);
const mate = mateId !== undefined ? s.entities.get(mateId) : undefined;
run(20, () => ({ forward: 1 }));
check('a lever a friend is working is left to them', mate?.player?.station === throttle.id && Math.abs(throttle.control?.v ?? 1) < 0.05, `${(throttle.control?.v ?? 0).toFixed(2)}`);

// Every kind is dressed: a pennant, a figurehead, the bell, a stove and chart table, hammocks, rope and ballast.
for (const id of Object.keys(SHIP_PLANS)) {
  const cd = thingDef(CONTENT, id).craft;
  const has = (t: string): boolean => !!cd?.fittings.some((f) => f.thing === t);
  const pennant = !!cd?.fittings.some((f) => f.thing.startsWith('pennant'));
  check(`${id} is dressed`, pennant && (has('figurehead') || has('skullhead')) && ['shipBell', 'galleyStove', 'chartTable', 'hammock', 'ropeCoil', 'sandbags'].every(has));
}
const dressing = Object.keys(SHIP_PLANS).flatMap((id) => thingDef(CONTENT, id).craft?.fittings.map((f) => f.thing) ?? []);
check('every fitting aboard has its picture', dressing.every((t) => { const sp = thingDef(CONTENT, t).sprite; return sp === null || sp === undefined || !!CONTENT.art[sp]; }));

console.log(failures() === 0 ? 'helm checks passed' : `${failures()} helm checks FAILED`);
if (failures() > 0) throw new Error('helm checks failed');
