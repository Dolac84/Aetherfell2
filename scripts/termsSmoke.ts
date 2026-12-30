// TERMS AT SEA: sea wolves hail a traveller's boat and take the best of the hold without a blow if none is struck; struck, it is a fight; goods thrown over turn them aside
import { atSea } from './seaKit';
import { check, failures } from './smokeKit';
import { CONTENT, thingDef } from '../src/content';
import { addItem, bagOf, countItem } from '../src/types';
import type { Entity, Group } from '../src/types';
import { handsOf } from '../src/sim/craft/company';
import { heldFast } from '../src/sim/craft/grapnel';
import { holdOf } from '../src/sim/craft/netting';
import { landfall } from '../src/sim/groupRoutes';

for (const h of [...CONTENT.habitats]) if (h.thing === 'seaSerpent') (CONTENT.habitats as unknown[]).splice(CONTENT.habitats.indexOf(h), 1);
const { s, me, ctx, run, put, haven, company, send, grounds, shipOf } = atSea();
const beach = landfall(ctx, 'fishers', haven);
if (!beach) throw new Error('no landing');
const coin = CONTENT.rules.currency;
const count = (l: readonly { count: number }[] | undefined): number => (l ?? []).reduce((n, q) => n + q.count, 0);
const clear = (): void => {
  for (const g of s.groups?.list ?? []) {
    const e = shipOf(g);
    if (e) for (const h of [...handsOf(ctx, e), e]) s.entities.delete(h.id);
  }
  for (const e of [...s.entities.values()]) if (e.craft || e.ride || e.item || e.tether) s.entities.delete(e.id);
  if (s.groups) s.groups.list = [];
};

/** A smack with the traveller aboard and goods in her hold, sea wolves 80 m off and after her. */
function chased(each: (boat: Entity, wolf: Entity, g: Group, k: number) => boolean, ticks: number): { boat: Entity; g: Group; said: string[]; hurt: number; drums: number; notes: string[] } {
  clear();
  const at = grounds(beach!.at, [420, 700]);
  for (let k = 0; k < 6; k++) { put(at.x, at.y, 25); run(5); }
  const boat = ctx.spawn('smack', at.x, at.y, { z: 0 });
  const ride = (): void => {
    put(boat.pos.x, boat.pos.y, boat.z + (thingDef(CONTENT, boat.def).craft?.walk?.points[0]?.[2] ?? 1) + 0.1);
    me.aboard = boat.id;
  };
  for (let k = 0; k < 40; k++) { ride(); run(1); }
  const hold = holdOf(ctx, boat);
  if (hold) hold.stored = [{ id: 'cloth', count: 12 }, { id: 'bread', count: 10 }, { id: 'plank', count: 6 }];
  bagOf(me).splice(0);
  addItem(bagOf(me), coin, 100);
  const g = company('seaWolves');
  send(g, 'seaHunt', { x: at.x + 90, y: at.y - 20 }, at, undefined, 0.05);
  const out = { boat, g, said: [] as string[], hurt: 0, drums: 0, notes: [] as string[] };
  for (let k = 0; k < ticks; k++) {
    ride();
    for (const ev of run(1)) {
      if (ev.type === 'say') out.said.push(ev.text);
      if (ev.type === 'notice') out.notes.push(ev.text);
      if (ev.type === 'hit' && ev.target === me.id) out.hurt++;
      if (ev.type === 'drum') out.drums++;
    }
    const wolf = shipOf(g);
    if (wolf ? each(boat, wolf, g, k) : k > 200) break;
  }
  return out;
}
const L = CONTENT.talk.sea;

{
  const r = chased((boat, _w, g) => !!g.hit && count(holdOf(ctx, boat)?.stored) < 28, 4000);
  const left = count(holdOf(ctx, r.boat)?.stored);
  check('she rows down on a traveller to a drum, and hails', r.drums > 0 && r.said.some((t) => L.hail.includes(t)) && r.notes.includes(L.terms), `${r.drums} strokes, "${r.said[0] ?? ''}"`);
  check('nobody struck, nobody is hurt: the best of the hold and half the silver goes over', r.hurt === 0 && left > 0 && left < 28 && countItem(bagOf(me), coin) === 50 && r.notes.includes(L.spared), `${left} of 28 left, ${countItem(bagOf(me), coin)} silver, ${r.hurt} blows`);
}
{
  let struck = false;
  const r = chased((_b, wolf, g) => {
    const h = handsOf(ctx, wolf)[0];
    if (!struck && g.terms === 'offered' && h?.actor) {
      struck = true;
      h.actor.lastAttacker = me.id;
    }
    return g.terms === 'broken';
  }, 3000);
  check('a blow struck and the terms are off', struck && r.g.terms === 'broken' && r.said.some((t) => L.broken.includes(t)));
}
{
  let thrown: Entity | undefined;
  const r = chased((_b, wolf, g) => {
    if (!thrown && g.terms === 'offered' && heldFast(ctx, wolf) === undefined) {
      const a = Math.atan2(wolf.pos.y - me.pos.y, wolf.pos.x - me.pos.x);
      thrown = ctx.spawn('looseItem', me.pos.x + Math.cos(a + 0.5) * 14, me.pos.y + Math.sin(a + 0.5) * 14, { z: 0.1, item: { id: 'cloth', count: 10 } });
    }
    return !!thrown?.dead;
  }, 3000);
  const wolf = shipOf(r.g);
  check('cloth thrown over the side: she turns aside and fishes it out', !!thrown?.dead && r.notes.includes(L.bait) && !!wolf && countItem(holdOf(ctx, wolf)?.stored ?? [], 'cloth') >= 10, `${thrown?.z.toFixed(1)} m, ${thrown?.dead}`);
}
if (failures() > 0) throw new Error(`${failures()} terms check(s) failed`);
