// SHIP KINDS: the airship's stations on both decks, hold and lanterns; every ship plan has a tight hull and envelope, its stations and a far picture; many ships at once keep their own cells, and a wreck's slot is reused cleanly
import { check, failures, world } from './matterKit';
import { leaks } from './hullTight';
import { aboard } from '../src/sim/hullRoom';
import { buildCraft } from '../src/sim/craft/craftBuild';
import { AIRSHIP, SHIP_PLANS } from '../src/content/crafts';
import { shipFrame, shipSweeps } from '../src/content/shipPlan';
import { CONTENT, thingDef } from '../src/content';
import type { Entity, SimContext } from '../src/types';

// The party's airship: stations on both decks, a hold among crates and barrels, lanterns.
const fit = (thing: string): number[] => AIRSHIP.fittings.filter((f) => f.thing === thing).map((f) => f.at[2]);
check('stations stand on both decks: the helm up on the stern deck, the altitude lever and the aether tank on the main deck', fit('shipWheel')[0] === 7 && fit('altitudeLever')[0] === 4.5 && fit('fuelTank')[0] === 4.5);
const hold = AIRSHIP.fittings.find((f) => f.thing === 'shipHold');
const goods = AIRSHIP.fittings.filter((f) => (f.thing === 'crate' || f.thing === 'barrel') && hold && Math.hypot(f.at[0] - hold.at[0], f.at[1] - hold.at[1]) < 5 && f.at[2] >= 1.5 && f.at[2] < 4.5);
check('the hold is below deck among crates and barrels', !!hold && hold.at[2] === 1.5 && goods.length >= 5, `${goods.length} goods`);
check('lanterns light the decks, the hold and the cabin', fit('shipLamp').length >= 6 && !!thingDef(CONTENT, 'shipLamp').light);

const kinds = Object.keys(SHIP_PLANS);
check('there are several kinds of ship', kinds.length >= 4, kinds.join(', '));
const { spacing } = CONTENT.rules.crafts;
for (const id of kinds) {
  const plan = SHIP_PLANS[id];
  const cd = thingDef(CONTENT, id).craft;
  if (!plan || !cd) {
    check(`${id} is a craft with a plan`, false);
    continue;
  }
  const sw = shipSweeps(shipFrame(plan));
  const h = leaks(sw.hull);
  const v = sw.envelope ? leaks(sw.envelope) : h;
  check(`${id}: hull and envelope are tight`, h.count === 0 && v.count === 0, `${h.at} ${v.at}`);
  const has = (t: string): boolean => cd.fittings.some((f) => f.thing === t);
  check(`${id}: helm, throttle, altitude lever, aether tank and hold aboard`, ['shipWheel', 'throttleLever', 'altitudeLever', 'fuelTank', 'shipHold'].every(has));
  const [lx, ly] = cd.low ?? [0, 0];
  const inside = cd.fittings.every((f) => f.at[0] >= lx && f.at[0] < cd.size[0] && f.at[1] >= ly && f.at[1] < cd.size[1]);
  check(`${id}: every fitting is inside its box, and the box fits a dock slot`, inside && cd.size[0] - lx < spacing && cd.size[1] - ly < spacing);
  check(`${id}: has a far picture`, !!CONTENT.art[`${id}Far`]);
}

// Build one of each at once: each keeps its own slot, and its deck is where its plan says.
const { sim, me } = world();
const ctx = (sim as unknown as { ctx: SimContext }).ctx;
const deckAt = (e: Entity): number => {
  const plan = SHIP_PLANS[e.def];
  const cd = thingDef(CONTENT, e.def).craft;
  if (!plan || !cd) return NaN;
  const yc = plan.beam + 1.75;
  const p = aboard(e, cd, plan.hatch - 2, yc - 1.5);
  return sim.state.volume.floorOn(e.id, p.x, p.y, e.z + plan.main + 0.5) - e.z;
};
const ships: Entity[] = [];
kinds.forEach((id, i) => {
  const e = buildCraft(ctx, id, me.pos.x + 200 + i * 60, me.pos.y + 200, 120, 0);
  if (e) ships.push(e);
});
sim.step();
const anchors = new Set(ships.map((e) => `${e.craft?.anchor.x},${e.craft?.anchor.y}`));
check('each ship has its own dock slot', anchors.size === ships.length && ships.length === kinds.length, [...anchors].join(' '));
const decks = (): boolean => ships.every((e) => Math.abs(deckAt(e) - (SHIP_PLANS[e.def]?.main ?? 0)) < 0.01);
check('each ship stands on its own deck where its plan says', decks(), ships.map((e) => `${e.def} ${deckAt(e).toFixed(2)}`).join(', '));

