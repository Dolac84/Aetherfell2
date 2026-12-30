// RACKS: how well off a town is shows in what its crafters hang up (crude where it is poor, fine where it is rich), at the same price for the same piece
import { check, failures, find, run, visit, world } from './siteKit';
import { CONTENT, gradeOf, parseGear, ticksPerHour } from '../src/content';
import { makeRng } from '../src/sim/rng';
import { dressed } from '../src/sim/racks';
import { dearAt, storesOf } from '../src/sim/stores';
import { countKind, type Entity, type ItemStack } from '../src/types';

const mean = (l: readonly ItemStack[]): number => {
  const gear = l.filter((s) => parseGear(CONTENT.gear, s.id));
  return gear.reduce((n, s) => n + gradeOf(CONTENT, s.id), 0) / Math.max(1, gear.length);
};
const plain = Object.values(CONTENT.roles).flatMap((r) => r.stock ?? []);
const [poor, rich] = [0.3, 1.6].map((w) => dressed(CONTENT, plain, w, makeRng({ rng: 77 }))) as [ItemStack[], ItemStack[]];
check('the same racks in a poor town and a rich one: crude work here, fine there', mean(poor) < -0.4 && mean(rich) > 0.5, `${mean(poor).toFixed(2)} against ${mean(rich).toFixed(2)}`);
check('as many of everything either way', plain.every((s) => countKind(poor, s.id) === countKind(rich, s.id)));

const { sim, me } = world(4242);
const v = find(sim, 'village');
check('a village', !!v);
if (v) {
  visit(sim, me, v);
  const loc = () => sim.state.locations.find((l) => l.name === v.name);
  for (let t = 0; t < 20 * 60 && !loc()?.populated; t++) run(sim, 1);
  const id = loc()?.id ?? -1;
  const later = (days: number): void => {
    sim.state.tick += Math.round(ticksPerHour(CONTENT) * 24 * days);
    sim.state.tick += CONTENT.rules.places.every - (sim.state.tick % CONTENT.rules.places.every) - 1;
    run(sim, 2);
  };
  later(0);
  const store = storesOf(sim.state, CONTENT, id)[0];
  const seller = [...sim.state.entities.values()].find((e): e is Entity => !!e.npc && e.npc.locationId === id && e.npc.role !== 'child');
  if (store?.stored && seller?.npc) {
    const rack = (): ItemStack[] => seller.npc?.stock ?? [];
    const kind = 'gear:cuirass:leather:common';
    const after = (wealth: number): { quality: number; price: number } => {
      seller.npc!.stock = [{ id: kind, count: 1 }, { id: 'gear:cap:leather:common', count: 1 }, { id: 'gear:sword:iron:common', count: 1 }];
      for (let k = 0; k < 12; k++) {
        store.stored = [...(store.stored ?? []).filter((s) => s.id !== CONTENT.rules.currency), { id: CONTENT.rules.currency, count: Math.round((store.founded ?? 100) * wealth) }];
        later(1);
      }
      const quality = mean(rack());
      // (What the store happens to hold of the kind moves its price too: asked with none there.)
      store.stored = (store.stored ?? []).filter((s) => !s.id.startsWith('gear:cuirass:leather'));
      return { quality, price: dearAt(sim.state, CONTENT, seller, kind) };
    };
    const [lean, flush] = [after(0.3), after(1.6)];
    check('days on, a town fallen poor has crude pieces hanging and one grown rich fine ones', lean.quality < 0 && flush.quality > 0, `${lean.quality.toFixed(2)} against ${flush.quality.toFixed(2)}`);
    check('but the same piece costs the same in both', Math.abs(lean.price - flush.price) < 0.01, `${lean.price} / ${flush.price}`);
  } else check('its store and a seller', false);
}
if (failures() > 0) throw new Error(`${failures()} rack check(s) failed`);
