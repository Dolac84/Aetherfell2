// Headless checks: hearts aboard an airship, and the lamp's call off its deck and back.
import { CONTENT, thingDef } from '../src/content';
import { aboard } from '../src/sim/hullRoom';
import type { Heart } from '../src/types';
import { addItem } from '../src/types';
import { CX, CY, field, put, watch } from './heartKit';
import { check, failures, spawner } from './smokeKit';

declare const process: { exit(code: number): never };
/** A clear spot of its foredeck, and how high that is over the keel. */
const SPOT = [12, 5] as const;
const DECK = 4.55;

// Aboard an airship: a heart on its deck counts its height from the land below, and the lamp takes you home off the deck and back onto it, wherever it has flown.
{
  const { sim, me, g } = field();
  const s = sim.state;
  addItem(me.actor?.inventory ?? [], 'skyHorn', 1);
  watch(sim, 1, () => ({ useItem: 'skyHorn' }));
  const ship = [...s.entities.values()].find((e) => e.craft);
  if (!ship?.craft) throw new Error('no ship');
  const cd = thingDef(CONTENT, ship.def).craft;
  if (!cd) throw new Error('no craft');
  const move = (x: number, y: number, z: number): void => {
    for (const o of s.entities.values()) if (o.aboard === ship.id) put(o, o.pos.x + x - ship.pos.x, o.pos.y + y - ship.pos.y, o.z + z - ship.z);
    put(ship, x, y, z);
    ship.angle = 0;
    if (ship.craft) Object.assign(ship.craft, { goal: null, vel: { x: 0, y: 0 }, vz: 0 });
  };
  move(CX, CY, g + 40);
  watch(sim, 10);
  const lamp = spawner(sim).spawn('lampHeart', CX + 0.5, CY + 30.5);
  const deck = aboard(ship, cd, ...SPOT);
  put(me, deck.x, deck.y, ship.z + DECK);
  watch(sim, 5);
  const kiln = spawner(sim).spawn('kilnHeart', deck.x + 1, deck.y, { z: me.z });
  watch(sim, 40);
  const hs = s.hearts as Heart[] | undefined;
  const h = hs?.find((o) => o.id === kiln.id);
  check('a heart on an airship’s deck counts its height from the land below it', !!h && Math.abs(h.high - (kiln.z - g)) < 1 && h.high > 30 && me.aboard === ship.id, `${h?.high.toFixed(0)} m up`);
  const n = hs?.findIndex((o) => o.id === lamp.id) ?? -1;
  move(CX + 1500, CY + 200, g + 60);
  watch(sim, 10);
  const spot = { x: me.pos.x - ship.pos.x, y: me.pos.y - ship.pos.y, up: me.z - ship.z };
  watch(sim, 5, (i) => (i === 1 ? { mapGo: n * 2 } : {}));
  const home = Math.hypot(me.pos.x - lamp.pos.x, me.pos.y - lamp.pos.y);
  watch(sim, 60);
  move(CX + 1700, CY - 300, g + 80);
  watch(sim, 20);
  watch(sim, 5, (i) => (i === 1 ? { mapGo: n * 2 + 1 } : {}));
  watch(sim, 40);
  check('called home off its deck, and back onto it where it has flown since', home < 9 && me.aboard === ship.id && Math.hypot(me.pos.x - ship.pos.x - spot.x, me.pos.y - ship.pos.y - spot.y) < 1.5 && Math.abs(me.z - ship.z - spot.up) < 0.5, `${home.toFixed(1)} m from the lamp; back at ${(me.pos.x - ship.pos.x).toFixed(1)}, ${(me.pos.y - ship.pos.y).toFixed(1)}, ${(me.z - ship.z).toFixed(1)} up; was ${spot.x.toFixed(1)}, ${spot.y.toFixed(1)}, ${spot.up.toFixed(1)}`);
  // The lamp itself aboard: home is the ship, wherever it is.
  put(lamp, ship.pos.x + spot.x + 1.5, ship.pos.y + spot.y, me.z);
  watch(sim, 20);
  put(me, CX + 0.5, CY - 60.5, g);
  watch(sim, 5);
  watch(sim, 5, (i) => (i === 1 ? { mapGo: n * 2 } : {}));
  watch(sim, 40);
  check('with the lamp aboard, home is the ship', me.aboard === ship.id && me.z - ship.z > 1, `${(me.z - ship.z).toFixed(1)} m over its keel, ${Math.hypot(me.pos.x - ship.pos.x, me.pos.y - ship.pos.y).toFixed(1)} m from its middle`);
}

process.exit(failures() ? 1 : 0);