// Wreck the first; a new ship of a smaller kind takes its slot, and nothing of the old one is left in it.
const first = ships[0];
if (first?.craft) {
  first.dead = true;
  sim.step();
  const small = kinds.reduce((a, b) => ((thingDef(CONTENT, a).craft?.size[0] ?? 0) <= (thingDef(CONTENT, b).craft?.size[0] ?? 0) ? a : b));
  const again = buildCraft(ctx, small, me.pos.x + 200, me.pos.y + 260, 120, 0);
  const cd = thingDef(CONTENT, small).craft;
  let stray = 0;
  if (again?.craft && cd) {
    const a = again.craft.anchor;
    const [lx, ly] = cd.low ?? [0, 0];
    const big = thingDef(CONTENT, first.def).craft;
    // Cells of the old ship past the new one's box would fly along as part of it.
    if (big) for (let x = lx; x < Math.max(big.size[0], cd.size[0]); x++) for (let y = ly; y < Math.max(big.size[1], cd.size[1]); y++) for (let z = 0; z < big.size[2]; z++) {
      if (x < cd.size[0] && y < cd.size[1] && z < cd.size[2]) continue;
      if (sim.state.volume.solidBetween(a.x + x + 0.5, a.y + y + 0.5, a.z + z, a.z + z + 1)) stray++;
    }
  }
  check('a wreck\'s slot is reused and cleared for the next ship', !!again?.craft && again.craft.anchor.x === first.craft.anchor.x && again.craft.anchor.y === first.craft.anchor.y && stray === 0, `${stray} stray cells`);
}

// A ship hurt keeps its hurt to itself: the next of its kind, copied from the same hull, comes whole, and its columns end where its cells do.
{
  const vol = sim.state.volume;
  const id = kinds[0] ?? '';
  const cells = (e: Entity | null): string[] => {
    const a = e?.craft?.anchor;
    const out: string[] = [];
    if (a) for (let x = -16; x < 32; x++) for (let y = -16; y < 32; y++) {
      let top = -Infinity;
      for (let z = 0; z < 48; z++) {
        const s = vol.shapeAt(a.x + x, a.y + y, a.z + z);
        if (!s) continue;
        top = a.z + z + 1;
        let fine = 0;
        for (let o = 0; o < 8; o++) fine = fine * 31 + vol.fineAt((a.x + x) * 2 + (o & 1), (a.y + y) * 2 + ((o >> 1) & 1), (a.z + z) * 2 + (o >> 2)) + vol.fineMatAt((a.x + x) * 2 + (o & 1), (a.y + y) * 2 + ((o >> 1) & 1), (a.z + z) * 2 + (o >> 2)) * 7;
        out.push(`${x},${y},${z}:${s},${vol.matAt(a.x + x, a.y + y, a.z + z)},${fine}`);
      }
      if (vol.worldTop(a.x + x, a.y + y) !== top) out.push(`${x},${y} top ${vol.worldTop(a.x + x, a.y + y)} not ${top}`);
    }
    return out;
  };
  const one = buildCraft(ctx, id, me.pos.x + 200, me.pos.y + 400, 120, 0);
  const whole = cells(one);
  const a = one?.craft?.anchor;
  if (a) for (let x = 0; x < 12; x++) for (let y = 0; y < 14; y++) for (let z = 0; z < 24; z++) vol.set(a.x + x, a.y + y, a.z + z, 0, 0);
  const two = buildCraft(ctx, id, me.pos.x + 300, me.pos.y + 400, 120, 0);
  const fresh = cells(two);
  check('a ship broken up leaves the next of its kind whole', whole.length > 100 && cells(one).length < whole.length && fresh.join() === whole.join() && !fresh.some((c) => c.includes('top')), `${whole.length} cells, ${cells(one).length} left, ${fresh.length} in the next`);
}

console.log(failures() === 0 ? 'ship kind checks passed' : `${failures()} ship kind checks FAILED`);
if (failures() > 0) throw new Error('ship kind checks failed');
